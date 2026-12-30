import type { DecisionDef } from '../types.js';

// The 21 decisions a freelancer needs settled before quoting. This list is where "Missing" comes from: the model
// never says something is missing, the code does, by checking these. Edit here to add or change a decision.
//
// The `id` is a shared vocabulary, not just a label. The model must pick one as `decisionId` (the enum in
// core/schema.ts is built from it), prompt.ts lists them to the model, the gold sets in samples/gold/ are labelled
// with them, and compose.ts keeps per-type wording keyed on them. Renaming an id breaks all of those; the gold test
// 'ids exist, apply to the project type, quotes appear in the text' (tests/gold.test.ts) catches the labels.
//
// Array order is display order: buildBrief() walks it, so it is the order of the brief lines. Questions are sorted
// by `priority` afterwards and keep this order inside one priority.
//
// This is a .ts file with JSON-shaped data on purpose: it was decisions.json until node's ESM loader could not import
// it (commit 4cd7da4). Hence the quoted keys and the doubled backslashes in `cues`.
//
// Fields:
//   appliesTo   Project types that are asked this. For any other type the decision does not exist: it is not
//               counted, not shown, and a point the model files under it ends up in "Other stated points"
//               (otherPoints() in compose.ts). Example: page_count is website only, platforms is app only.
//   priority    1 = without it nobody can scope, price or schedule the work (these are the "blockers" in readiness()),
//               2 = matters, 3 = nice to settle. Becomes the question group first / also / nice.
//   requires    What kind of value a quote must contain before it settles the decision, checked by satisfies() in
//               values.ts against the Confirmed quotes. 'any' means any verified quote is enough. The strict ones are
//               on purpose: a deadline needs a day and a month ("end of March" stays Unclear), a budget needs an
//               amount, page_names needs a list or a count. A stricter `requires` means more Unclear, never a wrong
//               Confirmed.
//   cues        Regex sources (written as strings, case-insensitive, run by cueHit() in verify.ts). They are the
//               independent scan that does not trust the model: if the model proposed nothing for a decision but a
//               cue matches outside the masked noise (quoted email, signature), the decision is Unclear
//               ("mentioned, not settled") instead of Missing, and compose.ts shows that clause as the quote. A cue
//               can only turn Missing into Unclear. It can never produce a Confirmed. deliverable has no cues: only
//               the model can find it, so it is either Confirmed or Missing.
//   minCueHits  How many different cue words must appear before the scan counts. Almost always 1. page_names needs 2
//               because one stray "contact" or "menu" is not a page list; two different page words are.
//   question    Asked when nothing was said (Missing). Template wording, never model text.
//   unclearQuestion
//               Asked when something was said but not settled. "{quote}" is replaced with the client's own words.
//   options     Stock answers offered under a Missing question. compose.ts drops them for budget, deadline and
//               page_count once the client has given a value of their own (OWN_VALUE_ONLY), and overrides the wording
//               for apps and for design / video / writing jobs (APP_WORDING, OTHER_WORDING).
//   why         One line shown next to the question: why a freelancer needs this answer.
export const DECISIONS: DecisionDef[] = [
  {
    "id": "deliverable",
    "title": "What is being built",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 1,
    "requires": "any",
    "cues": [],
    "minCueHits": 1,
    "question": "What exactly do you need built? Please describe it in a sentence.",
    "unclearQuestion": "You wrote “{quote}”. Can you describe exactly what you want delivered?",
    "options": [],
    "why": "Without a clear deliverable nobody can scope or price the work."
  },
  {
    "id": "deadline",
    "title": "Deadline",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 1,
    "requires": "date",
    "cues": [
      "\\bdeadline\\b",
      "\\bdue\\b",
      "\\blaunch\\b",
      "\\bby\\s+\\d",
      "\\bwithin\\s+\\d",
      "\\bquick(?:ly)?\\b",
      "\\basap\\b",
      "\\bsoon\\b",
      "\\burgent",
      "\\bjaldi\\b",
      "\\btomorrow\\b",
      "\\bnext week\\b",
      "\\bgo live\\b"
    ],
    "minCueHits": 1,
    "question": "What date do you need this by?",
    "unclearQuestion": "You wrote “{quote}”. What is the exact date you need it by?",
    "options": [
      "Within 1 week",
      "Within 2–3 weeks",
      "Within a month",
      "A specific date (please write it)"
    ],
    "why": "The deadline decides how the work is planned and priced."
  },
  {
    "id": "budget",
    "title": "Budget",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 1,
    "requires": "money",
    "cues": [
      "\\bbudget\\b",
      "₹",
      "\\brs\\.?\\s*\\d",
      "\\binr\\b",
      "\\bprice\\b",
      "\\bcost\\b",
      "\\bafford",
      "\\bcheap",
      "\\blakh\\b",
      "\\bk\\b(?=\\W|$)"
    ],
    "minCueHits": 1,
    "question": "What budget do you have in mind for this?",
    "unclearQuestion": "You wrote “{quote}”. What is the exact amount, is it a firm limit or can it stretch (by how much), and what does it cover?",
    "options": [
      "Under ₹10,000",
      "₹10,000–25,000",
      "₹25,000–50,000",
      "Above ₹50,000"
    ],
    "why": "Scope and budget must match before work begins."
  },
  {
    "id": "page_count",
    "title": "Number of pages",
    "appliesTo": [
      "website"
    ],
    "priority": 1,
    "requires": "number",
    "cues": [
      "\\b\\d+\\s*-?\\s*pages?\\b",
      "\\bpages?\\b",
      "\\bsingle page\\b",
      "\\blanding page\\b",
      "\\bone[- ]?pager\\b"
    ],
    "minCueHits": 1,
    "question": "How many pages or sections should the site have?",
    "unclearQuestion": "You wrote “{quote}”. How many pages do you mean exactly?",
    "options": [
      "1 (landing page)",
      "3–5",
      "6–10",
      "More than 10"
    ],
    "why": "Page count is the biggest driver of effort for a website."
  },
  {
    "id": "page_names",
    "title": "Which pages",
    "appliesTo": [
      "website"
    ],
    "priority": 2,
    "requires": "list",
    "cues": [
      "\\b(?:home|about(?: us)?|contact|menu|services?|gallery|portfolio|pricing|faq|blog|testimonials?)\\b"
    ],
    "minCueHits": 2,
    "question": "Which pages do you want? (for example Home, About, Menu, Contact)",
    "unclearQuestion": "You mentioned “{quote}”. Can you list every page you need?",
    "options": [],
    "why": "A named page list turns “5 pages” into something checkable."
  },
  {
    "id": "features",
    "title": "What it must do",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 1,
    "requires": "any",
    "cues": [
      "\\bform\\b",
      "\\blogin\\b",
      "\\bsign[- ]?up\\b",
      "\\bcart\\b",
      "\\bcheckout\\b",
      "\\bbooking\\b",
      "\\bappointment",
      "\\bsearch\\b",
      "\\bchat\\b",
      "\\bblog\\b",
      "\\bcms\\b",
      "\\badmin\\b",
      "\\bnewsletter\\b",
      "\\bmap\\b",
      "\\bmultilingual\\b",
      "\\bnotification",
      "\\bdashboard\\b",
      "\\border(?:ing| form| online)?\\b",
      "\\bfeatures?\\b"
    ],
    "minCueHits": 1,
    "question": "What must it be able to do? (for example contact form, online ordering, login, booking)",
    "unclearQuestion": "You mentioned “{quote}”. What exactly should it do, step by step?",
    "options": [],
    "why": "Features are the main source of scope disagreements."
  },
  {
    "id": "design_style",
    "title": "Look and feel",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 2,
    "requires": "any",
    "cues": [
      "\\bdesign\\b",
      "\\bstyle\\b",
      "\\blook\\b",
      "\\bcolou?rs?\\b",
      "\\bbrand",
      "\\btheme\\b",
      "\\bfont\\b",
      "\\bmodern\\b",
      "\\bclean\\b",
      "\\bminimal"
    ],
    "minCueHits": 1,
    "question": "Do you have a colour scheme, logo or example sites whose look you like?",
    "unclearQuestion": "You wrote “{quote}”. Can you share one or two examples of the look you mean?",
    "options": [
      "I have a logo and colours",
      "Use a standard template",
      "Show me options",
      "Like this example (please write it)"
    ],
    "why": "“Modern” and “clean” mean different things to different people."
  },
  {
    "id": "content_text",
    "title": "Who writes the text",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 2,
    "requires": "any",
    "cues": [
      "\\bcontent\\b",
      "\\bcopy\\b",
      "\\btext\\b",
      "\\bwrite\\b",
      "\\bwording\\b",
      "\\bdescriptions?\\b"
    ],
    "minCueHits": 1,
    "question": "Who will write the text for each page?",
    "unclearQuestion": "You mentioned “{quote}”. Who will write and supply the final text?",
    "options": [
      "I will provide it",
      "You write it",
      "Needs a copywriter"
    ],
    "why": "Late or missing content is the most common cause of delays."
  },
  {
    "id": "media_assets",
    "title": "Photos, logo and media",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 2,
    "requires": "any",
    "cues": [
      "\\bphotos?\\b",
      "\\bimages?\\b",
      "\\bpictures?\\b",
      "\\blogo\\b",
      "\\bvideos?\\b",
      "\\bassets?\\b",
      "\\bbranding\\b"
    ],
    "minCueHits": 1,
    "question": "Who will supply photos, logo and other media?",
    "unclearQuestion": "You mentioned “{quote}”. Who supplies the final files, and by when?",
    "options": [
      "I will send them",
      "Use stock images",
      "Please arrange a photoshoot"
    ],
    "why": "Assets decide both the timeline and the cost."
  },
  {
    "id": "online_payments",
    "title": "Online payments or orders",
    "appliesTo": [
      "website",
      "app"
    ],
    "priority": 2,
    "requires": "any",
    "cues": [
      "\\bpayments?\\b",
      "\\bcheckout\\b",
      "\\bcart\\b",
      "\\bonline order",
      "\\bpay online\\b",
      "\\bupi\\b",
      "\\brazorpay\\b",
      "\\bstripe\\b",
      "\\bpaytm\\b"
    ],
    "minCueHits": 1,
    "question": "Should customers be able to order or pay online, or only view information?",
    "unclearQuestion": "You wrote “{quote}”. Should customers be able to place orders or pay on the site?",
    "options": [
      "Only view information",
      "Order form, pay on delivery",
      "Full online payment"
    ],
    "why": "Payments add integration, security and testing work."
  },
  {
    "id": "hosting_domain",
    "title": "Hosting and domain",
    "appliesTo": [
      "website"
    ],
    "priority": 2,
    "requires": "any",
    "cues": [
      "\\bhost(?:ing)?\\b",
      "\\bdomain\\b",
      "\\bserver\\b",
      "\\bdeploy",
      "\\bgo live\\b",
      "\\bkeep(?:ing)? the site online\\b",
      "\\bwww\\."
    ],
    "minCueHits": 1,
    "question": "Who will handle hosting and the domain name, and who pays for them?",
    "unclearQuestion": "You mentioned “{quote}”. Who sets up and pays for hosting and the domain?",
    "options": [
      "I already have both",
      "You arrange it, I pay",
      "You arrange and include it"
    ],
    "why": "Running costs and ownership of the domain are often forgotten."
  },
  {
    "id": "cms_updates",
    "title": "Updating content later",
    "appliesTo": [
      "website"
    ],
    "priority": 3,
    "requires": "any",
    "cues": [
      "\\bcms\\b",
      "\\bwordpress\\b",
      "\\bupdate (?:it )?myself\\b",
      "\\bedit (?:it )?myself\\b",
      "\\badmin panel\\b",
      "\\beasy to update\\b"
    ],
    "minCueHits": 1,
    "question": "Will you update the site yourself later, or should it be fixed once delivered?",
    "unclearQuestion": "You mentioned “{quote}”. Who will update content after launch?",
    "options": [
      "I will update it",
      "Fixed once delivered",
      "Ongoing support"
    ],
    "why": "This decides whether an admin panel is needed."
  },
  {
    "id": "platforms",
    "title": "Platforms",
    "appliesTo": [
      "app"
    ],
    "priority": 1,
    "requires": "any",
    "cues": [
      "\\bandroid\\b",
      "\\bios\\b",
      "\\biphone\\b",
      "\\bipad\\b",
      "\\bplay store\\b",
      "\\bapp store\\b",
      "\\bweb app\\b",
      "\\bcross[- ]?platform\\b",
      "\\bboth\\b"
    ],
    "minCueHits": 1,
    "question": "Which platforms do you need: Android, iOS, or both?",
    "unclearQuestion": "You wrote “{quote}”. Which platforms exactly?",
    "options": [
      "Android only",
      "iOS only",
      "Both",
      "Web app"
    ],
    "why": "Each platform multiplies effort."
  },
  {
    "id": "accounts_login",
    "title": "Accounts and login",
    "appliesTo": [
      "app"
    ],
    "priority": 2,
    "requires": "any",
    "cues": [
      "\\blogin\\b",
      "\\bsign[- ]?up\\b",
      "\\baccounts?\\b",
      "\\botp\\b",
      "\\bsign in\\b"
    ],
    "minCueHits": 1,
    "question": "Do users need to create accounts or log in?",
    "unclearQuestion": "You mentioned “{quote}”. How should people sign in?",
    "options": [
      "No login",
      "Phone number + OTP",
      "Email + password",
      "Google sign-in"
    ],
    "why": "Accounts change the data, security and support needed."
  },
  {
    "id": "backend_data",
    "title": "Data and backend",
    "appliesTo": [
      "app"
    ],
    "priority": 2,
    "requires": "any",
    "cues": [
      "\\bbackend\\b",
      "\\bapi\\b",
      "\\bdatabase\\b",
      "\\bfirebase\\b",
      "\\bexisting (?:system|software|website)\\b",
      "\\bintegrat"
    ],
    "minCueHits": 1,
    "question": "Is there an existing system or data this must connect to?",
    "unclearQuestion": "You mentioned “{quote}”. What exactly must it connect to?",
    "options": [
      "Nothing, build from scratch",
      "An existing website or system",
      "A spreadsheet or API"
    ],
    "why": "Integration with existing systems is a hidden cost."
  },
  {
    "id": "store_publishing",
    "title": "Publishing to app stores",
    "appliesTo": [
      "app"
    ],
    "priority": 3,
    "requires": "any",
    "cues": [
      "\\bplay store\\b",
      "\\bapp store\\b",
      "\\bpublish",
      "\\bupload to\\b"
    ],
    "minCueHits": 1,
    "question": "Who will create the store accounts and publish the app?",
    "unclearQuestion": "You mentioned “{quote}”. Who publishes it and under whose account?",
    "options": [
      "I will, you guide me",
      "You publish under my account",
      "You publish under yours"
    ],
    "why": "Store accounts have fees and review times."
  },
  {
    "id": "format_specs",
    "title": "Format and size",
    "appliesTo": [
      "other"
    ],
    "priority": 1,
    "requires": "any",
    "cues": [
      "\\bformat\\b",
      "\\blength\\b",
      "\\bmin(?:s|utes?)?\\b",
      "\\bwords?\\b",
      "\\bsize\\b",
      "\\bresolution\\b",
      "\\bpng\\b",
      "\\bsvg\\b",
      "\\bpdf\\b",
      "\\breels?\\b",
      "\\bsec(?:s|onds?)?\\b"
    ],
    "minCueHits": 1,
    "question": "What format, length or size do you need the final files in?",
    "unclearQuestion": "You wrote “{quote}”. What exact format and length do you need?",
    "options": [],
    "why": "Format and length define the amount of work."
  },
  {
    "id": "target_users",
    "title": "Who it is for",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 3,
    "requires": "any",
    "cues": [
      "\\bcustomers?\\b",
      "\\busers?\\b",
      "\\bstudents?\\b",
      "\\baudience\\b",
      "\\bpatients?\\b",
      "\\bvisitors?\\b",
      "\\bmembers?\\b"
    ],
    "minCueHits": 1,
    "question": "Who will use it? (for example customers, staff, students)",
    "unclearQuestion": "You mentioned “{quote}”. Who exactly is the main audience?",
    "options": [],
    "why": "Knowing the audience shapes design and features."
  },
  {
    "id": "revisions",
    "title": "Rounds of changes",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 2,
    "requires": "number",
    "cues": [
      "\\brevisions?\\b",
      "\\brounds? of\\b",
      "\\bchanges? included\\b",
      "\\btweaks?\\b",
      "\\biterations?\\b"
    ],
    "minCueHits": 1,
    "question": "How many rounds of changes should be included?",
    "unclearQuestion": "You mentioned “{quote}”. How many rounds of changes are included?",
    "options": [
      "1",
      "2",
      "3",
      "Unlimited within reason"
    ],
    "why": "Unplanned revisions are the main source of unpaid work."
  },
  {
    "id": "acceptance",
    "title": "What counts as finished",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 2,
    "requires": "any",
    "cues": [
      "\\bapprov",
      "\\bsign[- ]?off\\b",
      "\\bdefinition of done\\b",
      "\\bacceptance\\b",
      "\\bfinished when\\b",
      "\\bdone when\\b",
      "\\bready when\\b"
    ],
    "minCueHits": 1,
    "question": "How will we both agree the work is finished? Who gives the final approval?",
    "unclearQuestion": "You mentioned “{quote}”. Who approves, and what must be true for it to count as finished?",
    "options": [],
    "why": "A shared definition of done prevents endless adjustments."
  },
  {
    "id": "payment_terms",
    "title": "Payment terms",
    "appliesTo": [
      "website",
      "app",
      "other"
    ],
    "priority": 3,
    "requires": "any",
    "cues": [
      "\\badvance\\b",
      "\\bmilestone",
      "\\binvoice\\b",
      "\\bpayment terms?\\b",
      "\\bupfront\\b",
      "\\b50\\s?%",
      "\\bpaid (?:in|after|on)\\b",
      "\\bhalf\\b"
    ],
    "minCueHits": 1,
    "question": "How and when will payment happen? (for example half in advance, half on delivery)",
    "unclearQuestion": "You mentioned “{quote}”. How and when will payment be made?",
    "options": [
      "100% advance",
      "50% advance, 50% on delivery",
      "By milestones"
    ],
    "why": "Agreeing payment terms early avoids awkward conversations later."
  }
];
