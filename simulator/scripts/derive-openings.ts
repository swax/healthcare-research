// Finds the general hospitals that opened from July 2016 to December 2023, to compare states that
// require a permit for a new hospital with those that do not, see src/states.ts.
//
//   npm run sim:derive:openings   # reads references/, writes simulator/data/openings.json
//
// It needs Medicare's cost reports of 2015 to 2024. A hospital is new if its number appears in them
// for the first time and no other hospital in the same place gave up its number around then, as
// happens when an owner sells. Hospitals for long stays or for a single purpose do not count. A
// second building that reports under the number of an older hospital does not show here.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCostReports, ROOT, STATES, withoutOverlap } from './read.ts';

const OUT = join(ROOT, 'simulator', 'data', 'openings.json');
const YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024];
const dayOf = (year: number, month: number): number => Date.UTC(year, month - 1, 1) / 864e5;
const [FROM, UNTIL] = [dayOf(2016, 7), dayOf(2024, 1)];
/** A number given up within this many days of a new one in the same place suggests a sale. */
const AROUND = 550;
/** Numbers of general hospitals. The rest belong to other kinds, such as rehabilitation. */
const GENERAL = 879;
const OTHER_KINDS =
  /\bLTACH?\b|\bSSH\b|SPECIALTY HOSP.* OF|SELECT SPEC|KINDRED|CONVENTION|\bACS\b|REHAB|ADVANCED CARE|LONG.TERM/i;

interface Report {
  from: number;
  to: number;
  stays: number;
  days: number;
  order: number;
}
interface Hospital {
  id: string;
  name: string;
  city: string;
  state: string;
  zip: string;
  general: boolean;
  beds: number;
  reports: Report[];
}

const hospitals = new Map<string, Hospital>();
for (const year of YEARS)
  for (const { text, count } of readCostReports(year)) {
    const state = text('State Code');
    if (!STATES.has(state)) continue;
    const day = (name: string): number => Math.round(Date.parse(text(name)) / 864e5);
    const id = text('Provider CCN').padStart(6, '0');
    const report = {
      from: day('Fiscal Year Begin Date'),
      to: day('Fiscal Year End Date'),
      stays: count('Total Discharges (V + XVIII + XIX + Unknown)'),
      days: count('Total Days (V + XVIII + XIX + Unknown)'),
      order: count('rpt_rec_num'),
    };
    if (!(report.to > report.from)) continue;
    const before = hospitals.get(id);
    hospitals.set(id, {
      id,
      name: text('Hospital Name'),
      city: text('City'),
      state,
      zip: text('Zip Code').slice(0, 5),
      general: ['STH', 'ORD'].includes(text('CCN Facility Type')),
      beds: count('Number of Beds') || (before?.beds ?? 0),
      reports: [...(before?.reports ?? []), report],
    });
  }
const all = [...hospitals.values()];
for (const h of all) h.reports = withoutOverlap(h.reports, (r) => r.order);

const sum = (h: Hospital, f: (r: Report) => number): number =>
  h.reports.reduce((s, r) => s + f(r), 0);
const first = (h: Hospital): number => Math.min(...h.reports.map((r) => r.from));
const last = (h: Hospital): number => Math.max(...h.reports.map((r) => r.to));
/** In regular use for short stays, not a site for emergencies only. */
const inUse = (h: Hospital): boolean =>
  h.beds >= 8 &&
  Math.max(...h.reports.map((r) => (365 * r.stays) / (r.to - r.from + 1))) >= 100 &&
  sum(h, (r) => r.days) / sum(h, (r) => r.stays) < 15;
const ordinary = (h: Hospital): boolean =>
  h.general &&
  Number(h.id.slice(2)) >= 1 &&
  Number(h.id.slice(2)) <= GENERAL &&
  !OTHER_KINDS.test(h.name);
const samePlace = (a: Hospital, b: Hospital): boolean =>
  a !== b &&
  a.state === b.state &&
  (a.zip === b.zip || a.city.toUpperCase() === b.city.toUpperCase());
const tookOver = (h: Hospital): boolean =>
  all.some(
    (o) =>
      samePlace(h, o) &&
      Math.abs(last(o) - first(h)) < AROUND &&
      last(o) < dayOf(2024, 6) &&
      o.beds > 0.4 * h.beds &&
      o.beds < 3 * h.beds,
  );

const properly = (text: string): string =>
  text
    .toLowerCase()
    .replace(/(^|[\s\-/&(.])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
const opened = all
  .filter((h) => ordinary(h) && first(h) >= FROM && first(h) < UNTIL && inUse(h) && !tookOver(h))
  .sort((a, b) => a.state.localeCompare(b.state) || first(a) - first(b))
  .map((h) => ({
    name: h.name,
    city: properly(h.city),
    state: h.state,
    beds: h.beds,
    opened: new Date(first(h) * 864e5).toISOString().slice(0, 7),
  }));

const rows = opened.map((h) => `  ${JSON.stringify(h)}`).join(',\n');
writeFileSync(
  OUT,
  `{
 "_generated": "simulator/scripts/derive-openings.ts",
 "source": "CMS, Hospital Provider Cost Reports, 2015 to 2024",
 "from": "2016-07",
 "to": "2023-12",
 "hospitals": [
${rows}
 ]
}
`,
);
console.log(`${opened.length} new general hospitals. Saved to simulator/data/openings.json.`);
