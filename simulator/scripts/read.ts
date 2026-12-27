// Reads the files that people put into references/: Medicare's cost reports, one CSV a year, and the
// Excel tables behind RAND's studies of hospital prices.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import ExcelJS from 'exceljs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPORTS = join(ROOT, 'references', 'cms_hospital_cost_reports');

export const STATES: ReadonlySet<string> = new Set(
  (
    'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH ' +
    'NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'
  ).split(' '),
);
/** Who owns a hospital, from the column "Type of Control": nonprofit, for-profit or government. */
export const ownerOf = (control: number): 'n' | 'f' | 'g' =>
  control <= 2 ? 'n' : control <= 6 ? 'f' : 'g';

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  const row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i]!;
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      row.push(cell.trim());
      cell = '';
      if (c === '\n') rows.push(row.splice(0));
    } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) rows.push([...row, cell.trim()]);
  return rows;
}

/** One hospital's report. Columns go by the names they have in the file. */
export interface CostReport {
  text: (column: string) => string;
  /** 0 where the hospital left it out. */
  count: (column: string) => number;
}

/** All reports of a year, as filed. */
export function readCostReports(year: number): CostReport[] {
  const file = readFileSync(join(REPORTS, String(year), `CostReport_${year}_Final.csv`), 'latin1');
  const [head, ...rows] = parseCsv(file.replace(/^\u00ef\u00bb\u00bf/, ''));
  const column = new Map(head!.map((h, k) => [h, k]));
  return rows
    .filter((r) => r.length === head!.length)
    .map((r) => {
      const text = (name: string): string => {
        const k = column.get(name);
        if (k === undefined) throw new Error(`no column "${name}" in ${year}`);
        return r[k]!;
      };
      return { text, count: (name) => Number(text(name).replace(/[$,]/g, '')) || 0 };
    });
}

/** Where two reports cover the same days, the longer one counts, or else the later one. */
export function withoutOverlap<T extends { from: number; to: number }>(
  reports: readonly T[],
  numberOf: (r: T) => number,
): T[] {
  const kept: T[] = [];
  const length = (r: T): number => r.to - r.from;
  for (const r of [...reports].sort((a, b) => length(b) - length(a) || numberOf(b) - numberOf(a)))
    if (!kept.some((k) => r.from <= k.to - 5 && r.to >= k.from + 5)) kept.push(r);
  return kept.sort((a, b) => a.from - b.from);
}

export type Row = Record<string, string>;

const wordsOf = (cell: ExcelJS.Cell): string => {
  const { text } = cell as { text: unknown };
  const { richText } = (text ?? {}) as { richText?: { text: string }[] };
  return (richText ? richText.map((x) => x.text).join('') : String(text ?? ''))
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Opens a workbook. The result reads one table of it by column title, given the start of the
 * sheet's name and the title of the first column. Cells that are blank or say NA are left out.
 */
export async function openBook(path: string): Promise<(title: string, first: string) => Row[]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(path);
  return (title, first) => {
    const sheet = book.worksheets.find((s) => s.name.startsWith(title));
    if (!sheet) throw new Error(`${title} is missing in ${path}`);
    let names: string[] | undefined;
    const rows: Row[] = [];
    sheet.eachRow((row) => {
      const cells = Array.from({ length: row.cellCount }, (_, k) => wordsOf(row.getCell(k + 1)));
      if (!names) {
        if (cells[0] === first) names = cells;
        return;
      }
      const filled = cells.map((x, k) => [names![k]!, x]).filter(([, x]) => x && x !== 'NA');
      if (cells[0]) rows.push(Object.fromEntries(filled) as Row);
    });
    if (!names) throw new Error(`${title} has no column "${first}"`);
    return rows;
  };
}
