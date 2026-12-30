// Turns results into tables, for the terminal and for results/REPORT.md.
import {
  type Basics,
  CARE,
  careIn,
  CLOCK,
  JOBS,
  PACES,
  type Part,
  PARTS,
  PURPOSES,
  ROLES,
  WATCHED,
} from './basics.ts';
import { type BigBills, LAST_OF_PLAN, type Outside } from './bigbills.ts';
import type { Effect, Exchange, Group, KeptPart } from './exchange.ts';
import type { Balance } from './flows.ts';
import type { Change, ClaimsReport } from './claims.ts';
import type { OverTime, Tested } from './follow.ts';
import {
  type Compared,
  type Germany,
  KINDS,
  KNEE_LINES,
  LINES,
  SPENT_ON,
  type Steps,
} from './germany.ts';
import type { Growth, Step } from './growth.ts';
import { type Open, type Ranged, REACH } from './open.ts';
import { type Insurers, type PlanKind, PLANS } from './insurers.ts';
import { BAND, labelOf } from './labels.ts';
import type { LeverResult } from './levers.ts';
import type { Limits } from './limits.ts';
import type { FactorResult, RootCause, Why } from './rootcause.ts';
import type { Range } from './sensitivity.ts';
import type { ParamRow } from './params.ts';
import { onRecord, type Raises } from './raises.ts';
import { REASON_LABEL, REASONS, type Refusals, type Span } from './refuse.ts';
import type { Reported } from './reported.ts';
import { SETTER_LABEL } from './setters.ts';
import type { StateGroup, StatesReport } from './states.ts';
import type { Shift, ThenAndNow } from './then.ts';
import type { Trace } from './trace.ts';
import { COVERAGES, SECTOR_LABEL } from './types.ts';
import type { Check, Validation } from './validate.ts';
import { type Calibration, CALIBRATION_GROUPS } from './year.ts';

interface Table {
  title: string;
  intro?: string;
  /** Column headings. Those starting with ">" are numbers, set flush right. */
  head: string[];
  rows: string[][];
  foot?: string;
}

const label = (h: string): string => h.replace(/^>/, '');

function asText(t: Table): string {
  const cells = [t.head.map(label), ...t.rows];
  const width = t.head.map((_, k) => Math.max(...cells.map((r) => (r[k] ?? '').length)));
  const line = (r: string[]): string =>
    r
      .map((x, k) => (t.head[k]!.startsWith('>') ? x.padStart(width[k]!) : x.padEnd(width[k]!)))
      .join('  ')
      .trimEnd();
  return [
    `\n${t.title}`,
    ...(t.intro ? [t.intro] : []),
    line(cells[0]!),
    width.map((w) => '-'.repeat(w)).join('  '),
    ...t.rows.map(line),
    ...(t.foot ? [t.foot] : []),
  ].join('\n');
}

function asMarkdown(t: Table): string {
  const row = (r: string[]): string => `| ${r.join(' | ')} |`;
  return [
    `## ${t.title}\n`,
    ...(t.intro ? [`${t.intro}\n`] : []),
    row(t.head.map(label)),
    row(t.head.map((h) => (h.startsWith('>') ? '---:' : '---'))),
    ...t.rows.map(row),
    ...(t.foot ? [`\n${t.foot}`] : []),
    '',
  ].join('\n');
}

const show = (tables: Table[]): void => console.log(tables.map(asText).join('\n'));

const billions = (x: number, digits = 0): string => (x / 1e9).toFixed(digits).replace(/^-0$/, '0');
const signed = (x: number, digits = 0): string => {
  const text = billions(x, digits);
  return x > 0 && Number(text) !== 0 ? `+${text}` : text;
};
const dollars = (x: number): string =>
  `${Math.round(x) < 0 ? '-' : ''}$${Math.abs(Math.round(x)).toLocaleString('en-US')}`;
const plus = (x: number): string => `${x > 0 ? '+' : ''}${x}`;
const percent = (x: number, digits = 0): string =>
  `${(100 * x).toFixed(digits)}%`.replace(/^-0(\.0+)?%$/, '0%');

export interface Today {
  total: number;
  people: number;
  nodes: Balance[];
  byCoverage: { coverage: number; people: number; spending: number; oop: number }[];
}

function todayTables(t: Today): Table[] {
  const from = t.nodes.filter((n) => n.in === 0 && n.out > 0).sort((a, b) => b.out - a.out);
  const to = t.nodes.filter((n) => n.node.startsWith('end/')).sort((a, b) => b.in - a.in);
  const name = (n: string): string => labelOf(n)[1];
  return [
    {
      title: 'Who pays in the end',
      intro: `US health spending in 2023: $${billions(t.total)} billion, ${dollars(t.total / t.people)} per person. Includes taxes and wages given up for insurance.`,
      head: ['Group', '>$ billions', '>Share'],
      rows: from.map((n) => [name(n.node), billions(n.out), percent(n.out / t.total)]),
    },
    {
      title: 'Who receives it in the end',
      head: ['Group', '>$ billions', '>Share'],
      rows: to.map((n) => [name(n.node), billions(n.in), percent(n.in / t.total)]),
    },
    {
      title: 'Care per person by main coverage',
      head: ['Coverage', '>People (millions)', '>All spending', '>Paid out of pocket'],
      rows: t.byCoverage.map((r) => [
        name(`people/${COVERAGES[r.coverage]}`),
        (r.people / 1e6).toFixed(1),
        dollars(r.spending),
        dollars(r.oop),
      ]),
    },
  ];
}
export const today = (t: Today): void => show(todayTables(t));

const value = (x: number, unit: Check['unit']): string =>
  unit === 'percent'
    ? percent(x, Math.abs(x) < 0.2 ? 1 : 0)
    : unit === 'dollars'
      ? dollars(x)
      : unit === 'billions'
        ? `$${x.toFixed(1)}B`
        : x.toFixed(2);

/** One table for each kind of check, fair tests first. */
function checkTables(checks: Check[], during = ''): Table[] {
  const kinds: Record<Check['kind'], [title: string, caution: string]> = {
    'held out': ['Checks nothing was tuned to', ''],
    experiment: [
      'Real trials repeated in the model',
      ' Weaker evidence: the response to prices was set from the RAND trial, and the Oregon trial guided how much care uninsured people get.',
    ],
    tuned: ['Numbers the model was tuned to', ' A match proves little.'],
  };
  return Object.entries(kinds).flatMap(([kind, [title, caution]]) => {
    const list = checks.filter((c) => c.kind === kind);
    const count = (verdict: string): number => list.filter((c) => c.verdict === verdict).length;
    return list.length === 0
      ? []
      : {
          title: title + during,
          intro: `${count('match')} match (within 5%), ${count('close')} close (within 20%), ${count('miss')} miss.${caution}`,
          head: ['Check', '>Model', '>Published', 'Result'],
          rows: list.map((c) => [
            c.label,
            value(c.model, c.unit),
            c.low === c.high
              ? value(c.low, c.unit)
              : `${value(c.low, c.unit)} to ${value(c.high, c.unit)}`,
            c.verdict,
          ]),
        };
  });
}

function validationTables(v: Validation): Table[] {
  const cells = v.closure
    .filter((r) => Math.max(r.actual, r.model) >= 30)
    .sort((a, b) => b.actual - a.actual);
  return [
    ...checkTables(v.checks),
    {
      title: 'Before any correction: simulated money against the national accounts',
      intro:
        'Every line of at least $30 billion. The model builds these from insurance claims, not from the accounts. Lines at 0% are programs the model does not simulate; their money is added from the accounts.',
      head: ['Service', 'Payer', '>Model ($B)', '>Accounts ($B)', '>Ratio'],
      rows: cells.map((r) => [
        r.sector,
        r.payer,
        r.model.toFixed(0),
        r.actual.toFixed(0),
        percent(r.model / r.actual),
      ]),
    },
  ];
}
export const validation = (v: Validation): void => show(validationTables(v));

function thenTables(t: ThenAndNow): Table[] {
  const { perPerson, places, setters, sameThing, shifts } = t;
  const amount = (x: number, unit: Shift['unit']): string =>
    unit === 'number' ? x.toFixed(x < 10 ? 1 : 0) : value(x, unit);
  const row = (s: Pick<Shift, 'label' | 'unit' | 'then' | 'now'>): string[] => [
    s.label,
    amount(s.then, s.unit),
    amount(s.now, s.unit),
    s.unit === 'percent' ? '' : `${s.now >= s.then ? '+' : ''}${percent(s.now / s.then - 1)}`,
  ];
  const head = ['', '>1999', '>2023', '>Change'];
  const of = (s: Shift): string => s.at.split('/')[1]!;
  const group = (id: string): string => labelOf(`people/${id}`)[1];
  const people = shifts.filter((s) => s.at.startsWith('people/'));
  const ofHundred = (x: number, year: 'then' | 'now'): string =>
    `$${((100 * x) / perPerson[year]).toFixed(1)}`;
  return [
    {
      title: '1999 and 2023: spending per person',
      intro: `In 2023 dollars: a 1999 dollar counts as $${t.worth.toFixed(2)}. If people today had the ages of 1999 and nothing else changed, spending would be ${percent(-t.agesAlone)} lower. Hospital spending grew ${percent(t.hospital.spending)}. At the prices of 1999, the care behind it grew ${percent(t.hospital.care)}. Private prices rising faster than Medicare\u2019s explain ${percent(t.hospital.privatePrices)} of the growth, or ${percent(t.hospital.privatePricesLow)} if the hospital association\u2019s survey is right about today\u2019s prices.`,
      head,
      rows: [...places.map(row), row({ label: 'Total', unit: 'dollars', ...perPerson })],
    },
    {
      title: '1999 and 2023: who set the price',
      intro:
        'Spending per person in 2023 dollars, by the deal behind the price. The last column is the part that pays doctors for services on the list that the AMA\u2019s committee advises on.',
      head: [
        'Who set the price',
        '>1999',
        '>2023',
        '>Change',
        '>Of each $100, 1999',
        '>2023',
        '>On the doctors\u2019 list, 2023',
      ],
      rows: setters.map((s) => [
        ...row({ ...s, unit: 'dollars' }),
        ofHundred(s.then, 'then'),
        ofHundred(s.now, 'now'),
        s.onList.now > 0 ? ofHundred(s.onList.now, 'now') : '',
      ]),
    },
    {
      title: 'What something that cost $100 in 1999 costs now',
      intro: 'After inflation, and by who sets the price.',
      head: ['', 'Who sets the price', '>Now'],
      rows: sameThing.map((x) => [
        x.label,
        SETTER_LABEL[x.setter],
        `$${(100 * (1 + x.change)).toFixed(0)}`,
      ]),
      foot: 'A brand-name drug of today is mostly not the one of 1999. The price of a generic in 1999 is an estimate.',
    },
    {
      title: '1999 and 2023: how much care, what it cost, and who paid',
      intro:
        'Simulated, in 2023 dollars. Prices are what the model takes in or works out before any correction to the national accounts.',
      head,
      rows: shifts.filter((s) => !people.includes(s)).map(row),
    },
    {
      title: '1999 and 2023: people by main coverage',
      intro: 'Simulated, in 2023 dollars.',
      head: [
        'Coverage',
        '>Per 1,000, 1999',
        '>2023',
        '>Care each, 1999',
        '>2023',
        '>They pay in all, 1999',
        '>2023',
        '>At the counter, 1999',
        '>2023',
      ],
      rows: [...new Set(people.map(of))].map((id) => [
        group(id),
        ...people
          .filter((s) => of(s) === id)
          .flatMap((s) => [amount(s.then, s.unit), amount(s.now, s.unit)]),
      ]),
    },
    ...checkTables(t.checks, ', for 1999'),
  ];
}
export const then = (t: ThenAndNow): void => show(thenTables(t));

