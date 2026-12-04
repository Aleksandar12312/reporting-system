import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subject, Subscription, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { toErrorMessage } from './core/api-call';
import { AppMetaService } from './core/app-meta.service';
import { DevModeService } from './core/dev-mode.service';
import { UnitRef } from './core/models';
import { UnitsApiService } from './core/units-api.service';
import { UtcDatePipe } from './shared/utc-date.pipe';

/** Suggestions start after this many characters. */
const MIN_SUGGEST = 2;

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FormsModule, DatePipe, UtcDatePipe],
  templateUrl: './app.html',
})
export class App {
  private readonly router = inject(Router);
  private readonly api = inject(UnitsApiService);
  protected readonly meta = inject(AppMetaService);
  protected readonly dev = inject(DevModeService);

  /** Serial number typed in the lookup box at the top. */
  protected readonly serial = signal('');
  /** Serial numbers starting with the typed text (GET /api/units/search). */
  protected readonly suggestions = signal<UnitRef[]>([]);
  protected readonly lookupError = signal<string | null>(null);
  protected readonly lookupBusy = signal(false);

  private readonly typed = new Subject<string>();
  private lookupSub: Subscription | null = null;

  constructor() {
    const sub = this.typed
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((text) =>
          text.length < MIN_SUGGEST
            ? of<UnitRef[]>([])
            : this.api.searchUnits(text, 10).result$.pipe(catchError(() => of<UnitRef[]>([]))),
        ),
      )
      .subscribe((list) => this.suggestions.set(list));
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.lookupSub?.unsubscribe();
    });
  }

  protected onSerialInput(value: string): void {
    this.serial.set(value);
    this.lookupError.set(null);
    this.typed.next(value.trim());
  }

  /** Opens the unit with exactly this serial number (GET /api/units/by-serial). */
  protected openUnit(): void {
    const serial = this.serial().trim();
    if (!serial) return;
    // A picked suggestion is known already: no extra request.
    const known = this.suggestions().find((s) => s.serialNumber.toLowerCase() === serial.toLowerCase());
    if (known) {
      this.go(known.unitId);
      return;
    }
    this.lookupSub?.unsubscribe();
    this.lookupBusy.set(true);
    this.lookupSub = this.api.unitBySerial(serial).result$.subscribe({
      next: (unit) => {
        this.lookupBusy.set(false);
        this.go(unit.unitId);
      },
      error: (err: unknown) => {
        this.lookupBusy.set(false);
        const status = err instanceof HttpErrorResponse ? err.status : 0;
        this.lookupError.set(
          status === 404 ? `No unit with serial number ${serial}.` : toErrorMessage(err),
        );
      },
    });
  }

  private go(unitId: number): void {
    this.serial.set('');
    this.suggestions.set([]);
    this.lookupError.set(null);
    this.router.navigate(['/units', unitId]);
  }
}
