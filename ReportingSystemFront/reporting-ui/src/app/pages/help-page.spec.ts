import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MSG_MISSING_ENDPOINT, MSG_UNREACHABLE } from '../core/api-call';
import { HelpPage } from './help-page';

describe('HelpPage', () => {
  async function create() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(HelpPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('has a section for every entry of the contents', async () => {
    const el = await create();
    const links = [...el.querySelectorAll('.help-toc a')];
    expect(links.length).toBeGreaterThanOrEqual(10);
    for (const a of links) {
      const id = new URL((a as HTMLAnchorElement).href, 'http://x').hash.slice(1);
      expect(el.querySelector(`section#${id}`)).not.toBeNull();
    }
  });

  it('explains the exact error texts the app shows', async () => {
    const el = await create();
    const messages = [...el.querySelectorAll('.help-table.errors tbody td:first-child')].map((td) => td.textContent?.trim());
    expect(messages).toContain(MSG_UNREACHABLE);
    expect(messages).toContain(MSG_MISSING_ENDPOINT);
    expect(messages).toContain('Service is temporarily unavailable (503). Please try again later.');
    expect(messages).toContain('Unexpected error.');
  });

  it('describes every event, grouped by category, with a search', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(HelpPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('#events .events-table tbody tr').length).toBe(58);
    expect(el.querySelector('#events')?.textContent).toContain('Floating ended before the target was reached');
    const input = el.querySelector<HTMLInputElement>('.event-search input')!;
    input.value = 'float';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const names = [...el.querySelectorAll('#events .events-table tbody tr td:nth-child(2)')].map((td) => td.textContent?.trim());
    expect(names).toContain('INCOMPLETE_FLOAT');
    expect(names).toContain('FLOATED');
    expect(names).not.toContain('JAMMED');
  });
});
