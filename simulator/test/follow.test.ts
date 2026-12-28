// Hospitals followed over the years: does the method find the truth where the truth is known, and is
// what the page says about the real ones true?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Change } from '../src/claims.ts';
import {
  afterCosts,
  afterMoney,
  type Flows,
  type Followed,
  largerPart,
  type PaidByPlans,
  type PeriodReport,
  pricesAfterCosts,
  type Step,
  type Tested,
  timing,
  whenFuller,
  yearly,
} from '../src/follow.ts';
import { evidence, nhe, overTime, raw } from '../src/load.ts';
import { Rng } from '../src/rng.ts';

const day = (year: number, month = 0): number => Date.UTC(year, month, 1) / 864e5;
const nothing: Flows = {
  ...{ stays: 0, days: 0, medicareStays: 0, medicareBasic: 0, inpatient: 0, outpatient: 0 },
  ...{ medicaid: 0, income: 0, medicaidIncome: 0, spending: 0, payroll: 0, temporary: 0 },
};

test('reports that run from July to June are divided between two years', () => {
  const report = (year: number, income: number): PeriodReport => ({
    ...nothing,
    income,
    from: day(year, 6),
    to: day(year + 1, 6) - 1,
  });
  const h = { reports: [report(2017, 100), report(2018, 200)] } as Followed;
  const { income, covered } = yearly(h, [2018, 2018]);
  assert.equal(covered, 1);
  assert.ok(income > 150 && income < 151.5, `${income}`);
  // Half a year still says what a whole one brings in.
  const half = yearly(h, [2019, 2019]);
  assert.ok(Math.abs(half.covered - 0.5) < 0.01 && Math.abs(half.income - 200) < 0.5);
});

interface Truth {
  /** The part of extra money that is spent, and the part of extra costs that comes back. */
  spent: number;
  back: number;
  /** How much of that happens in a year. 1 is at once. */
  speed?: number;
  /** % that private prices rise for each 1% of extra costs, and how many years later. */
  priced?: number;
  delay?: number;
  /** How much some hospitals keep growing every year, in everything at once. */
  lasting?: number;
  /** The part of all spending that stays the same if more people come. */
  fixed?: number;
}
/**
 * A made-up country. Money comes from Medicaid, which raises its pay in some states and at some
 * hospitals, and from other payers. Costs rise by themselves, most of all in 2021 and 2022, when
 * temporary staff are dear. All of that differs by hospital, and so do the things that can fool the
 * method: harder cases that cost more and bring in more, money booked under another payer, more
 * patients, longer stays, and mistakes in the reports.
 */
