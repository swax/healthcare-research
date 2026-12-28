// What care is made of. Prices are mostly compared with other prices. Here a service is built up from
// what it takes: minutes of somebody's work for the patient, things that are used up, and a room or
// a machine. Then all health spending is split the same way, by what the money is for.
//
//   services   what a scan, an operation or a birth takes, and how much of its price that is
//   clock      Medicare's own lists of minutes against studies that timed the same work
//   paces      what a scanner costs per scan, by how many it makes
//   purposes   how much of the health dollar goes to hands, things, rooms, records, offices...
//   day        how much paid work stands behind one day of one patient in a hospital
//   savings    what the same care could do without, and who would no longer get the money
//
// Overhead is not the same as waste. A nurse who waits for an alarm at night is needed, and so is
// whoever cleans the room. This shows how large the overhead is, not how much of it could go.
//
// For its fees, Medicare keeps two lists: the minutes of the doctor for every service, and the staff,
// supplies and machines in the doctor's office. A committee of the American Medical Association
// proposes most of it, from surveys among doctors who do the work, and Medicare decides. The lists
// fill in what nobody has timed.
import { visitPrices } from './clinic.ts';
import type { Filings } from './filings.ts';
import { costShares, type End } from './flows.ts';
import type { Lever, Study } from './levers.ts';
import { evidence, raw, recipes } from './load.ts';
import type { Params } from './params.ts';
import type { Leaner } from './policy.ts';
import { type Sector, SECTORS } from './types.ts';
import { afterSavings } from './year.ts';

const M = 1e6;

export const SERVICES = [
  'visit',
  'bloodTest',
  'xray',
  'mri',
  'cataract',
  'knee',
  'birth',
  'dialysis',
  'semaglutide',
] as const;
export type ServiceId = (typeof SERVICES)[number];

/** What a price pays for, in the order in which it is shown. */
export const PARTS = {
  hands: 'Work with the patient, or on the picture',
  things: 'Things, at what it costs to make them',
  room: 'Room and machine',
  around: 'Work around it, such as getting ready, records and calls',
  sellers: 'What makers and sellers add to the things',
  rest: 'Everything else that Medicare pays for',
  beyond: 'What private plans pay on top',
} as const;
export type Part = keyof typeof PARTS;
/** The care itself. */
export const CARE = ['hands', 'things', 'room'] as const;

/** Who does the work. The first list is paid like doctors. */
const DOCTORS = {
  familyDoctor: 'Family doctor',
  radiologist: 'Radiologist',
  eyeSurgeon: 'Eye surgeon',
  orthopedist: 'Surgeon',
  obstetrician: 'Obstetrician',
  anesthesiologist: 'Anesthesiologist',
} as const;
export const ROLES = {
  ...DOCTORS,
  physicianAssistant: 'Physician assistant',
  nurseAnesthetist: 'Nurse anesthetist',
  nurse: 'Nurse',
  aide: 'Aide',
  medicalAssistant: 'Assistant',
  surgicalTechnologist: 'Surgical technologist',
  imagingTechnologist: 'X-ray technologist',
  scannerTechnologist: 'MRI technologist',
  labTechnologist: 'Lab technologist',
  bloodDrawer: 'Whoever draws the blood',
  therapist: 'Physical therapist',
} as const;
export type Role = keyof typeof ROLES;

/** Rooms and machines, and what their use is counted in. */
export const ROOMS = {
  examRoom: ['Exam room', 'minutes'],
  operatingRoom: ['Operating room', 'minutes'],
  scanner: ['MRI scanner', 'minutes'],
  xrayRoom: ['X-ray machine', 'minutes'],
  labMachines: ['Machines of the lab', 'test'],
  dialysisStation: ['Dialysis machine and building', 'session'],
  bed: ['Bed on a ward', 'days'],
} as const satisfies Record<keyof Params['basics']['rooms'], readonly [name: string, unit: string]>;
export type Room = keyof typeof ROOMS;

/** Health jobs and pay, as `scripts/derive-labor.ts` saves them. */
export interface LaborData {
  sectors: Record<string, Record<string, { jobs: number; wages: number }>>;
  places: Record<string, Record<string, { jobs: number; wages: number }>>;
  /** Average pay, $ a year before benefits. */
  pay: Record<string, number>;
}

