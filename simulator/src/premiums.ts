// What families pay for insurance, and who helps them.
//
// Today an employer pays most of the premium in place of a raise, and nobody is taxed on that money.
// On an exchange each family buys its own plan. The employer pays out what the plan costs today, and
// that pay is taxed like any other. The tax, together with what already helps people who buy a plan
// for themselves, pays for help with the premiums. So the government spends as much as it does now.
//
// Everything here is by household, $ a year.
import type { Flow } from './flows.ts';
import type { Policy } from './policy.ts';
import { INCOME_BANDS } from './simulate.ts';
import { bandOf, COV } from './types.ts';
import { expectedShares, type World } from './world.ts';

/** What insurers on an exchange may go by. None of the two lets them ask who is ill. */
export type PriceRule = 'age' | 'same';
/** Who gets help with the premium: whoever pays much for the income, or everybody alike. */
export type Help = 'need' | 'equal';

/** Income groups of the Treasury's table, as multiples of the poverty line. */
const TAX_BANDS = [0, 2, 3, 4, 5, 6, 7, 8];
/** From this age on people count as adults on the US exchanges, and in the Netherlands. */
const ADULT = { age: 21, same: 18 } as const;
const M = 1e6;

const total = (list: Float64Array): number => list.reduce((s, x) => s + x, 0);
/** The number at which a sum that grows with it reaches what is wanted. */
function solve(wanted: number, sum: (x: number) => number, most: number): number {
  let [low, high] = [0, most];
  for (let k = 0; k < 50; k++) {
    const x = (low + high) / 2;
    if (sum(x) < wanted) low = x;
    else high = x;
  }
  return (low + high) / 2;
}

/** What private plans take in a year, $: those that employers pay for, and those of people themselves. */
export function premiumsIn(flows: readonly Flow[]): { employers: number; own: number } {
  const out = { employers: 0, own: 0 };
  for (const { to, amount } of flows) {
    const [payer, group, , kind] = to.split('/');
    if (payer !== 'payer' || group !== 'private' || kind === 'supplement') continue;
    out[kind === 'nongroup' ? 'own' : 'employers'] += amount;
  }
  return out;
}

/** How people who would buy on the exchange are insured today, and what it costs. */
export interface Before {
  /** Everybody with private insurance or none, by household. */
  buyers: number[][];
  /** What employers pay for the household's plans, and the part of it they take out of pay. */
  byEmployer: Float64Array;
  fromPay: Float64Array;
  /** The tax that nobody pays on that money. */
  taxBreak: Float64Array;
  /** What plans of its own cost, and what the government adds. */
  own: Float64Array;
  credits: Float64Array;
  /** What an employer pays for one person, and the part of it that would be tax, by income. */
  single: number;
  taxedAt: (fpl: number) => number;
}

/**
 * What each member of a family pays for the same plan, if a 21-year-old, or any adult, pays 1. Only
 * some of its children count.
 */
export function pricesByAge(
  { priceByAge, childrenCounted }: World['params']['coverage'],
  rule: PriceRule,
  ages: readonly number[],
): number[] {
  if (rule === 'same') return ages.map((age) => (age < ADULT.same ? 0 : 1));
  const last = priceByAge.length - 1;
  const out = ages.map((age) => priceByAge[Math.max(0, Math.min(last, age - 14))]!);
  const children = ages
    .map((age, at) => ({ at, age }))
    .filter((x) => x.age < ADULT.age)
    .sort((a, b) => b.age - a.age);
  for (const { at } of children.slice(childrenCounted)) out[at] = 0;
  return out;
}

/** The part of the bills that each person's plan on the exchange pays. */
function planPays({ cov, params, patientShare, plans, pop }: World, policy: Policy): Float64Array {
  const byIncome = policy.exchange?.plans !== undefined;
  const shares = byIncome ? expectedShares(params, pop, cov, plans, policy) : patientShare;
  const { expectedShare } = params.levers.newCoverage;
  return Float64Array.from(
    shares,
    (x, i) => 1 - (!byIncome && cov.main[i] === COV.uninsured ? expectedShare : x),
  );
}