function madeUp(truth: Truth, seed = 1): Followed[] {
  const { spent, back, speed = 1, priced = 0, delay = 0, lasting = 0, fixed = 0 } = truth;
  const rng = new Rng().seed(seed, 2, 3);
  const some = (low: number, high: number): number => low + (high - low) * rng.next();
  const event = (chance: number, low: number, high: number): { from: number; size: number } =>
    rng.next() < chance
      ? { from: Math.floor(some(2017, 2026)), size: some(low, high) }
      : { from: Infinity, size: 0 };
  const scarce: Record<number, number> = { 2021: 0.6, 2022: 1, 2023: 0.6, 2024: 0.4 };
  return Array.from({ length: 45 }, (_, s) => {
    const program = event(0.8, 0.2, 0.9);
    return Array.from({ length: 60 }, (_, k): Followed => {
      const size = 2e8 * Math.exp(0.8 * rng.normal());
      const part = some(0.05, 0.4);
      const takesPart = rng.next() < 0.7 ? some(0.5, 1.5) : 0;
      const [own, label] = [event(0.3, -0.5, 0.6), event(0.2, -0.1, 0.1)];
      const [nurses, trend, place] = [some(0, 0.08), lasting * rng.normal(), 0.3 * rng.normal()];
      const now = { harder: 0, others: 0, costs: 0, more: 0, longer: 0, visits: 0, poorer: 0 };
      const answer = { spending: 0, income: 0 };
      const extraCosts: number[] = [];
      const reports = Array.from({ length: 17 }, (_, n) => 2008 + n).map((year) => {
        const walk = (what: keyof typeof now, step: number): number =>
          (now[what] += step * rng.normal());
        now.harder += trend;
        const harder = Math.exp(walk('harder', 0.03));
        const more = Math.exp(walk('more', 0.02));
        const [longer, visits] = [Math.exp(walk('longer', 0.02)), Math.exp(walk('visits', 0.02))];
        const medicaid = within(part * Math.exp(walk('poorer', 0.04)), 0.03, 0.6);
        const since = ({ from, size }: typeof own): number => (year >= from ? size : 0);
        const raise = medicaid * (since(program) * takesPart + since(own));
        const money = raise + (1 - medicaid) * walk('others', 0.04);
        const temporary = 0.005 + nurses * (scarce[year] ?? 0);
        const costs = walk('costs', 0.03) + temporary;
        extraCosts[year] = costs;
        answer.spending += speed * (spent * money - answer.spending);
        answer.income += speed * (back * costs - answer.income);
        const treated = more * ((1 + visits) / 2);
        const care = size * harder * treated * 1.04 ** (year - 2016);
        const work = care * (1 - fixed + fixed / treated);
        const slip = (): number => 1 + 0.015 * rng.normal();
        const staff = 1 + costs - temporary + answer.spending;
        return {
          ...{ from: day(year), to: day(year + 1) - 1, medicareStays: 1e3 * more },
          // Medicare's basic price shows only part of how much harder the cases got.
          medicareBasic: 1e7 * more * Math.sqrt(harder),
          ...{ stays: 1e4 * more, days: 5e4 * more * longer },
          ...{ inpatient: 2 * size * more, outpatient: 2 * size * more * visits },
          medicaid: 2 * size * more * (1 + visits) * medicaid,
          income: care * (1 + money + answer.income) * slip(),
          medicaidIncome: care * Math.max(0.01, 0.8 * medicaid + raise + since(label)),
          ...{ spending: work * (staff + temporary) * slip(), payroll: (work * staff) / 2 },
          temporary: work * temporary,
        };
      });
      // What private plans paid in three years of claims, which leave some doubt.
      const claims = (first: number): PaidByPlans => {
        const costs = [0, 1, 2].reduce((s, n) => s + extraCosts[first - delay + n]! / 3, 0);
        const price = 2.4 * Math.exp(place + priced * costs + 0.08 * rng.normal());
        return { price, perVisit: price, perStay: price, seen: 5 };
      };
      const id = `${s}-${k}`;
      return {
        ...{ id, state: `${s}`, area: id, owner: 'n', company: id, reports: reports.slice(8) },
        claims: { 4: claims(2018), 5: claims(2020) },
      };
    });
  }).flat();
}
const within = (x: number, low: number, high: number): number => Math.max(low, Math.min(high, x));

const sure = ({ change, give }: Change): boolean => Math.abs(change) > give;
const holds = ({ change, give }: Change, truth: number): boolean => Math.abs(change - truth) < give;
const say = (x: unknown): string => JSON.stringify(x);

test('in a made-up country the method finds what hospitals do with money and with costs', () => {
  for (const truth of [
    { spent: 0.6, back: 0.2 },
    { spent: 0, back: 0 },
    { spent: 1, back: 1 },
  ]) {
    const country = madeUp(truth);
    const [money, costs] = [afterMoney(country).passed, afterCosts(country).passed];
    const strict = afterCosts(country, { push: largerPart }).passed;
    const found = say({ truth, money, costs, strict });
    assert.ok(money.give < 0.1 && costs.give < 0.2, `too vague: ${found}`);
    // Harder cases still show a little. So both read too high, by some 10 and 20 cents of a dollar.
    const [over, more] = [money.change - truth.spent, costs.change - truth.back];
    assert.ok(over > -0.05 && over < 0.15 && more > -0.05 && more < 0.25, found);
    // Counted this way harder cases drop out, but new staff do not, and it reads too low.
    assert.ok(strict.change < truth.back + 0.1, found);
  }
});

