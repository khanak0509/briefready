// Component kit, ported from the Overlap UI kit (Next.js) to this Vite app. Same tokens, radii and tones.
import { clsx, type ClassValue } from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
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
        size === 'sm' ? 'h-7 px-2.5 text-[13px]' : 'h-8 px-3 text-[14px]',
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

// darker than the original kit so the white initials meet 4.5:1 contrast
const AVATAR_TONES = ['#c2410c', '#6d28d9', '#0369a1', '#047857', '#b91c1c', '#a16207', '#be185d', '#4338ca'];
export function Avatar({ name, size = 20, square = false }: { name: string; size?: number; square?: boolean }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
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
      <motion.div className={cn('h-full rounded-full bg-ink', className)} initial={{ width: 0 }} animate={{ width: `${Math.round(value * 100)}%` }} transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }} />
    </div>
  );
}

export function Drawer({ open, onClose, children, width = 560, label }: { open: boolean; onClose: () => void; children: ReactNode; width?: number; label: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-[#101828]/10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            role="dialog" aria-label={label}
            className="fixed right-0 top-0 bottom-0 z-50 bg-canvas border-l border-line shadow-[var(--shadow-drawer)] flex flex-col w-full"
            style={{ maxWidth: width }}
            initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
          >
            <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid place-items-center size-7 rounded-md text-ink-3 hover:bg-surface-2"><X size={16} /></button>
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="flex items-center gap-1 border-b border-line-subtle px-5">
      {items.map((it) => (
        <button key={it.value} onClick={() => onChange(it.value)}
          className={cn('relative h-9 px-2 text-[13px] font-medium transition-colors', value === it.value ? 'text-ink' : 'text-ink-3 hover:text-ink-2')}>
          {it.label}
          {value === it.value && <motion.span layoutId="tab-underline" className="absolute left-1 right-1 -bottom-px h-[2px] rounded-full bg-ink" />}
        </button>
      ))}
    </div>
  );
}

/** A text field that grows to fit its content, so long values are never cut off. Enter does not add a new line. */
export function AutoText({ value, onChange, className, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & { value: string; onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight + 2}px`;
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