type Minutes = Partial<Record<Role, number>>;
/** One service in params/basics.json. */
interface Recipe {
  label: string;
  /** Minutes with the patient or on the picture, and minutes of the same people around that. */
  people: Minutes;
  around?: Minutes;
  /** What is used up, $ paid for it, and what it costs to make: $, or like other things of a kind. */
  things: [what: string, paid: number, made: number | 'implants' | 'supplies'][];
  use: Partial<Record<Room, number>>;
  private?: number;
  medicare?: number;
  inHospital?: number;
  abroad?: Record<string, number>;
}

/** What Medicare's lists count for a service, as `scripts/derive-recipes.ts` saves it. */
interface Listed {
  /** For an operation in a hospital they only cover the part of the surgeon and the surgeon's office. */
  complete: boolean;
  hands: Minutes;
  around: Minutes;
  use: Partial<Record<Room, number>>;
  /** What is used up, and $ for it. */
  things: [what: string, paid: number][];
  /** $ for rooms and machines. */
  machines: number;
  /** Visits after an operation, whose price includes them. */
  later?: Pick<Listed, 'hands' | 'use' | 'things' | 'machines'>;
}

export interface Service {
  id: ServiceId;
  label: string;
  /** What private plans pay, $. */
  price: number;
  /** What Medicare pays, what private plans pay for the same in a hospital, and abroad, $. */
  medicare?: number;
  inHospital?: number;
  abroad?: number;
  /** What the price pays for, $. */
  parts: Record<Part, number>;
  /** Minutes with the patient or on the picture, minutes around that, and $ for a minute. */
  people: [role: Role, hands: number, around: number, each: number][];
  things: [what: string, paid: number, made: number][];
  rooms: [room: Room, use: number, dollars: number][];
  /** What it would take if Medicare's lists were right, $, where they cover all of it. */
  listed?: number;
}

/** Pay and benefits for one minute of somebody's work, $. */
export function perMinute(P: Params, pay: LaborData['pay'], role: Role): number {
  const { benefitLoad, physicianBenefitLoad } = P.finance.labor;
  const [load, hours] =
    role in DOCTORS
      ? [physicianBenefitLoad, P.basics.doctorHours]
      : [benefitLoad, P.clinic.hoursWorked];
  return (pay[role]! * load) / (hours * 60);
}

export const middle = (list: number[]): number => {
  const sorted = [...list].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return (sorted[Math.floor(half)]! + sorted[Math.ceil(half - 1)]!) / 2;
};

const sum = (list: readonly number[]): number => list.reduce((s, x) => s + x, 0);

const entries = <K extends string>(list: Partial<Record<K, number>>): [K, number][] =>
  Object.entries(list) as [K, number][];
/** Adds a list of numbers to another one, each multiplied by `times`. */
function addTo<K extends string>(
  list: Partial<Record<K, number>>,
  more: Partial<Record<K, number>>,
  times = 1,
): void {
  for (const [key, x] of entries(more)) list[key] = (list[key] ?? 0) + x * times;
}

const listedAs = (id: ServiceId): Listed | undefined =>
  (recipes.services as unknown as Partial<Record<ServiceId, Listed>>)[id];

