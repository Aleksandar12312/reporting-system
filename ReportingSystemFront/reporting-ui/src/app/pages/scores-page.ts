import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiCall } from '../core/api-call';
import { AppMetaService } from '../core/app-meta.service';
import { DevModeService } from '../core/dev-mode.service';
import { ComponentUnit, IssueComponent, TIERS, Tier, UnitScore } from '../core/models';
import { UnitsApiService } from '../core/units-api.service';
import { CallStatus } from '../shared/call-status';
import {
  PRIMARY_COMPONENT,
  chipLabel,
  hasProblem,
  partLabel,
  partName,
  partsSeverity,
  problemsOf,
  sortByPartsFirst,
} from '../shared/issues';
import { locationShort, locationText } from '../shared/location';
import { TierBadge } from '../shared/tier-badge';

export type Mode = 'problematic' | 'worst' | 'scores';
export type SortKey =
  | 'serialNumber'
  | 'modelName'
  | 'location'
  | 'parts'
  | 'tier'
  | 'ratioToModel'
  | 'faults'
  | 'ratePerDay'
  | 'modelMedianRate'
  | 'exposureDays';
type SortDir = 'asc' | 'desc';

const MODES: Mode[] = ['problematic', 'worst', 'scores'];
const SORT_KEYS: SortKey[] = [
  'serialNumber', 'modelName', 'location', 'parts', 'tier', 'ratioToModel', 'faults',
  'ratePerDay', 'modelMedianRate', 'exposureDays',
];
const DEFAULT_LIMIT = 10;

/** Part filter value: units with a problem on any part. */
export const PARTS_ALL = 'ALL';
/** Part filter value: no part filter, every unit of the list. */
export const PARTS_NONE = 'NONE';
/** The list opens with scanner problems only. */
export const DEFAULT_PARTS = PRIMARY_COMPONENT;
/** Default row limit of GET /api/components/{id}/units. */
/** Rows of the part view loaded at first; "Load more" adds the same number again. */
export const DEFAULT_PART_LIMIT = 25;
export const PART_PAGE = 25;
const MAX_PART_LIMIT = 1000;
/** How many GET /api/units/{id} requests run at the same time while filling in the part view. */

/**
 * Unit faults – GET /scores, /problematic and /worst (all return UnitScore[]).
 * Search, model filter and sorting work on the loaded rows; the view lives in the URL.
 */
@Component({
  selector: 'app-scores-page',
  imports: [FormsModule, NgTemplateOutlet, DecimalPipe, TierBadge, CallStatus],
  templateUrl: './scores-page.html',
})
export class ScoresPage {
  private readonly api = inject(UnitsApiService);
  private readonly router = inject(Router);
  protected readonly meta = inject(AppMetaService);
  protected readonly dev = inject(DevModeService);

  protected readonly tiers = TIERS;
  protected readonly problemsOf = problemsOf;
  protected readonly chipLabel = chipLabel;
  protected readonly partLabel = partLabel;
  protected readonly PARTS_ALL = PARTS_ALL;
  protected readonly PART_PAGE = PART_PAGE;
  protected readonly PARTS_NONE = PARTS_NONE;
  protected readonly partName = partName;
  protected readonly locationShort = locationShort;
  protected readonly locationText = locationText;

  // ---------- Request parameters ----------
  protected readonly mode = signal<Mode>('problematic');
  /** In "Problematic" it is sent to the backend; in the other modes it filters the loaded rows. */
  protected readonly tier = signal<'' | Tier>('');
  protected readonly limit = signal<number | null>(DEFAULT_LIMIT);

  // ---------- Client-side view ----------
  protected readonly search = signal('');
  protected readonly model = signal('');
  /**
   * Which part problems are shown: a component id (only units with a problem on that part),
   * PARTS_ALL (a problem on any part) or PARTS_NONE (every unit). Starts with the scanner.
   */
  protected readonly parts = signal<IssueComponent>(DEFAULT_PARTS);
  protected readonly sortKey = signal<SortKey | null>(null);
  protected readonly sortDir = signal<SortDir>('desc');

  protected readonly call = new ApiCall<UnitScore[]>();

