// A town of 1,000 people that stands for the whole country.
//
// A country is too big to picture. The page therefore also shows a town small enough to see
// every person, bill and payment. Its residents are households of the simulated country, picked
// so that together they match it: the same ages, coverage and work, the same visits, the same
// spending per head. Their year comes from the same code that adds up the national totals.
import type { Baseline } from './accounts.ts';
import { QUICK_VISIT } from './care.ts';
import { type Policy, TODAY } from './policy.ts';
import { DRAW } from './population.ts';
import { Rng } from './rng.ts';
import { INCOME_BANDS } from './simulate.ts';
import { CONDITION_LABEL } from './trace.ts';
import { bandOf, CONDITIONS, COV, COVERAGES, PAY, PAYERS, type Sector, SECTORS } from './types.ts';
import { sectorWeights, YearSimulator } from './year.ts';

export const RESIDENTS = 1000;

/** Where care is given in the town. */
export const PLACES = ['hospital', 'doctors', 'pharmacy', 'others', 'longTerm'] as const;
const PLACE_OF: Record<Sector, number> = {
  hospital: 0,
  physician: 1,
  rx: 2,
  nondurable: 2,
  dental: 3,
  otherProf: 3,
  dme: 3,
  nursing: 4,
  homeHealth: 4,
  otherCare: 4,
};

/** Code for the cost of care that nobody pays for, next to the payer codes in PAY. */
export const UNPAID = PAYERS.length;

export interface Town {
  /** Kinds of care: [id, name, [place, share of visits] for each place that gives it]. */
  care: [id: string, name: string, where: [place: number, share: number][]][];
  conditions: string[];
  insurers: string[];
  /** Homes: [yearly income $, residents, income group as in INCOME_BANDS]. */
  homes: [income: number, residents: number, band: number][];
  /**
   * Everyone, home by home: [age, 1 for female, bit mask of conditions, coverage, insurer or -1,
   * job or -1, their hospital and doctor care at Medicare prices $, what was paid for it $].
   */
  residents: number[][];
  /** For each resident, one row per kind of care: [care, times, patient's part $, payer, $, ...]. */
  year: number[][][];
  /** Health jobs in the town: [place, kind of worker, average pay $]. */
  jobs: [place: string, kind: string, pay: number][];
  /** Price paid for $1 of care at Medicare prices, by coverage: [hospital, doctors]. */
  prices: [hospital: number, doctors: number][];
}

const AGES = [0, 18, 35, 50, 65, 80];
/** Yearly spending per person, $. Keeps the few very expensive years in proportion. */
const SPENDING = [0, 1, 1000, 5000, 20000, 50000, 150000];
const COUNTED = [
  'inpatient',
  'emergency',
  'opSurgery',
  'opTests',
  'primaryVisit',
  'specialistVisit',
  'generic',
  'dental',
  'therapy',
  'nursing',
  'homeHealth',
  'community',
];

/** What the town must have in common with the country, and how much each part matters. */
const MATCH = [
  ...COVERAGES.map(() => 3),
  ...AGES.map(() => 2),
  2, // people at work
  ...PLACES.map(() => 5), // spending by place
  ...PAYERS.map((p) => (p === 'va' || p === 'other' ? 0 : 3)), // and by payer
  ...SPENDING.map(() => 1),
  ...COUNTED.map(() => 1),
];

/** Share of each kind of care given at each place: [(coverage * items + item) * places + place]. */
function placeShares(base: Baseline): Float64Array {
  const { items } = base.world;
  const { split } = sectorWeights(items, base.calibration);
  const cells = COVERAGES.length * items.length;
  const out = new Float64Array(cells * PLACES.length);
  for (let x = 0; x < cells; x++)
    SECTORS.forEach((sector, s) => {
      out[x * PLACES.length + PLACE_OF[sector]]! += split[x * SECTORS.length + s]!;
    });
  return out;
}

/** Add one simulated year to a household's list of things to match. */
function measure(
  year: YearSimulator,
  i: number,
  shares: Float64Array,
  counted: number[],
  out: Float64Array,
  row: number,
): void {
  const { pop, cov, items } = year.world;
  const c = cov.main[i]!;
  let at = row;
  const block = (size: number, x: number, amount = 1): void => {
    if (x >= 0) out[at + x]! += amount;
    at += size;
  };
  block(COVERAGES.length, c);
  block(AGES.length, bandOf(AGES, pop.age[i]!));
  block(1, pop.employed[i] ? 0 : -1);
  let total = 0;
  for (const k of year.touched)
    for (let q = 0; q < PAYERS.length; q++) {
      const amount = year.pay[k * PAYERS.length + q]!;
      if (amount === 0) continue;
      total += amount;
      for (let p = 0; p < PLACES.length; p++)
        out[at + p]! += amount * shares[(c * items.length + k) * PLACES.length + p]!;
      out[at + PLACES.length + q]! += amount;
    }
  at += PLACES.length + PAYERS.length;
  block(SPENDING.length, bandOf(SPENDING, total));
  counted.forEach((k, x) => {
    if (year.touched.includes(k)) out[at + x]! += year.events[k]!;
  });
}

