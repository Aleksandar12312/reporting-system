export type Tier = 'CRITICAL' | 'WATCH' | 'OK' | 'NO_BASELINE';

export const TIERS: Tier[] = ['CRITICAL', 'WATCH', 'OK', 'NO_BASELINE'];

/**
 * The 12 fault kinds known to the backend. Used only as a fallback while
 * GET /api/fault-kinds is not available; the backend list always wins.
 */
export const FAULT_KINDS: readonly string[] = [
  'ERROR_DURING_PAYOUT',
  'COIN_MECH_ERROR',
  'COIN_MECH_JAMMED',
  'PAYOUT_OUT_OF_SERVICE',
  'JAMMED',
  'TIME_OUT',
  'INCOMPLETE_PAYOUT',
  'INCOMPLETE_FLOAT',
  'UNSAFE_NOTE_JAM',
  'SAFE_NOTE_JAM',
  'SOFTWARE_ERROR',
  'FAIL',
];

/** Window length used in texts while GET /api/summary is not available. */
export const DEFAULT_WINDOW_DAYS = 90;

/** One hit of GET /api/units/search?serial= (serial number starts with the text). */
export interface UnitRef {
  unitId: number;
  serialNumber: string;
  modelName: string | null;
  location?: UnitLocation | null;
}

/** dim_location of a unit: name of the place, city and ISO country code. */
export interface UnitLocation {
  id?: number;
  name: string | null;
  city: string | null;
  countryCode: string | null;
}

export interface UnitScore {
  unitId: number;
  serialNumber: string;
  modelName: string;
  faults: number;
  exposureDays: number;
  ratePerDay: number;
  modelMedianRate: number | null;
  ratioToModel: number | null;
  tier: Tier;
  topPart: string | null;
  topPartFaults: number;
  topPartShare: number | null;
  scope: ProblemScope | null;
  /** Scanner and recycler status; always two entries, but find them by `component`, never by index. */
  issues: ComponentIssue[];
}

export interface FaultRanking {
  unitId: number;
  serialNumber: string;
  modelName: string;
  location?: UnitLocation | null;
  fault: string;
  faults: number;
  exposureDays: number;
  ratePerDay: number;
}

export interface FaultBreakdown {
  unitId: number;
  part: string;
  fault: string;
  faults: number;
  pctOfUnitFaults: number;
}

export interface UnitEvent {
  id: number;
  unitId: number;
  eventTime: string;
  type: string | null;
  part: string | null;
  source: string | null;
}

// ---------- Optional endpoints (section 4.2) ----------

export interface ModelStats {
  unitTypeId: number;
  modelName: string;
  windowDays: number;
  unitCount: number;
  baselineUnitCount: number;
  faultsInWindow: number;
  medianRatePerDay: number | null;
  meanRatePerDay: number | null;
  computedAt: string;
}

export interface Summary {
  computedAt: string;
  windowDays: number;
  unitCount: number;
  tiers: Record<Tier, number>;
  /** Units with an ACTIVE or RECURRING problem, per component. */
  issues?: Record<IssueComponent, number>;
}

// ---------- Scanner / recycler problems ----------

/**
 * A component id from the backend configuration (today SCANNER, RECYCLER, PAYOUT, JAM, FLOAT; more can be added there).
 * Never hard-code the list: read it from GET /api/components.
 */
export type IssueComponent = string;
/**
 * OK or PROBLEM. ACTIVE and RECURRING are older backend values, still understood as a problem
 * so an old backend does not break the page.
 */
export type IssueStatus = 'OK' | 'PROBLEM' | 'ACTIVE' | 'RECURRING';

/** One row of GET /api/components/{id}/units: a unit with only that part's issue (no tier, no other parts). */
/** A row of GET /api/components/{id}/units: the unit's numbers plus the chosen part, in one call. */
export interface ComponentUnit {
  unitId: number;
  serialNumber: string;
  modelName: string;
  location: UnitLocation | null;
  tier: Tier;
  faults: number;
  exposureDays: number;
  ratePerDay: number;
  modelMedianRate: number | null;
  ratioToModel: number | null;
  issue: ComponentIssue;
}
/** SHARE: value = problems / work (0..1); PER_DAY: value = problems per day. Old names still accepted. */
export type IssueMetric = 'SHARE' | 'PER_DAY' | 'REJECT_SHARE' | 'FAULTS_PER_DAY';

/** GET /api/components – one entry per component, in configuration order. */
export interface ComponentDefinition {
  id: IssueComponent;
  metric: IssueMetric;
  /** event names counted as work (SHARE only, else []) */
  work: string[];
  /** event names counted as problems */
  problems: string[];
  minWork: number;
  minDays: number;
  minProblems: number;
  ratio: number;
}

export interface ComponentIssue {
  component: IssueComponent;
  status: IssueStatus;
  metric: IssueMetric;
  value: number | null;
  modelMedian: number | null;
  ratio: number | null;
  /** SHARE: work events (e.g. notes read); PER_DAY: problem events (e.g. faults) */
  sample: number;
  enoughData: boolean;
  /** UTC, no zone: pass through utcDate */
  countingSince: string;
  /** UTC, no zone */
  lastOkAt: string | null;
  lastOkBy: string | null;
  lastOkNote: string | null;
}

export interface AckRequest {
  by: string;
  note?: string | null;
}

export interface IssueAck {
  id: number;
  unitId: number;
  component: IssueComponent;
  ackedAt: string;
  ackedBy: string;
  note: string | null;
}

// ---------- Machine reset (e.g. after a service) ----------

/** POST /api/units/{unitId}/reset body – same shape as "mark as OK". */
export type ResetRequest = AckRequest;

/** GET /api/units/{unitId}/resets – newest first. Times are UTC without a zone. */
export interface UnitReset {
  id: number;
  unitId: number;
  resetAt: string;
  resetBy: string;
  note: string | null;
  /** start of the next day: from then on the machine counts as new */
  countingFrom: string;
}

/** GET /api/units/{unitId}/components/{component}/daily – one part of one unit per day. */
export interface ComponentDaily {
  unitId: number;
  serialNumber: string;
  component: IssueComponent;
  metric: IssueMetric;
  from: string;
  to: string;
  modelMedian: number | null;
  threshold: number | null;
  value: number | null;
  status: IssueStatus;
  /** start of the data the status is based on (window start, or the day after "marked OK") */
  countingSince: string | null;
  /** SHARE: value = problems / work (null on a day without work); PER_DAY: value = problems */
  days: { date: string; work: number; problems: number; value: number | null }[];
}

// ---------- Scanner / recycler problems ----------

export type IssueComponent = 'SCANNER' | 'RECYCLER';
export type IssueStatus = 'OK' | 'ACTIVE' | 'RECURRING';
export type IssueMetric = 'REJECT_SHARE' | 'FAULTS_PER_DAY';

export const ISSUE_COMPONENTS: IssueComponent[] = ['SCANNER', 'RECYCLER'];

export interface ComponentIssue {
  component: IssueComponent;
  status: IssueStatus;
  metric: IssueMetric;
  value: number | null;
  modelMedian: number | null;
  ratio: number | null;
  sample: number;
  enoughData: boolean;
  /** UTC, no zone: pass through utcDate */
  countingSince: string;
  /** UTC, no zone */
  lastOkAt: string | null;
  lastOkBy: string | null;
  lastOkNote: string | null;
}

export interface AckRequest {
  by: string;
  note?: string | null;
}

export interface IssueAck {
  id: number;
  unitId: number;
  component: IssueComponent;
  ackedAt: string;
  ackedBy: string;
  note: string | null;
}