export function premiumsToday(world: World, premiums: { employers: number; own: number }): Before {
  const { cov, params, pop } = world;
  const { household, households, weight } = pop;
  const { employer, financing } = params.finance;
  const H = households.n;
  const none = (): Float64Array => new Float64Array(H);
  const buyers = Array.from({ length: H }, (): number[] => []);
  /** Members of each policy that an employer pays for, by who holds it. */
  const insured = new Map<number, number>();
  /** How many people in each household have a plan of their own, and in each tax group one from work. */
  const owners = none();
  const workers = new Float64Array(TAX_BANDS.length);
  const group = Array.from(households.fpl, (x) => bandOf(TAX_BANDS, x));
  for (let i = 0; i < pop.n; i++) {
    const c = cov.main[i];
    if (c !== COV.employer && c !== COV.nongroup && c !== COV.uninsured) continue;
    const h = household[i]!;
    buyers[h]!.push(i);
    if (c === COV.nongroup) owners[h]!++;
    if (c !== COV.employer) continue;
    insured.set(cov.holder[i]!, (insured.get(cov.holder[i]!) ?? 0) + 1);
    workers[group[h]!]!++;
  }

  // Employers pay one price for a single person and one for a family, whoever is in it.
  const { familyPlan, familyShare, singleShare } = employer;
  const [byEmployer, fromPay] = [none(), none()];
  let units = 0;
  for (const members of insured.values()) units += members > 1 ? familyPlan : 1;
  const single = premiums.employers / (weight * units);
  for (const [holder, members] of insured) {
    const h = household[holder]!;
    const price = members > 1 ? familyPlan * single : single;
    byEmployer[h]! += price;
    fromPay[h]! += price * (members > 1 ? familyShare : singleShare);
  }

  // The tax break by income follows the Treasury's table, and all of it adds up to its total.
  const { perPerson, since, total: all } = financing.taxBreak;
  const paid = new Float64Array(TAX_BANDS.length);
  byEmployer.forEach((x, h) => (paid[group[h]!]! += x));
  const worth = perPerson.map((x, g) => x * workers[g]!);
  const fit = (all * M * since) / (weight * worth.reduce((s, x) => s + x, 0));
  const rate = worth.map((x, g) => (paid[g]! > 0 ? (fit * x) / paid[g]! : 0));
  const taxBreak = byEmployer.map((x, h) => x * rate[group[h]!]!);

  // Plans of one's own cost what the exchanges charge by age. Help depends on income.
  const counted = buyers.map((list) => {
    const ages = list.filter((i) => cov.main[i] === COV.nongroup).map((i) => pop.age[i]!);
    return pricesByAge(params.coverage, 'age', ages).reduce((s, x) => s + x, 0);
  });
  const own = Float64Array.from(counted);
  const price = premiums.own / (weight * total(own));
  own.forEach((x, h) => (own[h] = x * price));
  const help = (x: number): Float64Array =>
    own.map((cost, h) => Math.min(cost, x * financing.creditsByIncome[group[h]!]! * owners[h]!));
  const budget = Math.min(financing.marketplaceCredits * M, 0.75 * premiums.own) / weight;
  const credits = help(solve(budget, (x) => total(help(x)), 10));
  const taxedAt = (fpl: number): number => rate[bandOf(TAX_BANDS, fpl)]!;
  return { buyers, byEmployer, fromPay, taxBreak, own, credits, single, taxedAt };
}

