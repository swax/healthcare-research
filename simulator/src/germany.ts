// The same care in the United States and in Germany, service by service.
//
// Medicare's own prices above public prices abroad are the largest piece of the gap in
// rootcause.ts. This module checks that piece. Germany is a good place to look, because it
// publishes a price for every kind of hospital stay and for every service of a doctor, and builds
// them on costs that some of its hospitals measure patient by patient. Medicare publishes what it
// pays as well. So the two public prices can be laid side by side, and what a stay takes in both
// countries with them.
//
// Nothing here feeds into the simulated year. What it finds is the ground for the prices abroad in
// params/peers.json, where the other ten countries count too.
import type { Baseline } from './accounts.ts';
import {
  hospitalDay,
  type JobKind,
  type LaborData,
  middle,
  type Role,
  takeApart,
} from './basics.ts';
import type { Filings } from './filings.ts';
import type { Params } from './params.ts';
import { type Setting, summarise, type Summary } from './rootcause.ts';

/** What the care without a night is. */
export const KINDS = {
  operation: 'Operations and procedures',
  scan: 'Scans',
  clinic: 'Visits in a hospital clinic',
  treatment: 'Infusions and radiation',
  emergency: 'Emergency visits',
  watched: 'Patients watched for a day',
} as const;
type Kind = keyof typeof KINDS;

/** What a stay is paid for. */
export const LINES = {
  doctors: 'Doctors',
  nurses: 'Nurses and aides',
  treating: 'Others who treat: laboratory, imaging, therapy, operating rooms',
  offices: 'Offices and managers',
  otherStaff: 'Cleaners, kitchens, technicians',
  supplies: 'Drugs, implants and supplies',
  buildings: 'Buildings and machines',
  bought: 'Everything else that is bought: services, energy, food, insurance',
} as const;
export type Line = keyof typeof LINES;

/** What a new knee is paid for. */
export const KNEE_LINES = {
  doctors: 'Surgeon and anesthesia',
  hands: 'Nurses and everybody else at work on the patient',
  joint: 'The artificial joint',
  supplies: 'Drugs and other supplies',
  room: 'Rooms and machines',
  rest: 'Everything else: offices, upkeep, food, laundry',
} as const;
type KneeLine = keyof typeof KNEE_LINES;

/** Everything spent on health, by kind of care. */
export const SPENT_ON = {
  stays: 'Hospital stays',
  withoutNight: 'Care without a night in a hospital',
  drugs: 'Drugs and medical goods',
  administration: 'Running insurance',
  professionals: 'Dentists, therapists, ambulances',
  longTerm: 'Long-term care',
  rest: 'Public health and the rest',
} as const;
export type SpentOn = keyof typeof SPENT_ON;

/** How Germany pays for a service. */
interface German {
  /** Like a stay: the average of these groups of patients. */
  stay?: string[];
  /** Items on the list of doctors' fees. */
  fees?: Fee[];
  /** Items of which a patient gets one or the other. */
  average?: Fee[];
  materials?: (keyof Params['germany']['fees']['materials'])[];
  /** As part of all that a doctor does for a patient in a quarter of a year. */
  contact?: 'specialist' | 'all';
  emergency?: boolean;
}
type Fee = keyof Params['germany']['fees']['points'];
interface Service {
  name: string;
  kind: Kind;
  count: number;
  hospital: number;
  doctors: number;
  german: German;
  cheapest?: German;
}

export interface Compared {
  name: string;
  /** Times a year with Medicare. */
  count: number;
  /** $, doctors and buildings included: what Medicare pays, and what German plans pay. */
  us: number;
  germany: number;
}
export interface Stay extends Compared {
  kind: 'operation' | 'illness';
  /** What Germany pays for the mildest patients of this kind, $. */
  mildest: number;
}
export interface WithoutNight extends Compared {
  kind: Kind;
  /** What Germany pays if it can be done without a stay there as well, $. */
  cheapest: number;
}
type Both = [us: number, germany: number];

