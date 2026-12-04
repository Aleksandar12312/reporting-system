import { ComponentIssue, IssueComponent, IssueMetric, UnitScore } from '../core/models';
import { parseUtc } from './utc-date.pipe';

/**
 * Texts and ordering for the part (component) problems.
 * The list of components comes from the backend (GET /api/components); this file is the only
 * place that knows component ids, and only for labels, hints and which one is shown first.
 * The backend decides the status; nothing here compares a ratio with a threshold.
 */

export type AckTarget = IssueComponent | 'ALL';

/** The most important component: always first and the default tab, as long as the backend has it. */
export const PRIMARY_COMPONENT = 'SCANNER';

interface KnownComponent {
  /** "Scanner" – tabs, chips, cards */
  label: string;
  /** "scanner" – inside sentences */
  name: string;
  /** suggestion under a problem message */
  hint: string;
  /** suggestion above a list of units with this problem */
  listHint: string;
  /** placeholder for the note in the "Mark as OK" dialog */
  notePlaceholder: string;
  /** what the part measures, for Help */
  description?: string;
  /** the metric the own wording below is written for; other metrics fall back to generic texts */
  metric?: 'SHARE' | 'PER_DAY';
  /** wording of the detail line for this component, if it has its own */
  detail?: (value: string, similar: string) => string;
  valueHeader?: string;
  sampleHeader?: string;
}

const KNOWN: Record<string, KnownComponent> = {
  SCANNER: {
    label: 'Scanner',
    name: 'scanner',
    hint: 'The scanner may need cleaning.',
    listHint: 'Units listed here may need their scanner cleaned.',
    notePlaceholder: 'scanner cleaned',
    description: 'Share of rejected notes (notes the scanner could not accept) out of all notes it read.',
    metric: 'SHARE',
    detail: (v, s) => `Rejects ${v} of notes${s}.`,
    valueHeader: 'Rejected notes',
    sampleHeader: 'Notes read',
  },
  RECYCLER: {
    label: 'Recycler',
    name: 'recycler',
    hint: 'The recycler may need to be checked.',
    listHint: 'Units listed here may need their recycler checked.',
    notePlaceholder: 'jam cleared',
    description: 'Recycler faults per day.',
    metric: 'PER_DAY',
    detail: (v, s) => `${v} faults per day${s}.`,
    valueHeader: 'Faults / day',
    sampleHeader: 'Faults counted',
  },
  PAYOUT: {
    label: 'Payout',
    name: 'payout',
    hint: 'The payout module may need to be checked.',
    listHint: 'Units listed here may need their payout module checked.',
    notePlaceholder: 'payout checked',
    description: 'Share of payouts that failed (error, incomplete payout or time-out) out of all payouts.',
    metric: 'SHARE',
    detail: (v, s) => `${v} of payouts failed${s}.`,
    valueHeader: 'Failed payouts',
    sampleHeader: 'Payouts',
  },
  JAM: {
    label: 'Note jams',
    name: 'note path',
    hint: 'Notes may be jamming – the note path may need to be cleaned or checked.',
    listHint: 'Units listed here may need their note path cleaned or checked.',
    notePlaceholder: 'jam cleared',
    description: 'Share of moved notes (stacked or paid out) that jammed.',
    metric: 'SHARE',
    detail: (v, s) => `${v} of moved notes jammed${s}.`,
    valueHeader: 'Jammed notes',
    sampleHeader: 'Notes moved',
  },
  FLOAT: {
    label: 'Float',
    name: 'float',
    hint: 'The float (cash stock) setup may need to be checked.',
    listHint: 'Units listed here may need their float setup checked.',
    notePlaceholder: 'float checked',
    description: 'Share of float setups (filling the cash stock) that ended incomplete. Often has too little data.',
    metric: 'SHARE',
    detail: (v, s) => `${v} of float setups were incomplete${s}.`,
    valueHeader: 'Incomplete floats',
    sampleHeader: 'Floats done',
  },
  OTHER: {
    label: 'Other',
    name: 'other parts',
    hint: 'The machine may need to be checked.',
    listHint: 'Units listed here may need to be checked.',
    notePlaceholder: 'checked',
  },
};

const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- Component ids and labels ----------

/** "Scanner" for known ids, the id itself for any other. */
export function partLabel(component: IssueComponent | null | undefined): string {
  if (!component) return '—';
  return KNOWN[component]?.label ?? component;
}

/** "scanner" for known ids (used inside sentences), the id itself for any other. */
export function partName(component: IssueComponent): string {
  return KNOWN[component]?.name ?? component;
}

