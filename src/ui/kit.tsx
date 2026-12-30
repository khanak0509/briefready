// Component kit, ported from the team leader's Overlap UI kit (Next.js) to this Vite app: same radii and tones, no code
// shared with that project (README: Disclosure). Colours come from the @theme tokens in index.css, where the text
// greys were darkened for contrast. Everything here is presentational; app state lives in App.tsx. The motion library
// from the original kit was dropped for plain CSS animations (commit 658c411), so nothing here needs JS to animate.
import { clsx, type ClassValue } from 'clsx';
import { X } from 'lucide-react';
import { forwardRef, useEffect, useLayoutEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  icon?: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, className, children, ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-[10px] font-medium whitespace-nowrap select-none',
        'transition-[color,background-color,border-color,transform] duration-200 ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.98]',
        'disabled:opacity-50 disabled:pointer-events-none',
        size === 'sm' ? 'h-7 max-md:h-10 px-2.5 text-[13px]' : 'h-8 max-md:h-10 px-3 text-[14px]', // 40 px tall on a phone: thumbs are not cursors
        variant === 'primary' && 'bg-btn text-btn-text border border-[#4b5260] hover:bg-btn-hover shadow-xs',
        variant === 'secondary' && 'bg-canvas text-ink border border-line hover:bg-surface shadow-xs',
        variant === 'ghost' && 'text-ink-2 hover:bg-surface-2 hover:text-ink',
        variant === 'danger' && 'bg-canvas text-red border border-red-line hover:bg-red-bg',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});

// Each tone is text / background / border from index.css. Text colours are the dark ones so a Chip passes 4.5:1 on
// its own background; the accent text is a hand-picked darker orange for the same reason (5.0:1 on accent-soft).
const TONES = {
  neutral: 'bg-surface-2 text-ink-2 border-line',
  green: 'bg-green-bg text-green border-green-line',
  red: 'bg-red-bg text-red border-red-line',
  yellow: 'bg-yellow-bg text-yellow border-yellow-line',
  blue: 'bg-blue-bg text-blue border-blue-line',
  purple: 'bg-purple-bg text-purple border-purple-line',
  accent: 'bg-accent-soft text-[#9a5800] border-accent-line',
} as const;
export type Tone = keyof typeof TONES;

export function Chip({ tone = 'neutral', children, className, icon, title }: {
  tone?: Tone; children: ReactNode; className?: string; icon?: ReactNode; title?: string;
}) {
  return (
    <span title={title} className={cn('inline-flex items-center gap-1 h-[22px] px-2 rounded-full border text-[12px] font-medium leading-none whitespace-nowrap', TONES[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex items-center h-5 min-w-5 px-1 rounded border border-line bg-canvas text-[11px] text-ink-3 font-sans">{children}</kbd>;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={cn('h-8 w-full rounded-lg border border-line bg-canvas px-2.5 text-[14px] placeholder:text-placeholder shadow-xs outline-none transition-colors focus:border-accent-line focus:ring-2 focus:ring-accent-soft', className)}
      {...rest}
    />
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn('w-full rounded-lg border border-line bg-canvas px-3 py-2 text-[14px] leading-[22px] placeholder:text-placeholder shadow-xs outline-none transition-colors focus:border-accent-line focus:ring-2 focus:ring-accent-soft resize-none', className)}
      {...rest}
    />
  );
});

export function Card({ className, children, id }: { className?: string; children: ReactNode; id?: string }) {
  return <div id={id} className={cn('rounded-xl border border-line bg-canvas', className)}>{children}</div>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-2">
      <h2 className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-3">{children}</h2>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton h-4', className)} />;
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6">
      {icon && <div className="mb-3 grid place-items-center size-10 rounded-xl border border-line bg-surface text-ink-3">{icon}</div>}
      <div className="text-[15px] font-medium">{title}</div>
      {body && <div className="mt-1 max-w-sm text-ink-3">{body}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// Darker than the original kit's avatar colours so the white initials meet 4.5:1 (commit 21c8633).
// The colour is picked from the name, so the same person gets the same colour on every screen.
const AVATAR_TONES = ['#c2410c', '#6d28d9', '#0369a1', '#047857', '#b91c1c', '#a16207', '#be185d', '#4338ca'];
export function Avatar({ name, size = 20, square = false }: { name: string; size?: number; square?: boolean }) {
  // first letter of the first two WORDS: a leading quote or bracket (“make it pop”, (Devanagari)) is not a letter
  const initials = name.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, '')).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const tone = AVATAR_TONES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length];
  return (
    <span
      className={cn('inline-grid place-items-center shrink-0 font-semibold text-white', square ? 'rounded-md' : 'rounded-full')}
      style={{ width: size, height: size, background: tone, fontSize: Math.max(9, size * 0.42) }}
    >
      {initials}
    </span>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'green' | 'red' | 'yellow' }) {
  return (
    <div className={cn('rounded-xl border px-4 py-3',
      tone === 'green' ? 'bg-green-bg/60 border-green-line' : tone === 'red' ? 'bg-red-bg/60 border-red-line' : tone === 'yellow' ? 'bg-yellow-bg/60 border-yellow-line' : 'bg-canvas border-line')}>
      <div className={cn('text-[22px] font-semibold tracking-tight tabular-nums', tone === 'green' && 'text-green', tone === 'red' && 'text-red', tone === 'yellow' && 'text-yellow')}>{value}</div>
      <div className="text-[12px] text-ink-3">{label}</div>
      {sub && <div className="mt-1 text-[12px] text-ink-4">{sub}</div>}
    </div>
  );
}

