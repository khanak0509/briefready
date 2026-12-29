// The data contract between the model, the verifier and the UI. Types only, no logic, so the browser, the Vercel
// function and the tests all agree on one shape.
// The model only ever returns a `Proposal` (quote fragments plus labels, never prose). verify.ts turns it into
// `Point`s, each backed by a quote that exists in the request. Everything the user reads is built from those points
// plus fixed template wording (compose.ts).

export type ProjectType = 'website' | 'app' | 'other';
export type Label = 'confirmed' | 'unclear'; // what the model may claim about a quote; "missing" is never its call
export type Status = 'confirmed' | 'unclear' | 'missing';
// "excluded" means the client said they do NOT need it ("no blog", "blog nahi chahiye"). It is not a limit
// ("no more than 5 pages") and not a gap ("photos humare paas nahi hai abhi"); verify.ts keeps those three apart.
export type Polarity = 'required' | 'excluded';
export type Kind =
  | 'deliverable' | 'feature' | 'scope' | 'style' | 'constraint'
  | 'date' | 'budget' | 'responsibility' | 'other';
export type ValueType = 'none' | 'number' | 'money' | 'date' | 'duration' | 'list';
// Where a line comes from. Points are always 'source-linked'. 'checklist-derived' is a brief line nobody wrote about
// (compose.ts), 'user-edited' is set by the UI when someone types over a line. Edited text is never counted as
// Confirmed.
export type Provenance = 'source-linked' | 'checklist-derived' | 'user-edited';

export const SCHEMA_VERSION = 1 as const;

// ---- what the model returns ----
// schema.ts describes this shape to the provider and cleans the reply (coerceProposal). It is not trusted after
// that: every field below is re-checked by verify.ts.
export interface RawItem {
  id: string;
  kind: Kind;
  polarity: Polarity;
  label: Label;
  decisionId: string | null; // an id from checklist/decisions.ts; null lets verify.ts fall back on `kind`
  spans: string[]; // 1..4 fragments copied from the request ("…" allowed inside one fragment)
  value: { type: ValueType; raw: string | null } | null;
}
export interface Proposal {
  schemaVersion: typeof SCHEMA_VERSION;
  projectType: ProjectType;
  items: RawItem[];
}

// ---- verified output ----
// Offsets always point into the request as pasted. Masking (rules.ts) overwrites noise with spaces of the same length,
// so an offset into the masked text is also an offset into the original.
export interface Range { start: number; end: number } // [start, end)

export interface Point {
  id: string;
  kind: Kind;
  polarity: Polarity;
  status: Label; // a point is only ever Confirmed or Unclear; Missing is a decision-level state (nothing was said)
  decisionId: string | null;
  ranges: Range[];
  quote: string; // slices of the original joined with " … ". Shown to the user as proof, so never the model's own text
  value: { type: ValueType; raw: string | null; canonical: string | null } | null;
  reasons: string[]; // why it is Unclear, in words the user sees. How a point was corrected lives in ProofEntry.reason
  readings: string[]; // possible meanings of vague wording, from the static word list in lexicon.ts
  source: 'model' | 'rules'; // rules = found by the no-model scan in rules.ts
  provenance: Provenance;
  note?: string;
}

// What verify.ts did with one model item. This is what the Proof drawer ("How was this checked?") lists.
//   passed    kept as proposed
//   corrected kept, but the code changed something (polarity, or the quote was widened to include the "no")
//   moved     the model said Confirmed, the code made it Unclear
//   dropped   the quote exists but is not a current requirement (a past price, someone else's price)
//   rejected  no point made: quote not in the request, too short, or too broad to prove one thing
export type ProofOutcome = 'passed' | 'corrected' | 'moved' | 'dropped' | 'rejected';
export interface ProofEntry {
  itemId: string;
  kind: Kind;
  decisionId: string | null;
  proposedLabel: Label;
  proposedPolarity: Polarity;
  spans: string[];
  outcome: ProofOutcome;
  reason: string;
  pointId?: string;
}

// The state of one checklist decision after settle() in verify.ts. Missing comes only from here, never from the model.
export interface DecisionResult {
  id: string;
  status: Status;
  pointIds: string[];
  cue?: Range; // set when "Unclear" came from the independent cue scan (a related word was found, no point backs it)
  conflict?: boolean; // two Confirmed values for budget/deadline/page_count disagreed (markConflicts in verify.ts)
  // the cue was found, but inside a negation ("I don't need …"); compose.ts then asks "you do not need this, correct?"
  negatedCue?: boolean;
}

export interface AnalysisResult {
  mode: 'full' | 'rules-only'; // rules-only = no proposal (model down, slow, or "Keep in my browser"); the UI says so
  projectType: ProjectType;
  source: string; // text the analysis ran on, after masking (offsets refer to this; same length as the original)
  points: Point[];
  decisions: DecisionResult[];
  proof: ProofEntry[];
  stats: {
    // proposed..rejected count model items and add up to `proposed`; confirmed/unclear/missing count decisions
    // and add up to `applicable` (the checklist for this project type).
    proposed: number; passed: number; corrected: number; moved: number;
    dropped: number; rejected: number;
    confirmed: number; unclear: number; missing: number; applicable: number;
  };
  ignored: Range[]; // chat/email noise that was masked out
}

// ---- checklist ----
// What kind of value a quote must contain before it settles a decision (checked by satisfies() in values.ts).
export type Requires = 'any' | 'number' | 'money' | 'date' | 'list';
export interface DecisionDef {
  id: string;
  title: string;
  appliesTo: ProjectType[];
  priority: 1 | 2 | 3; // 1 = blocks scope, price or deadline
  requires: Requires;
  cues: string[]; // regex sources, compiled case-insensitive; a hit with no point behind it makes the decision Unclear
  minCueHits: number; // how many different cue words must appear before that happens (cueHit in verify.ts)
  question: string; // asked when nothing is said
  unclearQuestion: string; // asked when something is said but not settled; may use {quote} (the client's own words)
  // answers offered to the client; compose.ts drops them for an Unclear budget, deadline or page count
  options: string[];
  why: string; // one line shown under the question: why the freelancer needs this
}