function growthTables(g: Growth): Table[] {
  const { against, perPerson, economy, causes, reversible, reversed, received, workers, ways } = g;
  const rise = perPerson.now - perPerson.then;
  const share = (x: number): string => percent(x / economy.now, 1);
  const part = (x: number): string => `$${((100 * x) / rise).toFixed(0)}`.replace('$-', '-$');
  const places = [
    ['provider/hospital', 'Hospitals'],
    ['provider/physician', 'Doctors and clinics'],
    ['provider/drugs', 'Prescription drugs'],
    ['provider/longTerm', 'Nursing, home and community care'],
    ['provider/other', 'Dentists, therapists, equipment'],
  ] as const;
  const cause = (id: string): Growth['causes'][number] => causes.find((c) => c.id === id)!;
  const step = (way: string, name: string, s: Step): string[] => {
    const after = perPerson.now * (1 + s.percent);
    return [
      way,
      name,
      signed(s.change),
      percent(s.percent, 1),
      dollars(after),
      share(after),
      percent(s.care, 1),
      percent(s.careOffered, 1),
      plus(s.atRisk),
    ];
  };
  return [
    {
      title: 'Why spending per person rose from 1999 to 2023',
      intro: `Simulated, in 2023 dollars. Spending per person rose from ${dollars(perPerson.then)} to ${dollars(perPerson.now)}. The parts add up to the whole rise. The range is how far other readings of the inputs move a part. Two parts are read off the national accounts, so no reading moves them. The last column is what today's spending would change by if only this cause were as in 1999.`,
      head: [
        'Cause',
        '>$ per person',
        '>Of each $100',
        '>Range',
        ...places.map(([, name]) => `>${name}`),
        '>Elsewhere',
        '>Without it, today',
      ],
      rows: causes.map((c) => {
        const at = places.map(([id]) => c.places[id] ?? 0);
        return [
          c.label,
          dollars(c.amount),
          part(c.amount),
          c.low === c.high ? 'does not move' : `${dollars(c.low)} to ${dollars(c.high)}`,
          ...at.map(dollars),
          dollars(c.amount - at.reduce((sum, x) => sum + x, 0)),
          dollars(c.undone),
        ];
      }),
      foot: `Health care took ${percent(perPerson.then / economy.then, 1)} of the economy in 1999 and ${share(perPerson.now)} in 2023. At the share of 1999 it would cost ${dollars(g.sameShare)} per person today, so ${dollars(g.sameShare - perPerson.then)} of the rise only kept pace with a richer country. If four of the causes were all as in 1999 (${reversible.map((id) => cause(id).label.toLowerCase()).join('; ')}), it would take ${share(reversed)}.`,
    },
    {
      title: 'Who received the extra money since 1999',
      intro: 'Per person of the whole population, in 2023 dollars.',
      head: ['', '>1999', '>2023', '>Change', '>Of each $100'],
      rows: Object.entries(received)
        .map(([id, x]) => ({ id, ...x, change: x.now - x.then }))
        .sort((a, b) => b.change - a.change)
        .map((x) => [
          labelOf(`end/${x.id}`)[1],
          dollars(x.then),
          dollars(x.now),
          dollars(x.change),
          part(x.change),
        ]),
      foot: `Of every 1,000 people, ${workers.then.toFixed(0)} worked in health care in 1999 and ${workers.now.toFixed(0)} in 2023.`,
    },
    ...(against.length
      ? [
          {
            title: 'What works against the causes of the rise',
            intro:
              'Each change is tried alone, in 2023 dollars per person. The second column is what today\u2019s spending would change by if the cause were as in 1999, and the fourth how much of that the change brings about. For insurance that is only what insurers and programs spend on themselves.',
            head: [
              'Cause',
              '>As in 1999',
              'Change',
              '>Against this cause',
              '>All it does',
              '>Amount of care',
              '>If hospitals and doctors do less for less pay',
            ],
            rows: against.map((x) => [
              cause(x.cause).label,
              dollars(cause(x.cause).undone),
              x.label,
              dollars(x.own),
              dollars(x.total),
              percent(x.care, 1),
              percent(x.careOffered, 1),
            ]),
          },
        ]
      : []),
    {
      title: 'Four ways back toward the cost of 1999',
      intro: `Each step adds to those before it. In 1999 spending was ${dollars(perPerson.then)} per person, ${percent(1 - perPerson.then / perPerson.now, 1)} less than today. At that year's share of the economy it would be ${dollars(g.sameShare)}, ${percent(1 - g.sameShare / perPerson.now, 1)} less.`,
      head: [
        'Way',
        'Step',
        '>$ billions a year',
        '>Change',
        '>Per person',
        '>Share of the economy',
        '>Amount of care',
        '>If hospitals and doctors do less for less pay',
        '>More hospitals losing over 5%',
      ],
      rows: ways.flatMap((w) => [
        ...w.steps.map((s) => step(w.label, s.label, s)),
        step(w.label, 'All of it, if everything works as badly as studies allow', w.least),
        step(w.label, 'All of it, if everything works as well as studies allow', w.most),
      ]),
      foot: `If spending per person only followed prices from now on, health care would take the share of 1999 again in ${g.years.toFixed(0)} years, because the economy grows by ${percent(g.yearly, 1)} a year per person. After all steps it would still take ${ways.map((w) => w.years.toFixed(0)).join(', ')} years, in the order of the table.`,
    },
  ];
}
export const growth = (g: Growth): void => show(growthTables(g));

function whyTables({ gap: r, prices, dollar }: Why): Table[] {
  const table = (title: string, intro: string, part: RootCause['price']): Table => {
    const row = (name: string, x: Pick<FactorResult, 'amount' | 'low' | 'high'>): string[] => [
      name,
      dollars(x.amount),
      `${dollars(x.low)} to ${dollars(x.high)}`,
      percent(x.amount / r.gap),
    ];
    return {
      title,
      intro,
      head: ['Reason', '>Per person', '>Likely range', '>Share of gap'],
      rows: [
        ...[...part.factors].sort((a, b) => b.amount - a.amount).map((f) => row(f.label, f)),
        row('Not explained', {
          amount: part.unexplained,
          low: part.unexplainedLow,
          high: part.unexplainedHigh,
        }),
      ],
    };
  };
  const total = (key: 'us' | 'peers' | 'model'): number =>
    r.closure.reduce((s, c) => s + c[key], 0);
  return [
    table(
      'Why the US pays more: by price',
      `The US spends ${dollars(r.us)} per person; comparable wealthy countries average ${dollars(r.peers)}. The gap is ${dollars(r.gap)}.`,
      r.price,
    ),
    table(
      'The same gap, by who receives the money',
      'A second way to describe the same dollars. Never add it to the table above.',
      r.income,
    ),
    {
      title: 'Test: give the US the prices, paperwork and care use of other countries',
      head: ['Spending per person', '>US today', '>Other countries', '>US at their values'],
      rows: [
        ...r.closure.map((c) => [c.label, dollars(c.us), dollars(c.peers), dollars(c.model)]),
        ['Total', dollars(total('us')), dollars(total('peers')), dollars(total('model'))],
      ],
      foot: `Richer countries spend more on health. A country with US income would be expected to spend about ${dollars(r.wealth.expected)} (${dollars(r.wealth.low)} to ${dollars(r.wealth.high)}, depending on how income is measured).`,
    },
    {
      title: 'Why private plans pay hospitals more than twice the Medicare price',
      intro:
        'Average private price as a multiple of Medicare, changing one feature of the market at a time.',
      head: ['Situation', '>Price'],
      rows: prices.map((p) => [p.label, `${p.price.toFixed(2)} x`]),
    },
    {
      title: 'Where the money that private plans pay hospitals goes',
      intro:
        'Costs are all that hospitals spend, shared out by how much care each patient gets. This says what the money covers, not why the price is what it is.',
      head: ['Use', '>$ billions', '>Cents of each dollar'],
      rows: (
        [
          ["Care of the private plans' own patients", dollar.own],
          ['Cost of Medicare patients that Medicare does not cover', dollar.medicare],
          ['Cost of Medicaid patients that Medicaid does not cover', dollar.medicaid],
          ['Cost of uninsured patients that nobody covers', dollar.uninsured],
          ['Left over', dollar.left],
        ] as const
      ).map(([use, x]) => [use, billions(x), ((100 * x) / dollar.paid).toFixed(0)]),
      foot: `If private prices had to make up for other payers, a hospital with one percentage point more Medicare and Medicaid patients would need private prices ${percent(dollar.perPoint, 1)} higher.`,
    },
  ];
}
export const why = (answers: Why): void => show(whyTables(answers));

function germanyTables(g: Germany): Table[] {
  type Both = Germany['work']['day'];
  const cents = (x: number): string => x.toFixed(2);
  const money = (x: number): string => (x < 100 ? `$${x.toFixed(2)}` : dollars(x));
  const beside = ['>US', '>Germany', '>Difference'];
  const row = (name: string, [us, german]: Both): string[] => [
    name,
    dollars(us),
    dollars(german),
    dollars(us - german),
  ];
  const lines = (names: Record<string, string>, list: Record<string, Both>): string[][] =>
    Object.entries(names).map(([key, name]) => row(name, list[key]!));
  const pair = (name: string, [us, german]: Both, digits: number): string[] => [
    name,
    us.toFixed(digits),
    german.toFixed(digits),
  ];
  const sorted = <T extends Compared>(list: T[]): T[] =>
    [...list].sort((a, b) => a.germany / a.us - b.germany / b.us);
  const { stays, withoutNight, inOffice, work, stay, knee, perPerson, steps, elsewhere } = g;
  const step = (name: string, s: Steps): string[] => [
    name,
    dollars(s.us),
    dollars(-s.aboveMedicare),
    dollars(-s.aboveGermany),
    dollars(s.atGermanPrices),
    dollars(s.germany),
    s.amount.toFixed(2),
  ];
  return [
    {
      title: 'The same hospital stay in the United States and in Germany',
      intro:
        'What Medicare and German health plans pay in 2023 for patients with the same diagnosis and severity. Doctors and buildings are included on both sides. Euros are turned into dollars that buy as much.',
      head: [
        'Stay',
        '>Medicare pays',
        '>Germany pays',
        '>Where Medicare pays 1',
        '>For the mildest patients',
      ],
      rows: sorted(stays.list).map((x) => [
        x.name,
        dollars(x.us),
        dollars(x.germany),
        cents(x.germany / x.us),
        cents(x.mildest / x.us),
      ]),
      foot: `Half of the kinds of stays are above ${cents(stays.middle)}, half below; at the bank's exchange rate the middle would be ${cents(stays.exchange)}. All together, weighted by what Medicare's patients are in hospital for: ${cents(stays.weighted)} (operations ${cents(stays.operations)}, illnesses ${cents(stays.illnesses)}). If all American patients were as healthy as the mildest group in Germany, the middle would be ${cents(stays.mildest)}. The kinds listed are ${percent(stays.covered)} of Medicare's stays. The average stay of all patients costs ${dollars(stays.whole[0])} at Medicare's prices and ${dollars(stays.whole[1])} in Germany, which is ${cents(stays.whole[1] / stays.whole[0])}.`,
    },
    {
      title: 'Care in a hospital without a night, and what Germany pays for the same',
      intro:
        'The services Medicare spends most on, 2023. Germany often keeps these patients for a night, and then its price is that of a stay. The last column is the price there if nobody stays.',
      head: [
        'Service',
        'Kind',
        '>Medicare pays',
        '>Germany pays',
        '>Where Medicare pays 1',
        '>Without a stay there as well',
      ],
      rows: sorted(withoutNight.list).map((x) => [
        x.name,
        KINDS[x.kind],
        money(x.us),
        money(x.germany),
        cents(x.germany / x.us),
        cents(x.cheapest / x.us),
      ]),
      foot: `Together, by what Medicare spends: ${cents(withoutNight.all)}. ${Object.entries(KINDS)
        .map(([key, name]) => `${name}: ${cents(withoutNight.kinds[key as keyof typeof KINDS][0])}`)
        .join(
          '. ',
        )}. Care without a night brings American hospitals ${percent(withoutNight.ofHospitals[0])} of what they take in for patients, and German ones ${percent(withoutNight.ofHospitals[1])}.`,
    },
    {
      title: 'The same care in a doctor’s office',
      head: ['Service', '>Medicare pays', '>Germany pays', '>Where Medicare pays 1'],
      rows: inOffice.list.map((x) => [
        x.name,
        money(x.us),
        money(x.germany),
        cents(x.germany / x.us),
      ]),
      foot: `Together, by what Medicare spends: ${cents(inOffice.all)}.`,
    },
    {
      title: 'Simple care in the hospitals of other countries',
      intro: 'What is paid there, or what it costs, where Medicare pays 1. Germany is the low end.',
      head: [
        'Country',
        '>Visit in a hospital clinic',
        '>Six kinds of scans',
        '>Emergency visit, tests included',
      ],
      rows: ['Germany', 'France', 'Netherlands', 'Australia'].map((country) => [
        country,
        ...(['clinic', 'scans', 'emergency'] as const).map((what) => {
          const x = elsewhere[what][country];
          return x === undefined ? 'not found' : cents(x);
        }),
      ]),
    },
    {
      title: 'What an average hospital stay costs, line by line',
      intro: `Average of all patients in 2023, ${stay.days[0].toFixed(1)} days in the US and ${stay.days[1].toFixed(1)} in Germany. The German split is that of 2021.`,
      head: ['Line', ...beside],
      rows: [...lines(LINES, stay.lines), row('Total', stay.total)],
    },
    {
      title: 'The work in a hospital stay',
      head: ['', '>US', '>Germany'],
      rows: [
        pair('Full-time workers for ten patients in bed', work.forTen, 0),
        ...(
          [
            ['doctors', 'doctors on the payroll'],
            ['nurses', 'nurses and aides'],
            ['treating', 'others who treat'],
            ['offices', 'offices and managers'],
            ['otherStaff', 'cleaners, kitchens, technicians'],
          ] as const
        ).map(([key, name]) => pair(`Hours for a patient each day: ${name}`, work.hours[key], 1)),
        pair('Hours for a patient each day: all', work.day, 1),
        pair('Hours for a whole stay', work.stay, 0),
        pair('Stays for every 1,000 people in a year', stay.perThousand, 0),
        ['A full-time worker other than a doctor costs, a year', ...work.worker.map(dollars)],
        [
          'Administration, part of all hospital costs',
          ...work.administration.map((x) => percent(x, 1)),
        ],
      ],
      foot: `Of the difference in what the staff of a stay costs, doctors aside, ${percent(work.people)} is more people and the rest higher pay.`,
    },
    {
      title: 'A new knee, line by line',
      intro:
        'What it takes in an American hospital at the price Medicare pays in 2026, and what German hospitals measured, moved to the price of 2023.',
      head: ['Line', ...beside],
      rows: [...lines(KNEE_LINES, knee.lines), row('Total at public prices', knee.total)],
      foot: `American private plans pay ${dollars(knee.privatePlans)} on top.`,
    },
    {
      title: 'Spending per person, by kind of care',
      intro: 'All payers, 2023, at purchasing power.',
      head: ['Kind of care', ...beside],
      rows: [...lines(SPENT_ON, perPerson.kinds), row('Total', perPerson.total)],
    },
    {
      title: 'Is it the price or the amount of care?',
      intro: 'From what Americans spend to what Germans spend, $ per person a year.',
      head: [
        'Kind of care',
        '>US',
        '>Private plans pay Medicare’s price',
        '>Medicare pays Germany’s price',
        '>US at German prices',
        '>Germany',
        '>Care in Germany where the US gets 1',
      ],
      rows: [step(SPENT_ON.stays, steps.stays), step(SPENT_ON.withoutNight, steps.withoutNight)],
    },
  ];
}
export const germany = (g: Germany): void => show(germanyTables(g));

