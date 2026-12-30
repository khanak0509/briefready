import type { ReactElement } from 'react';
import { AlertTriangle, ArrowRightLeft, Ban, CheckCircle2, CircleDashed, CircleHelp, Copy, ShieldAlert, ShieldCheck, Undo2 } from 'lucide-react';
import { decisionById } from '../core/checklist';
import type { BriefLine, CheckItem, Question } from '../core/compose';
import { TBC } from '../core/compose';
import type { AnalysisResult, DecisionResult, Point, ProofEntry } from '../core/types';
import { AutoText, Card, Chip, Stat, cn, type Tone } from './kit';

export const STATUS_TONE: Record<string, Tone> = { confirmed: 'green', unclear: 'yellow', missing: 'red' };
const STATUS_LABEL: Record<string, string> = { confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing' };
const STATUS_ICON = {
  confirmed: <CheckCircle2 size={16} className="text-green" />,
  unclear: <CircleHelp size={16} className="text-yellow" />,
  missing: <CircleDashed size={16} className="text-red" />,
} as const;

export const StatusChip = ({ status }: { status: 'confirmed' | 'unclear' | 'missing' }) => (
  <Chip tone={STATUS_TONE[status]}>{status === 'confirmed' ? '✓' : status === 'unclear' ? '?' : '○'} {STATUS_LABEL[status]}</Chip>
);

// ------------------------------------------------------------------ review
interface ReviewProps {
  result: AnalysisResult;
  activeKey: string | null;
  flash: string | null;
  onPick: (d: DecisionResult) => void;
  onPickPoint: (p: Point) => void;
}

export function Review({ result, activeKey, flash, onPick, onPickPoint }: ReviewProps) {
  const ids = new Set(result.decisions.map((d) => d.id));
  const stray = result.points.filter((p) => p.status === 'unclear' && p.source === 'rules' && (!p.decisionId || !ids.has(p.decisionId)));
  const other = result.points.filter((p) => p.status === 'confirmed' && p.source === 'model' && (!p.decisionId || !ids.has(p.decisionId)));
  const groups = (['confirmed', 'unclear', 'missing'] as const).map((g) => ({
    g, ds: result.decisions.filter((d) => d.status === g),
    extra: g === 'unclear' ? stray.length : g === 'confirmed' ? other.length : 0,
  })).filter((x) => x.ds.length || x.extra);

  return (
    <Card className="overflow-hidden">
      {groups.map(({ g, ds, extra }) => (
        <section key={g} aria-label={`${STATUS_LABEL[g]} points`}>
          <div className="flex items-center gap-2 px-4 h-9 bg-surface border-b border-line-subtle">
            <StatusChip status={g} />
            <span className="text-[12px] text-ink-4 tabular-nums">{ds.length + extra}</span>
          </div>
          <div className="divide-y divide-line-subtle">
            {ds.map((d) => {
              const def = decisionById(d.id)!;
              const pts = d.pointIds.map((id) => result.points.find((p) => p.id === id)!).filter(Boolean);
              const compact = g === 'missing';
              return (
                <article
                  key={d.id} id={`card-${d.id}`} tabIndex={compact ? -1 : 0}
                  className={cn('card', g, 'px-4 hover:bg-surface transition-colors', compact ? 'py-2' : 'py-3 cursor-pointer',
                    activeKey === `d:${d.id}` && 'bg-accent-soft/50 outline outline-2 -outline-offset-2 outline-accent', flash === d.id && 'flash')}
                  onClick={compact ? undefined : () => onPick(d)}
                  onKeyDown={(e) => { if (!compact && e.key === 'Enter') onPick(d); }}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    {STATUS_ICON[g]}
                    <span className="font-medium">{def.title}</span>
                    {pts.some((p) => p.source === 'rules') && <Chip>Word list</Chip>}
                    {compact && <span className="text-ink-3 text-[13px] truncate">{def.why}</span>}
                  </div>
                  {pts.map((p) => (
                    <div key={p.id} className="mt-2 ml-6 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <q className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[13.5px]">{p.quote}</q>
                        {p.polarity === 'excluded' && p.status === 'confirmed' && <Chip tone="purple">Not needed</Chip>}
                        {p.value?.raw && p.status === 'confirmed' && <Chip tone="neutral" className="font-mono text-[11.5px]">{p.value.raw}</Chip>}
                        <Chip tone="neutral" icon={<ShieldCheck size={11} />}>{p.source === 'rules' ? 'found by rules' : 'quote verified'}</Chip>
                      </div>
                      {p.reasons.map((x) => <p key={x} className="text-[13px] text-yellow">{x}</p>)}
                      {p.readings.length > 0 && <p className="text-[12.5px] text-ink-3">Could mean: {p.readings.join(' · ')}</p>}
                    </div>
                  ))}
                  {!pts.length && d.cue && (
                    <div className="mt-2 ml-6 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <q className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[13.5px]">{result.source.slice(d.cue.start, d.cue.end).trim()}</q>
                        <Chip>found by cue scan</Chip>
                      </div>
                      <p className="text-[13px] text-yellow">{d.negatedCue ? 'This looks like something the client does not need. Worth confirming.' : 'Mentioned, but nothing specific enough to settle it.'}</p>
                    </div>
                  )}
                </article>
              );
            })}
            {g === 'confirmed' && other.map((p) => (
              <article key={p.id} className="card confirmed px-4 py-3 hover:bg-surface cursor-pointer" tabIndex={0} onClick={() => onPickPoint(p)}>
                <div className="flex items-center gap-2">{STATUS_ICON.confirmed}<span className="font-medium">Other stated point</span></div>
                <div className="mt-2 ml-6"><q className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[13.5px]">{p.quote}</q></div>
              </article>
            ))}
            {g === 'unclear' && stray.map((p) => (
              <article key={p.id} className="card unclear px-4 py-3 hover:bg-surface cursor-pointer" tabIndex={0} onClick={() => onPickPoint(p)}>
                <div className="flex items-center gap-2">{STATUS_ICON.unclear}<span className="font-medium">Vague wording</span><Chip>Word list</Chip></div>
                <div className="mt-2 ml-6 space-y-1">
                  <q className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[13.5px]">{p.quote}</q>
                  {p.reasons.map((x) => <p key={x} className="text-[13px] text-yellow">{x}</p>)}
                  {p.readings.length > 0 && <p className="text-[12.5px] text-ink-3">Could mean: {p.readings.join(' · ')}</p>}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </Card>
  );
}

// ------------------------------------------------------------------ brief
const PROV: Record<string, { label: string; tone: Tone; hint: string }> = {
  source: { label: 'Source-linked', tone: 'green', hint: 'Backed by a quote from the request' },
  unclear: { label: 'Source-linked · unclear', tone: 'yellow', hint: 'The request mentions it, but not clearly' },
  check: { label: 'Checklist-derived', tone: 'blue', hint: 'Not in the request. Our checklist for this project type says it should be settled' },
  user: { label: 'User-edited', tone: 'accent', hint: 'You changed this line. It is no longer backed by the request' },
};

export function Brief({ lines, edits, onEdit, onTrace, activeId }: {
  lines: BriefLine[]; edits: Record<string, string>; onEdit: (id: string, v: string | null) => void;
  onTrace: (l: BriefLine) => void; activeId: string | null;
}) {
  // Grouped by what the request said, never by what is typed: a row that jumps to another group while you type
  // is rebuilt by React and the cursor is lost after the first letter.
  const filled = (l: BriefLine) => edits[l.decisionId] !== undefined && edits[l.decisionId].trim() !== '' && edits[l.decisionId] !== TBC;
  const open = lines.filter((l) => l.status !== 'confirmed');
  const groups = [
    { title: 'From the request', count: lines.length - open.length, lines: lines.filter((l) => l.status === 'confirmed') },
    { title: 'To be confirmed with the client', count: open.filter((l) => !filled(l)).length, lines: open },
  ].filter((g) => g.lines.length);
  return (
    <div role="list">
      {groups.map((g) => (
        <div key={g.title}>
          <div className="flex items-center gap-2 px-4 h-8 bg-surface border-y border-line-subtle first:border-t-0 text-[12px] font-medium uppercase tracking-[0.04em] text-ink-3">
            {g.title} <span className="normal-case tracking-normal text-ink-4 tabular-nums">{g.count}{g.count !== g.lines.length && ` of ${g.lines.length} still open`}</span>
          </div>
          <div className="divide-y divide-line-subtle">
            {g.lines.map((l) => {
              const edited = edits[l.decisionId] !== undefined;
              const value = edited ? edits[l.decisionId] : l.text;
              const tbc = !edited && l.text === TBC;
              const prov = edited ? PROV.user : l.provenance === 'checklist-derived' ? PROV.check : l.status === 'unclear' ? PROV.unclear : PROV.source;
              return (
                <div role="listitem" key={l.decisionId} className={cn('grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)_auto] gap-x-3 gap-y-1 items-center px-4 py-2', activeId === l.decisionId && 'bg-accent-soft/50')}>
                  <button onClick={() => onTrace(l)} title={l.status === 'missing' ? 'Not in the request' : 'Show where this came from'} className="trace text-left text-[13.5px] font-medium text-ink-2 hover:text-ink underline decoration-dotted decoration-ink-4 underline-offset-4">{l.label}</button>
                  <div className="min-w-0">
                    <AutoText aria-label={l.label} value={value} onChange={(e) => onEdit(l.decisionId, e.target.value)}
                      onFocus={(e) => { if (tbc) e.currentTarget.select(); }}
                      className={cn(tbc && 'italic text-yellow bg-yellow-bg/40 border-yellow-line/60')} />
                    {!edited && l.status === 'unclear' && l.quote && (
                      <p className="mt-1 text-[12px] text-yellow">unclear: <q>{l.quote.length > 90 ? l.quote.slice(0, 89) + '…' : l.quote}</q></p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 justify-self-start sm:justify-self-end">
                    <Chip tone={prov.tone} title={prov.hint}>{prov.label}</Chip>
                    {edited && <button className="link text-[12.5px] text-ink-3 hover:text-ink underline inline-flex items-center gap-1" onClick={() => onEdit(l.decisionId, null)}><Undo2 size={12} />reset</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Checklist({ items, checks, onToggle }: { items: CheckItem[]; checks: Record<string, boolean>; onToggle: (id: string, v: boolean) => void }) {
  return (
    <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 px-4 py-3">
      {items.map((c) => {
        const done = checks[c.decisionId] ?? c.done;
        return (
          <li key={c.decisionId}>
            <label className="flex items-start gap-2 cursor-pointer text-[13.5px]">
              <input type="checkbox" className="mt-[3px] accent-[#232529]" checked={done} onChange={(e) => onToggle(c.decisionId, e.target.checked)} />
              <span className={done ? 'text-ink' : 'text-ink-3'}>{c.text}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

// ------------------------------------------------------------------ questions
const GROUPS: Record<string, { title: string; tone: Tone }> = {
  first: { title: 'Ask first · these block scope, price or deadline', tone: 'red' },
  also: { title: 'Also needed', tone: 'yellow' },
  nice: { title: 'Nice to settle', tone: 'neutral' },
};
export function Questions({ qs, selected, onToggle }: { qs: Question[]; selected: Record<string, boolean>; onToggle: (id: string, v: boolean) => void }) {
  if (!qs.length) return <p className="px-4 py-6 text-ink-3">Nothing left to ask. Every decision on the checklist is settled.</p>;
  let n = 0;
  return (
    <div>
      {(['first', 'also', 'nice'] as const).map((g) => {
        const list = qs.filter((x) => x.group === g);
        if (!list.length) return null;
        return (
          <section key={g}>
            <div className="flex items-center gap-2 px-4 h-9 bg-surface border-y border-line-subtle first:border-t-0">
              <Chip tone={GROUPS[g].tone}>{GROUPS[g].title}</Chip>
            </div>
            <div className="divide-y divide-line-subtle">
              {list.map((x) => {
                n++;
                const on = selected[x.decisionId] ?? x.priority <= 2;
                return (
                  <label key={x.decisionId} className={cn('flex gap-3 px-4 py-3 cursor-pointer hover:bg-surface', !on && 'text-ink-3')}>
                    <input type="checkbox" className="mt-[5px] accent-[#232529]" checked={on} onChange={(e) => onToggle(x.decisionId, e.target.checked)} />
                    <span className="min-w-0">
                      <span className="text-ink-4 tabular-nums mr-1.5">{n}.</span>{x.text}
                      <span className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {x.options.map((o) => <Chip key={o} tone="purple">{o}</Chip>)}
                        <Chip>{x.kind === 'unclear' ? 'mentioned, unclear' : 'not mentioned'}</Chip>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ proof
const OUT: Record<string, { label: string; tone: Tone; icon: ReactElement }> = {
  passed: { label: 'Passed', tone: 'green', icon: <CheckCircle2 size={14} /> },
  corrected: { label: 'Corrected', tone: 'blue', icon: <ArrowRightLeft size={14} /> },
  moved: { label: 'Moved to Unclear', tone: 'yellow', icon: <AlertTriangle size={14} /> },
  dropped: { label: 'Dropped', tone: 'purple', icon: <Ban size={14} /> },
  rejected: { label: 'Rejected', tone: 'red', icon: <ShieldAlert size={14} /> },
};
export function Proof({ result }: { result: AnalysisResult }) {
  const s = result.stats;
  if (result.mode === 'rules-only')
    return <p className="text-ink-3 px-5 py-4">Rules-only mode: no model was used, so there are no model proposals to check. Vague words, labelled fields and the checklist come from fixed rules in your browser.</p>;
  return (
    <div className="px-5 pb-6 space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <Stat label="Passed" value={s.passed} tone="green" />
        <Stat label="Corrected" value={s.corrected} />
        <Stat label="Moved" value={s.moved} tone="yellow" />
        <Stat label="Dropped" value={s.dropped} />
        <Stat label="Rejected" value={s.rejected} tone={s.rejected ? 'red' : undefined} />
      </div>
      <p className="text-[13px] text-ink-3">The model proposed <b className="text-ink">{s.proposed}</b> points. Only points that pass these checks can appear in the brief. Rejected proposals are shown here and nowhere else.</p>
      <Card className="divide-y divide-line-subtle overflow-hidden">
        {result.proof.map((e: ProofEntry) => (
          <div key={e.itemId} className="px-4 py-3">
            <div className="flex items-center gap-2 flex-wrap">
              {e.outcome === 'passed' && e.proposedLabel === 'unclear'
                ? <Chip tone="yellow" icon={<CircleHelp size={14} />}>Kept as Unclear</Chip>
                : <Chip tone={OUT[e.outcome].tone} icon={OUT[e.outcome].icon}>{OUT[e.outcome].label}</Chip>}
              <span className="text-[12.5px] text-ink-3">model said {e.proposedLabel}{e.proposedPolarity === 'excluded' ? ', excluded' : ''}</span>
            </div>
            <q className="mt-1.5 inline-block rounded-md bg-surface-2 px-1.5 py-0.5 text-[13.5px]">{e.spans.join(' … ')}</q>
            <p className="mt-1 text-[13px] text-ink-3">{e.reason}</p>
          </div>
        ))}
      </Card>
    </div>
  );
}

export { Copy };