test('in a made-up country prices follow costs only if they really do', () => {
  const ask = (priced: number, delay = 0): Change[] =>
    pricesAfterCosts(madeUp({ spent: 0.6, back: 0, priced, delay })).slice(0, 2);
  const [none, atOnce, later] = [ask(0), ask(0.5), ask(0.5, 2)];
  const found = say({ none, atOnce, later });
  for (const x of none) assert.ok(holds(x, 0) && x.give < 1, found);
  // The earlier years show prices that take time, and the years of the claims those that do not.
  // Half of 10% would be 5%, but part of what spending grows by has other reasons.
  assert.ok(sure(later[0]!) && sure(atOnce[1]!), found);
});

test('in a made-up country the timing shows who follows whom, unless some just keep growing', () => {
  const find = (truth: Omit<Truth, 'speed'>): { costsFollow: Change; incomeFollows: Change } => {
    const { afterIncome, afterSpending } = timing(madeUp({ ...truth, speed: 0.35 }), 2);
    return { costsFollow: afterIncome.spending, incomeFollows: afterSpending.income };
  };
  const neither = find({ spent: 0, back: 0 });
  assert.ok(holds(neither.costsFollow, 0) && holds(neither.incomeFollows, 0), say(neither));
  const money = find({ spent: 0.8, back: 0 });
  assert.ok(sure(money.costsFollow) && holds(money.incomeFollows, 0), say(money));
  const costs = find({ spent: 0, back: 0.8 });
  assert.ok(holds(costs.costsFollow, 0) && sure(costs.incomeFollows), say(costs));
  // This is why timing alone proves nothing.
  const growing = find({ spent: 0, back: 0, lasting: 0.03 });
  assert.ok(sure(growing.costsFollow) && sure(growing.incomeFollows), say(growing));
});

test('in a made-up country more patients cost as much more as they really do', () => {
  for (const fixed of [0, 0.4, 0.8]) {
    const { spending } = whenFuller(
      madeUp({ spent: 0.6, back: 0, fixed }),
      [2018, 2019],
      [2023, 2024],
    );
    assert.ok(spending.give < 0.1, say({ fixed, spending }));
    assert.ok(Math.abs(spending.change - (1 - fixed)) < 0.12, say({ fixed, spending }));
  }
});

const { prices, money, costs, years } = overTime;
const inYearOf = (year: number): (typeof years)[number] => years.find((x) => x.year === year)!;
const step = ({ path }: Tested, when: number): Step => path.find((x) => x.when === when)!;

test('the model uses what these hospitals did with money and with costs', () => {
  const { costFollowsRevenue, forProfitCostFollowsRevenue } = raw.finance.hospital;
  const [spent, back] = [costFollowsRevenue.v, raw.levers.adminPassThrough.v];
  assert.ok(holds(money.owners.all.passed, spent) && holds(money.owners.n.passed, spent));
  assert.ok(holds(step(money, 3).spending, spent));
  // Too few for-profit hospitals had a jump to say much. The number comes from a published study.
  assert.ok(holds(money.owners.f.passed, forProfitCostFollowsRevenue.v));
  assert.ok(Math.abs(costs.owners.all.passed.change - back) < 0.05, `${back}`);
  const strict = costs.otherwise.find((x) => x.label.startsWith('Only as a larger part'))!;
  assert.ok(holds(strict, back) && strict.change < 0);
  // The model lowers what private plans pay by 20 cents for each new dollar from Medicare. New money
  // from Medicaid did no more than that, and maybe nothing.
  const { phi, total } = nhe.matrix['2023'].hospital;
  const shifted = (-raw.levers.costShift.v * money.owners.all.income.change * total) / phi;
  for (const x of [0, shifted]) assert.ok(holds(prices.afterMoney, x), `${x}`);
});

test('what the page says about prices after costs is what the claims show', () => {
  // If prices followed costs by half, the method would show it. See the made-up country.
  const byHalf = pricesAfterCosts(madeUp({ spent: 0.6, back: 0, priced: 0.5, delay: 2 }))[0]!;
  const [slow, quick, ...others] = prices.afterCosts;
  for (const x of [slow!, quick!]) {
    assert.ok(holds(x, 0) && x.hospitals > 1500, say(x));
    assert.ok(x.change + x.give < byHalf.change, say({ x, byHalf }));
  }
  for (const x of others) assert.ok(holds(x, 0), say(x));
  assert.ok(holds(prices.afterStaff, 0));
  // Where care was dear to begin with, prices grew a little less, not more.
  assert.ok(prices.ifExpensive.change < 0 && sure(prices.ifExpensive));
  assert.ok(prices.places.stillHigh > 0.9 && prices.places.hospitals > 600);
});