function hospitalTables(r: Reported): Table[] {
  const count = (x: number): string => Math.round(x).toLocaleString('en-US');
  const link = (x: number): string => x.toFixed(2).replace(/^-0\.00$/, '0.00');
  const { groups, follows, explained } = r.states;
  const { middle, readings } = r.privatePrice;
  return [
    {
      title: 'What real hospitals report',
      intro: `${count(r.hospitals)} hospitals in ${r.metros} metro areas and ${r.rural} rural areas, with ${count(r.beds)} beds and ${r.stays.toFixed(1)} million stays in 2023. Patients brought in $${count(r.revenue)} billion. Spending is compared per unit of care, where the average hospital spends 100.`,
      head: ['Compared by', 'Group', '>Hospitals', '>Kept', '>Losing money', '>Spending'],
      rows: r.comparisons.flatMap((c) =>
        c.groups.map((g, k) => [
          k === 0 ? c.title : '',
          g.label,
          count(g.hospitals),
          percent(g.kept, 1),
          percent(g.losing),
          g.cost === undefined ? 'unknown' : (100 * g.cost).toFixed(0),
        ]),
      ),
      foot: '"Kept" is the share of their income left after all spending. Shares of care are worked out from the reports. Two things that go together need not be cause and effect.',
    },
    {
      title: 'What hospitals do with extra income',
      intro:
        'How much more a hospital spends on the same care if it takes in 10% more for it than others of its kind in the state. Errors in counting care push the higher answer up. The lower one checks with days of stay.',
      head: ['Kind of hospital', '>At least', '>At most'],
      rows: r.extraSpent.map((x) => [x.label, percent(0.1 * x.low, 1), percent(0.1 * x.high, 1)]),
    },
    {
      title: 'What sets states with high private prices apart',
      intro:
        'Private hospital prices by state, as RAND finds them in insurance claims, beside what the hospitals of those states report. Each state counts once.',
      head: [
        'States by private price',
        '>Times Medicare',
        '>Spending',
        '>Kept',
        '>Care for Medicare',
        '>Care for Medicare and Medicaid',
        '>Share of local beds',
        '>For-profit',
      ],
      rows: [
        ...groups.map((g) => [
          g.label,
          g.price.toFixed(2),
          (100 * g.cost).toFixed(0),
          percent(g.kept, 1),
          percent(g.medicare),
          percent(g.public),
          percent(g.local),
          percent(g.forProfit),
        ]),
        [
          'Goes with the price (0 no link, 1 in lockstep)',
          '',
          ...[
            follows.cost,
            follows.kept,
            follows.medicare,
            follows.public,
            follows.local,
            follows.forProfit,
          ].map(link),
        ],
      ],
      foot: `Spending and what is kept explain ${percent(explained)} of the differences in price between states.`,
    },
    {
      title: "Private prices worked out from the hospitals' own books",
      intro: `Take away what Medicare and Medicaid paid, and everyone else with insurance paid about ${middle.toFixed(2)} times Medicare on average. Small programs such as workers\u2019 compensation cannot be told apart from private plans here. The reports leave room for doubt. Each row changes one reading of them.`,
      head: ['What is uncertain', '>Lowest', '>Highest'],
      rows: readings.map((x) => [x.label, x.low.toFixed(2), x.high.toFixed(2)]),
    },
  ];
}
function claimsTables(c: ClaimsReport, perPoint?: number): Table[] {
  const count = (x: number): string => Math.round(x).toLocaleString('en-US');
  const change = (x: Change): string =>
    `${percent(x.change, 1)} (give or take ${percent(x.give, 1)})`;
  const apart = (x: Change): string =>
    `${percent(Math.abs(x.change), 1)} ${x.change < 0 ? 'less' : 'more'} (give or take ${percent(x.give, 1)})`;
  const names = ['Lowest prices', 'Second fifth', 'Middle fifth', 'Fourth fifth', 'Highest prices'];
  const { sisters, state, reports, patients, local } = c.follows;
  return [
    {
      title: 'What private plans really pay each hospital',
      intro: `Insurance claims collected by RAND show what private plans paid ${count(c.hospitals)} of the hospitals in 2020 to 2022. These have ${percent(c.beds)} of all beds. The general hospitals among them, in five groups of equal size:`,
      head: [
        'Hospitals by private price',
        '>Times Medicare',
        '>By their own books',
        '>Kept',
        '>Losing money',
        '>Spending',
        '>Care for Medicare',
        '>Care for Medicaid',
        '>Share of local stays',
        '>Not in a system',
        '>Four or five stars',
      ],
      rows: c.fifths.map((g, k) => [
        names[k]!,
        g.price.toFixed(2),
        g.books.toFixed(2),
        percent(g.kept, 1),
        percent(g.losing),
        (100 * g.cost).toFixed(0),
        percent(g.medicare),
        percent(g.medicaid),
        percent(g.local),
        percent(g.alone),
        percent(g.good),
      ]),
      foot: '"By their own books" is what their reports leave for private patients once public programs have paid. Spending is per unit of care, where the average of these hospitals is 100. The share of local stays is that of the whole system. Stars are Medicare\u2019s rating.',
    },
    {
      title: 'What private plans pay where one owner is strong, and where none is',
      intro:
        'General hospitals in metro areas, by the share of all local stays that their owner has.',
      head: [
        "Owner's share of local stays",
        '>Hospitals',
        '>Times Medicare',
        '>Kept',
        '>Spending',
        '>Care for Medicaid',
      ],
      rows: c.byShare.map((g, k) => {
        const from = c.byShare[k - 1]?.below;
        return [
          from === undefined
            ? `Under ${percent(g.below)}`
            : g.below < 1
              ? `${percent(from)} to ${percent(g.below)}`
              : `${percent(from)} or more`,
          count(g.hospitals),
          g.price.toFixed(2),
          percent(g.kept, 1),
          (100 * g.cost).toFixed(0),
          percent(g.medicaid),
        ];
      }),
      foot: 'Metro areas can be large, so an owner with a small share may still be the only choice in its part of town.',
    },
    {
      title: 'What private plans pay by kind of owner',
      intro: 'General hospitals with a price in the claims.',
      head: [
        'Owner',
        '>Hospitals',
        '>Of all hospital care',
        '>Times Medicare',
        '>Spending',
        '>Kept',
        '>Care for Medicaid',
      ],
      rows: c.owners.map((g) => [
        g.label,
        count(g.hospitals),
        percent(g.ofAllCare),
        g.price.toFixed(2),
        (100 * g.cost).toFixed(0),
        percent(g.kept, 1),
        percent(g.medicaid),
      ]),
      foot: `Beside nonprofit hospitals of the same state, size, teaching role, local share and share of poor patients, private plans pay for-profit hospitals ${apart(c.besideNonprofit.forProfit)}, and public ones ${apart(c.besideNonprofit.public)}.`,
    },
    {
      title: "What a hospital's private price goes with",
      head: ['Known about the hospital', '>Share of the differences explained'],
      rows: [
        ['The company and the area, where it has a sister hospital there', percent(sisters)],
        ['The state', percent(state)],
        [
          'Size, patients, kind of owner, teaching and share of local stays together',
          percent(reports),
        ],
        ['Only the share of patients on public programs or without insurance', percent(patients)],
        ['Only the share of local stays that its owner has', percent(local)],
      ],
      foot: `In ${c.sameCity.metros} metro areas, claims show prices for three owners or more. In the middle one of these areas, the most expensive owner is paid ${c.sameCity.ratio.toFixed(2)} times as much as the cheapest. In ${percent(c.dominated)} of all metro areas one owner has at least half of all stays.`,
    },
    {
      title: 'Do hospitals charge private plans more to make up for others?',
      intro: `How much higher private prices are beside hospitals of about the same size that have 10 points less of something.${perPoint === undefined ? '' : ` If private prices made up for all that public programs and uninsured people do not pay, 10 points more of these patients would mean prices about ${percent(10 * perPoint)} higher.`}`,
      head: [
        'Compared by',
        '>Public or uninsured patients',
        '>Only Medicaid or uninsured',
        ">Owner's share of local stays",
      ],
      rows: c.readings.map((r) => [r.label, change(r.public), change(r.poor), change(r.local)]),
    },
    {
      title: 'What hospitals do with the income from high prices',
      intro:
        'How much more a hospital spends on the same care where higher private prices bring in 10% more for it, beside others of its kind in the state. Income and spending come from its own report, the price from insurance claims.',
      head: ['Kind of hospital', '>Spends more'],
      rows: c.spent.map((x) => [x.label, change(x)]),
    },
  ];
}
function overTimeTables({ prices, money, costs, timing }: OverTime): Table[] {
  const points = (x: Change): string[] => [`${x.change.toFixed(1)}%`, `${x.give.toFixed(1)}%`];
  const cents = (x: Change): string[] =>
    [x.change, x.give].map((v) => `${Math.round(100 * v)} cents`);
  const percents = (x: Change): string =>
    `${x.change.toFixed(2)}% (give or take ${x.give.toFixed(2)})`;
  const hundred = ({ change, give }: Change): string =>
    `${Math.round(100 * change)} (give or take ${Math.round(100 * give)})`;
  const { places, books } = prices;
  const { all: moved } = money.owners;
  const followed =
    'Hospitals followed from 2016 to 2024, for the same amount of care, beside others in their state.';
  const kinds = { all: 'All', n: 'Nonprofit', f: 'For-profit', g: 'Public' } as const;
  const became = (title: string, intro: string, t: Tested, foot: string): Table => ({
    title,
    intro: `${followed} ${intro}`,
    head: ['Hospitals, or what is counted differently', '>Of each dollar', '>Give or take'],
    rows: [
      ...(['all', 'n', 'f', 'g'] as const).map((k) => [kinds[k], ...cents(t.owners[k].passed)]),
      ...t.otherwise.map((x) => [x.label, ...cents(x)]),
    ],
    foot,
  });
  return [
    {
      title: 'Do private prices rise after costs rose?',
      intro: `${followed} Change in the price that private plans pay, from insurance claims of 2018 to 2020 to those of 2020 to 2022.`,
      head: ['Where this had happened', '>Hospitals', '>Price later', '>Give or take'],
      rows: [
        ...prices.afterCosts.map((x) => [
          `${x.label}: 10% more`,
          x.hospitals.toLocaleString('en-US'),
          ...points(x),
        ]),
        ...(
          [
            ['The same care had cost 10% more to begin with', prices.ifExpensive],
            ['Temporary staff came to cost 1% of its spending more', prices.afterStaff],
            ['Medicaid came to pay 1% of its spending more', prices.afterMoney],
          ] as const
        ).map(([label, x]) => [label, x.hospitals.toLocaleString('en-US'), ...points(x)]),
      ],
      foot: `Of the most expensive fifth of ${places.hospitals} hospitals in the claims of 2016 to 2018, ${percent(places.stillHigh)} are still among the most expensive two fifths in those of 2020 to 2022. Changes from one round of claims to the next are less reliable than differences between hospitals: a price 10% higher goes with ${books.level.change.toFixed(1)}% more income in the hospital's own books, one that rose by 10% with ${books.rise.change.toFixed(1)}%.`,
    },
    became(
      'What hospitals did with extra money',
      'What they spent of each dollar if Medicaid suddenly paid more, or saved if it paid less.',
      money,
      `Medicaid\u2019s pay for the same care changed suddenly ${moved.jumps} times. ${moved.raises!.cases} of these changes were raises, and the middle one was worth ${percent(moved.raises!.usual, 1)} of the hospital\u2019s spending. The reports do not say why a change came. Leaving out any one state gives ${money.withoutOneState.map((x) => Math.round(100 * x)).join(' to ')} cents. In a made-up country where the truth is known, this method reads about 10 cents too high. Where a raise was worth 1% of spending, all spending rose by ${percents(money.owners.all.spending)} and pay for staff by ${percents(money.owners.all.payroll)}.`,
    ),
    became(
      'What extra costs brought in',
      'What came back as income for each extra dollar of spending, where temporary staff cost more in 2021 and 2022 than in 2018 and 2019.',
      costs,
      'In a made-up country where the truth is known, the first way reads up to 20 cents too high, and counting only a larger part of all pay for staff reads too low.',
    ),
    {
      title: 'Year by year',
      intro:
        "$ for each extra $100 that came in, or that was spent. On the left the last year before a jump in Medicaid's pay is 0. On the right 2018 and 2019 are.",
      head: ['Money: year', '>Income', '>Spending', 'Costs: years', '>Spending', '>Income'],
      rows: costs.path.map((c, k) => {
        const m = money.path[k];
        return [
          ...(m ? [`${m.when}`, hundred(m.income), hundred(m.spending)] : ['', '', '']),
          `${c.when} and ${c.when + 1}`,
          hundred(c.spending),
          hundred(c.income),
        ];
      }),
    },
    {
      title: 'What grows after what',
      intro: `${followed} Growth in the years after two years in which income or spending had grown by 10% more.`,
      head: [
        'What had grown',
        '>Years later',
        '>Income',
        '>Give or take',
        '>Spending',
        '>Give or take',
      ],
      rows: timing.flatMap((t) =>
        (
          [
            ['Income', t.afterIncome],
            ['Spending', t.afterSpending],
          ] as const
        ).map(([label, x]) => [
          label,
          `${t.years}`,
          ...points({ change: 10 * x.income.change, give: 10 * x.income.give }),
          ...points({ change: 10 * x.spending.change, give: 10 * x.spending.give }),
        ]),
      ),
      foot: 'This proves no cause. Hospitals that simply keep growing show the same.',
    },
  ];
}
export const hospitals = (r: Reported, c: ClaimsReport, o: OverTime): void =>
  show([...hospitalTables(r), ...claimsTables(c), ...overTimeTables(o)]);

