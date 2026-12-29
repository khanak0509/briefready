import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { API_MESSAGES, ApiError, fetchProposal } from './api';
import { copyText, download } from './clipboard';
import {
  briefMarkdown, buildBrief, buildChecklist, buildQuestions, questionsText, readiness, type BriefLine,
} from './core/compose';
import type { AnalysisResult, DecisionResult, Point, ProjectType, Proposal } from './core/types';
import { maskNoise } from './core/rules';
import { analyze } from './core/verify';
import { SAMPLES } from './samples';
import Original from './ui/Original';
import { Brief, Checklist, Pill, Proof, Questions, Review } from './ui/Sections';

const MAX = 6000;
const TYPE_LABEL: Record<ProjectType, string> = { website: 'Website', app: 'Mobile or web app', other: 'Other (logo, video, writing…)' };
type Phase = 'idle' | 'rules' | 'done' | 'failed';

export default function App() {
  const first = SAMPLES[0];
  const [text, setText] = useState(first.text);
  const [analysedText, setAnalysedText] = useState(first.text);
  const [proposal, setProposal] = useState<Proposal | null>(first.proposal);
  const [typeSel, setTypeSel] = useState<ProjectType | 'auto'>('auto');
  const [result, setResult] = useState<AnalysisResult>(() => analyze(first.text, first.proposal));
  const [phase, setPhase] = useState<Phase>('done');
  const [banner, setBanner] = useState<{ kind: 'sample' | 'model' | 'rules' | 'warn' | 'busy'; msg: string } | null>(
    { kind: 'sample', msg: 'This is a cached sample result. Paste your own request on the left and press Analyse.' });
  const [keepLocal, setKeepLocal] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [active, setActive] = useState<string[]>([]);
  const [activeDecision, setActiveDecision] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollOriginal = useRef(false);

  const dirty = text !== analysedText;
  const lines = useMemo(() => buildBrief(result), [result]);
  const checklist = useMemo(() => buildChecklist(lines), [lines]);
  const questions = useMemo(() => buildQuestions(result), [result]);
  const ready = useMemo(() => readiness(result), [result]);

  // restore a saved draft (text and edits stay on this device only)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('briefready.draft');
      if (!raw) return;
      const d = JSON.parse(raw) as { text?: string; edits?: Record<string, string> };
      if (typeof d.text === 'string' && d.text.trim() && d.text !== first.text) { setText(d.text); setBanner({ kind: 'warn', msg: 'Your last draft was restored. Press Analyse to review it again.' }); }
      if (d.edits) setEdits(d.edits);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try { localStorage.setItem('briefready.draft', JSON.stringify({ text, edits })); } catch { /* storage may be blocked */ }
  }, [text, edits]);

  useEffect(() => {
    if (!scrollOriginal.current) return;
    scrollOriginal.current = false;
    document.querySelector('.original [data-active="1"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 1800); return () => clearTimeout(t); } }, [toast]);

  const effectiveType = typeSel === 'auto' ? undefined : typeSel;

  const run = useCallback(async () => {
    const t = text.slice(0, MAX);
    if (t.trim().length < 3) { setBanner({ kind: 'warn', msg: 'Paste a client request first (a few words at least).' }); return; }
    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;
    setAnalysedText(text); setActive([]); setActiveDecision(null);
    setProposal(null);
    const rules = analyze(t, null, { projectType: effectiveType });
    setResult(rules);
    const over = text.length > MAX ? ` Only the first ${MAX.toLocaleString()} characters were used.` : '';
    if (keepLocal) {
      setPhase('done'); setBanner({ kind: 'rules', msg: `Rules-only mode (nothing left your browser). Features and responsibilities need the model.${over}` });
      return;
    }
    setPhase('rules');
    setBanner({ kind: 'busy', msg: `Rule-based results are shown now. The model is refining them…${over}` });
    const timer = setTimeout(() => ctl.abort(), 22000);
    try {
      const reply = await fetchProposal(maskNoise(t).masked, ctl.signal);
      if (abortRef.current !== ctl) return;
      setProposal(reply.proposal);
      setResult(analyze(t, reply.proposal, { projectType: effectiveType }));
      setPhase('done');
      setBanner({ kind: 'model', msg: `Model result merged (${(reply.ms / 1000).toFixed(1)} s${reply.cached ? ', cached' : ''}). Every quote below was checked against your text.${over}` });
    } catch (e) {
      if (abortRef.current !== ctl) return;
      const code = e instanceof ApiError ? e.code : 'provider';
      setPhase('failed');
      setBanner({ kind: 'warn', msg: `${API_MESSAGES[code] ?? 'The model is unavailable'}, so this is the rules-only result: vague words, labelled fields and the checklist. Features and responsibilities need the model.${over}` });
    } finally { clearTimeout(timer); }
  }, [text, keepLocal, effectiveType]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void run(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [run]);

  const loadSample = (id: string) => {
    const s = SAMPLES.find((x) => x.id === id)!;
    abortRef.current?.abort();
    setText(s.text); setAnalysedText(s.text); setProposal(s.proposal); setTypeSel('auto');
    setResult(analyze(s.text, s.proposal)); setPhase('done');
    setEdits({}); setChecks({}); setPicked({}); setActive([]); setActiveDecision(null);
    setBanner({ kind: 'sample', msg: `Cached sample: “${s.name}”. Edit the text or paste your own, then press Analyse.` });
  };

  const changeType = (v: ProjectType | 'auto') => {
    setTypeSel(v);
    const t = analysedText.slice(0, MAX);
    setResult(analyze(t, proposal, { projectType: v === 'auto' ? undefined : v }));
  };

  // ---- two-way tracing
  const focusDecision = (d: DecisionResult, fromOriginal = false) => {
    const ids = d.pointIds.length ? d.pointIds : [`cue:${d.id}`];
    setActive(ids); setActiveDecision(d.id);
    scrollOriginal.current = !fromOriginal;
    if (fromOriginal) {
      setFlash(d.id); setTimeout(() => setFlash(null), 1300);
      document.getElementById(`card-${d.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };
  const onPickOriginal = (pids: string[], cue: string | null) => {
    const pt = result.points.find((p) => p.id === pids[0]);
    const d = result.decisions.find((x) => (pt && x.id === pt.decisionId) || (cue && x.id === cue));
    if (d) focusDecision(d, true);
    else { setActive(pids); setActiveDecision(null); }
  };
  const onTraceLine = (l: BriefLine) => {
    const d = result.decisions.find((x) => x.id === l.decisionId);
    if (d) focusDecision(d);
  };
  const onPickPoint = (p: Point) => { setActive([p.id]); setActiveDecision(null); scrollOriginal.current = true; };

  // ---- output
  const finalLines = lines.map((l) => (edits[l.decisionId] !== undefined ? { ...l, text: edits[l.decisionId] } : l));
  const chosen = questions.filter((q) => picked[q.decisionId] ?? q.priority <= 2);
  const wa = questionsText(chosen, 'whatsapp');
  const em = questionsText(chosen, 'email');
  const checklistOut = checklist.map((c) => ({ ...c, done: checks[c.decisionId] ?? c.done }));
  const md = briefMarkdown(result, finalLines, checklistOut);

  const copy = async (label: string, value: string) => setToast((await copyText(value)) ? `${label} copied` : 'Copy failed. Select the text and copy it manually.');

  const empty = result.points.length === 0 && result.decisions.every((d) => d.status === 'missing');

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>BriefReady</h1>
          <p className="tag-line">Turn a vague client request into a brief that shows its proof.</p>
        </div>
        <details className="how">
          <summary>How it works</summary>
          <ol>
            <li><b>Paste</b> the client's message.</li>
            <li><b>Review</b>: every point is Confirmed, Unclear or Missing, with the client's own words as proof. Click anything to trace it.</li>
            <li><b>Copy</b> the brief and the questions to send. Nothing is invented: unknowns say “To be confirmed”.</li>
          </ol>
          <p className="small">The AI only proposes. Code checks every quote against your text and builds the brief from verified quotes.</p>
        </details>
      </header>

      <main className="cols">
        <section className="left" aria-label="Request">
          <div className="panel sticky">
            <label htmlFor="req" className="lbl">Paste the client's request</label>
            <div className="chips" role="group" aria-label="Samples">
              {SAMPLES.map((s) => (
                <button key={s.id} className="chip" onClick={() => loadSample(s.id)} title={s.hint}>{s.name}</button>
              ))}
            </div>
            <textarea
              id="req" value={text} onChange={(e) => setText(e.target.value)} rows={9} maxLength={MAX + 500}
              placeholder={'Example: “Need a modern website for my shop, quickly. Budget is flexible.”'} spellCheck={false}
            />
            <div className="row">
              <span className={`small ${text.length > MAX ? 'warn-t' : ''}`}>{text.length.toLocaleString()} / {MAX.toLocaleString()}</span>
              <label className="small inline">Project type{' '}
                <select value={typeSel} onChange={(e) => changeType(e.target.value as ProjectType | 'auto')}>
                  <option value="auto">Auto ({TYPE_LABEL[result.projectType]})</option>
                  <option value="website">Website</option><option value="app">App</option><option value="other">Other</option>
                </select>
              </label>
            </div>
            <label className="small inline check">
              <input type="checkbox" checked={keepLocal} onChange={(e) => setKeepLocal(e.target.checked)} />
              Keep in my browser (rules-only, nothing is sent)
            </label>
            <div className="row">
              <button className={`primary ${dirty ? 'pulse' : ''}`} onClick={() => void run()} disabled={phase === 'rules'}>
                {phase === 'rules' ? 'Analysing…' : 'Analyse'}
              </button>
              <button className="ghost" onClick={() => { abortRef.current?.abort(); setText(''); setProposal(null); setResult(analyze('', null)); setAnalysedText(''); setBanner(null); setEdits({}); setPhase('idle'); }}>Clear</button>
              <span className="small hint">Ctrl/⌘ + Enter</span>
            </div>
            {dirty && <p className="small warn-t">The text changed. Press Analyse to update the review.</p>}
            <h3 className="lbl">Original, with proof</h3>
            <p className="small muted">Green = confirmed, amber = unclear. Click a highlight to find its point. Greyed text (chat headers, quoted emails, signatures) was ignored.</p>
            <Original result={result} original={analysedText} active={active} onPick={onPickOriginal} />
          </div>
        </section>

        <section className="right" aria-label="Result" aria-live="polite">
          {banner && <div className={`banner ${banner.kind}`} role="status">{phase === 'rules' && <span className="spin" aria-hidden />}{banner.msg}</div>}

          {empty ? (
            <div className="panel empty">
              <h3>Nothing to review yet</h3>
              <p>That text has no project details I can find. Try a sample on the left, or paste a real client message.</p>
            </div>
          ) : (
            <>
              <div className="panel summary">
                <div className="meter" aria-label={`${ready.settled} of ${ready.total} decisions settled`}>
                  <div style={{ width: `${ready.pct}%` }} />
                </div>
                <p className="big"><b>{ready.settled}</b> of <b>{ready.total}</b> decisions settled <span className="muted">· {TYPE_LABEL[result.projectType]}</span></p>
                <p className="chipsrow">
                  <Pill status="confirmed" /> {result.stats.confirmed}&nbsp;&nbsp;
                  <Pill status="unclear" /> {result.stats.unclear}&nbsp;&nbsp;
                  <Pill status="missing" /> {result.stats.missing}
                </p>
                {ready.blockers.length > 0
                  ? <p className="small"><b>Still blocking scope, price or deadline:</b> {ready.blockers.join(', ')}</p>
                  : <p className="small"><b>No blockers left.</b> The essentials are settled.</p>}
              </div>

              <h2>1 · Review</h2>
              <Review result={result} activeKey={activeDecision ? `d:${activeDecision}` : null} flash={flash} onPick={(d) => focusDecision(d)} onPickPoint={onPickPoint} />

              <h2>2 · Brief and checklist <span className="small muted">editable</span></h2>
              <div className="panel">
                <p className="small muted">Built only from verified quotes. Everything else says “To be confirmed”. Click a label to see its source; edit any value (it is then tagged User-edited).</p>
                <Brief lines={lines} edits={edits} activeId={activeDecision}
                  onEdit={(id, v) => setEdits((e) => { const n = { ...e }; if (v === null) delete n[id]; else n[id] = v; return n; })}
                  onTrace={onTraceLine} />
                <h4 className="grp plain">Deliverables checklist</h4>
                <Checklist items={checklist} checks={checks} onToggle={(id, v) => setChecks((c) => ({ ...c, [id]: v }))} />
                <div className="row actions">
                  <button className="primary" onClick={() => void copy('Brief', md)}>Copy brief (Markdown)</button>
                  <button className="ghost" onClick={() => download('project-brief.md', md)}>Download .md</button>
                  <button className="ghost" onClick={() => void copy('Checklist', checklistOut.map((c) => `${c.done ? '[x]' : '[ ]'} ${c.text}`).join('\n'))}>Copy checklist</button>
                </div>
              </div>

              <h2>3 · Questions for the client</h2>
              <div className="panel">
                <Questions qs={questions} selected={picked} onToggle={(id, v) => setPicked((p) => ({ ...p, [id]: v }))} />
                {questions.length > 0 && (
                  <>
                    <h4 className="grp plain">Message preview <span className="small muted">({chosen.length} questions)</span></h4>
                    <pre className="msg">{wa}</pre>
                    <div className="row actions">
                      <button className="primary" onClick={() => void copy('WhatsApp message', wa)}>Copy for WhatsApp</button>
                      <button className="ghost" onClick={() => void copy('Email', em)}>Copy as email</button>
                    </div>
                  </>
                )}
              </div>

              <details className="panel proofbox">
                <summary>How was this checked? <span className="small muted">Proof view</span></summary>
                <Proof result={result} />
              </details>
            </>
          )}
        </section>
      </main>

      <footer>
        <p>
          BriefReady · built for the CodeOfDuty Hackathon. {keepLocal ? 'Nothing you paste leaves your browser in rules-only mode.' : 'Your text is sent to a model provider to be analysed unless you tick “Keep in my browser”. We do not store it.'}
          {' '}Developed with AI assistance (Claude Code); all libraries and models are listed in the README.
        </p>
      </footer>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
