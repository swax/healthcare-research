// 1999 beside today.
//
// Both years are simulated the same way, so they can be compared like with like: how often
// people used care, what one use of it cost after inflation, and who paid. As in validate.ts,
// the simulated 1999 is first held against the records of that year, and each check says
// whether anything was set to hit it.
import type { Baseline } from './accounts.ts';
import { balances, countPeople, type Flow, type PeopleRow } from './flows.ts';
import { marginAt } from './hospitals.ts';
import type { Study } from './levers.ts';
import { evidence, raw, year1999 } from './load.ts';
import {
  SAME_THING,
  type Setter,
  SETTER_LABEL,
  SETTERS,
  type Settled,
  whoSets,
} from './setters.ts';
import { INCOME_BANDS, type Outcome, simulate, spendAt } from './simulate.ts';
import { before, newStudy } from './study.ts';
import { buildTown, type Town } from './town.ts';
import { COV, COVERAGES, PAYER_LABEL, PAYERS, SECTOR_LABEL } from './types.ts';
import {
  type Check,
  type CheckKind,
  checkAgainst,
  type ClosureRow,
  closureShare,
  employerPremiums,
  perPersonByCoverage,
  type Published,
  rawClosure,
} from './validate.ts';

/** Something measured in both years. Amounts are in today's dollars. */
export interface Shift {
  id: string;
  /** The building or neighborhood of the town it belongs to. */
  at: string;
  label: string;
  unit: 'number' | 'dollars' | 'percent';
  then: number;
  now: number;
}

/** What one simulated year says about care, prices and coverage, in dollars of that year. */
export interface YearRecord {
  people: number;
  total: number;
  /** What each kind of provider takes in, per person. */
  places: Record<string, number>;
  /** All spending by who set the price. */
  settled: Settled;
  readings: Reading[];
  /** People and their spending by age group. */
  ages: { people: number[]; spent: number[] };
  hospital: {
    /** Every hospital service: times per person and average price. */
    services: [times: number, price: number][];
    /** What private insurers pay hospitals per person of the whole population. */
    byPrivate: number;
    /** Average private price as a multiple of Medicare's. */
    multiple: number;
  };
}
type Reading = Pick<Shift, 'id' | 'at' | 'label' | 'unit'> & { value: number };

/** The simulated 1999, reduced to what the report and the page need. */
export interface EarlierYear {
  record: YearRecord;
  checks: Check[];
  total: number;
  flows: Flow[];
  people: PeopleRow[];
  town: Town;
}

/** What a person's care costs in both years, in today's dollars, where the price is set one way. */
export interface SetterShift {
  id: Setter;
  label: string;
  then: number;
  now: number;
  onList: { then: number; now: number };
}
/** Something people bought in both years, and how much its price changed after inflation. */
export interface SameThing {
  label: string;
  setter: Setter;
  change: number;
}

export interface ThenAndNow {
  /** What a dollar of the earlier year is worth today. */
  worth: number;
  /** Health spending per person, in today's dollars. */
  perPerson: { then: number; now: number };
  /** The same, by who receives it first. */
  places: Shift[];
  /** The same, by who set the price, with the part on the list that the AMA's committee advises on. */
  setters: SetterShift[];
  /** From the one whose price fell most to the one whose price rose most. */
  sameThing: SameThing[];
  shifts: Shift[];
  /** Change in today's spending if people had the ages of the earlier year and nothing else changed. */
  agesAlone: number;
  /** Why hospital spending per person grew. */
  hospital: {
    spending: number;
    /** Growth in the amount of care, with every service at its price in the earlier year. */
    care: number;
    /** Part of the growth that comes from private prices rising faster than Medicare's. */
    privatePrices: number;
    /** The same, if today's private prices are as low as the hospital association's survey implies. */
    privatePricesLow: number;
  };
  checks: Check[];
}

const JOB = [COV.employer];
const PRIVATE = [COV.employer, COV.nongroup];
const MEDICAID = [COV.medicaid, COV.chip];
const MEDICARE = [COV.medicare, COV.medicareAdvantage];
const EVERYONE = Object.values(COV);

/** One simulated year, opened for questions. */
class Records {
  readonly base: Baseline;
  readonly people: number;
  /** The year without correction factors, so with prices as they were published. */
  readonly raw: Outcome;

