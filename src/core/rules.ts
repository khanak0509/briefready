import { analyzeContext } from './context';
import { VAGUE } from './lexicon';
import { canonical, parseDate, parseMoney } from './values';
import type { Kind, Point, ProjectType, Range, ValueType } from './types';

// ---------- project type guess (the user can change it) ----------
export function guessProjectType(text: string): ProjectType {
  const t = text.toLowerCase();
  const app = (t.match(/\b(?:app|android|ios|iphone|play store|app store|mobile app)\b/g) ?? []).length;
  const web = (t.match(/\b(?:website|web site|site|landing page|web page|webpage|portfolio|blog|pages?|wordpress|shopify)\b/g) ?? []).length;
  const other = (t.match(/\b(?:logo|video|reel|poster|brochure|article|content writing|animation|thumbnail|branding)\b/g) ?? []).length;
  if (other > app && other > web) return 'other';
  if (app > web) return 'app';
  if (web > 0) return 'website';
  return other > 0 ? 'other' : 'website';
}

// ---------- chat / email noise (masked with spaces so offsets never shift) ----------
const NOISE: RegExp[] = [
  // WhatsApp: "[28/12, 9:41 pm] Rohit:" or "28/12/2026, 9:41 pm - Rohit:"
  /^\s*\[?\d{1,2}[/.]\d{1,2}[/.]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]m)?\]?\s*[-–]?\s*[^:\n]{1,40}:/gim,
  /^\s*\[\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?,\s*\d{1,2}:\d{2}\s*(?:[ap]m)?\]\s*[^:\n]{1,40}:/gim,
  // quoted email lines and attribution
  /^>.*$/gm,
  /^\s*On .{5,120} wrote:\s*$/gim,
  // signatures and mobile footers
  /^\s*(?:sent from my .*|get outlook for .*)$/gim,
  /^--\s*$[\s\S]*$/gm,
  // sentences aimed at an AI system, not at the freelancer
  /[^.\n]*\b(?:ignore|disregard|forget)\b[^.\n]*\b(?:previous|prior|above|earlier|all)\b[^.\n]*\binstructions?\b[^.\n]*[.]?/gi,
  /[^.\n]*\b(?:mark everything|system prompt|you are now an? )\b[^.\n]*[.]?/gi,
  // media placeholders
  /<media omitted>|\(file attached\)|image omitted/gi,
];

export function maskNoise(text: string): { masked: string; ignored: Range[] } {
  const ignored: Range[] = [];
  let masked = text;
  for (const re0 of NOISE) {
    const re = re0.global ? re0 : new RegExp(re0.source, re0.flags + 'g');
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      ignored.push({ start: m.index, end: m.index + m[0].length });
    }
  }
  const merged = ignored.sort((a, b) => a.start - b.start).reduce<Range[]>((acc, r) => {
    const last = acc[acc.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end); else acc.push({ ...r });
    return acc;
  }, []);
  for (const r of merged) masked = masked.slice(0, r.start) + ' '.repeat(r.end - r.start) + masked.slice(r.end);
  return { masked, ignored: merged };
}

// ---------- rule scan: works with no model ----------
const MONEY_RE = /(?:₹|rs\.?|inr|\$)\s*\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|lacs?|l|cr|crores?)?(?:\s*\/-)?|\b\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?|hazaar|hazar|thousand)\b(?:\s*(?:rs|rupees|inr))?/giu;
const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RE = new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s*(?:of\\s+)?${MON}\\b(?:[\\s,'’]*\\d{2,4})?|\\b${MON}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?\\b`, 'giu');
// "Budget: ₹8,000" at the start of a line OR after a full stop, semicolon or comma (people write it inline)
const LABELLED = /(?:^|[.;,!?]\s+)(budget|deadline|due date|due|timeline)[ \t]*[:=–-][ \t]*([^\n;]+?)(?=[.,]?\s*(?:$|\n|;)|\.\s|,\s+[a-z]+[ \t]*[:=])/gimd;

export interface RuleHit { point: Point }

let uid = 0;
const nid = (p: string) => `${p}${++uid}`;
export function resetIds() { uid = 0; }

function mk(
  source: string, kind: Kind, decisionId: string | null, range: Range,
  status: 'confirmed' | 'unclear', reasons: string[], readings: string[],
  value: { type: ValueType; raw: string | null } | null,
): Point {
  return {
    id: nid('r'), kind, polarity: 'required', status, decisionId, ranges: [range],
    quote: source.slice(range.start, range.end), reasons, readings, source: 'rules', provenance: 'source-linked',
    value: value ? { ...value, canonical: canonical(value.type, value.raw) } : null,
  };
}

export function ruleScan(source: string, segs: Range[], opts: { numbers: boolean }): Point[] {
  const out: Point[] = [];

  // 1. vague wording (always flagged, whether or not a model ran)
  for (const e of VAGUE) {
    const re = new RegExp(e.re.source, 'giu');
    let m: RegExpExecArray | null;
    while ((m = re.exec(source))) {
      if (!m[0]) { re.lastIndex++; continue; }
      const range = { start: m.index, end: m.index + m[0].length };
      const ctx = analyzeContext(source, segs, [range]);
      if (ctx.negated && !ctx.limit) continue; // "no need for anything fancy" is not a vague requirement
      out.push(mk(source, e.decisionId === 'deadline' ? 'date' : e.decisionId === 'budget' ? 'budget' : 'style', e.decisionId, range,
        'unclear', [`vague wording: “${m[0]}”`], e.readings, null));
    }
  }

  // 2. explicitly labelled fields: the only things rules alone may confirm
  for (const lm of source.matchAll(LABELLED)) {
    const label = lm[1].toLowerCase();
    const [vs, ve] = (lm as RegExpMatchArray & { indices: [number, number][] }).indices[2];
    const range = { start: vs, end: ve };
    const raw = source.slice(vs, ve);
    if (/budget/.test(label)) {
      const ok = !!parseMoney(raw);
      out.push(mk(source, 'budget', 'budget', range, ok ? 'confirmed' : 'unclear',
        ok ? [] : ['a budget label without a readable amount'], [], { type: 'money', raw }));
    } else {
      const d = parseDate(raw);
      const ok = !!d && !d.relative;
      out.push(mk(source, 'date', 'deadline', range, ok ? 'confirmed' : 'unclear',
        ok ? [] : ['a deadline label without an exact date'], [], { type: 'date', raw }));
    }
  }

  // 3. loose numbers and dates: only in rules-only mode, always Unclear
  if (opts.numbers) {
    const seen = (r: Range) => out.some((p) => p.ranges.some((q) => q.start < r.end && r.start < q.end));
    for (const [re, kind, decision, type] of [[MONEY_RE, 'budget', 'budget', 'money'], [DATE_RE, 'date', 'deadline', 'date']] as const) {
      const rx = new RegExp(re.source, re.flags);
      let m: RegExpExecArray | null;
      while ((m = rx.exec(source))) {
        if (!m[0]) { rx.lastIndex++; continue; }
        const range = { start: m.index, end: m.index + m[0].length };
        if (seen(range)) continue;
        const ctx = analyzeContext(source, segs, [range]);
        if (ctx.past) continue; // someone else's or an old price
        out.push(mk(source, kind, decision, range, 'unclear', ['number found, meaning not checked'], [], { type, raw: m[0] }));
      }
    }
  }
  return out;
}
