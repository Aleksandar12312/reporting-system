import { Component, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiCall } from '../core/api-call';
import { DevModeService } from '../core/dev-mode.service';
import { UnitScore } from '../core/models';
import { UnitsApiService } from '../core/units-api.service';
import { NAME_MAX, NOTE_MAX, readStoredName, storeName } from './mark-ok-dialog';

/**
 * "Reset machine" confirmation: POST /api/units/{id}/reset.
 * A reset starts counting from zero for the tier and for every part, so it asks first.
 * Emits the unit as it is after the reset; on error it stays open and shows the message.
 */
@Component({
  selector: 'app-reset-dialog',
  imports: [FormsModule],
  template: `
    <div class="dialog-backdrop" (click)="cancel()"></div>
    <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="reset-title" aria-describedby="reset-what" (keydown.escape)="cancel()">
      <h2 id="reset-title">Reset machine {{ label() }}?</h2>
      <div id="reset-what" class="reset-warning">
        <p>Use this after a service. The machine then counts as <strong>new</strong>:</p>
        <ul>
          <li>the <strong>tier</strong> and <strong>all parts</strong> start counting from zero (from the start of tomorrow);</li>
          <li>every part message disappears and the tier becomes OK until new data comes in;</li>
          <li>the old events stay visible, but no longer count.</li>
        </ul>
        <p class="small">To clear the message of one part only, use <em>Mark … as OK</em> instead.</p>
      </div>

      <form (ngSubmit)="submit()">
        <label class="field">
          <span>Name</span>
          <input #nameInput name="by" type="text" required autocomplete="name" [maxlength]="nameMax" [(ngModel)]="name" />
        </label>
        <label class="field">
          <span>Note <span class="muted">(optional)</span></span>
          <textarea name="note" rows="3" [maxlength]="noteMax" placeholder="e.g. serviced, recycler replaced" [(ngModel)]="note"></textarea>
          <span class="muted small counter">{{ note().length }} / {{ noteMax }}</span>
        </label>

        @if (dev.enabled() && call.url(); as url) {
          <div class="request-url"><span class="method">POST</span> {{ url }}</div>
        }
        @if (call.error(); as error) {
          <div class="status error" role="alert">{{ error }}</div>
        }

        <div class="dialog-actions">
          <button type="button" (click)="cancel()">Cancel</button>
          <button type="submit" class="danger" [disabled]="!canSubmit()">
            {{ call.loading() ? 'Resetting…' : 'Reset machine' }}
          </button>
        </div>
      </form>
    </div>
  `,
})
export class ResetDialog {
  private readonly api = inject(UnitsApiService);
  protected readonly dev = inject(DevModeService);

  readonly unitId = input.required<number | string>();
  /** Serial number or similar, shown in the title. */
  readonly unitLabel = input<string | null>(null);

  /** The unit as the backend returned it after the reset. */
  readonly saved = output<UnitScore>();
  readonly closed = output<void>();

  protected readonly nameMax = NAME_MAX;
  protected readonly noteMax = NOTE_MAX;

  protected readonly name = signal(readStoredName());
  protected readonly note = signal('');
  protected readonly call = new ApiCall<UnitScore>();

  protected readonly label = computed(() => this.unitLabel() || 'this machine');
  protected readonly canSubmit = computed(() => this.name().trim().length > 0 && !this.call.loading());

  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  constructor() {
    afterNextRender(() => {
      const el = this.nameInput()?.nativeElement;
      if (!el) return;
      el.focus();
      if (el.value) el.select();
    });
  }

  submit(): void {
    if (!this.canSubmit()) return;
    const by = this.name().trim().slice(0, NAME_MAX);
    const note = this.note().trim().slice(0, NOTE_MAX) || null;
    storeName(by);
    this.call.run(this.api.resetUnit(this.unitId(), { by, note }), { onSuccess: (unit) => this.saved.emit(unit) });
  }

  protected cancel(): void {
    if (this.call.loading()) return;
    this.closed.emit();
  }
}
