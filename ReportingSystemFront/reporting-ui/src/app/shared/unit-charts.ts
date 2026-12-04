import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BarChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import type { EChartsCoreOption } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import { ApiCall } from '../core/api-call';
import { AppMetaService } from '../core/app-meta.service';
import { ComponentDaily, FaultBreakdown, Tier, UnitScore } from '../core/models';
import { UnitsApiService } from '../core/units-api.service';
import { CallStatus } from './call-status';
import { formatMetric, isShareMetric, partLabel, problemsOf } from './issues';
import { UtcDatePipe } from './utc-date.pipe';

echarts.use([
  BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent,
  MarkLineComponent, MarkAreaComponent, CanvasRenderer,
]);

// Same colours as the tier pills in styles.css.
const COLOR = {
  text: '#1f2430',
  muted: '#6b7280',
  grid: '#e5e7eb',
  bar: '#2563eb',
  median: '#6b7280',
  watch: '#d97706',
  critical: '#c62828',
  shade: 'rgba(107, 114, 128, 0.12)',
};

const TIER_COLOR: Record<Tier, string> = {
  CRITICAL: '#c62828',
  WATCH: '#d97706',
  OK: '#2e7d32',
  NO_BASELINE: '#9ca3af',
};

/** One colour per part, so the fault-kind bars can be told apart. */
const PART_COLOR: Record<string, string> = {
  SCANNER: '#2563eb',
  RECYCLER: '#0d9488',
  PAYOUT: '#9333ea',
  JAM: '#db2777',
  FLOAT: '#ca8a04',
  OTHER: '#9ca3af',
  UNKNOWN: '#9ca3af',
};
const EXTRA_COLORS = ['#0891b2', '#65a30d', '#ea580c', '#4f46e5', '#be123c', '#475569'];

/** How many fault kinds the "by kind" chart shows; the rest are summed into one bar. */
export const MAX_KINDS = 10;

/**
 * The three charts on the unit page:
 *  1. machine vs. model (GET /api/units/{id}, already loaded by the page)
 *  2. one part per day with the normal / PROBLEM lines (GET /components/{part}/daily)
 *  3. faults by kind, coloured by part (GET /faults, already loaded by the page)
 */
@Component({
  selector: 'app-unit-charts',
  imports: [FormsModule, DatePipe, NgTemplateOutlet, NgxEchartsDirective, CallStatus, UtcDatePipe],
  providers: [provideEchartsCore({ echarts })],
  templateUrl: './unit-charts.html',
})
export class UnitCharts {
  private readonly api = inject(UnitsApiService);
  protected readonly meta = inject(AppMetaService);

  readonly unitId = input.required<string>();
  /** The unit from GET /api/units/{id}; the part chart loads once it is there (and again after OK/reset). */
  readonly unit = input<UnitScore | null>(null);
  readonly faults = input<FaultBreakdown[] | null>(null);
  /** A bar of the "by kind" chart was clicked. */
  readonly faultClick = output<FaultBreakdown>();

  protected readonly partDaily = new ApiCall<ComponentDaily>();

  protected readonly partLabel = partLabel;
  protected readonly formatMetric = formatMetric;

  /** Part picked in the dropdown, or null for the default. */
  private readonly partChoice = signal<string | null>(null);

  /** Default part: the unit's most important problem, else the scanner (first in /api/components). */
  private readonly defaultPart = computed(
    () => problemsOf(this.unit())[0]?.component ?? this.partOptions()[0] ?? 'SCANNER',
  );
  protected readonly part = computed(() => this.partChoice() ?? this.defaultPart());

  protected readonly partOptions = computed(() => {
    const ids = this.meta.componentIds();
    return ids.length ? ids : (this.unit()?.issues ?? []).map((i) => i.component);
  });

  constructor() {
    this.meta.ensureComponents();
    effect(() => {
      this.unitId();
      untracked(() => {
        this.partChoice.set(null);
        this.partDaily.reset();
      });
    });
    effect(() => {
      const id = this.unitId();
      const part = this.part();
      if (!this.unit()) return;
      untracked(() => this.partDaily.run(this.api.componentDaily(id, part)));
    });
  }

  protected choosePart(part: string): void {
    this.partChoice.set(part);
  }

  // ---------- 1. Machine vs. model ----------

  protected readonly ratioText = computed(() => ratioText(this.unit()?.ratioToModel ?? null));