/** From what Americans pay for a kind of care to what Germans pay, $ per person a year. */
export interface Steps {
  us: number;
  /** Private plans pay more than Medicare. */
  aboveMedicare: number;
  /** Medicare pays more than Germany for the same. */
  aboveGermany: number;
  /** What the care of Americans would cost at German prices. */
  atGermanPrices: number;
  germany: number;
  /** How much care Germans get for each unit that Americans get, at the same prices. */
  amount: number;
}

export interface Germany {
  stays: {
    list: Stay[];
    /** What Germany pays where Medicare pays 1: half of the kinds are above it, the average kind,
     * and all of Medicare's patients together. */
    middle: number;
    average: number;
    weighted: number;
    operations: number;
    illnesses: number;
    /** The middle if every American patient were as healthy as the mildest group in Germany. */
    mildest: number;
    /** The middle with other ways to turn euros into dollars. */
    economy: number;
    exchange: number;
    /** Share of Medicare's stays that are compared. */
    covered: number;
    /** The average stay of all patients at public prices, $. */
    whole: Both;
  };
  withoutNight: {
    list: WithoutNight[];
    /** What Germany pays where Medicare pays 1, and the same where nobody stays the night. */
    kinds: Record<Kind, Both>;
    all: number;
    cheapest: number;
    /** Share of what hospitals take in for patients that comes from care without a night. */
    ofHospitals: Both;
  };
  inOffice: { list: Compared[]; all: number };
  /** What an average stay costs, $, line by line. */
  stay: { lines: Record<Line, Both>; total: Both; days: Both; perThousand: Both };
  work: {
    /** Full-time workers for every ten patients in bed. */
    forTen: Both;
    /** Hours of paid work for a patient, each day and for a whole stay. */
    hours: Record<'doctors' | 'nurses' | 'treating' | 'offices' | 'otherStaff', Both>;
    day: Both;
    stay: Both;
    /** What a full-time worker other than a doctor costs in a year, $. */
    worker: Both;
    /** Share of the difference in the cost of these workers that is more people, not more pay. */
    people: number;
    /** All administration of a hospital, bought services included, as a share of its costs. */
    administration: Both;
  };
  knee: { lines: Record<KneeLine, Both>; total: Both; privatePlans: number };
  perPerson: { kinds: Record<SpentOn, Both>; total: Both };
  steps: Record<'stays' | 'withoutNight', Steps>;
  /** What other countries pay for simple care in hospitals where Medicare pays 1. */
  elsewhere: Record<'clinic' | 'scans' | 'emergency', Record<string, number>>;
}

const sum = (list: readonly number[]): number => list.reduce((s, x) => s + x, 0);
const mean = (list: readonly number[]): number => sum(list) / list.length;
/** What Germany pays for a list of services where Medicare pays 1, by what Medicare spends. */
const together = (list: Compared[], german = (x: Compared): number => x.germany): number =>
  sum(list.map((x) => german(x) * x.count)) / sum(list.map((x) => x.us * x.count));

/** Turns German prices into dollars that buy as much. */
function pricesIn(P: Params) {
  const { euro, price, fees, buildings } = P.germany;
  const groups = price.groups as unknown as Record<string, [number, number, number]>;
  /** A stay, with what the state pays for the building, €. */
  const stay = (group: string): number => {
    const [weight, days, nursing] = groups[group]!;
    return weight * price.baseRate + days * nursing * price.nursingDay + buildings;
  };
  const points = (item: Fee): number => fees.points[item] * fees.point;
  const euros = (g: German): number =>
    g.stay
      ? mean(g.stay.map(stay))
      : g.average
        ? mean(g.average.map(points))
        : g.contact
          ? fees.perCase[g.contact] / fees.contactsPerCase
          : g.emergency
            ? fees.emergency
            : sum((g.fees ?? []).map(points)) +
              sum((g.materials ?? []).map((item) => fees.materials[item]));
  return { stay, euros, dollars: (x: number): number => x / euro.living };
}

