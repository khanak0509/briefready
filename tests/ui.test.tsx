// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { SAMPLES } from '../src/samples';

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const store = new Map<string, string>([['briefready.welcomed', '1']]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k), clear: () => store.clear(),
  });
  Element.prototype.scrollIntoView = vi.fn();
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const textarea = () => screen.getByLabelText(/paste the client/i) as HTMLTextAreaElement;
const openEditor = () => fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
const analyseBtn = () => screen.getByRole('button', { name: /^analyse$/i });

describe('first visit', () => {
  it('shows a full cached sample result immediately, no empty page', () => {
    render(<App />);
    expect(screen.getByText(/cached sample result/i)).toBeTruthy();
    expect(screen.getByText(/decisions settled/i)).toBeTruthy();
    expect(screen.getAllByDisplayValue('To be confirmed').length).toBeGreaterThan(3);
  });
});

describe('analyse flow', () => {
  it('falls back to rules-only with a visible reason when the model is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    render(<App />);
    openEditor();
    fireEvent.change(textarea(), { target: { value: 'Need a modern website quickly. Budget: ₹20,000' } });
    fireEvent.click(analyseBtn());
    await waitFor(() => expect(screen.getByText(/rules-only result/i)).toBeTruthy());
    // rules-only can confirm an explicitly labelled field
    expect(screen.getAllByText(/₹20,000/).length).toBeGreaterThan(0);
  });

  it('merges a model proposal and verifies it', async () => {
    const s = SAMPLES[0];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ proposal: s.proposal, model: 'test', ms: 900, cached: false }) }));
    render(<App />);
    openEditor();
    fireEvent.change(textarea(), { target: { value: s.text + ' ' } });
    fireEvent.click(analyseBtn());
    await waitFor(() => expect(screen.getByText(/model result merged/i)).toBeTruthy());
    expect(screen.getAllByText(/proposed/i).length).toBeGreaterThan(0);
  });

  it('keep-in-browser never calls the network', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    render(<App />);
    openEditor();
    fireEvent.click(screen.getByLabelText(/keep in my browser/i));
    fireEvent.change(textarea(), { target: { value: 'Need a logo for my startup' } });
    fireEvent.click(analyseBtn());
    await waitFor(() => expect(screen.getByText(/nothing left your browser/i)).toBeTruthy());
    expect(f).not.toHaveBeenCalled();
  });

  it('non-request text shows the friendly empty state, not a crash', async () => {
    render(<App />);
    openEditor();
    fireEvent.click(screen.getByLabelText(/keep in my browser/i));
    fireEvent.change(textarea(), { target: { value: 'hello there, how are you' } });
    fireEvent.click(analyseBtn());
    await waitFor(() => expect(screen.getAllByText(/no project details found|nothing to review yet/i).length).toBeGreaterThan(0));
    openEditor();
    fireEvent.change(textarea(), { target: { value: 'hi' } });
    fireEvent.click(analyseBtn());
    await waitFor(() => expect(screen.getByText(/paste a client request first/i)).toBeTruthy());
  });
});

