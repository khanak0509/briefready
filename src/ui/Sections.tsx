import { decisionById } from '../core/checklist';
import type { BriefLine, CheckItem, Question } from '../core/compose';
import { TBC } from '../core/compose';
import type { AnalysisResult, DecisionResult, Point, ProofEntry } from '../core/types';

const PILL: Record<string, string> = { confirmed: '✓ Confirmed', unclear: '? Unclear', missing: '○ Missing' };
export const Pill = ({ status }: { status: string }) => <span className={`pill ${status}`}>{PILL[status]}</span>;

// ------------------------------------------------------------------ review
interface ReviewProps {
  result: AnalysisResult;
  activeKey: string | null;
  flash: string | null;
  onPick: (d: DecisionResult) => void;
  onPickPoint: (p: Point) => void;
}

function sourceTag(p: Point) {
  return p.source === 'rules' ? 'found by word list' : 'quote verified';
}

export function Review({ result, activeKey, flash, onPick, onPickPoint }: ReviewProps) {
  const groups: ('confirmed' | 'unclear' | 'missing')[] = ['confirmed', 'unclear', 'missing'];
  const ids = new Set(result.decisions.map((d) => d.id));
  const stray = result.points.filter((p) => p.status === 'unclear' && p.source === 'rules' && (!p.decisionId || !ids.has(p.decisionId)));
  const otherConfirmed = result.points.filter((p) => p.status === 'confirmed' && p.source === 'model' && (!p.decisionId || !ids.has(p.decisionId)));
  return (
    <div className="review">
      {groups.map((g) => {
        const ds = result.decisions.filter((d) => d.status === g);
        if (!ds.length && !(g === 'unclear' && stray.length) && !(g === 'confirmed' && otherConfirmed.length)) return null;
        return (
          <section key={g} aria-label={`${PILL[g]} points`}>
            <h4 className={`grp ${g}`}>{PILL[g]} <span>{ds.length + (g === 'unclear' ? stray.length : 0) + (g === 'confirmed' ? otherConfirmed.length : 0)}</span></h4>
            {ds.map((d) => {
              const def = decisionById(d.id)!;
              const pts = d.pointIds.map((id) => result.points.find((p) => p.id === id)!).filter(Boolean);
              const key = `d:${d.id}`;
              const excluded = pts.some((p) => p.polarity === 'excluded' && p.status === 'confirmed');
              return (
                <article
                  key={d.id} id={`card-${d.id}`} tabIndex={0}
                  className={`card ${g} ${activeKey === key ? 'active' : ''} ${flash === d.id ? 'flash' : ''}`}
                  onClick={() => onPick(d)}
                  onKeyDown={(e) => { if (e.key === 'Enter') onPick(d); }}
                >
                  <div className="card-head"><strong>{def.title}</strong>{excluded && <span className="tag">not needed</span>}
                    {pts.some((p) => p.source === 'rules') && <span className="tag soft">rules</span>}
                  </div>
                  {g === 'missing' && <p className="muted">Not mentioned in the request. {def.why}</p>}
                  {pts.map((p) => (
                    <div key={p.id} className="evidence">
                      <q>{p.quote}</q>
                      <span className="tag soft">{sourceTag(p)}</span>
                      {p.value?.raw && p.status === 'confirmed' && <span className="tag">{p.value.raw}</span>}
                      {p.reasons.map((x) => <p key={x} className="why">{x}</p>)}
                      {p.readings.length > 0 && <p className="readings">Could mean: {p.readings.join(' · ')}</p>}
                    </div>
                  ))}
                  {!pts.length && d.cue && (
                    <div className="evidence">
                      <q>{result.source.slice(d.cue.start, d.cue.end).trim()}</q>
                      <span className="tag soft">found by cue scan</span>
                      <p className="why">{d.negatedCue ? 'This looks like something the client does not need. Worth confirming.' : 'Mentioned, but nothing specific enough to settle it.'}</p>
                    </div>
                  )}
                </article>
              );
            })}
            {g === 'confirmed' && otherConfirmed.map((p) => (
              <article key={p.id} className="card confirmed" onClick={() => onPickPoint(p)} tabIndex={0}>
                <div className="card-head"><strong>Other stated point</strong></div>
                <div className="evidence"><q>{p.quote}</q><span className="tag soft">quote verified</span></div>
              </article>
            ))}
            {g === 'unclear' && stray.map((p) => (
              <article key={p.id} className="card unclear" onClick={() => onPickPoint(p)} tabIndex={0}>
                <div className="card-head"><strong>Vague wording</strong><span className="tag soft">rules</span></div>
                <div className="evidence"><q>{p.quote}</q>
                  {p.reasons.map((x) => <p key={x} className="why">{x}</p>)}
                  {p.readings.length > 0 && <p className="readings">Could mean: {p.readings.join(' · ')}</p>}
                </div>
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ brief
interface BriefProps {
  lines: BriefLine[];
  edits: Record<string, string>;
  onEdit: (id: string, v: string | null) => void;
  onTrace: (line: BriefLine) => void;
  activeId: string | null;
}
export function Brief({ lines, edits, onEdit, onTrace, activeId }: BriefProps) {
  return (
    <div className="brief" role="list">
      {lines.map((l) => {
        const edited = edits[l.decisionId] !== undefined;
        const value = edited ? edits[l.decisionId] : l.text;
        const tbc = !edited && l.text === TBC;
        return (
          <div role="listitem" key={l.decisionId} className={`brief-row ${activeId === l.decisionId ? 'active' : ''}`}>
            <button className="trace" onClick={() => onTrace(l)} title="Show where this came from">{l.label}</button>
            <div className="cell">
              <input
                aria-label={l.label} className={tbc ? 'tbc' : ''} value={value}
                onChange={(e) => onEdit(l.decisionId, e.target.value)}
              />
              {!edited && l.status === 'unclear' && l.quote && <span className="note">unclear: <q>{l.quote.length > 90 ? l.quote.slice(0, 89) + '…' : l.quote}</q></span>}
            </div>
            <span className={`tag ${edited ? 'user' : l.provenance === 'checklist-derived' ? 'check' : 'src'} ${!edited && l.status === 'unclear' ? 'unc' : ''}`}>
              {edited ? 'User-edited' : l.provenance === 'checklist-derived' ? 'Checklist-derived' : 'Source-linked'}
            </span>
            {edited && <button className="link" onClick={() => onEdit(l.decisionId, null)}>reset</button>}
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ checklist
export function Checklist({ items, checks, onToggle }: { items: CheckItem[]; checks: Record<string, boolean>; onToggle: (id: string, v: boolean) => void }) {
  return (
    <ul className="checklist">
      {items.map((c) => {
        const done = checks[c.decisionId] ?? c.done;
        return (
          <li key={c.decisionId}>
            <label><input type="checkbox" checked={done} onChange={(e) => onToggle(c.decisionId, e.target.checked)} />
              <span className={done ? '' : 'muted'}>{c.text}</span></label>
          </li>
        );
      })}
    </ul>
  );
}

// ------------------------------------------------------------------ questions
const GROUPS: Record<string, string> = { first: 'Ask first (these block scope, price or deadline)', also: 'Also needed', nice: 'Nice to settle' };
export function Questions({ qs, selected, onToggle }: { qs: Question[]; selected: Record<string, boolean>; onToggle: (id: string, v: boolean) => void }) {
  if (!qs.length) return <p className="muted">Nothing left to ask. Every decision on the checklist is settled.</p>;
  let n = 0;
  return (
    <div className="questions">
      {(['first', 'also', 'nice'] as const).map((g) => {
        const list = qs.filter((x) => x.group === g);
        if (!list.length) return null;
        return (
          <section key={g}>
            <h4 className="grp plain">{GROUPS[g]}</h4>
            {list.map((x) => {
              n++;
              const on = selected[x.decisionId] ?? x.priority <= 2;
              return (
                <label key={x.decisionId} className={`q ${on ? '' : 'off'}`}>
                  <input type="checkbox" checked={on} onChange={(e) => onToggle(x.decisionId, e.target.checked)} />
                  <span className="qbody">
                    <span className="qnum">{n}.</span> {x.text}
                    {x.options.length > 0 && <span className="opts">{x.options.map((o) => <i key={o}>{o}</i>)}</span>}
                    <span className="tag soft">{x.kind === 'unclear' ? 'mentioned, unclear' : 'not mentioned'}</span>
                  </span>
                </label>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ proof
const OUT: Record<string, string> = { passed: 'Passed', corrected: 'Corrected', moved: 'Moved to Unclear', dropped: 'Dropped', rejected: 'Rejected' };
export function Proof({ result }: { result: AnalysisResult }) {
  const s = result.stats;
  if (result.mode === 'rules-only')
    return <p className="muted">Rules-only mode: no model was used, so there are no model proposals to check. Vague words, labelled fields and the checklist come from fixed rules in your browser.</p>;
  return (
    <div className="proof">
      <p>
        The model proposed <b>{s.proposed}</b> points: <b>{s.passed}</b> passed · <b>{s.corrected}</b> corrected · <b>{s.moved}</b> moved to Unclear · <b>{s.dropped}</b> dropped · <b>{s.rejected}</b> rejected.
        Only points that passed the checks can appear in the brief.
      </p>
      <ul>
        {result.proof.map((e: ProofEntry) => (
          <li key={e.itemId} className={`proof-${e.outcome}`}>
            <span className={`pill out-${e.outcome}`}>{OUT[e.outcome]}</span>
            <span className="said">model said {e.proposedLabel}{e.proposedPolarity === 'excluded' ? ', excluded' : ''}: </span>
            <q>{e.spans.join(' … ')}</q>
            <p className="why">{e.reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
