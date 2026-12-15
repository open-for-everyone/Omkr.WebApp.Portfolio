import { Injectable, OnDestroy } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, from } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  LocaleStorage,
  LocalizationClient,
  PublicLocale,
  TranslationBundle,
  Unsubscribe,
} from '@keshavsingh3197/web-config';
import { environment } from 'src/environments/environment';
import { RuntimeConfigService } from './runtime-config.service';
import {
  LocalePreference,
  SiteLocalePolicy,
  SupportedLocale,
  asSupportedLocale,
  browserEnvironment,
  intlLocale,
  readSitePolicy,
} from './locale-preference';
import { SITE_KEY } from '../content/site-content.service';

/** Shown in the picker when the API's locale list has not arrived (or is unreachable). */
const BUILTIN_LOCALES: PublicLocale[] = [
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    direction: 'ltr',
    icon: '🇬🇧',
    isDefault: true,
    dateFormat: 'dd MMM yyyy',
    numberFormat: '1.0-2',
    currencyCode: 'INR',
  },
  {
    code: 'hi',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    direction: 'ltr',
    icon: '🇮🇳',
    isDefault: false,
    dateFormat: 'dd MMM yyyy',
    numberFormat: '1.0-2',
    currencyCode: 'INR',
  },
];

/**
 * The Angular adapter over {@link LocalizationClient} for this site, plus the bridge to ngx-translate.
 *
 * Why both: the templates use `| translate` and ngx-translate handles the structured arrays (about
 * paragraphs, the experience timeline) well. {@link ApiTranslateLoader} points ngx-translate at our
 * API; this service owns which language is active and how that choice is remembered.
 *
 * Language resolution follows the family contract in {@link LocalePreference}: admin `forceLocale` →
 * the shared `ks_lang` cookie → the legacy `ks_locale` key → `navigator.languages` → the site default
 * → `en`. Only `hi` and `en` are ever used.
 *
 * The language is applied **before** any network call ({@link bootstrap}), so a visitor whose browser
 * is Hindi sees Hindi from the bundled `assets/i18n/hi.json` even when the API is down. Previously
 * ngx-translate was only told a language once the API bundle arrived, so an API outage left it with
 * no language at all, and the client's own resolution let the server default override the browser.
 */
@Injectable({ providedIn: 'root' })
export class I18nService implements OnDestroy {
  private readonly client: LocalizationClient;
  private readonly preference = new LocalePreference(browserEnvironment());
  private readonly bundleSubject = new BehaviorSubject<TranslationBundle | null>(null);
  private readonly localeSubject = new BehaviorSubject<SupportedLocale>('en');
  private readonly off: Unsubscribe;
  private policy: SiteLocalePolicy | null = null;
  /** `Intl` formatters are costly to build and the locale pipes run every check, so they are reused. */
  private readonly formatters = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();

  readonly bundle$: Observable<TranslationBundle | null> = this.bundleSubject.asObservable();
  /** The active language. Emits immediately and on every switch. */
  readonly locale$: Observable<SupportedLocale> = this.localeSubject.asObservable();
  /** The `Intl` tag for the active language (`hi-IN` / `en-IN`). */
  readonly intlLocale$: Observable<string> = this.locale$.pipe(map((l) => intlLocale(l)));

  constructor(
    private config: RuntimeConfigService,
    private translate: TranslateService,
  ) {
    // The client persists through this, so a choice it records lands in the shared cookie too. It
    // reads through it as well: the "stored" value it sees is the language this service already
    // resolved, which keeps the client from substituting the server default for the browser language.
    const storage: LocaleStorage = {
      getItem: () => this.localeSubject.value,
      setItem: (_key, value) => this.preference.save(value),
    };

    this.client = new LocalizationClient({
      apiBase: environment.idpApiBaseUrl,
      namespaces: ['common', 'portfolio', 'brand'],
      config: this.config.runtime,
      storage,
      // `<html lang>` is set here, for hi/en only, rather than from whatever the server served.
      applyDocumentLanguage: false,
    });

    this.off = this.client.onChange((bundle) => {
      this.bundleSubject.next(bundle);
      // Re-apply when the served language is the active one (a poll that found an edit included).
      const served = asSupportedLocale(bundle?.locale);
      if (served && served === this.localeSubject.value) this.applyToTranslate(served);
    });
  }

  ngOnDestroy(): void {
    this.off();
    this.client.dispose();
  }

