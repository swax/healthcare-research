// Decides who is covered by what, the way the US system does: by age, job, income and
// disability, family by family.
//
// Each step scores how likely a person is to end up in a program, then shifts all scores
// by one constant until the head count matches the published enrolment. The totals are
// therefore inputs. Who is inside each program (how old, how sick, how poor) is a result.
import type { Params } from './params.ts';
import { DRAW, type Population } from './population.ts';
import { pick, Rng } from './rng.ts';
import { bit, COV, EXTRA } from './types.ts';

export interface CoverageMap {
  /** Main coverage, a code from COV. */
  main: Uint8Array;
  /** Second coverage of Medicare members, a code from EXTRA. */
  extra: Uint8Array;

  /** For employer and self-bought coverage: the family member who holds the policy, else -1. */
  holder: Int32Array;
}

const logistic = (x: number): number => 1 / (1 + Math.exp(-x));

/**
 * Shift scores by a constant so that the expected number of people selected hits the
 * target, then select. `luck` holds one uniform draw per person.
 */
function enrol(
  scores: Float64Array, // NaN = not eligible
  luck: Float64Array,
  target: number,
  accept: (i: number) => void,
): void {
  let lo = -14;
  let hi = 14;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    let count = 0;
    for (let i = 0; i < scores.length; i++)
      if (scores[i] === scores[i]! && luck[i]! < logistic(scores[i]! + mid)) count += 1;
    if (count > target) hi = mid;
    else lo = mid;
  }
  for (let i = 0; i < scores.length; i++)
    if (scores[i] === scores[i]! && luck[i]! < logistic(scores[i]! + lo)) accept(i);
}

