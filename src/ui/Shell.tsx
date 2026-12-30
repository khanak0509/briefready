// The frame around the workspace: sidebar (desktop), bottom tab bar (phone) and the page header with breadcrumbs.
// The sidebar is also where the cached samples live, so a visitor can switch examples without pasting anything.
import { ChevronRight, FileText, HelpCircle, ListChecks, MessageSquareText, PanelLeftClose, PanelLeftOpen, PencilLine, Search, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Avatar, Kbd, MOD_KEY, cn } from './kit';

export function Logo({ size = 22 }: { size?: number }) {
  // a document with a checked quote: ink outline, accent tick
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect x="3.5" y="2.5" width="17" height="19" rx="4" fill="none" stroke="#1c1d1f" strokeWidth="2.1" />
      <path d="M8 9.2h5.5M8 13h8" stroke="#1c1d1f" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
      <path d="M8.6 17l2.1 2.1 4.1-4.6" fill="none" stroke="#e8890c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export interface SampleNav { id: string; name: string; active: boolean }

function Item({ icon, label, onClick, active, badge, collapsed }: { icon: ReactNode; label: string; onClick: () => void; active?: boolean; badge?: ReactNode; collapsed: boolean }) {
  return (
    <button
      onClick={onClick} title={collapsed ? label : undefined}
      className={cn(
        'group w-full flex items-center gap-2 h-[30px] rounded-lg px-2 text-[13.5px] font-medium transition-colors text-left',
        active ? 'bg-canvas text-ink border border-line shadow-xs' : 'text-ink-2 border border-transparent hover:bg-surface-2 hover:text-ink',
        collapsed && 'justify-center px-0',
      )}
    >
      <span className={cn('shrink-0', active ? 'text-ink' : 'text-ink-3 group-hover:text-ink-2')}>{icon}</span>
      {!collapsed && <span className="truncate">{label}</span>}
      {!collapsed && badge}
    </button>
  );
}

// Desktop only (hidden below md; phones get MobileNav instead). Collapsing keeps just the icons, never unmounts items.
export function Sidebar({ samples, onSample, onNew, onHow, onProof, onPalette, onTeam, status, view }: {
  samples: SampleNav[]; onSample: (id: string) => void; onNew: () => void; onHow: () => void; onProof: () => void; onPalette: () => void; onTeam: () => void;
  status: { tone: 'green' | 'blue' | 'yellow'; title: string; body: string }; view: 'workspace';
}) {
  const [collapsed, setCollapsed] = useState(false);
  void view; // unused: only the workspace view exists
  const dot = status.tone === 'green' ? 'bg-[#10b981]' : status.tone === 'blue' ? 'bg-[#3b82f6]' : 'bg-[#eab308]';
  return (
    <aside className={cn('hidden md:flex flex-col shrink-0 border-r border-line bg-surface h-dvh sticky top-0 transition-[width] duration-200', collapsed ? 'w-[60px]' : 'w-[240px]')} aria-label="Sidebar">
      <div className={cn('flex items-center gap-2 h-12 px-3', collapsed && 'justify-center px-0')}>
        <Logo />
        {!collapsed && <span className="text-[15px] font-semibold tracking-[-0.02em]">BriefReady</span>}
        {!collapsed && (
          <button onClick={() => setCollapsed(true)} className="ml-auto grid place-items-center size-7 rounded-md text-ink-3 hover:bg-surface-2" aria-label="Collapse sidebar">
            <PanelLeftClose size={15} />
          </button>
        )}
      </div>
      <div className="px-2">
        {collapsed ? (
          <button onClick={() => setCollapsed(false)} className="w-full grid place-items-center h-8 rounded-lg text-ink-3 hover:bg-surface-2" aria-label="Expand sidebar">
            <PanelLeftOpen size={15} />
          </button>
        ) : (
          <button onClick={onPalette} className="w-full flex items-center gap-2 h-8 px-2 rounded-lg border border-line bg-canvas text-ink-3 text-[13px] shadow-xs hover:border-[#d5d9df] transition-colors">
            <Search size={14} /> Quick actions <span className="ml-auto flex gap-0.5"><Kbd>{MOD_KEY}</Kbd><Kbd>K</Kbd></span>
          </button>
        )}
      </div>
      <nav className="flex-1 overflow-y-auto scrollbar-thin px-2 py-2 space-y-4">
        <div className="space-y-0.5">
          <Item collapsed={collapsed} icon={<PencilLine size={16} />} label="Analyse a request" onClick={onNew} active={!samples.some((s) => s.active)} />
        </div>
        <div className="space-y-0.5">
          {!collapsed && <div className="px-2 pb-1 text-[11.5px] font-medium text-ink-4">Samples</div>}
          {samples.map((s) => (
            <Item collapsed={collapsed} key={s.id} icon={<FileText size={16} />} label={s.name} onClick={() => onSample(s.id)} active={s.active} />
          ))}
        </div>
        <div className="space-y-0.5">
          {!collapsed && <div className="px-2 pb-1 text-[11.5px] font-medium text-ink-4">Help</div>}
          <Item collapsed={collapsed} icon={<HelpCircle size={16} />} label="How it works" onClick={onHow} />
          <Item collapsed={collapsed} icon={<ShieldCheck size={16} />} label="How was this checked?" onClick={onProof} />
          <Item collapsed={collapsed} icon={<Users size={16} />} label="About the team" onClick={onTeam} />
        </div>
      </nav>
      {!collapsed && (
        <div className="m-2 rounded-lg border border-line bg-canvas px-2.5 py-2 text-[12px] leading-4">
          <div className="flex items-center gap-1.5 font-medium text-ink-2"><span className={cn('size-1.5 rounded-full', dot)} />{status.title}</div>
          <div className="mt-0.5 text-ink-4">{status.body}</div>
        </div>
      )}
    </aside>
  );
}

// Phone bottom bar. Plain #anchor links to the section ids in App.tsx; those sections carry scroll-mt-16 so the
// sticky header does not cover their titles. The grid has one equal column per item, whatever the count.
export function MobileNav({ items }: { items: { label: string; icon: ReactNode; to: string }[] }) {
  return (
    <nav aria-label="Sections" className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-canvas/95 backdrop-blur grid h-14" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
      {items.map((it) => (
        <a key={it.to} href={`#${it.to}`} className="flex flex-col items-center justify-center gap-0.5 text-[11px] text-ink-3 active:text-ink">
          {it.icon}{it.label}
        </a>
      ))}
    </nav>
  );
}
export const MOBILE_ICONS = {
  request: <FileText size={18} />, review: <ListChecks size={18} />, brief: <Sparkles size={18} />, questions: <MessageSquareText size={18} />,
};

// On desktop (md up) the window does not scroll: <main> does, inside a full-height column, so the header and sidebar
// stay put and the sticky checks rail in App.tsx sticks to <main>. On phones the window scrolls normally and pb-16
// keeps the last card clear of MobileNav. overflow-x-hidden is only a safety net: the real fix for sideways overflow
// on phones is minmax(0,1fr) on the grid in App.tsx. The h1 is screen-reader only; the visible title is the breadcrumb.
export function Page({ crumbs, actions, children }: { crumbs: { label: string }[]; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col min-h-dvh md:h-dvh md:min-h-0">
      <header className="h-12 shrink-0 flex items-center gap-3 border-b border-line px-4 md:px-5 bg-canvas/95 backdrop-blur sticky top-0 z-20">
        <h1 className="sr-only">BriefReady: turn vague client requests into evidence-linked briefs</h1>
        <div className="md:hidden flex items-center gap-1.5"><Logo size={20} /><span className="text-[14px] font-semibold tracking-[-0.02em]">BriefReady</span></div>
        <nav aria-label="Breadcrumb" className="hidden md:flex items-center gap-1 text-[13.5px] min-w-0">
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1 min-w-0">
              {i > 0 && <ChevronRight size={14} className="text-ink-4 shrink-0" />}
              <span className={cn('truncate', i === crumbs.length - 1 ? 'text-ink font-medium' : 'text-ink-3')}>{c.label}</span>
            </span>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </header>
      <main className="flex-1 min-h-0 pb-16 md:pb-0 overflow-y-auto overflow-x-hidden scrollbar-thin">{children}</main>
    </div>
  );
}

export { Avatar };
