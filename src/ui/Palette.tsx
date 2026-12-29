// Cmd/Ctrl+K quick actions. Loaded lazily from App.tsx (its own chunk, one retry), so keep imports here small. App
// builds the action list and owns what each action does; this file only searches and shows it. cmdk gives the
// search, arrow-key navigation and ARIA roles; the overlay and the Escape handling are ours.
import { Command } from 'cmdk';
import { useEffect, type ReactNode } from 'react';

export interface PaletteAction { id: string; label: string; icon: ReactNode; hint?: string; group: string; run: () => void }

const GROUP = '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11.5px] [&_[cmdk-group-heading]]:text-ink-4';

// z-60: above the drawers (z-50) and the corner team card (z-55), below the team modal (z-70).
export default function CommandPalette({ setOpen, actions }: { setOpen: (v: boolean) => void; actions: PaletteAction[] }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);
  // Each item's cmdk `value` is label + group, so typing "copy" or "samples" finds the whole group. onSelect closes the
  // overlay first and then runs the action, so an action that opens a drawer does not fight this overlay for focus.
  const groups = [...new Set(actions.map((a) => a.group))];
  return (
    <div className="fixed inset-0 z-[60] bg-[#101828]/15 grid place-items-start justify-center pt-[12vh] px-4 animate-fade-in" onClick={() => setOpen(false)}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[620px] rounded-xl border border-line bg-canvas shadow-[var(--shadow-pop)] overflow-hidden animate-pop-in">
        <Command label="Quick actions" loop>
          <Command.Input autoFocus placeholder="Search actions, samples…" className="w-full h-12 px-4 border-b border-line-subtle outline-none text-[15px] placeholder:text-placeholder" />
          <Command.List className="max-h-[360px] overflow-y-auto scrollbar-thin p-1.5">
            <Command.Empty className="py-8 text-center text-ink-3">No results.</Command.Empty>
            {groups.map((g) => (
              <Command.Group key={g} heading={g} className={GROUP}>
                {actions.filter((a) => a.group === g).map((a) => (
                  <Command.Item key={a.id} value={`${a.label} ${a.group}`} onSelect={() => { setOpen(false); a.run(); }}
                    className="flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13.5px] text-ink-2 cursor-pointer data-[selected=true]:bg-surface-2 data-[selected=true]:text-ink">
                    <span className="text-ink-3">{a.icon}</span>
                    <span className="truncate">{a.label}</span>
                    {a.hint && <span className="ml-auto text-[12px] text-ink-4 truncate">{a.hint}</span>}
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