function refuseTables(r: Refusals): Table[] {
  const ofHundred = (x: number): string => `$${(100 * x).toFixed(0)}`;
  const row = (label: string, x: Span): string[] => [
    label,
    ofHundred(x.part),
    x.low === x.high ? '' : `${ofHundred(x.low)} to ${ofHundred(x.high)}`,
  ];
  return [
    {
      title: 'Where nobody can say no to a price',
      intro: `Simulated. Of each $100 spent on hospitals, doctors and drugs for the ${(r.people / 1e6).toFixed(0)} million people with private insurance, ${dollars(r.money / 1e9)} billion a year in all. The rows overlap.`,
      head: ['Why nobody can, or has no reason to', '>Of each $100', '>Likely range'],
      rows: [
        ...REASONS.map((k) => row(REASON_LABEL[k], r.reasons[k])),
        row('At least one of these', r.any),
        row('Neither the patient nor the insurer can', r.nobody),
      ],
      foot: `${percent(r.atLimit.part, 1)} of these people reach their yearly limit (${percent(r.atLimit.low, 1)} to ${percent(r.atLimit.high, 1)}). A large part of the local hospital care means over 30% of all stays, or a rural area. The range tries 50% without rural areas and 25%, emergencies from 40% to 65% of all stays, and yearly limits from 30% lower to 40% higher.`,
    },
    {
      title: 'What patients keep if they pick a cheaper place',
      intro:
        'Of each $100 saved by going to a place that charges a fifth less. The rest stays with the insurer or the employer.',
      head: ['Care', '>The patient keeps', '>Likely range'],
      rows: [
        row(
          'Care that can be planned: outpatient surgery, scans, tests, procedures',
          r.keeps.planned,
        ),
        row('The same, for patients who stay below their yearly limit', r.keeps.below),
        row('Hospital stays', r.keeps.stays),
      ],
      foot: `In a study of leg scans it was $28 of each $100. The model spreads the deductible evenly over many bills, so it probably shows too little for a single scan. Leaving a hospital out also takes room elsewhere. In metro areas, owners who treat ${percent(r.room.all)} of all hospital patients have more of them than the free beds of all others nearby could take, if a hospital can fill 85% of its beds. For ${percent(r.room.half)} of the patients not even half of their owner's would fit, and for ${percent(r.room.oneInsurer)} not even the part that one large insurer brings.`,
    },
  ];
}
export const refuse = (r: Refusals): void => show(refuseTables(r));

function insurerTables(x: Insurers, facts: Evidence): Table[] {
  const ofHundred = (part: number): string => `$${(100 * part).toFixed(1)}`;
  const none = '';
  const sumOver = (list: number[]): number => list.reduce((s, n) => s + n, 0);
  const decades = [...new Set(x.history.map((h) => 10 * Math.floor(h.year / 10)))];
  const [insured, own, advantage] = [facts.keptInsured!, facts.keptOwn!, facts.keptAdvantage!].map(
    (f) => dollars(f.v[0]!),
  );
  const earned = [
    ['UnitedHealth', facts.earnedUnitedHealth!.v],
    ['CVS Health (Aetna)', facts.earnedCvs!.v],
    ['Cigna', facts.earnedCigna!.v],
    ['Elevance', facts.earnedElevance!.v],
    ['Humana', facts.earnedHumana!.v],
  ] as const;
  const column = (k: number): number => sumOver(earned.map(([, v]) => v[k] ?? 0));
  const [more] = x.moves as [Insurers['moves'][number]];
  return [
    {
      title: 'What each kind of plan leaves private insurers',
      intro:
        'Simulated for 2023, with the shares that regulators and surveys report. What insurers keep pays for running the plans, for taxes on premiums and for profit. Members are not given for Medicaid, where surveys and rolls disagree, nor for supplements, because many people have several.',
      head: [
        'Kind of plan',
        'Who picks the insurer',
        'Who pays if a hospital charges more',
        '>Members (millions)',
        '>Paid for care ($ billions)',
        '>Kept ($ billions)',
        '>Kept of each $100',
        '>Kept per member',
      ],
      rows: (Object.keys(PLANS) as PlanKind[]).map((kind) => {
        const { members, claims, kept, share, perMember } = x.plans[kind];
        const { label: name, picks, pays } = PLANS[kind];
        return [
          name,
          picks,
          pays,
          members === null ? none : (members / 1e6).toFixed(1),
          billions(claims),
          billions(kept),
          ofHundred(share),
          perMember === null ? none : dollars(perMember),
        ];
      }),
      foot: `Together with Medicare’s drug plans they keep $${billions(x.kept)} billion and earn $${billions(x.profit, 1)} billion of it, before investments and income tax. Per member, KFF counts ${insured} where employers buy insurance, ${own} where people buy it for themselves, and ${advantage} in private Medicare plans. Plans for teeth are left out of the figures per member.`,
    },
    {
      title: 'What private insurers have kept of each $100 of premiums',
      intro:
        'National accounts. A law of 2010 says that at least 80% or 85% of premiums has to go to care. The share kept was about the same long before.',
      head: ['Years', '>Average', '>Lowest year', '>Highest year'],
      rows: decades.map((from) => {
        const list = x.history.filter((h) => h.year >= from && h.year < from + 10);
        const shares = list.map((h) => h.share);
        return [
          `${from} to ${list.at(-1)!.year}`,
          ofHundred(sumOver(shares) / shares.length),
          ofHundred(Math.min(...shares)),
          ofHundred(Math.max(...shares)),
        ];
      }),
      foot: `From ${x.since.from} to ${x.since.to} the bills that private insurers pay grew by ${percent(x.since.bills)} per person after inflation, and what they keep by ${percent(x.since.kept)}.`,
    },
    {
      title: 'If every hospital and doctor charged private plans more, or less',
      intro:
        'Simulated. All insurers face the same change, so none loses customers to another. What they keep follows the bills, as it has since 1960.',
      head: [
        'Prices of hospitals and doctors',
        '>Health spending ($ billions)',
        '>Insurers keep ($ billions)',
        '>and earn ($ billions)',
      ],
      rows: x.moves.map((m) => [
        `${m.prices > 0 ? '+' : ''}${percent(m.prices)}`,
        signed(m.spending),
        signed(m.kept, 1),
        signed(m.profit, 1),
      ]),
      foot: `It is different for one insurer alone. If only one gets prices ${percent(-x.alone.prices)} lower and passes them on, its premiums for employers fall by ${percent(-x.alone.insured.premium, 1)}. It then keeps less of each member and needs ${percent(x.alone.insured.members, 1)} more members to keep as much as before. So a lower price pays for an insurer only if customers come for it. Of each $100 more that all of them pay hospitals and doctors, they keep $${((100 * more.kept) / (more.spending - more.kept)).toFixed(0)} on top.`,
    },
    {
      title: 'If workers picked their own insurer, with their employer’s money',
      intro:
        'Simulated, $ billions a year. Plans that people pick for themselves pay hospitals and doctors less, but they cost more to run.',
      head: ['What changes', '>$ billions'],
      rows: [
        ['Care costs less', signed(x.choice.care)],
        ['Running the plans costs more', signed(x.choice.running)],
        ['Both together', signed(x.choice.care + x.choice.running)],
        [
          'Both, if prices fall as little and the plans cost as much as studies allow',
          signed(x.choice.worst),
        ],
      ],
    },
    {
      title: 'What the largest insurers earned in 2023',
      intro:
        'From the companies’ own reports, $ billions, before interest and income tax. The other businesses are drug middlemen, pharmacies, clinics and data services. CVS’s drugstores stand apart.',
      head: ['Company', '>Insurance', '>Other businesses in health care', '>Drugstores'],
      rows: [
        ...earned.map(([name, v]) => [
          name,
          v[0]!.toFixed(1),
          v[1]!.toFixed(1),
          v[2]?.toFixed(1) ?? none,
        ]),
        ['All five', ...[0, 1, 2].map((k) => column(k).toFixed(1))],
      ],
      foot: 'The companies do not count alike: three of them adjust their figures, and costs of the head office are left out. The other businesses also serve customers that have nothing to do with the insurer.',
    },
  ];
}
export const insurers = (x: Insurers, facts: Evidence): void => show(insurerTables(x, facts));

function limitTables({ designs: list, levels }: Limits): Table[] {
  const kept = (x: number): string => `$${(100 * x).toFixed(1)}`;
  const other = levels.map((l) => `${signed(l.change)} at ${percent(l.share)} of income`);
  return [
    {
      title: 'If the most that patients pay in a year followed their income',
      intro:
        'Simulated, for the people with private insurance and with the same illnesses each time. "Kept" is what the patient keeps of each $100 saved by going to a place that charges a fifth less.',
      head: [
        'What patients pay',
        '>Change in health spending ($ billions)',
        '>Spending on these people',
        '>Amount of care',
        '>Reach the limit',
        '>Part of the money spent on them',
        '>Kept, care that can be planned',
        '>Kept, hospital stays',
      ],
      rows: list.map((d) => [
        d.label,
        signed(d.change),
        percent(d.spending, 1),
        percent(d.care, 1),
        percent(d.atLimit, 1),
        percent(d.reached),
        kept(d.keeps.planned),
        kept(d.keeps.stays),
      ]),
      foot: `The last design is a proposal of 2007 (Furman). The proposal itself expected spending to fall by 13% to 30%. No limit at all is a thought experiment that shows how much the limit matters. Other limits that follow income would change health spending by ${other.join(' and ')} ($ billions).`,
    },
    {
      title: 'What families pay for care in a year, by income',
      intro:
        'Families with somebody in a private plan. Premiums are not included. In brackets the share of families who pay more than a tenth of their income.',
      head: ['Income', '>Families (millions)', ...list.map((d) => `>${d.label}`)],
      rows: BAND.map(([, name], b) => [
        name,
        (list[0]!.families[b]!.count / 1e6).toFixed(1),
        ...list.map(({ families }) => {
          const { paid, heavy } = families[b]!;
          return `${dollars(paid)} (${percent(heavy, heavy > 0 && heavy < 0.1 ? 1 : 0)})`;
        }),
      ]),
    },
  ];
}
export const limits = (l: Limits): void => show(limitTables(l));

