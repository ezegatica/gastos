import { describe, expect, it } from 'vitest';
import {
  formatDateInputDisplay,
  formatDateTimeInputDisplay,
  resolveDateLocaleFromEnv
} from '@/lib/utils';

describe('date locale resolution and formatting', () => {
  it('keeps es-AR locale and formats DD/MM/YYYY', () => {
    const locale = resolveDateLocaleFromEnv({
      language: 'es-AR',
      languages: ['es-AR', 'en-US'],
      timeZone: 'America/Argentina/Buenos_Aires'
    });
    expect(locale).toBe('es-AR');
    expect(formatDateInputDisplay('2026-12-26', locale)).toBe('26/12/2026');
  });

  it('uses es-AR when Chrome is en-US in Argentina timezone', () => {
    const locale = resolveDateLocaleFromEnv({
      language: 'en-US',
      languages: ['en-US'],
      timeZone: 'America/Argentina/Buenos_Aires'
    });
    expect(locale).toBe('es-AR');
    expect(formatDateInputDisplay('2026-12-26', locale)).toBe('26/12/2026');
  });

  it('uses es-AR when Chrome is en-US with es preferred language', () => {
    const locale = resolveDateLocaleFromEnv({
      language: 'en-US',
      languages: ['en-US', 'es'],
      timeZone: 'America/New_York'
    });
    expect(locale).toBe('es-AR');
    expect(formatDateInputDisplay('2026-01-05', locale)).toBe('05/01/2026');
  });

  it('preserves en-US MM/DD/YYYY for US users in US timezone', () => {
    const locale = resolveDateLocaleFromEnv({
      language: 'en-US',
      languages: ['en-US'],
      timeZone: 'America/New_York'
    });
    expect(locale).toBe('en-US');
    expect(formatDateInputDisplay('2026-12-26', locale)).toBe('12/26/2026');
  });

  it('formats datetime values in 24h respecting locale order', () => {
    expect(formatDateTimeInputDisplay('2026-12-26T14:05', 'es-AR')).toContain(
      '26/12/2026'
    );
    expect(formatDateTimeInputDisplay('2026-12-26T14:05', 'es-AR')).toContain(
      '14:05'
    );
  });
});
