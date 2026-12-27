import Sqids from 'sqids';
import { siteMap, siteMapReverse } from './knueSites';
import { getLocale, t, type MessageKey } from './i18n';
import { parseInspectionUrl, matchesExpectedUrl, type EncodeRequest } from './validators';
import { VALIDATION } from './constants';

/**
 * Sqids instance configured to optimize generated short codes.
 *
 * Sqids encodes arrays of numbers as short ID strings.
 * Configuration:
 * - alphabet: characters to use (upper/lowercase letters, numbers, and symbols)
 * - minLength: minimum generated code length (3 or more recommended)
 * - blocklist: words that must not be generated (excluding inappropriate words)
 *
 * @private
 */
const sqids = new Sqids({
  // Include common letters, numbers, and URL-safe characters.
  alphabet: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~',
  // Generate codes at least 3 characters long (shorter codes risk collisions).
  minLength: 3,
  // Do not generate reserved or special words.
  blocklist: new Set(['admin', 'www', 'api']),
});

/**
 * The configuration used until 2025-07-27: the default Sqids options and four
 * elements. It only reads codes that may still be in print; new codes never use it.
 *
 * @private
 */
const firstSqids = new Sqids();

/** One day in milliseconds. Used for epoch-day arithmetic. */
const MS_PER_DAY = 86_400_000;

/** Fixed offset of KST (Asia/Seoul, UTC+9, no DST) in milliseconds. */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * Converts an epoch timestamp (ms) to a KST "epoch day" — the number of days
 * since 1970-01-01 00:00 KST.
 *
 * A short code is a link that gets shared around. If the expiry boundary were
 * derived from whoever opens it (e.g. `getTimezoneOffset()`), the same code
 * would appear to expire on different dates for different recipients. Pinning
 * the boundary to KST — a fixed +9 with no DST, and the timezone of this app's
 * KNUE audience — is what makes one code mean one expiry date for everyone,
 * regardless of where it was encoded or opened.
 *
 * @param now - epoch timestamp (ms) to convert
 * @returns KST epoch day (integer)
 */
export function toKstEpochDay(now: number): number {
  return Math.floor((now + KST_OFFSET_MS) / MS_PER_DAY);
}

/**
 * Formats a KST epoch day as a calendar date in the active locale. The date is
 * the KST one whatever time zone the viewer is in.
 *
 * @param epochDay - a KST epoch day as returned by `toKstEpochDay`
 */
export function formatKstEpochDay(epochDay: number): string {
  const midnightKst = new Date(epochDay * MS_PER_DAY - KST_OFFSET_MS);
  return midnightKst.toLocaleDateString(getLocale(), { timeZone: 'Asia/Seoul' });
}

/** Either a code or an error, never both. `expiryEpochDay` is set only with `expDays`. */
type EncodeResult =
  | { code: string; expiryEpochDay?: number; error?: undefined }
  | { error: string; code?: undefined; expiryEpochDay?: undefined };

/**
 * Encodes a validated request with Sqids to create a short code.
 *
 * Algorithm:
 * 1. Convert the site string to a site number (1..N) using siteMap.
 * 2. Encode the number array [siteNum, key, bbsNo, nttNo] with Sqids.
 * 3. Return the short ID string (for example, "AbC123").
 *
 * The only error case is an unsupported site name: `parseEncodeQuery` has already
 * checked the numbers.
 *
 * This function does not throw and always returns an object.
 * Callers determine success or failure from result.error or result.code.
 *
 * When `expDays` is provided, adds the expiry date (KST epoch day; see
 * `toKstEpochDay`) as the fifth array element. Without `expDays`, encodes only
 * the original four elements, preserving compatibility for existing links
 * issued without expiry (the same four-element array always produces the same code).
 *
 * @param request - Request returned by `parseEncodeQuery` (`expDays` is optional).
 * @param now - Current time (epoch ms), optional for fixed-clock tests;
 *   defaults to `Date.now()`.
 * @returns Encoding result: `code` (and `expiryEpochDay` when `expDays` is set)
 *   on success, or `error` on failure.
 *
 * @example
 * // Success case
 * const result = encodeURL({ site: "www", key: 123, bbsNo: 456, nttNo: 789 });
 * // result: { code: "AbC123" }
 *
 * @example
 * // Case with expiry (expires after 30 days)
 * const result = encodeURL({ site: "www", key: 123, bbsNo: 456, nttNo: 789, expDays: 30 });
 *
 * @example
 * // Failure case - unsupported site
 * const result = encodeURL({ site: "invalid", key: 123, bbsNo: 456, nttNo: 789 });
 * // result: { error: "Unsupported site: invalid" }
 */
export function encodeURL(
  { site, key, bbsNo, nttNo, expDays }: EncodeRequest,
  now: number = Date.now()
): EncodeResult {
  const siteNum = siteMap.get(site);
  if (siteNum === undefined) {
    return { error: t('UNSUPPORTED_SITE', site) };
  }

  if (expDays === undefined) {
    return { code: sqids.encode([siteNum, key, bbsNo, nttNo]) };
  }

  const expiryEpochDay = toKstEpochDay(now) + expDays;
  return {
    code: sqids.encode([siteNum, key, bbsNo, nttNo, expiryEpochDay]),
    expiryEpochDay,
  };
}