  constructor(base: Baseline) {
    this.base = base;
    this.people = base.world.pop.n * base.world.pop.weight;
    this.raw = simulate(base.world, base.outcome.policy, {});
  }

  /** How often some people used some kinds of care, what was paid, and Medicare's price, $. */
  use(
    ids: string[],
    groups = EVERYONE,
    outcome = this.raw,
  ): { times: number; paid: number; value: number } {
    const { world } = this.base;
    let times = 0;
    let paid = 0;
    let value = 0;
    for (const { index } of world.items.filter((x) => ids.includes(x.id)))
      for (const c of groups) {
        times += outcome.events[c * world.items.length + index]!;
        value += outcome.value[c * world.items.length + index]!;
        for (let b = 0; b < INCOME_BANDS.length; b++)
          for (let q = 0; q < PAYERS.length; q++)
            paid += outcome.spend[spendAt(world, c, b, index, q)]!;
      }
    return { times, paid, value };
  }
  perPerson(...ids: string[]): number {
    return this.use(ids).times / this.people;
  }
  /** Average price of one use, in dollars of that year. */
  price(ids: string[], groups?: number[]): number {
    const { times, paid } = this.use(ids, groups);
    return paid / times;
  }
  /** Ids of the drugs of some kinds. */
  drugs(...kinds: string[]): string[] {
    return this.base.world.items.filter((x) => kinds.includes(x.kind)).map((x) => x.id);
  }
  members(groups: number[]): number {
    const { cov, pop } = this.base.world;
    let n = 0;
    for (const c of cov.main) if (groups.includes(c)) n += 1;
    return n * pop.weight;
  }
  /** Average over the people a test keeps. */
  mean(value: (i: number) => number, among: (i: number) => boolean = () => true): number {
    let n = 0;
    let sum = 0;
    for (let i = 0; i < this.base.world.pop.n; i++)
      if (among(i)) {
        n += 1;
        sum += value(i);
      }
    return sum / n;
  }
}

