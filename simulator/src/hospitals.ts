// Hospital finances, hospital by hospital.
//
// A small market holds only a handful of simulated patients, too few to judge a hospital's
// books. So each real hospital gets a part of the care that all simulated patients use. How large
// a part, payer by payer, follows from its own report, and so does the share of its income that
// it keeps today. Its private price is the one in insurance claims, where they show it.
//
// Costs are not fixed. Hospitals that take in more per patient spend more per patient, and
// hospitals that take in less find ways to spend less (White and Wu; MedPAC). This is why
// high private prices end up as high costs, and why a price cut lowers costs over time.
import type { Baseline } from './accounts.ts';
import { targetOf } from './accounts.ts';
import { type Book, BOOKS } from './filings.ts';
import type { Hospital } from './markets.ts';
import type { Policy } from './policy.ts';
import {
  commercialMultiple,
  hospitalIndex,
  openExtra,
  openPrice,
  type PriceBook,
} from './prices.ts';
import type { Outcome } from './simulate.ts';
import { INCOME_BANDS, spendAt } from './simulate.ts';
import { COV, COVERAGES, PAYERS } from './types.ts';
import { afterSavings } from './year.ts';

const bookOf = (coverage: number): Book =>
  coverage === COV.employer || coverage === COV.nongroup
    ? 'private'
    : coverage === COV.medicare
      ? 'medicare'
      : coverage === COV.medicareAdvantage
        ? 'advantage'
        : coverage === COV.medicaid || coverage === COV.chip
          ? 'medicaid'
          : coverage === COV.uninsured
            ? 'uninsured'
            : 'other';

export interface HospitalBooks {
  hospital: Hospital;
  /** Care delivered, $ at Medicare prices. */
  units: number;
  revenue: number;
  cost: number;
  margin: number;
  /** Average private price as a multiple of Medicare. */
  privatePrice: number;
  /** Private share of care delivered. */
  privateShare: number;
  /** Margin on traditional Medicare patients. */
  medicareMargin: number;
  /** Margin on everyone else, MedPAC's measure of financial pressure. */
  otherMargin: number;
}

export interface HospitalReport {
  books: HospitalBooks[];
  revenue: number;
  cost: number;
  margin: number;
  medicareMargin: number;
  /** Payment-to-cost ratio by payer group. */
  paymentToCost: Record<Book, number>;
  /** Average cost of one unit of care, in multiples of what Medicare pays for it. */
  unitCost: number;
}

/**
 * National hospital volume and money by payer group, with care paid by programs outside the
 * model (workers' compensation, state and local programs).
 */
function nationalBooks(
  base: Baseline,
  o: Outcome,
): { units: Record<Book, number>; money: Record<Book, number>; privateMix: Map<number, number> } {
  const { world } = base;
  const K = world.items.length;
  const units = Object.fromEntries(BOOKS.map((b) => [b, 0])) as Record<Book, number>;
  const money = { ...units };
  const privateMix = new Map<number, number>();
  for (let c = 0; c < COVERAGES.length; c++)
    for (const item of world.items) {
      if (item.side !== 'hospital') continue;
      const share = item.sectors.find(([s]) => s === 'hospital')?.[1] ?? 0;
      const book = bookOf(c);
      const value = o.value[c * K + item.index]! * share;
      units[book] += value;
      if (book === 'private') privateMix.set(item.index, (privateMix.get(item.index) ?? 0) + value);
      for (let b = 0; b < INCOME_BANDS.length; b++)
        for (let q = 0; q < PAYERS.length; q++)
          money[book] += o.spend[spendAt(world, c, b, item.index, q)]! * share;
    }
  const outside = targetOf(base.targets, 'hospital', 'other');
  units.other += outside / 1.3;
  money.other += outside;
  return { units, money, privateMix };
}

/** Where the money that private plans pay hospitals goes, $ a year. */
export interface PrivateDollar {
  paid: number;
  /** Cost of the private patients' own care. */
  own: number;
  /** Cost of other patients that is not covered. Medicare includes private Medicare plans. */
  medicare: number;
  medicaid: number;
  uninsured: number;
  /** What remains: most of the hospitals' surplus. */
  left: number;
  /**
   * If private prices had to make up for other payers: how much higher they would be at a hospital
   * with one percentage point more Medicare and Medicaid patients, for the same income per patient.
   */
  perPoint: number;
}

