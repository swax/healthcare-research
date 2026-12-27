// Derives what private health plans paid each hospital, and which company runs it, from the tables
// behind RAND's hospital price study, round 5.1 (insurance claims of 2020 to 2022).
//
//   npm run sim:derive:rand   # reads references/, writes simulator/data/rand.json (both git-ignored)
//
// RAND allows noncommercial use of its tables but not posting them online, so the result stays on
// this machine and is not committed. The simulator also runs without it: it then uses RAND's
// averages by state and tells from their names which hospitals belong together.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBook, ROOT } from './read.ts';

const BOOK = join(ROOT, 'references', 'rand_hospital_prices', 'RR-A1144-3-v2.annex.xlsx');
const OURS = join(ROOT, 'simulator', 'data', 'hospitals.json');
const STATES = join(ROOT, 'simulator', 'params', 'markets.json');
const OUT = join(ROOT, 'simulator', 'data', 'rand.json');

const table = await openBook(BOOK);
const number = (x: string | undefined, digits: number): number | null =>
  x === undefined ? null : Number(Number(x).toFixed(digits));

const ours = new Set(
  (JSON.parse(readFileSync(OURS, 'utf8')) as { hospitals: string[][] }).hospitals.map(([id]) => id),
);
const listed = table('Table 1.', 'Medicare provider number');
const SYSTEM = Object.keys(listed[0]!).find((name) => name.startsWith('Hospital system'))!;

/** Kaiser's hospitals mostly treat Kaiser's own members. Claims show only what others paid. */
const OWN_MEMBERS = 'Kaiser Permanente';
const systems: string[] = [];
const rows = listed
  .filter((r) => ours.has(r['Medicare provider number']!))
  .map((r) => {
    const name = r[SYSTEM]!;
    const alone = name.startsWith('Independent');
    if (!alone && !systems.includes(name)) systems.push(name);
    const price = (what: string): number | null =>
      name === OWN_MEMBERS ? null : number(r[`Relative price for ${what} services`], 2);
    return [
      r['Medicare provider number']!,
      alone ? -1 : systems.indexOf(name),
      price('inpatient and outpatient'),
      price('inpatient'),
      price('outpatient'),
      name === OWN_MEMBERS ? null : number(r['Standardized price per inpatient stay'], 0),
      number(
        r['Simulated Medicare allowed amount for inpatient and outpatient services ($ millions)'],
        2,
      ),
      number(r['Hospital Compare 5-star rating (January 2024)'], 0),
    ];
  });

const columns = [
  ['id', "Medicare's number for the hospital"],
  ['system', 'position of its system in `systems`, -1 if it is on its own'],
  ['price', 'what private plans paid, multiple of what Medicare would have paid it, all care'],
  ['stayPrice', 'the same for stays'],
  ['outpatientPrice', 'the same for outpatient care'],
  ['perStay', '$ that private plans paid per stay of average difficulty'],
  ['seen', 'what Medicare would have paid for all the care in the claims, $ millions'],
  ['stars', "Medicare's rating of the hospital, 1 to 5 stars, January 2024"],
];
const data = {
  _about:
    'RAND, Prices Paid to Hospitals by Private Health Plans, round 5.1, table 1 (www.rand.org/t/RRA1144-2-v2). For noncommercial use only. Do not post online.',
  columns,
  systems,
  hospitals: rows,
};
writeFileSync(OUT, `${JSON.stringify(data).replaceAll('],[', '],\n[')}\n`);

const priced = rows.filter((r) => r[2] !== null).length;
console.log(`${rows.length} of our ${ours.size} hospitals are listed, ${priced} with a price.`);
console.log(`${systems.length} systems. Saved to simulator/data/rand.json, which git ignores.`);

// The averages by state are quoted in params/markets.json.
const quoted = (
  JSON.parse(readFileSync(STATES, 'utf8')) as { privatePriceByState: { v: Record<string, number> } }
).privatePriceByState.v;
const wrong = table('Table 2.', 'State')
  .map((r) => [r.State!, Math.round(100 * Number(r['Relative price']))] as const)
  .filter(([state, percent]) => quoted[state] !== percent);
if (wrong.length > 0)
  console.log(
    `params/markets.json differs from table 2: ${JSON.stringify(Object.fromEntries(wrong))}`,
  );
