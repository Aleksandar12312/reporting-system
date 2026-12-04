import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('shows the navigation', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).querySelector('nav')?.textContent ?? '';
    expect(text).toContain('Part problems');
    expect(text.indexOf('Part problems')).toBeLessThan(text.indexOf('Unit ranking'));
    expect(text).toContain('Unit ranking');
    expect(text).toContain('By fault kind');
    expect(text).toContain('Models');
  });

  it('opens the unit found by serial number', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const http = TestBed.inject(HttpTestingController);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('input[name=serial]')!;
    input.value = 'MCH-01012';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector('form.unit-lookup')!.dispatchEvent(new Event('submit'));
    http.expectOne('/api/units/by-serial?serial=MCH-01012').flush({ unitId: 12, serialNumber: 'MCH-01012' });
    expect(navigate).toHaveBeenCalledWith(['/units', 12]);
  });

  it('says when no unit has the serial number', async () => {
    const fixture = TestBed.createComponent(App);
    const http = TestBed.inject(HttpTestingController);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('input[name=serial]')!;
    input.value = 'NOPE';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector('form.unit-lookup')!.dispatchEvent(new Event('submit'));
    http.expectOne('/api/units/by-serial?serial=NOPE').flush('not found', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(el.querySelector('.lookup-error')?.textContent?.trim()).toBe('No unit with serial number NOPE.');
  });
});

