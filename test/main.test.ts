import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { validateDecodeCode, parseEncodeQuery, isValidNumber } from '../src/validators';
import { setLocale } from '../src/i18n';

// Validator Unit Tests
describe('Validators Module', () => {
  describe('validateDecodeCode', () => {
    it('should reject empty code', () => {
      const result = validateDecodeCode('');
      expect(result.valid).toBe(false);
      expect(result.error).toBe('잘못된 주소입니다.');
    });

    it('should reject null code', () => {
      const result = validateDecodeCode(null);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('잘못된 주소입니다.');
    });

    it('should reject code exceeding max length', () => {
      const longCode = 'a'.repeat(51);
      const result = validateDecodeCode(longCode);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('오류: 코드 길이가 너무 깁니다.');
    });

    it('should accept valid code', () => {
      const result = validateDecodeCode('validCode123');
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should accept code at max length', () => {
      const maxCode = 'a'.repeat(50);
      const result = validateDecodeCode(maxCode);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });
  });

  describe('parseEncodeQuery', () => {
    const base = { site: 'www', key: '1', bbsNo: '2', nttNo: '3' };
    const parse = (overrides: Record<string, string> = {}) =>
      parseEncodeQuery(`?${new URLSearchParams({ ...base, ...overrides })}`);

    const MISSING = '오류: 필수 파라미터가 누락되었거나 잘못되었습니다.';
    const RANGE = '오류: 파라미터 값이 유효 범위를 벗어났습니다.';
    const EXPIRY = '오류: 유효기간은 1일에서 3650일 사이여야 합니다.';

    it('should parse a valid query without an expiry', () => {
      expect(parse()).toEqual({
        valid: true,
        request: { site: 'www', key: 1, bbsNo: 2, nttNo: 3, expDays: undefined },
      });
    });

    it('should trim values and use the last one of a repeated parameter', () => {
      expect(
        parseEncodeQuery('?site=grad&site=%20www%20&key=9&key=%201%20&bbsNo=2&nttNo=3')
      ).toMatchObject({ valid: true, request: { site: 'www', key: 1 } });
    });

    it.each(['site', 'key', 'bbsNo', 'nttNo'])('should reject a missing %s', (name) => {
      const params = new URLSearchParams(base);
      params.delete(name);
      expect(parseEncodeQuery(`?${params}`)).toEqual({ valid: false, error: MISSING });
    });

    it.each([
      ['a blank site', { site: '  ' }],
      ['a non-numeric key', { key: 'abc' }],
      ['a non-numeric bbsNo', { bbsNo: 'abc' }],
      ['a non-numeric nttNo', { nttNo: '' }],
      ['a key that overflows to Infinity', { key: '9'.repeat(400) }],
      ['a key with trailing letters', { key: '12abc' }],
      ['a fractional key', { key: '3.5' }],
      ['a bbsNo in exponent notation', { bbsNo: '1e5' }],
      ['an nttNo with an inner space', { nttNo: '1 2' }],
      ['a negative zero key', { key: '-0' }],
    ])('should reject %s', (_case, overrides) => {
      expect(parse(overrides)).toEqual({ valid: false, error: MISSING });
    });

    it.each([
      ['key', '9999999999'],
      ['bbsNo', '-1'],
      ['bbsNo', '-05'],
      ['nttNo', '1000000000'],
    ])('should reject %s=%s as out of range', (name, value) => {
      expect(parse({ [name]: value })).toEqual({ valid: false, error: RANGE });
    });

    it.each([0, 999999999])('should accept the numeric boundary %i', (n) => {
      expect(parse({ key: `${n}`, bbsNo: `${n}`, nttNo: `${n}` })).toMatchObject({
        valid: true,
        request: { key: n, bbsNo: n, nttNo: n },
      });
    });

    it.each([
      ['007', 7],
      [' 12345 ', 12345],
      ['\t42\n', 42],
    ])('should accept the digits-only value %j', (value, n) => {
      expect(parse({ key: value, bbsNo: value, nttNo: value })).toMatchObject({
        valid: true,
        request: { key: n, bbsNo: n, nttNo: n },
      });
    });

    it.each(['', '   '])('should treat a blank expDays (%j) as no expiry', (expDays) => {
      expect(parse({ expDays })).toMatchObject({ valid: true, request: { expDays: undefined } });
    });

    it.each([
      ['1', 1],
      [' 30 ', 30],
      ['3650', 3650],
    ])('should accept expDays=%j', (expDays, days) => {
      expect(parse({ expDays })).toMatchObject({ valid: true, request: { expDays: days } });
    });

    it.each(['0', '-1', '3651', '99999', '3.5', '30abc', 'foo', 'Infinity', '9'.repeat(400)])(
      'should reject expDays=%s instead of issuing a permanent link',
      (expDays) => {
        expect(parse({ expDays })).toEqual({ valid: false, error: EXPIRY });
      }
    );

    it('should report missing parameters before range, and range before expiry', () => {
      expect(parse({ site: '', key: '-1', expDays: 'foo' })).toEqual({
        valid: false,
        error: MISSING,
      });
      expect(parse({ key: '-1', expDays: 'foo' })).toEqual({ valid: false, error: RANGE });
    });
  });

  describe('isValidNumber', () => {
    it('should return true for valid numbers', () => {
      expect(isValidNumber(123)).toBe(true);
      expect(isValidNumber(0)).toBe(true);
      expect(isValidNumber(-1)).toBe(true);
      expect(isValidNumber(3.14)).toBe(true);
    });

    it('should return false for NaN', () => {
      expect(isValidNumber(NaN)).toBe(false);
    });

    it('should return false for Infinity', () => {
      expect(isValidNumber(Infinity)).toBe(false);
      expect(isValidNumber(-Infinity)).toBe(false);
    });

    it('should return false for non-numbers', () => {
      expect(isValidNumber('123')).toBe(false);
      expect(isValidNumber(null)).toBe(false);
      expect(isValidNumber(undefined)).toBe(false);
      expect(isValidNumber({})).toBe(false);
    });
  });
});