/** What one service takes, and what the rest of its price is for. */
export function takeApart(P: Params, pay: LaborData['pay'], id: ServiceId): Service {
  const { laterVisits, services, rooms, time, toMake, ward } = P.basics;
  const recipe = services[id] as unknown as Recipe;
  const list = listedAs(id);
  // Whatever somebody has timed takes the place of what the lists count.
  const minutes = { ...list?.hands, ...recipe.people };
  const around = { ...list?.around, ...recipe.around };
  const use = { ...list?.use, ...recipe.use };
  const goods = [...recipe.things];
  const buy = (more: Listed['things'], times: number): void =>
    more.forEach(([what, paid]) => goods.push([what, paid * times, 'supplies']));
  buy(list?.things ?? [], 1);
  if (list?.later) {
    addTo(minutes, list.later.hands, laterVisits);
    addTo(use, list.later.use, laterVisits);
    buy(list.later.things, laterVisits);
  }
  // A day on a ward brings the nurses and aides of the ward with it.
  const days = use.bed ?? 0;
  if (days > 0) {
    const { nurses, aides } = time;
    const there = { nurse: ward.nurse * nurses.withPatients, aide: ward.aide * aides.withPatients };
    addTo(minutes, there, days);
    addTo(around, { nurse: ward.nurse - there.nurse, aide: ward.aide - there.aide }, days);
  }
  const roles = Object.keys({ ...minutes, ...around }) as Role[];
  const people = roles.map((role): Service['people'][number] => [
    role,
    minutes[role] ?? 0,
    around[role] ?? 0,
    perMinute(P, pay, role),
  ]);
  const things = goods.map(([what, paid, made]): Service['things'][number] => [
    what,
    paid,
    typeof made === 'number' ? made : paid * toMake[made],
  ]);
  const hands = sum(people.map(([, x, , each]) => x * each));
  const beside = sum(people.map(([, , x, each]) => x * each));
  const made = sum(things.map(([, , x]) => x));
  const paid = sum(things.map(([, x]) => x));
  const used = entries(use).map(([kind, x]): Service['rooms'][number] => [
    kind,
    x,
    x * rooms[kind],
  ]);
  const room = sum(used.map(([, , dollars]) => dollars));
  // The price of a visit is one of the simulation's own.
  const own = id === 'visit' ? visitPrices(P) : undefined;
  const price = own?.private ?? recipe.private!;
  const medicare = own?.medicare ?? recipe.medicare;
  const direct = hands + beside + room + paid;
  const rest = Math.max(0, Math.min(price, medicare ?? price) - direct);
  /** Everything on the lists as it stands there. */
  const asListed = ({ hands: main, around: other, things: bought, machines }: Listed): number =>
    sum([...entries(main), ...entries(other)].map(([role, x]) => x * perMinute(P, pay, role))) +
    sum(bought.map(([, x]) => x)) +
    machines;
  return {
    id,
    label: recipe.label,
    price,
    ...(medicare === undefined ? {} : { medicare }),
    ...(recipe.inHospital === undefined ? {} : { inHospital: recipe.inHospital }),
    ...(recipe.abroad ? { abroad: middle(Object.values(recipe.abroad)) } : {}),
    parts: {
      hands,
      things: made,
      room,
      around: beside,
      sellers: paid - made,
      rest,
      beyond: price - direct - rest,
    },
    people,
    things,
    rooms: used,
    ...(list?.complete ? { listed: asListed(list) } : {}),
  };
}

/** The care itself: hands, things and room, $. */
export const careIn = (s: Pick<Service, 'parts'>): number => sum(CARE.map((k) => s.parts[k]));

/** Doctors' work that both Medicare's list and somebody with a watch have counted. */
export const CLOCK = {
  cataract: 'Operating on a cataract',
  visit: 'A visit to the family doctor, with the work before and after it',
  operations: 'Operations of all kinds, on average',
  mammograms: 'Reading a mammogram',
  scans: 'Reading a CT or MRI scan',
  xray: 'Reading an X-ray',
  heartTests: 'Reading a heart test, such as an ultrasound',
} as const;
export type Clock = Record<keyof typeof CLOCK, number>;

/** Minutes on Medicare's list for each minute that somebody timed. */
export function listAgainstClock(P: Params): Clock {
  const { listTime, services } = P.basics;
  const { cataract, visit, xray } = services;
  const main = (id: 'cataract' | 'xray', role: Role, timed: number): number =>
    listedAs(id)!.hands[role]! / timed;
  const { hands, around } = listedAs('visit')!;
  return {
    cataract: main('cataract', 'eyeSurgeon', cataract.people.eyeSurgeon),
    visit:
      (hands.familyDoctor! + around.familyDoctor!) /
      (visit.people.familyDoctor + visit.around.familyDoctor),
    xray: main('xray', 'radiologist', xray.people.radiologist),
    ...listTime,
  };
}

