import { Fragment, useMemo } from 'react';
import type { AnalysisResult, Range } from '../core/types';

interface Seg { start: number; end: number; pids: string[]; statuses: Set<string>; ignored: boolean; cue: string | null }

export function buildSegments(r: AnalysisResult): Seg[] {
  const cuts = new Set<number>([0, r.source.length]);
  const cueRanges: { range: Range; decisionId: string }[] = r.decisions
    .filter((d) => d.status === 'unclear' && d.cue && !d.pointIds.length)
    .map((d) => ({ range: d.cue!, decisionId: d.id }));
  const mark = (rg: Range) => { cuts.add(Math.max(0, rg.start)); cuts.add(Math.min(r.source.length, rg.end)); };
  r.points.forEach((p) => p.ranges.forEach(mark));
  r.ignored.forEach(mark);
  cueRanges.forEach((c) => mark(c.range));
  const sorted = [...cuts].sort((a, b) => a - b);
  const segs: Seg[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const [s, e] = [sorted[i], sorted[i + 1]];
    if (e <= s) continue;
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
  plain?: boolean; // while the model is still working: show the text without half-baked highlights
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
        const cls = ['seg'];
        if (s.ignored) cls.push('ignored');
        if (s.statuses.has('unclear')) cls.push('unclear');
        else if (s.statuses.has('confirmed')) cls.push('confirmed');
        else if (s.cue) cls.push('cue');
        if (isActive) cls.push('active');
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
