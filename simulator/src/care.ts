// What care people need, before money gets in the way.
//
// For every person and every kind of care this computes an expected amount per year from
// age, sex, chronic conditions and personal luck. Two anchors set the overall level:
//   under 65: average use by employer-plan members (insurance claims, HCCI)
//   65 and over: spending per traditional-Medicare member (MedPAC, program totals)
// Everyone else (Medicaid, uninsured, self-bought, Medicare Advantage) is a prediction.
import type { CoverageMap } from './coverage.ts';
import type { Params } from './params.ts';
import { DRAW, type Population } from './population.ts';
import { Rng } from './rng.ts';
import {
  bandOf,
  bit,
  CONDITIONS,
  type Condition,
  COV,
  COVERAGES,
  EXTRA,
  GROUPS,
  type Group,
  type Sector,
} from './types.ts';

export type Side = 'hospital' | 'physician' | 'drug' | 'longTerm' | 'simple';
export type ItemKind =
  | 'service'
  | 'birth'
  | 'newborn'
  | 'generic'
  | 'brand'
  | 'nursing'
  | 'skilled'
  | 'homeHealth'
  | 'community'
  | 'homeAide'
  | 'simple';

export interface Item {
  index: number;
  id: string;
  label: string;
  kind: ItemKind;
  side: Side;
  /** Position in GROUPS. */
  group: number;
  /** Lines of the national accounts this lands in, with shares. */
  sectors: [Sector, number][];
  /** What Medicare pays for one average unit, $. For drugs: Medicare list price. */
  medicareRate: number;
  /** Commercial price relative to Medicare today. */
  ratio: number;
  /** Spread of the cost of one unit. */
  cv: number;
  /** Units a very sick person's yearly use levels off at. */
  most: number;
  /** Drugs only. */
  drug?: {
    /** Employer-plan list price per fill, $. */
    list: number;
    /** Share of the list price left after rebates. */
    net: number;
    tier: 'generic' | 'brand' | 'specialty';
    /** Fills in a year for someone who takes it; 0 when use is spread over everyone. */
    fillsPerUser: number;
  };
}

/** Long-lasting care a person either gets all year or does not get. */
export const YES_OR_NO: ReadonlySet<ItemKind> = new Set(['nursing', 'community', 'homeAide']);

/**
 * How much of an item's value counts when amounts of care are added up. Drugs are valued at their
 * list price, and the part that comes back as a rebate is no care.
 */
export const careWeight = ({ drug }: Item): number => drug?.net ?? 1;

/** Care that can be planned, so that patients could compare prices first. */
export const SHOPPABLE: ReadonlySet<string> = new Set([
  'opSurgery',
  'opTests',
  'procedures',
  'tests',
]);

/** Always an emergency. Of hospital stays only some are. Births are counted apart from stays. */
export const EMERGENCIES: ReadonlySet<string> = new Set(['emergency', 'ambulance']);

/** What runs through a health plan. Long-lasting care, dentists and small items are settled apart. */
export const inHealthPlans = ({ kind }: Item): boolean => !YES_OR_NO.has(kind) && kind !== 'simple';

interface ServiceSpec {
  label: string;
  nhe: Partial<Record<Sector, number>>;
  group: Group;
  esiUse: number;
  esiPrice: number;
  ratio: number;
  medicareSpend: number;
  byAge: number[];
  cv: number;
  side: 'hospital' | 'physician';
}
interface DrugSpec {
  label: string;
  esiFills: number;
  esiPrice: number;
  medicareFills: number;
  medicarePrice: number;
  net: number;
  fillsPerUser: number;
  tier: 'generic' | 'brand' | 'specialty';
  drivers: Partial<Record<Condition, number>>;
}
interface SimpleSpec {
  label: string;
  price: number;
  use: number[];
  cv: number;
}

const services = (P: Params['care']): [string, ServiceSpec][] =>
  Object.entries(P.services) as unknown as [string, ServiceSpec][];
const drugs = (P: Params['care']): [string, DrugSpec][] =>
  Object.entries(P.drugs) as unknown as [string, DrugSpec][];
const simples = (P: Params['care']): [string, SimpleSpec][] =>
  Object.entries(P.simple) as unknown as [string, SimpleSpec][];

const group = (g: Group): number => GROUPS.indexOf(g);

/** A visit to a quick clinic. Nobody makes one unless a policy opens the clinics. */
export const QUICK_VISIT = 'quickVisit';

/**
 * The full price list: 13 services, births, 11 drug classes, long-term care, small items and
 * quick clinics.
 */