  // ---------- One part: GET /api/components/{id}/units ----------
  protected readonly partLimit = signal<number | null>(DEFAULT_PART_LIMIT);
  protected readonly partCall = new ApiCall<ComponentUnit[]>();
  /** Set when the backend answers 404 (older backend without the endpoint): fall back to filtering the unit list. */
  protected readonly partEndpointMissing = signal(false);

  /** A single part is chosen and the backend has the per-part endpoint. */
  protected readonly isPartView = computed(() => {
    const p = this.parts();
    return !!p && p !== PARTS_ALL && p !== PARTS_NONE && !this.partEndpointMissing();
  });

  /**
   * Rows of the part view, shown exactly like the unit list. Everything comes from the one list call
   * (no GET /api/units/{id} per row). Backend order (highest ratio of that part
   * first) unless a column is sorted; search and model are filtered on the client.
   */
  protected readonly partRows = computed(() => {
    const q = this.search().trim().toLowerCase();
    const model = this.model();
    const units = (this.partCall.data() ?? [])
      .filter(
        (u) =>
          (!q || (u.serialNumber ?? '').toLowerCase().includes(q)) &&
          (!model || u.modelName === model),
      )
      .map(componentUnitRow);
    const key = this.sortKey();
    return key ? sortUnits(units, key, this.sortDir()) : units;
  });

  /** Components for the "Show problems with" menu, scanner first (from GET /api/components). */
  protected readonly issueComponents = computed(() => this.meta.componentIdsFor(this.call.data()));

  protected readonly tierOptions = computed<Tier[]>(() =>
    this.mode() === 'problematic' ? ['CRITICAL', 'WATCH'] : TIERS,
  );

  protected readonly modelOptions = computed(() => {
    const source: { modelName: string | null }[] = this.isPartView() ? (this.partCall.data() ?? []) : (this.call.data() ?? []);
    const names = new Set(source.map((u) => u.modelName).filter((m): m is string => !!m));
    if (this.model()) names.add(this.model());
    return [...names].sort((a, b) => a.localeCompare(b));
  });

  protected readonly hasViewFilters = computed(
    () =>
      !!(
        this.search().trim() ||
        this.model() ||
        this.parts() !== DEFAULT_PARTS ||
        (this.isPartView() && this.partLimit() !== DEFAULT_PART_LIMIT) ||
        (!this.isPartView() && this.mode() !== 'problematic' && this.tier())
      ),
  );

  protected readonly rows = computed(() => {
    const q = this.search().trim().toLowerCase();
    const model = this.model();
    const parts = this.parts();
    const tier = this.mode() === 'problematic' ? '' : this.tier();
    const filtered = (this.call.data() ?? []).filter(
      (u) =>
        (!q || (u.serialNumber ?? '').toLowerCase().includes(q)) &&
        (!model || u.modelName === model) &&
        (!tier || u.tier === tier) &&
        matchesParts(u, parts),
    );
    const key = this.sortKey();
    // Default order: part problems first, then the backend's tier order.
    return key ? sortUnits(filtered, key, this.sortDir()) : sortByPartsFirst(filtered);
  });

