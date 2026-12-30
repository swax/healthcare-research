// What care is made of: a price taken apart, a patient's day in the hospital, what the health
// dollar is for, and what the same care could do without. The numbers come from src/basics.ts.
globalThis.Basics = (() => {
  /** The first three are the care itself. The rest of a price is on top of it. */
  const CARE = ['hands', 'things', 'room'];
  const care = (service) => CARE.reduce((sum, id) => sum + service.parts[id], 0);
  const total = (list) => list.reduce((sum, x) => sum + x, 0);

  /** Hours of paid work for one patient and one day, by what they go to. */
  function places({ day, workdays, purposes, savings, notNeeded }, lean) {
    const onRecords = Object.fromEntries(workdays.map((w) => [w.id, w.onRecords]));
    onRecords.physicians = onRecords.hospitalDoctors;
    const out = { patient: 0, records: 0, ward: 0, office: 0, support: 0 };
    for (const { kind, paid, withPatient } of day.hours) {
      if (kind === 'admin') out.office += paid;
      else if (kind === 'otherStaff') out.support += paid;
      else {
        const records = paid * onRecords[kind];
        out.patient += withPatient;
        out.records += records;
        out.ward += paid - withPatient - records;
      }
    }
    if (!lean) return out;
    const { from } = savings.find((s) => s.id === 'lean-offices');
    const offices = purposes.find((p) => p.id === 'offices').amount;
    out.records *= 1 - notNeeded;
    out.office *= 1 - from.office / offices;
    return out;
  }

  const GROUPS = [
    ['The care itself', CARE],
    ['Paper', ['records', 'offices', 'insurers']],
    ['Everything else', ['beside', 'sellers', 'bought', 'support', 'kept', 'public']],
  ];
  /** What $100 of health spending is for, in whole dollars that add up at every level. */
  function dollar(purposes) {
    const { ofHundred } = globalThis.Dots;
    const amount = Object.fromEntries(purposes.map((p) => [p.id, p.amount]));
    const sums = ofHundred(GROUPS.map(([, ids]) => total(ids.map((id) => amount[id]))));
    return GROUPS.map(([name, ids], g) => {
      const parts = ofHundred(
        ids.map((id) => amount[id]),
        sums[g],
      );
      return { name, sum: sums[g], parts: ids.map((id, k) => [id, parts[k]]) };
    });
  }

  /** What a saving consists of: work, things, or buildings and services bought from others. */
  function madeOf({ from }) {
    const { suppliers = 0, buildings = 0, untraced = 0, ...work } = from;
    return [total(Object.values(work)), suppliers, buildings + untraced].map((x) => x / 1e9);
  }

  /** Numbers in the text of the page, by name. */
  function numbers({ basics, policies }) {
    const { comma, pct } = globalThis.UI;
    const { facts, savings } = basics;
    const lean = savings.find((s) => s.id === 'lean');
    const [, minutes, , billed] = facts.aiNotes;
    const [longer, quicker] = facts.noteRules;
    const [scanner] = basics.paces;
    const [itself, paper] = dollar(basics.purposes);
    return {
      careOfHundred: `$${itself.sum}`,
      paperOfHundred: `$${paper.sum}`,
      scannerYear: `$${comma(Math.round((scanner.scans * scanner.each) / 1e4) * 1e4)}`,
      leanSaved: `$${comma(lean.saved / 1e9)} billion`,
      leanPaid: `$${comma(-policies.find((p) => p.id === 'lean').change)} billion`,
      leanJobs: `${(lean.jobs / 1e6).toFixed(1)} million`,
      notesMinutes: String(Math.round(minutes)),
      notesBilled: `$${billed}`,
      notesQuicker: pct(quicker),
      notesLonger: pct(longer),
      workGrew: pct(facts.hospitalOutput[0], 1),
    };
  }

  function fill(page) {
    const { $, comma, dotRow, el, INK, meters, ofHundred, pct, policyRow, sim, tabs, usd } =
      globalThis.UI;
    const { basics } = sim;
    const { facts, names, rooms, savings, services } = basics;
    const money = (x) => (x < 10 && x > 0 ? `$${x.toFixed(2)}` : usd(x));
    const find = (id) => services.find((s) => s.id === id);

    /** One dot of a kind: filled if it is care, hollow if it comes on top. */
    const KIND = {
      hands: ['', INK.work],
      things: ['', 'var(--sky)'],
      room: ['sheet', '#ffffff'],
      around: ['hollow', INK.work],
      sellers: ['hollow', 'var(--sky)'],
      rest: ['hollow', 'var(--soft)'],
      beyond: ['hollow', INK.money],
    };
    const dot = (id) => el('i', { class: KIND[id][0], style: `--c:${KIND[id][1]}` });
    const dots = (n, id) => Array.from({ length: Math.round(n) }, () => dot(id));
    const row = (n, id) => el('div', { class: 'spots', 'aria-hidden': 'true' }, dots(n, id));

    // ---------- A price taken apart ----------

    const dear = (s) => Math.round(s.price / s.medicare);
    /** What stands out about each service. */
    const SAY = {
      visit: () =>
        'Before and after the visit the doctor works on it for about as long again, mostly on records. What Medicare pays covers the people, the things and the room. Nothing is left for billing and the front desk.',
      bloodTest: (s) =>
        `Independent labs compete for this test, and the price stays close to the care. A hospital gets ${usd(s.inHospital)} for the same test.`,
      xray: (s) =>
        `Only a gown is used up, and the machine costs little. A hospital gets about ${usd(s.inHospital)} for an X-ray or a similar picture.`,
      mri: (s) =>
        `The scanner is ${pct(s.parts.room / care(s))} of the care itself, and it costs the same when nobody is in it. In France each one makes about three times as many scans a year. At the American pace, what Medicare pays does not even cover the care itself.`,
      cataract: () =>
        'This is the most common operation in surgery centers, where patients go home the same day. The price is the same as the middle price in seven other countries.',
      knee: () =>
        'Private plans pay almost twice what Medicare pays for the same operation. The middle price in eight other countries is less than half of theirs.',
      birth: () =>
        'Nurses spend the most time by far. The middle price in six other countries is less than a third of the American one. Medicare covers few births, so its price here is an estimate.',
      dialysis: (s) =>
        `Two companies run three quarters of all dialysis centers. At one of them, private plans pay about ${dear(s)} times what public programs pay. The private price here is worked out from its accounts.`,
      semaglutide: () =>
        'It can be made for less than $5 a month. The research behind it is not in that number. Insurers get part of the price back from the maker, and how much is secret.',
    };
    /** Where the minutes come from. */
    const FROM = {
      visit:
        'The doctor was timed in 982 visits. The assistant, the room and the supplies are from the list behind Medicare\u2019s fees.',
      bloodTest: 'Whoever draws the blood was timed with 165 patients.',
      xray: 'Timed in a study of leg X-rays. The list behind Medicare\u2019s fees counts three times as long to read the picture.',
      mri: 'The technologist and the scanner are from the list behind Medicare\u2019s fees. The radiologist is not: by the clock, reading a scan took less than half of what the list counts.',
      cataract:
        'Timed in 13,904 operations. The surgeon\u2019s work before and after it and the later visits are from the list behind Medicare\u2019s fees, but only the visits that take place.',
      knee: 'Everybody but the surgeon was timed in 1,795 operations. The surgeon is from the list behind Medicare\u2019s fees. Two days on the ward are included.',
      birth:
        'The nurse is from 23 births in Australia, the obstetrician from the list behind Medicare\u2019s fees. Two days on the ward are included.',
      dialysis:
        'No study was found, so this is judgement: one technician for four patients and one nurse for twelve.',
      semaglutide: 'The pharmacist\u2019s few minutes are left out.',
    };
    const clock = (minutes) => {
      if (minutes >= 90) return `${(minutes / 60).toFixed(1)} hours`;
      const x = minutes < 10 && minutes % 1 ? minutes.toFixed(1) : String(Math.round(minutes));
      return `${x} ${x === '1' ? 'minute' : 'minutes'}`;
    };
    const used = (x, unit) =>
      unit === 'minutes' ? clock(x) : `${x} ${x === 1 ? unit.replace(/s$/, '') : unit}`;
    const line = (name, more, amount, ...rest) =>
      el(
        'div',
        { class: 'price' },
        el('span', {}, name, ' ', el('small', {}, more)),
        el('b', {}, amount),
        ...rest,
      );

    function show(id) {
      const s = find(id);
      const itself = care(s);
      const parts = Object.keys(KIND).filter((k) => s.parts[k] > 0);
      $('made-what').textContent = s.label;
      $('made-price').textContent = money(s.price);
      const counts = ofHundred(parts.map((k) => s.parts[k]));
      $('made-line').replaceChildren(...parts.flatMap((k, j) => dots(counts[j], k)));
      const nameOf = (k) => (k === 'rest' && !s.medicare ? 'Everything else' : names.parts[k]);
      $('made-parts').replaceChildren(
        ...parts.map((k) => el('li', {}, dot(k), nameOf(k), el('b', {}, money(s.parts[k])))),
      );
      const share = itself / s.price;
      $('made-say').replaceChildren(
        el(
          'b',
          {},
          `The care itself takes ${money(itself)}, or ${pct(share, share < 0.01 ? 1 : 0)} of the price.`,
        ),
        ` ${SAY[id](s)}`,
      );

      const time = total(s.people.map(([, hands, around]) => hands + around));
      const each = time > 120 ? 10 : 1;
      $('made-takes').replaceChildren(
        ...s.people.map(([role, hands, around, dollars]) =>
          line(
            names.roles[role],
            around ? `${clock(hands)}, and ${clock(around)} around it` : clock(hands),
            money((hands + around) * dollars),
            el(
              'div',
              { class: 'spots', 'aria-hidden': 'true' },
              dots(hands / each, 'hands'),
              dots(around / each, 'around'),
            ),
          ),
        ),
        ...s.things.map(([what, paid, made]) =>
          line(
            what.charAt(0).toUpperCase() + what.slice(1),
            `sold for ${money(paid)}, made for`,
            money(made),
          ),
        ),
        ...s.rooms.map(([kind, x, dollars]) =>
          line(rooms[kind][0], used(x, rooms[kind][1]), money(dollars)),
        ),
      );
      const beside = s.parts.around
        ? ' Filled is with the patient or on the picture. Hollow is around it: getting ready, records, calls and, on a ward, the rest of the shift.'
        : '';
      $('made-each').textContent = time
        ? `Each dot is ${each === 1 ? 'one minute' : 'ten minutes'} of somebody\u2019s work. The amounts include benefits.${beside}`
        : '';
      $('made-from').textContent = FROM[id];

      $('made-others').replaceChildren();
      meters(
        'made-others',
        itself,
        [
          [s.id === 'semaglutide' ? 'Medicare, from January 2027' : 'Medicare', s.medicare],
          ['Private insurers in other countries, middle price', s.abroad],
          ['Private plans here', s.price, true],
          ['Private plans here, at a hospital', s.inHospital],
        ]
          .filter(([, x]) => x)
          .map(([name, x, hot]) => [name, x, money(x), hot]),
      );
    }
    tabs($('made-pick'), show);
    show('knee');
    meters(
      'made-shares',
      1,
      services
        .map((s) => [s.label, care(s) / s.price])
        .sort((a, b) => b[1] - a[1])
        .map(([name, share]) => [name, share, pct(share, share < 0.01 ? 1 : 0), false, 1]),
    );

    // One dot is 100 scans that a scanner makes in a year.
    $('made-scanner').append(
      ...basics.paces
        .filter((x) => x.id !== 'us2012')
        .map((x) =>
          dotRow(
            names.paces[x.id],
            '',
            `${usd(x.each)} a scan`,
            `${comma(Math.round(x.scans / 100) * 100)} scans a year`,
            row(x.scans / 100, 'things'),
          ),
        ),
    );

    // ---------- A day in the hospital ----------

    const SKIN = ['#f3d6bc', '#e2b78f', '#c99468', '#9c6a46', '#734a33'];
    const figure = (k, gone) =>
      el('i', {
        class: gone ? 'figure gone' : 'figure',
        style: `--c:${INK.work};--s:${SKIN[(3 * k + 1) % SKIN.length]}`,
      });
    const WARDS = {
      patient: ['With the patient', ''],
      records: ['At the computer', 'Records, orders, test results'],
      ward: [
        'Elsewhere on the ward',
        'Talking with colleagues, preparing medicine, walking, waiting, breaks',
      ],
      office: ['In the office', 'Billing, scheduling, management'],
      support: ['Behind the scenes', 'Cleaning, kitchen, repairs, security'],
    };
    /** The same hours by who works them, which is all that is known about other countries. */
    const TEAMS = {
      doctors: ['Doctors', 'Those the hospital employs'],
      nurses: ['Nurses and aides', ''],
      treating: ['Others who treat', 'Laboratory, scans, therapy, operating rooms'],
      offices: WARDS.office,
      otherStaff: WARDS.support,
    };
    const whole = (hours) => {
      const figures = ofHundred(Object.values(hours), Math.round(total(Object.values(hours))));
      return Object.fromEntries(Object.keys(hours).map((id, k) => [id, figures[k]]));
    };
    const { stay, work } = sim.germany;
    const [american, german] = [0, 1].map((side) =>
      whole(Object.fromEntries(Object.entries(work.hours).map(([id, x]) => [id, x[side]]))),
    );
    const today = whole(places(basics));
    const lean = whole(places(basics, true));
    function dayOf(how) {
      const abroad = how === 'germany';
      const [before, now] = abroad ? [american, german] : [today, how === 'lean' ? lean : today];
      let k = 0;
      $('made-day').replaceChildren(
        ...Object.entries(abroad ? TEAMS : WARDS).map(([id, [name, what]]) =>
          el(
            'div',
            { class: 'ward-room', style: `--n:${Math.max(before[id], now[id])}` },
            el('b', {}, `${now[id]} ${now[id] === 1 ? 'hour' : 'hours'}`),
            el('span', {}, name),
            el(
              'div',
              { class: 'people', 'aria-hidden': 'true' },
              id === 'patient' ? el('i', { class: 'bed' }) : '',
              Array.from({ length: Math.max(before[id], now[id]) }, (_, j) =>
                figure(k++, j >= now[id]),
              ),
            ),
            el('small', {}, what),
          ),
        ),
      );
      const [most, after] = [before, now].map((x) => total(Object.values(x)));
      $('made-day-say').textContent = {
        now: `The hospital pays for ${most} hours, and ${now.patient} of them are with the patient.`,
        lean: `With records as short as in other countries and offices as lean as in the Netherlands it would be ${after} hours instead of ${most}. Most of the day would still go to something else.`,
        germany: `A German hospital pays for ${after} hours a day, about half as many. Dashed figures are the hours that only an American one pays for. Patients stay longer in Germany, ${stay.days[1].toFixed(1)} days instead of ${stay.days[0].toFixed(1)}, so a whole stay takes ${comma(work.stay[1])} hours there and ${comma(work.stay[0])} here. More hands are not only waste: they also mean fewer patients for each nurse.`,
      }[how];
    }
    tabs($('made-day-pick'), dayOf);
    dayOf('now');

    // ---------- $100 ----------

    const OWN = { hands: 'hands', things: 'things', room: 'room' };
    const SHORT = {
      ...names.purposes,
      bought: 'Services bought from other firms, and costs that cannot be traced',
    };
    $('made-dollar').append(
      ...dollar(basics.purposes).map(({ name, sum, parts }) =>
        el(
          'div',
          {},
          el('h3', {}, `${name}: $${sum}`),
          ...parts.map(([id, x]) => line(SHORT[id], '', `$${x}`, row(x, OWN[id] ?? 'rest'))),
        ),
      ),
    );

    // ---------- What could go ----------

    const [here, elsewhere] = facts.recordsAbroad;
    const office = basics.workdays.find((w) => w.id === 'officeDoctors');
    const freed = Math.round(480 * office.onRecords * basics.notNeeded);
    const [before, after] = facts.stentTender;
    const [shorter, part] = facts.surgeryTime;
    const paid = (id) => -sim.policies.find((p) => p.id === id).change;
    const way = (id, name, note) => {
      const s = savings.find((x) => x.id === id);
      const [work, things, others] = madeOf(s);
      const billions = (x) => comma(x / 1e9);
      return dotRow(
        el('a', { href: `#change-${id}` }, name),
        note,
        `$${billions(s.saved)}B`,
        `likely $${billions(s.low)} to $${billions(s.high)} billion`,
        el(
          'div',
          {},
          el(
            'div',
            { class: 'spots', 'aria-hidden': 'true' },
            dots(work, 'hands'),
            dots(things, 'things'),
            dots(others, 'room'),
          ),
          el('small', {}, `$${comma(paid(id))} billion of it would reach whoever pays.`),
        ),
      );
    };
    $('made-ways').append(
      way(
        'short-records',
        'Records as short as in other countries',
        `Doctors and nurses in American offices spend ${pct(here / elsewhere - 1)} more time in the electronic record than those in other countries, with the same software. For office doctors it is almost half of the working day. Each would gain ${freed} minutes a day.`,
      ),
      way(
        'lean-offices',
        'Offices as lean as in the Netherlands',
        'Dutch hospitals also deal with private insurers that compete. They spend 20% of their costs on administration, against 25% here.',
      ),
      way(
        'fuller-beds',
        'Fuller hospitals',
        'Only 65 of 100 beds are in use, but the building and much of the staff cost the same. This is what 80 would save. It also leaves buyers fewer hospitals to choose from.',
      ),
      way(
        'better-buying',
        'Every provider buys supplies as cheaply as the best quarter',
        `What a hospital pays for an item is typically ${pct(facts.sameItem[0])} above or below the average for the same item. When makers had to bid for the business of all of China, a heart stent went from ${comma(before)} to ${comma(after)} yuan.`,
      ),
      way(
        'focused-surgery',
        'Day surgery in places that do nothing else',
        `An operation takes ${Math.round(shorter)} minutes less in a surgery center, ${pct(part)} of the time.`,
      ),
      way(
        'lean',
        'All five at once',
        'Each one saves on what the others have left, so together they save a little less than their sum.',
      ),
    );

    const passed = pct(facts.whoGains[1]);
    $('made-payers').append(
      policyRow(
        'lean',
        'Prices form as they do today, and they do not follow a hospital\u2019s own costs. So most of the saving stays with hospitals and doctors.',
      ),
      policyRow(
        'working-market',
        'No dominant hospital systems, public prices, patients who shop, insurers who bargain hard, and more. None of it sets a price. Hospitals and doctors work as they do today.',
      ),
      policyRow(
        'lean-market',
        `Both together. This lets ${passed} of what hospitals and doctors save reach whoever pays. That is what members of private Medicare plans get of an extra dollar where competition is strongest. Nobody has measured it for hospitals.`,
      ),
    );
    $('made-town').addEventListener('click', () => page.toTown({ policy: 'lean' }));
  }

  return { care, dollar, fill, madeOf, numbers, places };
})();