/** The simulated 1999 against what was recorded in 1999. */
function checksOf(study: Study, records: Records, facts: Record<string, Published>): Check[] {
  const { base, hospitals } = study;
  const { pop, cov } = base.world;
  const checks: Check[] = [];
  const add = (
    id: string,
    label: string,
    kind: CheckKind,
    unit: Check['unit'],
    model: number,
    note?: string,
  ): void => {
    checks.push(checkAgainst(facts[id]!, { id: `then-${id}`, label, kind, unit, model, note }));
  };

  const closure = rawClosure(base, records.raw);
  const accounts = (id: string, what: string, test: (r: ClosureRow) => boolean, note?: string) =>
    checks.push(
      checkAgainst(
        { v: [1], s: 'nhe' },
        {
          id: `then-${id}`,
          label: `What ${what}, compared with the national accounts`,
          kind: id === 'counter' ? 'tuned' : 'held out',
          unit: 'percent',
          model: closureShare(closure, test),
          note,
        },
      ),
    );
  accounts('private', 'private insurers pay', (r) => r.payer === PAYER_LABEL.phi);
  accounts(
    'privateHospital',
    'private insurers pay hospitals',
    (r) => r.payer === PAYER_LABEL.phi && r.sector === SECTOR_LABEL.hospital,
  );
  accounts('medicare', 'Medicare pays', (r) => r.payer === PAYER_LABEL.medicare);
  accounts(
    'medicaid',
    'Medicaid pays',
    (r) => r.payer === PAYER_LABEL.medicaid,
    'Part of what Medicaid paid hospitals in 1999 was lump sums that belong to no patient, so bills cannot explain it.',
  );
  accounts('counter', 'patients pay at the counter', (r) => r.payer === PAYER_LABEL.oop);

  const premium = employerPremiums(base);
  add(
    'premiumSingle',
    'Average employer premium, one person',
    'held out',
    'dollars',
    premium.single,
  );
  add('premiumFamily', 'Average employer premium, family', 'held out', 'dollars', premium.family);

  const { private: byPrivate, medicare, medicaid } = hospitals.paymentToCost;
  const ofCost = 'hospitals, compared with the cost of the care';
  add('privatePaymentToCost', `What private insurers pay ${ofCost}`, 'tuned', 'percent', byPrivate);
  add('medicarePaymentToCost', `What Medicare pays ${ofCost}`, 'tuned', 'percent', medicare);
  add('medicaidPaymentToCost', `What Medicaid pays ${ofCost}`, 'tuned', 'percent', medicaid);
  const margin = (p: number): number => marginAt(hospitals, p);
  add(
    'marginLow',
    'Margin that a quarter of hospitals stay below',
    'tuned',
    'percent',
    margin(0.25),
  );
  add('marginHigh', 'Margin that a quarter of hospitals exceed', 'tuned', 'percent', margin(0.75));

  // Who had no insurance. Only the total was set.
  for (const [from, to] of [
    [0, 17],
    [18, 24],
    [25, 34],
    [35, 44],
    [45, 64],
  ] as const)
    add(
      `uninsured${from}`,
      `Uninsured at ages ${from} to ${to}`,
      'held out',
      'percent',
      records.mean(
        (i) => (cov.main[i] === COV.uninsured ? 1 : 0),
        (i) => pop.age[i]! >= from && pop.age[i]! <= to,
      ),
      from === 45
        ? 'The simulation gives early retirees no plan from their old employer, so too many of them are uninsured.'
        : undefined,
    );
  const poor = (line: number): number =>
    records.mean((i) => (pop.households.fpl[pop.household[i]!]! < line ? 1 : 0));
  add('poverty', 'People below the poverty line', 'tuned', 'percent', poor(1));
  add('nearPoverty', 'People below twice the poverty line', 'tuned', 'percent', poor(2));

  // How much care people used, per 100 people.
  const stays = records.perPerson('inpatient', 'birth');
  add('stays', 'Hospital stays per 100 people', 'tuned', 'number', 100 * stays);
  const seniorStays = records.mean(
    (i) => base.outcome.personStays[i]!,
    (i) => pop.age[i]! >= 65,
  );
  add(
    'seniorStays',
    'Hospital stays per 100 people 65 and over',
    'tuned',
    'number',
    100 * seniorStays,
  );
  add(
    'emergency',
    'Emergency visits per 100 people',
    'held out',
    'number',
    100 * records.perPerson('emergency'),
    'The simulation counts only visits that do not end in a hospital stay. It leaves out visits paid by workers\u2019 compensation and other small programs.',
  );
  for (const [id, who, groups] of [
    ['emergencyPrivate', 'privately insured people', PRIVATE],
    ['emergencyMedicaid', 'Medicaid members', MEDICAID],
    ['emergencyMedicare', 'Medicare members', MEDICARE],
    ['emergencyUninsured', 'uninsured people', [COV.uninsured]],
  ] as const)
    add(
      id,
      `Emergency visits per 100 ${who}`,
      'tuned',
      'number',
      (100 * records.use(['emergency'], [...groups]).times) / records.members([...groups]),
    );
  const fills = records.perPerson(...records.drugs('generic', 'brand'));
  add('prescriptions', 'Prescriptions per person', 'tuned', 'number', fills);
  return checks;
}