type Evidence = Readonly<Record<string, { v: number[] }>>;
function bigBillTables(b: BigBills, facts: Evidence): Table[] {
  const { plan, everybody } = b.outside;
  const both = (name: string, f: (o: Outside) => string): string[] => [name, f(plan), f(everybody)];
  const millions = (x: number): string => `${(x / 1e6).toFixed(0)} million`;
  const times = (x: number): string => `${x.toFixed(2)}x`;
  const all = ({ counter, premiums, taxes }: BigBills['families'][number]['now']): number =>
    counter + premiums + taxes;
  const [randChange, randPaid] = facts.rand!.v as [number, number];
  const [extraBuyers, extraChange] = facts.randExtra!.v as [number, number];
  let before = 0;
  return [
    {
      title: 'If insurance paid only for big bills: what families would pay directly',
      intro:
        'Simulated. A family pays its own bills until they reach a tenth of its income above the poverty line. Beyond that line it pays 5% of each bill, and never more than 14.5% of that income in a year. Check-ups are free, and so is all care below the poverty line. One plan for everybody would pay what all payers together pay today, on average.',
      head: ['', '>People with private insurance or none', '>Everybody'],
      rows: [
        both('People', (o) => millions(o.people)),
        both('Families', (o) => millions(o.families)),
        both('What a family pays before the plan starts, on average', (o) => dollars(o.line)),
        both('Families whose bills go past that line', (o) => percent(o.past)),
        both('Families who end up paying the most', (o) => percent(o.most)),
        both('Their visits to doctors and emergency rooms below the line', (o) =>
          percent(o.visits),
        ),
        both('Their billing work below the line', (o) => percent(o.billing)),
        both('Their bills below the line', (o) => percent(o.money)),
        both('What they pay of all their bills', (o) => percent(o.paid)),
        both('Visits below the line, share of all visits in the country', (o) =>
          percent(o.ofAllVisits),
        ),
        both('Billing work below the line, share of all in the country', (o) =>
          percent(o.ofAllBilling),
        ),
      ],
      foot: `A family of ${b.example.people} that earns ${dollars(b.example.income)} would pay its first ${dollars(b.example.line)} of bills itself, and at most ${dollars(b.example.most)} in a year. ${b.example.bills.map(({ bill, id, pays }) => `${{ visit: 'A visit to the doctor', stay: 'A stay in the hospital', year: 'A very bad year' }[id]} costs ${dollars(bill)}, and it would pay ${dollars(pays)}.`).join(' ')}`,
    },
    {
      title: 'What the plan would save, step by step',
      intro:
        'For people with private insurance or none. Medicare and Medicaid stay as they are. Each line includes the ones above it.',
      head: ['What changes', '>Adds ($ billions)', '>Health spending ($ billions)'],
      rows: b.steps.map(({ id, label: name, change }) => {
        const added = change - before;
        before = change;
        return [
          id === LAST_OF_PLAN ? `${name} (end of the plan itself)` : name,
          signed(added),
          signed(change),
        ];
      }),
      foot: `RAND estimated the same plan for 2017: ${percent(randChange, 1)} of national spending from less use and from overhead in step with the claims, with people in the plan paying ${percent(randPaid)} of their bills. Counted the same way, the change here is ${signed(b.asRandCounts)} ($ billions). If extra insurance for the small bills may be sold, RAND expects ${percent(extraBuyers)} of people to buy it, and ${percent(extraChange, 1)} in place of ${percent(randChange, 1)}.`,
    },
    {
      title: 'Who would pay, by income',
      intro:
        'Per family and year, for families with somebody in the plan: what they pay at the counter, in premiums (with the pay that employers hold back for them) and in taxes for health care. The taxes that pay for the plan follow income the way taxes do today.',
      head: [
        'Income',
        '>Families (millions)',
        '>Today: counter',
        '>premiums',
        '>taxes',
        '>With the plan: counter',
        '>premiums',
        '>taxes',
        '>In all',
        '>Amount of care',
      ],
      rows: b.families.map(({ families, now, then, care }, k) => [
        BAND[k]![1],
        (families / 1e6).toFixed(1),
        ...[now, then].flatMap((x) => [x.counter, x.premiums, x.taxes].map(dollars)),
        percent(all(then) / all(now) - 1),
        percent(care),
      ]),
      foot: `People who have private insurance today would get ${percent(-b.care.insured)} less care, and people without insurance ${percent(b.care.uninsured)} more. Families with a lasting illness (diabetes, heart, lung or kidney disease, a stroke or active cancer) would pay ${dollars(b.illness.ill.then)} at the counter in place of ${dollars(b.illness.ill.now)}, and ${percent(b.illness.ill.past)} of them would go past the line. All other families would pay ${dollars(b.illness.others.then)} in place of ${dollars(b.illness.others.now)}. The ${millions(b.others.people)} people outside the plan would pay ${dollars(b.others.taxes)} more in taxes each. Premiums that are left are for teeth and glasses.`,
    },
    {
      title: 'The same plan for everybody, by the price it pays',
      intro:
        'Medicare, Medicaid and the military included. The price of drugs stays what all payers together pay today.',
      head: [
        'Prices',
        '>Hospitals',
        '>Doctors',
        '>Change in health spending ($ billions)',
        '>Hospitals losing over 5% a year, more or fewer',
      ],
      rows: b.prices.map((p) => [
        p.label,
        times(p.hospital),
        times(p.physician),
        signed(p.change),
        plus(p.atRisk),
      ]),
      foot: `Prices are multiples of what Medicare pays. The plan would cost as much as today if it paid hospitals ${times(b.even.hospital)} and doctors ${times(b.even.physician)}. Patients in it keep ${dollars(100 * b.keeps.then.planned)} of each $100 they save on care that can be planned, against ${dollars(100 * b.keeps.now.planned)} today, and $${(100 * b.keeps.then.stays).toFixed(1)} on hospital stays, against $${(100 * b.keeps.now.stays).toFixed(1)}. ${percent(b.keeps.then.pastLimit)} of the money would be spent on people who have reached the most they can pay, against ${percent(b.keeps.now.pastLimit)} today.`,
    },
  ];
}
export const bigBills = (b: BigBills, facts: Evidence): void => show(bigBillTables(b, facts));

function exchangeTables(x: Exchange): Table[] {
  const { why } = x;
  const effect = ({ label: name, change, care, careOffered, atRisk }: Effect<string>): string[] => [
    name,
    signed(change),
    percent(care, 1),
    percent(careOffered, 1),
    plus(atRisk),
  ];
  const [end, moved] = [x.steps.at(-1)!, [...x.workers, x.allWorkers, ...x.own, ...x.none]];
  const what = [
    '>Change in health spending ($ billions)',
    '>Amount of care',
    '>If sellers follow their pay',
    '>Hospitals losing over 5% a year, more or fewer',
  ];
  const more = (n: number): string => `${n > 0 ? '+' : ''}${dollars(n)}`;
  const cents = (part: number): string => `$${(100 * part).toFixed(1)}`;
  const total = (f: (p: KeptPart) => number): number => x.kept.reduce((s, p) => s + f(p), 0);
  const group = (name: string, g: Group): string[] => [
    name,
    (g.families / 1e6).toFixed(1),
    dollars(g.byEmployer + g.own),
    dollars(g.taxBreak),
    dollars(g.price),
    dollars(g.help),
    g.counter.map(dollars).join(' to '),
    more(g.change.need),
    percent(g.more),
    more(g.change.equal),
    more(g.change.keep),
  ];
  const names = [
    ...BAND.map(([, name]) => `Plan from work: ${name}`),
    'Plan from work: all',
    'Plan of their own: below twice the poverty line',
    'Plan of their own: above that',
    'No insurance: below twice the poverty line',
    'No insurance: above that',
  ];
  return [
    {
      title: 'If nobody got insurance through a job: what the country would spend',
      intro:
        'Simulated. Employers pay out as wages what insurance costs them today. Everybody who has private insurance, or none, buys a plan on an exchange. Insurers have to take everybody and may not ask who is ill. Medicare and Medicaid stay as they are. Every line is a change against today.',
      head: ['What changes', ...what],
      rows: [
        effect(x.steps[0]!),
        ...x.steps.slice(1).map((e) => effect({ ...e, label: `${e.label} (the exchange)` })),
        ...x.more.map((e) => effect({ ...e, label: `The exchange, and also: ${e.label}` })),
      ],
      foot: `Where Medicare pays a hospital $1, private plans pay $${x.hospitalPrice[0].toFixed(2)} today and would pay $${x.hospitalPrice[1].toFixed(2)} on the exchange. Employers’ plans take in $${billions(x.premiums.employers)} billion today and plans of people’s own $${billions(x.premiums.own)} billion. Plans on the exchange would need $${billions(x.premiums.exchange)} billion. For a 40-year-old that is ${dollars(x.forty.likeEmployers)} a month in a plan like those of employers, and ${dollars(x.forty.silver)} in one that pays 70% of the bills.`,
    },
    {
      title: 'If nobody got insurance through a job: why the plans cost more to run',
      intro:
        'What insurers keep of each $100 of the premium in plans that people buy for themselves (2024), and in the compulsory insurance of Switzerland. Then what that comes to in a year on an exchange for everybody, in $ billions, and how much less it would be in Switzerland.',
      head: [
        'What it is for',
        '>Here',
        '>In Switzerland',
        '>On the exchange',
        '>In Switzerland less by',
      ],
      rows: [
        ...x.kept.map((p) => [
          p.label,
          cents(p.here),
          cents(p.abroad),
          billions(p.cost),
          billions(p.gap),
        ]),
        [
          'In all',
          ...[(p: KeptPart) => p.here, (p: KeptPart) => p.abroad].map((f) => cents(total(f))),
          ...[(p: KeptPart) => p.cost, (p: KeptPart) => p.gap].map((f) => billions(total(f))),
        ],
      ],
      foot: `In plans that federal workers choose from, insurers keep ${cents(x.federal.kept.usual)} of each $100. If plans on the exchange kept ${cents(x.federal.kept.least)}, spending would change by ${signed(x.federal.change.least)}, and with ${cents(x.federal.kept.most)} by ${signed(x.federal.change.most)}. Taxes on private plans and the fee for the exchange come to $${billions(x.fees[0])} billion a year today, and would come to $${billions(x.fees[1])} billion. Employers that pay the bills themselves pay neither state taxes on premiums nor that fee. Taxes are not saved if they end, because governments would have to take the money elsewhere.`,
    },
    {
      title: 'If nobody got insurance through a job: who would pay more',
      intro: `Per family and year. Insurers may ask an older adult for up to three times as much as a young one. The raise in place of insurance is taxed. That brings in $${billions(x.money.taxBreak)} billion a year, and $${billions(x.money.credits)} billion already help people who buy their own plan. All of it helps with premiums, so the government spends what it does today. "Help by need" means that no family pays more than ${percent(x.limit, 1)} of its income above the poverty line. The change in all counts the premium after help, the tax on the raise and bills at the counter, less the raise.`,
      head: [
        'Families today',
        '>Families (millions)',
        '>Insurance costs today',
        '>Tax on that as pay',
        '>Premium on the exchange',
        '>Help by need',
        '>At the counter',
        '>In all',
        '>Pay more',
        `>In all, if everybody gets ${dollars(x.equal)}`,
        '>In all, if the tax break stays',
      ],
      rows: moved.map((g, k) => group(names[k]!, g)),
      foot: `${percent(x.helped)} of the families would get help by need. If the tax break stays, everybody else gets the same help as before, and that takes $${billions(x.newTaxes)} billion a year in new taxes, which are not in the table. ${x.examples.map((e) => `${e.ages.length > 1 ? `A family of ${e.ages.length}` : `Somebody aged ${e.ages[0]!}`} that earns ${dollars(e.income)}: the employer pays ${dollars(e.byEmployer)}, the plan costs ${dollars(e.price)}, help is ${dollars(e.help)} and the tax ${dollars(e.tax)}, so it pays ${dollars(Math.abs(e.change))} ${e.change > 0 ? 'more' : 'less'}.`).join(' ')} On average employers would have to pay out ${dollars(x.raise)} a year to a family with a plan from work, besides what they no longer take out of its pay. For each tenth of that which they kept, it would lose ${dollars(x.raise / 10)}.`,
    },
    {
      title: 'If nobody got insurance through a job: young and old',
      intro:
        'Families with a plan from work, $ a year each. Today an employer’s plan costs the same whatever the age. The change counts help by need, the tax on the raise and bills at the counter.',
      head: [
        'Family',
        '>Families (millions)',
        '>Employer’s plan today',
        '>Premium by age',
        '>Change in all',
        '>One price for all adults, children free',
        '>Change in all',
      ],
      rows: x.kinds.map((k) => [
        k.label,
        (k.families / 1e6).toFixed(1),
        dollars(k.today),
        dollars(k.price.age),
        more(k.change.age),
        dollars(k.price.same),
        more(k.change.same),
      ]),
      foot: `What the rules are for: plans have to take in ${dollars(why.ill.cost)} a year for an adult with a lasting illness, and ${dollars(why.others.cost)} for others. That is ${(why.ill.people / 1e6).toFixed(0)} and ${(why.others.people / 1e6).toFixed(0)} million people. If the tenth of buyers who need the least care for their age stayed out, everybody else would pay ${percent(why.healthiest.rise)} more.`,
    },
    {
      title: 'If the members of Medicare, Medicaid and the military joined the exchange',
      intro: `Changes against today. The exchange without them would cost ${signed(end.change)} ($ billions).`,
      head: ['What plans pay hospitals and doctors', ...what],
      rows: x.programs.map(effect),
    },
  ];
}
export const exchange = (x: Exchange): void => show(exchangeTables(x));

