import { DatePipe, DecimalPipe, Location, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiCall } from '../core/api-call';
import { AppMetaService } from '../core/app-meta.service';
import { DevModeService } from '../core/dev-mode.service';
import { FaultBreakdown, IssueAck, UnitEvent, UnitReset, UnitScore } from '../core/models';
import { locationText } from '../shared/location';
import { UnitsApiService } from '../core/units-api.service';
import { CallStatus } from '../shared/call-status';
import {
  AckTarget,
  isCollecting,
  issueDetail,
  issueHint,
  issueTitle,
  formatMetric,
  issuesOf,
  lacksData,
  markedOkMessage,
  partLabel,
  partName,
  problemsOf,
  sampleHeader,
  statusLabel,
  valueHeader,
} from '../shared/issues';
import { MarkOkDialog } from '../shared/mark-ok-dialog';
import { ResetDialog } from '../shared/reset-dialog';
import { TierBadge } from '../shared/tier-badge';
import { UnitCharts } from '../shared/unit-charts';
import { UtcDatePipe } from '../shared/utc-date.pipe';

type EventTab = 'events' | 'fault-events';

/** Select value meaning "the field is null / not recorded". */
export const NONE = '__none__';

/**
 * Unit window: header from GET /api/units/{id} (falls back to /scores while that endpoint
 * does not exist), breakdown from /{id}/faults, events from /{id}/events and /{id}/fault-events.
 */