test('what the page says about money and costs is what the hospitals report', () => {
  // Nothing moves before the jump. Then spending follows, further every year, but stays behind.
  for (const when of [-2, -1])
    for (const x of [step(money, when).income, step(money, when).spending])
      assert.ok(holds(x, 0), say(x));
  const [first, second, third] = [1, 2, 3].map((when) => step(money, when));
  assert.ok(first!.spending.change < second!.spending.change);
  assert.ok(second!.spending.change < third!.spending.change);
  for (const x of [first!, second!, third!]) {
    assert.ok(sure(x.income) && sure(x.spending), say(x));
    assert.ok(x.spending.change < x.income.change, say(x));
  }
  const [low, high] = money.withoutOneState;
  assert.ok(low > 0.45 && high < 0.6);
  // Costs for temporary staff brought in little, and later not more.
  assert.ok(costs.owners.all.passed.change < 0.3 && holds(costs.owners.all.passed, 0));
  assert.ok(step(costs, 2023).income.change < step(costs, 2021).income.change);
});

test('a hospital that treats 10% more people spends 6% to 7% more', () => {
  for (const { cases, spending, payroll } of overTime.fuller) {
    assert.ok(cases > 2500 && spending.give < 0.05, say({ cases, spending }));
    assert.ok(spending.change > 0.6 && spending.change < 0.75, say(spending));
    // Staff are no less fixed than the rest.
    assert.ok(Math.abs(payroll.change - spending.change) < 0.05, say(payroll));
  }
});

test('raises and cuts in what Medicaid pays are counted apart', () => {
  const { jumps, raises } = money.owners.all;
  assert.ok(raises!.cases > jumps! / 2 && raises!.cases < jumps!, say({ jumps, raises }));
  // A typical raise is worth a few percent of what a hospital spends in a year.
  assert.ok(raises!.usual > 0.02 && raises!.usual < 0.08);
  const kinds = ['n', 'f', 'g'] as const;
  assert.equal(
    kinds.reduce((s, k) => s + money.owners[k].raises!.cases, 0),
    raises!.cases,
  );
});

test('published reports describe the same years', () => {
  assert.ok(inYearOf(2022).temporary > 3 * inYearOf(2019).temporary);
  assert.ok(inYearOf(2024).temporary > 1.5 * inYearOf(2019).temporary);
  // RAND's third and fourth reports give the same price for 2018.
  const { earlierClaims, sameEmployers } = evidence.overTime as Record<string, { v: number[] }>;
  assert.equal(earlierClaims!.v.at(-1), sameEmployers!.v[0]);
  // Its fourth has more claims from states with low prices, so prices seem to fall and rise again.
  const { claims } = overTime;
  const ratio = (round: 3 | 4 | 5): number => claims[round].paid / claims[round].medicare;
  assert.ok(ratio(4) < ratio(3) && ratio(4) < ratio(5), say(claims));
});

test('nothing is saved by hospital, only averages, and raises by state', () => {
  const lists = (x: unknown): unknown[][] =>
    typeof x !== 'object' || x === null
      ? []
      : [...(Array.isArray(x) ? [x as unknown[]] : []), ...Object.values(x).flatMap(lists)];
  const { places, ...raises } = overTime.raises;
  for (const list of lists({ ...overTime, raises })) assert.ok(list.length <= 10);
  assert.doesNotMatch(JSON.stringify(overTime), /"\d{6}"/);
  // The one long list has a row for each state and year. It comes from public reports, not from RAND.
  const columns = ['cuts', 'judged', 'money', 'raises', 'state', 'year'];
  for (const p of places) {
    assert.deepEqual(Object.keys(p).sort(), columns);
    assert.match(p.state, /^[A-Z]{2}$/);
  }
  assert.equal(new Set(places.map((p) => `${p.state} ${p.year}`)).size, places.length);
});