// Mock dependencies
vi.mock('../src/urlEncoder', async (importOriginal) => {
  // `kstEpochDayToDate` is pure (no DOM/network side effects), so keep the
  // real implementation; only encodeURL/decodeURL need per-test mocking.
  const actual = await importOriginal<typeof import('../src/urlEncoder')>();
  return {
    ...actual,
    encodeURL: vi.fn(),
    decodeURL: vi.fn(),
  };
});
vi.mock('qrcode', () => ({
  default: {
    toCanvas: vi.fn(),
  },
}));

// Import the mocked functions
import { encodeURL, decodeURL } from '../src/urlEncoder';
import QRCode from 'qrcode';

// Type the mocked functions
const mockedEncodeURL = vi.mocked(encodeURL);
const mockedDecodeURL = vi.mocked(decodeURL);
const mockedQRCodeToCanvas = vi.mocked(QRCode.toCanvas);

// Import app.ts AFTER mocks are set up
import '../src/app';

// Flush pending microtasks/macrotasks. `handleGenerateQRCode` now awaits a
// dynamic `import('qrcode')` before calling `toCanvas`, and `window.onload`
// invokes it fire-and-forget, so QR assertions must wait a tick.
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));
const runOnload = (): void => {
  const handler = window.onload;
  if (!handler) {
    throw new Error('window.onload was not registered by app.ts');
  }
  handler.call(window, new Event('load'));
};