function openTables(o: Open, facts: Evidence): Table[] {
  const { families, free, hospitalPrice, onePrice, reach, stay, travel, why } = o;
  const millions = (x: number): string => (x / 1e6).toFixed(0);
  const times = (x: number): string => x.toFixed(2);
  const count = (x: number): string => Math.round(x).toLocaleString('en-US');
  const more = (n: number): string => `${Math.round(n) > 0 ? '+' : ''}${dollars(n)}`;
  const effect = (before: string, e: Ranged<string>): string[] => [
    before + e.label,
    signed(e.change),
    `${signed(e.low)} to ${signed(e.high)}`,
    percent(e.care, 1),
    percent(e.careOffered, 1),
    plus(e.atRisk),
  ];
  const [, ...steps] = o.steps;
  const says: Record<keyof typeof REACH, string> = {
    planned: 'The patient, who pays or keeps the difference',
    urgent: 'Nobody. It takes a rule, or one price for all patients of a hospital',
    drugs: 'The plan, as today, where more than one company makes the drug',
    other: 'The patient, but each bill is small, or the doctor is a familiar one',
  };
  const groups: [string, Group][] = [
    ...BAND.map(([, name], b): [string, Group] => [
      `Plan from work: ${name}`,
      families.workers[b]!,
    ]),
    ['Plan from work: all', families.allWorkers],
    ['Plan of their own: below twice the poverty line', families.own[0]],
    ['Plan of their own: above that', families.own[1]],
    ['No insurance: below twice the poverty line', families.none[0]],
    ['No insurance: above that', families.none[1]],
  ];
  const [refused, refusedIn] = facts.refused!.v as [number, number];
  const fifth = ['Cheapest fifth', 'Second', 'Third', 'Fourth', 'Most expensive fifth'];
  const byPrice = (title: string, intro: string, groups: Open['hospitals']): Table => ({
    title,
    intro,
    head: [
      'Hospitals',
      '>Price, if the usual one is 1',
      '>Change in all they take in',
      '>Losing over 5% a year today',
      '>Then',
    ],
    rows: groups.map((g, k) => [
      fifth[k]!,
      times(g.price),
      percent(g.income, 1),
      String(g.atRisk[0]),
      String(g.atRisk[1]),
    ]),
  });
  return [
    {
      title: 'An open market: what the country would spend',
      intro:
        'Simulated. Insurers have no contracts with hospitals and doctors, and patients go where they like, in any state. Every line is a change against today. The second line is another way to do the first. Each line after it includes the ones above, back to the second.',
      head: [
        'What changes',
        '>Change in health spending ($ billions)',
        '>Range',
        '>Amount of care',
        '>If sellers follow their pay',
        '>Hospitals losing over 5% a year, more or fewer',
      ],
      rows: [
        effect('', o.steps[0]!),
        ...steps.map((e) => effect('', e)),
        ...o.more.map((e) => effect('All of that, but: ', e)),
      ],
      foot: `The range is what comes out if everything that is uncertain turns out as well, or as badly, as studies allow. Where Medicare pays a hospital $1, private plans pay $${times(hospitalPrice[0])} today. They would pay $${times(hospitalPrice[1])} if they had to pay every bill, and $${times(hospitalPrice[2])} with fixed amounts and the rule for emergencies. State lines are not a line of the table because no study shows what they cost. If ${percent(travel.part)} of private patients had planned hospital care in another place, as Medicare patients do, and all of them went to the ${travel.states.length} states with the lowest prices, that would save $${billions(travel.saved)} billion, less the cost of the trips. Insurers keep $${billions(o.kept[0])} billion a year of private plans today, and would keep $${billions(o.kept[1])} billion.`,
    },
    {
      title: 'An open market: who can say no to a price',
      intro: `What the $${billions(reach.money)} billion a year goes to that people with private insurance and their plans pay for hospitals, doctors and drugs from the pharmacy.`,
      head: ['Kind of care', '>Part of the money', 'Who can say no if there are no contracts'],
      rows: Object.entries(REACH).map(([id, name]) => [
        name,
        percent(reach.parts[id as keyof typeof REACH]),
        says[id as keyof typeof REACH],
      ]),
      foot: `Without a rule for emergencies, a stay that costs an employer’s plan ${dollars(stay.price)} on average would leave the patient with a bill of ${dollars(stay.owed)} on top. There are ${(stay.stays / 1e6).toFixed(1)} million emergency stays a year by people with private insurance.`,
    },
    {
      title: 'An open market: one price for all patients of a hospital',
      intro:
        'Simulated. In place of the rule for emergencies, each hospital names one price for everybody with private insurance, the one that leaves it the most. The first three lines are for people who are insured today, and each includes the one above. The last is the whole open market.',
      head: [
        'What changes',
        '>Change in health spending ($ billions)',
        '>Range',
        '>Amount of care',
        '>If sellers follow their pay',
        '>Hospitals losing over 5% a year, more or fewer',
      ],
      rows: onePrice.versions.map((e) => effect('', e)),
      foot: `If today’s average price is 1, patients who plan their care would pay ${times(onePrice.paid.planned[0])} if hospitals had a price for them alone, and ${times(onePrice.paid.planned[1])} with one for all. After an emergency it would be ${times(onePrice.paid.urgent[1])}, and ${times(onePrice.paid.urgent[0])} if hospitals could ask what they like. ${percent(onePrice.moved)} of the care that can be planned would move to another hospital. ${count(onePrice.more)} of ${count(onePrice.areas.reduce((s, x) => s + x.hospitals, 0))} hospitals would ask for more than they get today, and ${count(onePrice.most)} for all they can get. That is ${percent(onePrice.limits[0]!.most - 1)} more than today, what hospitals without a contract got. If it were more: ${onePrice.limits
        .slice(1)
        .map(
          (x) =>
            `${x.most} times as much as today, hospital care would cost ${times(x.all)} on average and an emergency ${times(x.urgent)}`,
        )
        .join(
          '; ',
        )}. Beyond about two and a half times it pays for some hospitals to give up patients who compare prices.`,
    },
    {
      title: 'An open market: where one price for all holds prices down',
      intro:
        'Prices of hospitals by how many owners share the hospitals of an area, if today’s average is 1. Areas are metro areas, or a few rural counties together.',
      head: [
        'Owners in the area',
        '>Hospitals',
        '>Part of all patients',
        '>Today',
        '>A price only for patients who plan',
        '>One price for all',
        '>Change from today',
      ],
      rows: onePrice.areas.map((x) => [
        x.owners,
        count(x.hospitals),
        percent(x.people),
        times(x.today),
        times(x.apart),
        times(x.one),
        percent(x.one / x.today - 1),
      ]),
    },
    {
      title: 'An open market: who would pay more',
      intro: `Per family and year. Employers pay out as wages what insurance costs them today. No family pays more than ${percent(families.limit, 1)} of its income above the poverty line for its plans. The tax on the raise and what helps people today pay for that. The change in all counts the premium after help, the tax on the raise and bills at the counter, less the raise.`,
      head: [
        'Families today',
        '>Families (millions)',
        '>Insurance costs today',
        '>Premium in the open market',
        '>Help by need',
        '>At the counter',
        '>In all',
        '>Pay more',
      ],
      rows: groups.map(([name, g]) => [
        name,
        (g.families / 1e6).toFixed(1),
        dollars(g.byEmployer + g.own),
        dollars(g.price),
        dollars(g.help),
        g.counter.map(dollars).join(' to '),
        more(g.change.need),
        percent(g.more),
      ]),
      foot: `Plans would have to take in ${dollars(why.ill.cost)} a year for an adult with a lasting illness, and ${dollars(why.others.cost)} for others, but may not ask who is ill. ${o.examples.map((e) => `${e.ages.length > 1 ? `A family of ${e.ages.length}` : `Somebody aged ${e.ages[0]!}`} that earns ${dollars(e.income)} pays ${dollars(Math.abs(e.change))} ${e.change > 0 ? 'more' : 'less'} before bills at the counter.`).join(' ')}`,
    },
    {
      title: 'An open market without help and with questions about health',
      intro:
        'What a plan would cost in a year if insurers could charge everybody what people of the same age and health cost them, and nobody got any help.',
      head: [
        'Age',
        '>Without a lasting illness',
        '>People (millions)',
        '>With one',
        '>People (millions)',
        '>Times as much',
      ],
      rows: [
        ['Children', dollars(free.child), '-', '-', '-', '-'],
        ...free.ages.map(({ ill, label: name, well }) => [
          name,
          dollars(well.cost),
          millions(well.people),
          dollars(ill.cost),
          millions(ill.people),
          (ill.cost / well.cost).toFixed(1),
        ]),
      ],
      foot: `Of the ${millions(free.people)} million people who would buy a plan, ${millions(free.tenth)} million are in families that would pay more than a tenth of what they earn, and ${millions(free.fifth)} million in families that would pay more than a fifth. Before 2014, insurers in ${refusedIn} states and Washington, D.C. could refuse people who were ill, and ${percent(refused)} of adults under 65 had an illness for which they would have.`,
    },
    byPrice(
      'An open market: cheap and expensive hospitals',
      'Hospitals by what private plans pay them today, compared with the usual price in their state. No other change than fixed amounts and the rule for emergencies.',
      o.hospitals,
    ),
    byPrice(
      'An open market: the same with one price for all',
      'Fixed amounts, and one price for all patients of a hospital in place of the rule for emergencies.',
      onePrice.hospitals,
    ),
  ];
}
export const open = (o: Open, facts: Evidence): void => show(openTables(o, facts));