/** Whose MRI scanners. */
export const PACES = {
  us2020: 'American scanners in 2020',
  us2012: 'American scanners in 2012',
  france: 'French scanners in 2019',
  list: 'What Medicare\u2019s list assumes',
} as const;
export interface Pace {
  id: keyof typeof PACES;
  /** Scans of each scanner in a year. */
  scans: number;
  /** What the scanner costs for each of them, $. */
  each: number;
}

/** The scanner on Medicare's list costs the same in a year, however many scans it makes. */
export function scannerPaces(): Pace[] {
  const { machines, use } = recipes.services.mri;
  const list = recipes.scanner.minutes / use.scanner;
  const [us2020, us2012, france] = evidence.basics.scansPerScanner.v as [number, number, number];
  const scans = { us2020, us2012, list, france };
  return (Object.keys(scans) as (keyof typeof scans)[]).map((id) => ({
    id,
    scans: Math.round(scans[id]),
    each: (machines * list) / scans[id],
  }));
}

/** People who treat patients, by who gets the money. */
const CLINICAL = ['doctors', 'nurses', 'caregivers'] as const;
type Clinical = (typeof CLINICAL)[number];
type Day = Params['basics']['time'];
/** What is paid for one kind of work, as shares of all that a kind of provider takes in. */
interface Work {
  withPatients: number;
  onRecords: number;
}

/** Whose working day stands for the doctors of each kind of provider. */
const DOCTORS_OF: Partial<Record<Sector, keyof Day>> = {
  physician: 'officeDoctors',
  otherProf: 'officeDoctors',
  dental: 'dentists',
};

/** The books of all providers. */
export interface Books {
  /** Where each provider dollar ends up. */
  shares: Record<Sector, Record<End, number>>;
  /** What those who treat patients do for their pay. */
  work: Record<Sector, Record<Clinical, Work>>;
  /** Share of what hospitals take in that comes from operations without a night's stay. */
  daySurgery: number;
}

export function booksOf(
  study: Pick<Study, 'base' | 'flows' | 'labor'>,
  time: Day = study.base.world.params.basics.time,
): Books {
  const labor = study.labor as LaborData;
  const shares = costShares(study.base, labor);
  const times = (day: Work, share: number): Work => ({
    withPatients: day.withPatients * share,
    onRecords: day.onRecords * share,
  });
  const work = Object.fromEntries(
    SECTORS.map((sector) => {
      const row = shares[sector];
      const paid = (kind: string): number => labor.sectors[sector]?.[kind]?.wages ?? 0;
      const aides = paid('aides') / Math.max(1, paid('aides') + paid('otherClinical'));
      const { otherClinical } = time;
      const caregiver: Work = {
        withPatients: aides * time.aides.withPatients + (1 - aides) * otherClinical.withPatients,
        onRecords: aides * time.aides.onRecords + (1 - aides) * otherClinical.onRecords,
      };
      return [
        sector,
        {
          doctors: times(time[DOCTORS_OF[sector] ?? 'hospitalDoctors'], row.doctors),
          nurses: times(time.nurses, row.nurses),
          caregivers: times(caregiver, row.caregivers),
        },
      ];
    }),
  ) as Books['work'];
  const income = (path: string): number =>
    sum(study.flows.filter((f) => f.to.startsWith(path)).map((f) => f.amount));
  return {
    shares,
    work,
    daySurgery: income('provider/hospital/opSurgery') / income('provider/hospital'),
  };
}

/** What the health dollar is for. The first three are the care itself. */
export const PURPOSES = {
  hands: 'Time with patients',
  things: 'Making drugs, devices and supplies',
  room: 'Buildings, machines and equipment',
  records: 'Records, orders and test results',
  beside: 'The rest of the working day of those who treat patients',
  support: 'Cleaning, kitchens, laundry and security',
  offices: 'Offices of hospitals and doctors',
  bought: 'Services that providers buy from other firms, and costs that cannot be traced',
  sellers: 'What makers and sellers add to drugs, devices and supplies',
  insurers: 'Insurers and public programs that pay the bills',
  kept: 'What hospitals and other providers keep',
  public: 'Public health and research',
} as const;
export type Purpose = keyof typeof PURPOSES;