describe('editing and copying', () => {
  it('editing a brief line tags it User-edited and reset restores it', () => {
    render(<App />);
    const budget = screen.getByLabelText('Budget') as HTMLInputElement;
    fireEvent.change(budget, { target: { value: '₹30,000' } });
    expect(screen.getByText('User-edited')).toBeTruthy();
    fireEvent.click(screen.getByText('reset'));
    expect((screen.getByLabelText('Budget') as HTMLInputElement).value).toBe('₹25,000');
  });
  it('has a download button and a print-only brief with quotes, open points and the original', () => {
    const click = vi.fn();
    const create = vi.spyOn(document, 'createElement');
    URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn();
    render(<App />);
    const doc = document.querySelector('.print-only') as HTMLElement;
    expect(doc).toBeTruthy();
    expect(doc.textContent).toMatch(/Project brief \(draft\)/);
    expect(doc.textContent).toMatch(/To be confirmed with the client/);
    expect(doc.textContent).toMatch(/Original request/);
    expect(doc.textContent).toMatch(/“[^”]+”/); // at least one quoted line of proof
    create.mockImplementation(((tag: string) => {
      const el = Object.getPrototypeOf(document).createElement.call(document, tag);
      if (tag === 'a') el.click = click;
      return el;
    }) as typeof document.createElement);
    fireEvent.click(screen.getByRole('button', { name: /^download$/i }));
    expect(click).toHaveBeenCalled();
    const print = vi.fn(); vi.stubGlobal('print', print);
    fireEvent.click(screen.getByRole('button', { name: /print \/ pdf/i }));
    expect(print).toHaveBeenCalled();
  });

  it('typing in a To be confirmed line keeps the row in place and the answered question leaves the message', () => {
    render(<App />);
    const field = () => screen.getByLabelText('Deadline') as HTMLTextAreaElement;
    const before = document.querySelector('pre[aria-label="Message preview"]')!.textContent!;
    expect(before).toMatch(/deadline|date/i);
    const node = field();
    fireEvent.change(node, { target: { value: 'B' } });
    fireEvent.change(field(), { target: { value: 'Before 20 March' } });
    expect(field()).toBe(node); // same element: not rebuilt, so the cursor survives
    expect(field().value).toBe('Before 20 March');
    expect(screen.getByText('Filled in by you')).toBeTruthy();
    expect(document.querySelector('pre[aria-label="Message preview"]')!.textContent).not.toMatch(/deadline|date/i);
  });

  it('an edited Confirmed line is exported as "Filled in by you", never as stated in the request', async () => {
    // Outside review, 31 Dec: changing the budget from the client's amount left the new number under
    // "Confirmed (stated in the request)", next to the old quote. The checklist said the old value too.
    render(<App />);
    fireEvent.change(screen.getByLabelText('Budget'), { target: { value: '₹99,000' } });
    fireEvent.change(screen.getByLabelText('Number of pages'), { target: { value: '12 pages' } });
    fireEvent.click(screen.getAllByRole('button', { name: /copy brief|copy as markdown|^copy$/i })[0]);
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled());
    const md = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    const confirmed = md.split('## Filled in by you')[0].split('## Confirmed (stated in the request)')[1] ?? '';
    expect(confirmed).not.toMatch(/99,000/);
    expect(md).toMatch(/## Filled in by you[\s\S]*Budget:\*\* ₹99,000/);
    expect(md).toMatch(/\[x\] Number of pages: 12 pages/);
    expect(md).not.toMatch(/\[x\] Number of pages: 5-page/);
  });

  it('clearing a Confirmed line does not drop it from the brief or change the readiness', async () => {
    // Outside review, 31 Dec: the deleted budget vanished from the export while the page still said "Ready to start".
    render(<App />);
    fireEvent.change(screen.getByLabelText('Budget'), { target: { value: '' } });
    fireEvent.click(screen.getAllByRole('button', { name: /copy brief/i })[0]);
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled());
    const md = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(md).toMatch(/\*\*Budget:\*\*[^\n]*25,000/);
    expect(md.split('## To be confirmed with the client')[1]?.split('## Deliverables')[0] ?? '').not.toMatch(/Budget/);
  });

  it('leaving a Confirmed line with "To be confirmed" in it puts the client\'s words back', () => {
    render(<App />);
    const field = () => screen.getByLabelText('Budget') as HTMLTextAreaElement;
    const original = field().value;
    fireEvent.change(field(), { target: { value: 'To be confirmed' } });
    fireEvent.blur(field());
    expect(field().value).toBe(original);
  });

  it('does not copy the previous request\'s brief after the text was changed', async () => {
    // Outside review, 31 Dec: edit the request, skip Analyse, press Copy: the old brief was copied.
    render(<App />);
    openEditor();
    fireEvent.change(textarea(), { target: { value: 'A completely different request. Budget: 99k' } });
    fireEvent.click(screen.getAllByRole('button', { name: /copy brief/i })[0]);
    await new Promise((r) => setTimeout(r, 20));
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('copies the WhatsApp message', async () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /copy for whatsapp/i })[0]);
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled());
    const arg = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(arg).toMatch(/^Hi!/);
    expect(arg).not.toMatch(/[*#]/);
  });
  it('clicking a highlight traces to its card and clicking a card highlights the original', () => {
    const { container } = render(<App />);
    const seg = container.querySelector('.original .seg.confirmed[role=button]') as HTMLElement;
    fireEvent.click(seg);
    expect(container.querySelector('.card.active, .card.flash')).toBeTruthy();
    const card = container.querySelector('.card.unclear') as HTMLElement;
    fireEvent.click(card);
    expect(container.querySelector('.original .seg.active')).toBeTruthy();
  });
  it('switching samples works for every sample without errors', () => {
    render(<App />);
    for (const s of SAMPLES) {
      fireEvent.click(screen.getAllByRole('button', { name: s.name })[0]);
      expect(screen.getByText(/decisions settled/i)).toBeTruthy();
    }
  });
});

describe('drawers and command palette', () => {
  it('opens the proof drawer from the sidebar and lists what happened to each proposal', async () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /how was this checked/i })[0]);
    const dialog = await screen.findByRole('dialog', { name: /how was this checked/i });
    expect(dialog.textContent).toMatch(/Rejected/);
    expect(dialog.textContent).toMatch(/not found in the request/i);
  });
  it('⌘K opens the palette and a sample can be loaded from it', async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const item = await screen.findByText('Contradictory', { selector: '[cmdk-item] span' });
    fireEvent.click(item);
    await waitFor(() => expect(screen.getByText(/Cached sample: “Contradictory”/)).toBeTruthy());
  });
});

