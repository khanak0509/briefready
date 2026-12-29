// Cached samples: hand-written model-style proposals for realistic messages.
// The UI labels them "cached sample". They also serve as regression tests.
import type { Proposal, RawItem } from './core/types';

export interface Sample { id: string; name: string; hint: string; text: string; proposal: Proposal }

type V = ['number' | 'money' | 'date' | 'duration' | 'list', string];
const it = (
  id: string, kind: RawItem['kind'], label: RawItem['label'], decisionId: string | null,
  spans: string[], o: { x?: boolean; v?: V } = {},
): RawItem => ({
  id, kind, label, decisionId, spans, polarity: o.x ? 'excluded' : 'required',
  value: o.v ? { type: o.v[0], raw: o.v[1] } : null,
});
const P = (projectType: Proposal['projectType'], items: RawItem[]): Proposal => ({ schemaVersion: 1, projectType, items });

export const SAMPLES: Sample[] = [
  {
    id: 'bakery', name: 'Bakery site', hint: 'negation, a past price, vague words',
    text: "Build a 5-page website for my bakery. My budget is ₹25,000. Make it modern and finish it quickly. I don't need online payments; my last developer charged ₹40,000.",
    proposal: P('website', [
      it('i1', 'deliverable', 'confirmed', 'deliverable', ['Build a 5-page website for my bakery']),
      it('i2', 'scope', 'confirmed', 'page_count', ['5-page website'], { v: ['number', '5-page'] }),
      it('i3', 'budget', 'confirmed', 'budget', ['My budget is ₹25,000'], { v: ['money', '₹25,000'] }),
      it('i4', 'style', 'unclear', 'design_style', ['Make it modern']),
      it('i5', 'date', 'unclear', 'deadline', ['finish it quickly']),
      it('i6', 'feature', 'confirmed', 'online_payments', ['online payments']),
      it('i7', 'budget', 'confirmed', 'budget', ['₹40,000'], { v: ['money', '₹40,000'] }),
      it('i8', 'responsibility', 'confirmed', 'hosting_domain', ["I'll host it myself"]),
    ]),
  },
  {
    id: 'whatsapp', name: 'WhatsApp chat', hint: 'Hinglish, timestamps, a soft "later"',
    text: [
      '[28/12/26, 9:41 pm] Rohit: bhai ek website banwani hai mere gym ke liye',
      '[28/12/26, 9:42 pm] Rohit: 4-5 pages chahiye, home, plans, trainers, contact',
      '[28/12/26, 9:44 pm] Rohit: budget around 15k hai',
      '[28/12/26, 9:44 pm] Rohit: online payment nahi chahiye abhi, baad mein dekhenge',
      '[28/12/26, 9:45 pm] Rohit: jaldi chahiye, next week tak ho jaye toh best',
    ].join('\n'),
    proposal: P('website', [
      it('i1', 'deliverable', 'confirmed', 'deliverable', ['ek website banwani hai mere gym ke liye']),
      it('i2', 'scope', 'unclear', 'page_count', ['4-5 pages chahiye'], { v: ['number', '4-5 pages'] }),
      it('i3', 'scope', 'confirmed', 'page_names', ['home, plans, trainers, contact']),
      it('i4', 'budget', 'unclear', 'budget', ['budget around 15k hai'], { v: ['money', '15k'] }),
      it('i5', 'feature', 'confirmed', 'online_payments', ['online payment nahi chahiye abhi, baad mein dekhenge'], { x: true }),
      it('i6', 'date', 'unclear', 'deadline', ['next week tak ho jaye'], { v: ['date', 'next week'] }),
    ]),
  },
  {
    id: 'email', name: 'Email with signature', hint: 'quoted thread and signature are ignored',
    text: [
      'Subject: Website for our NGO', '',
      'Hi team,', '',
      'We are a small NGO working on school libraries and we need a website to share our work and accept donations. We would like about 6 pages (Home, About us, Projects, Donate, Gallery, Contact). Donations should be possible by UPI. Our budget is ₹60,000. We want the launch before 15 March.', '',
      'Our previous site was built by a volunteer in 2022 and cost nothing, so please do not compare.', '',
      'Thanks,', 'Anita', '',
      '> On 20 Dec, Anita wrote:', '> Budget was ₹30,000 in my earlier note.',
      '--', 'Anita Rao | Director', 'Sent from my iPhone',
    ].join('\n'),
    proposal: P('website', [
      it('i1', 'deliverable', 'confirmed', 'deliverable', ['we need a website to share our work and accept donations']),
      it('i2', 'scope', 'unclear', 'page_count', ['about 6 pages'], { v: ['number', '6 pages'] }),
      it('i3', 'scope', 'confirmed', 'page_names', ['Home, About us, Projects, Donate, Gallery, Contact']),
      it('i4', 'feature', 'confirmed', 'online_payments', ['Donations should be possible by UPI']),
      it('i5', 'budget', 'confirmed', 'budget', ['Our budget is ₹60,000'], { v: ['money', '₹60,000'] }),
      it('i6', 'date', 'confirmed', 'deadline', ['launch before 15 March'], { v: ['date', '15 March'] }),
    ]),
  },
  {
    id: 'bullets', name: 'Bullet list', hint: 'hedges, delegated decisions',
    text: 'Hi, need a site for my consulting firm:\n- Home / About / Services / Contact\n- Blog (maybe, not sure yet)\n- Logo? you decide\n- Hosting: you decide\n- Need it by 20 Jan\nBudget flexible.',
    proposal: P('website', [
      it('i1', 'deliverable', 'confirmed', 'deliverable', ['need a site for my consulting firm']),
      it('i2', 'scope', 'confirmed', 'page_names', ['Home / About / Services / Contact']),
      it('i3', 'feature', 'unclear', 'features', ['Blog (maybe, not sure yet)']),
      it('i4', 'responsibility', 'unclear', 'media_assets', ['Logo? you decide']),
      it('i5', 'responsibility', 'confirmed', 'hosting_domain', ['Hosting: you decide']),
      it('i6', 'date', 'confirmed', 'deadline', ['Need it by 20 Jan'], { v: ['date', '20 Jan'] }),
      it('i7', 'budget', 'unclear', 'budget', ['Budget flexible']),
    ]),
  },
  {
    id: 'conflict', name: 'Contradictory', hint: 'two budgets, two dates',
    text: 'We need the app on both Android and iOS. Our budget is ₹2 lakh, actually we can stretch to ₹3 lakh if needed. Launch by 10 Jan, but the investor demo is on 20 Jan so 20 Jan is also fine.',
    proposal: P('app', [
      it('i1', 'deliverable', 'confirmed', 'deliverable', ['We need the app']),
      it('i2', 'scope', 'confirmed', 'platforms', ['both Android and iOS']),
      it('i3', 'budget', 'confirmed', 'budget', ['Our budget is ₹2 lakh'], { v: ['money', '₹2 lakh'] }),
      it('i4', 'budget', 'confirmed', 'budget', ['we can stretch to ₹3 lakh'], { v: ['money', '₹3 lakh'] }),
      it('i5', 'date', 'confirmed', 'deadline', ['Launch by 10 Jan'], { v: ['date', '10 Jan'] }),
      it('i6', 'date', 'confirmed', 'deadline', ['20 Jan is also fine'], { v: ['date', '20 Jan'] }),
    ]),
  },
  {
    id: 'complete', name: 'Nearly complete', hint: 'a well-specified request stays mostly green',
    text: 'Please build a 6-page website for Sharma Dental Clinic: Home, About, Services, Gallery, Testimonials and Contact. Budget ₹40,000 all included. Deadline 25 January 2027. I will provide all photos and the logo; you write the text. Include a contact form and a booking request form. Hosting and domain: I already have both. Two rounds of changes. I will approve the final design myself.',
    proposal: P('website', [
      it('i1', 'deliverable', 'confirmed', 'deliverable', ['build a 6-page website for Sharma Dental Clinic']),
      it('i2', 'scope', 'confirmed', 'page_count', ['6-page website'], { v: ['number', '6-page'] }),
      it('i3', 'scope', 'confirmed', 'page_names', ['Home, About, Services, Gallery, Testimonials and Contact']),
      it('i4', 'budget', 'confirmed', 'budget', ['Budget ₹40,000 all included'], { v: ['money', '₹40,000'] }),
      it('i5', 'date', 'confirmed', 'deadline', ['Deadline 25 January 2027'], { v: ['date', '25 January 2027'] }),
      it('i6', 'responsibility', 'confirmed', 'media_assets', ['I will provide all photos and the logo']),
      it('i7', 'responsibility', 'confirmed', 'content_text', ['you write the text']),
      it('i8', 'feature', 'confirmed', 'features', ['Include a contact form and a booking request form']),
      it('i9', 'responsibility', 'confirmed', 'hosting_domain', ['Hosting and domain: I already have both']),
      it('i10', 'constraint', 'confirmed', 'revisions', ['Two rounds of changes'], { v: ['number', 'Two'] }),
      it('i11', 'responsibility', 'confirmed', 'acceptance', ['I will approve the final design myself']),
    ]),
  },
];

export const EXAMPLE_TEXT_LIMIT = 6000;
