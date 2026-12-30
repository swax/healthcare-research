// Real hospitals, as they describe themselves in their yearly reports to Medicare: a street of
// buildings for any area in the country, and what hospitals with high prices or profits share.
//
// Everything beside a hospital's name is what it filed. What the model works out about prices and
// insurers is never shown next to a real name. What private plans really paid a hospital, and which
// company owns it, comes from RAND, which does not allow posting it. So it is in a file of its own,
// rand.js, that only exists where the page was built.
globalThis.Lookup = (() => {
  const { HOSPITALS: data } = globalThis;
  const FIELDS = [
    ...['name', 'city', 'area', 'owner', 'kind', 'beds', 'stays', 'days'],
    ...['medicare', 'medicaid', 'income', 'spending', 'unpaid'],
  ];
  const hospitals = data.hospitals.map((row, id) => ({
    id,
    ...Object.fromEntries(FIELDS.map((key, k) => [key, row[k]])),
  }));
  /** An area with its hospitals, largest first. */
  const areas = data.areas.map((name, id) => ({
    id,
    name,
    rural: id >= data.rural,
    hospitals: [],
    beds: 0,
  }));
  for (const h of hospitals) {
    areas[h.area].hospitals.push(h);
    areas[h.area].beds += h.beds;
  }
  for (const a of areas) a.hospitals.sort((x, y) => y.beds - x.beds);

  /** Spelling differences that should not matter: "Saint Luke's" finds "St. Lukes". */
  const plain = (text) =>
    text
      .toLowerCase()
      .replace(/['\u2019.]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\b(saint|sainte|ste)\b/g, 'st')
      .replace(/\bmount\b/g, 'mt')
      .replace(/\bfort\b/g, 'ft')
      .trim();
  const index = [
    ...areas.map((area) => ({ area, text: ` ${plain(area.name)}`, start: plain(area.name) })),
    ...hospitals.map((h) => ({
      area: areas[h.area],
      hospital: h,
      text: ` ${plain(`${h.name} ${h.city} ${data.areas[h.area]}`)}`,
      start: plain(h.name),
    })),
  ];
  /** Areas and hospitals that contain every word typed, the best matches first. */
  function find(query, most = 8) {
    const wanted = plain(query);
    if (wanted.length < 2) return [];
    const words = wanted.split(' ');
    const size = (x) => (x.hospital ? x.hospital.beds : x.area.beds);
    return index
      .filter((x) => words.every((w) => x.text.includes(` ${w}`)))
      .sort(
        (a, b) =>
          Number(b.start.startsWith(wanted)) - Number(a.start.startsWith(wanted)) ||
          Number(!b.hospital) - Number(!a.hospital) ||
          size(b) - size(a),
      )
      .slice(0, most);
  }

  /** Beds for each window of a building. */
  const WINDOW = 10;
  /** Who fills the windows of a hospital, in order. */
  function windows({ beds, medicare, medicaid }) {
    const n = Math.max(1, Math.round(beds / WINDOW));
    const first = Math.round(n * medicare);
    const second = Math.min(n - first, Math.round(n * medicaid));
    return { medicare: first, medicaid: second, others: n - first - second };
  }

  /** RAND's price, as a multiple of Medicare's, and the owner. Empty where they are not known. */
  const paid = (h) => globalThis.RAND?.[h.id] || [];

  const START = 'Boise, ID';
  /** Buildings on the street before the reader asks for all of them. */
  const MOST = 24;
  let area = areas.find((a) => a.name === START) ?? areas[0];
  let chosen = area.hospitals[0];
  let whole = false;
  let show = () => {};

  function fill() {
    const { $, comma, el, fillTable, hideTip, pct, pebbles, showTip, sim, usd } = globalThis.UI;
    const OWNER = { n: 'Nonprofit', f: 'For-profit', g: 'Run by a state or local government' };
    const KIND = { g: '', c: ', small rural hospital', k: ', children\u2019s hospital' };
    const { claims } = sim.why.facts;

    /** $ millions in words: $1.2 billion or $340 million. */
    const money = (m) =>
      m >= 999.5
        ? `$${(m / 1000).toFixed(1)} billion`
        : m >= 1
          ? `$${comma(m)} million`
          : 'Less than $1 million';
    /** $ kept of each $100 that came in. Below zero if more was spent. */
    const kept = (x) => 100 * (1 - x.spending / x.income);
    const placeOf = (a) => (a.rural ? `Around ${a.name}` : a.name);
    const count = (n, what) => `${comma(n)} ${what}${n === 1 ? '' : 's'}`;
    const timesMedicare = (h) =>
      `Private plans paid it ${paid(h)[0].toFixed(1)} times what Medicare pays`;

    // ---------- Search ----------

    const box = $('hospital-search');
    const found = $('hospital-found');
    function suggest() {
      const list = find(box.value);
      const typed = plain(box.value).length > 1;
      $('hospital-status').textContent = typed ? `${count(list.length, 'place')} found` : '';
      found.replaceChildren(
        ...list.map(({ area: a, hospital: h }) =>
          el(
            'button',
            { type: 'button', onclick: () => pick(a, h) },
            h ? h.name : placeOf(a),
            el('small', {}, h ? h.city : count(a.hospitals.length, 'hospital')),
          ),
        ),
        ...(list.length === 0 && typed
          ? [el('p', {}, 'Nothing found. Veterans\u2019 hospitals and clinics are not included.')]
          : []),
      );
    }
    function pick(a, h = a.hospitals[0]) {
      if (a !== area) whole = false;
      area = a;
      chosen = h;
      box.value = '';
      found.replaceChildren();
      $('hospital-status').textContent = '';
      show();
    }
    box.addEventListener('input', suggest);
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') found.replaceChildren();
      const [first] = find(box.value);
      if (event.key === 'Enter' && first) pick(first.area, first.hospital);
    });

    // ---------- The street ----------

    const more = $('hospital-more');
    more.addEventListener('click', () => {
      whole = true;
      show();
    });
    function building(h) {
      const lit = windows(h);
      const n = lit.medicare + lit.medicaid + lit.others;
      const columns = Math.min(14, Math.max(3, Math.round(Math.sqrt(n) * 0.85)));
      const button = el(
        'button',
        {
          type: 'button',
          class: 'ward',
          'aria-pressed': String(h === chosen),
          onclick: () => pick(area, h),
          onpointermove: (event) =>
            showTip(
              event,
              h.name,
              [count(h.beds, 'bed'), ...(paid(h)[0] ? [timesMedicare(h)] : [])].join('. '),
            ),
          onpointerleave: hideTip,
        },
        el(
          'span',
          { class: 'wall', style: `--columns:${columns}`, 'aria-hidden': 'true' },
          Object.entries(lit).flatMap(([who, k]) =>
            Array.from({ length: k }, () => el('i', { class: who })),
          ),
        ),
        el('span', { class: 'sign' }, h.name),
      );
      return button;
    }

    show = () => {
      const { hospitals: list } = area;
      const [largest] = list;
      $('hospital-area').textContent = placeOf(area);
      $('hospital-count').textContent =
        list.length === 1
          ? `One hospital with ${count(area.beds, 'bed')}.`
          : `${count(list.length, 'hospital')} with ${count(area.beds, 'bed')}. The largest has ${pct(largest.beds / area.beds)} of them.`;
      const street = $('hospital-street');
      street.classList.toggle('named', list.length <= 9);
      const shown = whole ? list : list.filter((h, k) => k < MOST || h === chosen);
      street.replaceChildren(...shown.map(building));
      more.hidden = shown.length === list.length;
      more.textContent = `Show all ${comma(list.length)} hospitals`;

      const state = chosen.city.slice(-2);
      const price = data.prices[state];
      const [own, owner] = paid(chosen);
      const sound = chosen.income > 0;
      const left = kept(chosen);
      const facts = [
        [
          comma(chosen.beds),
          `beds, ${list.length === 1 ? 'all' : pct(chosen.beds / area.beds)} of the beds here`,
        ],
        [comma(chosen.stays), `stays in a year, ${chosen.days.toFixed(1)} days on average`],
        ...(sound
          ? [
              [money(chosen.income), `came in and ${money(chosen.spending)} was spent`],
              left < 0
                ? [usd(-left), 'lost for every $100 that came in']
                : [usd(left), 'kept of every $100 that came in'],
            ]
          : []),
        ...(chosen.unpaid > 0 ? [[money(chosen.unpaid), 'of care that nobody paid for']] : []),
      ];
      $('hospital-card').replaceChildren(
        el('h3', {}, chosen.name),
        el('p', {}, `${chosen.city}. ${OWNER[chosen.owner]}${KIND[chosen.kind]}.`),
        el(
          'ul',
          { class: 'facts', role: 'list' },
          facts.map(([x, text]) => el('li', {}, el('b', {}, x), text)),
        ),
        el(
          'p',
          {},
          sound
            ? `All ${comma(hospitals.length)} hospitals together kept ${usd(kept(data.all))} of every $100, gifts and investments included.`
            : 'The accounts in this report cannot be used.',
        ),
        ...(owner === undefined
          ? []
          : [
              el(
                'p',
                {},
                [
                  own ? timesMedicare(chosen) : 'Insurance claims show no price for it',
                  owner ? `It belongs to ${owner}` : 'It is not part of a larger system',
                ].join('. '),
                '. ',
                el(
                  'small',
                  {},
                  'From RAND\u2019s study of insurance claims for 2020 to 2022. Shown on this computer only.',
                ),
              ),
            ]),
        el(
          'p',
          {},
          price
            ? `In insurance claims, private plans in this state (${state}) pay hospitals about ${price.toFixed(1)} times what Medicare pays. The average for the country is ${claims[0].toFixed(1)} times.`
            : 'Maryland sets hospital prices itself, the same for every insurer.',
        ),
      );
      fillTable(
        'hospital-table',
        list.map((h) => [
          h.name,
          h.city,
          OWNER[h.owner].replace(/^Run.*/, 'Government'),
          comma(h.beds),
          comma(h.stays),
          pct(h.medicare),
          pct(h.medicaid),
          h.income > 0 ? money(h.income) : 'not usable',
          h.income > 0 ? usd(kept(h)) : 'not usable',
          ...(globalThis.RAND ? [paid(h)[0] ? paid(h)[0].toFixed(1) : 'not known'] : []),
        ]),
      );
    };
    show();
    if (location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
      const onload = () => {
        const [head] = $('hospital-table').tHead.rows;
        head.append(el('th', { class: 'n', scope: 'col' }, 'Private price, times Medicare'));
        show();
      };
      document.head.append(el('script', { src: 'rand.js', onload }));
    }

    // ---------- What hospitals with high profits or prices share ----------

    const { comparisons } = sim.hospitals;
    const { fifths } = sim.hospitals.claims;
    const groups = (id) => comparisons.find((c) => c.id === id).groups;
    const ends = (id, [least, most]) => {
      const list = groups(id);
      return [
        [least, list[0]],
        [most, list.at(-1)],
      ];
    };
    const [nonprofit, forProfit, government] = groups('owner');
    $('hospital-kept').append(
      ...[
        [
          ['Lowest private prices', fifths[0]],
          ['Highest private prices', fifths[4]],
        ],
        [
          ['For-profit hospitals', forProfit],
          ['Nonprofit hospitals', nonprofit],
          ['Government hospitals', government],
        ],
        ends('medicaid', ['Fewest patients on Medicaid', 'Most patients on Medicaid']),
        ends('medicare', ['Fewest patients on Medicare', 'Most patients on Medicare']),
        ends('local', ['Smallest share of the local beds', 'Largest share of the local beds']),
      ].map((rows) =>
        el(
          'div',
          { class: 'set' },
          rows.map(([label, g]) =>
            el(
              'div',
              { class: 'price' },
              el('span', {}, label),
              el('b', {}, usd(100 * g.kept)),
              pebbles(100 * g.kept, 'big'),
            ),
          ),
        ),
      ),
    );
    fillTable(
      'hospital-prices',
      [
        ['Private plans pay, where Medicare pays $100', (g) => usd(100 * g.price)],
        ['Kept of every $100', (g) => usd(100 * g.kept)],
        ['Hospitals that lose money', (g) => pct(g.losing)],
        ['Spending per patient, where the average is 100', (g) => comma(100 * g.cost)],
        ['Care for people on Medicare', (g) => pct(g.medicare)],
        ['Care for people on Medicaid', (g) => pct(g.medicaid)],
        ['Rated four or five stars by Medicare', (g) => pct(g.good)],
      ].map(([label, f]) => [label, ...[0, 2, 4].map((k) => f(fifths[k]))]),
    );

    // ---------- What comes first, the price or the cost ----------

    /** What became of $100 that came in or was spent. */
    const became = (rows) =>
      rows.map(([label, { change, give }]) => {
        const [low, high] = [change - give, change + give].map((x) => Math.round(100 * x));
        const n = Math.round(100 * change);
        return el(
          'div',
          { class: 'price' },
          el(
            'span',
            {},
            `${label} `,
            el('small', {}, `likely ${low > 0 ? usd(low) : 'nothing'} to ${usd(high)}`),
          ),
          el('b', {}, usd(n)),
          el(
            'div',
            { class: 'peb', 'aria-hidden': 'true' },
            Array.from({ length: 100 }, (_, k) => el('span', k < n ? {} : { class: 'no' })),
          ),
        );
      });
    const { money: raise, costs: staff } = sim.overTime;
    const spent = (year) => raise.path.find((x) => x.when === year).spending;
    $('money-first').append(
      ...became([
        ['In the first year', spent(1)],
        ['In the second year', spent(2)],
        ['In the third year', spent(3)],
      ]),
    );
    $('costs-first').append(
      ...became([
        ['In 2021 and 2022', staff.owners.all.passed],
        ['In 2023 and 2024', staff.otherwise.find((x) => x.label === 'Two years later')],
      ]),
    );
    const STEPS = [
      'The hospitals pay a tax',
      'The federal government adds',
      'Medicaid pays the hospitals more',
      'The state keeps',
    ];
    $('raise-example').append(
      ...sim.market.taxExample.map((n, i) =>
        el('div', { class: 'price' }, el('span', {}, STEPS[i]), el('b', {}, usd(n)), pebbles(n)),
      ),
    );
  }

  return {
    areas,
    find,
    fill,
    windows,
    /** What the reader looks at, for when the page reloads itself. */
    save: () => chosen.id,
    load(id) {
      if (!hospitals[id]) return;
      chosen = hospitals[id];
      area = areas[chosen.area];
      show();
    },
  };
})();