describe('main.ts Logic', () => {
  let originalLocation: Location;
  let originalAlert: typeof window.alert;

  beforeEach(() => {
    // Reset mocks and DOM before each test
    vi.clearAllMocks();

    // Mock window.location and alert
    originalLocation = window.location;
    originalAlert = window.alert;
    Object.defineProperty(window, 'location', {
      writable: true,
      value: {
        href: '',
        search: '',
        origin: 'https://knue.url.kr',
        pathname: '/',
      },
    });
    window.alert = vi.fn();

    // Fix navigator.language to Korean and clear any persisted locale so
    // `initLocale()` (called by `window.onload`) always resolves to 'ko'
    // unless a test explicitly opts into English.
    Object.defineProperty(navigator, 'language', {
      value: 'ko-KR',
      configurable: true,
    });
    localStorage.clear();

    // Mock fetch so decode-mode's analytics ping never hits the network.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));

    // Set up DOM structure similar to index.html
    document.body.innerHTML = `
      <div id="container">
        <button id="locale-toggle" type="button"></button>
        <div id="result"></div>
        <div id="copy-info"></div>
        <canvas id="qrCanvas"></canvas>
      </div>
    `;
  });

  afterAll(() => {
    // Restore original window properties
    Object.defineProperty(window, 'location', { value: originalLocation });
    window.alert = originalAlert;
    vi.unstubAllGlobals();
  });

  describe('Decode Mode', () => {
    it('should redirect to the decoded URL on successful decode', () => {
      window.location.search = '?validCode';
      mockedDecodeURL.mockReturnValue({ url: 'https://www.knue.ac.kr/decoded' });

      runOnload();

      expect(mockedDecodeURL).toHaveBeenCalledWith('validCode');
      expect(window.location.href).toBe('https://www.knue.ac.kr/decoded');
      // Analytics ping fires once for a successful (KNUE-valid) decode.
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('should show an alert and redirect to home on failed decode, surfacing the decode error', () => {
      window.location.search = '?invalidCode';
      mockedDecodeURL.mockReturnValue({ error: 'Invalid code' });

      runOnload();

      // decodeResult.error is surfaced verbatim (e.g. so an expired code
      // shows the expiry message rather than the generic invalid-code one).
      expect(window.alert).toHaveBeenCalledWith('Invalid code');
      expect(window.location.href).toBe('/');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should fall back to the generic invalid-code message when decodeResult.error is absent', () => {
      window.location.search = '?invalidCode';
      mockedDecodeURL.mockReturnValue({});

      runOnload();

      expect(window.alert).toHaveBeenCalledWith('잘못된 주소입니다.');
      expect(window.location.href).toBe('/');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should reject a truthy non-KNUE decoded URL and stay on the app pathname', () => {
      window.location.pathname = '/s/';
      window.location.search = '?nonKnueCode';
      mockedDecodeURL.mockReturnValue({ url: 'https://evil.example/' });

      runOnload();

      expect(window.alert).toHaveBeenCalledWith('잘못된 주소입니다.');
      expect(window.location.href).toBe('/s/');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should redirect to the app root (not the domain root) on a sub-path deployment', () => {
      // Deployed under `/s/`: a failed decode must stay inside the app.
      window.location.pathname = '/s/';
      window.location.search = '?invalidCode';
      mockedDecodeURL.mockReturnValue({ error: 'Invalid code' });

      runOnload();

      expect(window.location.href).toBe('/s/');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should alert the expiry message and skip trackRedirect for an expired code', () => {
      window.location.search = '?expiredCode';
      mockedDecodeURL.mockReturnValue({ error: '만료된 코드입니다.' });

      runOnload();

      expect(window.alert).toHaveBeenCalledWith('만료된 코드입니다.');
      expect(window.location.href).toBe('/');
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('Encode Mode', () => {
    it('should display the shortened URL and QR code on successful encode', async () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3';
      mockedEncodeURL.mockReturnValue({ code: 'shortCode' });

      runOnload();
      await flushPromises(); // wait for the lazily imported qrcode module

      const resultDiv = document.getElementById('result');
      const link = resultDiv?.querySelector('a');
      const copyInfoDiv = document.getElementById('copy-info');
      const qrCanvas = document.getElementById('qrCanvas');
      const expectedUrl = 'https://knue.url.kr/?shortCode';

      expect(mockedEncodeURL).toHaveBeenCalledWith(
        { site: 'www', key: 1, bbsNo: 2, nttNo: 3 },
        expect.any(Number)
      );
      expect(link).not.toBeNull();
      expect(link?.href).toBe(expectedUrl);
      expect(link?.textContent).toBe('knue.url.kr/?shortCode'); // Protocol removed for display
      expect(copyInfoDiv?.textContent).toBe('(주소를 클릭하면 클립보드에 복사됩니다.)');
      expect(QRCode.toCanvas).toHaveBeenCalledWith(
        qrCanvas,
        expectedUrl,
        expect.any(Object),
        expect.any(Function)
      );
    });

    it('should display an error message on failed encode', () => {
      window.location.search = '?site=invalid&key=1&bbsNo=2&nttNo=3';
      mockedEncodeURL.mockReturnValue({ error: 'Invalid site' });

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('오류: Invalid site');
      expect(QRCode.toCanvas).not.toHaveBeenCalled();
    });

    it('should display an error when required parameters are missing', () => {
      window.location.search = '?site=www&key=1&bbsNo=2';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('오류: 필수 파라미터가 누락되었거나 잘못되었습니다.');
      expect(QRCode.toCanvas).not.toHaveBeenCalled();
    });

    it('should display an error when parameters are out of valid range', () => {
      window.location.search = '?site=www&key=9999999999&bbsNo=2&nttNo=3';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('오류: 파라미터 값이 유효 범위를 벗어났습니다.');
      expect(QRCode.toCanvas).not.toHaveBeenCalled();
    });

    it('should render the expiry date under the short URL when expDays is set', async () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3&expDays=30';
      mockedEncodeURL.mockReturnValue({ code: 'shortCode', expiryEpochDay: 20500 });

      runOnload();
      await flushPromises();

      expect(mockedEncodeURL).toHaveBeenCalledWith(
        { site: 'www', key: 1, bbsNo: 2, nttNo: 3, expDays: 30 },
        expect.any(Number)
      );

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.textContent).toContain('유효기간:');
    });

    it('renders the expiry date from the encoded expiryEpochDay rather than recomputing it from a fresh clock read', async () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3&expDays=30';
      // KST epoch day for 2026-06-15 (see src/urlEncoder.ts `toKstEpochDay`).
      const expiryEpochDay = Math.floor(Date.UTC(2026, 5, 15) / 86_400_000);
      mockedEncodeURL.mockReturnValue({ code: 'shortCode', expiryEpochDay });

      runOnload();
      await flushPromises();

      // The label names 2026-06-15 in Asia/Seoul, independent of the machine's
      // local clock/timezone. Compare the date parts only: the ko separators
      // come from ICU data and differ between Node versions.
      const label = document.getElementById('result')?.lastElementChild?.textContent;
      expect(label).toContain('유효기간:');
      expect(label?.match(/\d+/g)?.map(Number)).toEqual([2026, 6, 15]);
    });

    it('should display an error when expDays is out of the valid range', () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3&expDays=99999';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('오류: 유효기간은 1일에서 3650일 사이여야 합니다.');
      expect(QRCode.toCanvas).not.toHaveBeenCalled();
    });

    it('should reject a malformed expDays instead of silently issuing a permanent link', () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3&expDays=foo';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('오류: 유효기간은 1일에서 3650일 사이여야 합니다.');
      expect(mockedEncodeURL).not.toHaveBeenCalled();
      expect(QRCode.toCanvas).not.toHaveBeenCalled();
    });

    it.each([
      [
        'a missing parameter before an out-of-range one',
        '?site=www&key=9999999999&bbsNo=2',
        '필수',
      ],
      [
        'an out-of-range number before a bad expiry',
        '?site=www&key=-1&bbsNo=2&nttNo=3&expDays=foo',
        '유효 범위',
      ],
    ])('should report %s', (_case, search, message) => {
      window.location.search = search;

      runOnload();

      expect(document.getElementById('result')?.innerText).toContain(message);
      expect(mockedEncodeURL).not.toHaveBeenCalled();
    });

    it.each(['key=12abc&bbsNo=2&nttNo=3', 'key=1&bbsNo=3.5&nttNo=3', 'key=1&bbsNo=2&nttNo=3x'])(
      'should show an error and issue no link for the malformed query %s',
      (query) => {
        window.location.search = `?site=www&${query}`;
        mockedEncodeURL.mockReturnValue({ code: 'shortCode' });

        runOnload();

        const resultDiv = document.getElementById('result');
        expect(resultDiv?.innerText).toBe('오류: 필수 파라미터가 누락되었거나 잘못되었습니다.');
        expect(resultDiv?.querySelector('a')).toBeNull();
        expect(mockedEncodeURL).not.toHaveBeenCalled();
        expect(QRCode.toCanvas).not.toHaveBeenCalled();
      }
    );

    it('should encode the trimmed, last value of each repeated parameter', () => {
      window.location.search =
        '?site=grad&site=%20www%20&key=9&key=%201%20&bbsNo=2&nttNo=3&expDays=5&expDays=%2030%20';
      mockedEncodeURL.mockReturnValue({ code: 'shortCode' });

      runOnload();

      expect(mockedEncodeURL).toHaveBeenCalledWith(
        { site: 'www', key: 1, bbsNo: 2, nttNo: 3, expDays: 30 },
        expect.any(Number)
      );
    });

    it('should copy to clipboard on successful clipboard write', async () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3';
      mockedEncodeURL.mockReturnValue({ code: 'shortCode' });

      const mockClipboard = {
        writeText: vi.fn().mockResolvedValue(undefined),
      };
      Object.defineProperty(navigator, 'clipboard', {
        value: mockClipboard,
        writable: true,
      });

      runOnload();

      const resultDiv = document.getElementById('result');
      const link = resultDiv?.querySelector('a') as HTMLElement;
      const expectedUrl = 'https://knue.url.kr/?shortCode';

      link.click();

      expect(mockClipboard.writeText).toHaveBeenCalledWith(expectedUrl);
      await flushPromises();
      expect(window.alert).toHaveBeenCalledExactlyOnceWith('클립보드에 복사되었습니다.');
    });

    it('should alert and log a clipboard write failure', async () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3';
      mockedEncodeURL.mockReturnValue({ code: 'shortCode' });

      const mockClipboard = {
        writeText: vi.fn().mockRejectedValue(new Error('Clipboard failed')),
      };
      Object.defineProperty(navigator, 'clipboard', {
        value: mockClipboard,
        writable: true,
      });

      runOnload();

      const resultDiv = document.getElementById('result');
      const link = resultDiv?.querySelector('a') as HTMLElement;

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      link.click();
      await flushPromises();

      expect(mockClipboard.writeText).toHaveBeenCalled();
      expect(window.alert).toHaveBeenCalledExactlyOnceWith('클립보드 복사에 실패했습니다.');
      expect(consoleSpy).toHaveBeenCalledWith(
        '[Clipboard]',
        expect.stringContaining('Clipboard failed')
      );

      consoleSpy.mockRestore();
    });

    it('should show alert when clipboard is not available', () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3';
      mockedEncodeURL.mockReturnValue({ code: 'shortCode' });

      Object.defineProperty(navigator, 'clipboard', {
        value: undefined,
        writable: true,
      });

      runOnload();

      const resultDiv = document.getElementById('result');
      const link = resultDiv?.querySelector('a') as HTMLElement;

      link.click();

      expect(window.alert).toHaveBeenCalledWith(
        '자동 복사 기능이 지원되지 않는 환경입니다. 수동으로 복사해주세요.'
      );
    });

    it('should handle QR code generation error', async () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3';
      mockedEncodeURL.mockReturnValue({ code: 'shortCode' });

      mockedQRCodeToCanvas.mockImplementation((_canvas, _url, _options, callback) => {
        callback(new Error('QR code generation failed'));
      });

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      runOnload();
      await flushPromises(); // wait for the lazily imported qrcode module

      // Failure path now logs via the central structured logError('QRCode', ...).
      expect(consoleSpy).toHaveBeenCalledWith(
        '[QRCode]',
        expect.stringContaining('QR code generation failed')
      );

      consoleSpy.mockRestore();
    });
  });

  describe('Default Mode', () => {
    it('should display the default message when no query string is present', () => {
      window.location.search = '';
      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('KNUE 단축 URL 생성기');
    });
  });

  describe('Locale (i18n)', () => {
    afterEach(() => {
      setLocale('ko'); // avoid leaking locale state into unrelated tests
    });

    it('should display English strings when the locale is set to en', () => {
      setLocale('en');
      window.location.search = '';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('KNUE Short URL Generator');
      expect(document.title).toBe('KNUE Short URL');
    });

    it('should show the English encode error message in en locale', () => {
      setLocale('en');
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3';
      mockedEncodeURL.mockReturnValue({ error: 'Invalid site' });

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('Error: Invalid site');
    });

    it('should flip visible strings ko -> en -> ko when the locale toggle is clicked', () => {
      window.location.search = '';
      runOnload();

      const resultDiv = document.getElementById('result');
      const toggle = document.getElementById('locale-toggle') as HTMLButtonElement;

      expect(resultDiv?.innerText).toBe('KNUE 단축 URL 생성기');
      expect(toggle.textContent).toBe('EN');

      toggle.click();

      expect(resultDiv?.innerText).toBe('KNUE Short URL Generator');
      expect(toggle.textContent).toBe('한국어');

      toggle.click();

      expect(resultDiv?.innerText).toBe('KNUE 단축 URL 생성기');
      expect(toggle.textContent).toBe('EN');
    });

    it('should not accumulate duplicate links when toggling locale in encode mode', () => {
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3';
      mockedEncodeURL.mockReturnValue({ code: 'shortCode' });

      runOnload();

      const resultDiv = document.getElementById('result');
      const toggle = document.getElementById('locale-toggle') as HTMLButtonElement;
      expect(resultDiv?.querySelectorAll('a')).toHaveLength(1);

      // Re-rendering on locale toggle must be idempotent — a single <a>, not stacked.
      toggle.click();
      expect(resultDiv?.querySelectorAll('a')).toHaveLength(1);

      toggle.click();
      expect(resultDiv?.querySelectorAll('a')).toHaveLength(1);
    });

    it('should keep the same link, QR code and expiry date when toggling locale after KST midnight', async () => {
      const actual = await vi.importActual<typeof import('../src/urlEncoder')>('../src/urlEncoder');
      mockedEncodeURL.mockImplementation(actual.encodeURL);
      mockedQRCodeToCanvas.mockReset(); // drop the failing QR mock left by an earlier test
      window.location.search = '?site=www&key=1&bbsNo=2&nttNo=3&expDays=1';
      const resultDiv = document.getElementById('result');
      const toggle = document.getElementById('locale-toggle') as HTMLButtonElement;
      const expiryLabel = () => resultDiv?.lastElementChild?.textContent;

      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime(new Date('2026-06-14T23:59:00+09:00'));
        runOnload();
        await flushPromises();
        const href = resultDiv?.querySelector('a')?.href;
        expect(expiryLabel()).toContain('유효기간:');
        expect(expiryLabel()?.match(/\d+/g)?.map(Number)).toEqual([2026, 6, 15]);

        vi.setSystemTime(new Date('2026-06-15T00:01:00+09:00'));
        toggle.click();
        await flushPromises();

        expect(resultDiv?.querySelector('a')?.href).toBe(href);
        expect(mockedQRCodeToCanvas.mock.calls.map(([, url]) => url)).toEqual([href, href]);
        expect(expiryLabel()).toContain('Expires on:');
        expect(expiryLabel()?.match(/\d+/g)?.map(Number)).toEqual([6, 15, 2026]);
      } finally {
        vi.useRealTimers();
        mockedEncodeURL.mockReset();
      }
    });
  });
});