export function buildItems(P: Params['care']): Item[] {
  const items: Omit<Item, 'index' | 'most'>[] = [];
  for (const [id, s] of services(P))
    items.push({
      id,
      label: s.label,
      kind: 'service',
      side: s.side,
      group: group(s.group),
      sectors: Object.entries(s.nhe) as [Sector, number][],
      medicareRate: s.esiPrice / s.ratio,
      ratio: s.ratio,
      cv: s.cv,
    });
  for (const kind of ['birth', 'newborn'] as const) {
    const s = P[kind];
    items.push({
      id: kind,
      label: s.label,
      kind,
      side: 'hospital',
      group: group('stay'),
      sectors: [['hospital', 1]],
      medicareRate: s.esiPrice / s.ratio,
      ratio: s.ratio,
      cv: s.cv,
    });
  }
  for (const [id, d] of drugs(P))
    items.push({
      id,
      label: d.label,
      kind: id === 'generic' ? 'generic' : 'brand',
      side: 'drug',
      group: group('generic'),
      sectors: [['rx', 1]],
      medicareRate: d.medicarePrice,
      ratio: d.esiPrice / d.medicarePrice,
      cv: 0.6,
      drug: {
        list: d.esiPrice,
        net: d.net,
        tier: d.tier,
        fillsPerUser: d.fillsPerUser,
      },
    });
  const L = P.longTerm;
  const longTerm: [string, string, ItemKind, Sector, number, number][] = [
    ['nursing', 'Long-stay nursing home', 'nursing', 'nursing', L.nursingMedicaidPrice, 0.2],
    ['skilled', 'Short skilled-nursing stay', 'skilled', 'nursing', L.skilledPrice, 0.8],
    ['homeHealth', 'Home health and hospice', 'homeHealth', 'homeHealth', L.homeHealthPrice, 0.8],
    ['community', 'Home and community care', 'community', 'otherCare', L.communityPrice, 0.9],
    ['homeAide', 'Home aide hired by the family', 'homeAide', 'homeHealth', L.homeAidePrice, 0.9],
  ];
  for (const [id, label, kind, sector, price, cv] of longTerm)
    items.push({
      id,
      label,
      kind,
      side: 'longTerm',
      group: group('ltss'),
      sectors: [[sector, 1]],
      medicareRate: price,
      ratio: id === 'nursing' ? L.nursingPrivatePrice / L.nursingMedicaidPrice : 1,
      cv,
    });
  const simpleSector: Record<string, Sector> = {
    dental: 'dental',
    equipment: 'dme',
    otc: 'nondurable',
  };
  for (const [id, s] of simples(P))
    items.push({
      id,
      label: s.label,
      kind: 'simple',
      side: 'simple',
      group: group('minor'),
      sectors: [[simpleSector[id]!, 1]],
      medicareRate: s.price,
      ratio: 1,
      cv: s.cv,
    });
  // Today's few clinics in stores are counted with primary-care visits. New ones come last, so
  // that every other kind of care keeps its place and its random numbers.
  const visit = items.find((x) => x.id === 'primaryVisit')!;
  items.push({ ...visit, id: QUICK_VISIT, label: 'Visit to a quick clinic' });
  const most = P.mostPerYear as Record<string, number | undefined>;
  return items.map((item, index) => ({ ...item, index, most: most[item.id] ?? Infinity }));
}

export interface Needs {
  /** Expected units per person per year at full access and no charge: rate[person * K + item]. */
  rate: Float32Array;
  /** Relative cost of a hospital stay by age band, averaging 1 for employer-plan members. */
  staySeverity: Float64Array;
}

/**
 * How a patient's share of the bill counts. Beyond the largest one that the RAND experiment tested,
 * people cut back more slowly.
 */
export function feltShare({ beyondTested }: Params['care'], patientShare: number): number {
  const { share, slower } = beyondTested;
  return Math.min(patientShare, share) + slower * Math.max(0, patientShare - share);
}

/**
 * How coverage changes use: access (whether care is available at all) times price response
 * (people use less of what they pay for). One number per risk group.
 *
 * A policy can move someone to other coverage. Barriers to care then go away, but habits and
 * circumstances mostly stay: people who used the emergency room or the hospital more than
 * similar privately insured people keep most of that difference.
 */
