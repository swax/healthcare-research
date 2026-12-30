// The money map: every box of the system in five columns, with dots that carry money, patients
// and work between them. dots.js decides where everything goes. This file draws it and explains
// whatever the reader picks.
globalThis.MapView = (() => {
  const { Dots, UI } = globalThis;
  const {
    $,
    bars,
    bn,
    calm,
    careText,
    channels,
    comma,
    el,
    heads,
    hideTip,
    HOW,
    INK,
    LANES,
    LAYERS,
    long,
    noted,
    NOTES,
    pct,
    rangeText,
    short,
    showTip,
    sign,
    sim,
    usd,
    verb,
    words,
  } = UI;

  const HEADS = ['Households', 'Employers, taxes', 'Insurers, programs', 'Care', 'Who gets paid'];

  function open(page) {
    const SIZES = [
      { money: 1000, patients: 5, work: 5 },
      { money: 2000, patients: 10, work: 10 },
      { money: 5000, patients: 25, work: 25 },
    ];
    const SECONDS = 15; // for one trip across the map
    const CHANGE = 650; // milliseconds to settle after a change
    const state = {
      open: new Set(),
      size: 1,
      layers: new Set(['money', 'patients']),
      focus: null,
      dot: null,
      blind: false,
    };
    const { amountsToday, sizeToday } = page;
    let { amounts, sizeNow } = page;
    let clock = 0;
    let scene = null;
    const dotsOf = { money: [], patients: [], work: [] };
    const madeFor = {};
    let leaving = [];

    const stage = $('stage');
    const canvas = { ribbons: $('ribbons').getContext('2d'), dots: $('dots').getContext('2d') };

    // ---------- Building the scene ----------

    function makeDots(layer) {
      const size = SIZES[state.size][layer];
      if (layer === 'money') return Dots.moneyDots(sim, amounts, size);
      return layer === 'patients' ? Dots.patientDots(sim, size) : Dots.workDots(sim, size);
    }

    /** Let new dots take over from old ones on the same route, so a change looks like a change. */
    function handOver(before, after, now) {
      const pool = new Map();
      const put = (key, d) => (pool.get(key) ?? pool.set(key, []).get(key)).push(d);
      for (const d of before) put(d.stops.join(), d);
      const fresh = [];
      const take = (d, old) => {
        d.phase = old.phase;
        d.wasY = old.wasY;
        if (state.dot === old) state.dot = d;
        old.kept = true;
      };
      for (const d of after) {
        const old = pool.get(d.stops.join())?.pop();
        if (old) take(d, old);
        else fresh.push(d);
      }
      pool.clear();
      for (const d of before) if (!d.kept) put(d.stops[0], d);
      for (const d of fresh) {
        const old = pool.get(d.stops[0])?.pop();
        if (old) take(d, old);
        else d.born = now;
      }
      for (const d of before)
        if (!d.kept && d.wasX !== undefined)
          leaving.push({ x: d.wasX, y: d.wasY, layer: d.layer, left: now });
    }

    function rebuild(animate = true) {
      // Always the amounts of the policy the page shows, which may have changed in the town.
      ({ amounts, sizeNow } = page);
      const now = performance.now();
      const moving = animate && !calm && scene !== null;
      const width = stage.clientWidth;
      if (scene)
        for (const layer of LAYERS)
          for (const d of dotsOf[layer]) {
            const p = place(d, now);
            d.wasX = p?.x;
            d.wasY = p?.y;
          }

      const today = Dots.network(sim, amountsToday, state.open);
      const network = page.policy ? Dots.network(sim, amounts, state.open) : today;
      const plan = Dots.layout({
        now: network,
        today,
        sizeToday,
        width,
        perMillion: Math.max(400, Math.min(540, innerHeight * 0.5)) / sim.total,
        careLane: state.layers.has('patients') || state.layers.has('work'),
      });
      if (state.focus && !plan.boxes.has(state.focus)) state.focus = null;

      const ports = {};
      for (const layer of LAYERS) {
        if (!state.layers.has(layer)) continue;
        const key = `${state.size}|${layer === 'money' ? (page.policy?.id ?? '') : ''}`;
        if (madeFor[layer] !== key) {
          const made = makeDots(layer);
          if (madeFor[layer]) handOver(dotsOf[layer], made, now);
          dotsOf[layer] = made;
          madeFor[layer] = key;
        }
        const links =
          layer === 'money' ? network.links : Dots.countLinks(dotsOf[layer], sim, state.open);
        ports[layer] = Dots.ports(links, plan.boxes);
        Dots.trace(dotsOf[layer], sim, state.open, ports[layer]);
      }
      const old = scene;
      scene = {
        width,
        plan,
        ports,
        network,
        before: moving ? old.ports : null,
        since: moving ? now : -1e9,
      };
      for (const layer of LAYERS)
        for (const d of dotsOf[layer]) {
          d.shift = 0;
          if (!moving || d.wasY === undefined) continue;
          const p = Dots.position(d, clock, plan);
          if (p) d.shift = d.wasY - p.y;
        }
      light();
      drawBoxes();
      stage.classList.toggle('narrow', width < 760);
      fitCanvas(width, plan.height);
      describe();
      dirty = true;
    }

    /** How far a change has come, 0 to 1. A picture can be timed just before the change itself. */
    const progress = (since, now) => Math.min(1, Math.max(0, now - since) / CHANGE);

    /** Where a dot is right now, including any leftover movement from the last change. */
    function place(d, now) {
      const p = Dots.position(d, clock, scene.plan);
      if (p && d.shift) {
        p.y += d.shift * (1 - Dots.ease(progress(scene.since, now)));
      }
      return p;
    }

    function fitCanvas(width, height) {
      const ratio = Math.min(2, devicePixelRatio || 1);
      stage.style.height = `${Math.ceil(height)}px`;
      for (const [name, ctx] of Object.entries(canvas)) {
        const c = $(name);
        const [w, h] = [Math.round(width * ratio), Math.round(Math.ceil(height) * ratio)];
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
          c.style.width = `${width}px`;
          c.style.height = `${Math.ceil(height)}px`;
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      }
    }

    /** Decide which dots stand out. */
    function light() {
      const { focus, dot } = state;
      for (const layer of LAYERS)
        for (const d of dotsOf[layer])
          d.dim = dot ? d !== dot : focus ? !d.route?.includes(focus) : false;
    }

    /** Money the model did not generate itself, or loses track of, on this part of the route. */
    const unknown = (d, hop) => {
      if (d.layer !== 'money') return false;
      const row = sim.money[d.rows[d.leg[hop]]];
      return row[4] === 1 || sim.nodes[row[1]][0] === 'end/untraced';
    };

    // ---------- Boxes ----------

    const elements = new Map();
    function drawBoxes() {
      const { plan } = scene;
      const wanted = new Set();
      const put = (key, make, x, y, w, h) => {
        wanted.add(key);
        let node = elements.get(key);
        if (!node) {
          elements.set(key, (node = make()));
          stage.append(node);
        }
        node.style.left = `${x}px`;
        node.style.top = `${y}px`;
        node.style.width = `${w}px`;
        if (h !== undefined) node.style.height = `${h}px`;
        return node;
      };
      for (const box of plan.boxes.values()) {
        const { id, x, y, w, h, fill, amount, was } = box;
        if (Dots.isLane(id)) {
          const [name, column] = [Dots.plain(id), box.col];
          const text = LANES[name][column === 2 && LANES[name][1] ? 1 : 0];
          put(id, () => el('div', { class: 'lane' }, el('span', {}, text)), x, y, w, h);
          continue;
        }
        const node = put(
          id,
          () =>
            el(
              'button',
              { class: 'box', onclick: () => pick(id), ondblclick: () => toggle(id) },
              el('span', { class: 'fill' }),
              el('span', { class: 'text' }, el('b', {}, short(id)), el('i'), el('u')),
            ),
          x,
          y,
          w,
          h,
        );
        const change = amount - was;
        const [bar, text] = node.children;
        bar.style.height = `${fill}px`;
        text.children[1].textContent = `$${bn(amount)}B`;
        text.children[2].textContent =
          page.policy && Math.abs(change) >= 1500
            ? `${sign(change)}${comma(Math.abs(change) / 1000)}`
            : '';
        node.classList.toggle('less', page.policy !== null && change < -500);
        node.classList.toggle('tall', h >= 46);
        node.classList.toggle('flat', h < 36);
        node.setAttribute('aria-pressed', String(state.focus === id));
        node.setAttribute('aria-label', `${long(id)}, ${words(amount)} a year`);
      }
      for (const { id, x, y, w } of plan.headers)
        put(
          `group:${id}`,
          () =>
            el(
              'button',
              { class: 'group', title: `Put ${long(id)} back together`, onclick: () => toggle(id) },
              short(id),
            ),
          x,
          y,
          w,
        );
      for (const [key, node] of elements)
        if (!wanted.has(key)) {
          node.remove();
          elements.delete(key);
        }
      [...$('heads').children].forEach((node) => (node.style.width = `${plan.boxWidth}px`));
    }

    const children = (id) =>
      [...sizeToday.keys()].filter(
        (x) => x.startsWith(`${id}/`) && x.split('/').length === id.split('/').length + 1,
      );

    function pick(id) {
      state.dot = null;
      state.focus = state.focus === id ? null : id;
      light();
      drawBoxes();
      describe();
      dirty = true;
    }
    /** Split a box into its parts, or put the parts back together. */
    function toggle(id) {
      if (state.open.has(id)) {
        for (const x of [...state.open])
          if (x === id || x.startsWith(`${id}/`)) state.open.delete(x);
        state.focus = id;
      } else {
        const parts = children(id);
        if (parts.length === 0) return;
        state.open.add(id);
        state.focus = parts.length === 1 ? parts[0] : null;
      }
      state.dot = null;
      rebuild();
    }

    // ---------- Drawing ----------

    let dirty = true;

    function ribbon(ctx, xa, xb, a0, a1, b0, b1) {
      const n = 12;
      ctx.beginPath();
      for (let k = 0; k <= n; k++)
        ctx.lineTo(xa + (k / n) * (xb - xa), a0 + Dots.ease(k / n) * (b0 - a0));
      for (let k = n; k >= 0; k--)
        ctx.lineTo(xa + (k / n) * (xb - xa), a1 + Dots.ease(k / n) * (b1 - a1));
      ctx.fill();
    }

    function drawRibbons(now) {
      const ctx = canvas.ribbons;
      const { plan, ports, before, since } = scene;
      const s = Dots.ease(progress(since, now));
      ctx.clearRect(0, 0, scene.width, plan.height + 1);
      const shown = state.focus;
      for (const [layer, map] of Object.entries(ports)) {
        ctx.fillStyle = INK[layer];
        for (const [key, p] of map) {
          const [a, b] = [plan.boxes.get(p.from), plan.boxes.get(p.to)];
          const old = before?.[layer]?.get(key);
          const mix = (side) => (old ? old[side] + s * (p[side] - old[side]) : p[side]);
          const near = shown && (p.from === shown || p.to === shown);
          ctx.globalAlpha =
            (old || !before ? 1 : s) * (near ? 0.34 : shown || state.dot ? 0.07 : 0.13);
          const right = b.col > a.col;
          ribbon(
            ctx,
            right ? a.x + a.w : a.x,
            right ? b.x : b.x + b.w,
            mix('a0'),
            mix('a1'),
            mix('b0'),
            mix('b1'),
          );
        }
      }
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = 0.05;
      for (const box of plan.boxes.values())
        if (Dots.isLane(box.id)) ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.globalAlpha = 1;
      if (state.dot) drawRoute(ctx, state.dot, plan);
    }

    function drawRoute(ctx, d, plan) {
      const step = plan.boxWidth + plan.gapWidth;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let k = 0; k < d.exit.length; k++) {
        const [from, to] = [Dots.columnOfStop(d.route[k]), Dots.columnOfStop(d.route[k + 1])];
        const xa = from * step + (to > from ? plan.boxWidth : 0);
        const xb = to * step + (to > from ? 0 : plan.boxWidth);
        for (let j = 0; j <= 16; j++) {
          const x = xa + (j / 16) * (xb - xa);
          const y = d.exit[k] + Dots.ease(j / 16) * (d.enter[k] - d.exit[k]);
          if (j === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    const radius = (layer) => (layer === 'money' ? 2.4 : 2.2) * [0.75, 1, 1.5][state.size];

    function drawDots(now) {
      const ctx = canvas.dots;
      ctx.clearRect(0, 0, scene.width, scene.plan.height + 1);
      const circle = (path, p, r) => {
        path.moveTo(p.x + r, p.y);
        path.arc(p.x, p.y, r, 0, 6.2832);
      };
      for (const layer of LAYERS) {
        if (!state.layers.has(layer)) continue;
        const r = radius(layer);
        const [bright, dim, hollow] = [new Path2D(), new Path2D(), new Path2D()];
        const arriving = new Path2D();
        for (const d of dotsOf[layer]) {
          const p = place(d, now);
          if (!p) continue;
          if (d === state.dot) continue;
          const open = state.blind && unknown(d, p.hop);
          if (d.dim || (state.blind && !open)) circle(dim, p, r);
          else if (open) circle(hollow, p, r + 0.6);
          else if (d.born && now - d.born < CHANGE) circle(arriving, p, r);
          else circle(bright, p, r);
        }
        ctx.fillStyle = ctx.strokeStyle = INK[layer];
        ctx.globalAlpha = state.blind && !state.focus && !state.dot ? 0.4 : 0.2;
        ctx.fill(dim);
        ctx.globalAlpha = 0.5;
        ctx.fill(arriving);
        ctx.globalAlpha = 1;
        ctx.fill(bright);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.4;
        ctx.stroke(hollow);
      }
      leaving = leaving.filter((d) => now - d.left < CHANGE);
      for (const d of leaving) {
        const s = progress(d.left, now);
        ctx.globalAlpha = 1 - s;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.arc(d.x, d.y, radius(d.layer) + 5 * s, 0, 6.2832);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const p = state.dot && place(state.dot, now);
      if (p) {
        ctx.fillStyle = INK[state.dot.layer];
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7, 0, 6.2832);
        ctx.fill();
        ctx.stroke();
      }
    }

    /** Draw the next picture. `seconds` have passed since the last one, or 0 while paused. */
    function frame(now, seconds) {
      if (!scene) return;
      const changing = now - scene.since < CHANGE + 50;
      clock += seconds / SECONDS;
      if (changing || dirty) drawRibbons(now);
      if (changing || dirty || seconds > 0) drawDots(now);
      dirty = false;
    }

    // ---------- Pointer ----------

    const at = (event) => {
      const box = $('dots').getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    function nearestDot({ x, y }, reach) {
      let best = null;
      let distance = reach;
      const now = performance.now();
      for (const layer of LAYERS)
        if (state.layers.has(layer))
          for (const d of dotsOf[layer]) {
            const p = place(d, now);
            if (!p) continue;
            const far = Math.hypot(p.x - x, p.y - y);
            if (far < distance) [best, distance] = [d, far];
          }
      return best;
    }
    function ribbonAt({ x, y }) {
      const { plan, ports } = scene;
      let best = null;
      for (const p of (ports.money ?? new Map()).values()) {
        const [a, b] = [plan.boxes.get(p.from), plan.boxes.get(p.to)];
        const s = (x - a.x - a.w) / (b.x - a.x - a.w);
        if (s < 0 || s > 1) continue;
        const e = Dots.ease(s);
        const [top, bottom] = [p.a0 + e * (p.b0 - p.a0), p.a1 + e * (p.b1 - p.a1)];
        if (y >= top - 1 && y <= bottom + 1 && (!best || p.amount < best.amount)) best = p;
      }
      return best;
    }
    $('dots').addEventListener('pointermove', (event) => {
      const near = nearestDot(at(event), 9);
      $('dots').style.cursor = near ? 'pointer' : 'default';
      const p = ribbonAt(at(event));
      if (p)
        showTip(event, `$${bn(p.amount)} billion a year`, `${long(p.from)} \u2192 ${long(p.to)}`);
      else hideTip();
    });
    stage.addEventListener('pointerleave', hideTip);
    stage.addEventListener('pointerover', (event) => {
      const node = event.target.closest?.('.box');
      if (!node) return;
      const id = [...elements].find(([, x]) => x === node)?.[0];
      const box = scene.plan.boxes.get(id);
      if (box) showTip(event, `$${bn(box.amount)} billion a year`, long(id));
    });
    $('dots').addEventListener('click', (event) => {
      const d = nearestDot(at(event), 18);
      state.focus = null;
      choose(d);
    });

    function choose(d) {
      state.dot = d;
      light();
      drawBoxes();
      describe();
      dirty = true;
    }
    function anyDot() {
      const pool = LAYERS.filter((x) => state.layers.has(x)).flatMap((x) => dotsOf[x]);
      if (pool.length) choose(pool[Math.floor(Math.random() * pool.length)]);
    }
    // ---------- Details under the map ----------
    const everyone = heads(['people']);
    const named = (rows) => rows.map(([id, x]) => [long(id), x]);

    function describe() {
      const panel = $('panel');
      if (state.dot) return panel.replaceChildren(...story(state.dot));
      const id = state.focus;
      const go = (text, run) => el('button', { class: 'go', onclick: run }, text);
      if (!id) {
        const ends = [...sizeNow].filter(
          ([x]) => x.startsWith('end/') && x.split('/').length === 2,
        );
        const ways = channels(amounts, ['people']);
        const raises = ways.some((x) => x[0] === HOW['pay replaced by premiums'] && x[1] > 0);
        return panel.replaceChildren(
          el(
            'div',
            {},
            el('h3', {}, page.policy ? 'The whole system after the change' : 'The whole system'),
            el('div', { class: 'big' }, `${words(total())} a year`),
            el(
              'p',
              {},
              `Households pay nearly all of it in the end. Only a small part is a bill they see. The rest is ${raises ? 'taxes, and raises that turned into insurance premiums' : 'taxes and insurance premiums'}.`,
            ),
            go('Follow a dot', anyDot),
          ),
          bars('How households pay', ways, 'var(--money)'),
          bars('Who gets it in the end', named(ends.sort((a, b) => b[1] - a[1])), 'var(--sky)'),
        );
      }
      const amount = sizeNow.get(id) ?? 0;
      const was = sizeToday.get(id) ?? 0;
      const column = Dots.columnOf(id);
      const members = id.startsWith('people/') ? heads([id]) : 0;
      const per = members
        ? `${usd((amount * 1e6) / members)} for each of ${(members / 1e6).toFixed(1)} million people`
        : `${usd((amount * 1e6) / everyone)} for every person in the country`;
      const parent = id.split('/').slice(0, -1).join('/');
      const parts = children(id).filter((x) => (sizeNow.get(x) ?? 0) > 0);
      const { payers, receivers } = Dots.follow(sim, amounts, id);
      let copied = 0;
      let arriving = 0;
      sim.money.forEach(([, to, , , c], r) => {
        const path = sim.nodes[to][0];
        if (path !== id && !path.startsWith(`${id}/`)) return;
        arriving += amounts[r];
        if (c) copied += amounts[r];
      });
      const note = NOTES[id] ?? NOTES[id.split('/').slice(0, 2).join('/')];
      return panel.replaceChildren(
        el(
          'div',
          {},
          el('h3', {}, long(id)),
          el('div', { class: 'big' }, `${words(amount)} a year`),
          el(
            'p',
            {},
            `${per}.`,
            page.policy && Math.abs(amount - was) >= 500
              ? ` That is ${words(Math.abs(amount - was))} ${amount < was ? 'less' : 'more'} than today.`
              : '',
            copied / arriving > 0.02
              ? ` ${pct(copied / arriving)} of it is copied from the national accounts and not simulated.`
              : '',
          ),
          noted(note, was > 0 ? page.policy : null),
          parts.length > 1 ? go(`Split into ${parts.length} parts`, () => toggle(id)) : '',
          state.open.has(parent) ? go(`Back to ${short(parent)}`, () => toggle(parent)) : '',
        ),
        column === 0 && id !== 'elsewhere'
          ? bars('How they pay', channels(amounts, [id]), 'var(--money)')
          : bars('Who pays it in the end', named(payers), 'var(--money)'),
        column === 4
          ? bars('Which providers it comes through', through(id), 'var(--sky)')
          : bars('Who gets it in the end', named(receivers), 'var(--sky)'),
      );
    }

    /** Money reaching an end box, by the big box just before it. */
    function through(id) {
      const out = new Map();
      sim.money.forEach(([from, to], r) => {
        const path = sim.nodes[to][0];
        if (path !== id && !path.startsWith(`${id}/`)) return;
        const key = Dots.visible(sim.nodes[from][0], new Set());
        out.set(key, (out.get(key) ?? 0) + amounts[r]);
      });
      return named([...out].sort((a, b) => b[1] - a[1]));
    }
    /** The route of one dot, told as steps. */
    function story(d) {
      const path = (n) => sim.nodes[n][0];
      const size = SIZES[state.size][d.layer];
      const ink = `var(--${d.layer})`;
      const steps = d.stops.map((n, k) => {
        if (d.layer === 'money') {
          if (k === d.rows.length) return [long(path(n)), 'It ends here'];
          const [from, to, what, , copied] = sim.money[d.rows[k]];
          return [
            long(path(n)),
            `${verb(sim.what[what], path(from), path(to))}${copied ? ' (copied from the national accounts, not simulated)' : ''}`,
          ];
        }
        if (d.layer === 'patients')
          return [long(path(n)), k === 0 ? 'Get care directly' : 'Give the care'];
        return [
          long(path(n)),
          [
            'Do the work',
            d.stops.length > 2
              ? 'Turn it into care'
              : 'Use it for paperwork, which never reaches a patient',
            'Receive it',
          ][k],
        ];
      });
      const what = {
        money: [
          `${words(size)} a year`,
          'Each stop passes the money on. The next stop is drawn at random, in proportion to where the money really goes.',
        ],
        patients: [
          `${size} million visits, stays or prescriptions`,
          'Patients and care meet directly. Only the money takes the long way around.',
        ],
        work: [
          `${comma(size * 1000)} jobs`,
          'Work is shared out over patients in proportion to the care they get. Doctors who own their practice are missing, because wage surveys leave them out.',
        ],
      }[d.layer];
      return [
        el(
          'div',
          {},
          el('h3', {}, 'One dot'),
          el('div', { class: 'big' }, what[0]),
          el('p', {}, what[1]),
          el('button', { class: 'go', onclick: anyDot }, 'Follow another'),
          el('button', { class: 'go', onclick: () => choose(null) }, 'Stop following'),
        ),
        el(
          'ol',
          { class: 'story', style: `--c:${ink}` },
          steps.map(([where, does]) => el('li', {}, where, el('em', {}, does))),
        ),
      ];
    }
    /** Money that the model copies from the accounts, and money it loses track of. */
    function blindSpots() {
      let copied = 0;
      let lost = 0;
      sim.money.forEach(([, to, , , c], r) => {
        if (c) copied += amounts[r];
        if (sim.nodes[to][0] === 'end/untraced') lost += amounts[r];
      });
      return [
        el('b', {}, 'Hollow dots are what the simulation does not explain. '),
        `${words(copied)} is copied from the national accounts because no simulated person generates it, and ${words(lost)} leaves providers for services the data cannot trace.`,
      ];
    }

    // ---------- Words above the map, and controls ----------

    const total = () =>
      Dots.sum(
        [...sizeNow].filter(([x]) => x === 'elsewhere' || /^people\/\w+$/.test(x)).map((r) => r[1]),
      );

    function tell() {
      const p = page.policy;
      const text = [];
      if (p) {
        const move = Math.abs(p.change) < 10 ? 'barely changes' : p.change < 0 ? 'falls' : 'rises';
        text.push(
          `${p.plain} `,
          el(
            'b',
            {},
            `National spending ${move}${move === 'barely changes' ? '' : ` by $${comma(Math.abs(p.change))} billion a year, ${pct((p.change * 1000) / sim.total, 1)}`}`,
          ),
          ` (${rangeText(p)}).`,
          ` ${careText(p)}`,
          ' Dashed outlines show today\u2019s size, and people stay in the group they belong to today. ',
        );
      } else if (!state.blind)
        text.push(
          el('b', {}, `Today: ${words(sim.total)} a year`),
          `, or ${usd((sim.total * 1e6) / everyone)} for every person. Each pink dot carries money from the household that pays it to whoever ends up with it. Patients, in blue, go straight to care. Pick a box to look inside it, or a dot to follow it.`,
        );
      if (state.blind) text.push(...blindSpots());
      $('map-text').replaceChildren(...text);
    }

    $('size').addEventListener('change', (event) => {
      state.size = Number(event.target.value);
      rebuild();
      page.legend();
    });
    $('blind').addEventListener('click', () => {
      state.blind = !state.blind;
      $('blind').setAttribute('aria-pressed', String(state.blind));
      tell();
      dirty = true;
    });
    $('heads').append(...HEADS.map((x) => el('span', {}, x)));

    return {
      layers: state.layers,
      screen: stage,
      describe,
      frame,
      legend() {
        const s = SIZES[state.size];
        return {
          money: `1 dot = $${s.money / 1000} billion a year`,
          patients: `1 dot = ${s.patients} million visits, prescriptions`,
          work: `1 dot = ${comma(s.work * 1000)} jobs`,
        };
      },
      /** Another layer was switched on or off. */
      relayer() {
        if (state.dot && !state.layers.has(state.dot.layer)) state.dot = null;
        rebuild();
      },
      resize() {
        if (stage.clientWidth && stage.clientWidth !== scene?.width) rebuild(false);
      },
      /** Show the policy the page has chosen. */
      update() {
        rebuild();
        tell();
      },
      save: () => ({
        size: state.size,
        open: [...state.open],
        layers: [...state.layers],
        focus: state.focus,
        blind: state.blind,
      }),
      load(kept) {
        state.size = kept?.size ?? (innerWidth < 800 ? 2 : 1);
        state.open = new Set(kept?.open ?? []);
        state.focus = kept?.focus ?? null;
        state.blind = kept?.blind ?? false;
        if (kept?.layers) {
          state.layers.clear();
          for (const x of kept.layers) state.layers.add(x);
        }
        $('size').value = String(state.size);
        $('blind').setAttribute('aria-pressed', String(state.blind));
      },
    };
  }
  return { open };
})();
