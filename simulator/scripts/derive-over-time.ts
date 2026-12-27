// Follows hospitals from 2015 to 2024 to see what comes first, high prices or high costs, and what was
// behind the years in which Medicaid suddenly paid some of them more. The methods are in
// src/follow.ts and src/raises.ts. This only brings the files together.
//
//   npm run sim:derive:over-time   # reads references/, writes simulator/data/over-time.json
//
// It needs Medicare's cost reports of all ten years and the tables behind three rounds of RAND's
// hospital price study. RAND allows noncommercial use of its tables, but not posting them online. So
// only averages over many hospitals are saved. Medicaid's raises are also counted by state and year,
// from the public reports alone.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Followed,
  follow,
  type PaidByPlans,
  type PeriodReport,
  type Round,
} from '../src/follow.ts';
import { behindRaises } from '../src/raises.ts';
import { openBook, ownerOf, readCostReports, ROOT, STATES, withoutOverlap } from './read.ts';

const OURS = join(ROOT, 'simulator', 'data', 'hospitals.json');
const OUT = join(ROOT, 'simulator', 'data', 'over-time.json');
const BOOKS: Record<Round, string> = {
  3: join('rand_hospital_prices_round3', 'Supplemental_Material.xlsx'),
  4: join('rand_hospital_prices_round4', 'Supplemental_Material.xlsx'),
  5: join('rand_hospital_prices', 'RR-A1144-3-v2.annex.xlsx'),
};
const YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024];

// Owners and areas as in our own table, where a few slips are corrected.
const { areas, hospitals: rows } = JSON.parse(readFileSync(OURS, 'utf8')) as {
  areas: [code: string, name: string][];
  hospitals: [id: string, name: string, city: string, area: number, family: number, owner: 'n'][];
};
const ours = new Map(rows.map((r) => [r[0], { area: areas[r[3]]![0], owner: r[5] }]));

const hospitals = new Map<string, Followed>();
const number = new Map<PeriodReport, number>();
let reports = 0;
for (const year of YEARS)
  for (const { text, count } of readCostReports(year)) {
    const state = text('State Code');
    // General hospitals. Small rural ones are paid at cost, so more spending brings them more income.
    if (!STATES.has(state) || !['STH', 'ORD'].includes(text('CCN Facility Type'))) continue;
    const day = (name: string): number => Math.round(Date.parse(text(name)) / 864e5);
    const id = text('Provider CCN').padStart(6, '0');
    const report: PeriodReport = {
      from: day('Fiscal Year Begin Date'),
      to: day('Fiscal Year End Date'),
      stays: count('Total Discharges (V + XVIII + XIX + Unknown)'),
      days: count('Total Days (V + XVIII + XIX + Unknown)'),
      medicareStays: count('Total Discharges Title XVIII'),
      medicareBasic: count('DRG Amounts Before October 1') + count('DRG Amounts After October 1'),
      inpatient: count('Inpatient Total Charges'),
      outpatient: count('Outpatient Total Charges'),
      medicaid: count('Medicaid Charges'),
      income: count('Net Patient Revenue'),
      medicaidIncome: count('Net Revenue from Medicaid'),
      spending: count('Less Total Operating Expense'),
      payroll: count('Total Salaries From Worksheet A'),
      temporary: count('Contract Labor: Direct Patient Care'),
    };
    if (!(report.to > report.from)) continue;
    number.set(report, count('rpt_rec_num'));
    reports++;
    const area = text('Medicare CBSA Number');
    const known = ours.get(id);
    hospitals.set(id, {
      id,
      state,
      area: known?.area ?? (/^(?!999)\d{5}$/.test(area) ? area : `${state} rural`),
      owner: known?.owner ?? ownerOf(count('Type of Control')),
      company: id,
      reports: [...(hospitals.get(id)?.reports ?? []), report],
      claims: {},
    });
  }
for (const h of hospitals.values()) h.reports = withoutOverlap(h.reports, (r) => number.get(r)!);

const claimed: Partial<Record<Round, { hospitals: number; paid: number; medicare: number }>> = {};
for (const round of [3, 4, 5] as const) {
  const table = await openBook(join(ROOT, 'references', BOOKS[round]));
  const listed = table('Table 1.', 'Medicare provider number');
  const titles = [...new Set(listed.flatMap((r) => Object.keys(r)))];
  const titled = (start: string): string => titles.find((x) => x.startsWith(start)) ?? '';
  const [system, compendium] = [titled('Hospital system'), titled('Compendium')];
  const all = { hospitals: 0, paid: 0, medicare: 0 };
  for (const r of listed) {
    const amount = (name: string): number | undefined =>
      r[name] === undefined ? undefined : Number(r[name]);
    const total = 'allowed amount for inpatient and outpatient services ($ millions)';
    const claims: PaidByPlans = {
      price: amount('Relative price for inpatient and outpatient services'),
      perVisit: amount('Standardized price per outpatient service'),
      perStay: amount('Standardized price per inpatient stay'),
      seen: amount(`Simulated Medicare ${total}`) ?? 0,
    };
    if (claims.price !== undefined) {
      all.hospitals++;
      all.paid += amount(`Total private ${total}`) ?? 0;
      all.medicare += claims.seen;
    }
    const h = hospitals.get(r['Medicare provider number']!.padStart(6, '0'));
    if (!h) continue;
    h.claims[round] = claims;
    // The companies of the latest round, which has the most of them.
    const name = r[system];
    if (name && !name.startsWith('Independent')) h.company = r[compendium] ?? name;
  }
  claimed[round] = all;
}

const started = Date.now();
const everyone = [...hospitals.values()];
const found = { ...follow(everyone), raises: behindRaises(everyone) };
const tidy = (_: string, x: unknown): unknown =>
  typeof x === 'number' && !Number.isInteger(x) ? Number(x.toPrecision(3)) : x;
const data = {
  _generated: 'simulator/scripts/derive-over-time.ts',
  source:
    'CMS, Hospital Provider Cost Reports, 2015 to 2024. RAND, Prices Paid to Hospitals by Private Health Plans, rounds 3, 4 and 5.1. Averages over many hospitals, and raises counted by state from the public reports alone.',
  claims: claimed,
  ...found,
};
writeFileSync(OUT, `${JSON.stringify(data, tidy, 1)}\n`);
console.log(
  `${reports} reports of ${hospitals.size} general hospitals, ${found.costs.owners.all.cases} followed. ${((Date.now() - started) / 1000).toFixed(0)} s. Saved to simulator/data/over-time.json.`,
);
