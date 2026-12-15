/**
 * The family-wide language contract, as pure logic so it can be unit-tested without a browser.
 *
 * Supported languages are `hi` and `en` — nothing else. The language a visitor sees is resolved in
 * this order:
 *
 * 1. **Admin policy** — the site's entry in the central config with `forceLocale: true` pins the
 *    language and hides the picker.
 * 2. **The visitor's explicit choice** — the shared `ks_lang` cookie (scoped to `.keshavsingh.in`, so
 *    a choice made on any app in the family carries here), then the legacy `localStorage` key this
 *    app used before the cookie existed (migrated into the cookie when found).
 * 3. **Browser / system language** — `navigator.languages` (which reflects the OS language when the
 *    visitor never set a browser preference), first tag whose base language is `hi` or `en`.
 * 4. **The site's configured default**, then `en`.
 *
 * Every stored or configured value is validated strictly against `hi|en`; anything else is ignored
 * rather than trusted, because cookies and storage are visitor-controlled input.
 */

export type SupportedLocale = 'hi' | 'en';

export const SUPPORTED_LOCALES: readonly SupportedLocale[] = ['en', 'hi'];

/** The shared cookie every app in the family reads and writes. */
export const LANG_COOKIE = 'ks_lang';

/** The key this app's LocalizationClient used to persist the choice before `ks_lang` existed. */
export const LEGACY_STORAGE_KEY = 'ks_locale';

/** One year, in seconds. */
const COOKIE_MAX_AGE = 31536000;

/** The registrable domain whose subdomains share the cookie. */
const FAMILY_DOMAIN = 'keshavsingh.in';

/** Returns `value` when it is exactly a supported locale, otherwise null. */
export function asSupportedLocale(value: unknown): SupportedLocale | null {
  return value === 'hi' || value === 'en' ? value : null;
}

/** The BCP-47 tag `Intl` should format with for a supported locale. */
export function intlLocale(locale: string | null | undefined): 'hi-IN' | 'en-IN' {
  return locale === 'hi' ? 'hi-IN' : 'en-IN';
}

/**
 * The first browser language whose base tag (before `-`) is supported. `navigator.languages` is
 * preferred; `navigator.language` is the fallback for browsers that lack the list.
 */
export function browserLocale(
  languages: readonly string[] | null | undefined,
  language?: string | null,
): SupportedLocale | null {
  const tags = languages && languages.length > 0 ? languages : language ? [language] : [];
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const base = asSupportedLocale(tag.trim().toLowerCase().split('-')[0]);
    if (base) return base;
  }
  return null;
}

/** The slice of the site's admin policy (`/api/config` → `websites[]`) that affects language. */
export interface SiteLocalePolicy {
  defaultLocale: SupportedLocale | null;
  forceLocale: boolean;
  showLanguagePicker: boolean;
}

/**
 * Extracts this site's language policy from the raw config envelope. The `websites` list is not part
 * of the typed `RuntimeConfig`, so it is read defensively: a missing or malformed entry is null.
 */
export function readSitePolicy(config: unknown, siteKey: string): SiteLocalePolicy | null {
  if (!config || typeof config !== 'object') return null;
  const websites = (config as { websites?: unknown }).websites;
  if (!Array.isArray(websites)) return null;

  const site = websites.find(
    (w): w is Record<string, unknown> => !!w && typeof w === 'object' && (w as { key?: unknown }).key === siteKey,
  );
  if (!site) return null;

  return {
    defaultLocale: asSupportedLocale(site['defaultLocale']),
    forceLocale: site['forceLocale'] === true,
    showLanguagePicker: site['showLanguagePicker'] !== false,
  };
}

export interface ResolveInput {
  policy?: SiteLocalePolicy | null;
  cookie?: string | null;
  legacy?: string | null;
  languages?: readonly string[] | null;
  language?: string | null;
  siteDefault?: string | null;
}

export type LocaleSource = 'policy' | 'cookie' | 'legacy' | 'browser' | 'default';

/** Applies the contract's resolution order. Pure: everything it reads is passed in. */
export function resolveLocale(input: ResolveInput): { locale: SupportedLocale; source: LocaleSource } {
  const forced = input.policy?.forceLocale ? input.policy.defaultLocale : null;
  if (forced) return { locale: forced, source: 'policy' };

  const cookie = asSupportedLocale(input.cookie);
  if (cookie) return { locale: cookie, source: 'cookie' };

  const legacy = asSupportedLocale(input.legacy);
  if (legacy) return { locale: legacy, source: 'legacy' };

  const browser = browserLocale(input.languages, input.language);
  if (browser) return { locale: browser, source: 'browser' };

  const siteDefault = input.policy?.defaultLocale ?? asSupportedLocale(input.siteDefault);
  return { locale: siteDefault ?? 'en', source: 'default' };
}

