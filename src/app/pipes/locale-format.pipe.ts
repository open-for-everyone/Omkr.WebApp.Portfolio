import { Pipe, PipeTransform } from '@angular/core';
import { I18nService } from '../services/general/i18n.service';

/**
 * Locale-aware replacements for Angular's `date` and `number` pipes.
 *
 * Angular's pipes format with the compile-time `LOCALE_ID` (en-US here), so a Hindi visitor saw
 * English month names. These format through `Intl` with the active language (`hi-IN` / `en-IN`).
 *
 * Impure on purpose: the input does not change when the visitor switches language, but the output
 * must. The work is a cached `Intl` formatter call, so re-running it per check is cheap.
 */
@Pipe({ name: 'localeDate', standalone: true, pure: false })
export class LocaleDatePipe implements PipeTransform {
  constructor(private i18n: I18nService) {}

  transform(value: string | number | Date | null | undefined, style: 'short' | 'medium' | 'long' = 'medium'): string {
    const month = style === 'short' ? 'numeric' : style === 'long' ? 'long' : 'short';
    // A bare `YYYY-MM-DD` parses as UTC midnight; format it in UTC so it is not shown as the day before.
    const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
    return this.i18n.formatDate(value, {
      year: 'numeric',
      month,
      day: 'numeric',
      ...(dateOnly ? { timeZone: 'UTC' } : {}),
    });
  }
}

@Pipe({ name: 'localeNumber', standalone: true, pure: false })
export class LocaleNumberPipe implements PipeTransform {
  constructor(private i18n: I18nService) {}

  transform(value: number | null | undefined, maximumFractionDigits = 0): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '';
    return this.i18n.formatNumber(value, { maximumFractionDigits });
  }
}
