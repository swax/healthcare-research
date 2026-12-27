// Derives a table of the real general hospitals of the 50 states and D.C. from the cost
// reports that every hospital files with Medicare.
//
//   npm run sim:derive:hospitals   # reads references/ (git-ignored), writes simulator/data/hospitals.json
//
// One row per hospital: where it is, who runs it, how large it is, who its patients are and
// what it takes in and spends. The reports are used as filed. A hospital that sent several is
// represented by the longest, and flows are brought to a full year. Names and cities are
// repaired where they are cut off or misspelled. Reports that cannot be right (no revenue, or
// revenue far from cost) are replaced by the year before. What a hospital writes about itself is
// not checked by anyone here, so single rows can be wrong.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ownerOf, readCostReports, ROOT, STATES } from './read.ts';

const OUT = join(ROOT, 'simulator', 'data', 'hospitals.json');

/** General hospitals: short-term, critical access, children's. The rest treat one kind of need. */
const KINDS: Record<string, string> = { STH: 'g', ORD: 'g', CAH: 'c', CH: 'k' };
/** Metropolitan divisions, which the census counts as parts of one metro area. */
const PART_OF: Record<string, string> = Object.fromEntries(
  Object.entries({
    '14460': ['14454', '15764', '40484'], // Boston
    '16980': ['16974', '16984', '20994', '23844', '29404'], // Chicago
    '19100': ['19124', '23104'], // Dallas-Fort Worth
    '19820': ['19804', '47664'], // Detroit
    '31080': ['11244', '31084'], // Los Angeles
    '33100': ['22744', '33124', '48424'], // Miami
    '35620': ['35004', '35084', '35154', '35614'], // New York
    '37980': ['15804', '33874', '37964', '48864'], // Philadelphia
    '41860': ['36084', '41884', '42034'], // San Francisco
    '42660': ['42644', '45104'], // Seattle
    '47900': ['23224', '47894'], // Washington
  }).flatMap(([metro, parts]) => parts.map((p) => [p, metro])),
);
/** Metro areas better known by another city than the one whose hospitals admit most people. */
const KNOWN_AS: Record<string, string> = {
  '12100': 'Atlantic City, NJ',
  '14020': 'Bloomington, IN',
  '14500': 'Boulder, CO',
  '14740': 'Bremerton, WA',
  '15180': 'Brownsville, TX',
  '16580': 'Champaign, IL',
  '19740': 'Denver, CO',
  '20700': 'East Stroudsburg, PA',
  '20940': 'El Centro, CA',
  '21660': 'Eugene, OR',
  '22220': 'Fayetteville, AR',
  '22660': 'Fort Collins, CO',
  '25940': 'Hilton Head, SC',
  '28420': 'Kennewick, WA',
  '32580': 'McAllen, TX',
  '36140': 'Ocean City, NJ',
  '36780': 'Oshkosh, WI',
  '38940': 'Port St. Lucie, FL',
  '39100': 'Poughkeepsie, NY',
  '42540': 'Scranton, PA',
  '43300': 'Sherman, TX',
  '44420': 'Staunton, VA',
  '45940': 'Trenton, NJ',
  '47260': 'Virginia Beach, VA',
  '49700': 'Yuba City, CA',
};
/** Slips in the address of a report. The first three are city hospitals filed as rural. */
const CORRECTED: Record<string, { cbsa?: string; city?: string }> = {
  '230017': { cbsa: '28020' },
  '220063': { cbsa: '14460' },
  '490120': { cbsa: '47260' },
  '070006': { city: 'STAMFORD' },
  '100017': { city: 'DAYTONA BEACH' },
  '210037': { city: 'EASTON' },
  '230167': { city: 'LANSING' },
  '280111': { city: 'COLUMBUS' },
  '391316': { city: 'WELLSBORO' },
};
/**
 * Large hospitals that filed the wrong kind of owner. Medicare's list of hospitals has the right one:
 * https://data.cms.gov/provider-data/dataset/xubh-q36u
 */
