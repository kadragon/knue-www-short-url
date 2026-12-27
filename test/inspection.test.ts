import Sqids from 'sqids';
import { describe, it, expect, beforeEach } from 'vitest';
import { encodeURL, decodeURL, inspectShortUrl } from '../src/urlEncoder';
import { setLocale } from '../src/i18n';
import { formatProblemRows, inspectBatch } from '../src/inspectionBatch';
const now = Date.parse('2026-10-22T03:00:00Z');
const params = { site: 'www', key: 1, bbsNo: 2, nttNo: 3 };
const code = encodeURL(params, now).code!;
const short = `https://www.knue.ac.kr/s/?${code}`;
const original = decodeURL(code, now).url!;
describe('short URL inspection', () => {
  beforeEach(() => setLocale('ko'));
  it('preserves source lines and inspects rows around a column error at the same instant', () => {
    const timed = encodeURL({ ...params, expDays: 1 }, now).code!;
    const link = `https://www.knue.ac.kr/s/?${timed}`;
    const text = ` ${link} \t ${original} \r\n  \r\nbad\tvalue\textra\n${link}`;
    const midnight = Date.parse('2026-10-24T00:00:00+09:00');
    expect(inspectBatch(text, midnight - 1)).toMatchObject([
      { line: 1, input: link, expected: original, status: 'valid' },
      {
        line: 3,
        input: 'bad',
        expected: 'value',
        status: 'invalid',
        reason: 'INSPECT_COLUMNS_ERROR',
      },
      { line: 4, input: link, status: 'valid' },
    ]);
    expect(inspectBatch(text, midnight).map((row) => row.status)).toEqual([
      'expired',
      'invalid',
      'expired',
    ]);
  });
  it('formats only the problem rows, in the active locale', () => {
    const rows = inspectBatch(`${short}\n\nbad\t${original}`, now);
    expect(formatProblemRows(rows)).toBe(
      `3\tbad\t${original}\t형식 오류\thttps://www.knue.ac.kr/s/?코드 형식의 단축 URL을 입력하세요.`
    );
    setLocale('en');
    expect(formatProblemRows(rows)).toContain('\tInvalid format\t');
    expect(formatProblemRows(rows.slice(0, 1))).toBe('');
  });
  it('classifies valid, expired, invalid and mismatched links without losing restored URLs', () => {
    expect(inspectShortUrl(short, undefined, now)).toMatchObject({
      status: 'valid',
      url: original,
    });
    const expired = encodeURL({ ...params, expDays: 1 }, now - 3 * 86400000).code!;
    expect(inspectShortUrl(`https://www.knue.ac.kr/s/?${expired}`, undefined, now)).toMatchObject({
      status: 'expired',
      url: original,
    });
    expect(inspectShortUrl('bad', undefined, now).status).toBe('invalid');
    expect(inspectShortUrl(short, original.replace('nttNo=3', 'nttNo=4'), now).status).toBe(
      'mismatch'
    );
  });
  it('accepts a code issued with the first configuration but not a mistyped one', () => {
    const link = 'https://www.knue.ac.kr/s/?RgerNuT8';
    expect(inspectShortUrl(link, original, now)).toMatchObject({ status: 'valid', url: original });
    for (const mistyped of [link.replace(/8$/, '9'), short.replace(/u$/, '8')]) {
      expect(inspectShortUrl(mistyped, undefined, now)).toEqual({
        status: 'invalid',
        reason: 'INVALID_CODE_FORMAT',
      });
    }
  });
  it('compares the full original URL regardless of query order', () => {
    expect(
      inspectShortUrl(
        short,
        'https://www.knue.ac.kr/www/selectBbsNttView.do?nttNo=3&key=1&bbsNo=2',
        now
      ).status
    ).toBe('valid');
    for (const expected of [
      original + '&key=1',
      original + '&page=2',
      original + '#comments',
      original.replace('www.knue.ac.kr', 'evil.test'),
      'bad',
    ]) {
      expect(inspectShortUrl(short, expected, now).status).toBe('mismatch');
    }
  });
  it.each([
    'http://www.knue.ac.kr/s/?CODE',
    'https://evil.test/s/?CODE',
    'https://www.knue.ac.kr/?CODE',
    'https://www.knue.ac.kr/s/?',
    'https://www.knue.ac.kr/s/?CODE#fragment',
    'https://user@www.knue.ac.kr/s/?CODE',
    'https://www.knue.ac.kr/s/?CODE&x=1',
    'https://www.knue.ac.kr/s/?%41',
    'https://www.knue.ac.kr/s/?' + 'a'.repeat(51),
  ])('rejects malformed input %s', (input) => {
    expect(inspectShortUrl(input.replace('CODE', code), undefined, now).status).toBe('invalid');
  });
  it.each([
    [50, 'INVALID_CODE_FORMAT'],
    [51, 'INSPECT_URL_ERROR'],
  ])('reports a %i-character code of no valid shape as %s', (length, reason) => {
    expect(
      inspectShortUrl(`https://www.knue.ac.kr/s/?${'a'.repeat(length)}`, undefined, now)
    ).toEqual({ status: 'invalid', reason });
  });
  it('rejects invalid code shapes and unknown expired sites before labeling expiry', () => {
    const sqids = new Sqids({
      alphabet: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~',
      minLength: 3,
      blocklist: new Set(['admin', 'www', 'api']),
    });
    for (const numbers of [
      [999999, 1, 2, 3, 1],
      [1, 2],
      [1, 2, 3, 4, 5, 6],
    ]) {
      const invalid = sqids.encode(numbers);
      expect(inspectShortUrl(`https://www.knue.ac.kr/s/?${invalid}`, undefined, now).status).toBe(
        'invalid'
      );
    }
  });
  it('classifies codes decoding beyond safe integer limits without throwing', () => {
    expect(
      inspectShortUrl(`https://www.knue.ac.kr/s/?${'a'.repeat(20)}`, undefined, now)
    ).toMatchObject({ status: 'invalid' });
  });
  it('retains both expiry and original mismatch in its reason', () => {
    const expired = encodeURL({ ...params, expDays: 1 }, now - 3 * 86400000).code!;
    expect(
      inspectShortUrl(
        `https://www.knue.ac.kr/s/?${expired}`,
        original.replace('nttNo=3', 'nttNo=4'),
        now
      )
    ).toMatchObject({ status: 'expired', url: original, reason: 'INSPECT_EXPIRED_MISMATCH' });
  });
  it.each(['https:', 'https:/'])('rejects an incomplete expected URL prefix %s', (prefix) => {
    const expected = original.replace('https://', prefix);
    expect(inspectShortUrl(short, expected, now).status).toBe('mismatch');
  });
  it.each([
    original.replace('https://', 'https:///'),
    original.replace('/www/', '\\www\\'),
    original.replace('/www/', '/grad/../www/'),
  ])('flags an expected URL that requires path repair: %s', (expected) => {
    const rows = inspectBatch(`${short}\t${expected}`, now);
    expect(rows[0]).toMatchObject({ status: 'mismatch', url: original });
    expect(formatProblemRows(rows)).toContain(expected);
  });
  it.each(['@www.knue.ac.kr', ':@www.knue.ac.kr', 'www.knue.ac.kr:'])(
    'rejects empty user information or port in the expected authority %s',
    (authority) => {
      const expected = original.replace('www.knue.ac.kr', authority);
      expect(inspectShortUrl(short, expected, now).status).toBe('mismatch');
    }
  );
  it.each(['HTTPS://WWW.KNUE.AC.KR', 'https://www.knue.ac.kr:443'])(
    'accepts equivalent parsed origins %s',
    (origin) => {
      expect(
        inspectShortUrl(short, original.replace('https://www.knue.ac.kr', origin), now).status
      ).toBe('valid');
    }
  );
  it('remains valid throughout its KST expiry date', () => {
    const exp = encodeURL({ ...params, expDays: 1 }, now).code!;
    const input = `https://www.knue.ac.kr/s/?${exp}`;
    expect(inspectShortUrl(input, undefined, Date.parse('2026-10-23T14:59:59Z')).status).toBe(
      'valid'
    );
    expect(inspectShortUrl(input, undefined, Date.parse('2026-10-23T15:00:00Z')).status).toBe(
      'expired'
    );
  });
});