function compareStays(P: Params): Germany['stays'] {
  const G = P.germany;
  const { stay, dollars } = pricesIn(P);
  const medicare = G.medicareStays as unknown as Record<string, [number, number]>;
  const pairs = G.sameStays as unknown as {
    name: string;
    kind: Stay['kind'];
    levels: [us: string[], german: string[]][];
  }[];
  const list = pairs.map(({ name, kind, levels }): Stay => {
    const rows = levels.map(([us, german]) => ({
      count: sum(us.map((id) => medicare[id]![1])),
      paid: sum(us.map((id) => medicare[id]![0] * medicare[id]![1])) * (1 + G.doctorsOnTop[kind]),
      germany: dollars(mean(german.map(stay))),
    }));
    const count = sum(rows.map((r) => r.count));
    return {
      ...{ name, kind, count },
      us: sum(rows.map((r) => r.paid)) / count,
      germany: sum(rows.map((r) => r.germany * r.count)) / count,
      mildest: rows[0]!.germany,
    };
  });
  const each = (german: (x: Stay) => number): number[] => list.map((x) => german(x) / x.us);
  const plain = each((x) => x.germany);
  const { living, economy, exchange } = G.euro;
  const codes = new Set(pairs.flatMap((p) => p.levels.flatMap(([us]) => us)));
  const { stays, stayCost } = G.usReports;
  return {
    list,
    middle: middle(plain),
    average: mean(plain),
    weighted: together(list),
    operations: together(list.filter((x) => x.kind === 'operation')),
    illnesses: together(list.filter((x) => x.kind === 'illness')),
    mildest: middle(each((x) => x.mildest)),
    economy: (middle(plain) * living) / economy,
    exchange: (middle(plain) * living) / exchange,
    covered: sum([...codes].map((id) => medicare[id]![1])) / medicare.all![1],
    whole: [
      // Hospitals report costs. Medicare pays less than that.
      (stayCost / stays / (1 - P.finance.hospital.medicareMargin)) * (1 + G.doctorsOnTop.all),
      dollars(G.costPerStay[2023] + G.buildings),
    ],
  };
}

function compareDays(P: Params, U: Summary): Germany['withoutNight'] {
  const G = P.germany;
  const { euros, dollars } = pricesIn(P);
  const list = (G.withoutNight as unknown as Service[]).map((s): WithoutNight => {
    const usual = dollars(euros(s.german));
    return {
      ...{ name: s.name, kind: s.kind, count: s.count * 1000 },
      us: s.hospital + s.doctors,
      germany: usual,
      cheapest: s.cheapest ? dollars(euros(s.cheapest)) : usual,
    };
  });
  const lowest = (x: Compared): number => (x as WithoutNight).cheapest;
  const hospital = U.care.filter((x) => x.side === 'hospital');
  const part = (setting: (x: Setting) => boolean): number =>
    sum(hospital.filter((x) => setting(x.setting!)).map((x) => x.money));
  return {
    list,
    kinds: Object.fromEntries(
      Object.keys(KINDS).map((kind) => {
        const mine = list.filter((x) => x.kind === kind);
        return [kind, [together(mine), together(mine, lowest)]];
      }),
    ) as Record<Kind, Both>,
    all: together(list),
    cheapest: together(list, lowest),
    ofHospitals: [part((x) => x !== 'stay') / part(() => true), outsideStays(P)],
  };
}

/** Share of what German hospitals spend on patients that goes to patients who go home the same day. */
const outsideStays = (P: Params): number => {
  const { stays, outpatient } = P.germany.costs;
  return outpatient / (stays + outpatient);
};

function compareOffices(P: Params): Germany['inOffice'] {
  const { euros, dollars } = pricesIn(P);
  const rows = P.germany.inOffice as unknown as {
    name: string;
    count: number;
    us: number;
    german: German;
  }[];
  const list = rows.map(({ name, count, us, german }) => ({
    ...{ name, us, count: count * 1000 },
    germany: dollars(euros(german)),
  }));
  return { list, all: together(list) };
}

/** Jobs in a hospital, put together so that both countries can fill them. */
const JOBS_OF: Record<keyof Germany['work']['hours'], JobKind[]> = {
  doctors: ['physicians'],
  nurses: ['nurses', 'aides'],
  treating: ['otherClinical'],
  offices: ['admin'],
  otherStaff: ['otherStaff'],
};
const STAFF = Object.keys(JOBS_OF) as (keyof typeof JOBS_OF)[];

