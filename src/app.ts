import { encodeURL, decodeURL, formatKstEpochDay } from './urlEncoder';
import { VALIDATION } from './constants';
import { validateDecodeCode, isEncodeQuery, parseEncodeQuery } from './validators';
import { createCopyClickHandler, handleGenerateQRCode, renderInspection } from './uiHandlers';
import { logError } from './errorLogger';
import { t, initLocale, setLocale, getLocale } from './i18n';
import { trackRedirect } from './analytics';

// Global error handling and monitoring
window.addEventListener('error', (event: ErrorEvent) => {
  logError('GlobalError', event.error, {
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
  });
});

window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
  logError('UnhandledRejection', event.reason);
});

/**
 * Initializes the main application logic and routes the current request.
 *
 * The application has three modes:
 * 1. Decode mode: ?<code> -> decode the original URL and redirect.
 * 2. Encode mode: ?site=...&key=...&bbsNo=...&nttNo=... -> create a short URL and QR code.
 * 3. Default mode: / or only unrelated parameters -> display the default message.
 *
 * Parses URL parameters and routes to the appropriate mode.
 * All inputs are validated through functions in validators.ts.
 *
 * @param loadedAt - Page-load time (epoch ms). Encoding uses it instead of the
 *   current time so a locale toggle after KST midnight redraws the same link.
 */
function render(loadedAt: number): void {
  // Update the document title and locale-toggle label for the active locale.
  document.title = t('APP_TITLE');
  const localeToggle = document.getElementById('locale-toggle') as HTMLButtonElement | null;
  if (localeToggle) {
    localeToggle.textContent = t('LOCALE_TOGGLE');
  }

  // Reference DOM elements that must exist when the page loads.
  const search = window.location.search;
  const resultDiv = document.getElementById('result') as HTMLDivElement;
  const qrCanvas = document.getElementById('qrCanvas') as HTMLCanvasElement;
  const copyInfoDiv = document.getElementById('copy-info') as HTMLDivElement;

  // Clear previous output before re-rendering (for example, after a locale toggle).
  // Encode-success mode appends an <a> to resultDiv, so omitting this reset would
  // accumulate duplicate links.
  resultDiv.replaceChildren();
  if (new URLSearchParams(search).get('inspect') === '1') {
    document.getElementById('container')?.classList.add('inspection-container');
    qrCanvas.hidden = true;
    copyInfoDiv.hidden = true;
    renderInspection(resultDiv);
    return;
  }

  /**
   * MODE 1: Decode Mode
   * Format: ?<code> (for example, ?XyZ123).
   * Action: decode the short code to the original URL and redirect.
   *
   * Only the first query segment is read. Other services append parameters to
   * shared links (for example, ?XyZ123&fbclid=...), and those are ignored.
   */
  const code = search.substring(1).split('&')[0].trim();
  if (code && !code.includes('=')) {
    // Validate code length and format through validators.ts.
    const validation = validateDecodeCode(code);
    if (!validation.valid) {
      alert(validation.error);
      // Redirect to the app root (current path), not the domain root, so
      // sub-path deployments like `/s/` keep the user inside the app.
      window.location.href = window.location.pathname;
      return;
    }

    // Decode the code to the original URL through urlEncoder.ts.
    const decodeResult = decodeURL(code);

    // Security: validate the decoded URL belongs to the KNUE domain before redirecting.
    // Redirect to the app root for other domains to prevent domain hijacking.
    if (decodeResult.url && decodeResult.url.startsWith(VALIDATION.KNUE_DOMAIN)) {
      // Best-effort inbound tracking: fire before navigation so the redirect
      // is still counted despite the immediate page unload.
      trackRedirect(code);
      window.location.href = decodeResult.url;
    } else {
      // Surface the specific decode error (e.g. expired code) when present,
      // falling back to the generic invalid-code message otherwise.
      alert(decodeResult.error ?? t('INVALID_CODE'));
      // See above: stay on the app root for sub-path deployments.
      window.location.href = window.location.pathname;
    }
    return;
  }

  /**
   * MODE 2: Encode Mode
   * Format: ?site=<site>&key=<key>&bbsNo=<bbsNo>&nttNo=<nttNo>.
   * Action: encode URL parameters into a short code and generate a QR code.
   *
   * A query with none of these parameters falls through to the default mode.
   */
  if (isEncodeQuery(search)) {
    // Parse and validate the query string through validators.ts.
    const query = parseEncodeQuery(search);
    if (!query.valid) {
      resultDiv.innerText = query.error;
      return;
    }

    // Encode parameters with Sqids to create a short code through urlEncoder.ts.
    const result = encodeURL(query.request, loadedAt);

    // On successful encoding: build the short URL and render its QR code.
    if (result.code) {
      // Build the short URL from the current origin and short code.
      // Example: https://knue.url.kr/?abc123
      const shortUrl = `${window.location.origin}${window.location.pathname}?${result.code}`;

      // Create an <a> element to display the short URL.
      const link = document.createElement('a');
      link.href = shortUrl;
      // Remove the protocol for display (shown as knue.url.kr/?abc123).
      link.textContent = shortUrl.replace(/^https?:\/\//, '');
      resultDiv.appendChild(link);

      // When an expiry is set, show it under the short URL. Render the very
      // expiryEpochDay encodeURL encoded rather than recomputing it from a
      // second Date.now() — near midnight the two clock reads could disagree
      // and the label would name a different day than the code carries.
      if (result.expiryEpochDay !== undefined) {
        const expiryDiv = document.createElement('div');
        expiryDiv.textContent = t('EXPIRES_ON', formatKstEpochDay(result.expiryEpochDay));
        resultDiv.appendChild(expiryDiv);
      }

      // Display the clipboard-copy guidance text.
      copyInfoDiv.textContent = t('COPY_INFO');

      // Register a click handler that copies the URL to the clipboard.
      link.addEventListener('click', createCopyClickHandler(shortUrl));

      // Generate the QR code and render it on the Canvas through uiHandlers.ts.
      handleGenerateQRCode(qrCanvas, shortUrl);
    } else {
      // On encoding failure: display the error message (for example, an unsupported site).
      resultDiv.innerText = t('ERROR_PREFIX') + result.error;
    }
    return; // Encode mode complete.
  }

  /**
   * MODE 3: Default Mode
   * Format: / (no query string, or only parameters added by other services).
   * Action: display the default guidance message.
   */
  resultDiv.innerText = t('DEFAULT_MESSAGE');
  const inspectionLink = document.createElement('a');
  inspectionLink.href = '?inspect=1';
  inspectionLink.className = 'inspection-entry';
  inspectionLink.textContent = t('INSPECT_TITLE');
  resultDiv.append(inspectionLink);
}

/**
 * Connects the click event for the locale-toggle button.
 *
 * Called once from `window.onload`; a click switches the locale and reruns
 * `render()` to update visible strings. It stays outside render() so repeated
 * renders do not register duplicate handlers.
 *
 * @param loadedAt - Page-load time (epoch ms) passed on to `render()`.
 */
function wireLocaleToggle(loadedAt: number): void {
  const localeToggle = document.getElementById('locale-toggle') as HTMLButtonElement | null;
  if (!localeToggle) {
    return;
  }

  localeToggle.textContent = t('LOCALE_TOGGLE');
  localeToggle.addEventListener('click', () => {
    setLocale(getLocale() === 'ko' ? 'en' : 'ko');
    render(loadedAt);
  });
}

window.onload = function () {
  const loadedAt = Date.now();
  initLocale();
  render(loadedAt);
  wireLocaleToggle(loadedAt);
};
