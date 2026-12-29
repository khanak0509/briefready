import { GitBranch, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Avatar, Button, Chip, cn } from './kit';
import { Logo } from './Shell';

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
 * Team credit. First visit: a small card in the corner that does not dim or block the page.
 * Opened on purpose (sidebar, palette, footer): a normal centred modal.
 */
export default function TeamDialog({ modal, onClose }: { modal: boolean; onClose: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    if (modal) btn.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, onClose]);

  const card = (
    <div
      role="dialog" aria-modal={modal} aria-labelledby="team-title"
      className={cn(
        'w-full max-w-[380px] rounded-2xl border border-line bg-canvas shadow-[var(--shadow-pop)] animate-pop-in overflow-hidden',
        modal ? 'relative' : 'pointer-events-auto',
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-3 px-5 pt-5">
        <span className="grid place-items-center size-10 rounded-xl border border-line bg-surface shrink-0"><Logo size={24} /></span>
        <div className="min-w-0">
          <h2 id="team-title" className="text-[16px] font-semibold tracking-[-0.01em]">Built by team {TEAM.name}</h2>
          <p className="text-[13px] text-ink-3">CodeOfDuty Hackathon · Round 2 · {TEAM.college}</p>
        </div>
        <button onClick={onClose} aria-label="Close" className="ml-auto -mr-1.5 -mt-1 grid place-items-center size-7 rounded-md text-ink-3 hover:bg-surface-2 shrink-0"><X size={16} /></button>
      </div>
      <ul className="px-5 pt-4 space-y-2.5">
        {TEAM.members.map((m) => (
          <li key={m.name} className="flex items-center gap-3">
            <Avatar name={m.name} size={32} />
            <span className="font-medium">{m.name}</span>
            {m.lead && <Chip tone="accent">Team leader</Chip>}
          </li>
        ))}
      </ul>
      <p className="px-5 pt-4 text-[12.5px] text-ink-3">
        BriefReady turns a vague client request into a brief that shows its proof. Developed with AI coding assistance; see the README for the full disclosure.
      </p>
      <div className="flex items-center gap-2 px-5 py-4">
        <Button ref={btn} variant="primary" onClick={onClose}>{modal ? 'Close' : 'Start analysing'}</Button>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-ink-4"><GitBranch size={13} />khanak0509/briefready</span>
      </div>
    </div>
  );

  if (modal) {
    return (
      <div className="fixed inset-0 z-[70] bg-[#101828]/20 grid place-items-center px-4 animate-fade-in" onClick={onClose}>{card}</div>
    );
  }
  // first visit: sits in the corner, above the phone's bottom tab bar, and never covers the page
  return (
    <div className="fixed z-[55] inset-x-3 bottom-[68px] md:inset-x-auto md:right-5 md:bottom-5 flex justify-center md:justify-end pointer-events-none">
      {card}
    </div>
  );
}
