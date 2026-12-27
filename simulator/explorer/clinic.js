// The clinic that readers can run, and why simple care costs more than it has to.
//
// The arithmetic is the one of src/clinic.ts, repeated here so that the page can answer at once.
// The tests compare the two.
globalThis.Clinic = (() => {
  /** Cost of one quick visit by what the money is for, $. */
  function visit({ days, supplies, billing }, { who, patients, insured }) {
    const { clinician, helper, shop } = days[who];
    return {
      clinician: clinician / patients,
      helper: helper / patients,
      shop: shop / patients + supplies,
      billing: insured ? billing : 0,
    };
  }
  const total = (cost) => cost.clinician + cost.helper + cost.shop + cost.billing;

  /** The payers whose price covers a cost, to the dollar. */
  const enough = ({ prices }, cost) =>
    Object.keys(prices).filter((id) => Math.round(prices[id]) >= Math.round(cost));

  const FEWEST = 8; // patients a day: one an hour
  const DOT = 10; // $ for each dot of a price
  const COLUMNS = 26; // dots across, enough for the dearest visit

  const CLINICIAN = {
    doctor: 'Doctor',
    nurse: 'Nurse practitioner',
    assistant: 'Assistant with software',
  };
  const PAYER = {
    medicaid: 'Medicaid',
    medicare: 'Medicare',
    private: 'Private insurer',
  };

  /** Numbers in the text of the page, by name. */
  function numbers({ jobs, billing, facts }) {
    const { usd, pct } = globalThis.UI;
    const [quick] = jobs;
    const { visitCost, wellVisits, healthChecks, bloodCount, laserEyes } = facts;
    const { quickClinics, widerRoles, aiSavings, nurseTrials, nurseEmergency } = facts;
    /** Two shares as a range, the smaller one first. */
    const range = (list, unit = 1) => {
      const [a, b] = list.map((x) => Math.abs(x) * unit).sort((p, q) => p - q);
      return `${a}% to ${b}%`;
    };
    return {
      quickFull: usd(quick[1]),
      quickHalf: usd(quick[2]),
      billing: usd(billing),
      visitCost: `${usd(visitCost[0])} to ${usd(visitCost[1])}`,
      wellVisits: pct(wellVisits[0], 1),
      healthChecks: String(healthChecks[0]),
      labsFell: pct(bloodCount[0]),
      labsRose: pct(bloodCount[1]),
      laserEyes: pct(laserEyes[0]),
      randClinics: range(quickClinics),
      randRoles: range(widerRoles),
      aiSavings: range(aiSavings, 100),
      nurseTrials: String(nurseTrials[0]),
      nurseEmergency: pct(nurseEmergency[0]),
    };
  }

  function fill(page) {
    const { $, comma, dotRow, el, fillTable, INK, pct, pebbles, policyRow, sim, tabs, usd } =
      globalThis.UI;
    const { clinic } = sim;
    const { facts, prices, slots } = clinic;
    const chosen = { who: 'nurse', insured: true, patients: clinic.usual };

    // ---------- The clinic ----------

    const SKIN = ['#f3d6bc', '#e2b78f', '#c99468', '#9c6a46', '#734a33'];
    const figure = (color, k) =>
      el('i', { class: 'figure', style: `--c:${color};--s:${SKIN[(3 * k + 1) % SKIN.length]}` });
    const dots = (n, color, kind = '') =>
      Array.from({ length: n }, () => el('i', { class: kind, style: `--c:${color}` }));

    /** Which quarter hours fill first, spread over the day. More patients only add to them. */
    const spread = Array.from({ length: slots }, (_, k) => k).sort(
      (a, b) => ((a * 0.618034) % 1) - ((b * 0.618034) % 1),
    );
    const hours = slots / 4;
    const book = Array.from({ length: slots }, () => el('i', { class: 'slot' }));
    $('clinic-book').append(
      ...Array.from({ length: hours }, (_, h) =>
        el('div', {}, el('span', {}, String(((h + 8) % 12) + 1)), book.slice(4 * h, 4 * h + 4)),
      ),
    );

    const PARTS = [
      ['clinician', INK.work],
      ['helper', '#e8d38a'],
      ['shop', '#8fd3ff'],
      ['billing', '#ffffff', 'sheet'],
    ];
    const NAMES = { helper: 'Medical assistant', shop: 'Shop and supplies', billing: 'Billing' };

    /** What the reader's clinic earns, in a sentence or two. */
    function verdict(cost) {
      const { insured, patients } = chosen;
      if (!insured)
        return cost > prices.private
          ? `The clinic would have to charge ${usd(cost)} in cash. That is more than private insurers pay doctors for an average visit.`
          : `A patient who pays ${usd(cost)} in cash covers the cost. Private insurers pay doctors ${usd(prices.private)} for an average visit.`;
      const year = (prices.private - cost) * patients * clinic.daysOpen;
      const round = 1000 * Math.round(Math.abs(year) / 1000);
      const most = `the clinic would ${year < 0 ? 'lose' : 'make'} ${usd(round)} a year`;
      const say = [
        `At those prices no insurer would pay enough. Even with only privately insured patients, ${most}.`,
        `At those prices only private insurers would pay enough. With nobody but their patients, ${most}.`,
        `At those prices Medicare and private insurers would pay enough. Medicaid would not. With only privately insured patients, ${most}.`,
        `At those prices every insurer would pay enough, and none of them pays less because the visit got cheaper. With only privately insured patients, ${most}.`,
      ];
      return say[enough(clinic, cost).length];
    }

    function show() {
      const { who, patients } = chosen;
      const parts = visit(clinic, chosen);
      const cost = total(parts);

      const taken = new Set(spread.slice(0, patients));
      book.forEach((slot, k) => slot.replaceChildren(taken.has(k) ? figure(INK.patients, k) : ''));
      const slider = $('clinic-patients');
      slider.value = String(patients);
      slider.setAttribute('aria-valuetext', `${patients} patients a day`);
      $('clinic-count').textContent = `${patients} patients a day`;
      $('clinic-staff').replaceChildren(
        ...(who === 'assistant' ? [0] : [0, 1]).map((k) => figure(PARTS[k][1], k + 1)),
      );
      const pay = `earns about ${usd(100 * Math.round(clinic.pay[who] / 100))} a year`;
      $('clinic-team').textContent = {
        doctor: `A family doctor ${pay}. A medical assistant helps.`,
        nurse: `A nurse practitioner ${pay}. A medical assistant helps.`,
        assistant: `An assistant ${pay}. Software does the examining and a nurse practitioner is on call. The law does not allow this today.`,
      }[who];

      $('clinic-cost').textContent = usd(cost);
      // Rounded along the way, so that the dots add up to the whole cost.
      let sofar = 0;
      $('clinic-line').replaceChildren(
        ...PARTS.flatMap(([id, color, kind]) => {
          const before = Math.round(sofar / DOT);
          sofar += parts[id];
          return dots(Math.round(sofar / DOT) - before, color, kind);
        }),
      );
      $('clinic-parts').replaceChildren(
        ...PARTS.filter(([id]) => parts[id] > 0).map(([id, color, kind = '']) =>
          el(
            'li',
            {},
            el('i', { class: kind, style: `--c:${color}` }),
            id === 'clinician' ? CLINICIAN[who] : NAMES[id],
            el('b', {}, usd(parts[id])),
          ),
        ),
      );
      const pays = enough(clinic, cost);
      $('clinic-prices').style.setProperty('--cost', `${(100 * cost) / (DOT * COLUMNS)}%`);
      for (const node of $('clinic-prices').children)
        node.classList.toggle('short', !pays.includes(node.dataset.payer));
      $('clinic-verdict').textContent = verdict(cost);
    }

    $('clinic-prices').append(
      ...Object.entries(prices).map(([id, price]) =>
        el(
          'li',
          { 'data-payer': id },
          el('span', {}, el('span', {}, PAYER[id]), el('b', {}, usd(price))),
          el('div', { class: 'line' }, dots(Math.round(price / DOT), INK.money)),
        ),
      ),
    );
    const [typical, needed] = facts.patientsAnHour.map((x) => Math.round(x * hours));
    $('clinic-typical').textContent =
      `A typical quick clinic had about ${typical} a day in 2010. It needs about ${needed} to pay its way.`;
    tabs($('clinic-who'), (who) => {
      chosen.who = who;
      show();
    });
    tabs($('clinic-pay'), (how) => {
      chosen.insured = how === 'insurance';
      show();
    });
    Object.assign($('clinic-patients'), { min: FEWEST, max: slots });
    $('clinic-patients').addEventListener('input', (event) => {
      chosen.patients = Number(event.target.value);
      show();
    });
    show();
    fillTable(
      'clinic-jobs',
      clinic.jobs.map(([label, full, half]) => [label, usd(full), usd(half)]),
    );

    // ---------- Two places ----------

    const PLACES = [
      ['Bladder infection: doctor\u2019s office or emergency room', facts.bladder.slice(1)],
      ['Blood test: independent lab or hospital', facts.bloodTest],
      ['Wrist operation: small procedure room or operating room', facts.wrist],
      ['X-ray: doctor\u2019s office or hospital', facts.xray],
      ['MRI of the leg: imaging center or hospital', facts.legScan],
    ];
    const most = Math.max(...PLACES.map(([, [a, b]]) => b / a));
    $('clinic-places').append(
      ...PLACES.map(([label, [cheap, dear]]) =>
        el(
          'li',
          { style: `--w:${(100 * dear) / cheap / most}%;--cost:${100 / most}%` },
          el(
            'span',
            {},
            el('span', {}, label),
            el('b', { class: 'both' }, `${usd(cheap)} or ${usd(dear)}`),
          ),
          el('div', { class: 'meter' }),
        ),
      ),
    );

    // ---------- Reasons ----------

    /** Filled dots, and hollow ones after or before them. */
    const filled = (n, hollow, { kind, first } = {}) => {
      const row = pebbles(n, kind);
      const others = Array.from({ length: Math.round(hollow) }, () => el('span', { class: 'no' }));
      if (first) row.prepend(...others);
      else row.append(...others);
      return row;
    };
    const [left, before] = facts.clinicsLeft;
    const [cheapEarns, dearEarns] = facts.wristEarns;
    const [opsBefore, opsAfter] = facts.gallbladderCount.map((x) => Math.round(10 * x));
    const [eachOne, all] = facts.gallbladder;
    const extra = Math.round(100 * facts.clinicExtra[0]);
    const [states] = facts.nurseStates;
    $('clinic-reasons').append(
      dotRow(
        'Few pick the cheaper place',
        'On the way to an MRI of the leg, people pass cheaper places. Their doctor names the place, and insurance pays most of the bill.',
        `${facts.cheaperPassed[0]} cheaper places`,
        'passed on the way',
        filled(1, facts.cheaperPassed[0], { kind: 'big', first: true }),
      ),
      dotRow(
        'The cheap way earns less',
        `At one Midwestern hospital group, freeing a pinched nerve in the wrist cost ${usd(facts.wrist[1])} in an operating room and ${usd(facts.wrist[0])} in a small procedure room. It kept about ${Math.round(dearEarns / cheapEarns)} times as much when it did it the dear way.`,
        `${usd(dearEarns)} or ${usd(cheapEarns)}`,
        'left after costs, $50 a dot',
        el('div', {}, pebbles(dearEarns / 50), pebbles(cheapEarns / 50)),
      ),
      dotRow(
        'Easy care brings more patients',
        `Most visits to quick clinics are by people who would otherwise have stayed at home. For visits by phone or video it is ${pct(facts.phoneExtra[0])}.`,
        `${extra} of 100 visits`,
        'are extra',
        filled(extra, 100 - extra),
      ),
      dotRow(
        'Empty chairs cost money',
        `In 2010 a typical clinic was about half as busy as it had to be. There are ${pct(1 - left / before)} fewer clinics now than in 2023, and Walmart has given up all ${facts.walmart[0]} of its health centers.`,
        `${comma(left)} of ${comma(before)}`,
        'quick clinics are left, 50 a dot',
        filled(left / 50, (before - left) / 50),
      ),
      dotRow(
        'Rules keep cheaper staff out',
        `Where the rules are stricter, a check-up for a child costs ${pct(facts.rulesPrice[0])} to ${pct(facts.rulesPrice[1])} more.`,
        `${states} of 50 states`,
        'let nurse practitioners work without a doctor',
        filled(states, 50 - states),
      ),
      dotRow(
        'New tools are used to do more',
        `At one health plan, keyhole surgery made each gallbladder operation ${pct(eachOne)} cheaper. So many more people had one that the plan spent ${pct(all)} more on them. At one hospital group, doctors whose notes were written by AI billed ${pct(facts.notesBilled[0], 1)} more.`,
        `${opsBefore} to ${opsAfter} operations`,
        'per 10,000 members, 1988 to 1992',
        el('div', {}, pebbles(opsBefore), pebbles(opsAfter)),
      ),
    );

    // ---------- What it could save ----------

    $('clinic-rows').append(
      policyRow(
        'quick-clinics',
        'A quick clinic in every drugstore',
        'Each visit is a third cheaper, but more than half of the visits are extra. That is why the total does not fall.',
      ),
      policyRow(
        'wider-roles',
        'Nurses and pharmacists take over a quarter of doctors\u2019 visits',
        'They get 85% of a doctor\u2019s fee.',
      ),
      policyRow(
        'simple-at-cost',
        'All simple care at what it has to cost',
        'The most there is to save. About nine tenths of it comes from tests, scans and small operations, not from visits.',
      ),
      policyRow(
        'shop-around',
        'For comparison: let patients shop',
        'Private plans pay one set price for scans, lab tests and planned procedures, wherever they are done.',
      ),
    );
    $('clinic-town').addEventListener('click', () => {
      page.show('town');
      page.setPolicy('quick-clinics');
      $('map').scrollIntoView();
    });
  }

  return { enough, fill, numbers, total, visit };
})();
