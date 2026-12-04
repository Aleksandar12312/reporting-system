import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { ComponentUnit, UnitScore } from '../core/models';
import { UnitsApiService } from '../core/units-api.service';
import { ScoresPage, sortUnits } from './scores-page';

function unit(partial: Partial<UnitScore>): UnitScore {
  return {
    unitId: 1, modelName: 'Pro', faults: 10, exposureDays: 90, ratePerDay: 0.1,
    modelMedianRate: 0.1, ratioToModel: 1, tier: 'OK', issues: [],
    ...partial,
    serialNumber: partial.serialNumber ?? `SN-${partial.unitId ?? 1}`,
  } as UnitScore;
}

describe('ScoresPage', () => {
  let api: { scores: ReturnType<typeof vi.fn>; problematic: ReturnType<typeof vi.fn>; worst: ReturnType<typeof vi.fn> };

  async function create(url: string) {
    const scannerProblem = {
      component: 'SCANNER', status: 'ACTIVE', metric: 'SHARE', value: 0.3, modelMedian: 0.08, ratio: 3.75,
      sample: 600, enoughData: true, countingSince: '2026-07-29T10:00:30', lastOkAt: null, lastOkBy: null, lastOkNote: null,
    } as const;
    const req = (path: string) => ({
      url: path,
      result$: of([unit({ unitId: 1 }), unit({ unitId: 2, modelName: 'Lite', issues: [scannerProblem] })]),
    });
    api = {
      scores: vi.fn(() => req('/api/units/scores')),
      problematic: vi.fn(() => req('/api/units/problematic')),
      worst: vi.fn(() => req('/api/units/worst')),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'units', component: ScoresPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: UnitsApiService,
          useValue: { ...api, summary: () => ({ url: '', result$: of(null) }), components: () => ({ url: '', result$: of([]) }) },
        },
      ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(ScoresPage);
    await fixture.whenStable();
    return fixture;
  }

  it('uses Problematic for the unit list', async () => {
    await create('/units?parts=NONE');
    expect(api.problematic).toHaveBeenCalledWith(null);
    expect(api.scores).not.toHaveBeenCalled();
  });

  it('calls /scores for All units and filters by model on the client', async () => {
    const fixture = await create('/units?parts=NONE&mode=scores&model=Lite');
    expect(api.scores).toHaveBeenCalled();
    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr');
    expect(rows.length).toBe(1);
  });
});

describe('ScoresPage – Parts', () => {
  it('shows a chip per problem and filters by part from the query string', async () => {
    const problem = {
      component: 'SCANNER', status: 'RECURRING', metric: 'SHARE', value: 0.3, modelMedian: 0.08, ratio: 3.75,
      sample: 600, enoughData: true, countingSince: '2026-07-29T10:00:30', lastOkAt: null, lastOkBy: null, lastOkNote: null,
    } as const;
    const data = [unit({ unitId: 1 }), unit({ unitId: 2, issues: [problem] })];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'units', component: ScoresPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: UnitsApiService,
          useValue: {
            scores: () => ({ url: '/api/units/scores', result$: of(data) }),
            summary: () => ({ url: '', result$: of(null) }),
            components: () => ({ url: '', result$: of([]) }),
          },
        },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/units?mode=scores&parts=ALL');
    const fixture = TestBed.createComponent(ScoresPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.querySelector('.chip')?.textContent?.trim()).toBe('Scanner again');
    expect(el.querySelector('.chip')?.classList).toContain('chip-RECURRING');
  });
});