describe('calm states', () => {
  it('shows a loading skeleton, not noisy half-results, while the model is working', async () => {
    let release: (v: unknown) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise((r) => { release = r; })));
    const { container } = render(<App />);
    openEditor();
    fireEvent.change(textarea(), { target: { value: 'Need a modern website quickly. Budget is flexible.' } });
    fireEvent.click(analyseBtn());
    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeTruthy());
    expect(screen.queryByText(/mentioned, but nothing specific/i)).toBeNull();
    release({ ok: true, status: 200, json: async () => ({ proposal: SAMPLES[0].proposal, model: 't', ms: 10, cached: false }) });
    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeNull());
  });
  it('a fresh editor offers samples and disables copy actions instead of showing fake counts', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /analyse a request/i })[0]);
    expect(screen.getByText(/start from a sample/i)).toBeTruthy();
    expect((screen.getByRole('button', { name: /copy questions/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/questions selected/i)).toBeNull();
  });
  it('a request that both needs and excludes things never says "Not needed" for the whole line', async () => {
    const t = "We need a website with online appointment booking. We don't need a blog.";
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ proposal: { schemaVersion: 1, projectType: 'website', items: [
      { id: 'a', kind: 'feature', polarity: 'required', label: 'confirmed', decisionId: 'features', spans: ['online appointment booking'], value: null },
      { id: 'b', kind: 'feature', polarity: 'excluded', label: 'confirmed', decisionId: 'features', spans: ["We don't need a blog"], value: null },
    ] }, model: 't', ms: 10, cached: false }) }));
    render(<App />);
    openEditor();
    fireEvent.change(textarea(), { target: { value: t } });
    fireEvent.click(analyseBtn());
    await waitFor(() => expect(screen.getByText(/model result merged/i)).toBeTruthy());
    const line = (screen.getByLabelText('What it must do') as HTMLInputElement).value;
    expect(line).toContain('online appointment booking');
    expect(line).toMatch(/Not needed: .*blog/);
  });
});

describe('team credit', () => {
  it('shows a non-blocking card once on a first visit, naming the team and all three members', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() });
    render(<App />);
    expect(screen.queryByRole('dialog', { name: /team/i })).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    const dlg = screen.getByRole('dialog', { name: /team kuchnhipta/i });
    expect(dlg.getAttribute('aria-modal')).toBe('false');
    for (const n of ['Khanak Khandelwal', 'Pankaj Parmar', 'Nayan Patidar']) expect(dlg.textContent).toContain(n);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /team kuchnhipta/i })).toBeNull();
    vi.useRealTimers();
  });
  it('the corner card leaves by itself after 10 seconds', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    expect(screen.getByRole('dialog', { name: /team kuchnhipta/i })).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(10500); });
    expect(screen.queryByRole('dialog', { name: /team kuchnhipta/i })).toBeNull();
    vi.useRealTimers();
  });
  it('the 10 s timer is not restarted when the page re-renders meanwhile', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    expect(screen.getByRole('dialog', { name: /team kuchnhipta/i })).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    fireEvent.click(screen.getByRole('button', { name: /^dismiss$/i })); // any state change re-renders App
    await act(async () => { await vi.advanceTimersByTimeAsync(5500); });
    expect(screen.queryByRole('dialog', { name: /team kuchnhipta/i })).toBeNull();
    vi.useRealTimers();
  });
  it('Escape closes an open drawer first and leaves the corner card alone', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    fireEvent.click(screen.getAllByRole('button', { name: /how was this checked/i })[0]);
    expect(screen.getByRole('dialog', { name: /how was this checked/i })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /how was this checked/i })).toBeNull();
    expect(screen.getByRole('dialog', { name: /team kuchnhipta/i })).toBeTruthy();
    vi.useRealTimers();
  });
  it('does not interrupt someone who has already started using the app', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() });
    render(<App />);
    fireEvent.pointerDown(window);
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(screen.queryByRole('dialog', { name: /team kuchnhipta/i })).toBeNull();
    vi.useRealTimers();
  });
  it('can be reopened on purpose from the sidebar as a modal', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /about the team/i })[0]);
    expect(screen.getByRole('dialog', { name: /team kuchnhipta/i }).getAttribute('aria-modal')).toBe('true');
  });
});

describe('failure containment', () => {
  it('a broken piece shows a message instead of blanking the app', async () => {
    const { default: EB } = await import('../src/ui/ErrorBoundary');
    const Boom = () => { throw new Error('chunk failed'); };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<EB fallback={(reset) => <button onClick={reset}>Try again</button>}><Boom /></EB>);
    expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy();
  });
});

