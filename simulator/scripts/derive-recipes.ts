// Derives what Medicare itself counts for a service, from the two lists behind its fees for doctors.
//
//   npm run sim:derive:recipes    # reads references/, writes simulator/data/recipes.json
//
// One list holds the minutes of the doctor. The other has the staff of the doctor's office with every
// task and its minutes, the supplies, and the machines. A committee of the American Medical
// Association proposes most of it and Medicare decides, see src/basics.ts. For an operation in a
// hospital the lists only cover the part of the surgeon and of the surgeon's own office.
//
// The names of the services on the lists belong to the American Medical Association. Only sums are
// saved here, under names of our own.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './read.ts';

const OUT = join(ROOT, 'simulator', 'data', 'recipes.json');
const COSTS = join(ROOT, 'references', 'cms-pfs-2026-direct-pe', 'files', 'CMS-1832-F_PUF_');
const TIMES = join(
  ROOT,
  'references',
  'cms-pfs-2026-work-time',
  'files',
  'CY 2026 Efficiency Adjusted Work Times.csv',
);

interface Spec {
  /** The numbers under which it is billed, and how much each of them counts. */
  codes: Record<string, number>;
  /** Where it is done. In a hospital the list leaves out what the hospital does. */
  place: 'office' | 'hospital';
  doctor: string;
  staff: string;
  room?: string;
  supplies?: string;
  /** Another service whose staff has the same tasks, where this one has a single sum of minutes. */
  tasksLike?: string;
  /** The doctor is with the patient before the main part as well. */
  attended?: boolean;
}
const SERVICES: Record<string, Spec> = {
  // The two most common kinds of visits of patients whom the doctor knows, half each.
  visit: {
    codes: { 99213: 0.5, 99214: 0.5 },
    place: 'office',
    doctor: 'familyDoctor',
    staff: 'medicalAssistant',
    room: 'examRoom',
    supplies: 'gloves, paper and other supplies',
  },
  xray: {
    codes: { 71046: 1 },
    place: 'office',
    doctor: 'radiologist',
    staff: 'imagingTechnologist',
    room: 'xrayRoom',
    supplies: 'a gown',
  },
  // The scan of a lower leg takes the same steps.
  mri: {
    codes: { 73721: 1 },
    place: 'office',
    doctor: 'radiologist',
    staff: 'scannerTechnologist',
    room: 'scanner',
    supplies: 'a gown, a pillow case and earplugs',
    tasksLike: '73718',
  },
  cataract: {
    codes: { 66984: 1 },
    place: 'hospital',
    doctor: 'eyeSurgeon',
    staff: 'medicalAssistant',
    room: 'examRoom',
    supplies: 'supplies for the visits afterward',
  },
  knee: {
    codes: { 27447: 1 },
    place: 'hospital',
    doctor: 'orthopedist',
    staff: 'medicalAssistant',
    room: 'examRoom',
    supplies: 'supplies for the visits afterward',
  },
  // The birth alone, without the visits of the months before.
  birth: {
    codes: { 59409: 1 },
    place: 'hospital',
    doctor: 'obstetrician',
    staff: 'medicalAssistant',
    attended: true,
  },
};

type Row = Record<string, string>;
function read(file: string, cut: string): Row[] {
  const [head, ...rows] = readFileSync(file, 'latin1').split(/\r?\n/).filter(Boolean);
  const cells = (line: string): string[] =>
    line.split(cut).map((x) => x.replace(/^"|"$/g, '').trim());
  const names = cells(head!);
  return rows.map((line) =>
    Object.fromEntries(cells(line).map((x, k): [string, string] => [names[k]!, x])),
  );
}
/** The rows of each service, by its number. */
function byCode(rows: Row[], column: string): Map<string, Row[]> {
  const out = new Map<string, Row[]>();
  for (const row of rows) {
    const code = row[column]!;
    if (!out.has(code)) out.set(code, []);
    out.get(code)!.push(row);
  }
  return out;
}
const costs = (name: string): Row[] => read(`${COSTS}${name}_508.txt`, '\t');

const tasks = byCode(costs('Labor_Task_Detail_New_Activity_Codes'), 'HCPCS code');
const equipment = byCode(costs('Equip'), 'hcpcs');
const sums = byCode(costs('Summary'), 'HCPCS');
const minutes = byCode(read(TIMES, ','), 'cpt_code');
/** Services whose staff time is one sum, without its tasks. */
const LUMP = /total costs/i;
const lumped = new Set(
  costs('Labor_Task_Detail_Old_Tasks')
    .filter((row) => LUMP.test(row['Labor activity']!))
    .map((row) => row['HCPCS code']!),
);

/**
 * Tasks with the patient: greeting, vital signs, questions, positioning, helping the doctor, the
 * service itself, watching, going home. All others are getting ready, cleaning up, records, results
 * and calls.
 */
const WITH_PATIENT = new Set(
  [4, 9, 10, 11, 16, 17, 18, 19, 20, 21, 22, 23, 29, 36, 40, 42, 43, 50, 51, 53].map(
    (n) => `CA${String(n).padStart(3, '0')}`,
  ),
);
const GETTING_READY = new Set(['CA013', 'CA015', 'CA024', 'CA025', 'CA026']);
/** Visits after an operation, as one sum. */
const LATER = 'CA039';

const round = (x: number): number => Math.round(100 * x) / 100;
const add = (list: number[]): number => list.reduce((sum, x) => sum + x, 0);
const PLACE = {
  office: { minutes: 'Non-facility minutes', time: 'nf_time', supplies: 'nf_supply_cost' },
  hospital: { minutes: 'Facility minutes', time: 'f_time', supplies: 'f_supply_cost' },
} as const;