describe('ScoresPage – default order', () => {
  it('shows part problems first, then keeps the backend (tier) order', async () => {
    const active = {
      component: 'RECYCLER', status: 'ACTIVE', metric: 'PER_DAY', value: 0.5, modelMedian: 0.1, ratio: 5,
      sample: 20, enoughData: true, countingSince: '2026-07-29T10:00:30', lastOkAt: null, lastOkBy: null, lastOkNote: null,
    } as const;
    const data = [
      unit({ unitId: 1, tier: 'CRITICAL' }),
      unit({ unitId: 2, tier: 'WATCH' }),
      unit({ unitId: 3, tier: 'OK', issues: [active] }),
    ];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'units', component: ScoresPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: UnitsApiService,
          useValue: {
            scores: () => ({ url: '/api/units/scores', result$: of(data) }),
            summary: () => ({ url: '', result$: of(null) }),
            components: () => ({ url: '', result$: of([]) }),
          },
        },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/units?mode=scores&parts=NONE');
    const fixture = TestBed.createComponent(ScoresPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const ids = [...el.querySelectorAll('tbody tr td:first-child')].map((td) => td.textContent?.trim().replace(/^SN-/, ''));
    expect(ids).toEqual(['3', '1', '2']);
    const headers = [...el.querySelectorAll('thead th')].map((th) => th.textContent?.trim().replace(/\s+/g, ' '));
    expect(headers.indexOf('Part problems')).toBeLessThan(headers.indexOf('Tier'));
  });
});

describe('sortUnits', () => {
  const units = [
    unit({ unitId: 1, ratioToModel: 2 }),
    unit({ unitId: 2, ratioToModel: null }),
    unit({ unitId: 3, ratioToModel: 5 }),
  ];

  it('sorts descending with nulls last', () => {
    expect(sortUnits(units, 'ratioToModel', 'desc').map((u) => u.unitId)).toEqual([3, 1, 2]);
  });

  it('sorts tiers by severity', () => {
    const list = [unit({ unitId: 1, tier: 'OK' }), unit({ unitId: 2, tier: 'CRITICAL' }), unit({ unitId: 3, tier: 'WATCH' })];
    expect(sortUnits(list, 'tier', 'asc').map((u) => u.unitId)).toEqual([2, 3, 1]);
  });
});

