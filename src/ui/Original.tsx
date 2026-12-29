// The client's request as a document, with the evidence underlined. This is the "click a highlight to find its
// point" half of the tracing; the other half is the cards in Sections.tsx. It decides nothing: every range here was
// already verified by the core (Point.ranges), and ignored ranges are the masked chat/email noise.
import { Fragment, useMemo } from 'react';
import type { AnalysisResult, Range } from '../core/types';

interface Seg { start: number; end: number; pids: string[]; statuses: Set<string>; ignored: boolean; cue: string | null }

/**
 * Cut the text into slices so that inside one slice the set of covering points is constant. Every range start and end
 * becomes a cut, the cuts are sorted, and each slice between two cuts is then described by what covers it. That is how
 * two quotes that overlap still render as clean, separately clickable pieces
 * without any nesting. Offsets are into r.source, so callers must render that exact string (App passes analysedText,
 * not the editor text, which may already have changed).
 */
export function buildSegments(r: AnalysisResult): Seg[] {
  const cuts = new Set<number>([0, r.source.length]);
  // An Unclear decision found only by the independent cue scan has no Point, so it has no quote to underline; its cue
  // range is drawn paler (.seg.cue) and clicking it still leads to the card. Decisions that have points are drawn from
  // the points, so a cue is never painted twice.
  const cueRanges: { range: Range; decisionId: string }[] = r.decisions
    .filter((d) => d.status === 'unclear' && d.cue && !d.pointIds.length)
    .map((d) => ({ range: d.cue!, decisionId: d.id }));
  // clamp: a range must never reach outside the text it is drawn on
  const mark = (rg: Range) => { cuts.add(Math.max(0, rg.start)); cuts.add(Math.min(r.source.length, rg.end)); };
  r.points.forEach((p) => p.ranges.forEach(mark));
  r.ignored.forEach(mark);
  cueRanges.forEach((c) => mark(c.range));
  const sorted = [...cuts].sort((a, b) => a - b);
  const segs: Seg[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const [s, e] = [sorted[i], sorted[i + 1]];
    if (e <= s) continue; // two cuts at the same offset
    const covering = r.points.filter((p) => p.ranges.some((g) => g.start <= s && g.end >= e));
    const cue = cueRanges.find((c) => c.range.start <= s && c.range.end >= e);
    segs.push({
      start: s, end: e, pids: covering.map((p) => p.id),
      statuses: new Set(covering.map((p) => p.status)),
      ignored: r.ignored.some((g) => g.start <= s && g.end >= e),
      cue: cue ? cue.decisionId : null,
    });
  }
  return segs;
}

interface Props {
  result: AnalysisResult;
  original: string;
  active: string[];
  onPick: (pointIds: string[], cueDecision: string | null) => void;
  // While the model is still working: the text only, no highlights. A rules-only highlight set looks complete, then
  // changes label and position when the model's points arrive (tests/ui.test.tsx, 'shows a loading skeleton, not noisy
  // half-results, while the model is working').
  plain?: boolean;
}

export default function Original({ result, original, active, onPick, plain }: Props) {
  const segs = useMemo(() => buildSegments(result), [result]);
  const activeSet = new Set(active);
  if (plain) return <div className="original doc" aria-label="Original request">{original}</div>;
  return (
    <div className="original doc" aria-label="Original request with highlights" tabIndex={0}>
      {segs.map((s) => {
        const text = original.slice(s.start, s.end);
        const isActive = s.pids.some((p) => activeSet.has(p)) || (!!s.cue && activeSet.has(`cue:${s.cue}`));
        // Where quotes overlap, the more cautious label wins: a stretch that is Unclear for one point and Confirmed for
        // another is drawn Unclear. A cue is only shown when no point covers the slice.
        const cls = ['seg'];
        if (s.ignored) cls.push('ignored');
        if (s.statuses.has('unclear')) cls.push('unclear');
        else if (s.statuses.has('confirmed')) cls.push('confirmed');
        else if (s.cue) cls.push('cue');
        if (isActive) cls.push('active');
        // Ignored noise and unmarked text are not buttons: nothing to trace. `data-active` is what App.tsx's scroll
        // effect looks for to bring the lit quote into view when you clicked its card instead.
        const clickable = s.pids.length > 0 || !!s.cue;
        if (!clickable) return <Fragment key={s.start}>{s.ignored ? <span className={cls.join(' ')} title="Ignored: chat or email noise">{text}</span> : text}</Fragment>;
        return (
          <span
            key={s.start} className={cls.join(' ')} data-active={isActive ? '1' : undefined}
            role="button" tabIndex={0}
            onClick={() => onPick(s.pids, s.cue)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(s.pids, s.cue); } }}
          >{text}</span>
        );
      })}
    </div>
  );
}
