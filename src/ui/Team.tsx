import { GitBranch, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Avatar, Button, Chip, cn } from './kit';
import { Logo } from './Shell';

// Names shown in both the corner card and the modal; the README and CONTRIBUTIONS.md carry the same list.
export const TEAM = {
  name: 'kuchnhipta',
  college: 'IIT Jodhpur',
  members: [
    { name: 'Khanak Khandelwal', lead: true },
    { name: 'Pankaj Parmar', lead: false },
    { name: 'Nayan Patidar', lead: false },
  ],
};

/**
 * Team credit, in two shapes. First visit: a small card in the corner that does not dim, trap focus or block the page
 * (a judge opening the link should see the product first; App.tsx decides when it appears and never repeats it).
 * Opened on purpose (sidebar, palette, footer): a normal centred modal that takes focus.
 * Pinned by the 'team credit' tests in tests/ui.test.tsx.
 */
export default function TeamDialog({ modal, onClose }: { modal: boolean; onClose: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Escape belongs to whatever the visitor opened on purpose (a drawer, the palette), so the corner card ignores it
      // while one is open. The modal version always closes: it is the thing on top.
      if (!modal && document.querySelector('[role=dialog]:not([data-team-card]), [cmdk-root]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    if (modal) btn.current?.focus();
    // The corner card leaves after 10 s. Tester 1 found it covering part of the results; it was 20 s before
    // (commit b24c361). Pinned by 'the corner card leaves by itself after 10 seconds'. The modal never times out.
    const auto = modal ? undefined : setTimeout(onClose, 10000);
    return () => { window.removeEventListener('keydown', onKey); if (auto) clearTimeout(auto); };
  }, [modal, onClose]);

  const header = (
    <div className="flex items-start gap-3 px-4 pt-4">
      <span className="grid place-items-center size-9 rounded-xl border border-line bg-surface shrink-0"><Logo size={22} /></span>
      <div className="min-w-0">
        <h2 id="team-title" className="text-[15px] font-semibold tracking-[-0.01em]">Built by team {TEAM.name}</h2>
        <p className={cn('text-[12.5px] text-ink-3', !modal && 'hidden sm:block')}>CodeOfDuty Hackathon · Round 2 · {TEAM.college}</p>
      </div>
      <button onClick={onClose} aria-label="Close" className="ml-auto -mr-1 -mt-1 grid place-items-center size-7 rounded-md text-ink-3 hover:bg-surface-2 shrink-0"><X size={16} /></button>
    </div>
  );
  // Same header in both shapes. The modal stops clicks so only the scrim closes it. The corner card carries
  // data-team-card so the Escape check above and the print rules in index.css can tell it from a real dialog.
  const card = modal ? (
    <div role="dialog" aria-modal="true" aria-labelledby="team-title" onClick={(e) => e.stopPropagation()}
      className="relative w-full max-w-[380px] rounded-2xl border border-line bg-canvas shadow-[var(--shadow-pop)] animate-pop-in overflow-hidden">
      {header}
      <ul className="px-4 pt-4 space-y-2.5">
        {TEAM.members.map((m) => (
          <li key={m.name} className="flex items-center gap-3">
            <Avatar name={m.name} size={32} />
            <span className="font-medium">{m.name}</span>
            {m.lead && <Chip tone="accent">Team leader</Chip>}
          </li>
        ))}
      </ul>
      <p className="px-4 pt-4 text-[12.5px] text-ink-3">
        BriefReady turns a vague client request into a brief that shows its proof. Developed with AI coding assistance; see the README for the full disclosure.
      </p>
      <div className="flex items-center gap-2 px-4 py-4">
        <Button ref={btn} variant="primary" onClick={onClose}>Close</Button>
        <a href="https://github.com/khanak0509/briefready" target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-ink-3 hover:text-ink underline underline-offset-2 decoration-ink-4 hover:decoration-ink"><GitBranch size={13} />khanak0509/briefready</a>
      </div>
    </div>
  ) : (
    <div role="dialog" aria-modal="false" data-team-card aria-labelledby="team-title"
      className="pointer-events-auto w-full max-w-[380px] rounded-2xl border border-line bg-canvas shadow-[var(--shadow-pop)] animate-pop-in overflow-hidden">
      {header}
      <p className="sm:hidden px-4 pb-3 pt-1 text-[12.5px] text-ink-2">{TEAM.members.map((m) => m.name.split(' ')[0]).join(' · ')}</p>
      <div className="hidden sm:flex flex-wrap gap-1.5 px-4 py-3">
        {TEAM.members.map((m) => (
          <span key={m.name} className={cn('inline-flex items-center gap-1.5 h-7 pl-1 pr-2.5 rounded-full border text-[13px] font-medium', m.lead ? 'border-accent-line bg-accent-soft text-[#7a4600]' : 'border-line bg-surface text-ink-2')}>
            <Avatar name={m.name} size={20} />{m.name}{m.lead && <span className="font-normal text-[11.5px]">· leader</span>}
          </span>
        ))}
      </div>
    </div>
  );

  if (modal) {
    return (
      <div className="fixed inset-0 z-[70] bg-[#101828]/20 grid place-items-center px-4 animate-fade-in" onClick={onClose}>{card}</div>
    );
  }
  // First visit: sits in the corner. bottom-[68px] on phones clears the 56px tab bar (MobileNav). The wrapper spans the
  // width on a phone, so it ignores the pointer (pointer-events-none) and only the card itself takes clicks; otherwise
  // an invisible strip would swallow taps meant for the page underneath.
  return (
    <div className="fixed z-[55] inset-x-3 bottom-[68px] md:inset-x-auto md:right-5 md:bottom-5 flex justify-center md:justify-end pointer-events-none">
      {card}
    </div>
  );
}