function basicsTables(b: Basics): Table[] {
  const total = b.purposes.reduce((s, x) => s + x.amount, 0);
  const care = b.purposes.slice(0, CARE.length).reduce((s, x) => s + x.amount, 0);
  const hours = (f: (h: Basics['day']['hours'][number]) => number): number =>
    b.day.hours.reduce((s, x) => s + f(x), 0);
  /** Cents only where they matter. */
  const money = (x: number | undefined, of: number): string =>
    x === undefined ? '-' : of < 100 ? `$${x.toFixed(2)}` : dollars(x);
  return [
    {
      title: 'What a service takes, and what it costs',
      intro:
        'The care itself is the minutes that somebody works with the patient or on the picture, the things that are used up at what it costs to make them, and the room or machine. The price is what private plans pay in the middle case.',
      head: [
        'Service',
        `>${PARTS.hands}`,
        `>${PARTS.things}`,
        `>${PARTS.room}`,
        '>The care itself',
        '>Price',
        '>Part of the price',
        '>Medicare pays',
        '>Private price abroad',
        '>Private price in a hospital',
      ],
      rows: b.services.map((s) => [
        s.label,
        ...CARE.map((k) => money(s.parts[k], s.price)),
        money(careIn(s), s.price),
        money(s.price, s.price),
        percent(careIn(s) / s.price, careIn(s) < 0.1 * s.price ? 1 : 0),
        money(s.medicare, s.price),
        money(s.abroad, s.price),
        money(s.inHospital, s.price),
      ]),
      foot: 'Built from pay, minutes and purchase prices in params/basics.json. What nobody has timed comes from the lists that Medicare keeps for its fees, in data/recipes.json. Private prices are of 2022, Medicare\u2019s of 2026. The source does not say whether the bill of the surgeon is part of the private prices of operations. Medicare pays for few births, so its price for one is worked out from the private one. Prices abroad are those of private insurers, the middle of three to eight countries.',
    },
    {
      title: 'What the price of each service pays for',
      head: ['Service', ...Object.values(PARTS).map((x) => `>${x}`), '>Price'],
      rows: b.services.map((s) => [
        s.label,
        ...(Object.keys(PARTS) as Part[]).map((k) => money(s.parts[k], s.price)),
        money(s.price, s.price),
      ]),
    },
    {
      title: 'Who works on each service, and for how long',
      intro:
        'Minutes with the patient, or on the picture, and minutes of the same people around that: getting ready, records, calls, and on a ward the rest of the shift. Pay includes benefits.',
      head: [
        'Service',
        'Who',
        '>Minutes with the patient',
        '>Minutes around that',
        '>$ a minute',
        '>In all',
      ],
      rows: b.services.flatMap((s) =>
        s.people.map(([role, main, around, each]) => [
          s.label,
          ROLES[role],
          main.toFixed(main < 10 ? 1 : 0),
          around > 0 ? around.toFixed(around < 10 ? 1 : 0) : '',
          `$${each.toFixed(2)}`,
          money((main + around) * each, s.price),
        ]),
      ),
    },
    {
      title: 'Medicare\u2019s list of minutes against the clock',
      intro:
        'Medicare keeps a list with the minutes that a doctor needs for every service, and its fees rest on it. A committee of the American Medical Association proposes most of them, from surveys among doctors who do the work, and Medicare decides. This is what the list counts for every 10 minutes that somebody timed.',
      head: ['Work of a doctor', '>Minutes on the list for 10 that were timed'],
      rows: (Object.keys(CLOCK) as (keyof typeof CLOCK)[]).map((id) => [
        CLOCK[id],
        (10 * b.clock[id]).toFixed(0),
      ]),
    },
    {
      title: 'What a service would take if Medicare\u2019s lists were right',
      intro:
        'Everybody\u2019s work, things at what is paid for them, and rooms and machines. Medicare can pay less than its own lists add up to, because it scales them to a total that hardly changes.',
      head: [
        'Service',
        '>As counted here',
        '>By Medicare\u2019s lists',
        '>Medicare pays',
        '>Private plans pay',
      ],
      rows: b.services
        .filter((s) => s.listed !== undefined)
        .map((s) => [
          s.label,
          money(careIn(s) + s.parts.around + s.parts.sellers, s.price),
          money(s.listed, s.price),
          money(s.medicare, s.price),
          money(s.price, s.price),
        ]),
    },
    {
      title: 'What an MRI scanner costs per scan, by how many it makes',
      intro:
        'Medicare\u2019s list has a scanner that costs the same every year. The more scans it makes, the less each of them has to carry. Only the machine, without the people.',
      head: ['Scanner', '>Scans a year', '>$ of the machine per scan'],
      rows: b.paces.map((x) => [PACES[x.id], x.scans.toLocaleString('en-US'), dollars(x.each)]),
    },
    {
      title: 'What all health spending is for',
      intro: `All health spending of 2023 by what the money is for. The first three lines are the care itself: ${percent(care / total)}. The range shows how far each line moves if the shares of the working day, or the cost of making things, are at the ends of what studies found.`,
      head: ['Purpose', '>$ billions', '>Share', '>Range'],
      rows: b.purposes.map((x) => [
        PURPOSES[x.id],
        billions(x.amount),
        percent(x.amount / total, 1),
        x.high - x.low < 1e9 ? '' : `${billions(x.low)} to ${billions(x.high)}`,
      ]),
    },
    {
      title: 'The working day of those who treat patients',
      intro: `What people with a watch, or the record itself, have counted. If work on records took ${percent(b.notNeeded)} less, as in other countries, the last column would be free for patients.`,
      head: [
        'Who',
        '>With patients',
        '>On records',
        '>Everything else',
        '>Minutes a day on records that other countries do without',
      ],
      rows: b.workdays
        .filter((d) => d.measured)
        .map((d) => [
          WATCHED[d.id],
          percent(d.withPatients),
          percent(d.onRecords),
          percent(1 - d.withPatients - d.onRecords),
          (d.onRecords * b.notNeeded * 480).toFixed(0),
        ]),
    },
    {
      title: 'Hours of paid work for each day of a patient in a hospital',
      intro: `General hospitals, 2023. Care without a stay counts as days, by what is charged for it: ${(b.day.days / 1e6).toFixed(0)} million days in all.`,
      head: ['Who', '>Hours paid', '>Of them with the patient'],
      rows: [
        ...b.day.hours.map((h) => [
          JOBS[h.kind],
          h.paid.toFixed(1),
          h.withPatient > 0 ? h.withPatient.toFixed(1) : '',
        ]),
        ['All', hours((h) => h.paid).toFixed(1), hours((h) => h.withPatient).toFixed(1)],
      ],
      foot: 'Doctors with a practice of their own come on top.',
    },
    {
      title: 'What providers could do without for the same care',
      intro:
        'What each change would save hospitals, doctors and other providers, $ billions a year, and who would no longer get the money. Jobs are those of providers themselves that this much pay stands for. What payers get back is in the table of levers.',
      head: [
        'Change',
        '>Saved',
        '>Range',
        '>Doctors',
        '>Nurses, clinical staff',
        '>Office staff',
        '>Makers of supplies',
        '>Everyone else',
        '>Jobs',
      ],
      rows: b.savings.map(({ label: name, saved, low, high, from, jobs }) => [
        name,
        billions(saved),
        `${billions(low)} to ${billions(high)}`,
        billions(add(from, 'doctors')),
        billions(add(from, 'nurses', 'caregivers')),
        billions(add(from, 'office')),
        billions(add(from, 'suppliers')),
        billions(add(from, 'support', 'buildings', 'untraced')),
        `${(Math.round(jobs / 1e4) * 1e4).toLocaleString('en-US')}`,
      ]),
    },
  ];
}
export const basics = (b: Basics): void => show(basicsTables(b));

type Programs = Readonly<Record<string, readonly number[]>>;
function statesTables(s: StatesReport, raises: Raises, programs: Programs): Table[] {
  const both = (label: string, f: (g: StateGroup) => string): string[] => [
    label,
    f(s.permit),
    f(s.free),
  ];
  const times = (x: number): string => x.toFixed(2);
  const giveOrTake = ({ change, give }: Change): string[] => [percent(change, 1), percent(give, 1)];
  const { places, beside, kinds } = raises;
  const known = onRecord(raises, programs);
  const levels = ([before, after]: [number, number]): string =>
    `${percent(before)} to ${percent(after)}`;
  return [
    {
      title: 'States that require a permit for a new hospital, and states that do not',
      intro: `A permit is called a certificate of need, and the state decides on it. New hospitals are general ones that opened from ${s.from} to ${s.to}, found in their reports to Medicare. Prices come from insurance claims of 2020 to 2022.`,
      head: ['', '>Permit needed', '>No permit'],
      rows: [
        both('States, with D.C.', (g) => `${g.states}`),
        both('Millions of people', (g) => (g.people / 1e6).toFixed(1)),
        both('Growth in people, 2010 to 2020', (g) => percent(g.grown, 1)),
        both('New hospitals', (g) => `${g.opened}`),
        both('New hospitals per 10 million people', (g) => g.rate.toFixed(1)),
        both('Beds of the middle new hospital', (g) => `${g.newBeds}`),
        both('Hospitals per million people', (g) => g.hospitals.toFixed(1)),
        both('Beds per 1,000 people', (g) => g.beds.toFixed(2)),
        both('What private plans pay, times Medicare', (g) => times(g.price)),
        both('The same, from RAND\u2019s published averages by state', (g) => times(g.published)),
        both('$ that private plans pay per stay', (g) => dollars(g.perStay)),
        both('Owner\u2019s share of local stays', (g) => percent(g.local)),
        both('Share of income kept', (g) => percent(g.kept, 1)),
        both('Spending on the same care, all of these hospitals 100', (g) =>
          (100 * g.cost).toFixed(0),
        ),
      ],
      foot: `Where a permit is needed, ${Math.abs(s.opened.change).toFixed(1)} fewer hospitals opened per 10 million people (give or take ${s.opened.give.toFixed(1)}), with the growth in people held constant. If permits are handed to states by lot, a difference as large comes up in ${percent(s.chance.opened, 1)} of draws. For prices it comes up in ${percent(s.chance.price)}. ${s.ended.state === 'FL' ? 'Florida' : s.ended.state} dropped its permit in ${s.ended.when}: ${s.ended.before} new hospital before, ${s.ended.after} after.`,
    },
    {
      title: 'New hospitals per 10 million people, counted in other ways',
      head: ['', '>Permit needed', '>No permit'],
      rows: s.openings.map((x) => [x.label, x.permit.toFixed(1), x.free.toFixed(1)]),
    },
    {
      title: 'Do private plans pay more where a permit is needed?',
      intro:
        'How much higher the price is than in states without a permit. A minus sign means that it is lower.',
      head: ['Compared', '>Hospitals', '>Price', '>Give or take'],
      rows: [
        ...s.prices.map((x) => [x.label, x.hospitals.toLocaleString('en-US'), ...giveOrTake(x)]),
      ],
      foot: `Between hospitals alike in one region, the owner's share of local stays is ${plus(Number((100 * s.beside.local.change).toFixed(1)))} points in states with a permit (give or take ${(100 * s.beside.local.give).toFixed(1)}), spending on the same care ${plus(Number((100 * s.beside.cost.change).toFixed(1)))}% (${(100 * s.beside.cost.give).toFixed(1)}), and the share of income kept ${plus(Number((100 * s.beside.kept.change).toFixed(1)))} points (${(100 * s.beside.kept.give).toFixed(1)}). ${s.borders} metro areas have hospitals on both sides of such a border.`,
    },
    {
      title: 'How often a program suddenly pays a hospital far more',
      intro:
        'Pay for the same care that rose by over 35% or fell by over 26% from one year to the next and stayed there, 2018 to 2023.',
      head: ['Program', '>Hospital-years judged', '>Raises', '>Cuts', '>One raise in'],
      rows: (['medicaid', 'medicare'] as const).map((k) => {
        const x = raises[k];
        return [
          k === 'medicaid' ? 'Medicaid' : 'Medicare, basic price of a stay',
          x.judged.toLocaleString('en-US'),
          `${x.raises}`,
          `${x.cuts}`,
          `${Math.round(x.judged / x.raises)} hospital-years`,
        ];
      }),
      foot: `The middle raise of Medicaid was ${percent(raises.times - 1)} more for the same care. It took Medicaid's pay from ${levels(beside.raised)} of what others pay. Where nothing jumped, it went from ${levels(beside.same)}. In ${kinds.money} raises only the money grew, in ${kinds.both} money grew and patients became fewer, and in ${kinds.patients} there was hardly more money for far fewer patients. All raises together come to $${billions(raises.money, 1)} billion a year, ${percent(raises.largest)} of it in the thirty largest. ${raises.together} of them came to two or more hospitals of one company in the same state and year.`,
    },
    {
      title: 'Where and when Medicaid\u2019s raises came',
      intro: `The states and years with the most money. A program of extra pay is on record for ${known.raises} of the ${raises.medicaid.raises} raises and ${percent(known.money / raises.money)} of the money.`,
      head: [
        'State',
        '>Year',
        '>Raises',
        '>Hospitals judged',
        '>$ millions a year',
        'Program on record',
      ],
      rows: places
        .slice(0, 20)
        .map((p) => [
          p.state,
          `${p.year}`,
          `${p.raises}`,
          `${p.judged}`,
          (p.money / 1e6).toFixed(0),
          programs[p.state]?.includes(p.year) ? 'yes' : '',
        ]),
    },
    {
      title: 'Did hospitals end up with more money in all?',
      intro:
        'Hospitals of a state taken together. All income is beside that of the states not listed, where 2020 is 100.',
      head: [
        'State',
        '>Medicaid\u2019s part of income, 2018',
        '>2020',
        '>2022',
        '>2023',
        '>All income, 2022',
        '>2023',
      ],
      rows: Object.entries(raises.states).map(([state, x]) => [
        state === 'others' ? 'All other states' : state,
        ...[0, 2, 4, 5].map((k) => percent(x.medicaid[k]!, 1)),
        ...[4, 5].map((k) => (100 * x.income[k]!).toFixed(0)),
      ]),
    },
  ];
}
export const states = (s: StatesReport, raises: Raises, programs: Programs): void =>
  show(statesTables(s, raises, programs));

const GROUPS: Record<LeverResult['group'], string> = {
  prices: 'Prices of care',
  fees: "Doctors' fees",
  simple: 'Simple care',
  drugs: 'Drug prices',
  paperwork: 'Paperwork and overhead',
  lean: 'The same care with less',
  use: 'Amount of care',
  coverage: 'Coverage',
  market: 'Making the market work',
  package: 'Combinations',
};

const add = (r: Record<string, number>, ...keys: string[]): number =>
  keys.reduce((s, k) => s + (r[k] ?? 0), 0);

interface LeverEvidence {
  /** `input` says what a lever has in common with the estimate, which makes it a weaker test. */
  levers: Record<string, { v: number[]; u: string; s: string; input?: string }>;
}

/** Model answer in the unit of the published estimate. */
function comparable(r: LeverResult): number | undefined {
  switch (r.id) {
    case 'cap200':
    case 'site-neutral':
    case 'low-value':
      return -r.change / 1e9;
    case 'cover-uninsured':
      // The estimate is about care, not about what it costs to run the plans.
      return (r.change - add(r.incomes, 'insurers/running', 'insurers/profit')) / 1e9;
    case 'ma-parity':
      return -(r.households.taxes ?? 0) / 1e9;
    case 'antitrust':
    case 'oon-cap':
    case 'oon-usual':
    case 'transparency':
      return 100 * r.privatePrices.hospital;
    case 'quick-clinics':
    case 'wider-roles':
    case 'single-payer':
      return 100 * r.percent;
    default:
      return undefined;
  }
}
const EVIDENCE_KEY: Record<string, string> = {
  cap200: 'cap200',
  'site-neutral': 'siteNeutral',
  'low-value': 'lowValue',
  'cover-uninsured': 'coverUninsured',
  'ma-parity': 'medicareAdvantage',
  antitrust: 'antitrust',
  'oon-cap': 'fallback200',
  'oon-usual': 'fallbackUsual',
  transparency: 'transparency',
  'quick-clinics': 'quickClinics',
  'wider-roles': 'widerRoles',
  'single-payer': 'singlePayer',
};

