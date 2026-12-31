import { isFilledIn, type BriefLine, type CheckItem, type Question } from '../core/compose';

/**
 * A plain document that only exists when the page is printed or saved as PDF. The on-screen workspace is hidden
 * in print (see index.css), so the printout is the brief itself and not a screenshot of the app.
 *
 * Why a second document and not a print stylesheet over the workspace: the workspace is a tool (rail, chips, drawers,
 * editable fields) and "Print / PDF" should hand over the brief, not the app (commit 0a6d6f5).
 * It is always mounted but display:none on screen, so window.print() needs no state change first; aria-hidden keeps
 * screen readers from reading the brief twice. Sections follow briefMarkdown() in core/compose.ts (Confirmed, To be
 * confirmed, checklist, original request) plus the selected questions. Props are the already-edited lines from App.tsx.
 * Pinned by tests/ui.test.tsx, 'has a download button and a print-only brief with quotes, open points and the original'.
 */
export function PrintView({ title, typeLabel, lines, checklist, questions, source, edited }: {
  title: string; typeLabel: string; lines: BriefLine[]; checklist: CheckItem[]; questions: Question[]; source: string; edited: boolean;
}) {
  const confirmed = lines.filter((l) => l.status === 'confirmed' && !l.edited);
  const mine = lines.filter(isFilledIn); // typed in by the freelancer: shown on its own so it is never mistaken for the client's words
  const open = lines.filter((l) => l.status !== 'confirmed' && !isFilledIn(l));
  return (
    <article className="print-only" aria-hidden="true">
      <h1>Project brief (draft)</h1>
      <p className="meta">{title} · {typeLabel}{edited ? ' · some lines edited by you' : ''}</p>
      <p className="note">Built only from what the client wrote. Every confirmed line has the client's own words next to it. Anything not stated says “To be confirmed”.</p>

      {/* Confirmed lines carry the client's words after the dash; open ones only say what is still unknown. */}
      <h2>Confirmed (stated in the request)</h2>
      {confirmed.length === 0 ? <p>Nothing confirmed yet.</p> : (
        <ul>{confirmed.map((l) => (
          <li key={l.decisionId}><strong>{l.label}:</strong> {l.text}
            {l.quote && l.quote !== l.text && <span className="quote"> — “{l.quote}”</span>}
            {l.note && <span className="quote"> ({l.note})</span>}</li>
        ))}</ul>
      )}

      {mine.length > 0 && (
        <>
          <h2>Filled in by you (not from the client's words)</h2>
          <ul>{mine.map((l) => (
            <li key={l.decisionId}><strong>{l.label}:</strong> {l.text.trim()}
              {l.quote && <span className="quote"> — the client wrote: “{l.quote}”</span>}</li>
          ))}</ul>
        </>
      )}

      <h2>To be confirmed with the client</h2>
      {open.length === 0 ? <p>Nothing open.</p> : (
        <ul>{open.map((l) => (
          <li key={l.decisionId}><strong>{l.label}:</strong> To be confirmed
            {l.status === 'unclear' && l.quote && <span className="quote"> — unclear: “{l.quote}”</span>}</li>
        ))}</ul>
      )}

      <h2>Deliverables checklist</h2>
      <ul className="checks">{checklist.map((c) => <li key={c.decisionId}><span className="box">{c.done ? '✓' : ''}</span> {c.text}</li>)}</ul>

      {questions.length > 0 && (
        <>
          <h2>Questions for the client</h2>
          <ol>{questions.map((q) => (
            <li key={q.decisionId}>{q.text}
              {q.options.length > 0 && <span className="quote"> ({q.options.join(' / ')})</span>}</li>
          ))}</ol>
        </>
      )}

      {/* the full original last, so whoever reads the PDF can check any line against the client's own words */}
      <h2>Original request</h2>
      <blockquote>{source.trim()}</blockquote>
      <p className="note">Made with BriefReady by team kuchnhipta. Nothing here was sent to anyone.</p>
    </article>
  );
}
