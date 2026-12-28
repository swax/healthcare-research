// Who could say no to a price? In an ordinary shop the buyer can. In health care there are two who
// could: the patient, by going elsewhere, and the insurer, by leaving a hospital or a drug out. This
// goes through a year of care for everyone with private insurance and marks the money for which one
// of them cannot do that, or has no reason to:
//
//   limit      the patient pays the most that the plan can ask in a year, so by the end of it a
//              cheaper place would have saved them nothing
//   emergency  there is no time to choose
//   maker      only one company sells the drug
//   owner      one owner treats so many of the area's hospital patients that a plan without it is
//              hard to sell, or the hospital is a rural one with no other nearby
//
// The first follows from the simulated people and their plans, the others from what they bought and
// from the real hospitals around them. What counts as an emergency or as too large to leave out is a
// judgement, so each part comes with a range.
import { type Baseline, fitUnder } from './accounts.ts';
import { raw } from './load.ts';
import type { MarketMap } from './markets.ts';
import type { Params } from './params.ts';
import { type Policy, TODAY } from './policy.ts';
import { makersPart } from './setters.ts';
import { simulate } from './simulate.ts';
import { PAYERS, SECTORS } from './types.ts';
import { CHEAPER, groupOf, owedOn, sectorWeights, SHOPPABLE, YearSimulator } from './year.ts';

export const REASONS = ['limit', 'emergency', 'maker', 'owner'] as const;
export type Reason = (typeof REASONS)[number];
export const REASON_LABEL: Readonly<Record<Reason, string>> = {
  limit: 'The patient reaches the yearly limit',
  emergency: 'It is an emergency',
  maker: 'Only one company sells the drug',
  owner: 'One owner has a large part of the local hospital care',
};

/** A share, and how far it moves with what counts as a limit, an emergency or a large owner. */
export interface Span {
  part: number;
  low: number;
  high: number;
}

export interface Refusals {
  /** People with private insurance, and what is spent on their hospitals, doctors and drugs, $. */
  people: number;
  money: number;
  /** Share of these people who reach their yearly limit. */
  atLimit: Span;
  /** Share of the money for which each reason holds. More than one can hold for the same dollar. */
  reasons: Record<Reason, Span>;
  /** Share of the money for which at least one of them holds. */
  any: Span;
  /** Share for which nobody can say no: neither the patient nor the insurer. */
  nobody: Span;
  /**
   * What the patient would keep of each dollar saved by going to a place that charges a fifth less:
   * for care that can be planned, for the same care of patients who stay below their yearly limit,
   * and for hospital stays.
   */
  keeps: { planned: Span; below: Span; stays: Span };
  room: Room;
}

/**
 * Share of the patients of metro areas whose owner the other hospitals nearby could not replace,
 * for lack of beds: if all of its patients had to go elsewhere, half of them, or those of one insurer.
 */
export interface Room {
  all: number;
  half: number;
  oneInsurer: number;
}

/** Always an emergency. Of hospital stays only some are. Births are counted apart from stays. */
const EMERGENCIES: ReadonlySet<string> = new Set(['emergency', 'ambulance']);

/** What the answer turns on: as assumed, and set so that the least or the most money is marked. */
function views(P: Params['markets']['refuse']): {
  limits: number;
  stays: number;
  share: number;
  rural: boolean;
}[] {
  const { limitReach, emergencyStays, largeShare } = raw.markets.refuse;
  return [
    { limits: P.limitReach, stays: P.emergencyStays, share: P.largeShare, rural: true },
    { limits: limitReach.hi, stays: emergencyStays.lo, share: largeShare.hi, rural: false },
    { limits: limitReach.lo, stays: emergencyStays.hi, share: largeShare.lo, rural: true },
  ];
}

const sum = <T>(list: readonly T[], f: (x: T) => number): number =>
  list.reduce((s, x) => s + f(x), 0);

/** Whether other hospitals could take in an owner's patients. Only real reports, nothing simulated. */
export function roomElsewhere(map: MarketMap, P: Params['markets']['refuse']): Room {
  const owners = map.markets
    .filter((m) => !m.rural)
    .flatMap((m) =>
      m.systems.map((owner) => {
        const patients = (own: boolean): number[] =>
          m.hospitals
            .filter((h) => (h.system === owner) === own)
            .map(({ filing: f }) => {
              const inBeds = (f.stays * f.stayDays) / 365;
              return own ? inBeds : Math.max(0, P.fullBeds * f.beds - inBeds);
            });
        return { patients: sum(patients(true), Number), free: sum(patients(false), Number) };
      }),
    );
  const short = (part: number): number =>
    sum(
      owners.filter((o) => o.free < part * o.patients),
      (o) => o.patients,
    ) / sum(owners, (o) => o.patients);
  return { all: short(1), half: short(0.5), oneInsurer: short(P.oneInsurer) };
}

