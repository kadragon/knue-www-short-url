// GENERATED FROM SPEC-validation

import { VALIDATION } from './constants';
import { t } from './i18n';

interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates the presence and length of a code entered in decode mode.
 *
 * @param code - Code to decode (extracted from a URL parameter).
 * @returns Validation result object.
 *
 * @example
 * validateDecodeCode('abc123');      // { valid: true }
 * validateDecodeCode('');            // { valid: false, error: 'Invalid address.' }
 * validateDecodeCode(null);          // { valid: false, error: 'Invalid address.' }
 * validateDecodeCode('a'.repeat(51)); // { valid: false, error: 'Error: Code is too long.' }
 */
export function validateDecodeCode(code: unknown): ValidationResult {
  if (!code || typeof code !== 'string') {
    return { valid: false, error: t('INVALID_CODE') };
  }

  if (code.length > VALIDATION.MAX_CODE_LENGTH) {
    return { valid: false, error: t('INVALID_CODE_LENGTH') };
  }

  return { valid: true };
}

/** An encode-mode request whose values are parsed and within their valid ranges. */
export interface EncodeRequest {
  site: string;
  key: number;
  bbsNo: number;
  nttNo: number;
  /** Days until expiry; undefined means the link never expires. */
  expDays?: number;
}

type EncodeQueryResult = { valid: true; request: EncodeRequest } | { valid: false; error: string };

/**
 * Parses a whole-number parameter, or returns NaN when it is missing or malformed.
 *
 * Unlike parseInt, it never truncates: '12abc' or '3.5' would otherwise become a
 * link to a different post. Negative integers parse so that the range check can
 * report them.
 */
function parseIntegerParam(raw: string | undefined): number {
  const value = raw?.trim() ?? '';
  return /^(\d+|-0*[1-9]\d*)$/.test(value) ? Number(value) : NaN;
}

/** What a page address asks the app to do. */
export type Route =
  { mode: 'inspect' } | { mode: 'decode'; code: string } | { mode: 'encode' } | { mode: 'default' };

/**
 * Decides the page mode from the query string. The first match wins:
 *
 * 1. `inspect=1` anywhere -> bulk inspection.
 * 2. A first segment without `=` (`?XyZ123`) -> decode that code.
 * 3. At least one of `site`, `key`, `bbsNo`, `nttNo` -> encode.
 * 4. Anything else -> the default page.
 *
 * Other services append `name=value` parameters to shared links (for example,
 * `?XyZ123&fbclid=...` or `?fbclid=...`). Those do not change the mode.
 *
 * Neither the code nor the encode parameters are validated here.
 *
 * @param search - `location.search`: empty, or starting with `?`.
 */
export function parseRoute(search: string): Route {
  const params = new URLSearchParams(search);
  if (params.get('inspect') === '1') return { mode: 'inspect' };

  const code = search.substring(1).split('&')[0].trim();
  if (code && !code.includes('=')) return { mode: 'decode', code };

  const isEncode = ['site', 'key', 'bbsNo', 'nttNo'].some((name) => params.has(name));
  return { mode: isEncode ? 'encode' : 'default' };
}

/**
 * Parses and validates an encode-mode query string.
 *
 * Checks run in a fixed order and the first failure is reported: required
 * parameters (missing or malformed), then the 0..999,999,999 numeric range,
 * then the optional expiry. When a parameter is repeated, its last value is
 * used. Site support is not checked here; `encodeURL` owns the site mapping.
 *
 * @param search - Query string, with or without the leading `?`.
 * @returns The parsed request, or a localized error message.
 *
 * @example
 * parseEncodeQuery('?site=www&key=1&bbsNo=2&nttNo=3');
 * // { valid: true, request: { site: 'www', key: 1, bbsNo: 2, nttNo: 3, expDays: undefined } }
 *
 * @example
 * parseEncodeQuery('?site=www&key=1');
 * // { valid: false, error: 'Error: Required parameters are missing or invalid.' }
 */
export function parseEncodeQuery(search: string): EncodeQueryResult {
  const params: Partial<Record<string, string>> = Object.fromEntries(new URLSearchParams(search));

  const site = params.site?.trim();
  const key = parseIntegerParam(params.key);
  const bbsNo = parseIntegerParam(params.bbsNo);
  const nttNo = parseIntegerParam(params.nttNo);
  const numbers = [key, bbsNo, nttNo];

  if (!site || !numbers.every(Number.isFinite)) {
    return { valid: false, error: t('MISSING_PARAMETERS') };
  }

  if (numbers.some((n) => n < VALIDATION.MIN_NUMERIC_VALUE || n > VALIDATION.MAX_NUMERIC_VALUE)) {
    return { valid: false, error: t('INVALID_PARAMETER_RANGE') };
  }

  // A present but malformed expiry ('30abc', '3.5', 'foo') is
  // rejected. Treating it as absent would quietly issue a permanent link to
  // someone who asked for a temporary one.
  const rawExpDays = params.expDays?.trim();
  if (!rawExpDays) {
    return { valid: true, request: { site, key, bbsNo, nttNo, expDays: undefined } };
  }

  const expDays = Number(rawExpDays);
  if (
    !/^\d+$/.test(rawExpDays) ||
    expDays < VALIDATION.MIN_EXPIRY_DAYS ||
    expDays > VALIDATION.MAX_EXPIRY_DAYS
  ) {
    return { valid: false, error: t('INVALID_EXPIRY_RANGE') };
  }

  return { valid: true, request: { site, key, bbsNo, nttNo, expDays } };
}

/** Accept only complete production short URLs, without URL parser repairs. */
export function parseInspectionUrl(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed.startsWith(`${VALIDATION.SHORT_URL_BASE}?`)) return undefined;
  const code = trimmed.slice(VALIDATION.SHORT_URL_BASE.length + 1);
  return validateDecodeCode(code).valid && /^[a-zA-Z0-9._~-]+$/.test(code) ? code : undefined;
}

/** Compare complete URLs, ignoring query ordering only. */
export function matchesExpectedUrl(restored: string, expected: string): boolean {
  try {
    const actual = new URL(restored);
    const candidate = new URL(expected.trim());
    if (
      candidate.origin !== new URL(VALIDATION.KNUE_DOMAIN).origin ||
      candidate.username ||
      candidate.password
    )
      return false;
    for (const field of ['key', 'bbsNo', 'nttNo']) {
      if (candidate.searchParams.getAll(field).length !== 1) return false;
    }
    actual.searchParams.sort();
    candidate.searchParams.sort();
    return actual.href === candidate.href;
  } catch {
    return false;
  }
}