/** What can be read off one year, with amounts in dollars of that year. */
function readings(study: Study, records: Records): Reading[] {
  const { base, flows } = study;
  const out: Reading[] = [];
  let at = '';
  const add = (id: string, label: string, unit: Shift['unit'], value: number): void => {
    out.push({ id, at, label, unit, value });
  };
  const perThousand = (groups: number[]): number =>
    (1000 * records.members(groups)) / records.people;
  /** What some households pay for health care in a year, in all or in one way. */
  const paidBy = (path: string, what?: string): number =>
    flows.reduce(
      (s, f) => s + (f.from.startsWith(path) && (!what || f.what === what) ? f.amount : 0),
      0,
    );
  const share = (what: string): number => paidBy('people/', what) / paidBy('people/');

  at = 'provider/hospital';
  const stays = 1000 * records.perPerson('inpatient', 'birth');
  add('stays', 'Hospital stays per 1,000 people', 'number', stays);
  const stay = (groups: number[]): number => records.price(['inpatient'], groups);
  add('stayJob', 'A stay, paid by an employer plan', 'dollars', stay(JOB));
  add('stayMedicare', 'A stay, paid by Medicare', 'dollars', stay([COV.medicare]));
  const surgeries = 1000 * records.perPerson('opSurgery');
  add('daySurgery', 'Day surgeries per 1,000 people', 'number', surgeries);
  const emergency = 1000 * records.perPerson('emergency');
  add('emergency', 'Emergency visits per 1,000 people', 'number', emergency);

  at = 'provider/physician';
  const visits = records.perPerson('primaryVisit', 'specialistVisit', 'mentalVisit');
  add('visits', 'Doctor visits per person', 'number', visits);
  const visit = (groups: number[]): number => records.price(['primaryVisit'], groups);
  add('visitJob', 'A primary-care visit, paid by an employer plan', 'dollars', visit(JOB));
  add('visitMedicare', 'The same visit, paid by Medicare', 'dollars', visit([COV.medicare]));

  at = 'provider/drugs';
  const brands = records.drugs('brand');
  const [generic, brand] = [records.perPerson('generic'), records.perPerson(...brands)];
  add('fills', 'Prescriptions per person', 'number', generic + brand);
  add('generic', 'Prescriptions that are generic', 'percent', generic / (generic + brand));
  add('brand', 'An average brand-name prescription', 'dollars', records.price(brands));
  add('genericPrice', 'An average generic prescription', 'dollars', records.price(['generic']));

  at = 'provider/other';
  add('dental', 'Dental visits per person', 'number', records.perPerson('dental'));
  add('dentalPrice', 'A dental visit', 'dollars', records.price(['dental']));

  at = 'provider/longTerm';
  const residents = 1000 * records.perPerson('nursing');
  add('nursing', 'Nursing home residents per 1,000 people', 'number', residents);
  add('nursingYear', 'A year in a nursing home', 'dollars', records.price(['nursing']));

  at = 'payer/private';
  const { family } = employerPremiums(base);
  add('onPrivate', 'People with private insurance, per 1,000', 'number', perThousand(PRIVATE));
  add('family', 'An employer plan for a family, per year', 'dollars', family);
  const { cov, plans } = base.world;
  const deductible = records.mean(
    (i) => plans.plans[plans.of[i]!]!.deductible,
    (i) => cov.main[i] === COV.employer,
  );
  add('deductible', 'Average deductible in an employer plan, one person', 'dollars', deductible);
  at = 'payer/medicare';
  add('onMedicare', 'People on Medicare, per 1,000', 'number', perThousand(MEDICARE));
  const inPrivatePlans = records.members([COV.medicareAdvantage]) / records.members(MEDICARE);
  add('advantage', 'Medicare members in private plans', 'percent', inPrivatePlans);
  at = 'payer/medicaid';
  add('onMedicaid', 'People on Medicaid or CHIP, per 1,000', 'number', perThousand(MEDICAID));
  at = 'employers';
  add('onJob', 'People with an employer plan, per 1,000', 'number', perThousand(JOB));
  at = 'government/federal';
  add('taxes', 'Share that people pay as taxes', 'percent', share('taxes'));
  at = 'people';
  add('counter', 'Share that people pay at the counter', 'percent', share('out of pocket'));

  for (const { coverage, people, spending } of perPersonByCoverage(base)) {
    const name = COVERAGES[coverage]!;
    at = `people/${name}`;
    const counter = paidBy(`${at}/`, 'out of pocket');
    add(`${name}People`, 'People, per 1,000', 'number', (1000 * people) / records.people);
    add(`${name}Care`, 'Care they use, each', 'dollars', spending);
    add(`${name}Pays`, 'What they pay in all, each', 'dollars', paidBy(`${at}/`) / people);
    add(`${name}Counter`, 'Paid at the counter, each', 'dollars', counter / people);
  }
  return out;
}

const PLACES: Record<string, string> = {
  'provider/hospital': 'Hospitals',
  'provider/physician': 'Doctors and clinics',
  'provider/drugs': 'Prescription drugs',
  'provider/other': 'Dentists, therapists, equipment',
  'provider/longTerm': 'Nursing, home and community care',
  'provider/publicHealth': 'Public health',
  'provider/investment': 'Research and buildings',
  'end/insurers': 'Running the insurance',
};

/** Age groups of five years each; the last one is open. */
const AGE_GROUPS = 18;

