import { inspectShortUrl, type InspectionResult } from './urlEncoder';

export interface InspectionRow extends InspectionResult {
  line: number;
  input: string;
  expected?: string;
}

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