/** Either a URL or an error, never both. */
type DecodeResult = { url: string; error?: undefined } | { error: string; url?: undefined };

/**
 * Decodes a short code string to its original KNUE URL.
 *
 * A code longer than `VALIDATION.MAX_CODE_LENGTH` is rejected without decoding.
 * Only codes with four elements (no expiry) or five elements (with expiry) that
 * encode back to the same code are valid. Anything else is a format error.
 * Codes issued with the first configuration (see `firstSqids`) stay valid. Five-element
 * codes remain valid through KST midnight on the encoded expiry day and expire
 * starting on the following KST date.
 *
 * @param code - Sqids-encoded short code (letters, numbers, and some symbols).
 * @param now - Current time (epoch ms), optional for fixed-clock tests;
 *   defaults to `Date.now()`.
 * @returns `{url: string}` (complete KNUE URL) on success, or `{error: string}`
 *   (error message) on failure.
 *
 * @example
 * // Success case
 * decodeURL("AbC123")
 * // Returns: {url: "https://www.knue.ac.kr/www/selectBbsNttView.do?key=123&bbsNo=456&nttNo=789"}
 *
 * @example
 * // Failure case - invalid code
 * decodeURL("invalid")
 * // Returns: {error: "Invalid code."}
 *
 * @example
 * // Failure case - expired code
 * decodeURL("expiredCode")
 * // Returns: {error: "This code has expired."}
 *
 * @security Returned URLs are always restricted to the https://www.knue.ac.kr/ domain.
 */
export function decodeURL(code: string, now: number = Date.now()): DecodeResult {
  if (code.length > VALIDATION.MAX_CODE_LENGTH) return { error: t('INVALID_CODE_LENGTH') };
  const result = decodeDetails(code, now);
  if (result.expired) return { error: t('EXPIRED_CODE') };
  if (result.reason) return { error: t(result.reason) };
  return { url: result.url };
}

/** Either a restored URL or the reason there is none. Both kinds can be expired. */
type DecodeDetails = { expired: boolean } & (
  { url: string; reason?: undefined } | { reason: MessageKey; url?: undefined }
);

/**
 * Decodes a code only when the numbers encode back to that same code.
 *
 * Sqids reads numbers from almost any string in its alphabet, so without this
 * check most mistyped codes restore the address of another post. `encode` throws
 * beyond the safe-integer range, so that range is checked first.
 */
function decodeCanonical(encoder: Sqids, code: string): number[] | undefined {
  const numbers = encoder.decode(code);
  return numbers.every(Number.isSafeInteger) && encoder.encode(numbers) === code
    ? numbers
    : undefined;
}

/** Reads the numbers of a code this app can have issued, or undefined for any other string. */
function decodeNumbers(code: string): number[] | undefined {
  const numbers = decodeCanonical(sqids, code);
  const current = numbers?.length === 4 || numbers?.length === 5 ? numbers : undefined;
  if (current && siteMapReverse.has(current[0])) return current;

  // A legacy code can also round-trip with the current alphabet but name an unknown site.
  const first = decodeCanonical(firstSqids, code);
  if (first?.length === 4 && (!current || siteMapReverse.has(first[0]))) return first;
  return current;
}

function decodeDetails(code: string, now: number): DecodeDetails {
  const arr = decodeNumbers(code);
  if (!arr) {
    return { reason: 'INVALID_CODE_FORMAT', expired: false };
  }

  const [siteNum, key, bbsNo, nttNo, expiryEpochDay] = arr;

  const expired = arr.length === 5 && toKstEpochDay(now) > expiryEpochDay;

  const site = siteMapReverse.get(siteNum);
  if (!site) {
    return { reason: 'UNKNOWN_SITE_CODE', expired };
  }

  const url = new URL(`https://www.knue.ac.kr/${site}/selectBbsNttView.do`);
  url.search = new URLSearchParams({
    key: String(key),
    bbsNo: String(bbsNo),
    nttNo: String(nttNo),
  }).toString();

  return { url: url.toString(), expired };
}

export interface InspectionResult {
  status: 'valid' | 'expired' | 'invalid' | 'mismatch';
  url?: string;
  reason: MessageKey;
}

/** Restore and compare a link locally without navigation or network effects. */
export function inspectShortUrl(
  input: string,
  expected?: string,
  now: number = Date.now()
): InspectionResult {
  const code = parseInspectionUrl(input);
  if (!code) return { status: 'invalid', reason: 'INSPECT_URL_ERROR' };
  const result = decodeDetails(code, now);
  if (result.reason) return { status: 'invalid', reason: result.reason };
  const mismatch = Boolean(expected?.trim() && !matchesExpectedUrl(result.url, expected));
  if (result.expired) {
    return {
      status: 'expired',
      url: result.url,
      reason: mismatch ? 'INSPECT_EXPIRED_MISMATCH' : 'EXPIRED_CODE',
    };
  }
  if (mismatch) {
    return { status: 'mismatch', url: result.url, reason: 'INSPECT_MISMATCH_REASON' };
  }
  return { status: 'valid', url: result.url, reason: 'INSPECT_VALID' };
}