/** What an average stay costs and how many hours of work are in it. */
function oneStay(P: Params, labor: LaborData, filings: Filings): Pick<Germany, 'stay' | 'work'> {
  const G = P.germany;
  const { dollars } = pricesIn(P);
  const { usReports: R, costs: C, hospitals: H } = G;
  const { benefitLoad, physicianBenefitLoad } = P.finance.labor;
  const { supplies, capital, margin } = P.finance.costStructure.hospital;

  // American hospitals report payroll in one sum. The wage survey says how it is split.
  const cost = R.stayCost / R.stays;
  const payroll = (cost * (R.salaries + R.benefits)) / R.cost;
  const wages = Object.fromEntries(
    STAFF.map((k) => [
      k,
      sum(JOBS_OF[k].map((job) => labor.places.generalHospitals![job]!.wages)) *
        (k === 'doctors' ? physicianBenefitLoad : benefitLoad),
    ]),
  ) as Record<(typeof STAFF)[number], number>;
  const paid = (k: (typeof STAFF)[number]): number =>
    (payroll * wages[k]) / sum(Object.values(wages));
  const hired = (cost * R.hiredNurses) / R.cost;
  const bills = (cost / (1 - P.finance.hospital.medicareMargin)) * G.doctorsOnTop.all;
  const goods = (cost * supplies) / (1 - margin);
  const rooms = (cost * capital) / (1 - margin);

  const euros = (x: number): number => dollars((x / C.all) * G.costPerStay[2023]);
  const doctorsBills = C.doctorsWithBills;
  const known = {
    doctors: C.doctors + doctorsBills,
    nurses: C.nursing + C.nursesHired,
    treating: C.technical + C.theater,
    offices: C.offices,
    otherStaff: C.otherStaff,
    supplies: C.medicalSupplies - doctorsBills,
  };
  const lines: Record<Line, Both> = {
    doctors: [paid('doctors') + bills, euros(known.doctors)],
    nurses: [paid('nurses') + hired, euros(known.nurses)],
    treating: [paid('treating'), euros(known.treating)],
    offices: [paid('offices'), euros(known.offices)],
    otherStaff: [paid('otherStaff'), euros(known.otherStaff)],
    supplies: [goods, euros(known.supplies)],
    buildings: [rooms, dollars(G.buildings)],
    bought: [cost - payroll - hired - goods - rooms, euros(C.all - sum(Object.values(known)))],
  };

  const days: Both = [R.days / R.stays, H.days / H.stays];
  const share = C.stays / C.all;
  // Four groups are only counted for 2021. They grew like all staff that is not named apart.
  const later =
    (H.fullTime - H.doctors - H.nursing) / sum(Object.values(G.workers as Record<string, number>));
  const german = {
    doctors: H.doctors,
    nurses: H.nursing,
    treating: (G.workers.technical + G.workers.theater) * later,
    offices: G.workers.offices * later,
    otherStaff: G.workers.otherStaff * later,
  };
  const { hours: here } = hospitalDay(P, labor, filings);
  const hours = Object.fromEntries(
    STAFF.map((k) => [
      k,
      [
        sum(here.filter((h) => JOBS_OF[k].includes(h.kind)).map((h) => h.paid)),
        (german[k] * share * G.paidHours) / H.days,
      ],
    ]),
  ) as Germany['work']['hours'];
  const both = (f: (side: 0 | 1) => number): Both => [f(0), f(1)];
  const day = both((side) => sum(STAFF.map((k) => hours[k][side])));
  const forTen: Both = [
    (10 * R.stayFullTime) / (R.days / 365),
    (10 * H.fullTime * share) / (H.days / 365),
  ];
  // Everybody but the doctors, because many American ones are not on a hospital's payroll.
  const workers = both(
    (side) => ((forTen[side] / 10) * days[side] * (1 - hours.doctors[side] / day[side])) / 365,
  );
  const staff: Both = [
    payroll - paid('doctors'),
    euros(C.nursing + C.technical + C.theater + C.offices + C.otherStaff),
  ];
  const worker = both((side) => staff[side] / workers[side]);
  return {
    stay: {
      lines,
      total: both((side) => sum(Object.values(lines).map((x) => x[side]))),
      days,
      perThousand: [G.usStays, (1000 * H.stays) / G.people],
    },
    work: {
      ...{ forTen, hours, day, worker },
      stay: both((side) => day[side] * days[side]),
      // Fewer or more people at the average pay of both, against the whole difference.
      people: ((workers[0] - workers[1]) * mean(worker)) / (staff[0] - staff[1]),
      administration: [
        P.finance.billing.hospitalAdminShare,
        (C.offices + G.officeSupplies) / C.all,
      ],
    },
  };
}

