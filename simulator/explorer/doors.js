// What if any plan worked at any hospital? Three hospitals and ten patients show who can say no to a
// price. The three and their prices are an example. It has to point the same way as the simulation,
// which says what each way would do to the country.
globalThis.Doors = (() => {
  /** What the three ask today for the same stay, planned or not, $. */
  const ASKED = [45000, 30000, 20000];
  /** What a plan pays for it if it pays the same everywhere. That is the usual price. */
  const AMOUNT = 30000;
  /** All of them ask for a third more once nobody minds. */
  const MORE = [60000, 40000, 27000];
  /** They ask for less if most patients walk past the famous one, and that one gives in the most. */
  const LESS = [35000, 26000, 18000];
  /** With one price for everybody it gives in less, and the cheapest asks for a little more. */
  const SAME = [40000, 29000, 21000];
  /**
   * Who says no. `price` is for a stay that can be planned, `urgent` for one after an ambulance ride,
   * and `go` is where the eight patients go who can choose.
   */
  const WAYS = {
    insurer: { price: ASKED, urgent: ASKED, go: [0, 5, 3] },
    nobody: { price: MORE, urgent: MORE, go: [2, 4, 2] },
    you: { price: LESS, urgent: MORE, go: [1, 2, 5] },
    rule: { price: LESS, urgent: [AMOUNT, AMOUNT, AMOUNT], go: [1, 2, 5] },
    same: { price: SAME, urgent: SAME, go: [1, 3, 4] },
  };
  /** Two more come in an ambulance, and go where it takes them. */
  const AMBULANCES = [1, 0, 1];

  /** What the ten stays cost in all, $. */
  const total = ({ go, price, urgent }) =>
    price.reduce((s, x, h) => s + go[h] * x + AMBULANCES[h] * urgent[h], 0);

  /** Numbers in the text of the page, by name. */
  function numbers(open) {
    const { facts, families, free, hospitals, kept, onePrice, stay, steps, travel } = open;
    const { pct, usd, words } = globalThis.UI;
    const costs = (list, id) => list.find((x) => x.id === id).change;
    const oneCosts = costs(onePrice.versions, 'onePrice');
    /** To the nearest hundred dollars. */
    const about = (x) => usd(100 * Math.round(x / 100));
    const old = free.ages.at(-1);
    const [poor, near] = families.workers;
    const count = poor.families + near.families;
    const low = (poor.change.need * poor.families + near.change.need * near.families) / count;
    const [rise, , slow] = facts.hospitalRise;
    const [apart, same] = onePrice.paid.planned;
    return {
      leaveOut: pct(facts.leaveOut[0]),
      anyBillThen: pct(facts.paidAnyBill[0]),
      riseThen: pct(rise, 1),
      riseSlow: pct(slow, 1),
      anyBillCosts: words(costs(steps, 'bills') / 1e6),
      travelSaves: words(travel.saved / 1e6),
      apartFall: pct(1 - apart),
      sameFall: pct(1 - same),
      sameOverNone: words((oneCosts - costs(steps, 'amount')) / 1e6),
      sameOverLimit: words((oneCosts - costs(steps, 'rule')) / 1e6),
      cheapGain: pct(hospitals[0].income),
      famousLose: pct(hospitals.at(-1).income),
      insurersLose: words((kept[0] - kept[1]) / 1e6),
      lowSave: about(-low),
      topPay: about(families.workers.at(-1).change.need),
      owedOnTop: about(stay.owed),
      illAndOld: about(old.ill.cost),
      tooDear: String(Math.round(free.fifth / 1e6)),
      refusedStates: String(facts.refused[1]),
    };
  }

  function fill(page) {
    const { Scene, UI } = globalThis;
    const { $, calm, careRange, comma, dotRow, el, INK, meters, pct, pebbles } = UI;
    const { rangeText, sign, sim, tabs, usd, words } = UI;
    const { more, onePrice, steps } = sim.open;
    const all = [...steps, ...more, ...onePrice.versions];
    const found = Object.fromEntries(all.map((x) => [x.id, x]));
    const inBillions = ({ high, low }) => rangeText({ high: high / 1e9, low: low / 1e9 });

    // ---------- Three hospitals ----------

    /** The solid parts of each: [x0, y0, x1, y1, height]. More money, more building. */
    const PLANS = [
      [
        [0, 0, 1.5, 3.1, 2.5],
        [1.6, 0.5, 3.4, 3.1, 4.3],
        [3.4, 1.1, 4.5, 3.1, 1.9],
      ],
      [
        [0, 0, 1.4, 2.9, 1.5],
        [1.5, 0.5, 3.2, 2.9, 2.7],
        [3.2, 1, 4.2, 2.9, 1.2],
      ],
      [
        [0.2, 0.2, 1.4, 2.7, 0.8],
        [1.5, 0.5, 3, 2.7, 1.6],
        [3, 1, 3.9, 2.7, 0.7],
      ],
    ];
    const doors = PLANS.map((plan) => {
      const canvas = el('canvas');
      const parts = { ask: el('b'), note: el('small'), van: el('small') };
      const { ask, note, van } = parts;
      return { canvas, plan, ...parts, box: el('div', {}, canvas, ask, note, van) };
    });
    function paint({ canvas, plan }, h) {
      const [wide, high] = [canvas.clientWidth, canvas.clientHeight];
      if (!wide || !high) return;
      const scale = globalThis.devicePixelRatio || 1;
      canvas.width = wide * scale;
      canvas.height = high * scale;
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      const a = Math.min(wide / 9.2, high / 8.2);
      // The front corner of the lawn touches the lower edge.
      const [left, top] = [wide / 2 - 0.6 * a, high - 4.7 * a];
      const van = AMBULANCES[h] ? [2.3, 3.6] : null;
      const at = (x, y, z = 0) => [left + (x - y) * a, top + ((x + y) * a) / 2 - z * a];
      Scene.paintAlone(ctx, { a, at }, 'provider/hospital', plan, [-0.4, -0.4, 5, 4], van);
    }

    const SKIN = ['#f3d6bc', '#e2b78f', '#c99468', '#9c6a46', '#734a33'];
    const eight = Array.from({ length: 8 }, (_, k) =>
      el('i', {
        class: 'figure',
        style: `--c:${INK.patients};--s:${SKIN[(3 * k + 1) % SKIN.length]}`,
      }),
    );
    const scene = $('doors-scene');
    scene.append(...doors.map((x) => x.box), ...eight);
    if (!calm) scene.classList.add('moves');
    const look = new ResizeObserver(() => doors.forEach(paint));
    look.observe(scene);

    /** What a patient pays or keeps beside the usual share of the bill. */
    const beside = (price) =>
      price > AMOUNT
        ? `you add ${usd(price - AMOUNT)}`
        : price < AMOUNT
          ? `you keep ${usd(AMOUNT - price)}`
          : 'your plan pays all';
    const NOTES = {
      insurer: () => ['not in your plan', 'in your plan', 'in your plan'],
      nobody: () => doors.map(() => 'your plan pays all'),
      you: ({ price }) => price.map(beside),
      rule: ({ price }) => price.map(beside),
      same: ({ price }) => price.map(beside),
    };
    const added = (price) => `you add ${price > AMOUNT ? usd(price - AMOUNT) : 'nothing'}`;
    const VANS = {
      insurer: () => ['an arbitrator decides', 'your plan pays'],
      nobody: () => ['your plan pays', 'your plan pays'],
      you: ({ urgent }) => [added(urgent[0]), added(urgent[2])],
      rule: ({ urgent }) => [added(urgent[0]), added(urgent[2])],
      same: () => ['your plan pays', 'your plan pays'],
    };
    const SAY = {
      insurer:
        'That is how most plans work today. Yours has left out the famous hospital, because it asks for too much. The other two know that they could be next. Only after an emergency does your plan have to pay the famous one too, and an arbitrator decides how much.',
      nobody:
        'You pay the same anywhere, so more patients go to the famous one. No hospital loses a patient by asking for more, so all three do.',
      you: `Your plan pays ${usd(AMOUNT)} for this stay, wherever you go. You add what is above that, and keep what is below. So most patients walk past the famous hospital, and all three ask for less. But if an ambulance takes you to the famous one, you have to add ${usd(MORE[0] - AMOUNT)}.`,
      rule: 'The same, but after an emergency no hospital may charge more than the usual price in the state. That takes a law, because nobody in an ambulance can walk past a hospital.',
      same: 'Each hospital asks everybody the same, also after an emergency, and no office sets the price. So patients who compare protect those who cannot. But because some patients cannot leave, it pays to ask for more, and prices hardly fall.',
    };
    function show(id) {
      const way = WAYS[id];
      const { go, price } = way;
      const [first, last] = VANS[id](way);
      doors.forEach(({ ask, box, note, van }, h) => {
        ask.textContent = usd(price[h]);
        note.textContent = NOTES[id](way)[h];
        van.textContent = [first, '', last][h];
        van.className = AMBULANCES[h] ? 'van' : '';
        box.className = id === 'insurer' && go[h] === 0 ? 'shut' : '';
      });
      const places = go.flatMap((n, h) =>
        Array.from({ length: n }, (_, k) => [h, k - (n - 1) / 2]),
      );
      eight.forEach((figure, k) => {
        const [h, off] = places[k];
        figure.style.setProperty('--h', h);
        figure.style.setProperty('--off', off);
      });
      const today = usd(total(WAYS.insurer));
      $('doors-verdict').replaceChildren(
        `${SAY[id]} `,
        el(
          'b',
          {},
          `The ten stays cost ${usd(total(way))}${id === 'insurer' ? '' : `, not ${today}`}.`,
        ),
      );
    }
    tabs($('doors-who'), show);
    show('insurer');

    // ---------- The same for the whole country ----------

    const row = (x, label, note) =>
      dotRow(
        label,
        note,
        `${sign(x.change)}$${comma(Math.abs(x.change) / 1e9)}B`,
        `${inBillions(x)}, ${careRange(x)}`,
        pebbles(Math.abs(x.change) / 1e9, x.change < 0 ? 'less' : ''),
      );
    const joined = sim.policies.find((p) => p.id === 'cover-uninsured').change;
    $('open-rows').append(
      row(
        found.bills,
        'Nobody says no',
        'Plans pay every bill of any hospital or doctor, so all of them ask for a third more.',
      ),
      row(
        found.rule,
        'You, and a law for emergencies',
        'Patients pay or keep the difference where they can plan. After an emergency nobody pays more than the usual price in the state.',
      ),
      row(
        found.onePrice,
        'You, and one price for all',
        'The same, but in place of that law each hospital asks all its patients the same.',
      ),
      row(
        found.jobs,
        'With the law for emergencies, and nobody insured through a job',
        'Everybody with private insurance buys a plan on one exchange for the whole country. It is run as cheaply as the one for federal workers.',
      ),
      row(
        found.everybody,
        el(
          'a',
          { href: '#change-open-market' },
          'And everybody without insurance buys a plan there too',
        ),
        `To cover the uninsured and change nothing else would cost ${words(1000 * joined)}. Here lower prices and cheaper plans pay for most of it. If such an exchange cost as much to run as today’s do, this would be ${words(found.running.change / 1e6)} more.`,
      ),
      row(
        found.contracts,
        'The same, but plans may have networks',
        'Many people then pick a cheaper plan that leaves some hospitals out, as on the exchanges today. So a law against networks would cost money. Plans with and without one can be sold side by side.',
      ),
      row(
        found.repairs,
        'Without networks, but with every other repair to the market',
        'Dominant hospital systems are broken up, more doctors are trained, nurses may do more, and bills get simpler.',
      ),
    );
    meters(
      'open-owners',
      1,
      onePrice.areas.map(({ one, owners, people, today }, k) => [
        `${owners} ${k === 0 ? 'owner' : 'owners'}, ${pct(people)} of patients`,
        one,
        `${usd(100 * one)}, today ${usd(100 * today)}`,
        false,
        today,
      ]),
    );
    $('open-town').addEventListener('click', () => page.toTown({ policy: 'open-market' }));
  }

  return { AMBULANCES, AMOUNT, fill, numbers, total, WAYS };
})();