const OWNED: Record<string, string> = {
  '100220': 'g', // Gulf Coast Medical Center, Fort Myers, filed as for-profit
  '180067': 'g', // University of Kentucky, filed as nonprofit
  '220171': 'n', // Lahey, Burlington, filed as for-profit
  '240010': 'n', // Mayo Clinic, Rochester, filed as run by a city
  '330226': 'n', // Unity, Rochester, filed as for-profit
  '390037': 'n', // Heritage Valley, Sewickley, filed as for-profit
  '390328': 'n', // UPMC East, Monroeville, filed as for-profit
  '490009': 'g', // University of Virginia, filed as nonprofit
};
const MISSPELLED: [RegExp, string][] = [
  [/^(ST|MT) /, '$1. '],
  [/^FT /, 'FORT '],
  [/^SUGARLAND$/, 'SUGAR LAND'],
  [/^WINSTON SALEM$/, 'WINSTON-SALEM'],
  [/\bBELLVILE\b/, 'BELLVILLE'],
  [/\bCHARLETON\b/, 'CHARLESTON'],
  [/\bGAINSVILLE\b/, 'GAINESVILLE'],
  [/\bHOUSSTON\b/, 'HOUSTON'],
  [/\bJEFFERESON\b/, 'JEFFERSON'],
  [/\bKISSIMMMEE\b/, 'KISSIMMEE'],
  [/\bMOULTREE\b/, 'MOULTRIE'],
  [/\bOKALHOMA\b/, 'OKLAHOMA'],
  [/\bROXOBORO\b/, 'ROXBORO'],
  [/\bSHELBYBILLE\b/, 'SHELBYVILLE'],
];
const MISSPELLED_NAMES: [RegExp, string][] = [
  [/\b(HOPSITAL|HOSPIAL|HOSPTAL|HOSPTIAL)\b/, 'HOSPITAL'],
  [/\bHOSPITA(\.L)?$/, 'HOSPITAL'],
  [/\bCENTR\b/, 'CENTER'],
  [/\bDEACONNESS\b/, 'DEACONESS'],
  [/\bSPECIALITY\b/, 'SPECIALTY'],
  [/\bUT HEATH\b/, 'UT HEALTH'],
  [/\bMETHOIDST\b/, 'METHODIST'],
  [/\bCLNIC\b/, 'CLINIC'],
  // Initials of names that people would search for.
  [/^KFH ?- ?/, 'KAISER FOUNDATION HOSPITAL - '],
  [/^MCHS[ -]+/, 'MAYO CLINIC HEALTH SYSTEM - '],
  // Notes about the report itself.
  [/^AM(END)?[ #]*\d (LIP )?/, ''],
  [/ AMEND(ED)?( \d)?$/, ''],
];
const spelled = (text: string, slips: [RegExp, string][]): string =>
  slips.reduce((s, [from, to]) => s.replace(from, to), text);
/** Hospitals that nobody would recognize by the name in the report. */
const KNOWN: Record<string, string> = {
  '050040': 'OLIVE VIEW-UCLA MEDICAL CENTER',
  '050782': 'CASA COLINA HOSPITAL AND CENTERS FOR HEALTHCARE',
  '053309': 'MILLER CHILDRENS & WOMENS HOSPITAL LONG BEACH',
  '140150': 'UNIVERSITY OF ILLINOIS HOSPITAL',
  '330154': 'MEMORIAL SLOAN KETTERING CANCER CENTER',
  '520215': 'MARSHFIELD MEDICAL CENTER - RIVER REGION',
};
const ENDINGS = [
  ...['AUTHORITY', 'BERGAN', 'CAMPUS', 'CATSKILLS', 'CENTER', 'CHILDREN', 'COUNTY', 'DISTRICT'],
  ...['EARLY', 'FLORIDA', 'HEALTHCARE', 'HOLMES', 'HOSPITAL', 'ISRAEL', 'MEDICAL CENTER'],
  ...['PRESBYTERIAN', 'REHABILITATION', 'UNIVERSITY'],
];
/**
 * Names are cut off after 36 letters, some of them before the punctuation was taken out. The last
 * word is completed where it is clear, and one or two stray letters are dropped.
 */
function whole(name: string, city: string): string {
  if (name.length < 34) return name;
  const at = name.lastIndexOf(' ') + 1;
  const [start, last] = [name.slice(0, at), name.slice(at)];
  if (/ OF [A-Z]+ C$/.test(name)) return `${start}COUNTY`;
  if (/ NURSING H$/.test(name)) return `${start}HOME`;
  if (last === 'CT' || last === 'CE') return `${start}CENTER`;
  if (last.length < 3)
    return name.length < 36 || last === 'MC' || last === 'CO' ? name : start.trimEnd();
  if (last === 'HEALTH' || last === 'FOR') return name;
  const full = [...ENDINGS, ...city.split(/[ -]/)].find(
    (w) => w.length > last.length && w.startsWith(last),
  );
  return full ? start + full : name;
}

interface Report {
  id: string;
  name: string;
  city: string;
  state: string;
  zip: string;
  cbsa: string;
  type: string;
  control: number;
  /** Last day covered, and how many days in all. */
  to: number;
  length: number;
  beds: number;
  stays: number;
  days: number;
  medicareStays: number;
  medicareDays: number;
  /** Medicare's payments for stays, with its extras for poor patients, teaching and costly cases. */
  medicareInpatient: number;
  inpatientCharges: number;
  outpatientCharges: number;
  medicaidCharges: number;
  medicaidRevenue: number;
  revenue: number;
  otherIncome: number;
  spending: number;
  /** The part of spending that is patient care in the hospital itself. */
  careCost: number;
  uncompensated: number;
  residents: number;
}

const read = (year: number): Report[] =>
  readCostReports(year).map(({ text, count }): Report => {
    const id = text('Provider CCN').padStart(6, '0');
    const from = Date.parse(text('Fiscal Year Begin Date'));
    const to = Date.parse(text('Fiscal Year End Date'));
    const length = Math.round((to - from) / 864e5) + 1;
    const perYear = Math.abs(length - 365) > 3 ? 365 / length : 1;
    const flow = (name: string): number => perYear * count(name);
    const city = spelled(text('City'), MISSPELLED);
    return {
      id,
      name: KNOWN[id] ?? spelled(whole(text('Hospital Name'), city), MISSPELLED_NAMES),
      city,
      state: text('State Code'),
      zip: text('Zip Code').slice(0, 5),
      cbsa: text('Medicare CBSA Number'),
      type: text('CCN Facility Type'),
      control: count('Type of Control'),
      to,
      length,
      beds: count('Number of Beds'),
      stays: flow('Total Discharges (V + XVIII + XIX + Unknown)'),
      days: flow('Total Days (V + XVIII + XIX + Unknown)'),
      medicareStays: flow('Total Discharges Title XVIII'),
      medicareDays: flow('Total Days Title XVIII'),
      medicareInpatient:
        flow('DRG Amounts Before October 1') +
        flow('DRG Amounts After October 1') +
        flow('Outlier Payments For Discharges') +
        flow('Disproportionate Share Adjustment') +
        flow('Total IME Payment'),
      inpatientCharges: flow('Inpatient Total Charges'),
      outpatientCharges: flow('Outpatient Total Charges'),
      medicaidCharges: flow('Medicaid Charges'),
      medicaidRevenue: flow('Net Revenue from Medicaid'),
      revenue: flow('Net Patient Revenue'),
      otherIncome: flow('Total Other Income'),
      spending: flow('Less Total Operating Expense'),
      careCost: flow('Total Costs'),
      uncompensated: flow('Cost of Uncompensated Care'),
      residents: count('Number of Interns and Residents (FTE)'),
      ...CORRECTED[id],
    };
  });

/** Accounts that can be used: money came in and went out, in roughly similar amounts. */
const plausible = (r: Report): boolean =>
  r.revenue > 0.3 * r.spending &&
  r.revenue < 2.5 * r.spending &&
  r.inpatientCharges + r.outpatientCharges > 0;
const open = (r: Report): boolean => r.beds > 0 && r.stays >= 1 && r.days >= 1;

/** The report that covers most of a year. */
function longest(rows: Report[]): Map<string, Report> {
  const out = new Map<string, Report>();
  for (const r of rows) if (r.length > (out.get(r.id)?.length ?? 0)) out.set(r.id, r);
  return out;
}

const slips: Record<string, number> = {};
const ratio = (a: number, b: number): number => Math.max(a / b, b / a);
/** A number that does not fit the rest of its report is taken from the year before. */
function mend(r: Report, then: Report | undefined): Report {
  if (!then || !open(then) || !open(r)) return r;
  const out = { ...r };
  const slip = (what: string): void => void (slips[what] = (slips[what] ?? 0) + 1);
  // As many days in bed as the year before, but a very different number of stays. In a small
  // hospital that can happen by chance.
  const usual = 4.9;
  const length = (x: Report): number => ratio(x.days / x.stays, usual);
  if (
    then.stays > 1000 &&
    ratio(r.stays, then.stays) > 1.3 &&
    ratio(r.days, then.days) < 1.15 &&
    length(r) > length(then)
  ) {
    out.stays = then.stays;
    slip('number of stays');
  }
  // A new patient in every bed every three days: no large hospital works that fast.
  if (out.beds > 100 && out.stays > 120 * out.beds) {
    out.stays = r.days / usual;
    slip('number of stays');
  }
  // Part of what Medicare paid was left out.
  const perStay = (x: Report): number =>
    x.medicareStays >= 100 ? x.medicareInpatient / x.medicareStays : 0;
  if (perStay(r) < 0.7 * perStay(then)) {
    out.medicareInpatient = r.medicareStays * perStay(then);
    slip('Medicare payments');
  }
  // More patients than beds.
  if (r.days > 365 * r.beds && then.days <= 365 * then.beds && then.beds > 1.2 * r.beds) {
    out.beds = then.beds;
    slip('beds');
  }
  return out;
}

const before = longest(read(2022));
const dropped: Record<string, number> = {};
const drop = (why: string): void => void (dropped[why] = (dropped[why] ?? 0) + 1);
let repaired = 0;

const kept: Report[] = [];
for (const now of longest(read(2023)).values()) {
  if (!KINDS[now.type] || !STATES.has(now.state)) continue;
  const then = before.get(now.id);
  // A short stub says less about a hospital than the full year before it.
  const short = now.length < 180 && then && then.length > 330;
  const good = (r: Report | undefined): r is Report => !!r && open(r) && plausible(r);
  const best = good(now) && !(short && good(then)) ? now : good(then) ? then : now;
  if (best !== now) repaired++;
  if (!open(best)) drop('no overnight patients');
  else if (best.control === 7) drop('federal, mostly for American Indians and Alaska Natives');
  else kept.push({ ...(best === now ? mend(now, then) : best), to: now.to });
}

// Some small hospitals got a new number when they changed their type during the year.
const plain = (r: Report): string =>
  `${r.state}|${r.city}|${r.name.replace(/[^A-Z]/gi, '').toUpperCase()}`;
const latest = new Map<string, Report>();
for (const r of kept) {
  const other = latest.get(plain(r));
  if (other) drop('same hospital under an older number');
  if (!other || r.to > other.to) latest.set(plain(r), r);
}
const hospitals = [...latest.values()].sort((a, b) => (a.id < b.id ? -1 : 1));

// Where each hospital is. Metro areas come from the census code in the report. Rural hospitals
// are grouped by the first three digits of their ZIP code, a region a few counties wide.
const areaOf = (r: Report): string =>
  /^\d{5}$/.test(r.cbsa) && !r.cbsa.startsWith('999')
    ? (PART_OF[r.cbsa] ?? r.cbsa)
    : `${r.state} ${r.zip.slice(0, 3)}`;

const LOWER = new Set(['of', 'the', 'and', 'for', 'at', 'in', 'on', 'de']);
const UPPER = new Set(
  (
    'AHC AHN ARH AU BCC BHMC BMH BMRMC BSW CAH CCF CCH CCM CGH CHI CHWC CJW CMH CPMC DBA DCH ' +
    'ER FHN FMC FW GHS HCA HMH HSC HSHS II III INTEGRIS IU IV JFK JPS KFH LDS LLC LLLP LLP ' +
    'LSU MCHS MCV MFH MH MUSC NEA NGMC NYC NYU OC OKC OSF OSS OSU OU PH PIH RMC RMH SBH SEH ' +
    'SGHS SGMC SHMC SMC SMDC SSH SSM STL TCHD TJ TLC TMC UAB UAMS UC UCF UCI UCLA UCM UCSF UF ' +
    'UH UHS UM UMC UNC UNM UPMC US USA USC USD USMD UT UVA UW VCU WCA WMC WRMC ' +
    'AZ FL IL KS MD MI MS NE NH NW NY OK SE SW TN TX VT WI'
  ).split(' '),
);
/** The reports are written in capitals. */
const tidy = (name: string): string =>
  name
    .replace(/\s+/g, ' ')
    .replace(/[ ,.]*\b(INC|LLC|LP|L\.P\.|L\.L\.C\.)\.?$/i, '')
    .trim()
    .replace(/[A-Z][A-Z']*/gi, (w, at: number) =>
      UPPER.has(w.toUpperCase())
        ? w.toUpperCase()
        : at > 0 && LOWER.has(w.toLowerCase())
          ? w.toLowerCase()
          : (w[0]!.toUpperCase() + w.slice(1).toLowerCase()).replace(
              /^Mc([a-z])/,
              (_, c: string) => `Mc${c.toUpperCase()}`,
            ),
    );

const areas = new Map<string, Report[]>();
for (const r of hospitals) areas.set(areaOf(r), [...(areas.get(areaOf(r)) ?? []), r]);
const sum = (list: Report[], f: (r: Report) => number): number =>
  list.reduce((s, r) => s + f(r), 0);
const places = [...areas]
  .map(([code, list]) => {
    const cities = new Map<string, number>();
    for (const r of list) {
      const at = `${tidy(r.city)}, ${r.state}`;
      cities.set(at, (cities.get(at) ?? 0) + r.stays);
    }
    // Most areas are known by the city whose hospitals admit most people.
    const name = KNOWN_AS[code] ?? [...cities].sort((a, b) => b[1] - a[1])[0]![0];
    return { code, name, rural: code.includes(' '), stays: sum(list, (r) => r.stays), list };
  })
  .sort((a, b) => Number(a.rural) - Number(b.rural) || b.stays - a.stays);

// Reports do not say which company runs a hospital. Hospitals of one area that share a
// distinctive word in their names, such as Mercy or Sentara, are taken to belong together.
const EVERYDAY = new Set(
  (
    'a access acute adult alliance and area assoc association at authority big campus cancer care center ' +
    'centers central centre charles childrens city clinic clinics cntr co coast colinas college community ' +
    'corp corporation county creek critical ctr ctrs dba delta desert dist district doctors east ' +
    'emergency for fort foundation gen general good great group harbor health healthcare ' +
    'healthsystem heart hills hlth hlthcare holy hos hosp hospital hospitals hospt in inc ' +
    'hudson institute john joseph josephs kendall kern lady lake las llc main mary marys med medic medical mem ' +
    'memorial metro mount mt municipal nation national network new no north northeast northern ' +
    'northwest northwestern nursing ocean of on orthopaedic orthopedic orthopedics our parish ' +
    'physicians plains public queens reg regional regl rehab rehabilitation river saint san santa service ' +
    'services shepherd shore sister sisters south southeast southern southwest spec specialty ' +
    'speciality spine st surgery surgical sys system systems the tri union univ university valley ' +
    'vascular view west western womens women'
  ).split(' '),
);
const STATE_NAMES = new Set(
  (
    'alabama alaska arizona arkansas california carolina colorado connecticut dakota delaware ' +
    'florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland ' +
    'massachusetts michigan minnesota mississippi missouri montana nebraska nevada hampshire ' +
    'jersey mexico york ohio oklahoma oregon pennsylvania rhode tennessee texas utah vermont ' +
    'virginia washington wisconsin wyoming'
  ).split(' '),
);
/** Names made of everyday words that do stand for one company in their area. */
const BRANDS: [RegExp, string][] = [
  [/\b(texas health|tx hlth)( harris methodist| presbyterian)?\b/g, 'texashealth'],
  [/\bscott (&|and) white\b/g, 'scottwhite'],
  [/\borlando health\b/g, 'orlandohealth'],
  [/\bmedical city\b/g, 'medicalcity'],
  [/\bholy cross\b/g, 'holycross'],
  [/\bkaiser\b/g, 'kfh'],
];
const wordsOf = (text: string): string[] =>
  BRANDS.reduce((s, [from, to]) => s.replace(from, to), text.toLowerCase())
    .replace(/'/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !EVERYDAY.has(w) && !STATE_NAMES.has(w));

/** For each hospital of an area, the number of the group it seems to belong to. */
function families(list: Report[]): number[] {
  const places = new Set(list.flatMap((r) => wordsOf(r.city)));
  const keys = list.map((r) => wordsOf(r.name).filter((w) => !places.has(w)));
  const of = list.map((_, k) => k);
  keys.forEach((mine, j) => {
    for (let k = 0; k < j; k++)
      if (mine.some((w) => keys[k]!.includes(w))) {
        const [from, to] = [of[j]!, of[k]!];
        of.forEach((x, i) => {
          if (x === from) of[i] = to;
        });
      }
  });
  const order = [...new Set(of)];
  return of.map((x) => order.indexOf(x));
}

const round = (x: number, digits: number): number => Number(x.toFixed(digits));
const share = (part: number, whole: number): number =>
  whole > 0 ? round(Math.min(1, Math.max(0, part / whole)), 3) : 0;
const millions = (x: number): number => round(x / 1e6, 1);
const owner = (r: Report): string => OWNED[r.id] ?? ownerOf(r.control);
const rows = places.flatMap((p, area) => {
  const list = p.list.sort((a, b) => b.beds - a.beds);
  const family = families(list);
  return list.map((r, k) => {
    const charges = r.inpatientCharges + r.outpatientCharges;
    const books = plausible(r);
    return [
      r.id,
      tidy(r.name),
      `${tidy(r.city)}, ${r.state}`,
      area,
      family[k],
      owner(r),
      KINDS[r.type]!,
      r.beds,
      Math.round(r.stays),
      round(r.days / r.stays, 2),
      share(r.medicareStays, r.stays),
      share(r.medicareDays, r.days),
      Math.round(r.medicareStays >= 1 ? r.medicareInpatient / r.medicareStays : 0),
      share(r.medicaidCharges, charges),
      share(r.outpatientCharges, charges),
      ...(books
        ? [
            millions(r.revenue),
            millions(r.otherIncome),
            millions(r.spending),
            millions(r.careCost),
            millions(r.medicaidRevenue),
            Math.max(0, millions(r.uncompensated)),
          ]
        : [0, 0, 0, 0, 0, 0]),
      round(r.residents, 1),
    ];
  });
});

mkdirSync(dirname(OUT), { recursive: true });
const lines = (list: unknown[]): string => list.map((x) => `    ${JSON.stringify(x)}`).join(',\n');
writeFileSync(
  OUT,
  `{
  "_generated": "by simulator/scripts/derive-hospitals.ts from CMS hospital cost reports for 2023. Do not hand-edit.",
  "source": "cms-hcris",
  "areaColumns": ["code", "name"],
  "areas": [
${lines(places.map((p) => [p.code, p.name]))}
  ],
  "columns": [
${lines([
  ['id', 'number the hospital has with Medicare'],
  ['name', 'as in its report, with words completed that were cut off'],
  ['city', ''],
  ['area', 'position in the list of areas'],
  ['family', 'the same for hospitals of an area that seem to belong together, judged by name'],
  ['owner', 'n nonprofit, f for-profit, g state or local government'],
  ['kind', 'g general, c small rural hospital paid at cost (critical access), k children'],
  ['beds', 'beds for general care'],
  ['stays', 'a year'],
  ['stayDays', 'average length of a stay'],
  ['medicareStays', 'share of stays paid by traditional Medicare'],
  ['medicareDays', 'share of days paid by traditional Medicare'],
  ['medicarePerStay', '$ that traditional Medicare paid per stay, 0 if paid another way'],
  ['medicaid', 'share of all charges that went to Medicaid'],
  ['outpatient', 'share of all charges that were for people who did not stay'],
  ['revenue', '$ millions from patients, 0 if the accounts cannot be used'],
  ['otherIncome', '$ millions from everything else, gifts and investments included'],
  ['spending', '$ millions'],
  ['careCost', '$ millions of spending on patient care in the hospital itself'],
  ['medicaidRevenue', '$ millions, 0 if not reported'],
  ['unpaid', '$ millions, cost of care that nobody paid for'],
  ['residents', 'doctors in training'],
])}
  ],
  "hospitals": [
${lines(rows)}
  ]
}
`,
);

const total = (f: (r: Report) => number): string => (sum(hospitals, f) / 1e9).toFixed(1);
console.log(
  `${hospitals.length} hospitals in ${places.filter((p) => !p.rural).length} metro and ` +
    `${places.filter((p) => p.rural).length} rural areas, ${sum(hospitals, (r) => r.beds)} beds, ` +
    `${(sum(hospitals, (r) => r.stays) / 1e6).toFixed(2)}M stays, patient revenue $${total((r) => (plausible(r) ? r.revenue : 0))}B, ` +
    `spending $${total((r) => (plausible(r) ? r.spending : 0))}B`,
);
console.log(
  `${repaired} taken from the year before, ${hospitals.filter((r) => !plausible(r)).length} without usable accounts`,
);
for (const [what, n] of Object.entries(slips))
  console.log(`taken from the year before: ${what} of ${n}`);
for (const [why, n] of Object.entries(dropped)) console.log(`left out: ${n} ${why}`);
