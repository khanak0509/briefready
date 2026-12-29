// Shared data contract. The model only ever returns a `Proposal`; everything
// the user reads is built from verified `Point`s plus fixed template wording.

export type ProjectType = 'website' | 'app' | 'other';
export type Label = 'confirmed' | 'unclear';
export type Status = 'confirmed' | 'unclear' | 'missing';
export type Polarity = 'required' | 'excluded';
export type Kind =
  | 'deliverable' | 'feature' | 'scope' | 'style' | 'constraint'
  | 'date' | 'budget' | 'responsibility' | 'other';
export type ValueType = 'none' | 'number' | 'money' | 'date' | 'duration' | 'list';
export type Provenance = 'source-linked' | 'checklist-derived' | 'user-edited';

export const SCHEMA_VERSION = 1 as const;

// ---- what the model returns (validated with zod in api/ and scripts/) ----
export interface RawItem {
  id: string;
  kind: Kind;
  polarity: Polarity;
  label: Label;
  decisionId: string | null;
  spans: string[]; // 1..4 fragments copied from the request ("…" allowed inside one fragment)
  value: { type: ValueType; raw: string | null } | null;
}
export interface Proposal {
  schemaVersion: typeof SCHEMA_VERSION;
  projectType: ProjectType;
  items: RawItem[];
}

// ---- verified output ----
export interface Range { start: number; end: number } // [start, end) in the ORIGINAL text

export interface Point {
  id: string;
  kind: Kind;
  polarity: Polarity;
  status: Label; // a point is only ever Confirmed or Unclear; Missing is a decision-level state
  decisionId: string | null;
  ranges: Range[];
  quote: string; // slices of the original joined with " … "
  value: { type: ValueType; raw: string | null; canonical: string | null } | null;
  reasons: string[]; // why it is Unclear / how it was corrected
  readings: string[]; // possible meanings of vague wording, from the static word list
  source: 'model' | 'rules';
  provenance: Provenance;
  note?: string;
}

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

export interface DecisionResult {
  id: string;
  status: Status;
  pointIds: string[];
  cue?: Range; // set when "Unclear" came from the independent cue scan
  conflict?: boolean;
  negatedCue?: boolean; // the cue was found, but inside a negation ("I don't need …")
}

export interface AnalysisResult {
  mode: 'full' | 'rules-only';
  projectType: ProjectType;
  source: string; // text the analysis ran on (offsets refer to this)
  points: Point[];
  decisions: DecisionResult[];
  proof: ProofEntry[];
  stats: {
    proposed: number; passed: number; corrected: number; moved: number;
    dropped: number; rejected: number;
    confirmed: number; unclear: number; missing: number; applicable: number;
  };
  ignored: Range[]; // chat/email noise that was masked out
}

// ---- checklist ----
export type Requires = 'any' | 'number' | 'money' | 'date' | 'list';
export interface DecisionDef {
  id: string;
  title: string;
  appliesTo: ProjectType[];
  priority: 1 | 2 | 3; // 1 = blocks scope, price or deadline
  requires: Requires;
  cues: string[]; // regex sources, case-insensitive
  minCueHits: number;
  question: string; // asked when nothing is said
  unclearQuestion: string; // asked when something is said but not settled; may use {quote}
  options: string[];
  why: string;
}
