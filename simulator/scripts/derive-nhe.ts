// Derives the simulator's calibration target from the CMS National Health
// Expenditure Accounts: who paid (columns) for what (rows), in $ millions.
//
//   npm run sim:derive:nhe        # reads references/ (git-ignored), writes simulator/data/nhe.json
//
// The output is a small committed artifact, so the simulator runs without the raw CSV.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CSV = join(root, 'references', 'nhe2024', 'NHE2024.csv');
const OUT = join(root, 'simulator', 'data', 'nhe.json');

/** Add a year here to calibrate the model to it. */
const YEARS = [1999, 2023];

/** Section heading in the CSV -> short service id. */
const SECTIONS: Record<string, string> = {
  'Personal Health Care': 'phc',
  'Total Hospital Expenditures': 'hospital',
  'Total Physician and Clinical Expenditures': 'physician',
  'Total Dental Services Expenditures': 'dental',
  'Total Other Professional Services Expenditures': 'otherProf',
  'Total Home Health Care Expenditures': 'homeHealth',
  'Other Non-Durable Medical Products Expenditures': 'nondurable',
  'Total Prescription Drug Expenditures': 'rx',
  'Total Durable Medical Equipment Expenditures': 'dme',
  'Total Nursing Care Facilities and Continuing Care Retirement Communities': 'nursing',
  'Total Other Health, Residential, and Personal Care Expenditures': 'otherCare',
  'State and Local  Administration Expenditures': 'stateAdmin',
  'Federal Administration Expenditures': 'federalAdmin',
  'Non-Medical Insurance Expenditures': 'netCost',
};

/** Payer label (trimmed) -> short payer id. Sub-rows such as "Federal" are skipped. */
const PAYERS: Record<string, string> = {
  'Out of pocket': 'oop',
  'Private Health Insurance': 'phi',
  Medicare: 'medicare',
  'Medicaid (Title XIX)': 'medicaid',
  'CHIP (Title XIX and Title XXI)': 'chip',
  'Department of Defense': 'dod',
  'Department of Veterans Affairs': 'va',
  'Other Third Party Payers and Programs': 'other',
};

/** Single-row aggregates. */
const TOTALS: Record<string, string> = {
  'Total National Health Expenditures': 'nhe',

  'Public Health Activity': 'publicHealth',
  Research: 'research',
  'Total Structures and Equipment': 'structures',
};

function parseLine(line: string): string[] {
  const out: string[] = [];
  let cell = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      out.push(cell);
      cell = '';
    } else cell += ch;
  }
  out.push(cell);
  return out;
}

const num = (s: string | undefined): number => Number((s ?? '').replace(/[^0-9.-]/g, '')) || 0;

const rows = readFileSync(CSV, 'utf8').split(/\r?\n/).map(parseLine);
const header = rows[1]!;
const colOf = (year: number): number => {
  const i = header.indexOf(String(year));
  if (i < 0) throw new Error(`NHE file has no column for ${year}`);
  return i;
};

type Row = Record<string, number>;
const matrix: Record<string, Record<string, Row>> = {};
const totals: Record<string, Row> = {};
for (const y of YEARS) matrix[y] = {};
/** All that goes through private insurance, and what insurers keep of it, in every year. */
const insurance: Record<'premiums' | 'kept', Row> = { premiums: {}, kept: {} };
const everyYear = header.slice(1).map(Number).filter(Boolean);

let section: string | null = null;
let heading = '';
for (const r of rows.slice(2)) {
  const label = r[0] ?? '';
  if (!label.trim()) continue;
  const indented = /^\s/.test(label);
  if (!indented) {
    heading = label.trim();
    section = SECTIONS[heading] ?? null;
    if (section) for (const y of YEARS) matrix[y]![section] = { total: num(r[colOf(y)]) };
    const total = TOTALS[label.trim()];
    // The first match wins: the sub-section headings repeat some labels further down.
    if (total && !(total in totals)) {
      totals[total] = {};
      for (const y of YEARS) totals[total]![y] = num(r[colOf(y)]);
    }
    continue;
  }
  const payer = PAYERS[label.trim()];
  if (payer === 'phi') {
    const row =
      heading === 'Total National Health Expenditures'
        ? insurance.premiums
        : section === 'netCost'
          ? insurance.kept
          : undefined;
    if (row) for (const y of everyYear) row[y] ??= num(r[colOf(y)]);
  }
  if (section && payer) for (const y of YEARS) matrix[y]![section]![payer] = num(r[colOf(y)]);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  JSON.stringify(
    {
      _generated:
        'by simulator/scripts/derive-nhe.ts from the CMS NHE 2024 release. Do not hand-edit.',
      source: 'nhe',
      unit: '$ millions',
      totals,
      insurance,
      matrix,
    },
    null,
    2,
  ) + '\n',
);

const y23 = matrix['2023']!;
const services = Object.keys(y23).filter(
  (k) => !['phc', 'stateAdmin', 'federalAdmin', 'netCost'].includes(k),
);
const sum = services.reduce((s, k) => s + y23[k]!.total!, 0);
console.log(`services ${services.length}, sum ${sum} vs personal health care ${y23.phc!.total}`);
console.log(`national health expenditure 2023: ${totals.nhe![2023]}`);
