// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { SAMPLES } from '../src/samples';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k), clear: () => store.clear(),
  });
  Element.prototype.scrollIntoView = vi.fn();
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const textarea = () => screen.getByLabelText(/paste the client/i) as HTMLTextAreaElement;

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
    fireEvent.change(textarea(), { target: { value: 'Need a modern website quickly. Budget: ₹20,000' } });
    fireEvent.click(screen.getByRole('button', { name: /^analyse$/i }));
    await waitFor(() => expect(screen.getByText(/rules-only result/i)).toBeTruthy());
    // rules-only can confirm an explicitly labelled field
    expect(screen.getAllByText(/₹20,000/).length).toBeGreaterThan(0);
  });

  it('merges a model proposal and verifies it', async () => {
    const s = SAMPLES[0];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ proposal: s.proposal, model: 'test', ms: 900, cached: false }) }));
    render(<App />);
    fireEvent.change(textarea(), { target: { value: s.text + ' ' } });
    fireEvent.click(screen.getByRole('button', { name: /^analyse$/i }));
    await waitFor(() => expect(screen.getByText(/model result merged/i)).toBeTruthy());
    expect(screen.getByText(/proposed/i)).toBeTruthy();
  });

  it('keep-in-browser never calls the network', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    render(<App />);
    fireEvent.click(screen.getByLabelText(/keep in my browser/i));
    fireEvent.change(textarea(), { target: { value: 'Need a logo for my startup' } });
    fireEvent.click(screen.getByRole('button', { name: /^analyse$/i }));
    await waitFor(() => expect(screen.getByText(/nothing left your browser/i)).toBeTruthy());
    expect(f).not.toHaveBeenCalled();
  });

  it('non-request text shows the friendly empty state, not a crash', async () => {
    render(<App />);
    fireEvent.click(screen.getByLabelText(/keep in my browser/i));
    fireEvent.change(textarea(), { target: { value: 'hello there, how are you' } });
    fireEvent.click(screen.getByRole('button', { name: /^analyse$/i }));
    await waitFor(() => expect(screen.getByText(/nothing to review yet/i)).toBeTruthy());
    fireEvent.change(textarea(), { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^analyse$/i }));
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
  it('copies the WhatsApp message', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /copy for whatsapp/i }));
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
      fireEvent.click(screen.getByRole('button', { name: s.name }));
      expect(screen.getByText(/decisions settled/i)).toBeTruthy();
    }
  });
});