/** The surgeon and whoever puts the patient to sleep, which is a doctor's work in Germany. */
const KNEE_DOCTORS: Role[] = ['orthopedist', 'nurseAnesthetist', 'anesthesiologist'];

/** A new knee, line by line: what it takes in the US, and what German hospitals measured. */
function newKnee(P: Params, labor: LaborData): Germany['knee'] {
  const { kneeCost: K, buildings } = P.germany;
  const { stay, dollars } = pricesIn(P);
  const us = takeApart(P, labor.pay, 'knee');
  const people = (doctors: boolean): number =>
    sum(
      us.people
        .filter(([role]) => KNEE_DOCTORS.includes(role) === doctors)
        .map(([, hands, around, each]) => (hands + around) * each),
    );
  const [joint, ...others] = us.things.map(([, paid]) => paid);
  // The last split that is printed is ten years older than the price.
  const later = (stay('I44C') - buildings) / sum(Object.values(K as Record<string, number>));
  const german = (euros: number): number => dollars(euros * later);
  const lines: Germany['knee']['lines'] = {
    doctors: [people(true), german(K.doctors)],
    hands: [people(false), german(K.nursing + K.technical)],
    joint: [joint!, german(K.implant)],
    supplies: [sum(others), german(K.drugs + K.supplies)],
    room: [sum(us.rooms.map(([, , paid]) => paid)), german(K.machines) + dollars(buildings)],
    rest: [us.parts.rest, german(K.overhead)],
  };
  const total = (side: 0 | 1): number => sum(Object.values(lines).map((x) => x[side]));
  return { lines, total: [total(0), total(1)], privatePlans: us.parts.beyond };
}

/** What is spent on some care, and what Medicare would pay for the same, $ per person. */
interface Money {
  money: number;
  atMedicare: number;
}