/** All health spending by what the money is for, $ a year. */
function spentOn(
  study: Pick<Study, 'base' | 'flows' | 'labor'>,
  time: Day,
  toMake: Params['basics']['toMake'],
): Record<Purpose, number> {
  const { base, flows } = study;
  const { shares, work } = booksOf(study, time);
  const { drugChain } = base.world.params.finance;
  const out = Object.fromEntries(Object.keys(PURPOSES).map((k) => [k, 0])) as Record<
    Purpose,
    number
  >;
  for (const sector of SECTORS) {
    const income = (base.targets.matrix[sector]?.total ?? 0) * M;
    const row = shares[sector];
    const goods = row.drugCompanies + row.suppliers + (sector === 'rx' ? row.owners : 0);
    const made =
      sector === 'rx'
        ? drugChain.brandMakers * toMake.brandDrugs + drugChain.genericMakers * toMake.genericDrugs
        : goods * toMake.supplies;
    out.things += income * made;
    out.sellers += income * (goods - made);
    for (const kind of CLINICAL) {
      const { withPatients, onRecords } = work[sector][kind];
      out.hands += income * withPatients;
      out.records += income * onRecords;
      out.beside += income * (row[kind] - withPatients - onRecords);
    }
    out.support += income * row.support;
    out.offices += income * row.office;
    out.room += income * row.buildings;
    out.bought += income * row.untraced;
    if (sector !== 'rx') out.kept += income * row.owners;
  }
  for (const { from, to, amount } of flows) {
    if (to.startsWith('end/insurers')) out.insurers += amount;
    else if (from === 'provider/publicHealth') out.public += amount;
    else if (from === 'provider/investment')
      out[to === 'end/buildings' ? 'room' : 'public'] += amount;
  }
  return out;
}

export interface PurposeRow {
  id: Purpose;
  /** $ a year, and between which bounds if the shares of time and of goods were at their limits. */
  amount: number;
  low: number;
  high: number;
}

/** A tree of parameters with every value at one end of its range. */
function atEnd<T>(node: T, end: 'lo' | 'hi'): unknown {
  if (typeof node !== 'object' || node === null) return node;
  if ('v' in node) return (node as Record<string, unknown>)[end] ?? node.v;
  return Object.fromEntries(Object.entries(node).map(([k, x]) => [k, atEnd(x, end)]));
}

export function purposes(study: Pick<Study, 'base' | 'flows' | 'labor'>): PurposeRow[] {
  const { time, toMake } = study.base.world.params.basics;
  const middleCase = spentOn(study, time, toMake);
  const ends = (['lo', 'hi'] as const).map((end) =>
    spentOn(
      study,
      atEnd(raw.basics.time, end) as Day,
      atEnd(raw.basics.toMake, end) as typeof toMake,
    ),
  );
  return (Object.keys(PURPOSES) as Purpose[]).map((id) => {
    const all = [middleCase[id], ...ends.map((x) => x[id])];
    return { id, amount: middleCase[id], low: Math.min(...all), high: Math.max(...all) };
  });
}

/** Whose working day has been watched. */
export const WATCHED = {
  officeDoctors: 'Doctors in an office',
  hospitalDoctors: 'Doctors in a hospital',
  dentists: 'Dentists',
  nurses: 'Nurses in a hospital',
  otherClinical: 'Therapists and technicians',
  aides: 'Aides in a hospital',
} as const satisfies Record<keyof Day, string>;

/** Shares of the working day. */
export interface Workday extends Work {
  id: keyof Day;
  /** Somebody stood by with a watch. Otherwise it is judgement. */
  measured: boolean;
}

export const workdays = (P: Params): Workday[] =>
  (Object.keys(WATCHED) as (keyof Day)[]).map((id) => ({
    id,
    ...P.basics.time[id],
    measured: raw.basics.time[id].withPatients.c === 'reported',
  }));

/** Kinds of hospital jobs, as in the wage survey. */
export const JOBS = {
  nurses: 'Nurses',
  otherClinical: 'Therapists, technicians and others who treat patients',
  aides: 'Aides',
  physicians: 'Doctors employed by the hospital',
  admin: 'Office staff and managers',
  otherStaff: 'Cleaning, food, repairs and security',
} as const;
export type JobKind = keyof typeof JOBS;