/** What plans cost on the exchange, and who gets how much help. */
export interface Bought {
  rule: PriceRule;
  help: Help;
  /**
   * What a 21-year-old, or any adult, pays before any help for a plan as good as employers' plans
   * are on average, and the part of the bills that such a plan pays.
   */
  unit: number;
  usual: number;
  /** With help by need, the most a family pays, as a share of its income above the poverty line. With
   * the same for everybody, $ a person. */
  limit: number;
  price: Float64Array;
  helped: Float64Array;
  /** What each person counts for, in the order of the household's buyers. */
  counts: number[][];
}

/** Income above the poverty line once the employer pays out its part of the premium, $. */
export function spareWithRaise({ params, pop }: World, before: Before, h: number): number {
  const { povertyLineEach, povertyLineOne } = params.people;
  const { income, size } = pop.households;
  const raise = before.byEmployer[h]! - before.fromPay[h]!;
  const poverty = povertyLineOne + (size[h]! - 1) * povertyLineEach;
  return Math.max(0, income[h]! + raise - poverty);
}

export function buyOnExchange(
  world: World,
  policy: Policy,
  before: Before,
  /** What plans have to take in, $ a year. */
  needed: number,
  { rule, help }: { rule: PriceRule; help: Help },
): Bought {
  const { age, weight } = world.pop;
  const money = helpMoney(world, before);
  const pays = planPays(world, policy);
  // A plan that pays more of the bills costs more.
  let [usual, workers] = [0, 0];
  world.cov.main.forEach((c, i) => {
    if (c !== COV.employer) return;
    usual += pays[i]!;
    workers++;
  });
  usual /= workers;
  const counts = before.buyers.map((list) =>
    pricesByAge(
      world.params.coverage,
      rule,
      list.map((i) => age[i]!),
    ).map((x, at) => (x * pays[list[at]!]!) / usual),
  );
  const all = Float64Array.from(counts, (list) => list.reduce((s, x) => s + x, 0));
  const unit = needed / (weight * total(all));
  const price = all.map((x) => x * unit);
  const spare = price.map((x, h) => (x > 0 ? spareWithRaise(world, before, h) : 0));
  const helpAt = (x: number): Float64Array =>
    help === 'need'
      ? price.map((cost, h) => Math.max(0, cost - x * spare[h]!))
      : price.map((cost, h) => Math.min(cost, x * before.buyers[h]!.length));
  // The more a family has to pay itself, the less the help costs.
  const limit =
    help === 'need'
      ? solve(-money / weight, (x) => -total(helpAt(x)), 1)
      : solve(money / weight, (x) => total(helpAt(x)), 50_000);
  return { rule, help, unit, usual, limit, price, helped: helpAt(limit), counts };
}

/** What there is to help with premiums if the government spends what it does today, $ a year. */
export const helpMoney = ({ pop }: World, { credits, taxBreak }: Before): number =>
  pop.weight * (total(credits) + total(taxBreak));

/** What people pay to insurers and in tax on their raise, by how they are insured now and by income. */
export function paidByGroup(
  world: World,
  { buyers, taxBreak }: Before,
  { counts, helped, price }: Bought,
): { coverage: number; band: number; premium: number; tax: number }[] {
  const { cov, pop } = world;
  const rows = [COV.employer, COV.nongroup, COV.uninsured].flatMap((coverage) =>
    INCOME_BANDS.map((_, band) => ({ coverage, band, premium: 0, tax: 0 })),
  );
  const row = (coverage: number, band: number) =>
    rows.find((r) => r.coverage === coverage && r.band === band)!;
  buyers.forEach((list, h) => {
    if (list.length === 0) return;
    const band = bandOf(INCOME_BANDS, pop.households.fpl[h]!);
    const all = counts[h]!.reduce((s, x) => s + x, 0);
    const paid = price[h]! - helped[h]!;
    list.forEach((i, at) => {
      if (all > 0) row(cov.main[i]!, band).premium += (pop.weight * paid * counts[h]![at]!) / all;
    });
    row(COV.employer, band).tax += pop.weight * taxBreak[h]!;
  });
  return rows;
}
