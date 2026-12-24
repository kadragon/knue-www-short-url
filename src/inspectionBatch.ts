import { inspectShortUrl, type InspectionResult } from './urlEncoder';
import { t } from './i18n';

export interface InspectionRow extends InspectionResult {
  line: number;
  input: string;
  expected?: string;
}

const STATUS_MESSAGES = {
  valid: 'INSPECT_VALID',
  expired: 'INSPECT_EXPIRED',
  invalid: 'INSPECT_INVALID',
  mismatch: 'INSPECT_MISMATCH',
} as const;

/** Inspect nonblank rows at one instant, preserving their original line numbers. */
export function inspectBatch(text: string, now: number = Date.now()): InspectionRow[] {
  return text.split(/\r?\n/).flatMap((line, index) => {
    if (!line.trim()) return [];
    const columns = line.split('\t');
    const [input, expected] = columns.map((value) => value.trim());
    const result: InspectionResult =
      columns.length > 2
        ? { status: 'invalid', reason: 'INSPECT_COLUMNS_ERROR' }
        : inspectShortUrl(input, expected, now);
    return [{ ...result, line: index + 1, input, expected }];
  });
}

/** Status name of a row in the active locale. */
export function statusLabel(row: InspectionRow): string {
  return t(STATUS_MESSAGES[row.status]);
}

/**
 * Tab-separated rows that need attention, in the active locale.
 * Empty when every row is valid.
 */
export function formatProblemRows(rows: InspectionRow[]): string {
  return rows
    .filter((row) => row.status !== 'valid')
    .map((row) =>
      [row.line, row.input, row.expected ?? '', statusLabel(row), t(row.reason)].join('\t')
    )
    .join('\n');
}