/** Costs here are all that hospitals spend, shared out by how much care each patient gets. */
export function privateDollar(base: Baseline): PrivateDollar {
  const { units, money } = nationalBooks(base, base.outcome);
  const sum = (x: Record<Book, number>, books: readonly Book[] = BOOKS): number =>
    books.reduce((s, b) => s + x[b], 0);
  const { operatingMargin } = base.world.params.finance.hospital;
  const cost = ((1 - operatingMargin) * sum(money)) / sum(units);
  const unpaid = (...books: Book[]): number => cost * sum(units, books) - sum(money, books);
  const paid = money.private;
  const own = cost * units.private;
  const medicare = unpaid('medicare', 'advantage');
  const medicaid = unpaid('medicaid');
  const uninsured = unpaid('uninsured');
  const publicBooks: Book[] = ['medicare', 'advantage', 'medicaid'];
  const publicPrice = sum(money, publicBooks) / sum(units, publicBooks);
  const privateShare = units.private / sum(units);
  return {
    paid,
    own,
    medicare,
    medicaid,
    uninsured,
    left: paid - own - medicare - medicaid - uninsured,
    // Each patient swapped loses the difference in price, spread over the private patients left.
    perPoint: (0.01 * (1 - publicPrice / (paid / units.private))) / privateShare,
  };
}

/** Average private price at one hospital: over its insurers, funding types and services. */
function privatePriceAt(
  base: Baseline,
  book: PriceBook,
  policy: Policy,
  hospital: Hospital,
  mix: Map<number, number>,
): number {
  const { world } = base;
  const P = world.params;
  const market = world.map.markets[hospital.market]!;
  let total = 0;
  let paid = 0;
  for (let k = 0; k < book.insurers; k++)
    for (const self of [false, true]) {
      const people =
        market.insurerShare[k]! *
        (self ? P.markets.selfInsuredShare : 1 - P.markets.selfInsuredShare);
      const urgent = book.urgent[hospital.id]!;
      const place = book.chosen
        ? { normal: urgent, urgent, chosen: { planned: urgent, other: urgent } }
        : { normal: book.hospital[hospitalIndex(book, hospital.id, k, self)]!, urgent };
      const { openDoors: doors } = policy;
      for (const [index, value] of mix) {
        const item = world.items[index]!;
        const takes = doors
          ? openPrice(P.markets, doors, item, place) + openExtra(P.markets, doors, item, place)
          : place.normal;
        total += people * value;
        paid += people * value * commercialMultiple(P.levers, item, takes, policy);
      }
    }
  return paid / total;
}

export function hospitalsToday(base: Baseline, book: PriceBook, policy: Policy): HospitalReport {
  return settleBooks(base, base.outcome, book, policy, null);
}

export function hospitalsUnder(
  base: Baseline,
  today: HospitalReport,
  outcome: Outcome,
  book: PriceBook,
  policy: Policy,
): HospitalReport {
  return settleBooks(base, outcome, book, policy, today);
}

