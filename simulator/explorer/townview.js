// The town view: the clock, the tour, the name tags, and what happens when somebody clicks.
// town.js knows who is where and scene.js paints it.
globalThis.TownView = (() => {
  const { Dots, Scene, Town, UI } = globalThis;
  const { $, bars, calm, comma, el, hideTip, HOW, INK, list } = UI;
  const { noted, NOTES, pct, reader, showTip, sign, sim, usd } = UI;
  const { CARE, CLINIC, COIN, GROUPS, IN, OUT, SITES, UNPAID } = Town;
  const { sum } = Dots;
  const [HOSPITAL, DOCTORS] = CARE;
  const THEN = sim.then; // 1999, in today's dollars

  const START = 72 + 10.5 / 24; // a Tuesday in March, mid-morning
  const DAY = 34; // seconds for one day at normal speed
  const SETTLE = 900; // milliseconds for buildings to grow or shrink
  const NARROW = 900; // below this many pixels, name tags shrink to one line
  const LEAST = 740; // the town is never drawn smaller than this

  // ---------- Words ----------

  /** $ in as few letters as possible: $4.4M, $431K, $950. */
  const tag = (x) => {
    const n = Math.abs(x);
    if (n >= 999500) return `$${(n / 1e6).toFixed(1)}M`;
    return n >= 9950 ? `$${Math.round(n / 1000)}K` : `$${comma(n)}`;
  };
  /** The same in words, for sentences. */
  const cash = (x) => {
    const n = Math.abs(x);
    if (n >= 999500) return `$${(n / 1e6).toFixed(1)} million`;
    const step = n >= 1e4 ? 1000 : n >= 1000 ? 100 : n >= 100 ? 10 : 1;
    return `$${comma(Math.round(n / step) * step)}`;
  };
  /** A price, exact when it is small. */
  const price = (x) => usd(x >= 1000 ? 100 * Math.round(x / 100) : x);
  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

  const COVER = [
    'no insurance',
    'an employer plan',
    'an insurance plan of their own',
    'Medicaid',
    'public insurance for children (CHIP)',
    'traditional Medicare',
    'a private Medicare plan',
    'military coverage',
  ];
  const PLANS = [
    'No insurance',
    'Employer plan',
    'Own plan',
    'Medicaid',
    'CHIP',
    'Traditional Medicare',
    'Private Medicare plan',
    'Military',
  ];
  const PAYER = [
    'the patient',
    'a private insurer',
    'Medicare',
    'Medicaid',
    'CHIP',
    'the military',
    'veterans\u2019 care',
    'another program',
    'nobody',
  ];
  const INSURER = {
    blue: 'Blue Cross',
    united: 'UnitedHealthcare',
    aetna: 'Aetna',
    cigna: 'Cigna',
    kaiser: 'Kaiser Permanente',
    regional: 'a regional insurer',
  };
  /** Buildings, as they are called in a sentence. */
  const AT = {
    'payer/private': 'a private insurer',
    'payer/medicare': 'Medicare',
    'payer/medicaid': 'Medicaid',
    'payer/other': 'another public program',
    'government/federal': 'the government',
    employers: 'an employer',
    'provider/hospital': 'the hospital',
    'provider/physician': 'a doctor\u2019s office',
    [CLINIC]: 'the quick clinic',
    'provider/drugs': 'the pharmacy',
    'provider/other': 'a dentist or therapist',
    'provider/longTerm': 'nursing and home care',
    'provider/publicHealth': 'a lab or health department',
    [OUT]: 'somebody outside town',
    [IN]: 'donors and investments',
  };
  const REASON = {
    inpatient: 'a hospital stay',
    birth: 'a birth',
    newborn: 'a birth',
    emergency: 'an emergency',
    opSurgery: 'a day surgery',
    opTests: 'tests at the hospital',
    opDrugs: 'an infusion',
    primaryVisit: 'a visit to the doctor',
    specialistVisit: 'a visit to a specialist',
    mentalVisit: 'a mental-health visit',
    procedures: 'a procedure',
    tests: 'a scan or lab test',
    clinicInfusions: 'an infusion or dialysis',
    therapy: 'therapy or an eye exam',
    dental: 'dental care',
    equipment: 'glasses or equipment',
    skilled: 'a short nursing-home stay',
    pickup: 'prescriptions',
    aide: 'care at home',
    month: 'a month in the nursing home',
  };
  /** What a small coin is, after its amount: "$500 of taxes". */
  const MEANS = {
    taxes: 'of taxes',
    premium: 'of insurance premiums',
    'premium taken from pay': 'of premiums taken out of pay',
    'pay replaced by premiums': 'that buys insurance instead of a raise',
    'premium credits': 'to help people buy their own plan',
    'out of pocket': 'paid at the counter',
    claims: 'for patient care',
    budget: 'for public health and research',
    overhead: 'for running the insurance',
    research: 'for research',
    'construction and equipment': 'for new buildings and equipment',
    'public health work': 'for public health work',
    'gifts, investments, other business': 'from gifts and investments',
  };
  /** The same for money that hospitals, doctors and other providers spend. */
  const BUYS = {
    'end/doctors': 'of pay for doctors and dentists',
    'end/nurses': 'of pay for nurses',
    'end/caregivers': 'of pay for aides, therapists and technicians',
    'end/office': 'of pay for office staff',
    'end/support': 'of pay for support staff',
    'end/drugCompanies': 'for drug makers',
    'end/suppliers': 'for supplies',
    'end/buildings': 'for buildings, equipment and loans',
    'end/owners': 'that is left over',
    'end/untraced': 'for services the data cannot trace',
  };
  const TRADE = {
    physicians: 'doctor',
    nurses: 'nurse',
    otherClinical: 'therapist or technician',
    aides: 'aide',
    admin: 'office worker',
    otherStaff: 'support worker',
    total: 'office worker',
  };

  const describePerson = ([age, female]) => {
    if (age < 1) return `a baby ${female ? 'girl' : 'boy'}`;
    const kind = age < 18 ? (female ? 'girl' : 'boy') : female ? 'woman' : 'man';
    return `${/^(8|11|18|8\d)$/.test(age) ? 'an' : 'a'} ${age}-year-old ${kind}`;
  };
  /** The town's year starts on a Sunday, so 1999 starts two days late. */
  const FIRST_DAY = { 1999: Date.UTC(1999, 0, 3), 2023: Date.UTC(2023, 0, 1) };
  const dayName = (t, year) =>
    new Date(FIRST_DAY[year] + Math.floor(Town.wrap(t)) * 864e5).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const timeOf = (t) => {
    const minutes = Math.floor((t - Math.floor(t)) * 1440 + 1e-6);
    const hour = Math.floor(minutes / 60);
    const rest = String(minutes % 60).padStart(2, '0');
    return `${hour % 12 || 12}:${rest} ${hour < 12 ? 'am' : 'pm'}`;
  };

  /** Notes for buildings that the money map has no single box for. */
  const NOTE = {
    'government/federal':
      'Federal, state and local government together. Taxes come in here and go out again, mostly to Medicare and Medicaid.',
    'payer/other':
      'Military families, veterans\u2019 care, workers\u2019 compensation, public health and research budgets. Much of it is copied from the national accounts.',
    'provider/physician':
      'Private insurers pay doctors about a third more than Medicare does for the same visit. For hospitals the difference is much larger.',
    'provider/other':
      'Dentists, physical therapists, opticians and equipment suppliers. Patients pay a large part of this themselves.',
    'provider/publicHealth':
      'Health departments, research and new buildings. The amounts are copied from the national accounts.',
    [OUT]:
      'Drug makers, suppliers, builders and lenders, the cost and profit of insurers, and services the data cannot trace.',
  };
  /** What was different in 1999. Buildings that are not here keep the note they have today. */
  const [PRIVATE_THEN] = [THEN.town.prices[1]];
  const NOTE_THEN = {
    'payer/private': `Insurers paid hospitals about ${pct(PRIVATE_THEN[0] - 1)} more than Medicare did. Today they pay more than twice as much as Medicare. Many plans covered only chosen hospitals, which gave hospitals a reason to keep prices low.`,
    'payer/medicare':
      'Medicare had no drug plan until 2006. What it paid hospitals roughly covered the cost of its patients. Today it falls short.',
    'payer/medicaid':
      'States set the prices, as they do today. Adults without children could rarely join, so it covered half as many people.',
    'provider/hospital':
      'Medicare covered the cost of its own patients then, so hospitals leaned less on private insurers. Stays were more common than today, and each one cost much less.',
    'provider/physician':
      'Private insurers paid doctors about a quarter more than Medicare did. That gap has grown far less than the one for hospitals.',
    'provider/drugs':
      'Fewer than half of prescriptions were generic, but brand-name drugs cost far less. Medicare did not cover prescriptions, and patients paid a third of all drug costs themselves.',
    'provider/longTerm':
      'Nursing homes took almost half of this money. Since then most of the growth has been in care at home and in the community.',
    'people/employer':
      'More than half of what they paid was taxes, and more than a quarter was raises they never got. The split is much the same today, but the total has doubled.',
    'people/uninsured':
      'About twice as many people as today. Insurers could turn down sick people, and adults without children could rarely join Medicaid.',
    'people/medicaid':
      'They paid little themselves. Their care was funded by everyone else\u2019s taxes.',
    'people/medicare':
      'Medicare did not cover prescriptions yet. A third of what they paid for health care was paid at the counter. Today it is a fifth.',
  };

  /** One year of the town, and its amounts in $ millions for the country. */
  function openYear(data, amounts) {
    const town = Town.open(data);
    return {
      ...{ year: data.year, data, amounts, town, read: reader(data) },
      boxes: Dots.sizes(data, amounts),
      sizes: town.sizes(amounts),
    };
  }

  function open(page) {
    const today = openYear(sim, page.amountsToday);
    let earlier = null; // 1999, opened when somebody first asks for it
    let shown = today;
    /** The step of each year's tour, or -1 when that is over. */
    const steps = { [sim.year]: 0, [THEN.year]: 0 };
    let { town } = today;
    let { residents, prices } = sim.town;
    const stage = $('town');
    const scroller = $('town-scroll');
    const ground = $('land').getContext('2d');
    const street = $('street').getContext('2d');
    const layers = new Set(UI.LAYERS);
    const sizesToday = today.sizes;

    let sizesNow = sizesToday;
    let sizesShown = sizesToday; // on their way from one to the other while a change settles
    let sizesFrom = sizesToday;
    let since = -1e9;
    let t = START;
    let speed = 1;
    let zoom = 1;
    let focus = null; // {site} or {group} or {home} or {who} or {leg}
    let tracking = false; // the picture follows a person
    let cam = null;
    let ratio = 1; // pixels of the picture per pixel of the page
    let land = null; // the ground of the year shown, by day and by night
    let darkShown = -1;
    let dirty = true;
    let settling = false; // buildings are growing or shrinking
    let plans = new Map();
    let leaders = [];
    let streetNow = [];

    // ---------- Today or 1999 ----------

    const past = () => shown !== today;
    /** Whether the picture is anything but today, so that it can be compared with today. */
    const differs = () => past() || page.policy !== null;
    const amounts = () => (past() ? shown.amounts : page.amounts);
    /** What passes through every box of the money map, $ millions for the country. */
    const boxesNow = () => (past() ? shown.boxes : page.sizeNow);
    const person = (i) => describePerson(residents[i]);
    const coverOf = (code) => COVER[code];
    const long = (id) => shown.read.long(id);

    /** Go to a year. Returns whether the picture was of another one. */
    function enter(year) {
      if (year === shown.year) return false;
      if (year === THEN.year) earlier ??= openYear(THEN, Dots.amountsUnder(THEN));
      shown = year === THEN.year ? earlier : today;
      ({ town } = shown);
      ({ residents, prices } = shown.data.town);
      // The buildings and neighborhoods are the same in both years. The people are not.
      if (focus && focus.site === undefined && focus.group === undefined) focus = null;
      tracking = false;
      if (cam) paintGround();
      return true;
    }

    // ---------- Painting ----------

    function paintGround() {
      land = [0, 1].map((dark) => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(cam.width * ratio);
        canvas.height = Math.round(cam.height * ratio);
        const ctx = canvas.getContext('2d');
        ctx.scale(ratio, ratio);
        Scene.paintLand(ctx, cam, town, dark);
        return canvas;
      });
    }
    function resize() {
      const room = scroller.clientWidth;
      if (room === 0) return;
      const width = Math.max(LEAST, room) * zoom;
      const look = cam && {
        x: (scroller.scrollLeft + room / 2) / cam.width,
        y: (scroller.scrollTop + scroller.clientHeight / 2) / cam.height,
      };
      if (!cam || cam.width !== width) {
        cam = Scene.camera(width);
        const { height } = cam;
        ratio = Math.min(2, devicePixelRatio || 1, Math.sqrt(6e6 / (width * height)));
        stage.style.width = `${width}px`;
        stage.style.height = `${height}px`;
        for (const ctx of [ground, street]) {
          ctx.canvas.width = Math.round(width * ratio);
          ctx.canvas.height = Math.round(height * ratio);
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        }
        paintGround();
        scroller.classList.toggle('near', zoom > 1);
        scroller.style.height = zoom > 1 ? `${Math.min(height * 0.62, innerHeight * 0.78)}px` : '';
        scroller.scrollLeft = (look ? look.x : 0.5) * width - room / 2;
        scroller.scrollTop = (look ? look.y : 0) * height - scroller.clientHeight / 2;
        stage.classList.toggle('narrow', width < NARROW);
      }
      darkShown = -1;
      settle(performance.now());
      placeLabels();
      dirty = true;
    }

    const between = (a, b, s) => a + s * (b - a);
    /** Move building sizes along after a change. Returns whether they are still moving. */
    function settle(now) {
      const s = calm ? 1 : Math.min(1, (now - since) / SETTLE);
      const e = Dots.ease(s);
      sizesShown =
        s >= 1
          ? sizesNow
          : Object.fromEntries(
              SITES.map(({ id }) => {
                const [p, q] = [sizesFrom[id], sizesNow[id]];
                const parts = p.parts?.map((x, k) => between(x, q.parts[k], e));
                return [id, { through: between(p.through, q.through, e), parts }];
              }),
            );
      plans = new Map(
        SITES.map((site) => [
          site.id,
          {
            parts: Scene.solids(site, sizesToday[site.id], sizesShown[site.id]),
            was: Scene.solids(site, sizesToday[site.id], sizesToday[site.id]),
          },
        ]),
      );
      return s < 1;
    }
    /** Quick clinics stand only where a policy opens them, and employers where they buy insurance. */
    const stands = ({ id }) => sizesNow[id].through > 0;
    /** A building that a policy has emptied keeps its name, above the outline of today. */
    const isNamed = (site) => stands(site) || sizesToday[site.id].through > 0;

    function paintBack(dark) {
      const { width, height } = cam;
      ground.clearRect(0, 0, width, height);
      ground.drawImage(land[0], 0, 0, width, height);
      if (dark > 0) {
        ground.globalAlpha = dark;
        ground.drawImage(land[1], 0, 0, width, height);
        ground.globalAlpha = 1;
      }
      Scene.paintSites(ground, cam, plans, dark);
      if (differs())
        for (const { id } of SITES) {
          const was = sizesToday[id].through;
          if (was > 0 && Math.abs(sizesNow[id].through / was - 1) > 0.004)
            Scene.paintGhost(ground, cam, plans.get(id).was);
        }
      if (focus?.site && plans.has(focus.site))
        Scene.paintGlow(ground, cam, plans.get(focus.site).parts, '#8fd3ff');
      ground.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ground.lineWidth = 1;
      ground.beginPath();
      for (const [x0, y0, x1, y1] of leaders) {
        ground.moveTo(x0, y0);
        ground.lineTo(x1, y1);
      }
      ground.stroke();
    }

    /** How strongly to show something that moves: 0 hides it, 1 is normal. */
    function strength({ leg }) {
      const layer =
        leg.kind === 'worker'
          ? 'work'
          : leg.kind === 'coin' || leg.kind === 'bill'
            ? 'money'
            : 'patients';
      if (!layers.has(layer)) return 0;
      if (focus) return isAbout(leg) ? 1 : 0.17;
      const step = steps[shown.year];
      return step < 0 || tour()[step].shows(leg) ? 1 : 0.17;
    }
    function isAbout(leg) {
      if (focus.leg) return leg === focus.leg || t > focus.leg.end;
      if (focus.who !== undefined) return leg.who === focus.who;
      if (focus.home !== undefined)
        return leg.home === focus.home || town.homes[focus.home].people.includes(leg.who);
      if (focus.group !== undefined) return town.homes[leg.home]?.group === focus.group;
      return leg.from === focus.site || leg.to === focus.site;
    }

    function paintFront(now) {
      street.clearRect(0, 0, cam.width, cam.height);
      streetNow = town.moving(t);
      if (focus?.group !== undefined)
        for (const [i, j] of town.groups[focus.group].blocks) {
          const [x, y] = [Town.STREETS[i], Town.STREETS[j]];
          Scene.paintBlock(street, cam, [x + 0.5, y + 0.5, x + 4.5, y + 4.5], '#8fd3ff');
        }
      const home = focus?.home ?? (focus?.who !== undefined ? town.homeOf[focus.who] : undefined);
      if (home !== undefined) Scene.paintRing(street, cam, ...town.homes[home].at, 0.33, '#ffffff');
      if (focus?.who !== undefined)
        for (const { leg, x, y } of streetNow)
          if (leg.who === focus.who && leg.kind !== 'coin' && leg.kind !== 'bill') {
            Scene.paintTrail(street, cam, leg.path);
            Scene.paintRing(street, cam, x, y, 0.3, '#ffffff');
          }
      if (focus?.leg && t <= focus.leg.end) Scene.paintTrail(street, cam, focus.leg.path);
      Scene.paintMoving(street, cam, streetNow, {
        ink: INK,
        look: strength,
        small: (i) => residents[i][0] < 12,
        now,
      });
      paintTags();
    }

    /** Dollar signs beside the largest payments on the street. */
    function paintTags() {
      const big = streetNow
        .filter((x) => x.leg.kind === 'coin' && x.leg.trip && strength(x) === 1)
        .sort((a, b) => b.leg.amount - a.leg.amount)
        .filter(({ leg }, k) => leg === focus?.leg || (k < 4 && leg.amount > 2000));
      const size = cam.width < NARROW ? 12 : 13;
      street.font = `600 ${size}px "Hanken Grotesk", "Segoe UI", sans-serif`;
      street.textAlign = 'center';
      street.textBaseline = 'middle';
      for (const item of big) {
        const [X, Y] = Scene.handle(item, cam);
        const text = tag(item.leg.amount);
        const y = Y - Scene.coinSize(item.leg.amount, cam.a) - 10;
        const w = street.measureText(text).width + 10;
        street.fillStyle = 'rgba(7, 28, 49, 0.88)';
        street.beginPath();
        street.roundRect(X - w / 2, y - 9, w, 18, 5);
        street.fill();
        street.fillStyle = '#fff';
        street.fillText(text, X, y + 0.5);
      }
    }

    // ---------- Name tags ----------

    const tags = new Map();
    const addTag = (id, name, what, kind = '') => {
      const node = el(
        'button',
        { class: `tag ${kind}`, onclick: () => choose(same(focus, what) ? null : what) },
        el('b', {}, name),
        el('span', {}, el('i'), ' ', el('u')),
      );
      stage.append(node);
      tags.set(id, { node, what });
    };
    for (const { id, name } of SITES) addTag(id, name, { site: id });
    GROUPS.forEach(({ id, name }, k) => {
      addTag(id, name, { group: k }, 'hood');
      tags.get(id).node.style.setProperty('--c', Scene.ROOFS[k]);
    });
    addTag(OUT, 'Leaves town', { site: OUT }, 'road');
    addTag(IN, 'Comes in from outside', { site: IN }, 'road');

    /** What one person of a neighborhood pays for health care in a year, in every way. */
    const eachPays = (paths, { read } = shown, list = amounts()) =>
      (1e6 * read.paidBy(list, paths)) / read.heads(paths);
    const paidToday = (paths) => eachPays(paths, today, today.amounts);

    function fillTags() {
      const one = page.policy?.visits.onePlan;
      const change = (now, was, show) => {
        if (was === 0) return now > 0 ? 'new' : '';
        const share = now / was - 1;
        if (!differs() || Math.abs(share) < 0.004) return '';
        return show ?? `${sign(share)}${pct(share, Math.abs(share) < 0.0995 ? 1 : 0)}`;
      };
      const fill = (id, amount, text) => {
        const [, line] = tags.get(id).node.children;
        line.children[0].textContent = amount;
        line.children[1].textContent = text;
      };
      for (const id of [...SITES.map((s) => s.id), OUT, IN])
        fill(id, tag(sizesNow[id].through), change(sizesNow[id].through, sizesToday[id].through));
      for (const { id, paths } of GROUPS) {
        const [now, was] = [eachPays(paths), paidToday(paths)];
        fill(
          id,
          `${past() ? 'paid' : 'pay'} ${cash(now)} each`,
          change(now, was, `${sign(now - was)}${cash(now - was)}`),
        );
      }
      for (const site of SITES) tags.get(site.id).node.hidden = !isNamed(site);
      tags.get('payer/medicare').node.firstChild.textContent = one ? 'Public plan' : 'Medicare';
      for (const [, { node, what }] of tags)
        node.setAttribute('aria-pressed', String(same(focus, what)));
    }

    /** The highest point of a solid between two points of the picture's width. */
    function roofOver([x0, y0, x1, y1, z], from, to) {
      const [L, T, R] = [cam.at(x0, y1, z), cam.at(x0, y0, z), cam.at(x1, y0, z)];
      if (to < L[0] || from > R[0]) return Infinity;
      if (from <= T[0] && to >= T[0]) return T[1];
      const [p, q, x] = to < T[0] ? [L, T, to] : [T, R, from];
      return p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1]);
    }
    /** Put each name above its building, clear of other roofs and other names. */
    function placeLabels() {
      const roofs = [...plans.values()].flatMap((p) =>
        differs() ? [...p.parts, ...p.was] : p.parts,
      );
      const hall = plans.get('government/federal').parts[0];
      const [mx, my] = [(hall[0] + hall[2]) / 2, (hall[1] + hall[3]) / 2];
      roofs.push([mx - 0.45, my - 0.45, mx + 0.45, my + 0.45, hall[4] + 1]);
      roofs.push([mx - 0.2, my - 0.2, mx + 0.2, my + 0.2, hall[4] + 1.65]);
      /** Whether a line runs through a name. */
      const strikes = ([x0, y0, x1, y1], q) => {
        for (let s = 0; s <= 1; s += 0.05) {
          const [x, y] = [x0 + s * (x1 - x0), y0 + s * (y1 - y0)];
          if (x > q.x - 4 && x < q.x + q.w + 4 && y > q.y && y < q.y + q.h) return true;
        }
        return false;
      };
      const clash = (r, q) =>
        r.x < q.x + q.w + 5 && q.x < r.x + r.w + 5 && r.y < q.y + q.h && q.y < r.y + r.h;
      const boxes = SITES.filter(isNamed).map((site) => {
        const { node } = tags.get(site.id);
        const { parts, was } = plans.get(site.id);
        const tops = parts.map(([x0, y0, x1, y1, z], k) =>
          cam.at((x0 + x1) / 2, (y0 + y1) / 2, differs() ? Math.max(z, was[k][4]) : z),
        );
        const middle = sum(tops.map((p) => p[0])) / tops.length;
        const [X, Y] = tops.reduce((best, p) =>
          Math.abs(p[0] - middle) < Math.abs(best[0] - middle) ? p : best,
        );
        return { node, at: site.at, X, Y, w: node.offsetWidth, h: node.offsetHeight };
      });
      // From the front corners to the back, so that names stack away from the town. The second
      // and third time around, each name makes room for the lines of the others.
      boxes.sort((p, q) => q.at - p.at);
      const spots = new Map();
      for (let round = 0; round < 3; round++)
        for (const box of boxes) {
          const { X, Y, w, h } = box;
          spots.delete(box);
          const others = [...spots.values()];
          let best = null;
          for (let shift = -w; shift <= w; shift += 5) {
            const x = Math.max(0, Math.min(cam.width - w, X - w / 2 + shift));
            const r = { x, w, h, y: 0, X };
            r.y = Math.min(Y, ...roofs.map((p) => roofOver(p, x + 4, x + w - 4))) - h - 2;
            for (let hit; (hit = others.find((q) => clash(r, q))); ) r.y = hit.y - h - 1;
            const foot = r.y + h - 3;
            r.line = [Math.max(x + 8, Math.min(x + w - 8, X)), foot, X, Y - 0.1 * cam.a];
            r.far = Y - foot > 22;
            const messy = others.some(
              (q) => (r.far && strikes(r.line, q)) || (q.far && strikes(q.line, r)),
            );
            // Names stand in the same order as their buildings.
            const swapped = others.some((q) => (q.X - X) * (q.x + q.w / 2 - x - w / 2) < 0);
            const cost =
              Y -
              r.y -
              h +
              Math.abs(x + w / 2 - X) +
              (r.y < 0 ? 1e4 : 0) +
              (messy ? 30 : 0) +
              (swapped ? 60 : 0);
            if (!best || cost < best.cost) best = { ...r, cost };
          }
          spots.set(box, best);
        }
      leaders = [];
      for (const [{ node }, { x, y, line, far }] of spots) {
        node.style.transform = `translate(${x}px, ${y}px)`;
        if (far) leaders.push(line);
      }
      const center = (id, [X, Y]) => {
        const { node } = tags.get(id);
        const x = Math.max(2, Math.min(cam.width - node.offsetWidth - 2, X - node.offsetWidth / 2));
        node.style.transform = `translate(${x}px, ${Y - node.offsetHeight / 2}px)`;
      };
      GROUPS.forEach(({ id }, k) => {
        const [i, j] = town.groups[k].sign;
        center(id, cam.at(Town.STREETS[i] + 2.5, Town.STREETS[j] + 2.5, 0.2));
      });
      const low = cam.width < NARROW ? 1.3 : 2;
      center(OUT, cam.at(26.4 + low, 2.5 + low));
      center(IN, cam.at(2.5 + low, 26.4 + low));
    }

    // ---------- Clock and news ----------

    const clock = $('clock');
    const [clockTime, clockDay, clockSum] = clock.children;
    let clockText = '';
    function tick() {
      const now = timeOf(t).replace(/\d (?=[ap]m)/, '0 ');
      if (now === clockText) return;
      clockText = now;
      clockTime.textContent = now;
      clockDay.textContent = dayName(t, shown.year);
      const { patients, dollars } = town.soFar(t);
      clockSum.textContent = `Since midnight: ${patients} ${patients === 1 ? 'visit' : 'visits'}, ${cash(dollars)} paid`;
      tellNews();
      tellNow();
    }

    let newsOf = null;
    function tellNews() {
      const trip = town.latest(t);
      if (trip === newsOf) return;
      newsOf = trip;
      $('news').hidden = !trip;
      if (!trip) return;
      const bills = town.billsOf(trip);
      const by = (test) => sum(bills.filter((b) => test(b[1])).map((b) => b[2]));
      const others = new Map();
      for (const [, payer, amount] of bills)
        if (payer !== 0 && payer !== UNPAID) others.set(payer, (others.get(payer) ?? 0) + amount);
      const most = [...others].sort((a, b) => b[1] - a[1])[0];
      const own = by((x) => x === 0);
      const unpaid = by((x) => x === UNPAID);
      const parts = [
        most ? `${payerName(most[0], trip.who)} pays ${tag(sum([...others.values()]))}` : '',
        own >= 1 ? `the patient pays ${tag(own)}` : '',
        unpaid >= 1 ? `${tag(unpaid)} is never paid` : '',
      ].filter(Boolean);
      const where = trip.id === 'birth' ? 'with a newborn' : `after ${REASON[trip.id]}`;
      $('news').replaceChildren(
        el('small', {}, 'Latest'),
        el('span', {}, `${capital(person(trip.who))} goes home ${where}. ${capital(list(parts))}.`),
        el(
          'button',
          { class: 'link', onclick: () => follow(trip.who, false) },
          'Follow this person',
        ),
      );
    }
    const payerName = (code, who) => {
      if (page.policy?.visits.onePlan && code === 2) return 'the public plan';
      if (code === 1) return insurerOf(who) ?? PAYER[1];
      return PAYER[code];
    };

    /** The insurer of a resident. Who had which insurer in 1999 is not known. */
    const insurerOf = (who) => (past() ? undefined : INSURER[sim.town.insurers[residents[who][4]]]);

    // ---------- Choosing ----------

    const same = (a, b) =>
      a !== null && b !== null && Object.keys(b).every((key) => a[key] === b[key]);

    function choose(what) {
      focus = what;
      tracking = what?.who !== undefined;
      fillTags();
      tell();
      describe();
      darkShown = -1;
      dirty = true;
    }
    /** Watch a resident. If they are at home, move the clock to their next trip. */
    function follow(who, jump = true) {
      if (jump) {
        const next = town.nextTrip(who, t);
        const leg = next && town.setsOff(next);
        if (leg) t = leg.start - 0.2 / 24;
        else if (next) t = next.time - 0.5 / 24;
      }
      if (!layers.has('patients')) {
        layers.add('patients');
        page.legend();
      }
      choose({ who });
      setZoom(2);
      clockText = '';
      tick();
      const at = spotOf(who);
      lookAt(...at, 1);
    }
    /** Somebody who is about to see a doctor or go to the hospital. */
    function anyPatient() {
      const soon = [0, 1, 2].flatMap((d) =>
        town
          .day(Math.floor(t) + d)
          .filter(
            ({ kind, start, to, trip }) =>
              (kind === 'patient' || kind === 'ambulance') &&
              start > t &&
              (to === HOSPITAL || (to === DOCTORS && sum(trip.bills.map((b) => b[2])) > 150)),
          ),
      );
      const people = [...new Set(soon.map((l) => l.who))].filter((i) => i !== focus?.who);
      if (people.length) follow(people[Math.floor(Math.random() * Math.min(9, people.length))]);
    }
    const anyHome = (homes) => {
      const pool = homes.filter((h) => h.people.length > 1);
      choose({ home: town.homes.indexOf(pool[Math.floor(Math.random() * pool.length)]) });
    };

    const reasonFor = (trip) => (town.isQuick(trip) ? 'a short visit' : REASON[trip.id]);
    /** Where a resident is: on the street, in a building or at home. */
    function whereabouts(who) {
      const moving = streetNow.find(
        ({ leg }) => leg.who === who && leg.kind !== 'coin' && leg.kind !== 'bill',
      );
      if (moving) {
        const { leg } = moving;
        const back = typeof leg.to === 'number';
        if (leg.job)
          return { moving, words: back ? 'on the way home from work' : 'on the way to work' };
        const reason = reasonFor(leg.trip);
        if (back || leg.to === CARE[4])
          return { moving, words: `on the way ${back ? 'home' : 'back'} after ${reason}` };
        const ride = leg.kind === 'ambulance' ? 'in an ambulance' : 'on the way';
        return { moving, words: `${ride} to ${AT[leg.to]} for ${reason}` };
      }
      const busy = town.busy(who, t);
      if (busy?.trip) {
        const site = town.goesTo(busy.trip);
        return { site, words: `at ${AT[site]} for ${reasonFor(busy.trip)}` };
      }
      if (busy?.job) return { site: busy.job.site, words: 'at work' };
      if (town.inNursingHome.has(who)) return { site: CARE[4], words: 'in the nursing home' };
      return { words: 'at home' };
    }
    function spotOf(who) {
      const { moving, site } = whereabouts(who);
      if (moving) return [moving.x, moving.y];
      return site ? town.stops[site].curb : town.homes[town.homeOf[who]].at;
    }
    /** Bring a spot to the middle of the picture, or go part of the way. */
    function lookAt(x, y, share) {
      const [X, Y] = cam.at(x, y);
      const { clientWidth, clientHeight, scrollLeft, scrollTop } = scroller;
      scroller.scrollLeft += share * (X - clientWidth / 2 - scrollLeft);
      scroller.scrollTop += share * (Y - clientHeight / 2 - scrollTop);
    }
    for (const kind of ['pointerdown', 'wheel', 'touchmove'])
      scroller.addEventListener(kind, () => (tracking = false), { passive: true });

    /** What is under a point of the picture. */
    function find(X, Y, reach) {
      let best = null;
      let near = reach;
      for (const item of streetNow) {
        if (strength(item) < 0.1) continue;
        const [x, y] = Scene.handle(item, cam);
        const size = item.leg.kind === 'coin' ? Scene.coinSize(item.leg.amount, cam.a) : 0;
        const far = Math.max(0, Math.hypot(x - X, y - Y) - size);
        if (far < near) [best, near] = [item.leg, far];
      }
      if (best)
        return best.kind !== 'coin' && best.kind !== 'bill' && best.who !== undefined
          ? { who: best.who, leg: best }
          : { leg: best };
      for (const { id } of SITES.filter(stands).sort((p, q) => q.at - p.at))
        if (plans.get(id).parts.some((part) => Scene.hits(cam, part, X, Y))) return { site: id };
      let home = -1;
      near = 0.42 * cam.a;
      town.homes.forEach((h, k) => {
        const [x, y] = cam.at(...h.at, 0.14);
        const far = Math.hypot(x - X, 1.3 * (y - Y));
        if (far < near) [home, near] = [k, far];
      });
      if (home >= 0) return { home };
      const [x, y] = cam.ground(X, Y);
      const block = Town.STREETS.map((s) => [x, y].map((v) => v > s + 0.5 && v < s + 4.5));
      const [i, j] = [0, 1].map((axis) => block.findIndex((b) => b[axis]));
      const group = town.groups.findIndex((g) => g.blocks.some((b) => b[0] === i && b[1] === j));
      return group >= 0 ? { group } : null;
    }
    const pointAt = (event) => {
      const box = $('street').getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top];
    };
    $('street').addEventListener('click', (event) => {
      const found = find(...pointAt(event), event.pointerType === 'touch' ? 20 : 12);
      hideTip();
      choose(found?.who !== undefined ? { who: found.who } : found);
    });
    $('street').addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return;
      const found = find(...pointAt(event), 9);
      $('street').style.cursor = found ? 'pointer' : 'default';
      if (!found) return hideTip();
      showTip(event, ...brief(found));
    });
    $('street').addEventListener('pointerleave', hideTip);

    /** A few words about anything in the town: [title, text]. */
    function brief(what) {
      if (what.who !== undefined)
        return [capital(person(what.who)), capital(whereabouts(what.who).words)];
      if (what.leg) return aboutLeg(what.leg);
      if (what.home !== undefined) {
        const { people, group } = town.homes[what.home];
        const n = people.length;
        return [n === 1 ? 'A home for one' : `A home for ${n}`, GROUPS[group].name];
      }
      if (what.group !== undefined)
        return [
          GROUPS[what.group].name,
          `${sum(town.groups[what.group].homes.map((h) => h.people.length))} residents`,
        ];
      return [nameOf(what.site), `${tag(sizesNow[what.site].through)} a year`];
    }
    const nameOf = (id) =>
      id === OUT
        ? 'Money that leaves town'
        : id === IN
          ? 'Money from outside'
          : tags.get(id).node.firstChild.textContent;

    /** What a coin, a bill or a home helper is doing. */
    function aboutLeg(leg) {
      if (leg.kind === 'worker')
        return [
          'A home aide or nurse',
          leg.from === CARE[4] ? 'On the way to a patient' : 'On the way back',
        ];
      if (leg.regular) {
        const { money, nodes, what: words } = shown.data;
        const [, to, what] = money[leg.row];
        const [goal, kind] = [nodes[to][0], words[what]];
        const means = goal.endsWith('/profit')
          ? 'of insurer profit'
          : kind === 'cost of care'
            ? BUYS[goal]
            : MEANS[kind];
        const place = (x) =>
          typeof x === 'number' ? 'a home' : x === 'government/federal' ? 'the town hall' : AT[x];
        return [`${usd(leg.amount)} ${means}`, `From ${place(leg.from)} to ${place(leg.to)}`];
      }
      const patient = `${person(leg.who)}, ${reasonFor(leg.trip)}`;
      if (leg.lost) return [`${tag(leg.amount)} that is never paid`, `Uninsured: ${patient}`];
      const payer = capital(payerName(leg.payer, leg.who));
      if (leg.kind === 'bill')
        return [`A bill for ${tag(leg.amount)}`, `To ${payer}, for ${patient}`];
      return [`${tag(leg.amount)} from ${payerName(leg.payer, leg.who)}`, `For ${patient}`];
    }

    // ---------- Details under the town ----------

    const button = (text, run) => el('button', { class: 'go', onclick: run }, text);
    const inTown = (rows) => rows.map(([name, x]) => [name, x * town.scale]);
    const named = (rows) => inTown(rows).map(([id, x]) => [long(id), x]);
    let nowLine = null;
    /** Whether health workers of the town work there. Pharmacies are missing from the job data. */
    const employs = (site) => town.jobs.some((job) => job.site === site);
    function tellNow() {
      if (!focus) return;
      if (focus.who !== undefined) {
        const words = `Now ${whereabouts(focus.who).words}.`;
        const line = $('town-text').firstElementChild;
        if (line && line.textContent !== words) line.textContent = words;
      } else if (nowLine?.isConnected && town.indoors(t)[focus.site]) {
        const { patients, staff } = town.indoors(t)[focus.site];
        const words = [
          CARE.includes(focus.site) || focus.site === CLINIC
            ? `${patients} ${patients === 1 ? 'patient' : 'patients'}`
            : '',
          employs(focus.site) ? `${staff} ${staff === 1 ? 'worker' : 'workers'}` : '',
        ].filter(Boolean);
        nowLine.textContent = words.length ? `Inside right now: ${words.join(' and ')}.` : '';
      }
    }
    const lead = (title, big, ...rest) =>
      el('div', {}, el('h3', {}, title), el('div', { class: 'big' }, big), ...rest);
    /** How far a yearly amount is from today's, as a sentence of its own. */
    const thanToday = (move, least) =>
      differs() && Math.abs(move) >= least
        ? ` That is ${cash(move)} ${move < 0 ? 'less' : 'more'} than today.`
        : '';

    /** Both years side by side. The year in the picture stands out. */
    function pair(rows) {
      if (page.policy || !rows.length) return '';
      const words = ({ unit, then, now }) => {
        const most = Math.max(then, now);
        return [then, now].map((x) =>
          unit === 'dollars'
            ? price(x)
            : unit === 'percent'
              ? pct(x, most < 0.2 ? 1 : 0)
              : x.toFixed(most < 20 ? 1 : 0),
        );
      };
      const cell = (kind, text, k) =>
        el(kind, { class: `n ${past() === (k === 0) ? 'on' : ''}` }, text);
      const money = rows.some((r) => r.unit === 'dollars');
      return el(
        'table',
        { class: 'pair' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', {}, money ? 'In today\u2019s dollars' : 'Then and now'),
            cell('th', String(THEN.year), 0),
            cell('th', 'Today', 1),
          ),
        ),
        el(
          'tbody',
          {},
          rows.map((r) =>
            el(
              'tr',
              {},
              el('th', { scope: 'row' }, r.label),
              words(r).map((x, k) => cell('td', x, k)),
            ),
          ),
        ),
      );
    }
    const SHIFT = new Map(THEN.shifts.map((r) => [r.id, r]));
    /** A neighborhood in both years: how many people, their care, and what they pay for it. */
    function groupRows({ paths }) {
      const [people, ...amounts] = ['People', 'Care', 'Pays', 'Counter'].map((kind) =>
        paths.map((path) => SHIFT.get(`${path.split('/')[1]}${kind}`)),
      );
      const both = (rows, value) => ({
        ...rows[0],
        then: value(rows, 'then'),
        now: value(rows, 'now'),
      });
      const all = (rows, year) => sum(rows.map((r) => r[year]));
      const mean = (rows, year) =>
        sum(rows.map((r, k) => r[year] * people[k][year])) / all(people, year);
      return [both(people, all), ...amounts.map((rows) => both(rows, mean))];
    }
    const TOWN_ROWS = [
      { label: 'Health spending per person', unit: 'dollars', ...THEN.perPerson },
      ...['stays', 'stayJob', 'stayMedicare', 'visits', 'brand', 'family', 'deductible'].map((id) =>
        SHIFT.get(id),
      ),
      { ...SHIFT.get('uninsuredPeople'), label: 'People without insurance, per 1,000' },
      SHIFT.get('counter'),
    ];

    function describe() {
      const show = (...parts) => $('panel').replaceChildren(...parts);
      nowLine = null;
      if (!focus) {
        show(...wholeTown());
        return;
      }
      if (focus.who !== undefined) show(...oneResident(focus.who));
      else if (focus.leg) show(...oneLeg(focus.leg));
      else if (focus.home !== undefined) show(...oneHome(focus.home));
      else if (focus.group !== undefined) show(...oneGroup(focus.group));
      else show(...oneSite(focus.site));
      if (nowLine) tellNow();
    }

    function wholeTown() {
      const ways = shown.read.channels(amounts(), ['people']);
      const all = sum(ways.map((x) => x[1]));
      const share = (...names) =>
        pct(sum(ways.filter((x) => names.includes(x[0])).map((x) => x[1])) / all);
      const raises = HOW['pay replaced by premiums'];
      const ends = [...boxesNow()].filter(
        ([x]) => x.startsWith('end/') && x.split('/').length === 2,
      );
      return [
        lead(
          past()
            ? 'The whole town in 1999'
            : page.policy
              ? 'The whole town after the change'
              : 'The whole town',
          `${cash(sizesNow.total)} a year`,
          el(
            'p',
            {},
            `Residents ${past() ? 'paid' : 'pay'} nearly all of it in the end: ${share(HOW.taxes)} as taxes, ${share(HOW.premium, HOW['premium taken from pay'], raises)} as insurance premiums and ${share(HOW['out of pocket'])} at the counter. ${
              ways.some((x) => x[0] === raises && x[1] > 0)
                ? 'The premiums include raises they never got, because the employer bought insurance with that money.'
                : 'Employers pay out as raises what insurance cost them, and people buy their plans with it.'
            }`,
          ),
          button('Follow a patient', anyPatient),
          button('Visit a home', () => anyHome(town.homes)),
        ),
        bars('How residents pay', inTown(ways), 'var(--money)', tag),
        past()
          ? el('div', {}, el('h3', {}, 'Then and now'), pair(TOWN_ROWS))
          : bars(
              'Who gets it in the end',
              named(ends.sort((a, b) => b[1] - a[1])),
              'var(--sky)',
              tag,
            ),
      ];
    }

    /** What a building is paid for, and how far each part of it is from today. */
    function uses(paths) {
      const rows = [...boxesNow()]
        .filter(([x]) => x.split('/').length === 3 && paths.some((p) => x.startsWith(`${p}/`)))
        .sort((a, b) => b[1] - a[1])
        .map(([x, amount]) => {
          const now = amount * town.scale;
          const move = now / ((today.boxes.get(x) ?? 0) * today.town.scale) - 1;
          const told = differs() && Number.isFinite(move) && Math.abs(move) >= 0.005;
          return [shown.read.short(x), now, told ? `${sign(move)}${pct(move)}` : ''];
        });
      const title = `What the money is for${differs() ? ', and the change from today' : ''}`;
      return rows.length > 1 ? bars(title, rows, 'var(--patients)', tag) : '';
    }

    /** What each kind of insurance pays for care that Medicare's list prices at $100. */
    const hundred = (k) =>
      bars(
        `Paid ${page.policy ? 'today ' : ''}for care that costs $100 at Medicare\u2019s price`,
        prices.map((x, c) => [PLANS[c], 100 * x[k]]).sort((a, b) => b[1] - a[1]),
        'var(--money)',
        (x) => usd(x),
      );

    /** How many people the clinic gets from this town, and how many it needs. */
    function custom() {
      const quick = town.trips.filter(town.isQuick).length * page.policy.visits.clinics.visits;
      const day = Math.round(quick / 260);
      const { facts, slots } = sim.clinic;
      const needs = (facts.patientsAnHour[1] * slots) / 4;
      return `About ${day} people come in on a weekday. A clinic needs about ${needs} to pay its way, so in real life one would have to serve ${Math.round(needs / day)} towns of this size.`;
    }
    const runClinic = () => (location.hash = 'clinic');

    /** Whose working day was timed at the hospital and at the doctors. */
    const TIMED = { [HOSPITAL]: ['nurses', 'nurse'], [DOCTORS]: ['officeDoctors', 'doctor'] };
    /** Where an hour of their work goes. */
    function workingHour(id) {
      if (past() || !TIMED[id]) return '';
      const [group, trade] = TIMED[id];
      const { withPatients, onRecords } = sim.basics.workdays.find((w) => w.id === group);
      const [near, records, rest] = Dots.ofHundred(
        [withPatients, onRecords, 1 - withPatients - onRecords],
        60,
      );
      return el(
        'div',
        {},
        el(
          'p',
          {},
          `Of an hour that a ${trade} works here, ${near} minutes are spent with patients, ${records} on records and ${rest} on everything else.`,
        ),
        button('See what care is made of', () => (location.hash = 'made')),
      );
    }

    function oneSite(id) {
      const { paths } = SITES.find((s) => s.id === id) ?? {
        paths: id === IN ? [IN] : ['end'],
      };
      const now = sizesNow[id].through;
      if (!now)
        return [
          lead(
            nameOf(id),
            '$0 a year',
            el('p', {}, 'With this change no money for health care goes through here any more.'),
          ),
        ];
      const note = (past() && NOTE_THEN[id]) || (NOTE[id] ?? NOTES[paths[0]]);
      nowLine = el('p', {});
      const first = lead(
        nameOf(id),
        `${cash(now)} a year`,
        el(
          'p',
          {},
          `${usd(now / residents.length)} for each resident.${thanToday(now - sizesToday[id].through, 500)}`,
        ),
        id === CLINIC ? el('p', {}, note, ' ', custom()) : noted(note, page.policy),
        id === CLINIC ? button('Run a clinic yourself', runClinic) : '',
        town.sites.some((s) => s.id === id) ? nowLine : '',
        workingHour(id),
        pair(THEN.shifts.filter((r) => r.at === id)),
      );
      if (id === OUT) {
        const gone = [...boxesNow()].filter(
          ([x]) => /^end\/(drug|supp|buil|owne|untr|insu)\w*$/.test(x) && x.split('/').length === 2,
        );
        return [
          first,
          bars('Where it goes', named(gone.sort((a, b) => b[1] - a[1])), 'var(--sky)', tag),
        ];
      }
      const { payers, receivers } = Dots.follow(shown.data, amounts(), paths);
      const paid = () => bars('Who pays it in the end', named(payers), 'var(--money)', tag);
      const gets = bars('Who gets it in the end', named(receivers), 'var(--sky)', tag);
      if (id === IN) return [first, gets];
      if (CARE.includes(id)) {
        const pays = id === HOSPITAL || id === DOCTORS ? hundred(CARE.indexOf(id)) : paid();
        return [first, el('div', { class: 'pile' }, uses(paths), pays), gets];
      }
      if (id === 'payer/private' && !past()) {
        const { split } = SITES[0];
        const rows = split.map((x, k) => [capital(INSURER[x]), sizesNow[id].parts[k]]);
        return [
          first,
          bars(
            'The six insurers',
            rows.sort((a, b) => b[1] - a[1]),
            'var(--sky)',
            tag,
          ),
          paid(),
        ];
      }
      return [first, paid(), gets];
    }

    const yearOf = (who) => shown.data.town.year[who];
    const amountOf = (row) => {
      let paid = row[2];
      for (let k = 3; k < row.length; k += 2) if (row[k] !== UNPAID) paid += row[k + 1];
      return paid;
    };
    const carePaid = (who) => sum(yearOf(who).map(amountOf));
    const onlyToday = () =>
      page.policy ? el('p', {}, 'Amounts for one person or home are always today\u2019s.') : '';

    function oneGroup(k) {
      const { name, paths } = GROUPS[k];
      const each = eachPays(paths);
      const rows = groupRows(GROUPS[k]);
      const note = (past() ? NOTE_THEN : NOTES)[paths[0]];
      const scale = 1e6 / shown.read.heads(paths);
      const inside = (list) => list.map(([x, y]) => [x, y * scale]);
      const { receivers } = Dots.follow(shown.data, amounts(), paths);
      const ways = shown.read.channels(amounts(), paths);
      return [
        lead(
          name,
          `${past() ? 'Paid' : 'Pay'} ${cash(each)} each`,
          el(
            'p',
            {},
            `Average for a year, children included, counting taxes and premiums.${thanToday(each - paidToday(paths), 10)}${page.policy ? ` Their own care costs ${cash(rows[1].now)} each today.` : ''}`,
          ),
          noted(note, page.policy),
          button('Visit a home here', () => anyHome(town.groups[k].homes)),
          pair(rows),
        ),
        bars(`How each of them ${past() ? 'paid' : 'pays'}`, inside(ways), 'var(--money)', tag),
        bars(
          'Who gets their money in the end',
          inside(receivers).map(([id, x]) => [long(id), x]),
          'var(--sky)',
          tag,
        ),
      ];
    }

    const visitsOf = (who) =>
      town.tripsOf[who].filter((x) => !x.comes && x.id !== 'newborn').length;
    function oneHome(k) {
      const { people, income, group } = town.homes[k];
      const care = sum(people.map(carePaid));
      const own = sum(people.flatMap((i) => yearOf(i).map((row) => row[2])));
      return [
        lead(
          people.length === 1 ? 'A home for one' : `A home for ${people.length}`,
          `${cash(income)} income`,
          el(
            'p',
            {},
            `${GROUPS[group].name} neighborhood. Care for this home costs ${cash(care)} this year. They pay ${cash(own)} of it at the counter.`,
          ),
          onlyToday(),
        ),
        el(
          'div',
          { class: 'folk' },
          el('h3', {}, 'Who lives here'),
          ...people.map((i) => {
            const n = visitsOf(i);
            return el(
              'button',
              { onclick: () => choose({ who: i }) },
              el('b', {}, capital(person(i))),
              el(
                'span',
                {},
                `${capital(coverOf(residents[i][3]))}. ${n === 1 ? '1 visit' : `${n} visits`}, ${tag(carePaid(i))} of care this year.`,
              ),
            );
          }),
        ),
      ];
    }

    function oneResident(who) {
      const [, , mask, cover, , job, atMedicare, paidSame] = residents[who];
      const { care, conditions } = shown.data.town;
      const rows = yearOf(who);
      const total = carePaid(who);
      const ill = conditions.filter((_, k) => mask & (1 << k));
      const plan = cover === 1 || cover === 2 ? insurerOf(who) : undefined;
      const facts = [
        `${capital(coverOf(cover))}${plan ? ` with ${plan}` : ''}.`,
        ill.length ? ` Lives with ${list(ill)}.` : '',
        job >= 0 ? ` ${workOf(job)}` : '',
      ];
      const payers = new Map();
      for (const row of rows) {
        const add = (payer, x) => payers.set(payer, (payers.get(payer) ?? 0) + x);
        add(0, row[2]);
        for (let k = 3; k < row.length; k += 2) add(row[k], row[k + 1]);
      }
      const own = payers.get(0) ?? 0;
      const kinds = rows
        .map((row) => {
          const n = row[1];
          return [
            `${care[row[0]][1].replace(/ \(.*\)/, '')}${n > 1 ? `, ${n} times` : ''}`,
            amountOf(row),
          ];
        })
        .sort((a, b) => b[1] - a[1]);
      const onMedicare = cover === 5 || cover === 6;
      const compare =
        atMedicare > 100 && !onMedicare
          ? el(
              'p',
              {},
              `At Medicare\u2019s prices the hospital and doctor care in this year would cost ${cash(atMedicare)}. It was paid ${cash(paidSame)}.`,
            )
          : '';
      return [
        lead(
          capital(person(who)),
          total > 0 ? `${cash(total)} of care this year` : 'No care this year',
          el('p', {}, ...facts),
          onlyToday(),
          button('Their home', () => choose({ home: town.homeOf[who] })),
        ),
        kinds.length ? bars('What the care cost', kinds, 'var(--patients)', tag) : el('div'),
        el(
          'div',
          {},
          total > 0
            ? bars(
                'Who pays for it',
                [...payers]
                  .filter(([, x]) => x > 0)
                  .sort((a, b) => b[1] - a[1])
                  .map(([code, x]) => [
                    code === 0
                      ? 'Paid by the patient'
                      : code === UNPAID
                        ? 'Never paid'
                        : capital(payerName(code, who)),
                    x,
                  ]),
                'var(--money)',
                tag,
              )
            : '',
          own > 0 || total > 0 ? el('div', { style: 'margin-top: 14px' }, compare) : '',
        ),
      ];
    }
    function workOf(job) {
      const [place, kind, pay] = shown.data.town.jobs[job];
      const where = {
        hospital: 'at the hospital',
        doctors: 'in a doctor\u2019s office',
        pharmacy: 'at the pharmacy',
        others: 'in a dental or therapy office',
        longTerm: 'in nursing or home care',
        insurers: 'at an insurer',
        drugMakers: 'for a drug company outside town',
      }[place];
      const trade = TRADE[kind];
      return `Works as ${/^[aeiou]/.test(trade) ? 'an' : 'a'} ${trade} ${where}, a job that pays ${cash(pay)} on average.`;
    }

    function oneLeg(leg) {
      const [title, text] = aboutLeg(leg);
      const note =
        leg.kind === 'bill'
          ? 'Hospitals and doctors bill the insurer after the visit. The payment comes back as a pink coin.'
          : leg.regular
            ? `Money that does not belong to one visit moves in coins of ${usd(COIN)}. Together they make up a year of premiums, taxes, pay and purchases.`
            : 'A payment for care is drawn as one coin. Its area shows the amount.';
      return [
        lead(
          leg.kind === 'bill' ? 'A bill' : leg.kind === 'worker' ? 'A visit at home' : 'A payment',
          title,
          el('p', {}, `${text}.`),
          leg.kind === 'worker' ? '' : el('p', {}, note),
          leg.who !== undefined ? button('See this patient', () => choose({ who: leg.who })) : '',
        ),
      ];
    }

    // ---------- Tour ----------

    const isCare = (leg) => leg.kind === 'patient' || leg.kind === 'ambulance';
    const isPayment = (leg) => leg.kind === 'bill' || (leg.kind === 'coin' && leg.trip);
    const isPaidIn = (leg) => leg.regular && typeof leg.from === 'number';
    /** Residents who earn a wage in health care in the year shown. */
    const working = () => town.jobs.filter((j) => j.who >= 0 && j.site !== OUT);
    /** The tour of the year shown. */
    const tour = () => (shown.tour ??= past() ? tourThen() : tourToday());

    function tourToday() {
      const weekdays = town.trips.filter(
        (x) =>
          !x.still &&
          !x.comes &&
          x.id !== 'newborn' &&
          Town.weekday(Math.floor(x.arrive)) % 6 !== 0,
      ).length;
      const staff = working();
      const doing = (...kinds) => staff.filter((j) => kinds.includes(j.kind)).length;
      const peers = sim.why.gap.peers / sim.why.gap.us;
      const counter = today.read.channels(page.amountsToday, ['people']);
      const { hours } = sim.basics.day;
      const near = sum(hours.map((h) => h.withPatient)) / sum(hours.map((h) => h.paid));
      return [
        {
          title: 'The whole system in one small town',
          text: `This is America shrunk to 1,000 people. The ${town.homes.length} homes match the real country in age, insurance and health. The more money passes through a building in a year, the bigger it is. All together it is ${cash(sizesToday.total)}. With the prices and habits of similar countries it would be about ${cash(sizesToday.total * peers)}.`,
          hour: 10.5,
          shows: () => true,
        },
        {
          title: 'Patients are blue',
          text: `On a normal weekday about ${Math.round(weekdays / 260)} people go to the doctor, the pharmacy or the hospital. That is not why the town spends so much. People in similar countries get about as much care.`,
          hour: 10.5,
          shows: isCare,
        },
        {
          title: 'Workers are gold',
          text: `${staff.length} residents earn a wage in health care. ${doing('nurses')} of them are nurses, and ${doing('admin', 'total')} do office work such as billing, scheduling and insurance. The others are aides, therapists, technicians, doctors and support staff. In a hospital ${pct(near)} of the working time is spent with patients.`,
          hour: 7.9,
          shows: (leg) => leg.kind === 'worker',
        },
        {
          title: 'Money goes in',
          text: `Each small coin is ${usd(COIN)}. Residents pay only ${pct(counter.find((x) => x[0] === 'At the counter')[1] / sum(counter.map((x) => x[1])))} of the cost at the counter. The rest goes to the town hall as taxes and to employers and insurers as premiums, mostly before anybody sees it.`,
          hour: 11,
          shows: isPaidIn,
        },
        {
          title: 'The same care has different prices',
          text: `After a visit a white bill goes to the insurer and a coin comes back. When Medicare\u2019s price for hospital care is $100, employer plans pay about ${usd(100 * prices[1][0])}. An insurer has to bargain, and it cannot walk away from the only hospital in town.`,
          hour: 14.5,
          shows: isPayment,
        },
        {
          title: 'Money goes out',
          text: `${pct(sizesToday.staff / sizesToday.total)} of it goes home with the people who care for patients and run the offices. The other ${pct(1 - sizesToday.staff / sizesToday.total)} leaves town. It pays for drugs, supplies, buildings, and the costs and profits of insurers.`,
          hour: 15.5,
          shows: (leg) => leg.regular && (leg.to === OUT || typeof leg.to === 'number'),
        },
        {
          title: 'Now change something',
          text: 'Pick a change and see which buildings grow or shrink, or go back to 1999. You can also click any person, coin, home or building.',
          shows: () => true,
          tries: [
            ...Object.entries(SHORT).map(([id, name]) => [name, () => page.setPolicy(id)]),
            ['Go back to 1999', () => page.setYear(THEN.year)],
          ],
        },
      ];
    }

    function tourThen() {
      const [stays, stay, family, deductible, counter] = [
        'stays',
        'stayJob',
        'family',
        'deductible',
        'counter',
      ].map((id) => SHIFT.get(id));
      const count = (data, test) => data.town.residents.filter(test).length;
      const older = [THEN, sim].map((data) => count(data, (r) => r[0] >= 65));
      const uninsured = [THEN, sim].map((data) => count(data, (r) => r[3] === 0));
      const hundreds = [prices, sim.town.prices].map((x) => usd(100 * x[1][0]));
      return [
        {
          title: 'The same town in 1999',
          text: `This is 1,000 people again, with the ages, insurance and prices of 1999. All amounts are in today\u2019s dollars. The town spent ${cash(shown.sizes.total)} a year, not ${cash(sizesToday.total)}. Pale outlines show today\u2019s buildings, and the percentages compare with today.`,
          hour: 10.5,
          shows: () => true,
        },
        {
          title: 'People were younger',
          text: `${older[0]} residents were 65 or older. Today it is ${older[1]}. Older people need more care, but that explains only a small part of the difference. With the ages of 1999, today\u2019s town would spend ${pct(THEN.agesAlone)} less.`,
          hour: 10.5,
          shows: isCare,
        },
        {
          title: 'More hospital stays, smaller bills',
          text: `Per 1,000 people there were ${Math.round(stays.then)} hospital stays a year. Today there are ${Math.round(stays.now)}. But employer plans paid about ${price(stay.then)} for one, and today they pay ${price(stay.now)}. Part of that is more treatment per stay. The simulation cannot tell how much.`,
          hour: 14.5,
          shows: isPayment,
        },
        {
          title: 'Private prices pulled away',
          text: `When Medicare\u2019s price for hospital care was $100, employer plans paid about ${hundreds[0]}. Today they pay ${hundreds[1]}. If that gap had stayed as small as it was, hospital spending would have grown ${pct(THEN.hospital.privatePricesLow)} to ${pct(THEN.hospital.privatePrices)} less.`,
          hour: 14.5,
          shows: isPayment,
        },
        {
          title: 'Insurance took a smaller bite',
          text: `An employer plan for a family cost about ${price(family.then)} a year. Now it costs ${price(family.now)}. The average deductible was about ${price(deductible.then)} a person. Now it is ${price(deductible.now)}.`,
          hour: 11,
          shows: isPaidIn,
        },
        {
          title: 'It was not better for everyone',
          text: `${uninsured[0]} residents had no insurance. Today it is ${uninsured[1]}. Medicare did not cover prescriptions, and ${pct(counter.then)} of what people paid was paid at the counter, against ${pct(counter.now)} today.`,
          hour: 10.5,
          shows: () => true,
          tries: [['Back to today', () => page.setYear(sim.year)]],
        },
      ];
    }
    const SHORT = {
      cap200: 'Cap hospital prices',
      'brand-peers': 'Cut drug prices',
      'quick-clinics': 'Open quick clinics',
      'cover-uninsured': 'Cover everyone',
      exchange: 'No insurance through jobs',
      'big-bills': 'Insure big bills only',
      'single-payer': 'One public plan',
    };

    /** Move the clock to the hour a step of the tour is about, on a weekday. */
    function setHour({ hour } = {}) {
      if (hour === undefined) return;
      const day = Math.floor(t);
      const weekday = Town.weekday(day);
      t = day + (weekday === 6 ? 3 : weekday === 0 ? 2 : 0) + hour / 24;
      clockText = '';
    }
    function toStep(n) {
      steps[shown.year] = n;
      setHour(tour()[n]);
      setZoom(1);
      if (focus) choose(null);
      tell();
      dirty = true;
    }

    /** The words above the town: whatever is picked, else the change, else the tour. */
    function tell() {
      const { policy: p } = page;
      const step = steps[shown.year];
      const stops = tour();
      const [title, text, buttons] = [$('town-title'), $('town-text'), $('town-tries')];
      const touring = !focus && !p && step >= 0;
      if (focus) {
        const [name, more] = aboutFocus();
        title.textContent = name;
        text.replaceChildren(...more);
      } else if (p) {
        const move = sizesNow.total - sizesToday.total;
        const small = Math.abs(p.change) < 10;
        title.textContent = p.label;
        text.replaceChildren(
          `${p.plain} `,
          el(
            'b',
            {},
            small
              ? 'The town\u2019s spending barely changes'
              : `The town spends ${cash(move)} ${move < 0 ? 'less' : 'more'} a year, ${pct(move / sizesToday.total, 1)}`,
          ),
          `. For the country that is ${small ? 'about ' : ''}$${comma(Math.abs(p.change))} billion ${p.change < 0 ? 'less' : 'more'}, ${UI.rangeText(p)}.`,
          p.group === 'fees' && p.moved
            ? ` About $${comma(p.moved)} billion moves from procedures, scans, tests and therapy to visits.`
            : '',
          p.id === 'quick-clinics'
            ? ` Doctors and hospitals lose $${comma(p.moved)} billion, but the clinics take in more than that.`
            : '',
          ` ${UI.careText(p)}`,
          p.visits.everyone
            ? ' In the picture people stay in the neighborhood they live in today.'
            : '',
        );
      } else {
        title.textContent = stops[touring ? step : 0].title;
        const { total } = shown.sizes;
        const each = usd(total / residents.length);
        text.textContent = touring
          ? stops[step].text
          : past()
            ? `${cash(total)} a year for 1,000 people, ${each} each, in today\u2019s dollars. Today it is ${cash(sizesToday.total)}. Click any person, coin, home or building to look closer.`
            : `${cash(total)} a year for 1,000 people, ${each} each. Click any person, coin, home or building, or try a change.`;
      }
      const inside = [['Look inside doctors\u2019 offices', () => choose({ site: DOCTORS })]];
      const clinic = [['Run a clinic yourself', runClinic]];
      const tries = touring
        ? (stops[step].tries ?? [])
        : focus
          ? []
          : ({ fees: inside, simple: clinic }[p?.group] ?? []);
      buttons.replaceChildren(...tries.map(([name, run]) => button(name, run)));
      buttons.hidden = !tries.length;
      $('step').hidden = $('back').hidden = $('next').hidden = !touring;
      $('step').textContent = `${step + 1} of ${stops.length}`;
      $('back').disabled = step === 0;
      $('next').textContent = step === stops.length - 1 ? 'Done' : 'Next';
      $('undo').hidden = touring;
      $('undo').textContent = focus
        ? 'Show everything'
        : p
          ? 'Back to today'
          : 'Start the tour again';
      const who = focus?.who !== undefined;
      $('visit').hidden = !who || !town.nextTrip(focus.who, t);
      $('other').hidden = !who && focus?.home === undefined;
      $('other').textContent = who ? 'Someone else' : 'Another home';
    }
    $('undo').addEventListener('click', () => {
      if (focus) {
        setZoom(1);
        choose(null);
      } else if (page.policy) page.setPolicy(null);
      else toStep(0);
    });
    $('visit').addEventListener('click', () => follow(focus.who));
    $('other').addEventListener('click', () => {
      if (focus.who !== undefined) anyPatient();
      else anyHome(town.groups[town.homes[focus.home].group].homes);
    });

    /** A title and a sentence or two about whatever is picked. */
    function aboutFocus() {
      const { who, leg, home, group, site } = focus;
      if (who !== undefined) {
        const own = sum(yearOf(who).map((row) => row[2]));
        const cover = `${capital(coverOf(residents[who][3]))}.`;
        return [
          capital(person(who)),
          [
            // This changes all the time, so screen readers are not told about it by themselves.
            el('b', { 'aria-live': 'off' }, `Now ${whereabouts(who).words}.`),
            ` ${cover} This year\u2019s care costs ${cash(carePaid(who))}, and ${cash(own)} of it is paid at the counter. Bills and payments for this patient stay bright.`,
          ],
        ];
      }
      if (leg) return aboutLeg(leg).map((x, k) => (k ? [`${x}.`] : x));
      if (home !== undefined) {
        const { people, income } = town.homes[home];
        const names = list(people.map(person));
        return [brief(focus)[0], [`${capital(names)}, with an income of ${cash(income)} a year.`]];
      }
      if (group !== undefined) {
        const now = eachPays(GROUPS[group].paths);
        return [
          GROUPS[group].name,
          [
            `${brief(focus)[1]} in this neighborhood. People like them ${past() ? 'paid' : 'pay'} ${cash(now)} each for health care in a year, counting taxes and premiums.`,
          ],
        ];
      }
      const [now, was] = [sizesNow[site].through, sizesToday[site].through];
      if (!now)
        return [nameOf(site), [`Today ${cash(was)} passes through in a year. Then nothing would.`]];
      const share = was > 0 ? now / was - 1 : 0;
      const change =
        differs() && Math.abs(share) >= 0.004
          ? `, ${pct(share, past() ? 0 : 1)} ${share < 0 ? 'less' : 'more'} than today`
          : '';
      const flow = site === OUT ? 'leaves' : site === IN ? 'arrives' : 'passes through';
      return [
        nameOf(site),
        [
          `${cash(now)} ${flow} in a year${change}. Only what goes in and out here stays bright. Details are below the town.`,
        ],
      ];
    }
    $('back').addEventListener('click', () => toStep(Math.max(0, steps[shown.year] - 1)));
    $('next').addEventListener('click', () => {
      const next = steps[shown.year] + 1;
      toStep(next < tour().length ? next : -1);
    });

    // ---------- Controls ----------

    /**
     * Nights go faster. So does the time a followed person spends at home or in a building,
     * while their walks, bills and payments go slowly enough to watch.
     */
    function pace() {
      if (focus?.who === undefined) return Scene.darkness(t) === 1 ? 3 : 1;
      return streetNow.some(({ leg }) => leg.who === focus.who) ? 0.35 : 3;
    }
    function setZoom(z) {
      if (z === zoom) return;
      zoom = z;
      $('zoom').setAttribute('aria-pressed', String(z > 1));
      resize();
    }
    $('zoom').addEventListener('click', () => {
      setZoom(zoom > 1 ? 1 : 2);
      if (focus?.who !== undefined && zoom > 1) lookAt(...spotOf(focus.who), 1);
    });
    $('speed').addEventListener('change', (event) => (speed = Number(event.target.value)));

    // ---------- What the page needs ----------

    return {
      layers,
      screen: scroller,
      describe,
      /** Draw the next picture. `seconds` have passed since the last one, or 0 while paused. */
      frame(now, seconds) {
        if (!cam) return;
        t += (seconds * speed * pace()) / DAY;
        const changing = settling;
        if (changing) {
          settling = settle(now);
          placeLabels();
        }
        const dark = Scene.darkness(t);
        if (
          changing ||
          Math.abs(dark - darkShown) > 0.012 ||
          (dark !== darkShown && dark % 1 === 0)
        ) {
          paintBack(dark);
          darkShown = dark;
        }
        if (seconds > 0 || dirty || changing) {
          paintFront(now);
          tick();
          if (tracking && (zoom > 1 || scroller.clientWidth < LEAST))
            lookAt(...spotOf(focus.who), seconds > 0 && !calm ? 0.12 : 1);
        }
        dirty = false;
      },
      legend: () => ({
        money: `small coin = ${usd(COIN)}, white sheet = bill`,
        patients: '1 figure = 1 of 1,000 residents',
        work: `${working().length} of 1,000 residents`,
      }),
      relayer() {
        dirty = true;
      },
      resize,
      /** Show the year and the policy the page has chosen. */
      update() {
        if (enter(page.year)) setHour(tour()[steps[shown.year]]);
        sizesFrom = sizesShown;
        const stood = stands({ id: CLINIC });
        sizesNow = town.sizes(amounts());
        if (focus?.site && !isNamed({ id: focus.site })) focus = null;
        // A phone shows only part of the town, so go to the clinic when it opens.
        if (cam && !stood && stands({ id: CLINIC })) lookAt(...town.stops[CLINIC].curb, 1);
        town.live(amounts(), page.policy);
        since = performance.now();
        settling = true;
        newsOf = null;
        clockText = '';
        tell();
        fillTags();
        if (cam) placeLabels();
        darkShown = -1;
        dirty = true;
      },
      save: () => ({
        ...{ t, speed, zoom, steps, layers: [...layers] },
        focus: focus?.leg ? null : focus,
      }),
      load(kept) {
        if (!kept) return;
        enter(page.year);
        ({ t, speed, zoom, focus } = kept);
        Object.assign(steps, kept.steps);
        tracking = focus?.who !== undefined;
        layers.clear();
        for (const x of kept.layers) layers.add(x);
        $('speed').value = String(speed);
        $('zoom').setAttribute('aria-pressed', String(zoom > 1));
      },
    };
  }
  return { open };
})();