  constructor() {
    const q = inject(ActivatedRoute).snapshot.queryParamMap;
    const mode = q.get('mode');
    if (MODES.includes(mode as Mode)) this.mode.set(mode as Mode);
    const tier = q.get('tier');
    if (TIERS.includes(tier as Tier)) this.tier.set(tier as Tier);
    const limit = Number(q.get('limit'));
    if (q.has('limit') && Number.isFinite(limit)) this.limit.set(limit);
    this.search.set(q.get('q') ?? '');
    this.model.set(q.get('model') ?? '');
    const parts = (q.get('parts') ?? '').trim().toUpperCase();
    if (parts) this.parts.set(parts === 'ALL_UNITS' ? PARTS_NONE : parts);
    const plimit = Number(q.get('plimit'));
    if (q.has('plimit') && Number.isFinite(plimit)) this.partLimit.set(plimit);
    const sort = q.get('sort');
    if (SORT_KEYS.includes(sort as SortKey)) this.sortKey.set(sort as SortKey);
    if (q.get('dir') === 'asc') this.sortDir.set('asc');
    if (this.mode() === 'problematic' && this.tier() && !this.tierOptions().includes(this.tier() as Tier)) {
      this.tier.set('');
    }

    this.load();

    // Keep the view in the URL so it can be bookmarked and shared.
    effect(() => {
      const params = {
        mode: this.mode() === 'problematic' ? null : this.mode(),
        tier: this.tier() || null,
        limit: this.mode() === 'worst' && this.limit() !== DEFAULT_LIMIT ? this.limit() : null,
        q: this.search().trim() || null,
        model: this.model() || null,
        parts: this.parts() === DEFAULT_PARTS ? null : this.parts(),
        plimit: this.isPartView() && this.partLimit() !== DEFAULT_PART_LIMIT ? this.partLimit() : null,
        sort: this.sortKey(),
        dir: this.sortKey() && this.sortDir() === 'asc' ? 'asc' : null,
      };
      this.router.navigate([], { queryParams: params, replaceUrl: true });
    });
  }

  protected setMode(mode: Mode): void {
    if (mode === this.mode()) return;
    this.mode.set(mode);
    if (mode === 'problematic' && this.tier() && !this.tierOptions().includes(this.tier() as Tier)) {
      this.tier.set('');
    }
    this.load();
  }

  protected onTierChange(value: '' | Tier): void {
    this.tier.set(value);
    if (this.mode() === 'problematic') this.load();
  }

  /** Part menu: one part loads GET /api/components/{id}/units, "All problems" / "All units" the unit list. */
  protected onPartsChange(value: IssueComponent): void {
    this.parts.set(value);
    this.load();
  }

  /**
   * Tier card click: CRITICAL/WATCH open "Problematic", OK/NO_BASELINE filter "All units".
   * A tier belongs to the unit list, so a chosen part is switched to "All units".
   */
  protected showTier(tier: Tier): void {
    if (this.isPartView()) this.parts.set(PARTS_NONE);
    const target: Mode = tier === 'CRITICAL' || tier === 'WATCH' ? 'problematic' : 'scores';
    const modeChanged = target !== this.mode();
    this.mode.set(target);
    this.tier.set(this.tier() === tier && !modeChanged ? '' : tier);
    if (modeChanged || target === 'problematic') this.load();
  }

  /** " (3)" – units with a problem on this part, from GET /api/summary; empty while it is not available. */
  protected countLabel(component: IssueComponent): string {
    const n = this.meta.summary()?.issues?.[component];
    return n === undefined || n === null ? '' : ` (${n})`;
  }

  /** "No unit has a scanner problem right now." when only the part filter hides everything. */
  protected readonly partEmptyMessage = computed(() => {
    const name = partName(this.parts());
    if (this.search().trim() || this.model()) return 'No units match the current filters.';
    return `No unit has a ${name} problem right now.`;
  });

  protected readonly emptyMessage = computed(() => {
    const parts = this.parts();
    const otherFilters = this.search().trim() || this.model() || this.tier();
    if (otherFilters || parts === PARTS_NONE) return 'No units match the current filters.';
    if (parts === PARTS_ALL) return 'No unit has a part problem in this list right now.';
    return `No unit has a ${partName(parts)} problem in this list right now.`;
  });

  protected isActiveCard(tier: Tier): boolean {
    return !this.isPartView() && this.tier() === tier;
  }

  protected load(): void {
    if (this.isPartView()) {
      this.loadPart();
      return;
    }
    switch (this.mode()) {
      case 'scores':
        this.call.run(this.api.scores());
        break;
      case 'problematic':
        this.call.run(this.api.problematic((this.tier() || null) as Tier | null));
        break;
      case 'worst':
        this.call.run(this.api.worst(this.limit()));
        break;
    }
  }

  /** One call: the rows already carry tier, faults, rate, median and days. */
  private loadPart(): void {
    this.partCall.run(this.api.componentUnits(this.parts(), null, this.partLimit()), {
      onError: () => {
        // 404: the backend does not have this endpoint yet – filter the unit list as before.
        if (this.partCall.errorStatus() === 404) {
          this.partEndpointMissing.set(true);
          this.partCall.reset();
          this.load();
        }
      },
    });
  }