function settleBooks(
  base: Baseline,
  outcome: Outcome,
  book: PriceBook,
  policy: Policy,
  today: HospitalReport | null,
): HospitalReport {
  const { world } = base;
  const F = world.params.finance.hospital;
  const { units, money, privateMix } = nationalBooks(base, outcome);

  const { hospitals } = world.map;
  const sum = <T>(list: readonly T[], f: (x: T) => number): number =>
    list.reduce((s, x) => s + f(x), 0);
  const price = Object.fromEntries(
    BOOKS.map((b) => [b, units[b] > 0 ? money[b] / units[b] : 0]),
  ) as Record<Book, number>;

  // Each payer's patients, spread over the hospitals the way the reports say. People who get a
  // private plan under a policy keep going where uninsured people go today.
  const joined =
    policy.coverUninsured || (policy.bigBills && !policy.singlePayer)
      ? units.private - nationalBooks(base, base.outcome).units.private
      : 0;
  // With one price for all, patients who can choose go to cheaper hospitals.
  const here = ({ care, id }: Hospital, b: Book): number =>
    care[b] * (b === 'private' ? (book.chosen?.busy[id] ?? 1) : 1);
  const all = Object.fromEntries(
    BOOKS.map((b) => [b, sum(hospitals, (h) => here(h, b))]),
  ) as Record<Book, number>;
  const rows = hospitals.map((hospital) => {
    const part = (b: Book): number => here(hospital, b) / all[b];
    const care = Object.fromEntries(BOOKS.map((b) => [b, units[b] * part(b)])) as Record<
      Book,
      number
    >;
    care.private += joined * (part('uninsured') - part('private'));
    return { hospital, care, local: privatePriceAt(base, book, policy, hospital, privateMix) };
  });
  // Scale local prices so private revenue adds up to the national figure.
  const scale = money.private / sum(rows, (r) => r.care.private * r.local);
  const books = rows.map(({ hospital, care, local }): HospitalBooks => {
    const units = sum(BOOKS, (b) => care[b]);
    return {
      hospital,
      units,
      revenue: sum(BOOKS, (b) => care[b] * (b === 'private' ? local * scale : price[b])),
      cost: 0,
      margin: 0,
      privatePrice: local * scale,
      privateShare: care.private / units,
      medicareMargin: 0,
      otherMargin: 0,
    };
  });

  const revenue = sum(books, (b) => b.revenue);
  const totalUnits = sum(books, (b) => b.units);
  if (!today) {
    // What a hospital keeps is what it reports, moved a little so that all of them together keep
    // the published share. Without usable accounts it is taken to be average.
    const known = books.filter((b) => b.hospital.margin !== undefined);
    const usual = sum(known, (b) => b.revenue * b.hospital.margin!) / sum(known, (b) => b.revenue);
    for (const b of books)
      b.cost =
        b.revenue *
        (1 - F.operatingMargin - F.marginSpread * ((b.hospital.margin ?? usual) - usual));
  } else {
    // Work that is no longer needed goes. Beyond that, costs follow the money in part.
    const { needed } = afterSavings(world.params, policy, 'hospital');
    books.forEach((b, j) => {
      const before = today.books[j]!;
      const follow =
        policy.costFollowsRevenue ??
        (b.hospital.filing.owner === 'f' ? F.forProfitCostFollowsRevenue : F.costFollowsRevenue);
      const volume = b.units / before.units;
      const change = b.revenue / (before.revenue * volume * needed);
      const response = Math.max(1 - F.efficientCostGap, change ** follow);
      b.cost = (before.cost - (1 - needed) * before.revenue) * volume * response;
    });
  }

  const cost = sum(books, (b) => b.cost);
  // MedPAC measures cost per Medicare patient; the rest is overhead no patient bill explains.
  const unitCost = today
    ? today.unitCost * (cost / totalUnits / (today.cost / sum(today.books, (b) => b.units)))
    : 1 - F.medicareMargin;
  const perUnitCost = cost / totalUnits;
  books.forEach((b, j) => {
    b.margin = 1 - b.cost / b.revenue;
    b.medicareMargin = 1 - (unitCost * (b.cost / b.units)) / perUnitCost / price.medicare;
    const medicareMoney = rows[j]!.care.medicare * price.medicare;
    b.otherMargin =
      1 - (b.cost - medicareMoney * (1 - b.medicareMargin)) / (b.revenue - medicareMoney);
  });
  const paymentToCost = Object.fromEntries(BOOKS.map((b) => [b, price[b] / unitCost])) as Record<
    Book,
    number
  >;
  return {
    books,
    revenue,
    cost,
    margin: 1 - cost / revenue,
    medicareMargin: 1 - unitCost / price.medicare,
    paymentToCost,
    unitCost,
  };
}

/** The hospitals MedPAC counts: general ones that Medicare pays by the case. */
export const paidByCase = (r: HospitalReport): HospitalBooks[] =>
  r.books.filter((b) => b.hospital.filing.kind === 'g');

/** Operating margin at a given percentile of the hospitals MedPAC counts. */
export function marginAt(r: HospitalReport, p: number): number {
  const list = paidByCase(r)
    .map((b) => b.margin)
    .sort((a, b) => a - b);
  return list[Math.round(p * (list.length - 1))]!;
}

/** How many hospitals have an operating margin below a threshold. */
export const hospitalsBelow = (r: HospitalReport, margin: number): number =>
  r.books.filter((b) => b.margin < margin).length;
