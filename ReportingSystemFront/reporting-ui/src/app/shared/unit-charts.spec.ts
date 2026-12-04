import { FaultBreakdown } from '../core/models';
import { MAX_KINDS, kindRows, ratioText } from './unit-charts';

const row = (part: string, fault: string, faults: number): FaultBreakdown =>
  ({ unitId: 1, part, fault, faults, pctOfUnitFaults: 0 });

describe('unit charts helpers', () => {
  it('sorts kinds by faults and sums everything past the top ones into one bar', () => {
    const faults = Array.from({ length: MAX_KINDS + 3 }, (_, i) => row('SCANNER', `F${i}`, i + 1));
    const rows = kindRows(faults);
    expect(rows.length).toBe(MAX_KINDS + 1);
    expect(rows[0].faults).toBe(MAX_KINDS + 3);
    expect(rows.at(-1)).toMatchObject({ label: '3 other kinds', faults: 1 + 2 + 3, source: null });
  });

  it('names the part when the same fault kind comes from two parts', () => {
    const rows = kindRows([row('SCANNER', 'JAMMED', 5), row('RECYCLER', 'JAMMED', 3), row('FLOAT', 'FAIL', 2)]);
    expect(rows.map((r) => r.label)).toEqual(['JAMMED (Scanner)', 'JAMMED (Recycler)', 'FAIL']);
    expect(rows[0].pct).toBe(50);
  });

  it('describes the ratio to the model', () => {
    expect(ratioText(3.21)).toContain('3.2× more faults');
    expect(ratioText(1)).toContain('About the same');
    expect(ratioText(0.4)).toContain('Fewer faults');
    expect(ratioText(null)).toContain('No model median');
  });
});
