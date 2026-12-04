import { ComponentIssue, UnitScore } from '../core/models';
import {
  chipLabel,
  componentsOf,
  hasProblem,
  isCollecting,
  issueDetail,
  issueHint,
  issueOf,
  issueTitle,
  lacksData,
  markedOkMessage,
  orderComponents,
  partDescription,
  partLabel,
  partsSeverity,
  problemsOf,
  sortByPart,
  sortByPartsFirst,
  statusLabel,
} from './issues';

function issue(partial: Partial<ComponentIssue>): ComponentIssue {
  return {
    component: 'SCANNER', status: 'OK', metric: 'SHARE', value: 0.05, modelMedian: 0.08, ratio: 0.6,
    sample: 100, enoughData: true, countingSince: '2026-07-29T10:00:30', lastOkAt: null, lastOkBy: null, lastOkNote: null,
    ...partial,
  };
}

const unitWith = (issues: ComponentIssue[]) => ({ unitId: 1, issues }) as unknown as UnitScore;

describe('issue helpers', () => {
  const now = new Date('2026-10-27T12:00:00Z');

  it('finds entries by component, not by position', () => {
    const recycler = issue({ component: 'RECYCLER', metric: 'PER_DAY' });
    const scanner = issue({ component: 'SCANNER' });
    const u = unitWith([recycler, scanner]); // reversed order on purpose
    expect(issueOf(u, 'SCANNER')).toBe(scanner);
    expect(issueOf(u, 'RECYCLER')).toBe(recycler);
    expect(issueOf(null, 'SCANNER')).toBeNull();
  });

  it('lists only ACTIVE and RECURRING, scanner first', () => {
    const u = unitWith([
      issue({ component: 'RECYCLER', status: 'RECURRING' }),
      issue({ component: 'SCANNER', status: 'ACTIVE' }),
    ]);
    expect(problemsOf(u).map((i) => i.component)).toEqual(['SCANNER', 'RECYCLER']);
    expect(problemsOf(unitWith([issue({ status: 'OK' })]))).toEqual([]);
    expect(hasProblem(u, 'RECYCLER')).toBe(true);
  });

  it('builds the RECURRING title with whole days since lastOkAt', () => {
    const recurring = issue({ status: 'RECURRING', lastOkAt: '2026-10-22T08:00:00' });
    expect(issueTitle(recurring, now)).toBe('Something is wrong with the scanner again, 5 days after it was marked OK.');
    expect(issueTitle(issue({ status: 'RECURRING', lastOkAt: '2026-10-26T10:00:00' }), now)).toContain('again, 1 day after');
  });

  it('detects the quiet "collecting new data" case', () => {
    expect(isCollecting(issue({ status: 'OK', lastOkAt: '2026-10-27T10:00:00', enoughData: false }))).toBe(true);
    expect(isCollecting(issue({ status: 'OK', lastOkAt: null, enoughData: false }))).toBe(false);
    expect(isCollecting(issue({ status: 'ACTIVE', lastOkAt: '2026-10-27T10:00:00', enoughData: false }))).toBe(false);
  });

  it('ranks units by part severity: recurring, then number of problems', () => {
    const none = { ...unitWith([issue({ status: 'OK' })]), unitId: 1 };
    const oneActive = { ...unitWith([issue({ status: 'ACTIVE' })]), unitId: 2 };
    const twoActive = {
      ...unitWith([issue({ status: 'ACTIVE' }), issue({ component: 'RECYCLER', status: 'ACTIVE' })]),
      unitId: 3,
    };
    const recurring = { ...unitWith([issue({ component: 'RECYCLER', status: 'RECURRING' })]), unitId: 4 };
    expect(partsSeverity(none)).toBe(0);
    expect(partsSeverity(recurring)).toBeGreaterThan(partsSeverity(twoActive));
    expect(partsSeverity(twoActive)).toBeGreaterThan(partsSeverity(oneActive));
    expect(sortByPartsFirst([none, oneActive, twoActive, recurring]).map((u) => u.unitId)).toEqual([4, 3, 2, 1]);
  });

  it('orders one part by status, then ratio (nulls last), then value', () => {
    const u = (id: number, partial: Partial<ComponentIssue>) => ({ ...unitWith([issue(partial)]), unitId: id });
    const list = [
      u(1, { status: 'ACTIVE', ratio: 2 }),
      u(2, { status: 'OK', ratio: 9 }),
      u(3, { status: 'ACTIVE', ratio: null, value: 0.9 }),
      u(4, { status: 'RECURRING', ratio: 1 }),
      u(5, { status: 'ACTIVE', ratio: 2, value: 0.4 }),
    ];
    expect(sortByPart(list, 'SCANNER').map((x) => x.unitId)).toEqual([4, 5, 1, 3, 2]);
  });

  it('keeps the scanner first and the backend order for the rest', () => {
    expect(orderComponents(['RECYCLER', 'COINS', 'SCANNER', 'COINS'])).toEqual(['SCANNER', 'RECYCLER', 'COINS']);
    expect(orderComponents(['COINS', 'RECYCLER'])).toEqual(['COINS', 'RECYCLER']);
    expect(componentsOf([unitWith([issue({ component: 'RECYCLER' }), issue({ component: 'SCANNER' })])])).toEqual([
      'SCANNER',
      'RECYCLER',
    ]);
  });

  it('knows the payout, jam and float parts (all SHARE)', () => {
    expect(partLabel('PAYOUT')).toBe('Payout');
    expect(partLabel('JAM')).toBe('Note jams');
    expect(partLabel('FLOAT')).toBe('Float');
    const payout = issue({ component: 'PAYOUT', status: 'ACTIVE', value: 0.12, modelMedian: 0.04 });
    expect(issueDetail(payout)).toBe('12% of payouts failed.');
    expect(issueHint(payout)).toBe('The payout module may need to be checked.');
    const jam = issue({ component: 'JAM', status: 'RECURRING', value: 0.05, modelMedian: 0.01, lastOkAt: null });
    expect(issueDetail(jam)).toBe('5% of moved notes jammed.');
    expect(issueTitle(jam)).toBe('Something is wrong with the note path again.');
    expect(chipLabel(jam)).toBe('Note jams again');
    const float = issue({ component: 'FLOAT', status: 'ACTIVE', value: 0.5, modelMedian: null });
    expect(issueDetail(float)).toBe('50% of float setups were incomplete.');
    expect(markedOkMessage('FLOAT')).toBe('Float marked as OK.');
    expect(partDescription('FLOAT')).toContain('float setups');
  });

  it('shows "Not enough data" instead of OK when the backend cannot judge the part', () => {
    const noData = issue({ component: 'FLOAT', status: 'OK', enoughData: false, value: null });
    expect(lacksData(noData)).toBe(true);
    expect(statusLabel(noData)).toBe('Not enough data');
    expect(lacksData(issue({ status: 'OK', enoughData: true }))).toBe(false);
    expect(lacksData(issue({ status: 'ACTIVE', enoughData: false }))).toBe(false);
    expect(statusLabel(issue({ status: 'OK' }))).toBe('OK');
  });

  it('understands the PROBLEM status', () => {
    const p = issue({ component: 'PAYOUT', status: 'PROBLEM' as never });
    const u = { ...unitWith([issue({ status: 'OK' }), p]), unitId: 1 };
    expect(problemsOf(u)).toEqual([p]);
    expect(hasProblem(u, 'PAYOUT')).toBe(true);
    expect(statusLabel(p)).toBe('Problem');
    expect(chipLabel(p)).toBe('Payout');
    expect(issueTitle(p)).toBe('Something is wrong with the payout.');
    expect(partsSeverity(u)).toBeGreaterThan(0);
  });
});