function leverTables(
  list: LeverResult[],
  ranges: Record<string, Range>,
  evidence: unknown,
): Table[] {
  const published = (evidence as LeverEvidence).levers;
  const groups = Object.keys(GROUPS) as LeverResult['group'][];
  const rows = groups.flatMap((g) => list.filter((r) => r.group === g));
  return [
    {
      title: 'What each lever does to national health spending',
      intro:
        '$ billions per year once prices and costs have settled, at 2023 levels. Negative means lower spending. The amount of care is given twice: with what patients do when their part of the bill changes, and if hospitals and doctors also did 1% less for every 1% less in pay, or more for more. Studies disagree on the second.',
      head: [
        'Lever',
        'Type',
        '>Change',
        '>Range',
        '>Share',
        '>Amount of care',
        '>If sellers follow their pay',
        'Effect size from',
      ],
      rows: rows.map((r) => [
        r.label,
        GROUPS[r.group],
        signed(r.change),
        `${signed(ranges[r.id]!.low)} to ${signed(ranges[r.id]!.high)}`,
        percent(r.percent, 1),
        percent(r.care, 1),
        percent(r.careOffered, 1),
        { model: 'simulation', imported: 'published work', assumed: 'assumption' }[r.basis],
      ]),
    },
    {
      title: 'How much of what providers save reaches payers',
      intro:
        'Some changes let hospitals and doctors do the same care for less. $ billions per year. The rest stays with them as pay, as other spending or as surplus.',
      head: ['Lever', '>Providers need less', '>Health spending', '>Part that reaches payers'],
      rows: rows
        .filter((r) => r.saved > 0 && (r.group === 'paperwork' || r.group === 'lean'))
        .map((r) => [r.label, signed(-r.saved), signed(r.change), percent(-r.change / r.saved)]),
    },
    {
      title: 'Who keeps the savings',
      intro: 'Change in what households pay through each channel, $ billions per year.',
      head: [
        'Lever',
        '>At the counter',
        '>Own premiums',
        '>Taken from pay',
        '>Lost raises',
        '>Taxes',
        '>All',
      ],
      rows: rows.map((r) => {
        const h = r.households;
        const list = [h.outOfPocket, h.ownPremiums, h.workerPremiums, h.lostWages, h.taxes].map(
          (x) => x ?? 0,
        );
        return [r.label, ...list.map((x) => signed(x)), signed(list.reduce((s, x) => s + x, 0))];
      }),
    },
    {
      title: 'Whose income falls',
      intro: 'Change in money received, $ billions per year.',
      head: [
        'Lever',
        '>Doctors',
        '>Nurses, clinical staff',
        '>Office staff',
        '>Hospital and provider surplus',
        '>Drug makers',
        '>Insurers',
        '>Everyone else',
      ],
      rows: rows.map((r) => {
        const i = r.incomes;
        return [
          r.label,
          signed(add(i, 'doctors')),
          signed(add(i, 'nurses', 'caregivers')),
          signed(add(i, 'office')),
          signed(add(i, 'owners')),
          signed(add(i, 'drugCompanies')),
          signed(add(i, 'insurers/running', 'insurers/profit')),
          signed(add(i, 'support', 'suppliers', 'buildings', 'untraced')),
        ];
      }),
    },
    {
      title: 'Hospitals and prices',
      intro:
        'Margin counts all payers. "At risk" is the change in the number of hospitals losing more than 5% a year. Its range shows how much depends on whether hospitals can cut their costs.',
      head: [
        'Lever',
        '>Private hospital price',
        '>Private doctor price',
        '>Hospital margin',
        '>Hospital unit cost',
        '>Hospitals at risk',
        '>Range',
      ],
      rows: rows.map((r) => [
        r.label,
        percent(r.privatePrices.hospital, 1),
        percent(r.privatePrices.physician, 1),
        percent(r.hospitals.margin, 1),
        percent(r.hospitals.unitCost, 1),
        plus(r.hospitals.atRisk),
        r.hospitals.atRiskRange.map(plus).join(' to '),
      ]),
    },
    {
      title: 'Against published estimates',
      intro:
        'Designs differ, so only the order of magnitude is comparable. Where a lever was built with a number from the same source, agreement proves little.',
      head: ['Lever', '>Model', '>Published', 'Unit', 'Fair test'],
      rows: rows.flatMap((r) => {
        const model = comparable(r);
        const p = published[EVIDENCE_KEY[r.id] ?? ''];
        return model === undefined || !p
          ? []
          : [
              [
                r.label,
                model.toFixed(1),
                `${p.v[0]} to ${p.v[1]}`,
                p.u,
                p.input ? `no, ${p.input}` : 'yes',
              ],
            ];
      }),
    },
    {
      title: 'What each answer hinges on',
      head: ['Lever', 'Assumption that moves it most'],
      rows: rows.map((r) => [r.label, ranges[r.id]!.driver]),
    },
  ];
}
export const levers = (
  list: LeverResult[],
  ranges: Record<string, Range>,
  evidence: unknown,
): void => show(leverTables(list, ranges, evidence));

function traceTables(t: Trace): Table[] {
  const list = (items: string[]): string =>
    items.length < 2
      ? items.join('')
      : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
  const who = `A simulated ${t.age}-year-old ${t.sex}${t.conditions.length ? ` with ${list(t.conditions)}` : ''}. Household income ${dollars(t.income)} (${t.poverty.toFixed(1)} times the poverty line).`;
  const plan = t.plan
    ? ` Plan: ${t.plan.insurer}, deductible ${dollars(t.plan.deductible)}${t.plan.selfInsured ? ', paid for directly by the employer' : ''}.`
    : '';
  const others = [...new Set(t.lines.flatMap((x) => Object.keys(x.by)))].filter(
    (p) => p !== 'Out of pocket',
  );
  const unpaid = t.lines.reduce((s, x) => s + x.unpaid, 0);
  return [
    {
      title: `One year in the life of person ${t.person}`,
      intro: who + plan,
      head: [
        'Care',
        '>Times',
        '>Medicare price',
        '>Paid',
        '>By the patient',
        '>By others',
        '>Billing minutes',
      ],
      rows: t.lines.map((x) => [
        x.label,
        String(x.count),
        x.medicare === undefined ? '-' : dollars(x.medicare),
        dollars(x.paid),
        dollars(x.by['Out of pocket'] ?? 0),
        dollars(x.paid - (x.by['Out of pocket'] ?? 0)),
        x.billingMinutes.toFixed(0),
      ]),
      foot: `Total ${dollars(t.total)}, of which ${dollars(t.outOfPocket)} out of pocket. Others who paid: ${list(others) || 'nobody'}.${unpaid >= 1 ? ` Care worth another ${dollars(unpaid)} at cost was never paid for.` : ''}`,
    },
    {
      title: 'The same hospital and doctor care, priced by each payer',
      head: ['Payer', '>Price'],
      rows: t.samePerson.map((x) => [x.payer, dollars(x.amount)]),
    },
  ];
}
export const trace = (t: Trace): void => show(traceTables(t));

function calibrationTable(c: Calibration): Table {
  const lines = Object.keys(c.private ?? {}) as (keyof typeof SECTOR_LABEL)[];
  return {
    title: 'Correction factors',
    intro:
      'What each simulated amount is multiplied by to match the national accounts. Held between 0.5 and 2.',
    head: ['Service', ...CALIBRATION_GROUPS.filter((g) => g !== 'uninsured').map((g) => `>${g}`)],
    rows: lines.map((s) => [
      SECTOR_LABEL[s],
      ...CALIBRATION_GROUPS.filter((g) => g !== 'uninsured').map((g) =>
        (c[g]?.[s] ?? 1).toFixed(2),
      ),
    ]),
  };
}
export const calibration = (c: Calibration): void => show([calibrationTable(c)]);

export function report(r: {
  today: Today;
  validation: Validation;
  why: Why;
  germany: Germany;
  hospitals: Reported;
  claims: ClaimsReport;
  overTime: OverTime & { raises: Raises };
  refuse: Refusals;
  insurers: Insurers;
  limits: Limits;
  bigBills: BigBills;
  exchange: Exchange;
  open: Open;
  growth: Growth;
  basics: Basics;
  states: StatesReport;
  programs: Programs;
  portraits: Record<string, Trace>;
  levers: LeverResult[];
  ranges: Record<string, Range>;
  evidence: { facts: Evidence; bigBills: Evidence; insurers: Evidence; open: Evidence };
  calibration: Calibration;
  then: ThenAndNow;
}): string {
  const tables = [
    ...todayTables(r.today),
    ...validationTables(r.validation),
    calibrationTable(r.calibration),
    ...whyTables(r.why),
    ...germanyTables(r.germany),
    ...hospitalTables(r.hospitals),
    ...claimsTables(r.claims, r.why.dollar.perPoint),
    ...overTimeTables(r.overTime),
    ...refuseTables(r.refuse),
    ...insurerTables(r.insurers, { ...r.evidence.facts, ...r.evidence.insurers }),
    ...limitTables(r.limits),
    ...bigBillTables(r.bigBills, r.evidence.bigBills),
    ...exchangeTables(r.exchange),
    ...openTables(r.open, r.evidence.open),
    ...basicsTables(r.basics),
    ...statesTables(r.states, r.overTime.raises, r.programs),
    ...leverTables(r.levers, r.ranges, r.evidence),
    ...thenTables(r.then),
    ...growthTables(r.growth),
    ...Object.values(r.portraits).flatMap(traceTables),
  ];
  return [
    '# Simulator results',
    '',
    'Generated by `npm run sim -- all`. Do not edit by hand. The reading guide is [FINDINGS.md](../FINDINGS.md).',
    '',
    ...tables.map(asMarkdown),
  ].join('\n');
}

/** Every input with its source, for results/PARAMETERS.md. */
export function parameters(
  rows: ParamRow[],
  sources: Record<string, { title: string; url: string }>,
  /** Inputs that are different in the simulated 1999. */
  then: ParamRow[],
  /** What it takes to compare the two years. */
  between: ParamRow[],
): string {
  const cell = (x: string): string => x.replaceAll('|', '\\|');
  const show = (v: unknown): string => {
    if (typeof v === 'number') return v.toLocaleString('en-US', { maximumFractionDigits: 5 });
    const text = JSON.stringify(v).replaceAll('"', '').replaceAll(',', ', ').replaceAll(':', ': ');
    return text.length > 90 ? 'see file' : text;
  };
  const table = (list: ParamRow[], cut: number): string[] => [
    '| Input | Value | Meaning | Confidence | Source |',
    '| --- | --- | --- | --- | --- |',
    ...list.map((r) =>
      [
        '',
        `\`${r.path.slice(cut)}\``,
        cell(show(r.value)),
        cell([r.unit, r.note].filter(Boolean).join('. ')),
        r.confidence,
        r.source,
        '',
      ]
        .join(' | ')
        .trim(),
    ),
    '',
  ];
  const files = [...new Set(rows.map((r) => r.path.split('.')[0]!))];
  const meaning = {
    reported: 'read from the source',
    estimate: 'derived from the source, or entered from memory where the note says so',
    calibrated: 'set so the model reproduces a published figure',
    assumption: 'judgement; no source settles it',
  };
  const count = (c: string): number => rows.filter((r) => r.confidence === c).length;
  const cited = Object.entries(sources).filter(([id]) =>
    [...rows, ...then, ...between].some((r) => r.source === id),
  );
  return [
    '# Every input to the simulator',
    '',
    'Generated by `npm run sim -- all` from `simulator/params/`. Do not edit by hand.',
    '',
    `${rows.length} inputs, by how sure we are:`,
    '',
    ...Object.entries(meaning).map(([c, what]) => `- **${c}** (${count(c)}): ${what}`),
    '',
    'Published findings that the results are compared with are not listed here. They are in `params/evidence.json`.',
    '',
    ...files.flatMap((file) => [
      `## ${file}.json`,
      '',
      ...table(
        rows.filter((r) => r.path.startsWith(`${file}.`)),
        file.length + 1,
      ),
    ]),
    '## 1999.json',
    '',
    `${then.length} inputs with another value in the simulated 1999, in dollars of that year. All others are the same in both years.`,
    '',
    ...table(then, 0),
    'To compare the two years:',
    '',
    ...table(between, 0),
    '## Sources',
    '',
    ...cited.map(([id, s]) => `- **${id}**: [${s.title}](${s.url})`),
    '',
  ].join('\n');
}