/** Hours of paid work for each day of a patient in a general hospital, and those with the patient. */
export interface HospitalDay {
  /** Days of care a year. Care without a stay counts as days, by what is charged for it. */
  days: number;
  hours: { kind: JobKind; paid: number; withPatient: number }[];
}

export function hospitalDay(P: Params, labor: LaborData, { hospitals }: Filings): HospitalDay {
  const days = sum(hospitals.map((f) => (f.stays * f.stayDays) / Math.max(0.05, 1 - f.outpatient)));
  const { time } = P.basics;
  const share: Partial<Record<JobKind, number>> = {
    nurses: time.nurses.withPatients,
    otherClinical: time.otherClinical.withPatients,
    aides: time.aides.withPatients,
    physicians: time.hospitalDoctors.withPatients,
  };
  return {
    days,
    hours: (Object.keys(JOBS) as JobKind[]).map((kind) => {
      const paid = (labor.places.generalHospitals![kind]!.jobs * P.clinic.hoursWorked) / days;
      return { kind, paid, withPatient: paid * (share[kind] ?? 0) };
    }),
  };
}

/** Costs of a hospital that hardly change when it treats more patients, or treats them faster. */
const FIXED = ['nurses', 'caregivers', 'office', 'support', 'buildings', 'untraced'] as const;

/** Every way to do the same care with less, as shares of what each kind of provider takes in. */
export function waysToSave(P: Params, { shares, work, daySurgery }: Books) {
  const L = P.levers;
  const treat = SECTORS.filter((s) => shares[s].doctors + shares[s].nurses > 0);
  const each = (cut: (sector: Sector) => Partial<Record<End, number>>): Leaner =>
    Object.fromEntries(treat.map((sector) => [sector, cut(sector)]));
  const { hospital } = shares;
  /** A share of the cost of hospitals, taken from everything that does not follow the patient. */
  const fromHospitals = (part: number): Leaner => {
    const saved = part * (1 - hospital.owners);
    const base = sum(FIXED.map((e) => hospital[e]));
    return {
      hospital: Object.fromEntries(FIXED.map((e) => [e, (saved * hospital[e]) / base])),
    };
  };
  const administration =
    P.finance.billing.hospitalAdminShare * (1 - hospital.owners) * L.leanOffices;
  const ways = {
    notes: each((s) => ({
      doctors: shares[s].doctors * L.notesDoctors,
      nurses: shares[s].nurses * L.notesNurses,
    })),
    records: each((s) =>
      Object.fromEntries(CLINICAL.map((k) => [k, work[s][k].onRecords * L.shorterRecords])),
    ),
    // Hospitals also buy office work from other firms, so more goes there than their own staff.
    offices: each((s) => {
      const office = shares[s].office * L.leanOffices;
      return s === 'hospital' ? { office, untraced: administration - office } : { office };
    }),
    beds: fromHospitals(L.fullerBeds),
    surgery: fromHospitals(L.focusedSurgery * daySurgery),
    buying: each((s) => ({ suppliers: shares[s].suppliers * L.betterBuying })),
  } satisfies Record<string, Leaner>;
  // Software that writes the notes is one way to shorter records, so it does not come on top.
  const { records, offices, beds, surgery, buying } = ways;
  return { ...ways, all: allAtOnce(shares, records, offices, beds, surgery, buying) };
}

/** Several ways at once. Each takes its share of what the ones before it have left. */
export function allAtOnce(shares: Books['shares'], ...ways: Leaner[]): Leaner {
  const out: Leaner = {};
  for (const sector of SECTORS) {
    const row: Partial<Record<End, number>> = {};
    for (const [end, all] of Object.entries(shares[sector]) as [End, number][]) {
      if (!(all > 0)) continue;
      const left = ways.reduce((x, way) => x * (1 - (way[sector]?.[end] ?? 0) / all), all);
      if (left < all) row[end] = all - left;
    }
    if (Object.keys(row).length > 0) out[sector] = row;
  }
  return out;
}

