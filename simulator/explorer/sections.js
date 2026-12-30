// What fills the chapters: reasons, prices, changes to the rules, checks and sources.
globalThis.Sections = (() => {
  const { Basics, Clinic, Doors, Dots, HOSPITALS, UI } = globalThis;
  const { $, bn, careRange, careText, comma, dotRow, el, fillTable, GROUP, heads, HOW, list } = UI;
  const { long, meters, NOTES, ofHundred, pct, pebbles, pebblesAnd, policyRow, rangeText } = UI;
  const { sign, sim, tabs, usd, words } = UI;
  /** Income groups, as in the simulation. */
  const BANDS = [
    'Below the poverty line',
    '1 to 2 times the poverty line',
    '2 to 4 times',
    '4 to 6 times',
    'Above 6 times',
  ];

  /** What the page says about hospitals followed over time. */
  function sinceThen({ costs, facts, money, prices, years }) {
    const [slow] = prices.afterCosts;
    const nurses = (y) => `$${Math.round(years.find((x) => x.year === y).temporary)} billion`;
    const taxed = (100 * Dots.sum(facts.premiums)) / facts.premiums.length;
    const { jumps, raises } = money.owners.all;
    const [before, after] = facts.directedPayments;
    return {
      raises: comma(raises.cases),
      cuts: comma(jumps - raises.cases),
      directedBefore: `$${before} billion`,
      directedAfter: `$${after} billion`,
      hospitalsAhead: usd(sim.market.taxExample[2] - sim.market.taxExample[0]),
      ownTaxes: String(sim.market.ownTaxes[0]),
      largeOrders: String(sim.market.ownTaxes[1]),
      followed: comma(Math.round(costs.owners.all.cases / 100) * 100),
      followedFrom: String(years[0].year),
      followedTo: String(years.at(-1).year),
      priceLater: `${Math.abs(slow.change).toFixed(1)}% ${slow.change < 0 ? 'less' : 'more'}`,
      priceGive: `${slow.give.toFixed(1)}%`,
      stillHigh: pct(prices.places.stillHigh),
      nursesBefore: nurses(2019),
      nursesAfter: nurses(2022),
      taxed: `${taxed.toFixed(1)}%`,
    };
  }

  /** Who sets prices, what became of them since 1999, and what a working market would change. */
  function market(gap) {
    const { perPerson, sameThing, setters } = sim.then;
    const ABOUT = {
      compared:
        'Dentists, glasses, generic drugs, drugstore goods, and home care and nursing homes that people pay for themselves.',
      bargained:
        'Private plans agree on a price with each hospital and practice. A plan without the big local hospital loses its customers, so it cannot really say no.',
      patent:
        'Brand-name drugs, after rebates. A patent keeps competitors out for years, to pay for the research.',
      linked:
        'Private Medicare plans. By law a hospital without a contract gets Medicare\u2019s price, so these plans pay about the same.',
      posted:
        'Medicare, Medicaid and the military announce what they pay. Hospitals and doctors take it or leave it.',
      insurance: 'What insurers and programs spend on themselves, and insurers\u2019 profit.',
      other:
        'Research, buildings, public health, gifts and small programs such as workers\u2019 compensation.',
    };
    const [was, is] = ['then', 'now'].map((year) => ofHundred(setters.map((s) => s[year])));
    const list = setters.map((s) => s.onList.now);
    const listed = ofHundred(list, Math.round((100 * Dots.sum(list)) / perPerson.now));
    const place = (id) => setters.findIndex((s) => s.id === id);
    $('who-sets').append(
      ...Object.entries(ABOUT).map(([id, note]) => {
        const k = place(id);
        const dots = pebbles(is[k]);
        for (const dot of [...dots.children].slice(0, listed[k])) dot.className = 'listed';
        return dotRow(setters[k].label, note, usd(is[k]), `${usd(was[k])} in 1999`, dots);
      }),
    );

    meters(
      'same-thing',
      1,
      sameThing.map(({ change, label }) => [label, 1 + change, usd(100 * (1 + change))]),
    );
    const { besideNonprofit, owners } = sim.hospitals.claims;
    meters(
      'owner-prices',
      1,
      owners.map((g) => [`${g.label} hospitals`, g.price, usd(100 * g.price)]),
    );

    const { doctors, drugMakers, hospitals, insurers } = sim.market;
    const paid = ([x]) => (x >= 1000 ? `$${(x / 1000).toFixed(2)} billion` : `$${x} million`);
    fillTable('agreed', [
      [
        'The American Medical Association',
        'To keep doctors away from a prepaid health plan',
        `Banned. The Supreme Court upheld the conviction in ${sim.market.association[0]}`,
      ],
      [
        `About ${comma(doctors[0])} doctors in Arizona`,
        'The most they would charge',
        'Banned. The Supreme Court called it price fixing in 1982',
      ],
      [
        'The Blue Cross insurers',
        'Not to compete with each other, their customers said',
        `Settled for ${paid(insurers)}. They deny it`,
      ],
      [
        'Sutter Health, hospitals in California',
        'Insurers had to take all of its hospitals or none, the state said',
        `Settled for ${paid(hospitals)}. Such deals have to stop`,
      ],
      [
        'Two makers of generic drugs',
        'Prices of common drugs',
        `Banned. They admitted it in 2023 and pay ${paid(drugMakers)}`,
      ],
      [
        'The AMA\u2019s committee',
        'What each service of a doctor is worth',
        'Allowed. The government asks for the advice and decides',
      ],
      [
        'States and their hospitals',
        'How much more Medicaid pays, often with a tax on the hospitals',
        'Allowed, if the federal government agrees',
      ],
    ]);

    const policy = (id) => sim.policies.find((p) => p.id === id);
    const saves = (id) => words(-1000 * policy(id).change);
    /** What part of the gap with similar countries a policy would close. */
    const closes = (id) => pct(((-1000 * policy(id).change) / sim.total) * (gap.us / gap.gap));
    $('market-rows').append(
      ...[
        [
          'working-market',
          'Large hospital systems are split up, prices are public, patients shop, workers pick their insurer, and there are more doctors, nurses with wider roles and quick clinics. The AMA\u2019s committee is gone.',
        ],
        [
          'perfect-market',
          'Hospitals get no more than the care costs them, and doctors no more than Medicare pays. Nobody knows how to get there.',
        ],
        [
          'strong',
          'It limits the prices of hospitals and doctors by law, pays for brand-name drugs what other countries pay, and covers everyone.',
          { compare: true },
        ],
      ].map(([id, note, more]) =>
        policyRow(id, `${note} That closes ${closes(id)} of the gap with similar countries.`, more),
      ),
    );
    const factor = (id) => usd(gap.price.factors.find((f) => f.factor === id).amount);
    const { high: worst, low: best } = policy('working-market');
    return {
      careGap: factor('volume'),
      drugGap: factor('drugs'),
      insuranceGap: factor('payerAdmin'),
      privateGap: factor('privatePrice'),
      publicGap: factor('publicPrice'),
      repairSaves: saves('working-market'),
      repairPart: pct((1000 * policy('working-market').change) / sim.total),
      sayNoSaves: saves('say-no'),
      bigBillsSave: saves('big-bills'),
      bigMarketSaves: saves('big-bills-market'),
      strongSaves: saves('strong'),
      strongCloses: closes('strong'),
      comparedPart: usd(is[place('compared')]),
      onList: usd(Dots.sum(listed)),
      oneMaker: pct(sim.market.makers[0]),
      sixMakers: pct(sim.market.makers.at(-1)),
      genericsLess: pct(1 - sim.market.genericsAbroad[0]),
      notForProfit: pct(1 - owners.find((g) => g.label === 'For-profit').ofAllCare),
      forProfitMore: pct(besideNonprofit.forProfit.change),
      repairedBest: `$${comma(-best)} billion`,
      repairedWorst: `$${comma(worst)} billion`,
    };
  }

  /** What the same care costs in Germany, and on which kinds of care Germans spend less. */
  function germany() {
    const { elsewhere, facts, inOffice, knee, names, perPerson, stay, stays, withoutNight, work } =
      sim.germany;
    const { kinds, list, ofHospitals } = withoutNight;
    const hundred = (x) => usd(100 * x);
    const paid = (label, note, x) => {
      const filled = Math.round(100 * x);
      return dotRow(label, note, hundred(x), '', pebblesAnd(filled, 100 - filled));
    };
    const at = (name) => {
      const { germany: there, us } = list.find((x) => x.name === name);
      return hundred(there / us);
    };
    const kind = (name) => {
      const { germany: there, us } = stays.list.find((x) => x.name === name);
      return hundred(there / us);
    };
    $('german-prices').append(
      paid(
        'An emergency visit',
        `For patients who go home again. If every test is counted on both sides, it is ${hundred(elsewhere.emergency.Germany)}.`,
        kinds.emergency[0],
      ),
      paid(
        'A visit in a hospital clinic',
        'What the hospital and the doctor get for it together.',
        kinds.clinic[0],
      ),
      paid('An infusion or a radiation session', 'Without the drug itself.', kinds.treatment[0]),
      paid(
        'A scan in a hospital',
        `An X-ray is ${at('X-ray')}, a CT with dye ${at('CT with dye')} and an MRI ${at('MRI')}.`,
        kinds.scan[0],
      ),
      paid(
        'Visits and tests in a doctor\u2019s office',
        'The difference is smaller here. An MRI in an office costs both countries about the same.',
        inOffice.all,
      ),
      paid(
        'A hospital stay',
        `The middle of ${stays.list.length} kinds of stays, for patients who are about as sick. A birth is ${kind('Birth')}, a new hip ${kind('New hip')} and a stroke ${kind('Stroke')}.`,
        stays.middle,
      ),
      paid(
        'An operation without a night',
        'In Germany many of these patients do stay for a night, and the hospital is paid for a stay.',
        kinds.operation[0],
      ),
    );

    const [often, oftener] = stay.perThousand;
    const NOTE = {
      withoutNight:
        'Visits, tests, day surgery, emergency rooms. More than half of the whole difference. Part of it is that Americans get more of this care, but most is price.',
      drugs: 'At the pharmacy or as an infusion, with glasses, bandages and other goods.',
      administration:
        'Germany also has many insurers, but hospitals and offices bill them by the same lists of prices.',
      rest: 'Public health and care that fits nowhere else.',
      stays: `Germans go to the hospital twice as often, ${comma(oftener)} times a year for 1,000 people against ${comma(often)}. A stay costs less than half as much.`,
    };
    $('german-people').append(
      // What hardly differs is named in the text below the list.
      ...Object.entries(perPerson.kinds)
        .map(([id, [us, there]]) => ({ id, us, there, less: us - there }))
        .filter(({ id }) => NOTE[id])
        .sort((a, b) => b.less - a.less)
        .map(({ id, us, there, less }) =>
          dotRow(
            names.spentOn[id],
            NOTE[id],
            usd(less),
            `${usd(us)} here, ${usd(there)} there`,
            pebbles(less / 50),
          ),
        ),
    );

    const money = (x) => (x < 100 ? `$${x.toFixed(2)}` : usd(x));
    const rows = (where, services) =>
      [...services]
        .sort((a, b) => a.germany / a.us - b.germany / b.us)
        .map((x) => [x.name, where, money(x.us), money(x.germany), hundred(x.germany / x.us)]);
    fillTable('german-table', [
      ...rows('Hospital stay', stays.list),
      ...rows('Hospital, no night', list),
      ...rows('Doctor\u2019s office', inOffice.list),
    ]);
    const lines = (labels, of, total) =>
      [...Object.entries(labels).map(([id, name]) => [name, of[id]]), ['All together', total]].map(
        ([name, both]) => [name, ...both.map(usd)],
      );
    fillTable('stay-lines', lines(names.lines, stay.lines, stay.total));
    fillTable('knee-lines', lines(names.kneeLines, knee.lines, knee.total));

    const [nurse, nurseThere] = facts.patientsPerNurse;
    return {
      germanStay: hundred(stays.middle),
      germanVisit: hundred(kinds.emergency[0]),
      germanDay: pct(ofHospitals[1]),
      usDay: pct(ofHospitals[0]),
      germanLess: usd(perPerson.total[0] - perPerson.total[1]),
      germanSample: String(facts.measured[0]),
      onePrice: words(-1000 * sim.policies.find((p) => p.id === 'all-payer').change),
      frenchVisit: hundred(elsewhere.emergency.France),
      dutchVisit: hundred(elsewhere.emergency.Netherlands),
      australianVisit: hundred(elsewhere.emergency.Australia),
      germanNurse: comma(nurseThere),
      usNurse: comma(nurse),
      germanLosses: pct(facts.losingMoney[0]),
      usDays: stay.days[0].toFixed(1),
      germanDays: stay.days[1].toFixed(1),
      morePeople: pct(work.people),
      kneeBeyond: usd(knee.privatePlans),
    };
  }

  /** What keeps private patients and insurers from refusing a price, and what it is worth to them. */
  function refuse() {
    const { any, atLimit, facts, nobody, reasons } = sim.refuse;
    const WHY = {
      limit: [
        'The patient has reached the yearly limit',
        `A plan can ask only so much of a patient in a year. After that a cheaper hospital saves the patient nothing. Only about ${Math.round(100 * atLimit.part)} in 100 people get that far, but half of the money is spent on them.`,
      ],
      owner: [
        'One owner has much of the local hospital care',
        'It has over 30% of the hospital stays in the area, or it is a rural hospital. Few would buy a plan without it.',
      ],
      maker: [
        'Only one company sells the drug',
        'Brand-name drugs under patent. An insurer can leave one out only if another drug treats the same illness.',
      ],
      emergency: [
        'It is an emergency',
        'Nobody compares prices in an ambulance. About half of all hospital stays are counted here too.',
      ],
    };
    $('no-choice').append(
      ...Object.entries(WHY).map(([id, [label, note]]) => {
        const { part, low, high } = reasons[id];
        const likely = low < high ? `likely ${usd(100 * low)} to ${usd(100 * high)}` : '';
        return dotRow(label, note, usd(100 * part), likely, pebbles(100 * part));
      }),
    );

    /** What was paid instead of $100. The rest of the $100 was saved. */
    const instead = (label, note, paid, more, about = '') => {
      const dots = pebbles(Math.max(100, 100 * paid));
      for (const dot of [...dots.children].slice(Math.round(100 * paid))) dot.className = 'no';
      return dotRow(label, note, about + usd(100 * paid), more, dots);
    };
    const { awards, awardsWon, firstTen, narrowSaved, nextFifteen, oregonCap } = facts;
    $('could-refuse').append(
      instead(
        'The veterans\u2019 health system buys drugs',
        'It buys as one and can leave a drug out. This is what it paid in 2017 for what cost Medicare\u2019s drug plans $100. Part of the discount is set by law.',
        1 - facts.veteransDrugs[0],
        `${facts.veteransDrugs[1]} drugs`,
      ),
      instead(
        'Medicare bargains for drugs',
        `It may do so since a law of 2022. These are its prices for 15 drugs from 2027 on. For the first ten it saved ${pct(firstTen[0])}.`,
        1 - nextFifteen[0],
        '15 drugs',
      ),
      instead(
        'Workers pick a plan without the expensive hospitals',
        `Massachusetts let its state workers have such a plan free for three months. ${pct(narrowSaved[0])} switched. They used less specialist and hospital care and paid less for it.`,
        1 - narrowSaved[1],
        'for all their care',
        'about ',
      ),
      instead(
        'Oregon sets a limit',
        `The health plan of its teachers and state workers pays hospitals at most twice Medicare\u2019s price since 2019. All ${oregonCap[3]} hospitals stayed.`,
        1 - oregonCap[0],
        `for outpatient care, ${usd(100 * (1 - oregonCap[1]))} for stays`,
      ),
      instead(
        'For comparison: the insurer has to pay',
        `Emergency doctors and others whom the patient did not choose. Since 2022 an arbitrator decides what they get. Doctors and hospitals won ${pct(awardsWon[0])} of these cases in 2024. The middle award was this much where the insurer usually pays $100.`,
        awards[1],
        'if the doctor or hospital won',
      ),
    );
    const [patientSaves, insurerSaves] = facts.scanShopping;
    return {
      anyReason: usd(100 * any.part),
      nobodyCan: usd(100 * nobody.part),
      patientKeeps: usd((100 * patientSaves) / (patientSaves + insurerSaves)),
      parted: pct(facts.contractsEnded[2]),
      narrowOffered: pct(facts.narrowOffered[0]),
    };
  }

  /** Who picks an insurer, what higher bills mean for all of them, and what else they earn from. */
  function insurers() {
    const { alone, choice, facts, history, moves } = sim.insurers;
    const picks = (label, note, price, more = '') =>
      dotRow(label, note, `${more}${usd(100 * price)}`, '', pebbles(100 * price));
    const [own, small] = facts.whoPicks;
    const [looked, changed] = facts.employersSwitch;
    $('who-picks').append(
      picks(
        'People on Medicare pick a private plan',
        'A hospital that turns such a plan down gets only Medicare\u2019s price for its members, by law.',
        1,
        'about ',
      ),
      picks(
        'People buy a plan for themselves',
        `A plan that raises its premium by 1% loses about ${facts.membersSwitch[0]}% of its members. Fewer doctors and hospitals take such plans, which explains part of the lower price.`,
        own,
      ),
      picks(
        'A small employer picks for its workers',
        'The workers cannot leave unless they give up the employer\u2019s money.',
        small,
      ),
    );

    const [more] = moves.map((m) => ({
      all: Math.round(m.spending / 1e9),
      kept: Math.round(m.kept / 1e9),
      profit: m.profit / 1e9,
    }));
    $('ten-percent').append(
      dotRow(
        'Every hospital and doctor charges private plans 10% more',
        'What employers, workers and patients would pay on top in a year. Each dot is $1 billion. Hollow dots stay with insurers.',
        `+$${more.all}B`,
        `insurers keep $${more.kept}B, and $${more.profit.toFixed(1)}B of that is profit`,
        pebblesAnd(more.all - more.kept, more.kept),
      ),
    );

    const { earnedCigna, earnedCvs, earnedElevance, earnedHumana, earnedUnitedHealth } = facts;
    const five = [earnedUnitedHealth, earnedCvs, earnedCigna, earnedElevance, earnedHumana];
    const [insuring, beside, stores] = [0, 1, 2].map((k) => Dots.sum(five.map((x) => x[k] ?? 0)));
    $('five-largest').append(
      dotRow(
        'What the five largest insurers earned from insurance in 2023',
        'UnitedHealth, CVS (Aetna), Cigna, Elevance and Humana, by their own reports, before interest and tax. Each dot is $1 billion.',
        `$${Math.round(insuring)}B`,
        '',
        pebbles(insuring),
      ),
      dotRow(
        'And from other companies they own',
        'These manage drug benefits, sell drugs and treat patients, also for others. Hollow dots are CVS\u2019s drugstores.',
        `$${Math.round(beside)}B`,
        `$${Math.round(beside + stores)}B with the drugstores`,
        pebblesAnd(Math.round(beside), Math.round(stores)),
      ),
    );

    $('insurer-rows').append(
      policyRow(
        'workers-choose',
        `Insurers then have to win over the worker, not the employer. ${pct(facts.employersGiveMoney[0])} of employers with insurance gave some workers money for this in 2025.`,
      ),
    );
    const kept = (test) => {
      const list = history.filter(test).map((h) => h.share);
      return `$${((100 * Dots.sum(list)) / list.length).toFixed(1)}0`;
    };
    const wins = facts.membersSwitch[0] * -alone.nongroup.premium;
    return {
      selfFundedMore: `${Math.round(100 * facts.selfFunded.at(-1))}% to ${pct(facts.selfFunded[0])}`,
      keptBefore: kept((h) => h.year <= 2010),
      keptAfter: kept((h) => h.year > 2010),
      alonePremium: pct(alone.nongroup.premium),
      aloneNeeds: pct(alone.nongroup.members),
      aloneWins: pct(wins),
      employersMove: String(Math.round(100 * looked * changed)),
      choiceCare: words(-choice.care / 1e6),
      choiceRunning: words(choice.running / 1e6),
      choiceWorst: words(choice.worst / 1e6),
      ownPharmacies: pct(facts.ownPharmacies[0], 1),
      clausesBanned: pct(facts.clausesBanned[0]),
    };
  }

  /** What if the yearly limit followed income, and what else would let somebody say no? */
  function sayNo() {
    const { designs, facts } = sim.limits;
    const [now, income, none, half] = designs;
    const saves = (d) => words(-d.change / 1e6);
    const row = ({ keeps }, label, note) => {
      const dots = pebbles(100);
      for (const dot of [...dots.children].slice(Math.round(100 * keeps.planned)))
        dot.className = 'no';
      const stay = keeps.stays < 0.01 ? 'less than $1' : usd(100 * keeps.stays);
      const more = `for care that can be planned, ${stay} for a hospital stay`;
      return dotRow(label, note, usd(100 * keeps.planned), more, dots);
    };
    $('kept-rows').append(
      row(
        now,
        'Today\u2019s plans',
        'Flat fees, a deductible and then a part of each bill, up to a limit that is mostly the same for rich and poor.',
      ),
      row(income, 'The limit is 7.5% of income', 'Health spending would hardly change.'),
      row(none, 'No limit at all', 'Nobody proposes this. It shows how much the limit matters.'),
      row(
        half,
        'Half of every bill, up to 7.5% of income',
        `A proposal of 2007. It would save ${saves(half)} a year, because people with private insurance would get ${pct(half.care)} less care, useful and useless alike. The poor pay nothing.`,
      ),
    );
    meters(
      'paid-by-income',
      0,
      BANDS.map((name, b) => {
        const [then, before] = [income, now].map((d) => d.families[b].paid);
        return [name, then, `${usd(then)}, today ${usd(before)}`, false, before];
      }),
    );
    const [price, fell, , was, is] = facts.calpers;
    $('say-no-rows').append(
      ...[
        [
          'shop-around',
          `The plan names a fair price and pays it in full. Whoever picks a pricier place pays the difference, limit or not. California\u2019s state workers got this for new knees and hips, with ${usd(price)} as the fair price. The average price fell ${pct(fell)} in a year, and ${pct(is)} instead of ${pct(was)} chose cheaper hospitals.`,
        ],
        [
          'workers-choose',
          'Insurers pay hospitals and doctors less in plans that people pick for themselves. Here every worker picks one, with the employer\u2019s money.',
        ],
        [
          'oon-usual',
          'This is a price for when talks fail, also in an emergency. A hospital then gains less by refusing a contract. Private Medicare plans have such a rule by law.',
        ],
        [
          'careful-insurers',
          'Large employers pay the bills themselves and only hire an insurer to bargain. One study found that hospitals then get more.',
        ],
        ['antitrust', 'No owner bargains for more than 30% of the local hospital stays.'],
        [
          'open-contracts',
          'Some hospital systems demand that a plan take all of their hospitals or none, or send nobody elsewhere. The White House expects four times as much from a ban, and Congress\u2019s budget office a quarter.',
        ],
        [
          'transparency',
          `Hospitals have had to post prices since 2021, and insurers since 2022. In December 2026 Congress voted to make that a law with more detail and higher fines, for hospitals from ${facts.transparencyLaw[0]} and for insurers from ${facts.transparencyLaw[1]}. A price list helps those who can walk away.`,
        ],
        [
          'say-no',
          'All of the above together, and the limit that follows income. Nobody has tried this. Most of it needs no price set by a law.',
        ],
        [
          'cap200',
          'This is a limit set by law. Oregon has it for its teachers and state workers.',
          { compare: true },
        ],
      ].map((x) => policyRow(...x)),
    );
    const cost = sim.why.prices.at(-1).price;
    return {
      limitYear: '2027',
      limitPerson: usd(facts.legal[0]),
      limitFamily: usd(facts.legal[1]),
      halfReached: pct(half.reached),
      nowReached: pct(now.reached),
      heavyNow: pct(now.families[1].heavy),
      german: pct(facts.german[0]),
      careCost: usd(100 * cost),
      overCost: pct(2 / cost - 1),
      marketMedicare: words(1000 * sim.policies.find((p) => p.id === 'no-official-prices').change),
      equipmentFell: pct(sim.fees.facts.equipment),
    };
  }

  /** What if employers paid out the money, and everybody bought a plan on an exchange? */
  function exchange() {
    const { facts, hospitalPrice, kept, kinds, money, more, none, programs, raise } = sim.exchange;
    const { federal, steps, why, workers } = sim.exchange;
    const row = ({ care, careOffered, change }, label, note, dot = 1) =>
      dotRow(
        label,
        note,
        `${sign(change)}$${comma(Math.abs(change) / 1e9)}B`,
        `compared with today, ${careRange({ care, careOffered })}`,
        pebbles(Math.abs(change) / 1e9 / dot, change < 0 ? 'less' : ''),
      );
    const [insured] = steps;
    const step = Object.fromEntries([...more, ...programs].map((x) => [x.id, x]));
    const [now, then] = hospitalPrice.map((x) => x.toFixed(1));
    const cover = sim.policies.find((p) => p.id === 'cover-uninsured').change;
    $('exchange-rows').append(
      row(
        insured,
        'People with private insurance buy their plan there',
        `Insurers would pay hospitals ${then} times what Medicare pays, not ${now}, much as in plans that people pick for themselves today. But such plans cost more to run.`,
      ),
      policyRow(
        'exchange',
        `Then nobody is without insurance. To cover the uninsured and change nothing else would cost ${words(1000 * cover)}.`,
        { name: 'And so does everybody without insurance' },
      ),
      row(
        step.lean,
        'The same, with plans as lean as those sold there today',
        'Patients pay more at the counter, so they use less care.',
      ),
      row(
        step.federal,
        'The same, with plans that cost no more to run than those of federal workers',
        `Insurers would keep ${pct(federal.kept.usual, 1)} of premiums, not 15%. With the running costs of Switzerland it would save ${words(-step.running.change / 1e6)}.`,
      ),
      row(
        step.repairs,
        'The same, with every other repair to the market',
        'An exchange changes who buys care, not who sells it. This also breaks up dominant hospital systems, shows prices, trains more doctors, and sets a price for when talks fail.',
      ),
      row(
        step.all,
        'All of it together',
        'Lean plans that are cheap to run, and every other repair.',
      ),
      policyRow(
        'strong',
        'It limits the prices of hospitals, doctors and drugs by law, and covers everyone.',
        { compare: true },
      ),
    );
    $('exchange-programs').append(
      row(
        step.bargain,
        'Plans pay for them what they pay for everybody',
        'Hospitals and doctors would be paid far more for the same care.',
        10,
      ),
      row(
        step.medicare,
        'A hospital or doctor without a contract gets only Medicare\u2019s price',
        `Private Medicare plans have this rule today. With it for all plans the government sets the price again, and ${comma(step.medicare.atRisk)} more hospitals would lose over 5% a year.`,
        10,
      ),
    );
    const part = Object.fromEntries(kept.map((x) => [x.id, x]));
    const cents = (share) => `$${(100 * share).toFixed(2)}`;
    const inAll = (key) => kept.reduce((s, x) => s + x[key], 0);
    const PARTS = {
      run: 'Running the plans',
      sell: 'Selling them',
      fee: 'The exchange’s own fee',
      profit: 'Profit, and refunds the law orders',
      tax: 'Taxes',
    };
    meters(
      'exchange-kept',
      0,
      kept.map(({ abroad, here, id }) => [
        PARTS[id],
        here,
        `${cents(here)}, Switzerland ${abroad > 0 ? cents(abroad) : 'none'}`,
        false,
        abroad,
      ]),
    );
    meters(
      'exchange-by-income',
      0,
      BANDS.map((name, b) => {
        const { byEmployer, change, counter, own } = workers[b];
        const today = byEmployer + own + counter[0];
        const paid = today + change.need;
        return [name, paid, `${usd(paid)}, today ${usd(today)}`, false, today];
      }),
    );
    const kind = (id) => kinds.find((k) => k.id === id).change;
    /** Families with low incomes, taken together. */
    const [poor, near] = workers;
    const families = poor.families + near.families;
    const breakLow = (poor.taxBreak * poor.families + near.taxBreak * near.families) / families;
    const without = none.reduce((s, x) => s + x.families, 0);
    return {
      exchangeCosts: words(1000 * sim.policies.find((p) => p.id === 'exchange').change),
      exchangeRepaired: words(-step.repairs.change / 1e6),
      exchangeFederal: words(-step.federal.change / 1e6),
      keptHere: usd(100 * inAll('here')),
      keptAbroad: cents(inAll('abroad')),
      keptFederal: cents(federal.kept.usual),
      runningGap: cents(part.run.here - part.run.abroad),
      federalMembers: facts.federalMembers[0],
      sellingCosts: words(part.sell.cost / 1e6),
      throughJobs: comma(heads(['people/employer']) / 1e6),
      breakLow: usd(breakLow),
      breakHigh: usd(workers.at(-1).taxBreak),
      healthiestOut: pct(why.healthiest.rise),
      illNeeds: usd(why.ill.cost),
      othersNeed: usd(why.others.cost),
      helpWithPremiums: words((money.taxBreak + money.credits) / 1e6),
      olderPay: usd(kind('older').age),
      youngSave: usd(-kind('young').age),
      uninsuredMore: pct(none.reduce((s, x) => s + x.more * x.families, 0) / without),
      doctorsNearby: pct(facts.doctorsNearby[0]),
      tenthKept: usd(raise / 10),
    };
  }

  /** What if families paid their own bills up to a line, and one plan paid for the big ones? */
  function bigBills() {
    const { even, example, facts, families, illness, others, outside, prices, rule, steps } =
      sim.bigBills;
    const { everybody, plan } = outside;
    const BILLS = {
      visit: 'A visit to the doctor',
      stay: 'A stay in the hospital',
      year: 'A very bad year',
    };
    fillTable(
      'plan-example',
      example.bills.map(({ bill, id, pays }) => [
        BILLS[id],
        ...[bill, pays, Math.round(bill) - Math.round(pays)].map(usd),
      ]),
    );

    const direct = (label, note, part, amount, more) => {
      const dots = pebbles(100);
      for (const dot of [...dots.children].slice(Math.round(100 * part))) dot.className = 'no';
      return dotRow(label, note, amount, more, dots);
    };
    $('outside-rows').append(
      direct(
        'Visits',
        'To a doctor or an emergency room, by people with private insurance or none.',
        plan.visits,
        comma(100 * plan.visits),
        'of 100 are paid directly',
      ),
      direct(
        'Money',
        'All that is spent on the same people at hospitals, doctors and pharmacies.',
        plan.money,
        usd(100 * plan.money),
        'of each $100 is paid directly',
      ),
      direct(
        'Money, if everybody were in the plan',
        'People on Medicare and Medicaid need more care and have lower incomes.',
        everybody.money,
        usd(100 * everybody.money),
        'of each $100 is paid directly',
      ),
    );

    /** What each step adds, $ billions. Savings are positive. */
    const adds = Object.fromEntries(
      steps.map(({ id, change }, k) => [id, ((steps[k - 1]?.change ?? 0) - change) / 1e9]),
    );
    const step = (label, note, amount) =>
      dotRow(label, note, `\u2212$${comma(amount)}B`, 'on top', pebbles(amount, 'less'));
    const billion = (id) => `$${comma(adds[id])} billion`;
    $('plan-steps').append(
      policyRow(
        'big-bills',
        `Families use less care, useful care too: ${billion('use')}. One plan is assumed to need half the overhead of many: ${billion('overhead')}. Patients compare prices a little: ${billion('compare')}. Small bills need no claim: ${billion('claims')}.`,
        { name: 'The plan alone' },
      ),
      step(
        'And a fair price for care that can be planned',
        'The plan pays a set sum for a scan or a new knee. Whoever finds it cheaper keeps the difference, and whoever picks a pricier place pays it.',
        adds.planned,
      ),
      step(
        'And a price for when talks fail',
        'A hospital without a contract gets the usual price of its state. Nobody can shop around in an emergency, or in a town with one hospital.',
        adds.usual,
      ),
      step(
        'And every other repair to the market',
        'No dominant hospital systems, more doctors, quick clinics, one set of billing rules and all the rest.',
        adds.systems + adds.sellers,
      ),
      policyRow(
        'big-bills-market',
        'The only new price set by law is the one for when talks fail.',
        { name: 'All of it together' },
      ),
      policyRow(
        'strong',
        'It limits the prices of hospitals, doctors and drugs by law, and covers everyone.',
        { compare: true },
      ),
    );

    const all = ({ counter, premiums, taxes }) => counter + premiums + taxes;
    meters(
      'plan-by-income',
      0,
      BANDS.map((name, b) => {
        const [then, now] = [families[b].then, families[b].now].map(all);
        return [name, then, `${usd(then)}, today ${usd(now)}`, false, now];
      }),
    );

    const PRICES = {
      medicare: 'What Medicare pays now',
      average: 'What all payers together pay now, on average',
      market: 'What private plans would pay if the market were repaired in every way',
      private: 'What private plans pay now',
    };
    $('plan-prices').append(
      ...prices.map(({ change, hospital, id }) => {
        const amount = Math.abs(change) / 1e9;
        return dotRow(
          PRICES[id],
          `Hospitals get ${hospital.toFixed(1)} times Medicare\u2019s price.${id === 'private' ? ' That is a little more than the usual 2.2, because the mix of care is different here.' : ''}`,
          `${sign(change)}$${comma(amount)}B`,
          'compared with today',
          pebbles(amount / 10, change < 0 ? 'less' : ''),
        );
      }),
    );
    return {
      planLine: usd(plan.line),
      planPart: pct(rule.part),
      planMost: pct(rule.most, 1),
      planPast: pct(plan.past),
      povertyFour: usd(example.income - example.line / rule.deductible),
      exampleIncome: usd(example.income),
      illNow: usd(illness.ill.now),
      illThen: usd(illness.ill.then),
      outsiders: comma(others.people / 1e6),
      outsiderTax: usd(Math.round(others.taxes / 100) * 100),
      evenPrice: even.hospital.toFixed(1),
      cosmeticRose: pct(facts.cosmetic[0]),
      allRose: pct(facts.cosmetic[1]),
      hospitalRose: pct(facts.cosmetic[2]),
      cashNoHigher: pct(facts.cashPrices[0]),
      extraBuyers: pct(facts.randExtra[0]),
      fewerDrugs: pct(facts.drugDeaths[1]),
    };
  }

  /** States with and without permits for new hospitals, and what they do with Medicaid's pay. */
  function states() {
    const { facts, free, permit, prices } = sim.states;
    const { known, medicaid, medicare } = sim.raises;
    $('opened').append(
      ...[
        ['Where a permit is needed', permit],
        ['Where none is needed', free],
      ].map(([label, g]) =>
        el(
          'div',
          { class: 'price' },
          el('span', {}, `${label} `, el('small', {}, `${comma(g.people / 1e6)} million people`)),
          el('b', {}, String(g.opened)),
          pebbles(g.opened, 'big'),
        ),
      ),
    );
    meters('permit-prices', 1, [
      ['Where a permit is needed', permit.price, usd(100 * permit.price)],
      ['Where none is needed', free.price, usd(100 * free.price)],
    ]);
    const odds = ({ judged, raises }) => (1000 * raises) / judged;
    $('raise-odds').append(
      ...[
        [
          'Medicaid',
          'Each state decides what it pays, within federal rules. A new program can raise it from one year to the next.',
          medicaid,
        ],
        [
          'Medicare',
          'One formula for the whole country, which moves a little every year.',
          medicare,
        ],
      ].map(([label, note, x]) =>
        dotRow(label, note, comma(odds(x)), 'of 1,000 hospitals', pebbles(odds(x))),
      ),
    );
    const PROGRAMS = {
      NC: [
        'North Carolina, 2021',
        'Yearly lump sums became part of the regular price. Mostly the same money in another form',
        'Mostly hospitals, through a tax and transfers',
      ],
      KY: [
        'Kentucky, 2021 and 2022',
        'Extra pay for every stay',
        'Hospitals, through a charge for each stay',
      ],
      TX: [
        'Texas, 2018 to 2023',
        'Raises for whole groups of hospitals, set anew each year',
        'Local governments',
      ],
      IL: ['Illinois, 2018 and 2019', 'New rates', 'In part a new tax on hospital services'],
      FL: [
        'Florida, 2022',
        'Medicaid\u2019s private plans had to pay hospitals more',
        'A local tax on hospitals',
      ],
      LA: [
        'Louisiana, 2023',
        'Medicaid\u2019s private plans had to pay hospitals more',
        'A larger tax on hospitals',
      ],
    };
    fillTable(
      'raise-programs',
      Object.entries(PROGRAMS)
        .sort(([a], [b]) => known.byState[b].money - known.byState[a].money)
        .map(([id, row]) => [
          ...row,
          comma(known.byState[id].raises),
          comma(known.byState[id].money / 1e6),
        ]),
    );
    const [raise, own] = facts.louisiana;
    const part = Math.round((100 * own) / raise);
    $('raise-payers').append(
      ...[
        ['The federal government', 100 - part],
        ['The hospitals themselves, through a larger tax', part],
        ['The state\u2019s own budget', 0],
      ].map(([label, n]) =>
        el('div', { class: 'price' }, el('span', {}, label), el('b', {}, usd(n)), pebbles(n)),
      ),
    );
    const alike = prices.find((x) => x.label.includes('regions'));
    return {
      permitStates: String(permit.states - 1),
      freeStates: String(free.states),
      permitPrice: Math.abs(alike.change) < 0.01 ? 'under 1%' : pct(alike.change),
      permitGive: pct(alike.give),
      newBeds: String(free.newBeds),
      knownRaises: comma(known.raises),
      taxingThen: String(facts.largestTaxes[0]),
      taxingNow: String(facts.largestTaxes[1]),
      hospitalTaxes: `$${Math.round(facts.taxesNow[0])} billion`,
      stateKeeps: `$${facts.stateKeeps[0]} million`,
      taxLimit: pct(facts.taxLimit[0]),
      taxLimitLater: pct(facts.taxLimit[1], 1),
    };
  }

  /** What made care so much more expensive since the earlier year, and what would bring that back. */
  function growth() {
    const { against, causes, economy, facts, perPerson, received, ...g } = sim.growth;
    const share = (x, year = 'now') => pct(x / economy[year], 1);
    const more = (x) => `${sign(x)}${usd(Math.abs(x))}`;
    const WHY = {
      drugs:
        'People fill less than half as many prescriptions for brand-name drugs, but each costs almost five times as much. Drugs given in hospitals and clinics count here too.',
      ages: 'The large generation born after the war is now around retirement age. Older people need more care of almost every kind.',
      care: 'More tests, day surgery, therapy and help at home, and higher prices at the dentist and the drugstore. Fewer people stay in a hospital, but more is done during a stay.',
      markup:
        'In 1999 private plans paid hospitals about a fifth more than Medicare did. Now they pay more than twice as much.',
      illness:
        'By their own account a third of adults have obesity, up from a fifth. One in eight has diabetes, up from one in fourteen.',
      overhead:
        'Insurers and public programs spend more than twice as much on themselves, insurers\u2019 profit included.',
      others: 'Health departments, medical research, and new hospitals and clinics.',
      cover:
        'People who gained insurance use more care. But many of them are on Medicaid, which pays little.',
      unknown: 'Mostly money for doctors and clinics that the simulation cannot account for.',
    };
    function rise(view) {
      const rows =
        view === 'causes'
          ? causes.map((c) => [
              c.label,
              WHY[c.id],
              c.amount,
              Math.round(c.low) === Math.round(c.high)
                ? ''
                : `likely ${usd(c.low)} to ${usd(c.high)}`,
            ])
          : Object.entries(received)
              .map(([id, x]) => [`end/${id}`, x.now - x.then, x.then])
              .sort((a, b) => b[1] - a[1])
              .map(([end, x, then]) => [long(end), NOTES[end], x, `on top of ${usd(then)}`]);
      $('rise').replaceChildren(
        dotRow(
          `What it cost in ${sim.then.year}`,
          '',
          usd(perPerson.then),
          '',
          pebbles(perPerson.then / 50, 'base'),
        ),
        ...rows.map(([label, note, x, small]) =>
          dotRow(label, note, more(x), small, pebbles(Math.abs(x) / 50, x < 0 ? 'less' : '')),
        ),
      );
    }
    tabs($('rise-tabs'), rise);
    rise('causes');

    const TURN = {
      drugs: [
        'Drugs: if brand-name ones cost what other countries pay',
        'A patent rules out competition, so this takes a government that sets the price or bargains for it.',
      ],
      markup: [
        'Private prices: if the market were repaired in every way',
        'A law that lets hospitals charge at most 1.5 times what Medicare pays would do a little less.',
      ],
      overhead: [
        'Insurance: if it paid only for big bills',
        'Counted here is only what insurers and programs would no longer spend on themselves. One public plan for everybody would undo the whole rise.',
      ],
      illness: [
        'Illness: if a fifth fewer people had obesity, diabetes, high blood pressure or heart disease',
        'A goal more than a plan. The cost of getting there is not counted. Healthier people need less care.',
      ],
    };
    $('turn-back').append(
      ...g.reversible.map((id) => {
        const needed = -causes.find((c) => c.id === id).undone;
        const change = against.find((x) => x.cause === id);
        const done = -change.own;
        return dotRow(
          ...TURN[id],
          usd(done),
          `of the ${usd(needed)} needed, ${careRange(change)}`,
          pebblesAnd(Math.round(done / 50), Math.round((needed - done) / 50)),
        );
      }),
    );

    const after = ({ percent }) => perPerson.now * (1 + percent);
    function way(id) {
      const { least, most, plain, steps } = g.ways.find((w) => w.id === id);
      const line = (label, text, x, ...rest) => [
        [label, el('small', {}, text)],
        x,
        usd(x),
        ...rest,
      ];
      const part = (x, year) => `${share(x, year)} of the economy`;
      $('way-plain').textContent = plain;
      $('way-steps').replaceChildren();
      meters('way-steps', g.sameShare, [
        line(`In ${sim.then.year}`, part(perPerson.then, 'then'), perPerson.then, 'base'),
        line('Today', part(perPerson.now), perPerson.now),
        ...steps.map((s) => line(s.label, `${part(after(s))}, ${careRange(s)}`, after(s))),
      ]);
      $('way-end').textContent =
        `If everything works as well as studies allow, the last step gets to ${usd(after(most))}, with ${careRange(most)}. If everything works as badly, only to ${usd(after(least))}, with ${careRange(least)}.`;
    }
    $('way-tabs').append(
      ...g.ways.map(({ id, label }, k) =>
        el('button', { 'aria-pressed': String(k === 0), 'data-v': id }, label),
      ),
    );
    tabs($('way-tabs'), way);
    way(g.ways[0].id);

    const [, , spending, grows] = facts.projected;
    const left = g.ways.map((w) => Math.round(w.years));
    const WORKERS = ['doctors', 'nurses', 'caregivers', 'office', 'support'];
    const gained = Dots.sum(WORKERS.map((id) => received[id].now - received[id].then));
    const both = (id, [from, to]) => ({ [`${id}From`]: from, [`${id}To`]: to });
    return {
      spentThen: usd(perPerson.then),
      spentNow: usd(perPerson.now),
      keptPace: usd(g.sameShare - perPerson.then),
      shareThen: share(perPerson.then, 'then'),
      shareNow: share(perPerson.now),
      toWorkers: pct(gained / (perPerson.now - perPerson.then)),
      workersThen: comma(g.workers.then),
      workersNow: comma(g.workers.now),
      reversedShare: share(g.reversed),
      sameShare: usd(g.sameShare),
      dollarCut: pct(1 - perPerson.then / perPerson.now),
      shareCut: pct(1 - g.sameShare / perPerson.now),
      yearsAfter: `${Math.min(...left)} to ${Math.max(...left)}`,
      yearsAlone: String(Math.round(g.years)),
      spendingGrows: pct(spending, 1),
      economyGrows: pct(grows, 1),
      usedUp: String(Math.round(Math.log(1 / 0.8) / Math.log((1 + spending) / (1 + grows)))),
      ...both(
        'flat',
        facts.heldFlat.map((x) => pct(x, 1)),
      ),
      ...both(
        'finland',
        facts.finland.map((x) => pct(x, 1)),
      ),
      finlandCut: pct(facts.finlandCut[0]),
      finlandMore: pct(facts.finlandCut[1]),
      ...both(
        'canada',
        facts.canada.map((x) => pct(x, 1)),
      ),
      ...both(
        'view',
        facts.canadaView.map((x) => pct(x)),
      ),
    };
  }

  function fill(page) {
    const { facts: shift, dollar, gap, prices: steps } = sim.why;
    const heldOut = (checks) => checks.filter((c) => c.kind === 'held out');
    const near = (checks) => checks.filter((c) => c.verdict !== 'miss').length;
    const held = heldOut(sim.checks);
    const heldThen = heldOut(sim.then.checks);
    const { facts } = sim.fees;
    const { claims } = sim.hospitals;
    /** Higher private prices where one point more of the patients are public or uninsured. */
    const perPoint = Math.max(...claims.readings.map((r) => r.public.change)) / 10;
    const sources = Object.values(sim.sources).filter((s) => s.url);
    const numbers = {
      us: usd(gap.us),
      peers: usd(gap.peers),
      gap: usd(gap.gap),
      wealth: `${usd(gap.wealth.expected)} (${usd(gap.wealth.low)} to ${usd(gap.wealth.high)})`,
      agents: comma(sim.agents),
      hospitals: comma(HOSPITALS.hospitals.length),
      total: words(sim.total),
      year: String(sim.year),
      checks: String(sim.checks.length),
      heldout: String(held.length),
      near: String(near(held)),
      far: String(held.length - near(held)),
      missed: String(sim.checks.length - near(sim.checks)),
      heldoutThen: String(heldThen.length),
      nearThen: String(near(heldThen)),
      dollarThen: `$${sim.then.worth.toFixed(2)}`,
      sources: String(sources.length),
      modelPrice: steps[0].price.toFixed(1),
      claimsPrice: shift.claims[0].toFixed(1),
      services: comma(facts.services),
      accepted: pct(facts.accepted),
      checkedAgain: comma(facts.checkedAgain),
      timeFell: pct(facts.timeFell),
      valueFell: pct(facts.valueFell),
      equipment: pct(facts.equipment),
      visitsPrimary: pct(facts.visitsPrimary),
      graduates: String(facts.graduates),
      medicareGap: words(dollar.medicare / 1e6),
      perPoint: pct(dollar.perPoint, 1),
      realPerPoint: pct(perPoint, 1),
      claimed: comma(claims.hospitals),
      sameCity: pct(claims.sameCity.ratio - 1),
      fewStays: pct(claims.byShare[0].below),
      fewPrice: claims.byShare[0].price.toFixed(1),
      slowFrom: String(shift.together[0]),
      slowTo: String(shift.together[1]),
      ...sinceThen(sim.overTime),
      ...market(gap),
      ...germany(),
      ...refuse(),
      ...insurers(),
      ...sayNo(),
      ...exchange(),
      ...bigBills(),
      ...growth(),
      ...states(),
      ...Clinic.numbers(sim.clinic),
      ...Basics.numbers(sim),
      ...Doors.numbers(sim.open),
    };
    for (const node of document.querySelectorAll('[data-n]'))
      node.textContent = numbers[node.dataset.n];
    $('plan-town').addEventListener('click', () => page.toTown({ policy: 'big-bills' }));
    $('exchange-town').addEventListener('click', () => page.toTown({ policy: 'exchange' }));
    $('town-of-1999').addEventListener('click', () => page.toTown({ year: sim.then.year }));

    const BECAUSE = {
      privatePrice:
        'Private insurers bargain hospital by hospital and end up paying more than twice the Medicare price.',
      publicPrice:
        'Even Medicare, which sets its own prices, pays far more than public plans abroad. How much more depends on the care, as Germany shows below.',
      drugs:
        'After rebates, other countries pay about a third of the US price for the same brand-name drugs.',
      payerAdmin:
        'Running many insurers, plans and programs takes far more staff than running one or a few.',
      volume:
        'Americans see doctors and stay in the hospital less often, but get more scans, procedures and newer drugs. It nearly cancels out.',
      longTerm:
        'The US spends less than similar countries here. Hollow dots mean the gap would be larger without it.',
      wages:
        'Health care has to compete with other employers for staff, and American pay is higher in most jobs.',
      doctorPremium: 'US doctors earn more than the general difference in pay would predict.',
      providerAdmin: 'Billing, records, approvals before a treatment, and collecting unpaid bills.',
      supplies: 'Devices, equipment, hospital drugs and buildings.',
      surplus: 'What hospitals and practices keep after costs.',
      unexplained:
        'Differences the simulation cannot assign to any of these. Partly wealth, partly gaps in the data.',
    };
    function reasons(view) {
      const part = gap[view];
      const rows = [...part.factors]
        .sort((a, b) => b.amount - a.amount)
        .concat({
          factor: 'unexplained',
          label: 'Not explained',
          amount: part.unexplained,
          low: part.unexplainedLow,
          high: part.unexplainedHigh,
        });
      $('reasons').replaceChildren(
        dotRow(
          'What similar countries spend',
          '',
          usd(gap.peers),
          '',
          pebbles(gap.peers / 50, 'base'),
        ),
        ...rows.map((f) =>
          dotRow(
            f.label,
            BECAUSE[f.factor],
            `${f.amount < 0 ? '\u2212' : '+'}${usd(Math.abs(f.amount))}`,
            `likely ${usd(f.low)} to ${usd(f.high)}`,
            pebbles(Math.abs(f.amount) / 50, f.amount < 0 ? 'less' : ''),
          ),
        ),
      );
    }
    tabs($('why-tabs'), reasons);
    reasons('price');

    /** What it is, how many dollars, and the same as dots. */
    const priced = (label, dollars, dots, hot) =>
      el(
        'div',
        { class: `price ${hot ? 'hot' : ''}` },
        el('span', {}, label),
        el('b', {}, usd(dollars)),
        pebbles(dots, 'big'),
      );

    const TAB = {
      worker: 'Worker',
      family: 'New parent',
      senior: 'Retiree',
      medicaid: 'Medicaid member',
      uninsured: 'Uninsured',
    };
    function person(id) {
      const p = sim.portraits.find((x) => x.id === id);
      const fact = [`A simulated ${p.age}-year-old ${p.sex}`];
      if (p.conditions.length) fact.push(` with ${list(p.conditions)}`);
      fact.push(`. Household income ${usd(p.income)}.`);
      if (p.plan)
        fact.push(
          ` Insured through ${p.plan.insurer}, with a ${usd(p.plan.deductible)} deductible.`,
        );
      $('person').replaceChildren(
        el('h3', {}, p.label),
        el('p', {}, fact.join('')),
        el(
          'p',
          {},
          `This year of care cost ${usd(p.total)}. The patient paid ${usd(p.outOfPocket)} of it directly.`,
        ),
      );
      const PRIVATE = 'Private plan here';
      const own = {
        employer: PRIVATE,
        nongroup: PRIVATE,
        medicare: 'Traditional Medicare',
        medicareAdvantage: 'Private Medicare plan',
        medicaid: 'Medicaid',
      }[p.coverage];
      $('person-prices').replaceChildren(
        el('p', { class: 'title' }, 'What each would pay for the same hospital and doctor care'),
        ...p.prices.map(([payer, x]) =>
          priced(
            payer.replace(' here', '') + (payer === own ? ' (this person\u2019s own)' : ''),
            x,
            x / 1000,
            payer === PRIVATE,
          ),
        ),
      );
      fillTable(
        'bill',
        p.lines.map(([label, count, medicare, paid, own]) => [
          label,
          comma(count),
          medicare === null ? 'not covered' : usd(medicare),
          usd(paid),
          usd(own),
        ]),
      );
    }
    $('people-tabs').append(
      ...sim.portraits.map((p, k) =>
        el('button', { 'data-v': p.id, 'aria-pressed': String(k === 0) }, TAB[p.id]),
      ),
    );
    tabs($('people-tabs'), person);
    person(sim.portraits[0].id);

    meters(
      'multiples',
      steps.at(-1).price,
      steps.slice(0, -1).map((x, k) => [x.label, x.price, usd(100 * x.price), k === 0]),
    );

    // What a hospital does with $100 from a private plan.
    const uses = [
      ['Care of the plan\u2019s own members', dollar.own],
      ['What Medicare leaves unpaid', dollar.medicare],
      ['What Medicaid leaves unpaid', dollar.medicaid],
      ['What uninsured patients leave unpaid', dollar.uninsured],
      ['Left over', dollar.left],
    ];
    const parts = ofHundred(uses.map(([, x]) => x));
    $('private-dollar').append(
      ...uses.map(([label, x], k) => priced(label, parts[k], parts[k], x === dollar.medicare)),
    );

    // Doctors' fees: what private insurers pay, and what would change without the committee.
    meters(
      'fee-prices',
      1,
      sim.fees.private.map(([label, x]) => [label, x, usd(100 * x)]),
    );
    // Medicare's list of minutes against the clock, and visits that it counts but nobody makes.
    const TIMED = {
      heartTests:
        'The Urban Institute timed these for Medicare, from electronic records and by watching.',
      xray: 'A study of leg X-rays counts 1.3 minutes. The list counts 4.',
      scans: 'The Urban Institute as well.',
      mammograms: 'The Urban Institute as well.',
      operations:
        'From the time on the bills of anesthesiologists. Another study, of 293 operations, found errors both ways and no general exaggeration.',
      visit: 'Timed in 982 visits in Texas.',
      cataract: 'Timed in 13,904 operations in Michigan.',
    };
    const { clock, facts: made, laterVisits, names } = sim.basics;
    $('fee-clock').append(
      ...Object.entries(clock)
        .sort((a, b) => b[1] - a[1])
        .map(([id, x]) => {
          const listed = Math.round(10 * x);
          return dotRow(
            names.clock[id],
            TIMED[id],
            `${listed} minutes`,
            'on the list for 10 by the clock',
            pebblesAnd(10, listed - 10),
          );
        }),
    );
    $('fee-visits').append(
      ...[
        ['In the 90 days after a large operation', laterVisits],
        ['In the 10 days after a small procedure', made.smallProcedures[1]],
      ].map(([label, share]) => {
        const real = Math.round(100 * share);
        return dotRow(
          label,
          '',
          `${real} visits`,
          'for 100 on the list',
          pebblesAnd(real, 100 - real),
        );
      }),
    );
    const { moved } = sim.policies.find((p) => p.id === 'fees-measured');
    $('fee-rows').append(
      ...[
        [
          'fees-measured',
          `Medicare times the work itself. Visits gain 10% and all other services pay for it. About $${comma(moved)} billion changes hands, but the country\u2019s bill hardly moves.`,
        ],
        [
          'fees-trim',
          'Medicare pays 10% less for procedures, scans and tests. Private insurers follow most of the way.',
        ],
        [
          'fees-bargain',
          'There is no official list. Medicare pays doctors what private insurers agree to today, which is more.',
        ],
        [
          'shop-around',
          `Private plans pay one set price for scans, lab tests and planned procedures. Patients who pick a more expensive place pay the difference. An employer that tried this paid ${pct(facts.labTests)} less per lab test.`,
        ],
        [
          'cap200',
          'This is about hospitals instead of doctors, and it is a price set by law.',
          { compare: true },
        ],
      ].map((row) => policyRow(...row)),
    );

    Clinic.fill(page);
    Basics.fill(page);
    Doors.fill(page);

    // The changes to the rules: savings to the right of the line, extra cost to the left.
    const room = Math.max(...sim.policies.map((p) => p.high), 0) * 1.05;
    const reach = Math.max(...sim.policies.map((p) => -p.low)) * 1.3;
    const spot = (x) => (100 * (room - x)) / (room + reach);
    function changes(p) {
      const after = Dots.amountsUnder(sim, p);
      const [pay, earn] = [new Map(), new Map()];
      const add = (map, key, x) => map.set(key, (map.get(key) ?? 0) + x);
      sim.money.forEach(([from, to, what], r) => {
        const change = after[r] - page.amountsToday[r];
        if (change === 0) return;
        const [a, b] = [sim.nodes[from][0], sim.nodes[to][0]];
        if (a.startsWith('people/')) add(pay, HOW[sim.what[what]], change);
        if (b.startsWith('end/')) add(earn, Dots.visible(b, new Set()), change);
      });
      const tidy = (map, name) =>
        [...map]
          .filter(([, x]) => Math.abs(x) >= 500)
          .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
          .map(([key, x]) => el('li', {}, `${name(key)} `, el('b', {}, `${sign(x)}$${bn(x)}B`)));
      return { pay: tidy(pay, (x) => x), earn: tidy(earn, (x) => long(x)) };
    }
    /** What hospitals keep of every $100 that comes in: today, and after a change. */
    const surplus = (() => {
      const stop = (n) => sim.nodes[n][0];
      const spent = sim.money.filter(([from]) => stop(from).startsWith('provider/hospital'));
      const sum = (rows) => Dots.sum(rows.map((r) => r[3]));
      return sum(spent.filter(([, to]) => stop(to) === 'end/owners')) / sum(spent);
    })();
    function hospitalsKeep(margin) {
      const [then, now] = [surplus, margin].map((x) => Number((100 * x).toFixed(1)));
      const amount = (x) => `$${Math.abs(x).toFixed(2)}`;
      if (now === then)
        return `Hospitals would keep ${amount(now)} of every $100 that comes in for care, as today.`;
      return now < 0
        ? `Hospitals would lose ${amount(now)} for every $100 that comes in for care. Today they keep ${amount(then)}.`
        : `Hospitals would keep ${amount(now)} of every $100 that comes in for care, not ${amount(then)} as today.`;
    }
    function leverRow(p) {
      const saves = p.change < 0;
      const [left, right] = [spot(Math.max(p.change, 0)), spot(Math.min(p.change, 0))];
      const inside = el('div', { class: 'inside' });
      const row = el(
        'details',
        { class: 'lever', id: `change-${p.id}` },
        el(
          'summary',
          {},
          el('span', {}, p.label, el('small', {}, careRange(p))),
          el(
            'span',
            { class: 'track', style: `--z:${spot(0)}%` },
            el('span', { class: 'zero' }),
            el('span', {
              class: `bar ${saves ? 'down' : 'up'}`,
              style: `left:${left}%;width:${right - left}%`,
            }),
            el('span', {
              class: 'range',
              style: `left:${spot(p.high)}%;width:${spot(p.low) - spot(p.high)}%`,
            }),
            el(
              'span',
              { class: 'num', style: `left:calc(${Math.max(spot(p.low), spot(0))}% + 8px)` },
              `${saves ? '\u2212' : '+'}$${comma(Math.abs(p.change))}B`,
            ),
          ),
        ),
        inside,
      );
      row.addEventListener('toggle', () => {
        if (!row.open || inside.childElementCount) return;
        const c = changes(p);
        inside.append(
          el(
            'div',
            {},
            el('p', {}, p.plain),
            el('p', {}, careText(p)),
            el(
              'p',
              {},
              `Range: ${rangeText(p)}. The answer depends most on this assumption: ${p.driver.charAt(0).toLowerCase()}${p.driver.slice(1)}.`,
            ),
            el(
              'p',
              {},
              {
                model: 'The size of the effect comes out of the simulation.',
                imported:
                  'The size of the effect is taken from published work, not from the simulation.',
                assumed: 'The size of the effect is an assumption. Nobody has measured it well.',
              }[p.basis],
            ),
            el(
              'p',
              {},
              hospitalsKeep(p.hospitalMargin),
              p.atRisk[0] > 20
                ? ` About ${comma(p.atRisk[0])} more hospitals would lose over $5 of every $100 (${comma(p.atRisk[1])} to ${comma(p.atRisk[2])}, depending on how far they can cut costs).`
                : '',
            ),
            el(
              'button',
              { class: 'go', onclick: () => page.toTown({ policy: p.id }) },
              'See it in the town',
            ),
          ),
          el(
            'div',
            {},
            el('h3', {}, 'What households pay'),
            el(
              'ul',
              { class: 'gain', role: 'list' },
              c.pay.length ? c.pay : el('li', {}, 'Almost no change'),
            ),
            el('h3', {}, 'What others receive'),
            el(
              'ul',
              { class: 'gain', role: 'list' },
              c.earn.length ? c.earn : el('li', {}, 'Almost no change'),
            ),
          ),
        );
      });
      return row;
    }
    $('lever-list').append(
      ...Object.entries(GROUP).flatMap(([g, name]) => [
        el('h2', { id: `changes-${g}` }, name),
        ...sim.policies.filter((p) => p.group === g).map(leverRow),
      ]),
    );

    // Trust.
    const VERDICT = { match: '\u2713 match', close: '\u2248 close', miss: '\u2715 miss' };
    const show = (x, unit) =>
      unit === 'percent'
        ? `${(100 * x).toFixed(Math.abs(x) < 0.2 ? 1 : 0)}%`.replace('-', '\u2212')
        : unit === 'dollars'
          ? usd(x)
          : unit === 'billions'
            ? `$${x.toFixed(1)}B`
            : x.toFixed(2);
    const published = (c) =>
      c.low === c.high ? show(c.low, c.unit) : `${show(c.low, c.unit)} to ${show(c.high, c.unit)}`;
    $('facts').append(
      ...[
        ['match', 'match within 5%'],
        ['close', 'are within 20%'],
        ['miss', 'miss by more'],
      ].map(([v, text]) =>
        el('li', {}, el('b', {}, String(held.filter((c) => c.verdict === v).length)), text),
      ),
    );
    $('misses').append(
      ...sim.checks
        .filter((c) => c.verdict === 'miss')
        .map((c) =>
          el(
            'li',
            {},
            el('div', { class: 'name' }, c.label),
            el('div', {}, `Simulated ${show(c.model, c.unit)}, published ${published(c)}`),
            c.note ? el('p', {}, c.note) : '',
          ),
        ),
    );
    const checkTable = (id, checks) =>
      fillTable(
        id,
        checks.map((c) => {
          const source = sim.sources[c.source];
          return [
            c.label,
            { tuned: 'used to build', 'held out': 'fair test', experiment: 'trial repeated' }[
              c.kind
            ],
            show(c.model, c.unit),
            source?.url
              ? el('a', { href: source.url, title: source.title }, published(c))
              : published(c),
            VERDICT[c.verdict],
          ];
        }),
      );
    checkTable('checks', sim.checks);
    checkTable('checks-then', sim.then.checks);
    fillTable(
      'closure',
      [...sim.closure]
        .sort((a, b) => b.actual - a.actual)
        .map((r) => [r.sector, r.payer, comma(r.model), comma(r.actual)]),
    );
    $('sources').append(
      ...sources
        .sort((a, b) => a.title.localeCompare(b.title, 'en'))
        .map((s) => el('li', {}, el('a', { href: s.url }, s.title))),
    );
    fillTable(
      'links',
      [...Dots.network(sim, page.amountsToday, new Set()).links.values()]
        .sort(
          (a, b) => Dots.columnOfStop(a.from) - Dots.columnOfStop(b.from) || b.amount - a.amount,
        )
        .map((l) => [long(l.from), long(l.to), bn(l.amount)])
        .filter(([from, to]) => from !== to), // the lanes that lead past the insurers
    );
  }
  return { fill };
})();
