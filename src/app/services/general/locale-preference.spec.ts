import {
  LANG_COOKIE,
  LEGACY_STORAGE_KEY,
  LocaleEnvironment,
  LocalePreference,
  SiteLocalePolicy,
  browserLocale,
  buildLangCookie,
  intlLocale,
  readCookie,
  readSitePolicy,
  resolveLocale,
} from './locale-preference';

/** An in-memory browser: cookies, storage and navigator languages, all inspectable. */
function fakeEnv(opts: {
  cookie?: string;
  stored?: Record<string, string>;
  languages?: string[];
  language?: string | null;
  hostname?: string;
  https?: boolean;
} = {}): LocaleEnvironment & { written: string[]; store: Map<string, string> } {
  const store = new Map(Object.entries(opts.stored ?? {}));
  const written: string[] = [];
  let cookies = opts.cookie ?? '';
  return {
    written,
    store,
    getCookies: () => cookies,
    setCookie: (c) => {
      written.push(c);
      const [pair] = c.split(';');
      cookies = cookies ? `${cookies}; ${pair}` : pair;
    },
    storage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
    languages: () => opts.languages ?? [],
    language: () => opts.language ?? null,
    hostname: () => opts.hostname ?? 'localhost',
    isHttps: () => opts.https ?? false,
  };
}

const forcedHi: SiteLocalePolicy = { defaultLocale: 'hi', forceLocale: true, showLanguagePicker: true };
const defaultHi: SiteLocalePolicy = { defaultLocale: 'hi', forceLocale: false, showLanguagePicker: true };

describe('locale resolution', () => {
  it('prefers the ks_lang cookie over everything but a forced policy', () => {
    expect(resolveLocale({ cookie: 'hi', legacy: 'en', languages: ['en-US'], siteDefault: 'en' }))
      .toEqual({ locale: 'hi', source: 'cookie' });
    expect(resolveLocale({ cookie: 'en', languages: ['hi-IN'], policy: defaultHi }).locale).toBe('en');
  });

  it('falls back to the legacy key when there is no cookie', () => {
    expect(resolveLocale({ legacy: 'hi', languages: ['en-GB'] })).toEqual({ locale: 'hi', source: 'legacy' });
  });

  it('uses navigator.languages when the visitor never chose — not the site default', () => {
    expect(resolveLocale({ languages: ['hi-IN', 'en-US'], siteDefault: 'en' }))
      .toEqual({ locale: 'hi', source: 'browser' });
    expect(resolveLocale({ languages: ['en-IN'], policy: defaultHi }))
      .toEqual({ locale: 'en', source: 'browser' });
  });

  it('walks the language list to the first supported base language', () => {
    expect(resolveLocale({ languages: ['fr-FR', 'de', 'hi'] }).locale).toBe('hi');
    expect(browserLocale(['ta-IN', 'EN-gb'])).toBe('en');
  });

  it('falls back to navigator.language when the list is empty', () => {
    expect(browserLocale([], 'hi-IN')).toBe('hi');
    expect(browserLocale(null, null)).toBeNull();
  });

  it('uses the site default, then en, when nothing else applies', () => {
    expect(resolveLocale({ languages: ['fr'], policy: defaultHi })).toEqual({ locale: 'hi', source: 'default' });
    expect(resolveLocale({ languages: ['fr'], siteDefault: 'hi' }).locale).toBe('hi');
    expect(resolveLocale({ languages: ['fr'] })).toEqual({ locale: 'en', source: 'default' });
  });

  it('ignores invalid stored values instead of trusting them', () => {
    expect(resolveLocale({ cookie: 'fr', legacy: 'HI', languages: ['en'] })).toEqual({ locale: 'en', source: 'browser' });
    expect(resolveLocale({ cookie: '<script>', legacy: 'hi-IN', siteDefault: 'de' })).toEqual({ locale: 'en', source: 'default' });
  });

  it('lets a forced admin policy override the visitor and the browser', () => {
    expect(resolveLocale({ policy: forcedHi, cookie: 'en', languages: ['en-US'] }))
      .toEqual({ locale: 'hi', source: 'policy' });
  });

  it('ignores forceLocale when the forced locale is not supported', () => {
    const forcedBad: SiteLocalePolicy = { defaultLocale: null, forceLocale: true, showLanguagePicker: true };
    expect(resolveLocale({ policy: forcedBad, cookie: 'hi' }).locale).toBe('hi');
  });
});