/** Minutes of the staff for one service. */
function staffOf(
  code: string,
  { place, tasksLike }: Spec,
): Record<'hands' | 'around' | 'later', number> {
  const out = { hands: 0, around: 0, later: 0 };
  const count = (from: string): typeof out => {
    const now = { hands: 0, around: 0, later: 0 };
    for (const row of tasks.get(from) ?? []) {
      const task = row['New CA code']!;
      const kind = task === LATER ? 'later' : WITH_PATIENT.has(task) ? 'hands' : 'around';
      now[kind] += Number(row[PLACE[place].minutes]) || 0;
    }
    return now;
  };
  Object.assign(out, count(code));
  if (tasksLike) {
    if (lumped.has(tasksLike)) throw new Error(`${tasksLike} has no tasks of its own`);
    const like = count(tasksLike);
    const all = out.hands + out.around;
    out.hands = (all * like.hands) / (like.hands + like.around);
    out.around = all - out.hands;
  }
  return out;
}

function listed(spec: Spec): unknown {
  const { codes, place, attended, doctor, staff, room, supplies } = spec;
  const total = { hands: 0, around: 0, later: 0 };
  const helped = { ...total };
  let [inUse, goods, machines] = [0, 0, 0];
  for (const [code, share] of Object.entries(codes)) {
    const time = minutes.get(code)![0]!;
    const n = (column: string): number => Number(time[column]) || 0;
    const evaluation = n('Pre_Evaluation_Time');
    const main = n('Median_Intra_Service_Time') + (attended ? evaluation : 0);
    const around =
      (attended ? 0 : evaluation) +
      n('Pre_Positioning_time') +
      n('Pre_Service_Scrub_Dress_Wait_tim') +
      n('Immediate_post_Service_time');
    total.hands += share * main;
    total.around += share * around;
    total.later += share * (n('Total_time') - main - around);
    for (const [kind, x] of Object.entries(staffOf(code, spec)) as [keyof typeof helped, number][])
      helped[kind] += share * x;
    inUse +=
      share *
      add(
        (equipment.get(code) ?? [])
          .filter((row) => /^(room|table|lane)\b/i.test(row.description!))
          .map((row) => Number(row[PLACE[place].time]) || 0),
      );
    const sum = sums.get(code)!.find((row) => row.HCPCSMOD === code)!;
    goods += share * Number(sum[PLACE[place].supplies]);
    machines += share * Number(sum[PLACE[place].supplies.replace('supply', 'equipment')]);
  }
  const both = (kind: keyof typeof total): Record<string, number> =>
    Object.fromEntries(
      [
        [doctor, round(total[kind])],
        [staff, round(helped[kind])],
      ].filter(([, x]) => x !== 0),
    );
  const rest = {
    use: room ? { [room]: round(inUse) } : {},
    things: supplies ? [[supplies, round(goods)]] : [],
    machines: round(machines),
  };
  const nothing = { use: {}, things: [], machines: 0 };
  // In a hospital, whatever else the surgeon's office needs is for the visits afterward.
  const after = place === 'hospital' && total.later > 0;
  return {
    complete: place === 'office',
    hands: both('hands'),
    around: both('around'),
    ...(after ? nothing : rest),
    ...(after ? { later: { hands: both('later'), ...rest } } : {}),
  };
}

/** How technicians and therapists spend the minutes on the list, over services with their tasks. */
function technicians(): Record<string, number> {
  const THEY = /Technologist|Sonographer|Therap|Audiolog|Dosimet|EEG|Electro/i;
  const time = { withPatients: 0, gettingReady: 0, onRecords: 0 };
  let services = 0;
  for (const [code, rows] of tasks) {
    const mine = rows.filter((row) => Number(row['Non-facility minutes']) > 0);
    if (lumped.has(code) || mine.length === 0) continue;
    if (!mine.every((row) => THEY.test(row['Labor code description']!))) continue;
    // Tasks in a lab have numbers of their own.
    if (!mine.every((row) => row['New CA code']!.startsWith('CA'))) continue;
    services++;
    for (const row of mine) {
      const task = row['New CA code']!;
      const kind = WITH_PATIENT.has(task)
        ? 'withPatients'
        : GETTING_READY.has(task)
          ? 'gettingReady'
          : 'onRecords';
      time[kind] += Number(row['Non-facility minutes']);
    }
  }
  const all = add(Object.values(time));
  return {
    services,
    ...Object.fromEntries(Object.entries(time).map(([kind, x]) => [kind, round(x / all)])),
  };
}

/** The price of a scanner, and how many minutes a year the list expects it to run. */
function scanner(): Record<string, number> {
  const row = equipment.get('73721')!.find((x) => /^room\b/i.test(x.description!))!;
  return {
    price: Math.round(Number(row.price)),
    years: Number(row.useful_life),
    minutes: Number(row.minutes_per_year) * Number(row.utilization_rate),
  };
}

const services = Object.fromEntries(
  Object.entries(SERVICES).map(([id, spec]) => [id, listed(spec)]),
);
writeFileSync(
  OUT,
  JSON.stringify(
    {
      _generated:
        'by simulator/scripts/derive-recipes.ts from the files behind Medicare\u2019s fees for doctors in 2026. Do not hand-edit.',
      source: ['fee-staff', 'fee-minutes'],
      unit: 'minutes; $ for things and machines',
      services,
      scanner: scanner(),
      _technicians:
        'What technicians and therapists do with the minutes that the list gives them. Every service counts once, however common it is.',
      technicians: technicians(),
    },
    null,
    2,
  ) + '\n',
);
console.log(JSON.stringify({ services, scanner: scanner(), technicians: technicians() }, null, 1));