  get locale(): SupportedLocale {
    return this.localeSubject.value;
  }

  /** `hi-IN` or `en-IN`, for `Intl` formatters. */
  get intl(): string {
    return intlLocale(this.locale);
  }

  /** The supported languages for the picker: the API's list filtered to hi/en, or the built-in pair. */
  get locales(): PublicLocale[] {
    const fromApi = this.client.locales.filter((l) => asSupportedLocale(l.code));
    return fromApi.length > 0 ? fromApi : BUILTIN_LOCALES;
  }

  /**
   * True when the visitor may choose: the admin left the picker on (globally and for this site), the
   * site does not force a language, and more than one language is available.
   */
  get showPicker(): boolean {
    if (this.policy?.forceLocale) return false;
    if (this.policy && !this.policy.showLanguagePicker) return false;
    return this.config.bool('i18n.showlanguagepicker', true) && this.locales.length > 1;
  }

  get direction(): 'ltr' | 'rtl' {
    return 'ltr';
  }

  /**
   * Applies the visitor's language synchronously, before the runtime config or any bundle has loaded:
   * explicit choice → browser/system language → `en`. Call once, as early as possible.
   */
  bootstrap(): SupportedLocale {
    const { locale } = this.preference.resolve(null, null);
    this.apply(locale);
    return locale;
  }

  /**
   * Re-resolves with the admin policy and site default now that the runtime config has loaded, then
   * loads the API bundle and starts polling.
   */
  init(): Observable<TranslationBundle | null> {
    this.policy = readSitePolicy(this.config.config, SITE_KEY);
    const { locale } = this.preference.resolve(this.policy, this.config.config?.defaultLocale);
    this.apply(locale);
    return from(this.client.init());
  }

  /** Switches language immediately (no reload) and remembers it across the whole family of sites. */
  use(code: string): void {
    const locale = asSupportedLocale(code);
    if (!locale || this.policy?.forceLocale) return;
    this.preference.save(locale);
    this.apply(locale);
    void this.client.use(locale);
  }

  /** Direct lookup, for the odd place that needs a string in TypeScript rather than a template. */
  t(key: string, params?: Record<string, string | number>): string {
    const value: unknown = this.translate.instant(key, params);
    return typeof value === 'string' ? value : key;
  }

  /** Resolves a config entry that holds a translation key; a plain entry is returned as-is. */
  configText(key: string, fallback = ''): string {
    const raw = this.config.text(key, '');
    if (!raw) return fallback;
    if (!this.config.isLocalized(key)) return raw;
    const translated = this.t(raw);
    // An unknown key echoes back; the fallback is better than rendering `brand.name`.
    return translated && translated !== raw ? translated : fallback;
  }

  /** Formats a date in the active language. */
  formatDate(
    value: string | number | Date | null | undefined,
    options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' },
  ): string {
    if (value === null || value === undefined || value === '') return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const key = `d|${this.intl}|${JSON.stringify(options)}`;
    let formatter = this.formatters.get(key) as Intl.DateTimeFormat | undefined;
    if (!formatter) {
      formatter = new Intl.DateTimeFormat(this.intl, options);
      this.formatters.set(key, formatter);
    }
    return formatter.format(date);
  }

  /** Formats a number in the active language. */
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
    const key = `n|${this.intl}|${JSON.stringify(options ?? {})}`;
    let formatter = this.formatters.get(key) as Intl.NumberFormat | undefined;
    if (!formatter) {
      formatter = new Intl.NumberFormat(this.intl, options);
      this.formatters.set(key, formatter);
    }
    return formatter.format(value);
  }

  private apply(locale: SupportedLocale): void {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.documentElement.dir = 'ltr';
    }
    // Publish the new locale BEFORE telling ngx-translate: when the language is already loaded,
    // `translate.use` fires `onLangChange` synchronously, and the structured-content streams pick
    // their compiled-in fallback from `this.locale` at that moment.
    if (locale !== this.localeSubject.value) this.localeSubject.next(locale);
    this.applyToTranslate(locale);
  }

  private applyToTranslate(locale: SupportedLocale): void {
    // English covers a key a partially translated catalogue lacks; both bundled files carry every
    // key the templates use, so in practice it only catches an admin-added key.
    if (this.translate.getFallbackLang() !== 'en') this.translate.setFallbackLang('en');
    // `use` invokes the loader, which merges the offline base, structured content and the API bundle.
    this.translate.use(locale);
  }
}