/** What a policy lets providers do without, for the same care. */
export interface Saving {
  id: string;
  label: string;
  /** $ a year that the same care no longer costs providers, and the least and the most it could be. */
  saved: number;
  low: number;
  high: number;
  /** Who no longer gets that money, $ a year. */
  from: Partial<Record<End, number>>;
  /** Jobs that this much pay stands for today, in full-time and part-time jobs. */
  jobs: number;
}

/** Whose pay is behind each kind of end, in the wage survey. */
const PAID_TO: Partial<Record<End, string[]>> = {
  doctors: ['physicians'],
  nurses: ['nurses'],
  caregivers: ['otherClinical', 'aides'],
  office: ['admin'],
  support: ['otherStaff'],
};

export function savingOf(
  study: Pick<Study, 'base' | 'labor'>,
  { policy }: Lever,
): Omit<Saving, 'low' | 'high'> {
  const { world, targets } = study.base;
  const P = world.params;
  const labor = study.labor as LaborData;
  const from: Partial<Record<End, number>> = {};
  let jobs = 0;
  for (const sector of SECTORS) {
    const income = (targets.matrix[sector]?.total ?? 0) * M;
    const { less } = afterSavings(P, policy, sector);
    for (const [end, share] of Object.entries(less) as [End, number][]) {
      if (!(share > 0)) continue;
      const lost = income * share;
      from[end] = (from[end] ?? 0) + lost;
      const groups = (PAID_TO[end] ?? []).map((g) => labor.sectors[sector]?.[g]);
      const count = sum(groups.map((g) => g?.jobs ?? 0));
      const wages = sum(groups.map((g) => g?.wages ?? 0)) * M;
      const load =
        end === 'doctors' ? P.finance.labor.physicianBenefitLoad : P.finance.labor.benefitLoad;
      if (wages > 0) jobs += (lost * count) / (wages * load);
    }
  }
  return {
    id: policy.id,
    label: policy.label,
    saved: sum(Object.values(from)),
    from,
    jobs,
  };
}

export interface Basics {
  services: Service[];
  clock: Clock;
  /** Visits after an operation that take place, for each one on Medicare's list. */
  laterVisits: number;
  paces: Pace[];
  purposes: PurposeRow[];
  day: HospitalDay;
  workdays: Workday[];
  /** Share of the work on records that other countries do without. */
  notNeeded: number;
  savings: Saving[];
}

/** What decides how much each way saves. */
const SIZES = [
  'notesDoctors',
  'notesNurses',
  'shorterRecords',
  'leanOffices',
  'fullerBeds',
  'focusedSurgery',
  'betterBuying',
] as const satisfies (keyof Params['levers'])[];

/** The same country, with all of them, and the time spent on records, at one end of their range. */
function withSizes(study: Study, end: 'lo' | 'hi'): Study {
  const { base } = study;
  const params = structuredClone(base.world.params);
  for (const key of SIZES) params.levers[key] = raw.levers[key][end];
  params.basics.time = atEnd(raw.basics.time, end) as Day;
  return { ...study, base: { ...base, world: { ...base.world, params } } };
}

/** All of it for today, and what each of the policies would let providers do without. */
export function whatCareIsMadeOf(
  study: Study,
  filings: Filings,
  policiesFor: (study: Study) => Lever[],
): Basics {
  const P = study.base.world.params;
  const labor = study.labor as LaborData;
  const [least, most] = [withSizes(study, 'lo'), withSizes(study, 'hi')];
  return {
    services: SERVICES.map((id) => takeApart(P, labor.pay, id)),
    clock: listAgainstClock(P),
    laterVisits: P.basics.laterVisits,
    paces: scannerPaces(),
    purposes: purposes(study),
    day: hospitalDay(P, labor, filings),
    workdays: workdays(P),
    notNeeded: P.levers.shorterRecords,
    savings: policiesFor(study).map((lever, k) => {
      const saving = savingOf(study, lever);
      const [low, high] = [least, most].map((s) => savingOf(s, policiesFor(s)[k]!).saved);
      return { ...saving, low: low!, high: high! };
    }),
  };
}