/** Everything that is spent on one person, and how prices and amounts of care lead from the US to Germany. */
function eachPerson(
  P: Params,
  U: Summary,
  prices: Pick<Germany, 'stays' | 'withoutNight' | 'inOffice'>,
) {
  const G = P.germany;
  const { dollars } = pricesIn(P);
  const add = (list: Money[]): Money => ({
    money: sum(list.map((x) => x.money)),
    atMedicare: sum(list.map((x) => x.atMedicare)),
  });
  const pick = (side: string, setting?: Setting): Money =>
    add(
      U.care.filter(
        (x) => x.side === side && x.kind !== 'infusion' && (!setting || x.setting === setting),
      ),
    );
  const infused = add(U.care.filter((x) => x.kind === 'infusion'));
  const offices = pick('physician');
  const stays = pick('hospital', 'stay');
  // Doctors bill for stays on their own. That part of their income belongs to the stay.
  const share = (stays.atMedicare * G.doctorsOnTop.all) / offices.atMedicare;
  const part = (x: Money, times: number): Money => ({
    money: x.money * times,
    atMedicare: x.atMedicare * times,
  });
  const stay = add([stays, part(offices, share)]);
  const day = {
    operation: pick('hospital', 'operation'),
    test: pick('hospital', 'test'),
    emergency: pick('hospital', 'emergency'),
    office: part(offices, 1 - share),
  };
  const withoutNight = add(Object.values(day));

  const each = (millions: number): number => dollars((millions * 1e6) / G.people);
  const S = G.spending;
  const outside = outsideStays(P);
  const german: Record<SpentOn, number> = {
    stays:
      each(S.hospitals * (1 - outside) + S.rehabClinics) +
      dollars((G.buildings * G.hospitals.stays) / G.people),
    withoutNight: each(S.hospitals * outside + S.offices),
    drugs: each(S.pharmacies + S.medicalGoods),
    administration: each(S.administration),
    professionals: each(S.dentists + S.therapists + S.ambulances),
    longTerm: each(S.homeNursing + S.nursingHomes + S.households),
    rest: each(S.publicHealth + S.abroad),
  };
  const others = add(U.care.filter((x) => x.side === 'other'));
  const kinds: Record<SpentOn, Both> = {
    stays: [stay.money, german.stays],
    withoutNight: [withoutNight.money, german.withoutNight],
    drugs: [U.brand + U.generic + U.goods + infused.money, german.drugs],
    administration: [U.administration, german.administration],
    professionals: [others.money, german.professionals],
    longTerm: [U.longTerm, german.longTerm],
    rest: [U.prevention, german.rest],
  };
  const total = (side: 0 | 1): number => sum(Object.values(kinds).map((x) => x[side]));

  const steps = (us: Money, atGermanPrices: number, spent: number): Steps => ({
    us: us.money,
    aboveMedicare: us.money - us.atMedicare,
    aboveGermany: us.atMedicare - atGermanPrices,
    atGermanPrices,
    germany: spent,
    amount: spent / atGermanPrices,
  });
  const { list, kinds: ratios } = prices.withoutNight;
  const tests = together(list.filter((x) => ['scan', 'clinic', 'treatment'].includes(x.kind)));
  return {
    perPerson: { kinds, total: [total(0), total(1)] as Both },
    steps: {
      stays: steps(stay, stay.atMedicare * prices.stays.middle, german.stays),
      withoutNight: steps(
        withoutNight,
        day.operation.atMedicare * ratios.operation[0] +
          day.test.atMedicare * tests +
          day.emergency.atMedicare * ratios.emergency[0] +
          day.office.atMedicare * prices.inOffice.all,
        german.withoutNight,
      ),
    },
  };
}

/** The price of simple care in hospitals of other countries where Medicare pays 1. */
function elsewhere(P: Params, days: WithoutNight[]): Germany['elsewhere'] {
  const { others: O, fees } = P.germany;
  const { dollars } = pricesIn(P);
  const { netherlands, france, australia } = O.rates;
  const of = (name: string): WithoutNight => days.find((x) => x.name === name)!;
  const clinic = days.find((x) => x.kind === 'clinic')!;
  const scans = Object.entries(O.dutch.scans as Record<string, number>).map(
    ([name, euros]): Compared => ({ ...of(name), germany: euros / netherlands }),
  );
  // These prices abroad include every test. Medicare pays for scans apart, so start from costs.
  const visit = days.find((x) => x.kind === 'emergency')!;
  const { doctors } = (P.germany.withoutNight as unknown as Service[]).find(
    (x) => x.name === visit.name,
  )!;
  const emergency = O.usEmergency / (1 - P.finance.hospital.medicareMargin) + doctors;
  return {
    clinic: {
      Germany: clinic.germany / clinic.us,
      Netherlands: O.dutch.clinic / netherlands / clinic.us,
    },
    scans: {
      Germany: together(scans.map((x) => of(x.name))),
      Netherlands: together(scans),
    },
    emergency: {
      Germany: dollars(fees.emergency) / emergency,
      France: O.frenchEmergency / france / emergency,
      Netherlands: O.dutch.emergency / netherlands / emergency,
      Australia: O.australianEmergency / australia / emergency,
    },
  };
}

export function compareGermany(base: Baseline, labor: LaborData, filings: Filings): Germany {
  const P = base.world.params;
  const U = summarise(base, labor);
  const prices = {
    stays: compareStays(P),
    withoutNight: compareDays(P, U),
    inOffice: compareOffices(P),
  };
  return {
    ...prices,
    ...oneStay(P, labor, filings),
    knee: newKnee(P, labor),
    ...eachPerson(P, U, prices),
    elsewhere: elsewhere(P, prices.withoutNight.list),
  };
}