/** Distinct ids, the primary component (scanner) first, the others in the order given. */
export function orderComponents(ids: readonly IssueComponent[]): IssueComponent[] {
  const unique = [...new Set(ids.filter(Boolean))];
  return unique.includes(PRIMARY_COMPONENT)
    ? [PRIMARY_COMPONENT, ...unique.filter((c) => c !== PRIMARY_COMPONENT)]
    : unique;
}

/** Component ids found in units' issues – a fallback while GET /api/components is not available. */
export function componentsOf(units: readonly UnitScore[] | null | undefined): IssueComponent[] {
  return orderComponents((units ?? []).flatMap((u) => (u.issues ?? []).map((i) => i.component)));
}

// ---------- Finding problems ----------

/** Finds the entry by component (never by index). */
export function issueOf(unit: UnitScore | null | undefined, component: IssueComponent): ComponentIssue | null {
  return unit?.issues?.find((i) => i.component === component) ?? null;
}

/** PROBLEM (or the older ACTIVE / RECURRING). Anything that is not OK counts as a problem. */
export function isProblem(issue: ComponentIssue | null | undefined): issue is ComponentIssue {
  return !!issue && !!issue.status && issue.status !== 'OK';
}

/** The unit's issue entries, primary component (scanner) first. */
export function issuesOf(unit: UnitScore | null | undefined): ComponentIssue[] {
  const issues = unit?.issues ?? [];
  return orderComponents(issues.map((i) => i.component))
    .map((c) => issues.find((i) => i.component === c))
    .filter((i): i is ComponentIssue => !!i);
}

/** The unit's problem entries, primary component (scanner) first. */
export function problemsOf(unit: UnitScore | null | undefined): ComponentIssue[] {
  return issuesOf(unit).filter(isProblem);
}

export function hasProblem(unit: UnitScore, component: IssueComponent): boolean {
  return isProblem(issueOf(unit, component));
}

// ---------- Texts ----------

/** Whole days between a UTC time and now; null when the time is missing or invalid. */
export function daysSince(utc: string | null | undefined, now: Date = new Date()): number | null {
  const date = parseUtc(utc);
  if (!date) return null;
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY_MS));
}

/** "Something is wrong with the scanner." / "... again, 5 days after it was marked OK." */
export function issueTitle(issue: ComponentIssue, now: Date = new Date()): string {
  const part = partName(issue.component);
  if (issue.status === 'RECURRING') {
    const days = daysSince(issue.lastOkAt, now);
    if (days === null) return `Something is wrong with the ${part} again.`;
    return `Something is wrong with the ${part} again, ${days} ${days === 1 ? 'day' : 'days'} after it was marked OK.`;
  }
  return `Something is wrong with the ${part}.`;
}

/** SHARE: value = problems / work (0..1), shown as percent. Accepts the old name too. */
export function isShareMetric(metric: IssueMetric | string | null | undefined): boolean {
  return metric === 'SHARE' || metric === 'REJECT_SHARE';
}

/** Formats a value by its metric: SHARE as whole percent, PER_DAY with two decimals. */
export function formatMetric(value: number | null | undefined, metric: IssueMetric | string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return isShareMetric(metric) ? `${Math.round(value * 100)}%` : value.toFixed(2);
}

/** True when the part's own wording was written for this metric (format always follows the metric). */
function ownWording(component: IssueComponent, metric: IssueMetric | string | null | undefined): KnownComponent | null {
  const known = KNOWN[component];
  if (!known) return null;
  if (!known.metric) return known;
  return (known.metric === 'SHARE') === isShareMetric(metric) ? known : null;
}

/** What the part measures, for Help; null for parts without an own description. */
export function partDescription(component: IssueComponent): string | null {
  return KNOWN[component]?.description ?? null;
}

/** "Rejects 30% of notes." / "0.12 faults per day." (the value of similar units is not part of the message) */
export function issueDetail(issue: ComponentIssue): string {
  if (issue.value === null) return 'No data yet.';
  const value = formatMetric(issue.value, issue.metric);
  const similar = '';
  const known = ownWording(issue.component, issue.metric)?.detail;
  if (known) return known(value, similar);
  return isShareMetric(issue.metric)
    ? `Problems in ${value} of the work${similar}.`
    : `${value} problems per day${similar}.`;
}

/** Column header for the value of one component. */
export function valueHeader(component: IssueComponent, metric: IssueMetric | string | null | undefined): string {
  const known = ownWording(component, metric);
  if (known?.valueHeader) return known.valueHeader;
  return isShareMetric(metric) ? 'Problem share' : 'Problems / day';
}