/** Reads one cookie by name from a `document.cookie` string. */
export function readCookie(cookieString: string, name: string): string | null {
  for (const part of cookieString.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Builds the `ks_lang` cookie. `Domain=.keshavsingh.in` only on that domain or a subdomain of it —
 * anywhere else (localhost, a preview host) the cookie stays host-only, because a browser silently
 * rejects a cookie whose Domain does not match the page.
 */
export function buildLangCookie(locale: SupportedLocale, hostname: string, https: boolean): string {
  const host = hostname.toLowerCase();
  const shared = host === FAMILY_DOMAIN || host.endsWith(`.${FAMILY_DOMAIN}`);
  const parts = [
    `${LANG_COOKIE}=${locale}`,
    'path=/',
    `max-age=${COOKIE_MAX_AGE}`,
    'SameSite=Lax',
  ];
  if (shared) parts.push(`Domain=.${FAMILY_DOMAIN}`);
  if (https) parts.push('Secure');
  return parts.join('; ');
}

/** What {@link LocalePreference} needs from the browser; stubbed in tests. */
export interface LocaleEnvironment {
  getCookies(): string;
  setCookie(cookie: string): void;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  languages(): readonly string[];
  language(): string | null;
  hostname(): string;
  isHttps(): boolean;
}

/** The real browser environment. Every access is guarded: storage and cookies can throw. */
export function browserEnvironment(): LocaleEnvironment {
  let storage: LocaleEnvironment['storage'] = null;
  try {
    storage = typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    storage = null;
  }
  return {
    getCookies: () => {
      try {
        return typeof document === 'undefined' ? '' : document.cookie;
      } catch {
        return '';
      }
    },
    setCookie: (cookie) => {
      try {
        if (typeof document !== 'undefined') document.cookie = cookie;
      } catch {
        // Cookies disabled: the localStorage copy still remembers the choice on this site.
      }
    },
    storage,
    languages: () => (typeof navigator === 'undefined' ? [] : (navigator.languages ?? [])),
    language: () => (typeof navigator === 'undefined' ? null : (navigator.language ?? null)),
    hostname: () => (typeof location === 'undefined' ? '' : location.hostname),
    isHttps: () => typeof location !== 'undefined' && location.protocol === 'https:',
  };
}

/** Reads and writes the visitor's explicit choice; resolves the initial language. */
export class LocalePreference {
  constructor(
    private readonly env: LocaleEnvironment,
    private readonly legacyKey: string = LEGACY_STORAGE_KEY,
  ) {}

  /** The visitor's explicit choice, or null when they never made one. Migrates the legacy key. */
  explicitChoice(): SupportedLocale | null {
    const cookie = asSupportedLocale(readCookie(this.env.getCookies(), LANG_COOKIE));
    if (cookie) return cookie;

    const legacy = asSupportedLocale(this.readStorage());
    if (legacy) {
      // Carry the old per-site choice into the shared cookie, so other apps see it too.
      this.env.setCookie(buildLangCookie(legacy, this.env.hostname(), this.env.isHttps()));
      return legacy;
    }
    return null;
  }

  resolve(policy?: SiteLocalePolicy | null, siteDefault?: string | null) {
    return resolveLocale({
      policy,
      cookie: readCookie(this.env.getCookies(), LANG_COOKIE),
      legacy: this.explicitChoiceFromStorageOnly(),
      languages: this.env.languages(),
      language: this.env.language(),
      siteDefault,
    });
  }

  /** Persists an explicit choice to the shared cookie and this app's storage key. */
  save(locale: string): void {
    const valid = asSupportedLocale(locale);
    if (!valid) return;
    this.env.setCookie(buildLangCookie(valid, this.env.hostname(), this.env.isHttps()));
    try {
      this.env.storage?.setItem(this.legacyKey, valid);
    } catch {
      // Storage unavailable (private mode): the cookie alone carries the choice.
    }
  }

  /** The legacy key, migrated into the cookie when the cookie itself is absent. */
  private explicitChoiceFromStorageOnly(): string | null {
    if (asSupportedLocale(readCookie(this.env.getCookies(), LANG_COOKIE))) return null;
    const legacy = asSupportedLocale(this.readStorage());
    if (legacy) this.env.setCookie(buildLangCookie(legacy, this.env.hostname(), this.env.isHttps()));
    return legacy;
  }

  private readStorage(): string | null {
    try {
      return this.env.storage?.getItem(this.legacyKey) ?? null;
    } catch {
      return null;
    }
  }
}