/** Pick households that together look like the country. */
function pickHomes(base: Baseline, residents: number): number[] {
  const { world, calibration } = base;
  const { households, n } = world.pop;
  const F = MATCH.length;
  const shares = placeShares(base);
  const counted = COUNTED.map((id) => world.items.findIndex((x) => x.id === id));
  const year = new YearSimulator(world, TODAY, calibration);
  const have = new Float64Array(households.n * F);
  const country = new Float64Array(F);
  const bySize: number[][] = [];
  for (let h = 0; h < households.n; h++) {
    const start = households.start[h]!;
    const size = households.size[h]!;
    for (let i = start; i < start + size; i++) {
      year.run(i);
      measure(year, i, shares, counted, have, h * F);
    }
    for (let j = 0; j < F; j++) country[j]! += have[h * F + j]!;
    (bySize[size] ??= []).push(h);
  }
  const want = country.map((x) => (x * residents) / n);

  // Start with the right number of homes of each size.
  const chosen: number[] = [];
  let left = residents;
  for (let size = bySize.length - 1; size > 0; size--) {
    const options = bySize[size] ?? [];
    const count = size === 1 ? left : Math.round((options.length * residents) / n);
    chosen.push(...options.slice(0, count));
    left -= count * size;
  }
  // Then swap homes of equal size whenever that brings the town closer to the country.
  const town = new Float64Array(F);
  for (const h of chosen) for (let j = 0; j < F; j++) town[j]! += have[h * F + j]!;
  const inside = new Set(chosen);
  const rng = new Rng().seed(world.seed, 0, DRAW.town);
  const miss = (next: number, old: number): number => {
    let sum = 0;
    for (let j = 0; j < F; j++) {
      if (!(want[j]! > 0)) continue;
      const x = town[j]! + (next === old ? 0 : have[next * F + j]! - have[old * F + j]!);
      sum += MATCH[j]! * (x / want[j]! - 1) ** 2;
    }
    return sum;
  };
  let best = miss(0, 0);
  for (let round = 0; round < 400000; round++) {
    const at = rng.int(chosen.length);
    const old = chosen[at]!;
    const options = bySize[households.size[old]!]!;
    const next = options[rng.int(options.length)]!;
    if (inside.has(next)) continue;
    const sum = miss(next, old);
    if (sum >= best) continue;
    best = sum;
    for (let j = 0; j < F; j++) town[j]! += have[next * F + j]! - have[old * F + j]!;
    chosen[at] = next;
    inside.delete(old);
    inside.add(next);
  }
  return chosen;
}

interface LaborFile {
  sectors: Record<string, Record<string, { jobs: number; wages: number }>>;
}
const KINDS = ['physicians', 'nurses', 'otherClinical', 'aides', 'admin', 'otherStaff'];

/** The town's share of the country's health jobs, rounded to whole people. */
function jobsFor(laborFile: unknown, share: number): Town['jobs'] {
  const { sectors } = laborFile as LaborFile;
  const rows = new Map<string, { place: string; kind: string; jobs: number; wages: number }>();
  const add = (place: string, sector: string, kind: string): void => {
    const x = sectors[sector]?.[kind];
    if (!x) return;
    const key = `${place}|${kind}`;
    const row = rows.get(key) ?? { place, kind, jobs: 0, wages: 0 };
    row.jobs += x.jobs * share;
    row.wages += x.wages * 1e6 * share;
    rows.set(key, row);
  };
  for (const sector of SECTORS)
    for (const kind of KINDS) add(PLACES[PLACE_OF[sector]]!, sector, kind);
  add('insurers', 'healthInsurers', 'total');
  add('drugMakers', 'drugMakers', 'total');
  const list = [...rows.values()];
  const whole = list.map((r) => Math.floor(r.jobs));
  let left = Math.round(list.reduce((s, r) => s + r.jobs, 0)) - whole.reduce((s, x) => s + x, 0);
  const byRest = list.map((r, x) => [r.jobs - whole[x]!, x] as const).sort((a, b) => b[0] - a[0]);
  for (const [, x] of byRest) if (left-- > 0) whole[x]! += 1;
  return list.flatMap((r, x) =>
    Array.from({ length: whole[x]! }, (): Town['jobs'][number] => [
      r.place,
      r.kind,
      Math.round(r.wages / r.jobs),
    ]),
  );
}