describe('stale state from an earlier request', () => {
  it('a saved draft is offered, not applied: the first screen is the usual sample', () => {
    localStorage.setItem('briefready.draft', JSON.stringify({ text: 'A yoga studio needs a booking app, budget around 60k.', edits: { budget: 'ghost' } }));
    render(<App />);
    expect(screen.getByText(/cached sample result/i)).toBeTruthy();
    expect(screen.getByText(/draft of your last request is saved/i)).toBeTruthy();
    expect(screen.queryByText('Filled in by you')).toBeNull(); // old edits are never carried over
    fireEvent.click(screen.getByRole('button', { name: /restore it/i }));
    expect(textarea().value).toMatch(/yoga studio/);
    expect(screen.queryByText(/cached sample result/i)).toBeNull();
  });
  it('Clear starts over: no old review, banner or edits stay behind', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: 'Before 20 March' } });
    expect(screen.getByText('Filled in by you')).toBeTruthy();
    openEditor();
    fireEvent.click(screen.getByRole('button', { name: /^clear$/i }));
    expect(screen.queryByText('Filled in by you')).toBeNull();
    expect(screen.queryByText(/cached sample result/i)).toBeNull();
    expect(screen.queryByLabelText('Deadline')).toBeNull();
  });
  it('lines filled in for one request do not follow you to the next', async () => {
    const s = SAMPLES[0];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ proposal: SAMPLES[1].proposal, model: 'test', ms: 900, cached: false }) }));
    render(<App />);
    fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: 'Before 20 March' } });
    openEditor();
    fireEvent.change(textarea(), { target: { value: SAMPLES[1].text } });
    fireEvent.click(analyseBtn());
    await waitFor(() => expect(screen.getByText(/model result merged/i)).toBeTruthy());
    expect(screen.queryByText('Filled in by you')).toBeNull();
    expect(s).toBeTruthy();
  });
  it('the print version and the download carry a filled-in line too', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: 'Before 20 March' } });
    const doc = document.querySelector('.print-only')!.textContent!;
    expect(doc).toMatch(/Filled in by you/);
    expect(doc).toMatch(/Deadline: Before 20 March/);
    expect(doc).not.toMatch(/Deadline: To be confirmed/);
  });
  it('picking a sample while a request is running does not paint a failure over the sample', async () => {
    vi.stubGlobal('fetch', vi.fn((_u: string, init: RequestInit) => new Promise((_res, rej) => {
      init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    })));
    render(<App />);
    openEditor();
    fireEvent.change(textarea(), { target: { value: 'Need a website for my cafe with five pages. Budget: ₹20,000' } });
    fireEvent.click(analyseBtn());
    fireEvent.click(screen.getByRole('button', { name: /whatsapp chat/i }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByText(/rules-only result|took too long|unavailable/i)).toBeNull();
    expect(screen.getByText(/cached sample: .whatsapp chat/i)).toBeTruthy();
  });
  it('the deliverables checklist shows what you filled in', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Rounds of changes'), { target: { value: '2 rounds per item' } });
    const box = screen.getByLabelText(/Rounds of changes: 2 rounds per item/) as HTMLInputElement;
    expect(box.checked).toBe(true);
  });
});


describe('keyboard and small polish (from the UX test)', () => {
  it('a drawer is a real modal: focus moves in, Tab stays inside, Escape returns focus to the opener', () => {
    render(<App />);
    const opener = screen.getByRole('button', { name: /how was this checked/i });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: /how was this checked/i });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(dialog);
    const items = [...dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')];
    expect(items.length).toBeGreaterThan(0);
    // Tab from the last control, and shift+Tab from the first, never leave the dialog
    items[items.length - 1].focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    items[0].focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    // and Tab from the dialog itself (where focus starts) lands on a control inside it
    dialog.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(dialog.contains(document.activeElement) && document.activeElement !== dialog).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /how was this checked/i })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
  it('has a skip link as the first thing Tab reaches', () => {
    render(<App />);
    const skip = screen.getByRole('link', { name: /skip to the request/i });
    expect(skip.getAttribute('href')).toBe('#request');
  });
  it('avatars take initials from letters, not from quotes or brackets', () => {
    render(<App />);
    // sample names with a leading quote or bracket: "The “make it pop” client", "Hindi (Devanagari)"
    const initials = [...document.querySelectorAll('aside nav span.inline-grid')].map((e) => e.textContent);
    expect(initials.some((t) => /[^\p{L}\p{N}]/u.test(t ?? ''))).toBe(false);
  });
});


describe('team dialog', () => {
  it('the repository name in the team dialog is a link to GitHub, opened in a new tab', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /about the team/i })[0]);
    const link = screen.getByRole('link', { name: /khanak0509\/briefready/i });
    expect(link.getAttribute('href')).toBe('https://github.com/khanak0509/briefready');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toMatch(/noopener/);
  });
});