export function useFactors(
  P: Params['care'],
  coverage: number,
  patientShare: number,
  out: Float64Array,
  /** Coverage the person has today. */
  before = coverage,
): void {
  const access = P.access as Record<string, number[] | undefined>;
  const now = access[COVERAGES[coverage]!];
  const old = access[COVERAGES[before]!];
  const felt = feltShare(P, patientShare);
  for (let g = 0; g < GROUPS.length; g++) {
    let level = now ? now[g]! : 1;
    const had = old ? old[g]! : 1;
    if (had > level) level *= (had / level) ** P.extraUseStays;
    out[g] = level * Math.exp(-P.priceSensitivity * felt * P.sensitivityByGroup[g]!);
  }
}

export function buildNeeds(
  P: Params['care'],
  items: Item[],
  pop: Population,
  cov: CoverageMap,
  /** Share of the bill each person expects to pay today. */
  patientShare: Float32Array,
  seed: number,
): Needs {
  const { n, weight } = pop;
  const K = items.length;
  const G = GROUPS.length;
  const rate = new Float32Array(n * K);
  const rng = new Rng();
  const riskTable = CONDITIONS.map((c) => (P.risk as Record<string, number[]>)[c]!);

  // Risk multiplier per person and risk group: conditions, frailty, habits and luck.
  const risk = new Float32Array(n * G);
  const badYear = new Float32Array(n);
  const bands = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    bands[i] = bandOf(P.bands, pop.age[i]!);
    rng.seed(seed, i, DRAW.care - 1);
    const mask = pop.conditions[i]!;
    badYear[i] = rng.normal();
    for (let g = 0; g < G; g++) {
      let log =
        P.frailtyEffect[g]! * pop.frailty[i]! +
        // A serious illness brings stays, surgery, scans and drugs in the same year.
        P.badYearEffect[g]! * badYear[i]! +
        // Some people see doctors readily, others almost never, at the same level of health.
        P.careSeekingEffect[g]! * pop.careSeeking[i]! +
        P.personSpread[g]! * rng.normal();
      for (let c = 0; c < CONDITIONS.length; c++) if (mask & (1 << c)) log += riskTable[c]![g]!;
      risk[i * G + g] = Math.exp(log);
    }
  }
  // Age patterns below already include the effect of illness, so risk averages 1 at each age.
  const bandCount = P.bands.length;
  const mean = new Float64Array(bandCount * G);
  const people = new Float64Array(bandCount);
  for (let i = 0; i < n; i++) {
    people[bands[i]!]! += 1;
    for (let g = 0; g < G; g++) mean[bands[i]! * G + g]! += risk[i * G + g]!;
  }
  for (let i = 0; i < n; i++)
    for (let g = 0; g < G; g++) risk[i * G + g]! *= people[bands[i]!]! / mean[bands[i]! * G + g]!;

  const factors = new Float64Array(G);
  const useOf = new Float32Array(n * G);
  for (let i = 0; i < n; i++) {
    useFactors(P, cov.main[i]!, patientShare[i]!, factors);
    for (let g = 0; g < G; g++) useOf[i * G + g] = factors[g]!;
  }
  const inEmployerPlan = (i: number): boolean => cov.main[i] === COV.employer && pop.age[i]! < 65;
  const inMedicare = (i: number): boolean => cov.main[i] === COV.medicare;

  // Hospital stays cost more at some ages. Average 1 for employer-plan members.
  const staySeverity = new Float64Array(P.bands.length);
  {
    let stays = 0;
    let cost = 0;
    const spec = P.services.inpatient as unknown as ServiceSpec;
    for (let i = 0; i < n; i++) {
      if (!inEmployerPlan(i)) continue;
      const w = spec.byAge[bands[i]!]! * risk[i * G]! * useOf[i * G]!;
      stays += w;
      cost += w * P.ageSeverity[bands[i]!]!;
    }
    for (let b = 0; b < staySeverity.length; b++)
      staySeverity[b] = (P.ageSeverity[b]! * stays) / cost;
  }

  // Nobody can see a doctor every day, so yearly use levels off as need grows.
  const need = new Float64Array(n);
  const used = (i: number, scale: number, most: number): number => {
    const x = scale * need[i]!;
    return x / (1 + x / most);
  };
  /** Repeat small corrections until `correct` reports that nothing is off by more than 1e-5. */
  const settleDown = (correct: () => number): void => {
    for (let round = 0; round < 60; round++) if (correct() < 1e-5) return;
  };

  /**
   * Use by age keeps the given shape, and within an age the sickest use most. The level is set
   * so that employer members and Medicare members each hit their anchor.
   */
  const anchor = (
    { index: k, group: g, most }: Item,
    shape: (i: number) => number,
    /** Units per employer member under 65 and per traditional-Medicare member. */
    targets?: { employer: number; medicare: number; severity?: (i: number) => number },
  ): void => {
    const average = new Float64Array(bandCount);
    for (let i = 0; i < n; i++) {
      const x = shape(i);
      average[bands[i]!]! += x;
      need[i] = x * risk[i * G + g]!;
    }
    const scale = new Float64Array(bandCount).fill(1);
    let young = 1;
    let old = 1;
    settleDown(() => {
      const sum = new Float64Array(bandCount);
      let members = 0;
      let employer = 0;
      let enrolled = 0;
      let seniors = 0;
      let disabled = 0;
      for (let i = 0; i < n; i++) {
        const x = used(i, scale[bands[i]!]!, most);
        sum[bands[i]!]! += x;
        if (!targets) continue;
        if (inEmployerPlan(i)) {
          members += 1;
          employer += x * useOf[i * G + g]!;
        } else if (inMedicare(i)) {
          enrolled += 1;
          const y = x * useOf[i * G + g]! * (targets.severity?.(i) ?? 1);
          if (pop.age[i]! >= 65) seniors += y;
          else disabled += y;
        }
      }
      let off = 0;
      if (targets) {
        const byYoung = (targets.employer * members) / employer;
        const target = targets.medicare * enrolled;
        const byOld = Math.max(0.1 * target, target - disabled) / seniors;
        young *= byYoung;
        old *= byOld;
        off = Math.max(Math.abs(byYoung - 1), Math.abs(byOld - 1));
      }
      for (let b = 0; b < bandCount; b++) {
        if (!(sum[b]! > 0)) continue;
        const by = ((P.bands[b]! >= 65 ? old : young) * average[b]!) / sum[b]!;
        scale[b]! *= by;
        off = Math.max(off, Math.abs(by - 1));
      }
      return off;
    });
    for (let i = 0; i < n; i++) rate[i * K + k] = used(i, scale[bands[i]!]!, most);
  };
  const byId = new Map(items.map((x) => [x.id, x]));
  for (const [id, s] of services(P)) {
    const item = byId.get(id)!;
    const visits = s.group === 'visit' || s.group === 'outpatient' || s.group === 'mental';
    anchor(
      item,
      (i) => {
        const a = pop.age[i]!;
        const woman = visits && pop.female[i] && a >= 18 && a < 50 ? P.womenVisitFactor : 1;
        return s.byAge[bands[i]!]! * woman;
      },
      {
        employer: s.esiUse,
        medicare: s.medicareSpend / item.medicareRate,
        ...(id === 'inpatient' ? { severity: (i) => staySeverity[bands[i]!]! } : {}),
      },
    );
  }

  // Births happen to the people they happen to.
  const birth = byId.get('birth')!.index;
  const newborn = byId.get('newborn')!.index;
  for (let i = 0; i < n; i++) {
    if (pop.gaveBirth[i]) rate[i * K + birth] = 1;
    if (pop.age[i] === 0) rate[i * K + newborn] = 1;
  }

  // Drugs: generics follow general health; each branded class belongs to certain diseases.
  for (const [id, d] of drugs(P)) {
    const item = byId.get(id)!;
    if (id === 'generic') {
      const ageCurve = [0.25, 0.25, 0.75, 1.1, 1.7, 2.0, 2.1, 2.1];
      anchor(item, (i) => ageCurve[bands[i]!]!, {
        employer: d.esiFills,
        medicare: d.medicareFills,
      });
      continue;
    }
    const ageCurve =
      id === 'hormones'
        ? [0, 0.15, 1.9, 1.3, 0.8, 0.8, 0.7, 0.4]
        : [0.05, 0.25, 0.7, 1.1, 1.4, 1, 1, 0.8];
    const drivers = Object.entries(d.drivers).map(
      ([c, times]) => [bit(c as Condition), times!] as const,
    );
    const odds = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      // Whoever never sees a doctor gets no prescriptions either.
      let x =
        ageCurve[bands[i]!]! *
        Math.exp(
          0.35 * pop.frailty[i]! +
            P.careSeekingEffect[item.group]! * pop.careSeeking[i]! +
            P.badYearEffect[item.group]! * badYear[i]!,
        );
      if (id === 'hormones' && !pop.female[i]) x *= 0.3;
      for (const [mask, times] of drivers) if (pop.conditions[i]! & mask) x *= times;
      odds[i] = x;
    }
    // Chance of being a user saturates, so the level is found by repeated correction.
    const solve = (who: (i: number) => boolean, target: number): number => {
      if (target === 0) return 0; // not on the market yet
      let level = 0.001;
      for (let round = 0; round < 25; round++) {
        let members = 0;
        let fills = 0;
        for (let i = 0; i < n; i++) {
          if (!who(i)) continue;
          members += 1;
          const x = level * odds[i]!;
          fills += (x / (1 + x)) * d.fillsPerUser * useOf[i * G + item.group]!;
        }
        level *= (target * members) / fills;
      }
      return level;
    };
    const young = solve(inEmployerPlan, d.esiFills);
    const old = solve(inMedicare, d.medicareFills);
    for (let i = 0; i < n; i++) {
      const x = (pop.age[i]! >= 65 ? old : young) * odds[i]!;
      rate[i * K + item.index] = (x / (1 + x)) * d.fillsPerUser;
    }
  }

  // Long-term care. The scale is set so that the reference group averages `perMember` units.
  const L = P.longTerm;
  const ltss = GROUPS.indexOf('ltss');
  const settle = (
    id: string,
    shape: (i: number) => number, // 0 = not applicable
    reference: (i: number) => boolean,
    perMember: number,
  ): void => {
    const { index: k, most } = byId.get(id)!;
    for (let i = 0; i < n; i++) need[i] = shape(i) * risk[i * G + ltss]!;
    let scale = 1;
    settleDown(() => {
      let members = 0;
      let units = 0;
      for (let i = 0; i < n; i++) {
        if (!reference(i)) continue;
        members += 1;
        units += used(i, scale, most);
      }
      const by = (perMember * members) / units;
      scale *= by;
      return Math.abs(by - 1);
    });
    for (let i = 0; i < n; i++) if (need[i]! > 0) rate[i * K + k] = used(i, scale, most);
  };
  /** Same idea for things a person either has or does not have, so the chance stays below 1. */
  const settleChance = (id: string, shape: (i: number) => number, share: number): void => {
    const k = byId.get(id)!.index;
    let level = share;
    for (let round = 0; round < 40; round++) {
      let expected = 0;
      for (let i = 0; i < n; i++) {
        const x = level * shape(i) * risk[i * G + ltss]!;
        rate[i * K + k] = x / (1 + x);
        expected += x / (1 + x);
      }
      level *= (share * n) / expected;
    }
  };
  const onMedicare = (i: number): boolean =>
    cov.main[i] === COV.medicare || cov.main[i] === COV.medicareAdvantage;
  const onMedicaid = (i: number): boolean =>
    cov.main[i] === COV.medicaid || cov.extra[i] === EXTRA.medicaid;
  // Nursing homes use up savings, so most long-stay residents end up on Medicaid.
  settleChance(
    'nursing',
    (i) => L.nursingByAge[bands[i]!]! * (onMedicaid(i) ? L.nursingSpendDown : 1),
    L.nursingResidents / (n * weight),
  );
  settle(
    'skilled',
    (i) => (onMedicare(i) ? bands[i]! ** 2 : 0),
    inMedicare,
    L.skilledSpend / L.skilledPrice,
  );
  settle(
    'homeHealth',
    (i) => (onMedicare(i) ? 0 : onMedicaid(i) ? L.homeHealthMedicaidFactor : 1),
    (i) => !onMedicare(i),
    L.homeHealthUnder65,
  );
  settle(
    'homeHealth',
    (i) => (onMedicare(i) ? bands[i]! ** 2.5 : 0),
    inMedicare,
    L.homeHealthSpend / L.homeHealthPrice,
  );
  const needsHelp = bit('disability') | bit('dementia') | bit('seriousMentalIllness');
  settleChance(
    'community',
    (i) => (onMedicaid(i) ? (pop.conditions[i]! & needsHelp ? 1 : 0.03) : 0),
    L.communityUsers / (n * weight),
  );
  // Aides that families hire themselves.
  settleChance(
    'homeAide',
    (i) =>
      pop.age[i]! >= 65 && !onMedicaid(i)
        ? bands[i]! ** 2 * (pop.conditions[i]! & needsHelp ? 5 : 1)
        : 0,
    L.homeAideUsers / (n * weight),
  );
  // Dental care, equipment, over-the-counter products: simple averages by age, more with income.
  for (const [id, s] of simples(P)) {
    const item = byId.get(id)!;
    const shape = (i: number): number => {
      const fpl = pop.households.fpl[pop.household[i]!]!;
      return s.use[bands[i]!]! * (id === 'dental' ? Math.min(1.7, 0.45 + 0.17 * fpl) : 1);
    };
    if (id !== 'otc') anchor(item, shape);
    else for (let i = 0; i < n; i++) rate[i * K + item.index] = shape(i);
  }
  return { rate, staySeverity };
}