export function buildTown(base: Baseline, laborFile: unknown, residents = RESIDENTS): Town {
  const { world, calibration, outcome } = base;
  const { pop, cov, items, insurerOf } = world;
  const { households } = pop;
  const Q = PAYERS.length;
  const K = items.length;
  const homes = pickHomes(base, residents);
  const people = homes.flatMap((h) =>
    Array.from({ length: households.size[h]! }, (_, x) => households.start[h]! + x),
  );
  const jobs = jobsFor(laborFile, residents / (pop.n * pop.weight));

  // The model does not know who works where. Each job goes to the working resident whose
  // household income fits the pay best, starting with the best paid.
  const jobOf = new Map<number, number>();
  const earners = (h: number): number => {
    let count = 0;
    for (let x = 0; x < households.size[h]!; x++) count += pop.employed[households.start[h]! + x]!;
    return count;
  };
  const free = people
    .filter((i) => pop.employed[i] && pop.age[i]! >= 20 && pop.age[i]! < 70)
    .map((i) => {
      const h = pop.household[i]!;
      return { i, pay: Math.log(households.income[h]! / earners(h)) };
    });
  jobs
    .map(([, , pay], job) => ({ job, pay: Math.log(pay) }))
    .sort((a, b) => b.pay - a.pay)
    .forEach(({ job, pay }) => {
      let at = 0;
      free.forEach((x, k) => {
        if (Math.abs(x.pay - pay) < Math.abs(free[at]!.pay - pay)) at = k;
      });
      const [person] = free.splice(at, 1);
      if (person) jobOf.set(person.i, job);
    });

  const simulator = new YearSimulator(world, TODAY, calibration);
  const year: number[][][] = [];
  const same: [atMedicare: number, paid: number][] = [];
  for (const i of people) {
    simulator.run(i);
    let value = 0;
    let paid = 0;
    const rows = [...simulator.touched]
      .sort((a, b) => a - b)
      .map((k) => {
        const row = [k, simulator.events[k]!, Math.round(simulator.pay[k * Q + PAY.oop]!)];
        for (let q = 1; q < Q; q++) {
          const amount = Math.round(simulator.pay[k * Q + q]!);
          if (amount > 0) row.push(q, amount);
        }
        const unpaid = Math.round(simulator.unpaid[k]!);
        if (unpaid > 0) row.push(UNPAID, unpaid);
        const { side } = items[k]!;
        if (side === 'hospital' || side === 'physician') {
          value += simulator.value[k]!;
          for (let q = 0; q < Q; q++) paid += simulator.pay[k * Q + q]!;
        }
        return row;
      });
    year.push(rows);
    same.push([Math.round(value), Math.round(paid)]);
  }

  // Average prices relative to Medicare, from the whole country.
  const prices = COVERAGES.map((_, c) =>
    (['hospital', 'physician'] as const).map((side) => {
      let paid = 0;
      let value = 0;
      const block = outcome.spend.length / COVERAGES.length;
      for (const item of items.filter((x) => x.side === side)) {
        value += outcome.value[c * K + item.index]!;
        for (let x = item.index * Q; x < block; x += K * Q)
          for (let q = 0; q < Q; q++) paid += outcome.spend[c * block + x + q]!;
      }
      return Number((paid / value).toFixed(3));
    }),
  ) as Town['prices'];

  const shares = placeShares(base);
  return {
    care: items.map((item) => [
      item.id,
      item.label,
      PLACES.map((_, p): [number, number] => [
        p,
        Number(shares[(COV.employer * K + item.index) * PLACES.length + p]!.toFixed(3)),
      ]).filter(([, share]) => share > 0),
    ]),
    conditions: CONDITIONS.map((c) => CONDITION_LABEL[c]!),
    insurers: world.params.markets.insurers.map((x) => x.id),
    homes: homes.map((h) => [
      Math.round(households.income[h]! / 100) * 100,
      households.size[h]!,
      bandOf(INCOME_BANDS, households.fpl[h]!),
    ]),
    residents: people.map((i, x) => [
      pop.age[i]!,
      pop.female[i]!,
      pop.conditions[i]!,
      cov.main[i]!,
      cov.main[i] === COV.uninsured ? -1 : insurerOf[i]!,
      jobOf.get(i) ?? -1,
      ...same[x]!,
    ]),
    year,
    jobs,
    prices,
  };
}