@Component({
  selector: 'app-unit-detail-page',
  imports: [
    FormsModule, NgTemplateOutlet, RouterLink, DatePipe, DecimalPipe,
    UtcDatePipe, TierBadge, CallStatus, MarkOkDialog, ResetDialog, UnitCharts,
  ],
  templateUrl: './unit-detail-page.html',
})
export class UnitDetailPage {
  private readonly api = inject(UnitsApiService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  protected readonly meta = inject(AppMetaService);
  protected readonly dev = inject(DevModeService);

  /** Route parameter :id (bound by withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly NONE = NONE;

  protected readonly tab = signal<EventTab>('events');
  protected readonly eventsLimit = signal<number | null>(100);
  protected readonly faultEventsLimit = signal<number | null>(100);

  protected readonly unit = new ApiCall<UnitScore>();
  /** Used only when GET /api/units/{id} answers 404. */
  protected readonly unitFallback = new ApiCall<UnitScore[]>();
  protected readonly faults = new ApiCall<FaultBreakdown[]>();
  protected readonly events = new ApiCall<UnitEvent[]>();
  protected readonly faultEvents = new ApiCall<UnitEvent[]>();

  // ---------- Scanner / recycler problems ----------
  protected readonly issueTitle = issueTitle;
  protected readonly issueDetail = issueDetail;
  protected readonly issueHint = issueHint;
  protected readonly partLabel = partLabel;
  protected readonly partName = partName;
  protected readonly locationText = locationText;
  protected readonly statusLabel = statusLabel;
  protected readonly formatMetric = formatMetric;
  protected readonly lacksData = lacksData;
  protected readonly valueHeader = valueHeader;
  protected readonly sampleHeader = sampleHeader;

  /** Open "Mark as OK" dialog, or null. */
  protected readonly dialogTarget = signal<AckTarget | null>(null);
  /** Short confirmation after a successful "Mark as OK". */
  protected readonly toast = signal<string | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly historyOpen = signal(false);
  protected readonly history = new ApiCall<IssueAck[]>();

  // ---------- Machine reset ----------
  protected readonly resetOpen = signal(false);
  /** GET /api/units/{id}/resets – newest first; empty or failed means "never reset" / not available. */
  protected readonly resets = new ApiCall<UnitReset[]>();
  protected readonly lastReset = computed(() => this.resets.data()?.[0] ?? null);

  // ---------- Filters (client-side, applied to the loaded event lists) ----------
  protected readonly search = signal('');
  protected readonly partFilter = signal('');
  protected readonly sourceFilter = signal('');
  protected readonly typeFilter = signal('');
  protected readonly breakdownSearch = signal('');

  protected readonly hasFilters = computed(
    () => !!(this.search().trim() || this.partFilter() || this.sourceFilter() || this.typeFilter()),
  );

  /** Events of the active tab (unfiltered). */
  private readonly activeList = computed(
    () => (this.tab() === 'events' ? this.events.data() : this.faultEvents.data()) ?? [],
  );

  /** Dropdown options are built from both lists, so switching tabs keeps the same choices. */
  private readonly allLoaded = computed(() => [...(this.events.data() ?? []), ...(this.faultEvents.data() ?? [])]);
  // The currently selected value is always kept as an option, so the select never shows blank.
  protected readonly partOptions = computed(() =>
    withSelected(distinct(this.allLoaded().map((e) => e.part)), this.partFilter()),
  );
  protected readonly sourceOptions = computed(() =>
    withSelected(distinct(this.allLoaded().map((e) => e.source)), this.sourceFilter()),
  );
  protected readonly typeOptions = computed(() =>
    withSelected(distinct(this.allLoaded().map((e) => e.type)), this.typeFilter()),
  );

  protected readonly filteredEvents = computed(() => {
    const q = this.search().trim().toLowerCase();
    const part = this.partFilter();
    const source = this.sourceFilter();
    const type = this.typeFilter();
    return this.activeList().filter(
      (e) =>
        matches(e.part, part) &&
        matches(e.source, source) &&
        matches(e.type, type) &&
        (!q ||
          [e.id, e.part, e.part ? partLabel(e.part) : null, e.source, e.type].some(
            (v) => v !== null && String(v).toLowerCase().includes(q),
          )),
    );
  });

  protected readonly activeTotal = computed(() => this.activeList().length);

  protected readonly filteredBreakdown = computed(() => {
    const q = this.breakdownSearch().trim().toLowerCase();
    const rows = this.faults.data() ?? [];
    return q
      ? rows.filter(
          (f) =>
            f.part.toLowerCase().includes(q) ||
            partLabel(f.part).toLowerCase().includes(q) ||
            f.fault.toLowerCase().includes(q),
        )
      : rows;
  });

  /** Header data: the unit endpoint, or the matching /scores row as a fallback. */
  protected readonly summary = computed<UnitScore | null>(() => {
    const direct = this.unit.data();
    if (direct) return direct;
    const id = Number(this.id());
    return this.unitFallback.data()?.find((u) => u.unitId === id) ?? null;
  });

  protected readonly headerLoading = computed(() => this.unit.loading() || this.unitFallback.loading());
  protected readonly headerError = computed(() => {
    if (this.unit.errorStatus() !== null && this.unit.errorStatus() !== 404) return this.unit.error();
    return this.unitFallback.error();
  });

  /** Components with a problem – one message box each. */
  protected readonly problems = computed(() => problemsOf(this.summary()));

  /** All parts of the unit, scanner first (for the parts overview table). */
  protected readonly allParts = computed(() => issuesOf(this.summary()));

  /** Parts the backend cannot judge yet (status OK, enoughData false). */
  protected readonly partsWithoutData = computed(() => this.allParts().filter(lacksData));

  /** Components marked OK recently, still collecting new data (quiet note, no box). */
  protected readonly collecting = computed(() => issuesOf(this.summary()).filter(isCollecting));

  protected readonly maxFaults = computed(() =>
    Math.max(1, ...(this.faults.data() ?? []).map((f) => f.faults)),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.toastTimer));
    this.meta.ensureFaultKinds();
    // Reload everything (and reset filters) whenever the :id in the URL changes.
    effect(() => {
      const id = this.id();
      untracked(() => {
        this.clearFilters();
        this.breakdownSearch.set('');
        this.dialogTarget.set(null);
        this.resetOpen.set(false);
        this.history.reset();
        this.resets.reset();
        this.loadAll(id);
      });
    });
  }

  protected loadAll(id = this.id()): void {
    this.loadHeader(id);
    this.loadResets(id);
    this.loadFaults(id);
    this.loadEvents(id);
    this.loadFaultEvents(id);
  }

  protected loadHeader(id = this.id()): void {
    this.unitFallback.reset();
    this.unit.run(this.api.unit(id), {
      onError: () => {
        // 404: either the endpoint does not exist yet or the unit is unknown – /scores answers both.
        if (this.unit.errorStatus() === 404) {
          this.unitFallback.run(this.api.scores());
        }
      },
    });
  }

  protected loadResets(id = this.id()): void {
    this.resets.run(this.api.unitResets(id, 50));
  }

  /** The POST answered with the unit as it is after the reset: show it, then refresh what depends on it. */
  onReset(unit: UnitScore): void {
    this.unit.setData(unit);
    this.unitFallback.reset();
    this.resetOpen.set(false);
    this.dialogTarget.set(null);
    this.showToast('Machine reset. It now counts as new.');
    this.loadResets();
    this.loadFaults();
    if (this.historyOpen()) this.loadHistory();
    this.meta.loadSummary(); // tier and part counts in the dashboard changed
  }

  protected loadHistory(id = this.id()): void {
    this.history.run(this.api.ackHistory(id));
  }

  protected onHistoryToggle(event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    this.historyOpen.set(open);
    if (open) this.loadHistory();
  }

  /** Back to where the user came from; the unit ranking when the page was opened directly. */
  protected goBack(event: Event): void {
    event.preventDefault();
    const state = this.location.getState() as { navigationId?: number } | null;
    if (state?.navigationId && state.navigationId > 1) {
      this.location.back();
    } else {
      this.router.navigate(['/units']);
    }
  }

  openMarkOk(target: AckTarget): void {
    this.dialogTarget.set(target);
  }

  /** The POST answered with the unit as it is now: update the header without reloading the page. */
  onMarkedOk(unit: UnitScore): void {
    const target = this.dialogTarget();
    this.unit.setData(unit);
    this.unitFallback.reset();
    this.dialogTarget.set(null);
    if (target) this.showToast(markedOkMessage(target));
    if (this.historyOpen()) this.loadHistory();
    this.meta.loadSummary(); // issue counts in the dashboard changed
  }

  private showToast(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(null), 4000);
  }

  protected loadFaults(id = this.id()): void {
    this.faults.run(this.api.unitFaults(id));
  }

  protected loadEvents(id = this.id()): void {
    this.events.run(this.api.unitEvents(id, this.eventsLimit()));
  }

  protected loadFaultEvents(id = this.id()): void {
    this.faultEvents.run(this.api.unitFaultEvents(id, this.faultEventsLimit()));
  }

  protected clearFilters(): void {
    this.search.set('');
    this.partFilter.set('');
    this.sourceFilter.set('');
    this.typeFilter.set('');
  }

  /** Clicking a breakdown row shows the matching fault events below. */
  showFaultEventsFor(row: FaultBreakdown): void {
    this.clearFilters();
    // The breakdown reports a fault without a component as "OTHER" (older backends: "UNKNOWN");
    // events carry null instead.
    const knownParts = distinct(this.allLoaded().map((e) => e.part));
    const noComponent = (row.part === 'OTHER' || row.part === 'UNKNOWN') && !knownParts.includes(row.part);
    this.partFilter.set(noComponent ? NONE : row.part);
    this.sourceFilter.set(row.fault);
    this.tab.set('fault-events');
    document.getElementById('events')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  protected isFault(source: string | null): boolean {
    return this.meta.isFault(source);
  }
}

function distinct(values: (string | null)[]): string[] {
  const set = new Set<string>();
  let hasNull = false;
  for (const v of values) {
    if (v === null || v === '') hasNull = true;
    else set.add(v);
  }
  const sorted = [...set].sort((a, b) => a.localeCompare(b));
  return hasNull ? [...sorted, NONE] : sorted;
}

function withSelected(options: string[], selected: string): string[] {
  return !selected || options.includes(selected) ? options : [...options, selected];
}

function matches(value: string | null, filter: string): boolean {
  if (!filter) return true;
  if (filter === NONE) return value === null || value === '';
  return value === filter;
}