/** Column header for the sample of one component. */
export function sampleHeader(component: IssueComponent, metric: IssueMetric | string | null | undefined): string {
  const known = ownWording(component, metric);
  if (known?.sampleHeader) return known.sampleHeader;
  return isShareMetric(metric) ? 'Work counted' : 'Problems counted';
}

/**
 * Suggestion shown with a problem: "may need", never a repair procedure.
 * A recurring problem adds that the last fix did not last.
 */
export function issueHint(issue: ComponentIssue): string {
  const base = KNOWN[issue.component]?.hint ?? `The ${partName(issue.component)} may need to be checked.`;
  return issue.status === 'RECURRING' ? `${base} The problem came back after the last fix.` : base;
}

/** Same suggestion for a list of units with a problem on one part. */
export function partHint(component: IssueComponent): string {
  return KNOWN[component]?.listHint ?? `Units listed here may need their ${partName(component)} checked.`;
}

export function notePlaceholder(target: AckTarget): string {
  if (target === 'ALL') return 'checked';
  return KNOWN[target]?.notePlaceholder ?? 'checked';
}

/** Status OK, marked OK before, and too little new data yet: show the quiet "collecting" note. */
export function isCollecting(issue: ComponentIssue | null | undefined): issue is ComponentIssue {
  return !!issue && issue.status === 'OK' && !!issue.lastOkAt && !issue.enoughData;
}

/** Status OK but the backend has too little data to judge the part: show "Not enough data", never "OK". */
export function lacksData(issue: ComponentIssue | null | undefined): boolean {
  return !!issue && issue.status === 'OK' && !issue.enoughData;
}

/** Confirmation shown after a successful "Mark as OK". */
export function markedOkMessage(target: AckTarget): string {
  if (target === 'ALL') return 'All problems marked as OK.';
  return `${partLabel(target)} marked as OK.`;
}

/** Chip text for the ranking table. */
export function chipLabel(issue: ComponentIssue): string {
  return issue.status === 'RECURRING' ? `${partLabel(issue.component)} again` : partLabel(issue.component);
}

// ---------- Ordering by part problems (the backend's status decides; no thresholds here) ----------

const STATUS_RANK: Record<string, number> = { RECURRING: 2, PROBLEM: 1, ACTIVE: 1, OK: 0 };

/** PROBLEM 1 (older RECURRING 2, ACTIVE 1), OK / missing 0. */
export function statusRank(issue: ComponentIssue | null | undefined): number {
  return issue ? (STATUS_RANK[issue.status] ?? 0) : 0;
}

/**
 * How serious a unit's part problems are, for ordering: the worse status first,
 * then whether the primary component (scanner) is affected, then how many parts have a problem.
 * 0 means no part problem.
 */
export function partsSeverity(unit: UnitScore): number {
  const issues = unit.issues ?? [];
  const ranks = issues.map((i) => statusRank(i));
  const worst = ranks.length ? Math.max(...ranks) : 0;
  if (worst === 0) return 0;
  const primary = isProblem(issueOf(unit, PRIMARY_COMPONENT)) ? 1 : 0;
  const count = ranks.filter((r) => r > 0).length;
  return worst * 100 + primary * 10 + Math.min(count, 9);
}

/** Part problems first; units with equal severity keep the order they came in (the backend's tier order). */
export function sortByPartsFirst(units: UnitScore[]): UnitScore[] {
  return units
    .map((u, i) => ({ u, i, s: partsSeverity(u) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.u);
}

/** For one part: RECURRING, then ACTIVE, then OK; inside a status the highest ratio, then value, first. */
export function sortByPart(units: UnitScore[], component: IssueComponent): UnitScore[] {
  const desc = (a: number | null | undefined, b: number | null | undefined) => {
    const na = a === null || a === undefined;
    const nb = b === null || b === undefined;
    if (na || nb) return na === nb ? 0 : na ? 1 : -1;
    return b - a;
  };
  return [...units].sort((a, b) => {
    const ia = issueOf(a, component);
    const ib = issueOf(b, component);
    return (
      statusRank(ib) - statusRank(ia) ||
      desc(ia?.ratio, ib?.ratio) ||
      desc(ia?.value, ib?.value) ||
      a.unitId - b.unitId
    );
  });
}

/** "Problem" / "OK" / "Not enough data" for tables (older "Active" / "Recurring"). */
export function statusLabel(issue: ComponentIssue | null | undefined): string {
  if (lacksData(issue)) return 'Not enough data';
  switch (issue?.status) {
    case 'PROBLEM':
      return 'Problem';
    case 'RECURRING':
      return 'Recurring';
    case 'ACTIVE':
      return 'Active';
    case 'OK':
      return 'OK';
    default:
      return '—';
  }
}
