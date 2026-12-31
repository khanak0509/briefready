// The whole workspace lives in this one file: request on the left, checks rail on the right (xl screens), proof and
// help in drawers. The pipeline itself is in src/core (analyze) and src/api.ts (the single model call). This file only
// decides WHEN to run it, keeps the user's edits apart from the result, and wires the two-way tracing.
// UI behaviour pinned by tests/ui.test.tsx; most of the odd-looking rules below come from docs/USER-TESTS.md.
import {
  CheckCircle2, ClipboardCopy, Download, FileText, Printer, HelpCircle, Info, Mail, MessageSquareText, PencilLine, Play, ShieldCheck, Sparkles, Trash2, TriangleAlert, X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { API_MESSAGES, ApiError, fetchProposal } from './api';
import { copyText, download } from './clipboard';
import { PrintView } from './ui/PrintView';
import { clipForAnalysis } from './core/clip';
import {
  briefMarkdown, buildBrief, buildChecklist, buildQuestions, MESSAGE_QUESTION_CAP, questionsText, readiness, TBC, type BriefLine,
} from './core/compose';
import { decisionById } from './core/checklist';
import { maskNoise } from './core/rules';
import type { AnalysisResult, DecisionResult, Point, ProjectType, Proposal } from './core/types';
import { analyze } from './core/verify';
import { SAMPLES } from './samples';
import { Button, Card, Chip, Drawer, Kbd, MOD_KEY, SectionTitle, Textarea, Bar, Avatar, Empty, cn } from './ui/kit';
import Original from './ui/Original';
import type { PaletteAction } from './ui/Palette';
import { MOBILE_ICONS, MobileNav, Page, Sidebar } from './ui/Shell';
import { Brief, Checklist, Proof, Questions, Review } from './ui/Sections';
import { Thinking } from './ui/Thinking';
import TeamDialog from './ui/Team';
import ErrorBoundary from './ui/ErrorBoundary';

// The palette (and cmdk with it) is a separate chunk, downloaded only when someone presses Cmd/Ctrl+K or the sidebar
// button, so the first visit does not pay for it (commit 658c411).
// One retry after 600 ms: a chunk fails to load mostly because the connection dropped for a moment. If the retry also
// fails, the ErrorBoundary around it (see the render below) shows a toast instead of blanking the app.
const CommandPalette = lazy(() => import('./ui/Palette').catch(() => new Promise<typeof import('./ui/Palette')>((res, rej) => setTimeout(() => import('./ui/Palette').then(res, rej), 600))));

// Same 6,000-character limit the server enforces (README: Server safeguards). The textarea itself allows 50,000 so we can
// say how much of a long paste was NOT read instead of silently refusing it (clipForAnalysis cuts at a safe place).
const MAX = 6000;
const TYPE_LABEL: Record<ProjectType, string> = { website: 'Website', app: 'App', other: 'Other' };
type Phase = 'idle' | 'rules' | 'done' | 'failed';
type BannerKind = 'sample' | 'model' | 'rules' | 'warn' | 'busy';

/*
 * Map of the state and the flows (read this before the handlers).
 *
 *   text          what is in the editor right now (can be ahead of analysedText)
 *   analysedText  the text the current `result` belongs to; `dirty` = the two differ
 *   proposal      the model's reply for analysedText, null while rules-only (analyze() verifies it, we never trust it)
 *   result        analyze(text, proposal): the single source of truth for Review / Brief / Questions / Proof
 *   phase         idle | rules (waiting for the model) | done | failed (model unusable, rules-only result shown)
 *   sampleId      set while a cached sample is on screen; null once the visitor has their own request
 *
 * What the visitor adds on top of the result, all keyed by decision id, so they only make sense for ONE request:
 *   edits   lines typed into the brief      checks   deliverables ticks      picked   questions (de)selected
 * These three are always cleared together (run on a different text, loadSample, newRequest). Clearing only one
 * leaves answers or ticks from the old request sitting on the new one: tester 2, "Filled in by you: 1" with no edit.
 *
 * Flows:
 *   first screen   a cached sample, analysed synchronously on first render, so nobody (a judge included) ever sees an
 *                  empty page or waits for a model before seeing what the product does.
 *   Analyse        run(): rules result at once, then ONE model call, then analyze() again with the proposal. While
 *                  waiting the highlights and review are hidden (see `loading`), because a rules-only result would
 *                  flash and then change labels when the model's points arrive.
 *   trace          highlight -> card (onPickOriginal) and card -> highlight (focusDecision); see "two-way tracing".
 *   output         finalLines / checklistOut / chosen are derived every render from result + edits + checks + picked;
 *                  copy, download, the message preview and the print view all read those same values, so what you
 *                  see is what you copy.
 */
export default function App() {
  const first = SAMPLES[0];
  const [text, setText] = useState(first.text);
  const [analysedText, setAnalysedText] = useState(first.text);
  const [sampleId, setSampleId] = useState<string | null>(first.id);
  const [proposal, setProposal] = useState<Proposal | null>(first.proposal);
  const [typeSel, setTypeSel] = useState<ProjectType | 'auto'>('auto');
  // lazy initializer: the sample is analysed once, synchronously, so the very first paint is already a full result
  const [result, setResult] = useState<AnalysisResult>(() => analyze(first.text, first.proposal));
  const [phase, setPhase] = useState<Phase>('done');
  const [banner, setBanner] = useState<{ kind: BannerKind; msg: string } | null>(
    { kind: 'sample', msg: 'This is a cached sample result. Paste your own request to run the real thing.' });
  const [keepLocal, setKeepLocal] = useState(false);
  const [editing, setEditing] = useState(false);
  const [hero, setHero] = useState(true); // the intro panel; only shown on a sample, gone for good once dismissed or used
  // edits / checks / picked: see the map above. Never persisted, and always reset together.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  // tracing: `active` are point ids lit in the original text (or `cue:<decisionId>` when a decision has no point, only a
  // cue scan hit); `activeDecision` is the card/brief row to outline; `flash` pulses a card for 1.3 s after a
  // highlight click
  const [active, setActive] = useState<string[]>([]);
  const [activeDecision, setActiveDecision] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [proofOpen, setProofOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [team, setTeam] = useState<null | 'card' | 'modal'>(null);
  // abortRef is the identity of the latest request: a reply whose controller is no longer in the ref is stale and ignored
  const abortRef = useRef<AbortController | null>(null);
  // one-shot flag ("scroll the original to the active highlight after the next render"); a ref because it is an
  // instruction for the effect below, not something to render
  const scrollOriginal = useRef(false);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const dirty = text !== analysedText;
  const lines = useMemo(() => buildBrief(result), [result]);
  const checklist = useMemo(() => buildChecklist(lines), [lines]);
  const questions = useMemo(() => buildQuestions(result), [result]);
  const ready = useMemo(() => readiness(result), [result]);
  const effectiveType = typeSel === 'auto' ? undefined : typeSel; // undefined = let analyze() detect the project type
  const sample = SAMPLES.find((s) => s.id === sampleId) ?? null;

  // A draft of your own request is kept on this device only (localStorage, text only: no edits, no result). It is
  // offered, never applied by itself. Tester 2 opened the page to an old yoga draft with no "Paste your own request"
  // button; since then the first screen is the same sample for everyone and a restored text can never sit next to the
  // results of some other request. Pinned by tests/ui.test.tsx, 'a saved draft is offered, not applied'.
  const [draftOffer, setDraftOffer] = useState<string | null>(null);
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem('briefready.draft') ?? 'null') as { text?: string } | null;
      if (d && typeof d.text === 'string' && d.text.trim().length > 3 && !SAMPLES.some((x) => x.text === d.text)) setDraftOffer(d.text);
    } catch { /* corrupt JSON or storage blocked: no draft is not an error */ }
  }, []);
  useEffect(() => {
    try {
      // only the visitor's own text; never a sample (sampleId is set) and never the empty editor after Clear
      if (!sampleId && text.trim().length > 3) localStorage.setItem('briefready.draft', JSON.stringify({ text }));
    } catch { /* storage may be blocked */ }
  }, [text, sampleId]);

  // Runs after React has put data-active on the highlight, so the element we scroll to exists. 'nearest' = only as far
  // as needed: tester 1 clicked a highlight, the page jumped, and the next click landed on a different highlight.
  useEffect(() => {
    if (!scrollOriginal.current) return;
    scrollOriginal.current = false;
    document.querySelector('.original [data-active="1"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);
  useEffect(() => { if (editing) taRef.current?.focus(); }, [editing]);

  /**
   * Analyse the editor text. The rules result is shown immediately (and revealed only if the model fails); the model
   * result replaces it when it arrives. Only the latest call may write to state, see the abortRef checks below.
   */
  const run = useCallback(async () => {
    // Over the limit the request is refused, not trimmed: a cut can land between a number and its unit (three outside
    // reviews found three ways), and a wrong amount is worse than asking the user to shorten the text.
    if (text.length > MAX) { toast.error(`Too long to analyse safely: ${(text.length - MAX).toLocaleString()} characters over the ${MAX.toLocaleString()} limit. Shorten it or split it into two requests.`); return; }
    const t = clipForAnalysis(text, MAX);
    if (t.trim().length < 3) { setBanner({ kind: 'warn', msg: 'Paste a client request first (a few words at least).' }); return; }
    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;
    // A different request means different decisions: edits, ticks and question picks belong to the old one. Re-running
    // the SAME text keeps them. Pinned by tests/ui.test.tsx, 'lines filled in for one request do not follow you to
    // the next'.
    if (text !== analysedText) { setEdits({}); setChecks({}); setPicked({}); }
    setAnalysedText(text); setSampleId(null); setEditing(false); setHero(false); setDraftOffer(null);
    setActive([]); setActiveDecision(null); setProposal(null);
    setResult(analyze(t, null, { projectType: effectiveType })); // rules only for now: no model, no network
    // Anything past MAX is dropped before it reaches the checker, so a budget or deadline written there shows up as Missing
    // and gets asked again. Saying "only the first 6,000 were used" in a green banner was too easy to miss (Nayan's
    // break-it test, a 6,493-character message ending in the budget): the banner is now yellow and says what was lost.
    const over = text.length > MAX ? ` WARNING: only the first ${t.length.toLocaleString()} of your ${text.length.toLocaleString()} characters were read. The last ${(text.length - clipForAnalysis(text, MAX).length).toLocaleString()} were NOT analysed, so anything written there (a budget, a deadline) will wrongly show as Missing. Shorten the text or split it.` : '';
    if (keepLocal) {
      // "Keep in my browser": return before fetchProposal, so tests/ui.test.tsx 'keep-in-browser never calls the network'
      // can assert fetch is never touched. Anything that needs the model (features, responsibilities) stays open here.
      setPhase('done');
      setBanner({ kind: 'rules', msg: `Rules-only mode: nothing left your browser. Features and responsibilities need the model.${over}` });
      return;
    }
    setPhase('rules');
    const t0 = Date.now();
    setBanner({ kind: 'busy', msg: `Reading your request and checking every quote…${over}` });
    // 22 s: a little over the server's own 20 s model budget (README), so the server's reason normally arrives first and
    // this is only the last resort for a connection that hangs. fetchProposal turns the abort into a 'timeout' error.
    const timer = setTimeout(() => ctl.abort(), 22000);
    try {
      // The model reads the MASKED text (chat headers, quoted emails, signatures, "Ignore all previous instructions"
      // blanked out), but analyze() below verifies every quote against the ORIGINAL t. Masking replaces characters
      // with spaces, so offsets are identical and a quote cannot be "verified" inside text the model never saw.
      const reply = await fetchProposal(maskNoise(t).masked, ctl.signal);
      if (abortRef.current !== ctl) return; // a newer Analyse started while we waited: drop this reply
      setProposal(reply.proposal);
      setResult(analyze(t, reply.proposal, { projectType: effectiveType }));
      setPhase('done');
      showResultOnPhone();
      // Tester 2 waited 17 s while the banner said 4.1 s (model time only), so both numbers are shown now.
      // A reply with no items at all is not a result: say so, instead of a green "merged" banner above an empty review.
      if (reply.proposal.items.length === 0) { setBanner({ kind: 'warn', msg: 'The model found no points it could quote in this text, so only the rule checks apply. Add detail or rephrase, then press Analyse again.' }); return; }
      setBanner({ kind: over ? 'warn' : 'model', msg: `Model result merged (${reply.cached ? 'cached' : `model ${(reply.ms / 1000).toFixed(1)} s`}, ${((Date.now() - t0) / 1000).toFixed(1)} s in total). Every quote was checked against your text.${over}` });
    } catch (e) {
      if (abortRef.current !== ctl) return;
      // Any failure (timeout, busy, daily cap, bad JSON) ends in the same place: say why, and show the rules-only result.
      const code = e instanceof ApiError ? e.code : 'provider';
      setPhase('failed'); showResultOnPhone();
      setBanner({ kind: 'warn', msg: `${API_MESSAGES[code] ?? 'The model is unavailable'}, so this is the rules-only result: vague words, labelled fields and the checklist. Features and responsibilities need the model.${over}` });
    } finally { clearTimeout(timer); }
  }, [text, analysedText, keepLocal, effectiveType]);

  // Cmd/Ctrl+Enter anywhere = Analyse. Re-bound whenever `run` changes so it never calls a stale closure over old text.
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void run(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [run]);

  // On a phone the request card is taller than the screen and the result sits below it, so a finished analysis would
  // look like nothing happened. 767px is just under Tailwind's md breakpoint (the sidebar appears at 768). The 150 ms
  // lets the skeleton be replaced by the real result first, otherwise #verdict does not exist yet. It lands on the verdict
  // card ("Needs answers", decisions settled), not on the Review list 1,300 px further down (UX test).
  const showResultOnPhone = () => {
    if (window.matchMedia?.('(max-width: 767px)').matches) setTimeout(() => document.getElementById('verdict')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  };

  // Team credit, first visit only. A modal on load blocked the page and covered the sample (judges open the link cold),
  // so it is a small corner card (Team.tsx) that never takes focus and never asks for a click.
  //  - waits 1.2 s so the sample result paints first;
  //  - stays away if the visitor already clicked or typed, or a dialog / the palette is open;
  //  - 'briefready.welcomed' is written when the timer fires, shown or not, so it never reappears by itself: reopening
  //    is only ever on purpose (sidebar, palette, footer), as a normal modal.
  // Pinned by tests/ui.test.tsx: 'shows a non-blocking card once on a first visit', 'does not interrupt someone who
  // has already started using the app'.
  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem('briefready.welcomed') === '1'; } catch { /* storage may be blocked */ }
    if (seen) return;
    let interacted = false;
    const mark = () => { interacted = true; };
    window.addEventListener('pointerdown', mark, { once: true });
    window.addEventListener('keydown', mark, { once: true });
    const t = setTimeout(() => {
      try { localStorage.setItem('briefready.welcomed', '1'); } catch { /* ignore */ }
      if (interacted || document.querySelector('[role=dialog], [cmdk-root]')) return;
      setTeam((cur) => cur ?? 'card');
    }, 1200);
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', mark); window.removeEventListener('keydown', mark); };
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen((o) => !o); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Cached samples carry a stored proposal, so loading one never calls the model. It also resets everything the
  // visitor added (edits, checks, picked), see the map at the top.
  // Stable identity on purpose: Team.tsx restarts its 10 s auto-close timer whenever onClose changes, and an inline arrow
  // would be new on every render of App.
  const closeTeam = useCallback(() => setTeam(null), []);
  const loadSample = (id: string) => {
    const s = SAMPLES.find((x) => x.id === id)!;
    abortRef.current?.abort(); // cancel an in-flight model call
    abortRef.current = null; // and forget it: run() treats a reply whose controller is no longer in the ref as stale, so the aborted fetch cannot paint a "took too long" banner over the sample
    setText(s.text); setAnalysedText(s.text); setProposal(s.proposal); setTypeSel('auto'); setSampleId(s.id);
    setResult(analyze(s.text, s.proposal)); setPhase('done'); setEditing(false);
    setEdits({}); setChecks({}); setPicked({}); setActive([]); setActiveDecision(null);
    setBanner({ kind: 'sample', msg: `Cached sample: “${s.name}”. Click or tap any highlight to trace it, or paste your own request.` });
  };
  // "Clear" and "Analyse a request": start over completely. Tester 2 pressed Clear and the old bakery review, the
  // restored-draft banner and the old edits stayed behind. Pinned by 'Clear starts over: no old review, banner or edits'.
  const newRequest = () => {
    abortRef.current?.abort();
    abortRef.current = null; // see loadSample
    setText(''); setAnalysedText(''); setSampleId(null); setProposal(null); setResult(analyze('', null)); setPhase('idle'); setTypeSel('auto');
    try { localStorage.removeItem('briefready.draft'); } catch { /* storage may be blocked */ }
    setDraftOffer(null);
    setEdits({}); setChecks({}); setPicked({}); setActive([]); setActiveDecision(null); setBanner(null); setEditing(true); setHero(false);
  };

  // Forcing the project type re-analyses the SAME text with the SAME proposal (no new model call), because the type
  // picks which decision checklist applies. Edits stay: it is still the same request. Uses analysedText, not `text`, so
  // unsaved typing in the editor is not analysed by accident.
  const changeType = (v: ProjectType | 'auto') => {
    if (loading) return; // a pending model reply would overwrite this choice (outside review, 31 Dec)
    setTypeSel(v);
    setResult(analyze(clipForAnalysis(analysedText, MAX), proposal, { projectType: v === 'auto' ? undefined : v }));
  };

  // ---- two-way tracing
  // Review card or brief row -> highlight in the request (fromOriginal = false), and highlight -> card (true).
  // A decision with no point (Unclear from the cue scan only) is lit through the pseudo id `cue:<decisionId>`, which
  // Original.tsx matches on the cue segment. Pinned by 'clicking a highlight traces to its card and clicking a card
  // highlights the original'.
  const focusDecision = (d: DecisionResult, fromOriginal = false) => {
    setActive(d.pointIds.length ? d.pointIds : [`cue:${d.id}`]); setActiveDecision(d.id);
    scrollOriginal.current = !fromOriginal; // only scroll the request when the click came from the other side
    if (fromOriginal) {
      setFlash(d.id); setTimeout(() => setFlash(null), 1300);
      document.getElementById(`card-${d.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // only as far as needed, so the next highlight you aim at has not moved
    } else document.getElementById('request')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  // One highlighted stretch can belong to several points (overlapping quotes); the first one picks the card. A cue
  // segment has no point, so its decision id comes with it. If neither leads to a decision (a stray rules-only point,
  // "Other stated point"), the highlight just stays lit.
  const onPickOriginal = (pids: string[], cue: string | null) => {
    const pt = result.points.find((p) => p.id === pids[0]);
    const d = result.decisions.find((x) => (pt && x.id === pt.decisionId) || (cue && x.id === cue));
    if (d) focusDecision(d, true); else { setActive(pids); setActiveDecision(null); }
  };
  const onTraceLine = (l: BriefLine) => { const d = result.decisions.find((x) => x.id === l.decisionId); if (d) focusDecision(d); };
  // Cards without a decision (Vague wording, Other stated point) can only point at the text, not at a brief row.
  const onPickPoint = (p: Point) => { setActive([p.id]); setActiveDecision(null); scrollOriginal.current = true; };

  // ---- output: everything below is derived from result + edits + checks + picked, nothing is stored twice
  // An edited Confirmed line keeps its quote for reference but is flagged `edited`, so no export prints the user's words as
  // "stated in the request".
  // Deleting a Confirmed line, or typing the "To be confirmed" placeholder over it, is not an answer: the client's words
  // still stand, so the brief, the counts and the exports keep them (outside review, 31 Dec: a deleted budget vanished from
  // the brief while the page still said "Ready to start"). The field shows the original as a grey placeholder meanwhile.
  const usableEdits = Object.fromEntries(Object.entries(edits).filter(([id, v]) => {
    const l = lines.find((x) => x.decisionId === id);
    return !(l?.status === 'confirmed' && (v.trim() === '' || v.trim() === TBC));
  }));
  const finalLines: BriefLine[] = lines.map((l) => (usableEdits[l.decisionId] !== undefined
    ? { ...l, text: usableEdits[l.decisionId], edited: l.status === 'confirmed' && usableEdits[l.decisionId].trim() !== l.text.trim() }
    : l));
  // A line the user filled in is answered: it stops being asked and stops blocking. It is NOT counted as Confirmed,
  // because Confirmed means "the client's own words say so"; it gets its own "Filled in by you" row instead.
  // Tester 1 typed a Budget and nothing changed (still blocking, still asked on WhatsApp). Only open lines count: an
  // edit on a Confirmed line rewrites the text but the client's quote still backs the decision. Whitespace or the
  // untouched "To be confirmed" placeholder is not an answer. Pinned by 'typing in a To be confirmed line keeps the
  // row in place and the answered question leaves the message'.
  const filledIds = new Set(lines.filter((l) => l.status !== 'confirmed' && (edits[l.decisionId] ?? '').trim() !== '' && edits[l.decisionId] !== TBC).map((l) => l.decisionId));
  const openQuestions = questions.filter((q) => !filledIds.has(q.decisionId));
  // priority 1 = the decisions that block scope, price or deadline (same grouping as "Ask first" in Questions)
  const blockers = result.decisions.filter((d) => d.status !== 'confirmed' && !filledIds.has(d.id)).map((d) => decisionById(d.id)!).filter((d) => d.priority === 1).map((d) => d.title);
  const settledNow = ready.settled + filledIds.size;
  // Default selection (priority 1 and 2) must match the default inside Questions in Sections.tsx. questionsText() then
  // keeps at most 8, which is why the sidebar says "the message holds the 8 most important" (tester 1 saw "11 selected").
  const chosen = openQuestions.filter((q) => picked[q.decisionId] ?? q.priority <= 2);
  const wa = questionsText(chosen, 'whatsapp');
  const em = questionsText(chosen, 'email');
  // Tester 2 typed "2 rounds per item" and the checklist still said "To be confirmed", unticked. A filled-in line now
  // shows its value and starts ticked; an explicit tick or untick by the user always wins.
  const editedConfirmed = new Set(finalLines.filter((l) => l.status === 'confirmed' && l.edited).map((l) => l.decisionId));
  const checklistOut = checklist.map((c) => {
    if (editedConfirmed.has(c.decisionId)) {
      const l = finalLines.find((x) => x.decisionId === c.decisionId)!;
      return { ...c, text: `${l.label}: ${l.text.trim()}`, done: checks[c.decisionId] ?? true };
    }
    if (!filledIds.has(c.decisionId)) return { ...c, done: checks[c.decisionId] ?? c.done };
    const l = lines.find((x) => x.decisionId === c.decisionId)!;
    return { ...c, text: `${l.label}: ${edits[c.decisionId].trim()}`, done: checks[c.decisionId] ?? true };
  });
  const md = briefMarkdown(result, finalLines, checklistOut);
  // The brief on screen belongs to the text that was analysed. After the text is edited and before Analyse is pressed, a copy,
  // download or print would hand over the PREVIOUS request's brief (outside review, 31 Dec), so they ask for Analyse first.
  const stale = dirty && !!analysedText;
  const staleToast = () => toast.error('The text changed. Press Analyse first, so the brief matches the request.');
  const safeDownload = (value: string) => { if (stale) staleToast(); else download('project-brief.md', value); };
  const safePrint = () => { if (stale) staleToast(); else window.print(); };
  const copy = async (label: string, value: string) => {
    if (stale) { staleToast(); return; }
    if (await copyText(value)) toast.success(label === 'Brief' ? 'Brief copied' : `${label} copied. Your move.`); else toast.error('Copy failed. Select the text and copy it manually.');
  };

  const empty = result.points.length === 0 && result.decisions.every((d) => d.status === 'missing');
  const conflicts = result.decisions.filter((d) => d.conflict).length;
  const s = result.stats;
  // the small status card at the bottom of the sidebar; says plainly when no model was involved
  const status = sample || (phase === 'idle' && !analysedText)
    ? { tone: 'blue' as const, title: sample ? 'Cached sample' : 'Ready', body: sample ? 'Pre-computed result, no model call.' : 'Paste a request to start.' }
    : result.mode === 'full' ? { tone: 'green' as const, title: 'Model + rules', body: 'Quotes checked in your browser.' }
    : { tone: 'yellow' as const, title: 'Rules only', body: phase === 'rules' ? 'Model is refining…' : 'No model result for this text.' };
  const blocked = blockers.length > 0;
  // `loading` = waiting for the model: the request is shown as plain text and Review / rail become skeletons. Showing
  // the rules-only result first looked busy and then changed under the reader. Pinned by 'shows a loading skeleton,
  // not noisy half-results, while the model is working'.
  const loading = phase === 'rules' && !keepLocal;
  const fresh = !analysedText.trim(); // empty editor after Clear: offer samples, disable copy buttons
  const nothing = fresh || empty;

  // Rebuilt every render (cheap), but only handed to the lazy palette while it is open.
  const palette: PaletteAction[] = [
    { id: 'run', group: 'Actions', label: 'Analyse the request', icon: <Play size={15} />, hint: `${MOD_KEY}↵`, run: () => void run() },
    { id: 'new', group: 'Actions', label: 'New request (paste your own)', icon: <PencilLine size={15} />, run: newRequest },
    { id: 'wa', group: 'Copy', label: 'Copy questions for WhatsApp', icon: <MessageSquareText size={15} />, run: () => void copy('WhatsApp message', wa) },
    { id: 'em', group: 'Copy', label: 'Copy questions as email', icon: <Mail size={15} />, run: () => void copy('Email', em) },
    { id: 'md', group: 'Copy', label: 'Copy brief (Markdown)', icon: <ClipboardCopy size={15} />, run: () => void copy('Brief', md) },
    { id: 'dl', group: 'Copy', label: 'Download brief (.md)', icon: <Download size={15} />, run: () => safeDownload(md) },
    { id: 'proof', group: 'Help', label: 'How was this checked? (Proof view)', icon: <ShieldCheck size={15} />, run: () => setProofOpen(true) },
    { id: 'how', group: 'Help', label: 'How it works', icon: <HelpCircle size={15} />, run: () => setHowOpen(true) },
    { id: 'team', group: 'Help', label: 'About the team', icon: <Info size={15} />, run: () => setTeam('modal') },
    { id: 'local', group: 'Settings', label: keepLocal ? 'Allow the model (send text to provider)' : 'Keep in my browser (rules-only)', icon: <ShieldCheck size={15} />, run: () => setKeepLocal((v) => !v) },
    ...SAMPLES.map((x) => ({ id: `s-${x.id}`, group: 'Samples', label: x.name, icon: <FileText size={15} />, hint: x.hint, run: () => loadSample(x.id) })),
  ];

  const title = sample ? sample.name : analysedText ? 'Your request' : 'New request';

  return (
    <>
      <a href="#request" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-[13px] focus:font-medium focus:text-white">Skip to the request</a>
      <div className="flex min-h-dvh">
        <Sidebar
          view="workspace" samples={SAMPLES.map((x) => ({ id: x.id, name: x.name, active: x.id === sampleId }))}
          onSample={loadSample} onNew={newRequest} onHow={() => setHowOpen(true)} onProof={() => setProofOpen(true)} onPalette={() => setPaletteOpen(true)} onTeam={() => setTeam('modal')} status={status}
        />
        <div className="flex-1 min-w-0">
          <Page
            crumbs={[{ label: 'Workspace' }, { label: title }]}
            actions={
              <>
                <button onClick={() => setTeam('modal')} aria-label="About the team" className="md:hidden grid place-items-center size-10 rounded-lg text-ink-3 hover:bg-surface-2"><Info size={16} /></button>
                <Button size="sm" className="hidden sm:inline-flex" disabled={nothing || loading} icon={<ClipboardCopy size={14} />} onClick={() => void copy('Brief', md)}>Copy brief</Button>
                <Button size="sm" variant="primary" disabled={nothing || loading} icon={<MessageSquareText size={14} />} onClick={() => void copy('WhatsApp message', wa)}>Copy questions</Button>
              </>
            }
          >
            {/* The grid below is minmax(0,1fr), not 1fr: a plain 1fr column will not shrink below its widest content, and
                on phones a long unbroken line pushed the cards off screen (commit 9a0fe0f). */}
            <div className="max-w-[1180px] mx-auto px-4 md:px-8 py-6 space-y-5">
              {hero && sample && (
                <div className="relative overflow-hidden rounded-2xl border border-line px-6 md:px-9 py-7 bg-[linear-gradient(180deg,#ffffff_0%,#f6f5ff_100%)]">
                  <button onClick={() => setHero(false)} aria-label="Dismiss" className="absolute right-3 top-3 grid place-items-center size-7 rounded-md text-ink-4 hover:bg-surface-2"><X size={15} /></button>
                  <h2 className="text-[30px] md:text-[40px] leading-[1.04] font-semibold tracking-[-0.03em] max-w-[680px]">
                    Vague request in, <span className="text-ink-3">clear brief out.</span>
                  </h2>
                  <p className="mt-2.5 text-[15px] md:text-[16px] text-ink-3 max-w-[600px]">
                    BriefReady quotes the client's own words as proof for every line, and says “To be confirmed” for everything else. The AI only proposes; code checks every quote.
                  </p>
                  <div className="mt-4 flex gap-2 flex-wrap">
                    <Button variant="primary" icon={<Sparkles size={14} />} onClick={newRequest}>Paste your own request</Button>
                    <Button onClick={() => setHowOpen(true)}>How it works</Button>
                  </div>
                </div>
              )}

              {draftOffer && (
                <div role="status" className="flex items-center gap-2 flex-wrap rounded-lg border border-line bg-surface px-3 py-2 text-[13px]">
                  <span className="text-ink-2">A draft of your last request is saved on this device.</span>
                  <Button size="sm" variant="primary" onClick={() => { newRequest(); setText(draftOffer); setDraftOffer(null); }}>Restore it</Button>
                  <Button size="sm" variant="ghost" onClick={() => { try { localStorage.removeItem('briefready.draft'); } catch { /* ignore */ } setDraftOffer(null); }}>Discard</Button>
                </div>
              )}

              {banner && (
                <div role="status" className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px]',
                  banner.kind === 'model' ? 'bg-green-bg border-green-line text-green'
                    : banner.kind === 'warn' ? 'bg-yellow-bg border-yellow-line text-yellow'
                      : banner.kind === 'sample' ? 'bg-accent-soft border-accent-line text-[#7a4600]' : 'bg-blue-bg border-blue-line text-blue')}>
                  {phase === 'rules' && <span className="size-3.5 rounded-full border-2 border-blue-line border-t-blue animate-spin shrink-0" aria-hidden />}
                  {banner.kind === 'warn' && <TriangleAlert size={14} className="shrink-0" />}
                  <span>{banner.msg}</span>
                </div>
              )}

              <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_340px] gap-x-6 gap-y-5">
                {/* ---------------- the request, as a document */}
                <Card id="request" className="xl:col-start-1 overflow-hidden scroll-mt-16">
                  <div className="flex items-center gap-3 px-4 h-14 border-b border-line-subtle">
                    <Avatar name={sample ? sample.name : 'You'} size={32} square />
                    <div className="min-w-0">
                      <div className="font-medium truncate">{title}</div>
                      <div className="text-[12.5px] text-ink-3 truncate">{sample ? sample.hint : 'The client\'s message, with the proof underlined'}</div>
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                      <label className={cn('flex items-center gap-1.5 text-[12.5px] text-ink-3', fresh && 'hidden')}>
                        <span className="hidden sm:inline">Type</span>
                        <select aria-label="Project type" value={typeSel} disabled={loading} onChange={(e) => changeType(e.target.value as ProjectType | 'auto')}
                          className="h-7 rounded-md border border-line bg-canvas px-1.5 text-[13px] text-ink">
                          <option value="auto">Auto ({TYPE_LABEL[result.projectType]})</option>
                          <option value="website">Website</option><option value="app">App</option><option value="other">Other</option>
                        </select>
                      </label>
                      {!editing && <Button size="sm" icon={<PencilLine size={13} />} onClick={() => setEditing(true)}>Edit</Button>}
                    </div>
                  </div>

                  {editing ? (
                    <div className="p-4 space-y-3">
                      <label htmlFor="req" className="text-[13px] font-medium">Paste the client's request</label>
                      <Textarea id="req" ref={taRef} value={text} onChange={(e) => setText(e.target.value)} rows={9} maxLength={50000} spellCheck={false}
                        placeholder="Example: “Need a modern website for my shop, quickly. Budget is flexible.”" />
                      {text.length > MAX && (
                        <p role="alert" className="rounded-lg border border-yellow-line bg-yellow-bg px-3 py-2 text-[12.5px] text-yellow">
                          This is {(text.length - MAX).toLocaleString()} characters over the limit, so it cannot be analysed safely as it is: a cut could split a budget or a date. Shorten the text or split it into two requests, then press Analyse.
                        </p>
                      )}
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className={cn('text-[12.5px] tabular-nums', text.length > MAX ? 'text-yellow font-medium' : 'text-ink-4')}>{text.length.toLocaleString()} / {MAX.toLocaleString()}</span>
                        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-3 cursor-pointer">
                          <input type="checkbox" className="accent-[#232529]" checked={keepLocal} onChange={(e) => setKeepLocal(e.target.checked)} />
                          Keep in my browser (rules-only, nothing is sent)
                        </label>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Button variant="primary" onClick={() => void run()} disabled={phase === 'rules'} icon={<Play size={13} />}>
                          {phase === 'rules' ? 'Analysing…' : 'Analyse'}
                        </Button>
                        <span className="hidden sm:flex items-center gap-0.5"><Kbd>{MOD_KEY}</Kbd><Kbd>↵</Kbd></span>
                        {analysedText && <Button variant="ghost" onClick={() => { setText(analysedText); setEditing(false); }}>Cancel</Button>}
                        {text && <Button variant="ghost" icon={<Trash2 size={13} />} onClick={newRequest}>Clear</Button>}
                        <div className="ml-auto flex flex-wrap gap-1.5">
                          {SAMPLES.slice(0, 3).map((x) => <button key={x.id} onClick={() => loadSample(x.id)} className="h-6 px-2 rounded-full border border-line bg-surface text-[12px] text-ink-2 hover:bg-surface-2">{x.name}</button>)}
                        </div>
                      </div>
                      {dirty && analysedText && <p className="text-[12.5px] text-yellow">The text changed. Press Analyse to update the review.</p>}
                    </div>
                  ) : (
                    <>
                      <div className="p-5"><Original result={result} original={analysedText} active={active} onPick={onPickOriginal} plain={loading} /></div>
                      <div className="flex items-center gap-4 px-5 py-2.5 border-t border-line-subtle bg-surface text-[12.5px] text-ink-3 flex-wrap">
                        <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 h-[3px] rounded bg-green-line" />confirmed</span>
                        <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 h-[3px] rounded bg-yellow-line" />unclear</span>
                        <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 border-t border-dotted border-ink-4" />ignored (chat headers, quoted emails, signatures)</span>
                        <span className="ml-auto text-ink-4">Click or tap a highlight to find its point</span>
                      </div>
                    </>
                  )}
                </Card>

                {/* ---------------- right rail: checks */}
                <aside className="xl:col-start-2 xl:row-start-1 xl:row-span-4 xl:sticky xl:top-4 self-start space-y-4" aria-label="Checks">
                  {fresh ? (
                    <Card className="p-4 space-y-3">
                      <SectionTitle>How to start</SectionTitle>
                      <ol className="space-y-2.5 text-[13.5px]">
                        {[['Paste', 'a client message on the left.'], ['Review', 'what is confirmed, unclear or missing.'], ['Send', 'the questions and keep the brief.']].map(([h, t], i) => (
                          <li key={h} className="flex gap-2.5"><span className="grid place-items-center size-5 shrink-0 rounded-full border border-line bg-surface text-[11px] font-medium tabular-nums">{i + 1}</span><span><b>{h}</b> {t}</span></li>
                        ))}
                      </ol>
                      <p className="text-[12.5px] text-ink-3">Every point shows the client's exact words as proof. Anything not said stays “To be confirmed”.</p>
                    </Card>
                  ) : loading ? (
                    <Card className="p-4 space-y-3" aria-busy="true" aria-label="Reading your request">
                      <div className="skeleton h-14 rounded-lg" />
                      <div className="skeleton h-2" />
                      <div className="space-y-2.5 pt-1">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-4" style={{ width: `${90 - i * 12}%` }} />)}</div>
                      <p className="text-[12.5px] text-ink-3">Reading the request and checking every quote…</p>
                    </Card>
                  ) : (
                    <>
                  <Card id="verdict" className="p-3 space-y-3 scroll-mt-16">
                    <div className={cn('flex items-start gap-2.5 rounded-lg border px-3 py-2.5', blocked ? 'bg-yellow-bg border-yellow-line text-yellow' : 'bg-green-bg border-green-line text-green')}>
                      {blocked ? <TriangleAlert size={18} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0 animate-pop-in" />}
                      <div>
                        <div className="font-semibold text-[15px]">{empty ? 'Nothing to review yet' : blocked ? 'Needs answers' : 'Ready to start'}</div>
                        <div className="text-[12.5px] opacity-90">{empty ? 'Paste a project request.' : blocked ? `Blocking: ${blockers.join(', ')}` : 'Scope, price and deadline are settled.'}</div>
                      </div>
                    </div>
                    <div>
                      <div className="flex items-baseline justify-between mb-1.5"><span className="text-[13px] text-ink-2">Decisions settled</span><span className="tabular-nums text-[13px]"><b>{settledNow}</b><span className="text-ink-4"> / {ready.total}</span></span></div>
                      <Bar value={ready.total ? settledNow / ready.total : 0} />
                    </div>
                    <ul className="text-[13px] divide-y divide-line-subtle">
                      <Row label="Confirmed" value={s.confirmed} icon={<CheckCircle2 size={14} className="text-green" />} />
                      <Row label="Unclear" value={s.unclear} icon={<HelpCircle size={14} className="text-yellow" />} />
                      <Row label="Missing" value={s.missing} icon={<TriangleAlert size={14} className="text-red" />} />
                      {filledIds.size > 0 && <Row label="Filled in by you" value={filledIds.size} icon={<PencilLine size={14} className="text-accent" />} />}
                      <Row label="Conflicting answers" value={conflicts} icon={<TriangleAlert size={14} className={conflicts ? 'text-red' : 'text-ink-4'} />} />
                    </ul>
                    <div className="rounded-lg bg-surface px-3 py-2.5 text-[12.5px] space-y-1.5">
                      <div className="flex items-center gap-1.5 font-medium text-ink-2"><ShieldCheck size={14} className="text-green" /> Checked by code, in your browser</div>
                      {result.mode === 'full' ? (
                        <p className="text-ink-3">The model proposed <b className="text-ink">{s.proposed}</b> {s.proposed === 1 ? 'point' : 'points'}: {s.passed} passed, {s.corrected} corrected, {s.moved} moved to Unclear, {s.dropped} dropped, {s.rejected} rejected.</p>
                      ) : (
                        <p className="text-ink-3">Rules-only: vague words and labelled fields come from fixed lists. No model was used.</p>
                      )}
                      <button onClick={() => setProofOpen(true)} className="text-ink underline underline-offset-2 decoration-ink-4 hover:decoration-ink">See what was checked</button>
                    </div>
                  </Card>

                  <Card className="p-3 space-y-2">
                    <SectionTitle>Send to the client</SectionTitle>
                    <Button variant="primary" className="w-full" icon={<MessageSquareText size={14} />} onClick={() => void copy('WhatsApp message', wa)}>Copy for WhatsApp</Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button icon={<Mail size={14} />} onClick={() => void copy('Email', em)}>Email</Button>
                      <Button icon={<ClipboardCopy size={14} />} onClick={() => void copy('Brief', md)}>Brief</Button>
                    </div>
                    <Button variant="ghost" className="w-full" icon={<Download size={14} />} onClick={() => safeDownload(md)}>Download .md</Button>
                    <p className="text-[12px] text-ink-4">{chosen.length} question{chosen.length === 1 ? '' : 's'} selected{chosen.length > MESSAGE_QUESTION_CAP ? `; the message holds the ${MESSAGE_QUESTION_CAP} most important` : ''}. Nothing is sent automatically.</p>
                  </Card>
                    </>
                  )}
                </aside>

                {/* ---------------- sections */}
                <div className="xl:col-start-1 space-y-6">
                  {loading ? (
                    <div className="space-y-6" aria-busy="true" aria-label="Reading your request">
                      <section id="review" className="scroll-mt-16">
                        <SectionTitle>Review</SectionTitle>
                        <Card className="p-4 space-y-4">
                          {[0, 1, 2, 3].map((i) => (
                            <div key={i} className="space-y-2"><div className="skeleton h-4 w-40" /><div className="skeleton h-6" style={{ width: `${85 - i * 10}%` }} /></div>
                          ))}
                          <Thinking />
                        </Card>
                      </section>
                    </div>
                  ) : fresh ? (
                    <section aria-label="Samples">
                      <SectionTitle>Not sure what to paste? Start from a sample</SectionTitle>
                      <div className="grid sm:grid-cols-2 gap-3">
                        {SAMPLES.map((x) => (
                          <button key={x.id} onClick={() => loadSample(x.id)} className="text-left rounded-xl border border-line bg-canvas p-3 hover:bg-surface hover:border-[#d5d9df] transition-colors shadow-xs">
                            <div className="flex items-center gap-2.5"><Avatar name={x.name} size={28} square /><div className="min-w-0"><div className="font-medium truncate">{x.name}</div><div className="text-[12.5px] text-ink-3 truncate">{x.hint}</div></div></div>
                          </button>
                        ))}
                      </div>
                    </section>
                  ) : empty ? (
                    <Card><Empty icon={<FileText size={18} />} title="No project details found"
                      body="That text does not look like a project request. Try a sample from the sidebar, or paste a real client message."
                      action={<Button variant="primary" onClick={() => setEditing(true)}>Edit the text</Button>} /></Card>
                  ) : (
                    <>
                      <section id="review" className="scroll-mt-16 animate-rise" style={{ animationDelay: '0ms' }}>
                        <SectionTitle action={<button onClick={() => document.getElementById('brief')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="text-[12.5px] text-ink-3 hover:text-ink underline underline-offset-2 decoration-ink-4 inline-flex items-center gap-1"><PencilLine size={12} />Fill in or edit the brief ↓</button>}>Review</SectionTitle>
                        <Review result={result} activeKey={activeDecision ? `d:${activeDecision}` : null} flash={flash} onPick={(d) => focusDecision(d)} onPickPoint={onPickPoint} />
                      </section>

                      <section id="brief" className="scroll-mt-16 animate-rise" style={{ animationDelay: '90ms' }}>
                        <SectionTitle action={
                          <span className="flex items-center gap-1.5">
                            <span className="hidden md:inline text-[12px] text-ink-4 mr-1">Built only from verified quotes. Edit any line.</span>
                            <Button size="sm" icon={<Download size={13} />} onClick={() => { if (stale) { staleToast(); return; } download('project-brief.md', md); toast.success('Brief downloaded as project-brief.md'); }}>Download</Button>
                            <Button size="sm" icon={<Printer size={13} />} onClick={safePrint}>Print / PDF</Button>
                          </span>}>Brief and checklist</SectionTitle>
                        <Card className="overflow-hidden">
                          <Brief lines={lines} edits={edits} activeId={activeDecision}
                            onEdit={(id, v) => setEdits((e) => { const n = { ...e }; if (v === null) delete n[id]; else n[id] = v; return n; })}
                            onTrace={onTraceLine} />
                          <div className="border-t border-line bg-surface px-4 h-9 flex items-center text-[12px] font-medium uppercase tracking-[0.04em] text-ink-3">Deliverables checklist</div>
                          <Checklist items={checklistOut} checks={checks} onToggle={(id, v) => setChecks((c) => ({ ...c, [id]: v }))} />
                        </Card>
                      </section>

                      <section id="questions" className="scroll-mt-16 animate-rise" style={{ animationDelay: '180ms' }}>
                        <SectionTitle>Questions for the client</SectionTitle>
                        <Card className="overflow-hidden">
                          <Questions qs={openQuestions} selected={picked} onToggle={(id, v) => setPicked((p) => ({ ...p, [id]: v }))} />
                          {openQuestions.length > 0 && (
                            <div className="border-t border-line bg-surface p-4">
                              <div className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-3 mb-2">Message preview · {Math.min(chosen.length, MESSAGE_QUESTION_CAP)} of {chosen.length} selected questions</div>
                              <pre tabIndex={0} aria-label="Message preview" className="msg whitespace-pre-wrap font-sans text-[14px] leading-[21px] rounded-xl rounded-tl-sm border border-green-line bg-green-bg px-4 py-3 max-w-[560px] max-h-[320px] overflow-auto">{wa}</pre>
                              <div className="mt-3 flex gap-2 flex-wrap">
                                <Button variant="primary" icon={<MessageSquareText size={14} />} onClick={() => void copy('WhatsApp message', wa)}>Copy for WhatsApp</Button>
                                <Button icon={<Mail size={14} />} onClick={() => void copy('Email', em)}>Copy as email</Button>
                              </div>
                            </div>
                          )}
                        </Card>
                      </section>
                    </>
                  )}
                  <footer className="text-[12.5px] text-ink-4 pb-6 space-y-1">
                    <p>{keepLocal ? 'In rules-only mode nothing you paste leaves your browser.' : 'Your text is sent to a model provider to be analysed unless you tick “Keep in my browser”. We keep no database: the server holds the result in memory for up to an hour, and a draft stays in your browser.'} Built for the CodeOfDuty Hackathon by <button onClick={() => setTeam('modal')} className="underline underline-offset-2 decoration-ink-4 hover:text-ink">team kuchnhipta</button>, with AI coding assistance; all libraries and models are listed in the README.</p>
                  </footer>
                </div>
              </div>
            </div>
          </Page>
        </div>
      </div>

      <MobileNav items={[
        { label: 'Request', icon: MOBILE_ICONS.request, to: 'request' }, { label: 'Review', icon: MOBILE_ICONS.review, to: 'review' },
        { label: 'Brief', icon: MOBILE_ICONS.brief, to: 'brief' }, { label: 'Questions', icon: MOBILE_ICONS.questions, to: 'questions' },
      ]} />
      {/* Mounted only while open, so the chunk is requested on first use. A failed chunk closes it and toasts. */}
      {paletteOpen && (
        <ErrorBoundary onError={() => { setPaletteOpen(false); toast.error('Quick actions could not load. Check your connection and try ' + MOD_KEY + 'K again.'); }} fallback={() => null}>
          <Suspense fallback={null}><CommandPalette setOpen={setPaletteOpen} actions={palette} /></Suspense>
        </ErrorBoundary>
      )}
      {/* Always mounted when there is a result (hidden by index.css until printing) so window.print() finds it at once.
          See PrintView.tsx for why it is a separate document. */}
      {!nothing && !loading && !fresh && !empty && (
        <PrintView title={title} typeLabel={TYPE_LABEL[result.projectType]} lines={finalLines} checklist={checklistOut} questions={chosen.slice(0, MESSAGE_QUESTION_CAP)}
          source={result.source} edited={Object.keys(edits).length > 0} />
      )}
      <Toaster position="bottom-right" toastOptions={{ className: '!rounded-xl !border-line !shadow-[var(--shadow-pop)] !text-[13.5px]' }} />

      {team && <TeamDialog modal={team === 'modal'} onClose={closeTeam} />}

      <Drawer open={proofOpen} onClose={() => setProofOpen(false)} label="How was this checked?" width={600}>
        <div className="px-5 pt-5 pb-3"><h2 className="text-[17px] font-semibold tracking-[-0.01em]">How was this checked?</h2>
          <p className="text-[13px] text-ink-3 mt-0.5">The model proposes. Code decides. Here is every proposal and what happened to it.</p></div>
        <div className="flex-1 overflow-y-auto scrollbar-thin"><Proof result={result} /></div>
      </Drawer>
      <Drawer open={howOpen} onClose={() => setHowOpen(false)} label="How it works" width={520}>
        <div className="px-5 pt-5 pb-6 space-y-4 overflow-y-auto">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">How it works</h2>
          <ol className="space-y-3 text-[14px]">
            {[
              ['Paste', 'the client\'s message: plain text, an email or a copied WhatsApp chat. Chat headers, quoted emails and common signature forms are ignored.'],
              ['Review', 'the result: every point is Confirmed, Unclear or Missing. Confirmed and Unclear points carry the client\'s exact words. Click or tap a highlight to find its point, or a point to find its words.'],
              ['Edit', 'the brief. It contains only verified quotes; everything else says “To be confirmed”. Your edits are tagged User-edited.'],
              ['Send', 'the questions: copy them as a WhatsApp message or email. Nothing is sent automatically.'],
            ].map(([h, b], i) => (
              <li key={h} className="flex gap-3"><span className="grid place-items-center size-6 shrink-0 rounded-full border border-line bg-surface text-[12px] font-medium tabular-nums">{i + 1}</span><span><b>{h}</b> {b}</span></li>
            ))}
          </ol>
          <Card className="p-3 text-[13px] text-ink-2 space-y-2">
            <div className="font-medium text-ink">The model proposes, code decides</div>
            <p>The model returns only choices and quote fragments, never prose. Code checks every quote exists in your text, catches negation (“I don't need…”), someone else's price, hedges and conflicting numbers, and builds the brief from templates.</p>
            <p className="text-ink-3">What code cannot guarantee: a real quote can still carry the wrong label. That is why every point is one click from its source, and you have the final say.</p>
          </Card>
          <Card className="p-3 text-[13px] text-ink-2 space-y-2">
            <div className="font-medium text-ink">Measured, not just claimed</div>
            <p>We wrote 40 client messages (clear, vague, negated, Hinglish, with hidden instructions) and the answers a careful freelancer would expect. 15 were used to tune the prompt; 25 were kept back and run once. A second, fresh set of 25 was run once afterwards.</p>
            <ul className="space-y-1 text-ink-2">
              <li><b className="tabular-nums">93.8%</b> of decisions on the held-out 25 matched the expected status on the first run (122 of 130).</li>
              <li>All <b className="tabular-nums">93</b> Confirmed quotes on that run were found in the client's text. A real quote can still carry the wrong label.</li>
              <li>The mistakes we found are listed in the repository, not hidden: <span className="font-mono text-[12px]">samples/gold/PROMPT-LOG.md</span>.</li>
            </ul>
            <p className="text-ink-3">The expected answers were drafted with AI help and checked by two teammates (one label is still contested), so treat the figures as provisional.</p>
          </Card>
          <div className="flex gap-2"><Chip tone="green">Confirmed: stated explicitly</Chip><Chip tone="yellow">Unclear: vague or soft</Chip><Chip tone="red">Missing: not mentioned</Chip></div>
        </div>
      </Drawer>
    </>
  );
}

function Row({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 py-1.5"><span className="shrink-0">{icon}</span><span className="text-ink-2">{label}</span><span className="ml-auto tabular-nums font-medium">{value}</span></li>
  );
}