export function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
      <div className={cn('h-full rounded-full bg-ink transition-[width] duration-500 ease-[cubic-bezier(0.2,0,0,1)]', className)} style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/**
 * Right-hand panel for Proof and How it works. Closes on Escape, on the scrim, and on the X. It is a real modal: focus
 * moves in, Tab is trapped inside, and focus returns to the opener. Escape is a window listener, so the corner team card (Team.tsx) checks for an open [role=dialog] before
 * it reacts to the same keypress: the drawer closes first (tests/ui.test.tsx, 'Escape closes an open drawer first').
 * z-40 scrim and z-50 panel sit under the command palette (z-60) and the team modal (z-70).
 */
export function Drawer({ open, onClose, children, width = 560, label }: { open: boolean; onClose: () => void; children: ReactNode; width?: number; label: string }) {
  const panel = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }); // the parent passes a new arrow every render; the effect below must not restart for it
  useEffect(() => {
    if (!open) return;
    // A modal for keyboard and screen-reader users too (UX test: Tab went on into the page behind the drawer, and focus
    // was lost on close): focus moves in, Tab stays inside, and focus goes back to what opened it.
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const focusable = () => [...(panel.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])];
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) { e.preventDefault(); return; }
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && (i === -1 || i === items.length - 1)) { e.preventDefault(); items[0].focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (opener && document.contains(opener)) opener.focus(); };
  }, [open]);
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-40 bg-[#101828]/10 animate-fade-in" onClick={onClose} />
      <aside
        ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label}
        className="fixed right-0 top-0 bottom-0 z-50 bg-canvas border-l border-line shadow-[var(--shadow-drawer)] flex flex-col w-full animate-slide-in outline-none"
        style={{ maxWidth: width }}
      >
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid place-items-center size-9 md:size-7 rounded-md text-ink-3 hover:bg-surface-2"><X size={16} /></button>
        {children}
      </aside>
    </>
  );
}

/**
 * The brief's editable value. A textarea, not an input, so a long line ("Pages: Home, Menu, About, ...") wraps and
 * is never cut off; it grows to its content. Enter commits (blurs) instead of adding a line: a brief line is one
 * value. The parent must keep this element mounted while you type: if the row is rebuilt, focus is lost after the
 * first letter (tester 1, see Brief in Sections.tsx).
 */
export function AutoText({ value, onChange, className, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & { value: string; onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px'; // collapse first, otherwise scrollHeight never shrinks when text is deleted
    el.style.height = `${el.scrollHeight + 2}px`; // +2 = the 1px top and bottom border (box-sizing is border-box)
  }, [value]);
  return (
    <textarea
      ref={ref} rows={1} value={value} onChange={onChange}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
      className={cn('block w-full min-h-8 rounded-lg border border-line bg-canvas px-2.5 py-[5px] text-[14px] leading-[20px] placeholder:text-placeholder shadow-xs outline-none transition-colors focus:border-accent-line focus:ring-2 focus:ring-accent-soft resize-none overflow-hidden', className)}
      {...rest}
    />
  );
}

/** The shortcut key to show: ⌘ on Apple devices, Ctrl elsewhere (the shortcut itself accepts both). */
export const MOD_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘' : 'Ctrl';