describe('ScoresPage – part dropdown', () => {
  const issue = (component: string, status: 'OK' | 'PROBLEM' | 'ACTIVE' | 'RECURRING') =>
    ({
      component, status, metric: 'SHARE', value: 0.3, modelMedian: 0.08, ratio: 3.75, sample: 600, enoughData: true,
      countingSince: '2026-07-29T10:00:30', lastOkAt: null, lastOkBy: null, lastOkNote: null,
    }) as const;
  const data = [
    unit({ unitId: 1, issues: [issue('SCANNER', 'ACTIVE')] }),
    unit({ unitId: 2, issues: [issue('SCANNER', 'OK'), issue('PAYOUT', 'ACTIVE')] }),
    unit({ unitId: 3, issues: [issue('SCANNER', 'OK'), issue('PAYOUT', 'OK')] }),
  ];
  const row = (unitId: number, part: string, extra: Partial<ComponentUnit> = {}): ComponentUnit => ({
    unitId, serialNumber: `SN-${unitId}`, modelName: 'Pro', location: null, tier: 'OK', faults: 10, exposureDays: 90,
    ratePerDay: 0.11, modelMedianRate: 0.1, ratioToModel: 1.1, issue: issue(part, 'PROBLEM'), ...extra,
  });
  const scannerRows: ComponentUnit[] = [
    row(7, 'SCANNER', { tier: 'CRITICAL', faults: 123, ratioToModel: 8.2 }),
    row(1, 'SCANNER', { modelName: 'Lite', tier: undefined as unknown as ComponentUnit['tier'] }), // older backend
  ];
  let componentUnits: ReturnType<typeof vi.fn>;
  let problematic: ReturnType<typeof vi.fn>;
  let unitFn: ReturnType<typeof vi.fn>;

  async function open(url: string, perPart: 'ok' | 'missing' = 'ok') {
    // PAYOUT always has as many rows as asked for, so "Load more" stays available.
    const many = (limit: number): ComponentUnit[] =>
      Array.from({ length: limit }, (_, i) => row(100 + i, 'PAYOUT'));
    componentUnits = vi.fn((id: string, _status: unknown, limit: number) => ({
      url: `/api/components/${id}/units`,
      result$:
        perPart === 'missing'
          ? throwError(() => new HttpErrorResponse({ status: 404, url: `/api/components/${id}/units` }))
          : of(id === 'SCANNER' ? scannerRows : id === 'PAYOUT' ? many(limit) : []),
    }));
    problematic = vi.fn(() => ({ url: '/api/units/problematic', result$: of(data) }));
    // The list must never call GET /api/units/{id} per row.
    unitFn = vi.fn((id: number) => ({ url: `/api/units/${id}`, result$: of(unit({ unitId: id })) }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'units', component: ScoresPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: UnitsApiService,
          useValue: {
            problematic,
            componentUnits,
            unit: unitFn,
            summary: () => ({ url: '', result$: of(null) }),
            components: () => ({ url: '', result$: of([{ id: 'SCANNER' }, { id: 'RECYCLER' }, { id: 'PAYOUT' }]) }),
          },
        },
      ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(ScoresPage);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const ids = (el: HTMLElement) => [...el.querySelectorAll('tbody tr td:first-child')].map((td) => td.textContent?.trim().replace(/^SN-/, ''));

  it('opens with scanner problems from the per-part endpoint', async () => {
    const el = await open('/units');
    expect(componentUnits).toHaveBeenCalledWith('SCANNER', null, 25);
    expect(problematic).not.toHaveBeenCalled();
    expect(ids(el)).toEqual(['7', '1']); // backend order (ratio)
    expect(el.querySelector<HTMLSelectElement>('select[name=parts]')?.value).toBe('SCANNER');
    expect(el.querySelector('.tabs')).toBeNull(); // tier tabs belong to the unit list
  });

  it('loads 25 rows at first and 25 more on "Load more", with one call each time', async () => {
    const el = await open('/units?parts=PAYOUT');
    expect(componentUnits).toHaveBeenCalledTimes(1);
    expect(componentUnits).toHaveBeenLastCalledWith('PAYOUT', null, 25);
    const button = el.querySelector<HTMLButtonElement>('.load-more button')!;
    expect(button.textContent?.trim()).toBe('Load 25 more');
    button.click();
    await TestBed.inject(Router).navigated; // let the reload finish
    expect(componentUnits).toHaveBeenCalledTimes(2);
    expect(componentUnits).toHaveBeenLastCalledWith('PAYOUT', null, 50);
    expect(unitFn).not.toHaveBeenCalled();
  });

  it('shows the part rows exactly like the unit list, straight from the list call', async () => {
    const el = await open('/units');
    const headers = [...el.querySelectorAll('thead th')].map((th) => th.textContent?.replace(/\s+/g, ' ').trim());
    expect(headers).toEqual([
      'Serial number', 'Model', 'Location', 'Problems', 'Tier', 'Ratio', 'Faults', 'Faults / day', 'Model median', 'Days',
    ]);
    const first = el.querySelectorAll('tbody tr')[0];
    expect([...first.querySelectorAll('.chip')].map((c) => c.textContent?.trim())).toEqual(['Scanner']);
    expect(first.querySelector('app-tier-badge')?.textContent?.trim()).toBe('CRITICAL');
    expect(first.textContent).toContain('8.2×');
    expect(first.textContent).toContain('123');
    expect(unitFn).not.toHaveBeenCalled();
    // Row without tier (older backend): its part chip, and a hint instead of numbers.
    const second = el.querySelectorAll('tbody tr')[1];
    expect(second.querySelector('.chip')?.textContent?.trim()).toBe('Scanner');
    expect(second.textContent).toContain('Numbers not available');
  });

  it('lists the parts, then All problems, then All units', async () => {
    const el = await open('/units');
    const options = [...el.querySelectorAll('select[name=parts] option')].map((o) => o.textContent?.trim());
    expect(options).toEqual(['Scanner', 'Recycler', 'Payout', 'All problems', '──────────', 'All units (no part filter)']);
  });

  it('uses the unit list for All problems', async () => {
    const el = await open('/units?parts=ALL');
    expect(componentUnits).not.toHaveBeenCalled();
    expect(ids(el)).toEqual(['1', '2']);
  });

  it('says which part has no problems', async () => {
    const el = await open('/units?parts=RECYCLER');
    expect(el.querySelector('.status.muted')?.textContent?.trim()).toBe('No unit has a recycler problem right now.');
  });

  it('falls back to filtering the unit list when the backend has no per-part endpoint', async () => {
    const el = await open('/units', 'missing');
    expect(problematic).toHaveBeenCalled();
    expect(ids(el)).toEqual(['1']);
    expect(el.querySelector('.status.error')).toBeNull();
  });

});