describe('readSitePolicy', () => {
  it('reads this site\'s entry from the raw config envelope', () => {
    const config = {
      websites: [
        { key: 'blog', defaultLocale: 'en', forceLocale: true },
        { key: 'portfolio', defaultLocale: 'hi', forceLocale: false, showLanguagePicker: false },
      ],
    };
    expect(readSitePolicy(config, 'portfolio')).toEqual({
      defaultLocale: 'hi',
      forceLocale: false,
      showLanguagePicker: false,
    });
  });

  it('is null for a missing or malformed config, and drops an unsupported default', () => {
    expect(readSitePolicy(null, 'portfolio')).toBeNull();
    expect(readSitePolicy({ websites: 'x' }, 'portfolio')).toBeNull();
    expect(readSitePolicy({ websites: [{ key: 'portfolio', defaultLocale: 'fr' }] }, 'portfolio')?.defaultLocale)
      .toBeNull();
  });
});

describe('ks_lang cookie', () => {
  it('is shared across keshavsingh.in subdomains', () => {
    const cookie = buildLangCookie('hi', 'portfolio.keshavsingh.in', true);
    expect(cookie).toContain('ks_lang=hi');
    expect(cookie).toContain('Domain=.keshavsingh.in');
    expect(cookie).toContain('path=/');
    expect(cookie).toContain('max-age=31536000');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');
    expect(buildLangCookie('en', 'keshavsingh.in', true)).toContain('Domain=.keshavsingh.in');
  });

  it('is host-only (and not Secure over http) anywhere else', () => {
    const cookie = buildLangCookie('en', 'localhost', false);
    expect(cookie).not.toContain('Domain=');
    expect(cookie).not.toContain('Secure');
    expect(buildLangCookie('en', 'evilkeshavsingh.in', true)).not.toContain('Domain=');
  });

  it('is read by exact name', () => {
    expect(readCookie('a=1; ks_lang=hi; ks_lang_x=en', LANG_COOKIE)).toBe('hi');
    expect(readCookie('xks_lang=hi', LANG_COOKIE)).toBeNull();
  });
});

describe('LocalePreference', () => {
  it('resolves the cookie first', () => {
    const env = fakeEnv({ cookie: 'ks_lang=hi', stored: { [LEGACY_STORAGE_KEY]: 'en' }, languages: ['en-US'] });
    expect(new LocalePreference(env).resolve(null, 'en').locale).toBe('hi');
  });

  it('migrates the legacy key into the shared cookie', () => {
    const env = fakeEnv({ stored: { [LEGACY_STORAGE_KEY]: 'hi' }, languages: ['en-US'], hostname: 'portfolio.keshavsingh.in', https: true });
    const pref = new LocalePreference(env);
    expect(pref.resolve(null, 'en').locale).toBe('hi');
    expect(env.written.length).toBe(1);
    expect(env.written[0]).toContain('ks_lang=hi');
    expect(env.written[0]).toContain('Domain=.keshavsingh.in');
  });

  it('follows the browser when nothing is stored, without writing a choice', () => {
    const env = fakeEnv({ languages: ['hi-IN'] });
    expect(new LocalePreference(env).resolve(null, 'en')).toEqual({ locale: 'hi', source: 'browser' });
    expect(env.written).toEqual([]);
  });

  it('saves a choice to the cookie and the legacy key, and rejects anything else', () => {
    const env = fakeEnv({ hostname: 'keshavsingh.in', https: true });
    const pref = new LocalePreference(env);
    pref.save('hi');
    expect(env.written[0]).toContain('ks_lang=hi');
    expect(env.store.get(LEGACY_STORAGE_KEY)).toBe('hi');
    expect(pref.explicitChoice()).toBe('hi');

    pref.save('fr');
    expect(env.written.length).toBe(1);
  });
});

describe('intlLocale', () => {
  it('maps to the Indian regional formats', () => {
    expect(intlLocale('hi')).toBe('hi-IN');
    expect(intlLocale('en')).toBe('en-IN');
    expect(intlLocale(null)).toBe('en-IN');
  });
});