/** The same town with every amount in dollars of another year. */
export function repriced(town: Town, worth: number): Town {
  const inToday = (x: number): number => Math.round(x * worth);
  return {
    ...town,
    homes: town.homes.map(([income, residents, band]) => [
      Math.round((income * worth) / 100) * 100,
      residents,
      band,
    ]),
    residents: town.residents.map((r) => r.map((x, k) => (k >= 6 ? inToday(x) : x))),
    year: town.year.map((rows) =>
      rows.map((row) => row.map((x, k) => (k >= 2 && k % 2 === 0 ? inToday(x) : x))),
    ),
    jobs: town.jobs.map(([place, kind, pay]) => [place, kind, inToday(pay)]),
  };
}

export interface CareChange {
  /** Nobody is uninsured any more. */
  everyone: boolean;
  /** One public plan pays for all care. */
  onePlan: boolean;
  /**
   * By today's coverage and by place, three ratios to today: number of visits, price of a
   * visit, and what the patient pays for a visit.
   */
  ratios: number[];
  /** Set when quick clinics open. The ratios above then leave out the visits that move there. */
  clinics?: {
    /** Share of children's and adults' primary-care visits, and of emergency visits, that move. */
    moves: [child: number, adult: number, emergency: number];
    /** Visits to a clinic for each one that moved. The others are by people who stayed home. */
    visits: number;
    /** By today's coverage: price of a visit relative to the one to a doctor or emergency room. */
    price: [doctor: number, emergency: number][];
  };
}

/** What a policy does to care in the town. */
export function careUnder(base: Baseline, policy: Policy, sample = 40000): CareChange {
  const { world, calibration } = base;
  const { cov, items } = world;
  const shares = placeShares(base);
  const P = PLACES.length;
  const Q = PAYERS.length;
  const K = items.length;
  /** By coverage and kind of care: visits, what was paid, and the patients' part of it. */
  const tally = (p: Policy): Float64Array => {
    const year = new YearSimulator(world, p, calibration);
    const out = new Float64Array(COVERAGES.length * K * 3);
    for (let i = 0; i < Math.min(sample, world.pop.n); i++) {
      year.run(i);
      const c = cov.main[i]!;
      for (const k of year.touched) {
        const at = (c * K + k) * 3;
        out[at]! += year.events[k]!;
        for (let q = 0; q < Q; q++) out[at + 1]! += year.pay[k * Q + q]!;
        out[at + 2]! += year.pay[k * Q + PAY.oop]!;
      }
    }
    return out;
  };
  /** The same by coverage and place. */
  const placed = (sums: Float64Array): Float64Array => {
    const out = new Float64Array(COVERAGES.length * P * 3);
    for (let cell = 0; cell < COVERAGES.length * K; cell++)
      for (let x = 0; x < P; x++)
        for (let part = 0; part < 3; part++)
          out[(Math.floor(cell / K) * P + x) * 3 + part]! +=
            sums[cell * 3 + part]! * shares[cell * P + x]!;
    return out;
  };
  const { quickClinics, ...rest } = policy;
  const others = quickClinics ? rest : policy;
  const before = tally(TODAY);
  const today = placed(before);
  const after = placed(tally(others));
  const ratio = (now: number, was: number): number =>
    was > 0 && now >= 0 ? Number((now / was).toFixed(3)) : 1;
  const ratios: number[] = [];
  for (let at = 0; at < today.length; at += 3) {
    const visits = ratio(after[at]!, today[at]!);
    ratios.push(
      visits,
      ratio(after[at + 1]! / (visits || 1), today[at + 1]!),
      ratio(after[at + 2]! / (visits || 1), today[at + 2]!),
    );
  }
  const onePlan = policy.singlePayer !== undefined;
  const out: CareChange = {
    everyone: onePlan || policy.coverUninsured === true || policy.bigBills !== undefined,
    onePlan,
    ratios,
  };
  if (quickClinics) {
    const now = tally(policy);
    /** Average paid for one visit. */
    const each = (sums: Float64Array, c: number, id: string): number => {
      const at = (c * K + items.findIndex((x) => x.id === id)) * 3;
      return sums[at + 1]! / sums[at]!;
    };
    const { child, adult, emergency } = world.params.levers.quickVisits;
    out.clinics = {
      moves: [child, adult, emergency],
      visits: Number((1 / (1 - quickClinics.extra)).toFixed(3)),
      price: COVERAGES.map((_, c) => {
        const quick = each(now, c, QUICK_VISIT);
        return [
          ratio(quick, each(before, c, 'primaryVisit')),
          ratio(quick, each(before, c, 'emergency')),
        ];
      }),
    };
  }
  return out;
}
