import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, throwError } from 'rxjs';
import { UnitScore } from '../core/models';
import { UnitsApiService } from '../core/units-api.service';
import { NAME_STORAGE_KEY } from './mark-ok-dialog';
import { ResetDialog } from './reset-dialog';

describe('ResetDialog', () => {
  let resetUnit: ReturnType<typeof vi.fn>;
  let answer: Subject<UnitScore>;

  async function setup() {
    answer = new Subject<UnitScore>();
    resetUnit = vi.fn((id) => ({ url: `/api/units/${id}/reset`, method: 'POST', result$: answer }));
    TestBed.configureTestingModule({ providers: [{ provide: UnitsApiService, useValue: { resetUnit } }] });
    const fixture = TestBed.createComponent(ResetDialog);
    fixture.componentRef.setInput('unitId', 42);
    fixture.componentRef.setInput('unitLabel', 'SN-42');
    await fixture.whenStable();
    return fixture;
  }

  const el = (f: { nativeElement: HTMLElement }) => f.nativeElement;
  async function type(f: Awaited<ReturnType<typeof setup>>, selector: string, value: string) {
    const input = el(f).querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await f.whenStable();
  }

  beforeEach(() => {
    try {
      localStorage.removeItem(NAME_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  });

  it('needs a name and posts name and note', async () => {
    const f = await setup();
    const submit = el(f).querySelector<HTMLButtonElement>('button[type=submit]')!;
    expect(submit.disabled).toBe(true);
    await type(f, 'input[name=by]', ' Marko ');
    await type(f, 'textarea[name=note]', 'servisirana');
    expect(submit.disabled).toBe(false);
    const saved = vi.fn();
    f.componentInstance.saved.subscribe(saved);
    f.componentInstance.submit();
    expect(resetUnit).toHaveBeenCalledWith(42, { by: 'Marko', note: 'servisirana' });
    const unit = { unitId: 42, tier: 'OK' } as UnitScore;
    answer.next(unit);
    expect(saved).toHaveBeenCalledWith(unit);
  });

  it('stays open and shows the error', async () => {
    const f = await setup();
    resetUnit.mockReturnValue({
      url: '/api/units/42/reset',
      method: 'POST',
      result$: throwError(() => new HttpErrorResponse({ status: 400, error: { error: "Field 'by' is required" } })),
    });
    await type(f, 'input[name=by]', 'Marko');
    f.componentInstance.submit();
    await f.whenStable();
    expect(el(f).querySelector('.status.error')?.textContent).toContain("Field 'by' is required");
  });
});
