import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { provideCommonTestServices } from 'src/testing/test-support';
import { I18nService } from './i18n.service';
import { LEGACY_STORAGE_KEY } from './locale-preference';

/**
 * The wiring between the language contract and the page: what `bootstrap()` applies before any
 * network call, and what the picker's `use()` persists. The resolution order itself is covered by
 * `locale-preference.spec.ts`.
 */
describe('I18nService', () => {
  let service: I18nService;
  let translate: TranslateService;
  let originalLang: string;

  const clearChoice = () => {
    document.cookie = 'ks_lang=; path=/; max-age=0';
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  };

  beforeEach(() => {
    originalLang = document.documentElement.lang;
    clearChoice();
    TestBed.configureTestingModule({ providers: [provideCommonTestServices()] });
    service = TestBed.inject(I18nService);
    translate = TestBed.inject(TranslateService);
    // Keep the shared client off the network; only the local side of a switch is under test here.
    spyOn(
      (service as unknown as { client: { use: (code: string) => Promise<unknown> } }).client,
      'use',
    ).and.resolveTo(null);
  });

  afterEach(() => {
    clearChoice();
    document.documentElement.lang = originalLang;
  });

  it('applies the shared ks_lang cookie before anything has loaded', () => {
    document.cookie = 'ks_lang=hi; path=/';

    expect(service.bootstrap()).toBe('hi');
    expect(service.locale).toBe('hi');
    expect(document.documentElement.lang).toBe('hi');
    expect(translate.getCurrentLang()).toBe('hi');
  });

  it('migrates the legacy localStorage choice into the cookie', () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, 'hi');

    expect(service.bootstrap()).toBe('hi');
    expect(document.cookie).toContain('ks_lang=hi');
  });

  it('switches immediately and remembers the choice in the cookie and storage', () => {
    service.bootstrap();
    service.use('hi');

    expect(service.locale).toBe('hi');
    expect(service.intl).toBe('hi-IN');
    expect(document.documentElement.lang).toBe('hi');
    expect(translate.getCurrentLang()).toBe('hi');
    expect(document.cookie).toContain('ks_lang=hi');
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBe('hi');

    service.use('en');
    expect(service.locale).toBe('en');
    expect(document.cookie).toContain('ks_lang=en');
  });

  it('ignores an unsupported language', () => {
    service.bootstrap();
    const before = service.locale;

    service.use('fr');

    expect(service.locale).toBe(before);
    expect(document.cookie).not.toContain('ks_lang=fr');
  });

  it('formats dates and numbers with the active language', () => {
    service.use('hi');
    expect(service.formatDate('2025-09-23T12:00:00Z', { month: 'long', timeZone: 'UTC' })).toBe('सितंबर');

    service.use('en');
    expect(service.formatDate('2025-09-23T12:00:00Z', { month: 'long', timeZone: 'UTC' })).toBe('September');
    expect(service.formatNumber(123456)).toBe('1,23,456');
  });

  it('offers only hi and en in the picker, even before the API answers', () => {
    expect(service.locales.map((l) => l.code).sort()).toEqual(['en', 'hi']);
  });
});