export function recordYear(study: Study, records = new Records(study.base)): YearRecord {
  const { world, outcome, accounts } = study.base;
  const ages = {
    people: Array<number>(AGE_GROUPS).fill(0),
    spent: Array<number>(AGE_GROUPS).fill(0),
  };
  for (let i = 0; i < world.pop.n; i++) {
    const g = Math.min(AGE_GROUPS - 1, Math.floor(world.pop.age[i]! / 5));
    ages.people[g]! += 1;
    ages.spent[g]! += outcome.personTotal[i]!;
  }
  const income = new Map(balances(study.flows).map((b) => [b.node, b.in]));
  const hospital = world.items.filter((x) => x.side === 'hospital').map((x) => x.id);
  const { paid, value } = records.use(hospital, PRIVATE, outcome);
  const privateClaims = study.flows.filter(
    (f) =>
      /^payer\/private\/\w+\/(selfInsured|insured|nongroup)$/.test(f.from) &&
      f.to.startsWith('provider/hospital'),
  );
  return {
    people: records.people,
    total: accounts.total,
    places: Object.fromEntries(
      Object.keys(PLACES).map((id) => [id, income.get(id)! / records.people]),
    ),
    settled: whoSets(study.base),
    readings: readings(study, records),
    ages,
    hospital: {
      services: hospital.map((id) => [records.perPerson(id), records.price([id])]),
      byPrivate: privateClaims.reduce((s, f) => s + f.amount, 0) / records.people,
      multiple: paid / value,
    },
  };
}

/** Simulate 1999, with one simulated person for as many real ones as today. */
export function earlierYear(o: { agents: number; seed: number }): EarlierYear {
  const study = newStudy(before(o));
  const records = new Records(study.base);
  return {
    record: recordYear(study, records),
    checks: checksOf(study, records, evidence.then),
    total: study.base.accounts.total,
    flows: study.flows,
    people: countPeople(study.base),
    town: buildTown(study.base, study.labor),
  };
}

export function thenAndNow({ record: was, checks }: EarlierYear, is: YearRecord): ThenAndNow {
  const worth = year1999.toToday.v;
  const today = new Map(is.readings.map((r) => [r.id, r.value]));
  const sum = (list: number[]): number => list.reduce((s, x) => s + x, 0);
  // Today's spending at each age, with the ages of the earlier year.
  const younger = sum(was.ages.people.map((n, g) => (n * is.ages.spent[g]!) / is.ages.people[g]!));
  const agesAlone = younger / sum(was.ages.people) / (sum(is.ages.spent) / sum(is.ages.people)) - 1;
  const shifts = was.readings.map(({ value, ...r }) => ({
    ...r,
    then: r.unit === 'dollars' ? worth * value : value,
    now: today.get(r.id)!,
  }));
  const sameThing = SAME_THING.map(({ id, ...x }) => {
    const { then, now } = shifts.find((s) => s.id === id)!;
    return { ...x, change: now / then - 1 };
  });
  return {
    worth,
    perPerson: { then: (worth * was.total) / was.people, now: is.total / is.people },
    places: Object.entries(PLACES).map(([id, label]) => ({
      ...{ id, at: id, label, unit: 'dollars' as const },
      then: worth * was.places[id]!,
      now: is.places[id]!,
    })),
    setters: SETTERS.map((id) => {
      const both = (of: keyof Settled): { then: number; now: number } => ({
        then: (worth * was.settled[of][id]) / was.people,
        now: is.settled[of][id] / is.people,
      });
      return { id, label: SETTER_LABEL[id], ...both('amounts'), onList: both('onList') };
    }),
    sameThing: sameThing.sort((a, b) => a.change - b.change),
    shifts,
    agesAlone,
    hospital: hospitalGrowth(was, is, worth),
    checks,
  };
}

function hospitalGrowth(was: YearRecord, is: YearRecord, worth: number): ThenAndNow['hospital'] {
  const at = 'provider/hospital';
  const [before, after] = [worth * was.places[at]!, is.places[at]!];
  // What the care of each year costs at the prices of the earlier one.
  const priced = ({ hospital }: YearRecord): number =>
    hospital.services.reduce((s, [times], k) => s + times * was.hospital.services[k]![1], 0);
  // The part that private insurers pay because their prices left Medicare's behind.
  const extra = (multiple: number): number =>
    is.hospital.byPrivate * (1 - was.hospital.multiple / multiple);
  const { v, lo } = raw.markets.bargaining.hospitalMultiple;
  return {
    spending: after / before - 1,
    care: priced(is) / priced(was) - 1,
    privatePrices: extra(is.hospital.multiple) / (after - before),
    privatePricesLow: extra((is.hospital.multiple * lo) / v) / (after - before),
  };
}