  protected readonly compareOptions = computed<EChartsCoreOption | null>(() => {
    const u = this.unit();
    if (!u) return null;
    const hasMedian = u.modelMedianRate !== null;
    const names = hasMedian ? ['This machine', `Model ${u.modelName ?? ''}`.trim()] : ['This machine'];
    const values = hasMedian
      ? [
          { value: u.ratePerDay, itemStyle: { color: TIER_COLOR[u.tier] ?? COLOR.bar } },
          { value: u.modelMedianRate, itemStyle: { color: COLOR.median } },
        ]
      : [{ value: u.ratePerDay, itemStyle: { color: TIER_COLOR[u.tier] ?? COLOR.bar } }];
    return {
      animation: false,
      grid: { left: 8, right: 8, top: 28, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${fmt(v)} faults/day` },
      xAxis: { type: 'category', data: names, axisLabel: { color: COLOR.text }, axisTick: { show: false } },
      yAxis: { type: 'value', name: 'faults / day', nameTextStyle: { color: COLOR.muted, align: 'left' }, ...valueAxis() },
      series: [
        {
          type: 'bar',
          barMaxWidth: 64,
          data: values,
          label: { show: true, position: 'top', color: COLOR.text, formatter: (p: { value: number }) => fmt(p.value) },
        },
      ],
    };
  });

  // ---------- 2. One part per day ----------

  protected readonly partIsShare = computed(() => isShareMetric(this.partDaily.data()?.metric));

  /** Days before countingSince are not used for the status any more (part was marked OK). */
  protected readonly notCountedUntil = computed(() => {
    const d = this.partDaily.data();
    const since = d?.countingSince?.slice(0, 10);
    return d && since && since > d.from ? since : null;
  });

  protected readonly partLines = computed(() => {
    const d = this.partDaily.data();
    if (!d) return [];
    const scale = (v: number | null) => (v === null ? null : isShareMetric(d.metric) ? round(v * 100, 2) : v);
    return [
      line('Normal for model', scale(d.modelMedian), COLOR.median, isShareMetric(d.metric) ? '%' : '/day'),
      line('Problem from', scale(d.threshold), COLOR.critical, isShareMetric(d.metric) ? '%' : '/day'),
    ].filter((l): l is Line => l !== null);
  });

  protected readonly partOptionsChart = computed<EChartsCoreOption | null>(() => {
    const d = this.partDaily.data();
    if (!d?.days?.length) return null;
    const share = isShareMetric(d.metric);
    const scale = (v: number | null) => (v === null ? null : share ? round(v * 100, 2) : v);
    const lines = this.partLines();
    const top = Math.max(0, ...lines.map((l) => l.yAxis));
    const dates = d.days.map((x) => x.date);
    const since = this.notCountedUntil();
    const before = since ? dates.filter((x) => x < since) : [];
    const unit = share ? '%' : '';
    return {
      animation: false,
      grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
      tooltip: {
        trigger: 'axis',
        formatter: (params: { dataIndex: number }[]) => {
          const day = d.days[params[0]?.dataIndex ?? 0];
          if (!day) return '';
          const text = share
            ? day.value === null
              ? 'no work that day'
              : `${round(day.value * 100, 1)}% (${day.problems} of ${day.work})`
            : `${day.problems} problem${day.problems === 1 ? '' : 's'}`;
          const note = since && day.date < since ? '<br/><span style="color:#6b7280">not counted (before marked OK)</span>' : '';
          return `${formatDay(day.date)}<br/>${partLabel(d.component)}: <b>${text}</b>${note}`;
        },
      },
      xAxis: dateAxis(dates),
      yAxis: {
        type: 'value',
        name: share ? '%' : 'problems / day',
        min: 0,
        minInterval: share ? 0 : 1,
        max: (v: { max: number }) => niceMax(Math.max(v.max, top * 1.15)),
        nameTextStyle: { color: COLOR.muted, align: 'left' },
        ...valueAxis(unit),
      },
      series: [
        {
          name: partLabel(d.component),
          type: 'line',
          connectNulls: false,
          showSymbol: false,
          symbolSize: 6,
          lineStyle: { width: 2, color: PART_COLOR[d.component] ?? COLOR.bar },
          itemStyle: { color: PART_COLOR[d.component] ?? COLOR.bar },
          data: d.days.map((x) => scale(x.value)),
          markLine: markLines(lines),
          markArea: before.length
            ? {
                silent: true,
                itemStyle: { color: COLOR.shade },
                label: { show: true, position: 'insideTop', color: COLOR.muted, formatter: 'not counted' },
                data: [[{ xAxis: before[0] }, { xAxis: before[before.length - 1] }]],
              }
            : undefined,
        },
      ],
    };
  });

  // ---------- 3. Faults by kind ----------

  /** Top kinds (most faults first) plus one "other kinds" row for the rest. */
  protected readonly kindRows = computed(() => kindRows(this.faults() ?? []));

  protected readonly kindOptions = computed<EChartsCoreOption | null>(() => {
    const rows = this.kindRows();
    if (!rows.length) return null;
    const names = rows.map((r) => r.label);
    const parts = [...new Set(rows.map((r) => r.part))];
    const colors = partColors(parts);
    return {
      animation: false,
      grid: { left: 8, right: 40, top: 32, bottom: 8, containLabel: true },
      legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 12, textStyle: { color: COLOR.text } },
      tooltip: {
        trigger: 'item',
        formatter: (p: { dataIndex: number }) => {
          const r = rows[p.dataIndex];
          return r ? `${r.label}<br/>${partLabel(r.part)}: <b>${r.faults}</b> (${r.pct}%)` : '';
        },
      },
      xAxis: { type: 'value', minInterval: 1, ...valueAxis() },
      yAxis: {
        type: 'category',
        inverse: true,
        data: names,
        axisTick: { show: false },
        axisLabel: { color: COLOR.text, width: 150, overflow: 'truncate' },
      },
      series: parts.map((part) => ({
        name: partLabel(part),
        type: 'bar',
        stack: 'kinds',
        barMaxWidth: 18,
        cursor: 'pointer',
        itemStyle: { color: colors[part] },
        label: { show: true, position: 'right', color: COLOR.text },
        data: rows.map((r) => (r.part === part ? r.faults : null)),
      })),
    };
  });

  protected onKindClick(event: { dataIndex?: number }): void {
    const row = this.kindRows()[event.dataIndex ?? -1];
    if (row?.source) this.faultClick.emit(row.source);
  }
}

// ---------- helpers (exported for tests) ----------

export interface KindRow {
  label: string;
  part: string;
  faults: number;
  pct: number;
  /** The breakdown row behind the bar; null for "other kinds". */
  source: FaultBreakdown | null;
}

export function kindRows(faults: readonly FaultBreakdown[]): KindRow[] {
  const sorted = [...faults].sort((a, b) => b.faults - a.faults);
  const total = sorted.reduce((s, f) => s + f.faults, 0) || 1;
  // The same fault kind can come from two parts: show the part in the label then.
  const kinds = new Map<string, number>();
  for (const f of sorted) kinds.set(f.fault, (kinds.get(f.fault) ?? 0) + 1);
  const rows: KindRow[] = sorted.slice(0, MAX_KINDS).map((f) => ({
    label: (kinds.get(f.fault) ?? 0) > 1 ? `${f.fault} (${partLabel(f.part)})` : f.fault,
    part: f.part,
    faults: f.faults,
    pct: round((f.faults / total) * 100, 1),
    source: f,
  }));
  const rest = sorted.slice(MAX_KINDS);
  if (rest.length) {
    const sum = rest.reduce((s, f) => s + f.faults, 0);
    rows.push({
      label: `${rest.length} other kind${rest.length === 1 ? '' : 's'}`,
      part: 'OTHER',
      faults: sum,
      pct: round((sum / total) * 100, 1),
      source: null,
    });
  }
  return rows;
}

/** "3.2× more faults than the model" / "about the same as the model" / "0.5× the model (fewer faults)". */
export function ratioText(ratio: number | null): string {
  if (ratio === null || !isFinite(ratio)) return 'No model median yet, so there is nothing to compare with.';
  const r = ratio.toFixed(1);
  if (ratio >= 1.15) return `${r}× more faults than a typical machine of this model.`;
  if (ratio > 0.85) return `About the same as a typical machine of this model (${r}×).`;
  return `Fewer faults than a typical machine of this model (${r}×).`;
}

function partColors(parts: string[]): Record<string, string> {
  let extra = 0;
  return Object.fromEntries(
    parts.map((p) => [p, PART_COLOR[p] ?? EXTRA_COLORS[extra++ % EXTRA_COLORS.length]]),
  );
}

export interface Line {
  name: string;
  yAxis: number;
  color: string;
  /** value as shown in the legend, e.g. "0.40/day" or "16%" */
  text: string;
}

function line(name: string, value: number | null | undefined, color: string, unit = '/day'): Line | null {
  return value === null || value === undefined || !isFinite(value)
    ? null
    : { name, yAxis: value, color, text: `${fmt(value)}${unit}` };
}

/** Dashed horizontal lines; their names and values are in the legend above the chart. */
function markLines(lines: Line[]) {
  const data = lines.map((l) => ({
    name: l.name,
    yAxis: l.yAxis,
    lineStyle: { color: l.color, type: 'dashed', width: 1.5 },
  }));
  return data.length ? { silent: true, symbol: 'none', label: { show: false }, data } : undefined;
}

function dateAxis(dates: string[]) {
  return {
    type: 'category',
    data: dates,
    axisTick: { show: false },
    axisLine: { lineStyle: { color: COLOR.grid } },
    axisLabel: { color: COLOR.muted, formatter: (v: string) => formatDay(v, true) },
  };
}

function valueAxis(unit = '') {
  return {
    axisLabel: { color: COLOR.muted, formatter: (v: number) => `${fmt(v)}${unit}` },
    splitLine: { lineStyle: { color: COLOR.grid } },
  };
}

/** "2026-10-29" → "29.10.2026" (short: "29.10."). */
function formatDay(date: string, short = false): string {
  const [y, m, d] = date.split('-');
  return short ? `${d}.${m}.` : `${d}.${m}.${y}`;
}

function fmt(v: number): string {
  if (!isFinite(v)) return '';
  return Number.isInteger(v) ? String(v) : v < 10 ? v.toFixed(2) : v.toFixed(1);
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