export function assignCoverage(P: Params['coverage'], pop: Population, seed: number): CoverageMap {
  const { n, weight } = pop;
  const T = P.targets;
  const agents = (people: number): number => people / weight;
  const map: CoverageMap = {
    main: new Uint8Array(n).fill(COV.uninsured),
    extra: new Uint8Array(n),

    holder: new Int32Array(n).fill(-1),
  };
  const { main, extra, holder } = map;
  const has = (i: number, c: Parameters<typeof bit>[0]): boolean =>
    (pop.conditions[i]! & bit(c)) !== 0;
  const fplOf = (i: number): number => pop.households.fpl[pop.household[i]!]!;

  // One uniform per person per decision.
  const rng = new Rng();
  const draws = (purpose: number): Float64Array => {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = rng.seed(seed, i, DRAW.coverage * 100 + purpose).next();
    return out;
  };
  const scores = new Float64Array(n);
  const open = (i: number): boolean => main[i] === COV.uninsured;

  // Medicare at 65, or earlier with a serious disability.
  scores.fill(NaN);
  for (let i = 0; i < n; i++)
    if (pop.age[i]! >= 65) scores[i] = pop.employed[i] ? -1.6 : pop.age[i]! === 65 ? -0.5 : 1.5;
  enrol(scores, draws(1), agents(T.medicare - T.medicareUnder65), (i) => (main[i] = COV.medicare));
  scores.fill(NaN);
  for (let i = 0; i < n; i++) {
    const a = pop.age[i]!;
    if (a < 20 || a >= 65 || pop.employed[i]) continue;
    scores[i] =
      (a - 45) * 0.045 +
      (has(i, 'disability') ? 3 : 0) +
      (has(i, 'seriousMentalIllness') ? 1.4 : 0) +
      (has(i, 'kidneyDisease') ? 0.9 : 0) +
      0.5 * pop.frailty[i]!;
  }
  enrol(scores, draws(2), agents(T.medicareUnder65), (i) => (main[i] = COV.medicare));

  // Military families: decided once per household, applied to members under 65.
  const militaryLuck = draws(3);
  const under65 = pop.age.reduce((s, a) => s + (a < 65 ? 1 : 0), 0);
  for (let i = 0; i < n; i++) {
    const first = pop.households.start[pop.household[i]!]!;
    if (pop.age[i]! < 65 && open(i) && militaryLuck[first]! < agents(T.military) / under65)
      main[i] = COV.military;
  }

  // Employer plans: a worker is offered and takes a plan, and it may cover the family.
  // The whole family step is repeated while searching for the right shift.
  const offer = draws(4);
  const family = draws(5);
  const coverFamilies = (shift: number, write: boolean): number => {
    let covered = 0;
    for (let h = 0; h < pop.households.n; h++) {
      const start = pop.households.start[h]!;
      const end = start + pop.households.size[h]!;
      const fpl = pop.households.fpl[h]!;
      const lnFpl = Math.log(fpl);
      const holders: number[] = [];
      for (let i = start; i < end; i++) {
        if (!pop.employed[i] || !open(i)) continue;
        const score =
          shift + 2 * lnFpl - (pop.age[i]! < 26 ? 0.7 : 0) - (pop.gaveBirth[i] ? 1.1 : 0);
        if (offer[i]! < logistic(score)) holders.push(i);
      }
      if (!holders.length) continue;
      // Two offers in one couple: half the time one plan covers everybody.
      const policy = holders[0]!;
      const joint = holders.length > 1 && family[policy]! < 0.5;
      // Below about twice the poverty line, children usually qualify for public coverage.
      const spouses = logistic(0.6 + 1.5 * (lnFpl - Math.log(1.7)));
      const children = logistic(0.2 + 2.2 * (lnFpl - Math.log(2.1)));
      for (let i = start; i < end; i++) {
        if (!open(i)) continue;
        const holds = holders.includes(i);
        // One draw per family, so siblings are covered together.
        const included = !holds && family[policy]! < (pop.age[i]! >= 26 ? spouses : children);
        if (!holds && !included) continue;
        covered += 1;
        if (!write) continue;
        main[i] = COV.employer;
        holder[i] = holds && !joint ? i : policy;
      }
    }
    return covered;
  };
  let lo = -8;
  let hi = 8;
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (coverFamilies(mid, false) > agents(T.employer)) hi = mid;
    else lo = mid;
  }
  coverFamilies(lo, true);

  // Medicaid, then CHIP for children a little above the Medicaid line.
  const rules = P.medicaidRules;
  const withChildren = new Uint8Array(pop.households.n);
  for (let i = 0; i < n; i++) if (pop.age[i]! < 19) withChildren[pop.household[i]!] = 1;
  scores.fill(NaN);
  for (let i = 0; i < n; i++) {
    if (!open(i) || pop.age[i]! >= 65) continue;
    const fpl = fplOf(i);
    const child = pop.age[i]! < 19;
    const rule = child
      ? rules.child
      : pop.gaveBirth[i]
        ? rules.birth
        : withChildren[pop.household[i]!]
          ? rules.parent
          : rules.otherAdult;
    if (fpl > rule.limit && !has(i, 'disability')) continue;
    scores[i] =
      -2.6 * (fpl - rule.usual) +
      (child ? 0.9 : 0) +
      (pop.age[i] === 0 ? 2 : 0) +
      (pop.gaveBirth[i] ? 4 : 0) +
      (has(i, 'disability') ? 3 : 0) +
      (has(i, 'seriousMentalIllness') ? 1 : 0) +
      0.25 * pop.frailty[i]! +
      // People who rarely see a doctor often never sign up, even when they qualify.
      P.signUpEffect * pop.careSeeking[i]!;
  }
  enrol(scores, draws(6), agents(T.medicaid), (i) => (main[i] = COV.medicaid));
  scores.fill(NaN);
  for (let i = 0; i < n; i++) {
    const fpl = fplOf(i);
    if (open(i) && pop.age[i]! < 19 && fpl > 1 && fpl < 4.5) scores[i] = -0.8 * Math.abs(fpl - 2);
  }
  enrol(scores, draws(7), agents(T.chip), (i) => (main[i] = COV.chip));

  // Self-bought plans: more likely with a subsidy, for the well-off self-employed, with age
  // and with a health problem.
  scores.fill(NaN);
  for (let i = 0; i < n; i++) {
    if (!open(i) || pop.age[i]! >= 65) continue;
    const fpl = fplOf(i);
    if (fpl < 0.9) continue;
    scores[i] =
      P.nongroupPull[fpl < 2.5 ? 0 : fpl > 4 ? 2 : 1]! +
      0.022 * (pop.age[i]! - 35) +
      P.nongroupSelection.frailty * pop.frailty[i]! +
      P.nongroupSelection.careSeeking * pop.careSeeking[i]!;
  }
  enrol(scores, draws(8), agents(T.nongroup), (i) => {
    main[i] = COV.nongroup;
    holder[i] = i;
  });

  // Medicare members choose between the public plan and private Medicare Advantage,
  // and the poorest also hold Medicaid.
  const inMedicare = (i: number): boolean => main[i] === COV.medicare;
  scores.fill(NaN);
  for (let i = 0; i < n; i++)
    if (inMedicare(i))
      scores[i] =
        -2.4 * (fplOf(i) - 1.1) +
        (has(i, 'disability') ? 0.9 : 0) +
        (has(i, 'dementia') ? 0.7 : 0) +
        0.2 * pop.frailty[i]!;
  enrol(scores, draws(9), agents(T.dual), (i) => (extra[i] = EXTRA.medicaid));
  scores.fill(NaN);
  for (let i = 0; i < n; i++)
    if (inMedicare(i)) scores[i] = -0.25 * Math.log(fplOf(i)) - 0.12 * pop.frailty[i]!;
  enrol(
    scores,
    draws(10),
    agents(T.medicare * P.medicareAdvantageShare),
    (i) => (main[i] = COV.medicareAdvantage),
  );
  const supplement = draws(11);
  for (let i = 0; i < n; i++) {
    if (!inMedicare(i) || extra[i] !== EXTRA.none) continue;
    const richer = Math.min(1.5, fplOf(i) / 3);
    const [medigap, retiree, none] = P.medicareSupplement as [number, number, number];
    const choice = pick(supplement[i]!, [medigap * richer, retiree * richer, none]);
    extra[i] = [EXTRA.medigap, EXTRA.retiree, EXTRA.none][choice]!;
  }
  return map;
}