  /** The backend returned as many rows as asked for, so there may be more. */
  protected readonly canLoadMore = computed(() => {
    const limit = this.partLimit() ?? DEFAULT_PART_LIMIT;
    return (this.partCall.data()?.length ?? 0) >= limit && limit < MAX_PART_LIMIT;
  });

  /**
   * Asks for the next PART_PAGE rows. The backend has no offset yet, so the list is fetched again with a
   * bigger limit.
   */
  protected loadMore(): void {
    const limit = this.partLimit() ?? DEFAULT_PART_LIMIT;
    this.partLimit.set(Math.min(MAX_PART_LIMIT, limit + PART_PAGE));
    this.loadPart();
  }

  /** Template helper: the table template gets its rows untyped. */
  protected asUnits(units: unknown): UnitScore[] {
    return units as UnitScore[];
  }

  protected sortBy(key: SortKey): void {
    if (this.sortKey() !== key) {
      this.sortKey.set(key);
      this.sortDir.set(defaultDir(key));
    } else if (this.sortDir() === defaultDir(key)) {
      this.sortDir.set(defaultDir(key) === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortKey.set(null); // third click: back to the default order (part problems, then tier)
    }
  }

  protected ariaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
    if (this.sortKey() !== key) return 'none';
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  protected sortMark(key: SortKey): string {
    if (this.sortKey() !== key) return '';
    return this.sortDir() === 'asc' ? '▲' : '▼';
  }

  protected clearViewFilters(): void {
    this.search.set('');
    this.model.set('');
    const reload = this.parts() !== DEFAULT_PARTS || this.partLimit() !== DEFAULT_PART_LIMIT;
    this.parts.set(DEFAULT_PARTS);
    this.partLimit.set(DEFAULT_PART_LIMIT);
    if (this.mode() !== 'problematic') this.tier.set('');
    if (reload) this.load();
  }

  protected openUnit(unitId: number): void {
    this.router.navigate(['/units', unitId]);
  }
}

/**
 * A row of GET /api/components/{id}/units as a unit-list row. Only the chosen part is known, so the
 * Problems column shows that part.
 */
export function componentUnitRow(u: ComponentUnit): UnitScore {
  return {
    unitId: u.unitId,
    serialNumber: u.serialNumber ?? '',
    modelName: u.modelName ?? '',
    location: u.location ?? null,
    tier: u.tier,
    faults: u.faults,
    exposureDays: u.exposureDays,
    ratePerDay: u.ratePerDay,
    modelMedianRate: u.modelMedianRate ?? null,
    ratioToModel: u.ratioToModel ?? null,
    issues: [u.issue],
  } as UnitScore;
}

/** Part filter: one component, any part (ALL) or no filter (NONE). */
export function matchesParts(unit: UnitScore, parts: IssueComponent): boolean {
  if (!parts || parts === PARTS_NONE) return true;
  if (parts === PARTS_ALL) return problemsOf(unit).length > 0;
  return hasProblem(unit, parts);
}

function defaultDir(key: SortKey): SortDir {
  return key === 'serialNumber' || key === 'modelName' || key === 'location' || key === 'tier'
    ? 'asc'
    : 'desc';
}

/** Sorts a copy; null values always go last, ties keep unitId order. */
export function sortUnits(units: UnitScore[], key: SortKey, dir: SortDir): UnitScore[] {
  const sign = dir === 'asc' ? 1 : -1;
  const value = (u: UnitScore): string | number | null =>
    key === 'tier' ? (u.tier ? TIERS.indexOf(u.tier) : null) : key === 'location' ? locationShort(u) : key === 'parts' ? partsSeverity(u) : (u[key] as string | number | null);
  return [...units].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null || va === undefined) return vb === null || vb === undefined ? a.unitId - b.unitId : 1;
    if (vb === null || vb === undefined) return -1;
    const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
    return cmp !== 0 ? cmp * sign : a.unitId - b.unitId;
  });
}