/** Pass the `outcome` if the same people have already lived under the policy. */
export function refusals(
  base: Baseline,
  policy: Policy = TODAY,
  outcome = policy === TODAY ? base.outcome : simulate(base.world, policy, base.calibration),
): Refusals {
  const { world, calibration } = base;
  const fit = fitUnder(base, outcome);
  const { items, map, pop } = world;
  const P = world.params.markets.refuse;
  const [K, Q, S] = [items.length, PAYERS.length, SECTORS.length];
  const { split } = sectorWeights(items, calibration);
  const year = new YearSimulator(world, policy, calibration);
  const scenes = views(P);
  const tally = scenes.map(() => ({
    atLimit: 0,
    any: 0,
    nobody: 0,
    reasons: { limit: 0, emergency: 0, maker: 0, owner: 0 },
    keptPlanned: 0,
    below: 0,
    keptBelow: 0,
    keptStays: 0,
  }));
  let [planned, stays] = [0, 0];
  let people = 0;
  let all = 0;

  for (let i = 0; i < pop.n; i++) {
    const coverage = year.coverageOf(i);
    if (groupOf(coverage) !== 'private') continue;
    year.run(i);
    people++;
    const owed = owedOn(year.bill);
    const limited = scenes.map((v) => owed >= v.limits * year.bill.limit);
    limited.forEach((yes, x) => (tally[x]!.atLimit += yes ? 1 : 0));
    const hospital = map.hospitals[world.hospitalOf[pop.household[i]!]!]!;
    const { rural } = map.markets[hospital.market]!;

    for (const k of year.touched) {
      const item = items[k]!;
      if (item.side === 'simple' || item.side === 'longTerm') continue;
      // What was paid, corrected like the national totals.
      let money = 0;
      for (let s = 0; s < S; s++) {
        const share = split[(coverage * K + k) * S + s]!;
        if (share > 0)
          for (let q = 0; q < Q; q++) money += year.pay[k * Q + q]! * share * fit[s * Q + q]!;
      }
      if (money === 0) continue;
      all += money;
      if (SHOPPABLE.has(item.id)) {
        planned += money;
        scenes.forEach((v, x) => {
          const t = tally[x]!;
          const kept = money * year.patientKeeps(k, CHEAPER, v.limits);
          t.keptPlanned += kept;
          if (limited[x]) return;
          t.below += money;
          t.keptBelow += kept;
        });
      } else if (item.id === 'inpatient') {
        stays += money;
        scenes.forEach((v, x) => {
          tally[x]!.keptStays += money * year.patientKeeps(k, CHEAPER, v.limits);
        });
      }
      const maker = item.kind === 'brand' ? 1 : makersPart(item.id, money, year.value[k]!) / money;
      scenes.forEach((v, x) => {
        const t = tally[x]!;
        const limit = limited[x] ? 1 : 0;
        const emergency = EMERGENCIES.has(item.id) ? 1 : item.id === 'inpatient' ? v.stays : 0;
        const large = hospital.system.share > v.share || (v.rural && rural);
        const owner = item.side === 'hospital' && large ? 1 : 0;
        const patient = 1 - (1 - limit) * (1 - emergency);
        const insurer = 1 - (1 - maker) * (1 - owner);
        t.reasons.limit += money * limit;
        t.reasons.emergency += money * emergency;
        t.reasons.maker += money * maker;
        t.reasons.owner += money * owner;
        t.any += money * (1 - (1 - patient) * (1 - insurer));
        t.nobody += money * patient * insurer;
      });
    }
  }

  type Tally = (typeof tally)[number];
  const span = (f: (t: Tally) => number, whole: (t: Tally) => number): Span => {
    const [part, ...ends] = tally.map((t) => f(t) / (whole(t) || 1)) as [number, number, number];
    return { part, low: Math.min(...ends), high: Math.max(...ends) };
  };
  const ofAll = (f: (t: Tally) => number): Span => span(f, () => all);
  return {
    people: people * pop.weight,
    money: all * pop.weight,
    atLimit: span(
      (t) => t.atLimit,
      () => people,
    ),
    reasons: Object.fromEntries(
      REASONS.map((r) => [r, ofAll((t) => t.reasons[r])]),
    ) as Refusals['reasons'],
    any: ofAll((t) => t.any),
    nobody: ofAll((t) => t.nobody),
    keeps: {
      planned: span(
        (t) => t.keptPlanned,
        () => planned,
      ),
      below: span(
        (t) => t.keptBelow,
        (t) => t.below,
      ),
      stays: span(
        (t) => t.keptStays,
        () => stays,
      ),
    },
    room: roomElsewhere(map, P),
  };
}
