// GENERATED FROM SPEC-ui-handlers

import {
  formatProblemRows,
  inspectBatch,
  statusLabel,
  type InspectionRow,
} from './inspectionBatch';
import { logError } from './errorLogger';
import { t, type MessageKey } from './i18n';

type ClipboardOutcome = 'CLIPBOARD_COPIED' | 'CLIPBOARD_NOT_SUPPORTED' | 'CLIPBOARD_COPY_FAILED';

/**
 * Writes text to the clipboard and reports the outcome once, as a message key.
 *
 * Callers choose how to show it. An unsupported clipboard is reported
 * synchronously; `error` is the cause of a failed write.
 */
async function writeClipboard(
  text: string,
  report: (outcome: ClipboardOutcome, error?: unknown) => void
): Promise<void> {
  let outcome: ClipboardOutcome = 'CLIPBOARD_NOT_SUPPORTED';
  let cause: unknown;
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      outcome = 'CLIPBOARD_COPIED';
    }
  } catch (error) {
    outcome = 'CLIPBOARD_COPY_FAILED';
    cause = error;
  }
  report(outcome, cause);
}

/**
 * Encodes the given URL as a QR code and renders it on a Canvas.
 *
 * QR generation is asynchronous and returns a Promise.
 * The qrcode library is lazy-loaded through a dynamic import into a separate chunk.
 * Generation failures are logged with logError, but the Promise resolves so the
 * UI is not blocked because the QR code is optional.
 *
 * @param canvas - Canvas element on which to render the QR code.
 * @param url - URL to encode as a QR code (short URL).
 * @returns Resolves after QR rendering succeeds or fails (never throws).
 *
 * @example
 * const canvas = document.getElementById('qrCanvas');
 * await handleGenerateQRCode(canvas, 'https://knue.url.kr/?abc123');
 * // QR code rendered on the Canvas.
 */
export async function handleGenerateQRCode(canvas: HTMLCanvasElement, url: string): Promise<void> {
  try {
    const { default: QRCode } = await import('qrcode');
    await new Promise<void>((resolve) => {
      QRCode.toCanvas(canvas, url, { width: 300 }, (error: Error | null | undefined) => {
        if (error) logError('QRCode', error);
        resolve(); // Resolve regardless of whether an error occurred.
      });
    });
  } catch (error) {
    // Swallow dynamic chunk loading failures (network, stale deployment, and so on)
    // to preserve the always-resolve contract. QR is optional, so do not propagate
    // an unhandled rejection to the fire-and-forget caller.
    logError('QRCode', error);
  }
}

/**
 * Creates a click handler that copies a short URL to the clipboard.
 *
 * The handler prevents the default action (following the link) and reports the
 * outcome with alert(). It logs a failed copy and never throws.
 *
 * @param url - URL to copy on click (short URL).
 *
 * @example
 * link.addEventListener('click', createCopyClickHandler('https://knue.url.kr/?abc123'));
 */
export function createCopyClickHandler(url: string) {
  return async (event: Event) => {
    event.preventDefault();
    await writeClipboard(url, (outcome, error) => {
      if (outcome === 'CLIPBOARD_COPY_FAILED') logError('Clipboard', error);
      alert(t(outcome));
    });
  };
}

// Ephemeral state only: locale changes preserve the current draft and results.
let inspectionInput = '';
let inspectionRows: InspectionRow[] = [];
let inspectionFeedback: MessageKey | undefined;

/** Render a local-only inspection form. All pasted content is rendered as text. */
export function renderInspection(root: HTMLElement): void {
  root.replaceChildren();
  const section = document.createElement('section');
  section.className = 'inspection';
  const heading = document.createElement('h1');
  heading.textContent = t('INSPECT_TITLE');
  const help = document.createElement('p');
  help.id = 'inspect-help';
  help.textContent = t('INSPECT_HELP');
  const notice = document.createElement('p');
  notice.className = 'inspection-notice';
  notice.textContent = t('INSPECT_NOTICE');
  const label = document.createElement('label');
  label.htmlFor = 'inspect-input';
  label.textContent = t('INSPECT_INPUT');
  const textarea = document.createElement('textarea');
  textarea.id = 'inspect-input';
  textarea.rows = 7;
  textarea.spellcheck = false;
  textarea.setAttribute('aria-describedby', help.id);
  textarea.value = inspectionInput;
  const run = document.createElement('button');
  run.id = 'inspect-run';
  run.type = 'button';
  run.textContent = t('INSPECT_RUN');
  const copy = document.createElement('button');
  copy.id = 'inspect-copy';
  copy.type = 'button';
  copy.textContent = t('INSPECT_COPY');
  copy.disabled = !formatProblemRows(inspectionRows);
  const feedback = document.createElement('p');
  feedback.setAttribute('role', 'status');
  feedback.textContent = inspectionFeedback
    ? t(inspectionFeedback)
    : inspectionRows.length
      ? t('INSPECT_DONE', String(inspectionRows.length))
      : '';
  const tableRegion = document.createElement('div');
  tableRegion.className = 'inspection-table';
  tableRegion.tabIndex = 0;
  tableRegion.setAttribute('role', 'region');
  tableRegion.setAttribute('aria-label', t('INSPECT_TITLE'));
  const table = document.createElement('table');
  const head = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const key of [
    'INSPECT_LINE',
    'INSPECT_INPUT',
    'INSPECT_ORIGINAL',
    'INSPECT_STATUS',
    'INSPECT_REASON',
  ] as const) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = t(key);
    headerRow.append(cell);
  }
  head.append(headerRow);
  const body = document.createElement('tbody');
  for (const row of inspectionRows) {
    const tr = document.createElement('tr');
    tr.dataset.status = row.status;
    for (const value of [
      String(row.line),
      row.input,
      row.url ?? '—',
      statusLabel(row),
      t(row.reason),
    ]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      tr.append(cell);
    }
    body.append(tr);
  }
  table.append(head, body);
  if (inspectionRows.length) tableRegion.append(table);
  textarea.addEventListener('input', () => {
    inspectionInput = textarea.value;
    inspectionRows = [];
    inspectionFeedback = undefined;
    tableRegion.replaceChildren();
    feedback.textContent = '';
    copy.disabled = true;
  });
  run.addEventListener('click', () => {
    inspectionInput = textarea.value;
    inspectionRows = inspectBatch(inspectionInput);
    inspectionFeedback = inspectionRows.length ? undefined : 'INSPECT_EMPTY';
    renderInspection(root);
    root.querySelector<HTMLButtonElement>('#inspect-run')?.focus();
  });
  let latestCopy = 0;
  copy.addEventListener('click', async () => {
    const attempt = ++latestCopy;
    const copiedRows = inspectionRows;
    await writeClipboard(formatProblemRows(copiedRows), (outcome) => {
      if (attempt !== latestCopy) return;
      if (inspectionRows !== copiedRows || !root.contains(feedback)) return;
      inspectionFeedback = outcome;
      feedback.textContent = t(outcome);
    });
  });
  section.append(heading, help, notice, label, textarea, run, copy, feedback, tableRegion);
  root.append(section);
}
