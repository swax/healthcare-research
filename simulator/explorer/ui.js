// Small helpers shared by every part of the page: building elements, wording numbers, and what
// each box or building is called.
globalThis.UI = (() => {
  const { SIM: sim, Dots } = globalThis;
  const $ = (id) => document.getElementById(id);

  /** Some names in the data have straight apostrophes. */
  const curly = (text) => (typeof text === 'string' ? text.replaceAll("'", '\u2019') : text);

  /** Build an element. Text is always added as text, never as markup. */
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props))
      if (key === 'class') node.className = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value);
    node.append(...children.flat().map(curly));
    return node;
  };

  // ---------- Words and numbers ----------

  const comma = (x) => Math.round(x).toLocaleString('en-US');
  /** $ millions as billions: 1,501 or 3.6. */
  const bn = (m) => {
    const x = Math.abs(m) / 1000;
    return x >= 9.95 || x === 0 ? comma(x) : x.toFixed(1);
  };
  const sign = (x) => (x < 0 ? '\u2212' : '+');
  const words = (m) =>
    Math.abs(m) >= 1e6 ? `$${(m / 1e6).toFixed(1)} trillion` : `$${bn(m)} billion`;
  const usd = (x) => `${x <= -0.5 ? '\u2212' : ''}$${comma(Math.abs(x))}`;
  const pct = (x, digits = 0) => `${(100 * Math.abs(x)).toFixed(digits)}%`;
  const list = (items) =>
    items.length < 2
      ? items.join('')
      : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

  const LANES = {
    'lane/direct': ['Paid at the counter', 'No insurer involved'],
    'lane/premiums': ['Premiums people pay'],
    'lane/gifts': ['Gifts, investments'],
    'lane/admin': ['Never reaches care'],
    'lane/care': ['Patients go straight', 'to care and back'],
  };
  const HOW = {
    'out of pocket': 'At the counter',
    premium: 'Premiums they pay themselves',
    'premium taken from pay': 'Premiums taken out of pay',
    'pay replaced by premiums': 'Raises they never got',
    taxes: 'Taxes',
  };

  /** What a box is, for the ones that need explaining. */
  const NOTES = {
    'people/employer':
      'More than half of what they pay is taxes. Another quarter is raises they never got, because their employer bought insurance with the money.',
    'people/medicaid':
      'They pay little themselves. Their care is funded by everyone else\u2019s taxes.',
    'people/uninsured':
      'They use less care and pay for it at the counter. Most of the money shown here is taxes they pay for other people\u2019s care.',
    elsewhere:
      'Donations, investment income, parking, cafeterias and similar income that pays for care but does not come from patients or taxes.',
    employers:
      'Employers write the checks, but economists broadly agree that workers carry the cost through smaller raises. The simulation assumes they carry all of it.',
    'payer/private':
      'They pay hospitals more than twice what Medicare pays for the same service. They bargain for each price, hospital by hospital.',
    'payer/medicare':
      'Medicare sets its prices. They are far below what private insurers pay and still well above public prices in similar countries.',
    'payer/medicaid': 'States set the prices, usually the lowest of any large payer for doctors.',
    'payer/other': 'Copied from the national accounts and not simulated.',
    'payer/military':
      'Budgets for military families are simulated. Veterans\u2019 care is copied from the national accounts.',
    'provider/hospital':
      'On average, hospitals lose money on Medicare patients and make it back on privately insured ones. What is left over is about 5% of revenue.',
    'provider/clinics':
      'A nurse practitioner, an assistant and a small room in a drugstore. They treat sore throats, rashes, bladder infections and other simple problems.',
    'provider/drugs':
      'After rebates. Most prescriptions are cheap generics; most of the money goes to brand-name drugs.',
    'provider/longTerm':
      'Medicaid pays for almost half of it, usually after people have used up their savings.',
    'end/doctors': 'Pay and practice income before tax, benefits included.',
    'end/office': 'Billing, scheduling, records and management inside hospitals and practices.',
    'end/owners':
      'Operating surplus of hospitals and practices, plus what wholesalers and pharmacy middlemen keep. Most hospitals are nonprofit but still aim for a surplus.',
    'end/insurers':
      'The cost of running private insurance and public programs, plus insurer profit. It never reaches a hospital or a doctor.',
    'end/suppliers':
      'Medical devices, hospital drugs, supplies, and the cost of running pharmacies.',
    'end/untraced':
      'Cost reports show this money leaving providers for agency staff, software, outsourced billing, cleaning and other services, but not who gets it. It is the biggest blind spot on the map.',
  };

  /** A note, if there is one. Notes describe the system without any change to it. */
  const noted = (note, policy) =>
    note ? el('p', {}, policy ? el('b', {}, 'Without the change: ') : '', note) : '';

  const LAYERS = ['money', 'patients', 'work'];
  const inkOf = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const INK = Object.fromEntries(LAYERS.map((x) => [x, inkOf(`--${x}`)]));
  /** The reader asked for less movement, so nothing starts to move by itself. */
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const tip = $('tip');
  function showTip(event, value, text) {
    tip.replaceChildren(el('b', {}, value), text);
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, event.clientX + 14))}px`;
    tip.style.top = `${event.clientY > innerHeight - 90 ? event.clientY - 70 : event.clientY + 16}px`;
  }
  const hideTip = () => (tip.hidden = true);
  addEventListener('scroll', hideTip, { passive: true });

  /** A ranked list with a bar under each line: [name, amount, words before the amount]. */
  function bars(title, rows, color, money = (x) => `$${bn(x)}B`) {
    const kept = rows.filter(([, x]) => x > 0);
    const top = kept.slice(0, kept.length > 11 ? 8 : 11);
    const rest = Dots.sum(kept.slice(top.length).map((r) => r[1]));
    if (rest > 0) top.push(['All others', rest]);
    const biggest = Math.max(...top.map((r) => r[1]));
    return el(
      'figure',
      {},
      el('figcaption', { class: 'title' }, title),
      el(
        'ul',
        { class: 'bars', role: 'list' },
        top.map(([name, x, more]) =>
          el(
            'li',
            { style: `--w:${(100 * x) / biggest}%;--c:${color}` },
            el('span', {}, name),
            el('span', {}, more ? el('small', {}, more) : '', money(x)),
          ),
        ),
      ),
    );
  }

  /** Names and sums for one year's data. */
  function reader(data) {
    const { nodes, money } = data;
    const labels = new Map(nodes.map(([path, short, long]) => [path, { short, long }]));
    const within = (n, ids) => {
      const path = nodes[n][0];
      return ids.some((id) => path === id || path.startsWith(`${id}/`));
    };
    return {
      short: (id) => labels.get(id)?.short ?? LANES[Dots.plain(id)][0],
      long: (id) => labels.get(id)?.long ?? LANES[Dots.plain(id)][0],
      /** How groups of households pay, by channel: [name, $ millions], largest first. */
      channels(amounts, ids) {
        const out = new Map();
        money.forEach(([from, , what], r) => {
          const name = HOW[data.what[what]];
          if (name && within(from, ids)) out.set(name, (out.get(name) ?? 0) + amounts[r]);
        });
        return [...out].sort((a, b) => b[1] - a[1]);
      },
      /** Everything groups of households pay in a year, $ millions. */
      paidBy: (amounts, ids) =>
        Dots.sum(money.map(([from], r) => (within(from, ids) ? amounts[r] : 0))),
      /** Number of people in groups of households. */
      heads: (ids) => 1000 * Dots.sum(data.heads.filter(([n]) => within(n, ids)).map((r) => r[1])),
    };
  }
  const { short, long, channels, heads } = reader(sim);

  const PAYS_FOR = {
    'end/suppliers': 'Buys supplies, or covers the pharmacy\u2019s costs',
    'end/buildings': 'Pays for buildings, equipment and loans',
    'end/owners': 'Keeps it as surplus',
    'end/untraced': 'Buys services the data cannot trace',
    'end/drugCompanies': 'Pays the drug maker',
  };
  /** What a payment is, seen from whoever makes it. */
  function verb(what, from, to) {
    switch (what) {
      case 'out of pocket':
        return 'Pay it at the counter';
      case 'premium':
        return from.startsWith('people/') ? 'Pay it as a premium' : 'Pay it to the insurer';
      case 'premium taken from pay':
        return 'See it taken out of their pay';
      case 'pay replaced by premiums':
        return 'Never see it. It buys insurance instead of a raise';
      case 'taxes':
        return from.startsWith('people/') ? 'Pay it in taxes' : 'Fund the program';
      case 'premium credits':
        return 'Help people buy their own plan';
      case 'claims':
        return 'Pays the bill';
      case 'overhead':
        return 'Spends it on running the insurance';
      case 'cost of care':
        return PAYS_FOR[to] ?? 'Pays its staff';
      default:
        return `Pays for ${what === 'budget' ? 'the work' : what}`;
    }
  }

  const GROUP = {
    prices: 'Prices of care',
    fees: 'Doctors\u2019 fees',
    simple: 'Simple care',
    drugs: 'Drug prices',
    paperwork: 'Paperwork and overhead',
    lean: 'The same care with less',
    use: 'Amount of care',
    coverage: 'Coverage',
    market: 'Making the market work',
    package: 'Combinations',
  };

  /** How far the answer for a policy may be off. */
  function rangeText(p) {
    const [a, b] = [Math.abs(p.low), Math.abs(p.high)].sort((x, y) => x - y);
    const b0 = (x) => (x >= 10 ? comma(x) : x < 0.3 ? '0' : x.toFixed(1).replace(/\.0$/, ''));
    if (p.low < -0.5 && p.high > 0.5)
      return `anywhere from $${b0(-p.low)} billion less to $${b0(p.high)} billion more`;
    return `likely $${b0(a)} to $${b0(b)} billion`;
  }

  const HARDLY = 0.0005; // rounds to 0.0%
  const moreOrLess = (x) => (x > 0 ? 'more' : 'less');
  /** A share in %, with one digit. */
  const tenth = (x) => Math.sign(x) * Number((100 * Math.abs(x)).toFixed(1));
  /**
   * How much care people get under a policy: from what patients do, and if hospitals and doctors
   * respond to their pay as well.
   */
  function careText(p) {
    const same = 'about as much care as today';
    const { care, careWhy, careOffered, group } = p;
    const why = careWhy && `, ${careWhy}`;
    const text = [
      Math.abs(care) < HARDLY
        ? `People get ${same}.`
        : `People get ${pct(care, 1)} ${moreOrLess(care)} care${why}.`,
    ];
    if (tenth(careOffered) !== tenth(care)) {
      const way = moreOrLess(careOffered - care);
      const then =
        Math.abs(careOffered) < HARDLY ? same : `${pct(careOffered, 1)} ${moreOrLess(careOffered)}`;
      text.push(
        `If hospitals and doctors also did 1% ${way} for every 1% ${way} in pay, it would be ${then}.`,
      );
    }
    if (group === 'drugs') text.push('Drugs that would no longer be developed are not counted.');
    return text.join(' ');
  }
  /** Both numbers in a few words: "2.5% less to 0.1% more care". */
  function careRange({ care, careOffered }) {
    const [least, most] = [care, careOffered].map(tenth).sort((a, b) => a - b);
    const size = (x) => (x === 0 ? '0' : `${Math.abs(x).toFixed(1)}%`);
    if (least === most)
      return most === 0 ? 'as much care as today' : `${size(most)} ${moreOrLess(most)} care`;
    if (least < 0 && most > 0) return `${size(least)} less to ${size(most)} more care`;
    const [small, large] = most > 0 ? [least, most] : [most, least];
    return `${size(small)} to ${size(large)} ${moreOrLess(large)} care`;
  }

  /** A pile of dots. */
  const pebbles = (n, kind = '') =>
    el(
      'div',
      { class: `peb ${kind}`, 'aria-hidden': 'true' },
      Array.from({ length: Math.max(0, Math.round(n)) }, () => el('span')),
    );
  /** The same with hollow dots after the filled ones. */
  function pebblesAnd(filled, hollow) {
    const dots = pebbles(filled + hollow);
    for (const dot of [...dots.children].slice(filled)) dot.className = 'no';
    return dots;
  }
  /** One line of a dot chart: what it is, how much, how sure, and the same as dots. */
  const dotRow = (label, note, amount, more, dots) =>
    el(
      'li',
      { class: 'reason' },
      el('div', {}, el('div', { class: 'name' }, label), note ? el('p', {}, note) : ''),
      el('div', {}, el('div', { class: 'amount' }, amount, el('small', {}, more)), dots),
    );
  /**
   * What a policy does to the country's bill and to care, as such a line. Each dot is $1 billion a
   * year. Its name leads to the list of all policies. `compare` marks one that is only there to
   * compare with.
   */
  function policyRow(id, note, { name, compare } = {}) {
    const p = sim.policies.find((x) => x.id === id);
    const size = Math.abs(p.change);
    const label = name ?? p.label;
    return dotRow(
      el(
        'a',
        { href: `#change-${id}` },
        compare ? `For comparison: ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label,
      ),
      note,
      `${sign(p.change)}$${comma(size)}B`,
      `${rangeText(p)}, ${careRange(p)}`,
      pebbles(size, p.change < 0 ? 'less' : ''),
    );
  }

  /**
   * Fill a list with a bar under each line and a notch at what to compare with. A row is its name,
   * the length of its bar, the same in words, whether it stands out ('base' if it is only there to
   * compare with), and a notch of its own.
   */
  function meters(id, notch, rows) {
    const longest = Math.max(...rows.map((r) => Math.max(r[1], r[4] ?? 0)));
    $(id).append(
      ...rows.map(([name, x, amount, hot, own = notch]) =>
        el(
          'li',
          {
            class: hot === 'base' ? hot : hot ? 'hot' : '',
            style: `--w:${(100 * x) / longest}%;--cost:${(100 * own) / longest}%`,
          },
          el('span', {}, el('span', {}, name), el('b', {}, amount)),
          el('div', { class: 'meter' }),
        ),
      ),
    );
  }

  /** Buttons of which one is always pressed. */
  const tabs = (holder, run) =>
    holder.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      for (const b of holder.children) b.setAttribute('aria-pressed', String(b === button));
      run(button.dataset.v);
    });

  /**
   * Rows of a table. The first cell names the row. The others repeat their column's name, which
   * narrow screens show beside them.
   */
  function fillTable(id, rows) {
    const table = $(id);
    const columns = [...table.tHead.rows[0].cells];
    table.tBodies[0].replaceChildren(
      ...rows.map(([name, ...row]) =>
        el(
          'tr',
          {},
          el('th', { scope: 'row' }, name),
          row.map((x, k) => {
            const { className, textContent } = columns[k + 1];
            return el('td', { class: className, 'data-l': textContent }, x);
          }),
        ),
      ),
    );
  }

  return {
    $,
    bars,
    bn,
    calm,
    careRange,
    careText,
    channels,
    comma,
    dotRow,
    el,
    fillTable,
    GROUP,
    heads,
    hideTip,
    HOW,
    INK,
    LANES,
    LAYERS,
    list,
    long,
    meters,
    noted,
    NOTES,
    ofHundred: Dots.ofHundred,
    pct,
    pebbles,
    pebblesAnd,
    policyRow,
    rangeText,
    reader,
    short,
    showTip,
    sign,
    sim,
    tabs,
    usd,
    verb,
    words,
  };
})();
