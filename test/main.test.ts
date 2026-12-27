import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { parseEncodeQuery, parseRoute } from '../src/validators';
import { setLocale } from '../src/i18n';

// Validator Unit Tests
describe('Validators Module', () => {
  describe('parseRoute', () => {
    it.each([
      ['', { mode: 'default' }],
      ['?', { mode: 'default' }],
      ['?&', { mode: 'default' }],
      ['?fbclid=x', { mode: 'default' }],
      ['?expDays=30', { mode: 'default' }],
      ['?inspect=0', { mode: 'default' }],
      ['?abc', { mode: 'decode', code: 'abc' }],
      ['? abc ', { mode: 'decode', code: 'abc' }],
      ['?abc&fbclid=x', { mode: 'decode', code: 'abc' }],
      ['?abc&site=www', { mode: 'decode', code: 'abc' }],
      ['?site=www', { mode: 'encode' }],
      ['?fbclid=x&nttNo=3', { mode: 'encode' }],
      ['?&key=1', { mode: 'encode' }],
      ['?inspect=1', { mode: 'inspect' }],
      ['?site=www&inspect=1', { mode: 'inspect' }],
      ['?abc&inspect=1', { mode: 'inspect' }],
      ['?abc&inspect=1&inspect=0', { mode: 'inspect' }],
      ['?abc&inspect=0&inspect=1', { mode: 'decode', code: 'abc' }],
    ])('should route %j to %o', (search, route) => {
      expect(parseRoute(search)).toEqual(route);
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
});

// The real encoder runs behind the spies. Force a result only where no real code
// can produce it, such as a URL outside the KNUE domain.
vi.mock('../src/urlEncoder', { spy: true });
vi.mock('qrcode', () => ({
  default: {
    toCanvas: vi.fn(),
  },
}));

import { encodeURL, decodeURL } from '../src/urlEncoder';
import QRCode from 'qrcode';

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

// The code for this query is pinned in test/index.test.ts.
const QUERY = '?site=www&key=1&bbsNo=2&nttNo=3';
const CODE = '2XG-DpMu';
const SHORT_URL = `https://knue.url.kr/?${CODE}`;
const ORIGINAL = 'https://www.knue.ac.kr/www/selectBbsNttView.do?key=1&bbsNo=2&nttNo=3';

describe('main.ts Logic', () => {
  let originalLocation: Location;
  let originalAlert: typeof window.alert;

  beforeEach(() => {
    // Reset mocks and DOM before each test (spies go back to the real encoder)
    vi.resetAllMocks();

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

  afterEach(() => {
    vi.useRealTimers(); // undo setSystemTime
  });

  afterAll(() => {
    // Restore original window properties
    Object.defineProperty(window, 'location', { value: originalLocation });
    window.alert = originalAlert;
    vi.unstubAllGlobals();
  });

  describe('Decode Mode', () => {
    it('should redirect and count the short link under its deployment path', () => {
      window.location.pathname = '/s/';
      window.location.search = `?${CODE}`;

      runOnload();

      expect(window.location.href).toBe(ORIGINAL);
      expect(fetch).toHaveBeenCalledTimes(1);
      const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
      expect(body.payload.url).toBe(`/s/?${CODE}`);
    });

    it('should still redirect if analytics throws before returning a promise', () => {
      window.location.search = `?${CODE}`;
      vi.mocked(fetch).mockImplementationOnce(() => {
        throw new Error('Network unavailable');
      });
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        runOnload();
        expect(window.location.href).toBe(ORIGINAL);
      } finally {
        consoleSpy.mockRestore();
      }
    });

    it.each(['fbclid=IwAR0abc', 'utm_source=x', 'utm_source=x&utm_medium=y'])(
      'should redirect and track only the code when %s is added to the link',
      (extra) => {
        window.location.search = `?${CODE}&${extra}`;

        runOnload();

        expect(window.location.href).toBe(ORIGINAL);
        expect(fetch).toHaveBeenCalledTimes(1);
        const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
        expect(body.payload).toMatchObject({ url: `/?${CODE}`, data: { code: CODE } });
      }
    );

    it('should report an invalid code, not missing parameters, when a parameter is added', () => {
      window.location.search = '?invalidCode&fbclid=IwAR0abc';

      runOnload();

      expect(window.alert).toHaveBeenCalledWith('잘못된 코드입니다.');
      expect(window.location.href).toBe('/');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should show an alert and redirect to home on failed decode, surfacing the decode error', () => {
      window.location.search = '?invalidCode';

      runOnload();

      // decodeResult.error is surfaced verbatim rather than replaced by the
      // generic invalid-address message.
      expect(window.alert).toHaveBeenCalledWith('잘못된 코드입니다.');
      expect(window.location.href).toBe('/');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should reject a mistyped code that decodes to another post without tracking it', () => {
      window.location.pathname = '/s/';
      window.location.search = `?${CODE.replace(/u$/, '8')}`;

      runOnload();

      expect(window.alert).toHaveBeenCalledExactlyOnceWith('잘못된 코드입니다.');
      expect(window.location.href).toBe('/s/');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should report a code over the length limit before any other decode error', () => {
      window.location.pathname = '/s/';
      window.location.search = `?${'a'.repeat(51)}`;

      runOnload();

      expect(window.alert).toHaveBeenCalledExactlyOnceWith('오류: 코드 길이가 너무 깁니다.');
      expect(window.location.href).toBe('/s/');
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

      runOnload();

      expect(window.location.href).toBe('/s/');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should alert the expiry message and skip trackRedirect for an expired code', () => {
      const { code } = encodeURL({ site: 'www', key: 1, bbsNo: 2, nttNo: 3, expDays: 1 }, 0);
      window.location.search = `?${code}`;

      runOnload();

      expect(window.alert).toHaveBeenCalledWith('만료된 코드입니다.');
      expect(window.location.href).toBe('/');
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('Encode Mode', () => {
    it('should display the shortened URL and QR code on successful encode', async () => {
      window.location.search = QUERY;

      runOnload();
      await flushPromises(); // wait for the lazily imported qrcode module

      const resultDiv = document.getElementById('result');
      const link = resultDiv?.querySelector('a');
      const copyInfoDiv = document.getElementById('copy-info');
      const qrCanvas = document.getElementById('qrCanvas');

      expect(link).not.toBeNull();
      expect(link?.href).toBe(SHORT_URL);
      expect(link?.textContent).toBe(`knue.url.kr/?${CODE}`); // Protocol removed for display
      expect(copyInfoDiv?.textContent).toBe('(주소를 클릭하면 클립보드에 복사됩니다.)');
      expect(QRCode.toCanvas).toHaveBeenCalledWith(
        qrCanvas,
        SHORT_URL,
        expect.any(Object),
        expect.any(Function)
      );
    });

    it('should display an error message on failed encode', () => {
      window.location.search = '?site=invalid&key=1&bbsNo=2&nttNo=3';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('오류: 지원하지 않는 사이트입니다: invalid');
      expect(QRCode.toCanvas).not.toHaveBeenCalled();
    });

    it('should display an error when required parameters are missing', () => {
      window.location.search = '?site=www&key=1&bbsNo=2';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('오류: 필수 파라미터가 누락되었거나 잘못되었습니다.');
      expect(QRCode.toCanvas).not.toHaveBeenCalled();
    });

    it.each(['site=www', 'key=1', 'bbsNo=2', 'nttNo=3', 'site=www&key=1', 'fbclid=x&site=www'])(
      'should report missing parameters for the incomplete encode query %s',
      (query) => {
        window.location.search = `?${query}`;

        runOnload();

        expect(document.getElementById('result')?.innerText).toBe(
          '오류: 필수 파라미터가 누락되었거나 잘못되었습니다.'
        );
      }
    );

    it('should display an error when parameters are out of valid range', () => {
      window.location.search = '?site=www&key=9999999999&bbsNo=2&nttNo=3';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('오류: 파라미터 값이 유효 범위를 벗어났습니다.');
      expect(QRCode.toCanvas).not.toHaveBeenCalled();
    });

    it.each([
      ['ko', '유효기간:', [2026, 6, 15]],
      ['en', 'Expires on:', [6, 15, 2026]],
    ] as const)('shows the %s expiry date, 30 KST days ahead', async (locale, prefix, date) => {
      setLocale(locale);
      window.location.search = `${QUERY}&expDays=30`;
      vi.setSystemTime(new Date('2026-05-16T00:30:00+09:00'));

      runOnload();
      await flushPromises();

      // Compare the date parts only: the ko separators come from ICU data and
      // differ between Node versions.
      const label = document.getElementById('result')?.lastElementChild?.textContent;
      expect(label).toContain(prefix);
      expect(label?.match(/\d+/g)?.map(Number)).toEqual(date);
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
      expect(encodeURL).not.toHaveBeenCalled();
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
      expect(encodeURL).not.toHaveBeenCalled();
    });

    it.each(['key=12abc&bbsNo=2&nttNo=3', 'key=1&bbsNo=3.5&nttNo=3', 'key=1&bbsNo=2&nttNo=3x'])(
      'should show an error and issue no link for the malformed query %s',
      (query) => {
        window.location.search = `?site=www&${query}`;

        runOnload();

        const resultDiv = document.getElementById('result');
        expect(resultDiv?.innerText).toBe('오류: 필수 파라미터가 누락되었거나 잘못되었습니다.');
        expect(resultDiv?.querySelector('a')).toBeNull();
        expect(encodeURL).not.toHaveBeenCalled();
        expect(QRCode.toCanvas).not.toHaveBeenCalled();
      }
    );

    it('should encode the trimmed, last value of each repeated parameter', () => {
      window.location.search =
        '?site=grad&site=%20www%20&key=9&key=%201%20&bbsNo=2&nttNo=3&expDays=5&expDays=%2030%20';
      const now = Date.parse('2026-05-16T12:00:00+09:00');
      vi.setSystemTime(now);
      const { code } = encodeURL({ site: 'www', key: 1, bbsNo: 2, nttNo: 3, expDays: 30 }, now);

      runOnload();

      expect(document.querySelector('a')?.href).toBe(`https://knue.url.kr/?${code}`);
    });

    it('should copy the full short link including the deployment path', async () => {
      window.location.pathname = '/s/';
      window.location.search = QUERY;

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

      // The click copies the link instead of following it.
      expect(link.dispatchEvent(new MouseEvent('click', { cancelable: true }))).toBe(false);

      const deployedUrl = `https://knue.url.kr/s/?${CODE}`;
      expect(link.getAttribute('href')).toBe(deployedUrl);
      expect(mockClipboard.writeText).toHaveBeenCalledWith(deployedUrl);
      await flushPromises();
      expect(window.alert).toHaveBeenCalledExactlyOnceWith('클립보드에 복사되었습니다.');
    });

    it('should alert and log a clipboard write failure', async () => {
      window.location.search = QUERY;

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
      window.location.search = QUERY;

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
      window.location.search = QUERY;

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

    it.each(['fbclid=IwAR0abc', 'utm_source=x', 'utm_source=x&utm_medium=y'])(
      'should show the same page as no query when only %s is added',
      (extra) => {
        const resultDiv = document.getElementById('result') as HTMLDivElement;
        window.location.search = '';
        runOnload();
        const startPage = { text: resultDiv.innerText, html: resultDiv.innerHTML };
        expect(resultDiv.querySelector('a')?.getAttribute('href')).toBe('?inspect=1');

        window.location.search = `?${extra}`;
        runOnload();

        expect({ text: resultDiv.innerText, html: resultDiv.innerHTML }).toEqual(startPage);
      }
    );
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
      window.location.search = '?site=invalid&key=1&bbsNo=2&nttNo=3';

      runOnload();

      const resultDiv = document.getElementById('result');
      expect(resultDiv?.innerText).toBe('Error: Unsupported site: invalid');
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
      window.location.search = QUERY;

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
      window.location.search = `${QUERY}&expDays=1`;
      const resultDiv = document.getElementById('result');
      const toggle = document.getElementById('locale-toggle') as HTMLButtonElement;
      const expiryLabel = () => resultDiv?.lastElementChild?.textContent;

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
    });
  });
});
