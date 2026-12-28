// Logic behind the moving-dots page: which route each dot takes and where every box sits.
// Nothing here draws or touches the page, so the tests can load it too.
//
// A dot is a fixed amount of money, visits or jobs. Its route is chosen once, at full detail
// (this insurer, that hospital service). Opening or closing a box only changes how much of
// the route is shown, so a dot never changes its story when the picture changes.
globalThis.Dots = (() => {
  const COLUMN = {
    people: 0,
    elsewhere: 0,
    employers: 1,
    government: 1,
    payer: 2,
    provider: 3,
    end: 4,
  };
  const columnOf = (path) => COLUMN[path.split('/', 1)[0]];
  const LAST = 4;

  /** Top-to-bottom order in each column. Lanes are gaps that money or patients pass through. */
  const ORDER = [
    [
      'people/employer',
      'people/nongroup',
      'people/medicare',
      'people/medicareAdvantage',
      'people/medicaid',
      'people/chip',
      'people/military',
      'people/uninsured',
      'elsewhere',
    ],
    [
      'lane/care',
      'employers',
      'lane/premiums',
      'government/federal',
      'government/state',
      'lane/gifts',
      'lane/direct',
    ],
    [
      'lane/care',
      'payer/private',
      'payer/medicare',
      'payer/medicaid',
      'payer/military',
      'payer/other',
      'payer/publicHealth',
      'payer/investment',
      'lane/direct',
    ],
    [
      'lane/admin',
      'provider/hospital',
      'provider/physician',
      'provider/clinics',
      'provider/drugs',
      'provider/other',
      'provider/longTerm',
      'provider/publicHealth',
      'provider/investment',
    ],
    [
      'end/insurers',
      'end/doctors',
      'end/nurses',
      'end/caregivers',
      'end/office',
      'end/support',
      'end/drugCompanies',
      'end/suppliers',
      'end/buildings',
      'end/owners',
      'end/untraced',
    ],
  ];

  const isLane = (id) => id.startsWith('lane/');
  /** The name of a box or lane without its column. */
  const plain = (id) => id.split('@', 1)[0];

  /** Random numbers that repeat for the same text, so the same settings draw the same dots. */
  function random(text) {
    let h = 1779033703;
    for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 3432918353);
    return () => {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const sum = (list) => list.reduce((s, x) => s + x, 0);

  /** Deal out n dots over a list of amounts, evenly, so every group gets its share within one dot. */
  function spread(n, amounts, start) {
    const total = sum(amounts);
    const out = [];
    let k = 0;
    let reached = amounts[0] ?? 0;
    for (let i = 0; i < n; i++) {
      const target = ((i + start) / n) * total;
      while (target >= reached && k < amounts.length - 1) reached += amounts[++k];
      out.push(k);
    }
    return out;
  }

  const shuffle = (list, rng) => {
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
  };
  const group = (map, key, value) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };

  /** $ millions on every money route, today or under a policy. */
  function amountsUnder(sim, policy) {
    const out = sim.money.map((row) => row[3]);
    if (policy)
      for (let k = 0; k < policy.patch.length; k += 2) out[policy.patch[k]] = policy.patch[k + 1];
    return out;
  }

  /** Money dots. `rows[k]` is the money route used between stop k and stop k + 1. */
  function moneyDots(sim, amounts, size) {
    const path = (n) => sim.nodes[n][0];
    const out = new Map();
    const receives = new Set();
    sim.money.forEach(([from, to], r) => {
      if (!(amounts[r] > 0)) return;
      group(out, from, r);
      receives.add(to);
    });
    const sources = [...out.keys()]
      .filter((n) => !receives.has(n))
      .sort((a, b) => (path(a) < path(b) ? -1 : 1));
    const leaving = sources.map((n) => sum(out.get(n).map((r) => amounts[r])));
    const n = Math.round(sum(leaving) / size);
    const dots = spread(n, leaving, 0.5).map((k) => ({
      layer: 'money',
      stops: [sources[k]],
      rows: [],
    }));
    for (let column = 0; column < LAST; column++) {
      const waiting = new Map();
      for (const d of dots) {
        const at = d.stops[d.stops.length - 1];
        if (columnOf(path(at)) === column) group(waiting, at, d);
      }
      for (const [at, list] of waiting) {
        const rng = random(path(at));
        shuffle(list, rng);
        const rows = out.get(at);
        const chosen = spread(
          list.length,
          rows.map((r) => amounts[r]),
          rng(),
        );
        list.forEach((d, i) => {
          d.rows.push(rows[chosen[i]]);
          d.stops.push(sim.money[rows[chosen[i]]][1]);
        });
      }
    }
    return dots;
  }

  /** Patient dots: visits, stays and prescriptions, straight from a person to a provider. */
  function patientDots(sim, size) {
    const visits = sim.care.map((row) => row[2]);
    return spread(Math.round(sum(visits) / size), visits, 0.5).map((k) => ({
      layer: 'patients',
      stops: [sim.care[k][0], sim.care[k][1]],
      rows: [k],
    }));
  }

  /**
   * Work dots: from a kind of worker to a workplace, and on to the patients served there.
   * Paperwork stops at the workplace, because it never reaches a patient.
   */
  function workDots(sim, size) {
    const path = (n) => sim.nodes[n][0];
    const jobs = sim.work.map((row) => row[2]);
    const at = new Map();
    spread(Math.round(sum(jobs) / size), jobs, 0.5).forEach((k) => group(at, k, k));
    const dots = [];
    for (const [k, list] of at) {
      const [worker, place] = sim.work[k];
      const served = sim.care.filter(
        ([, to]) => path(to) === path(place) || path(to).startsWith(`${path(place)}/`),
      );
      if (served.length === 0) {
        list.forEach(() => dots.push({ layer: 'work', stops: [worker, place], rows: [k] }));
        continue;
      }
      const reaches = path(worker) !== 'end/office';
      const chosen = spread(
        list.length,
        served.map((row) => row[3]),
        random(`${path(worker)}${path(place)}`)(),
      );
      for (const c of chosen)
        dots.push({
          layer: 'work',
          stops: reaches ? [worker, served[c][1], served[c][0]] : [worker, served[c][1]],
          rows: [k],
        });
    }
    return dots;
  }

  /** The box a path is shown in, given which boxes are open. */
  function visible(path, open) {
    const parts = path.split('/');
    if (parts.length === 1) return path;
    let id = `${parts[0]}/${parts[1]}`;
    for (let d = 2; d < parts.length && open.has(id); d++) id += `/${parts[d]}`;
    return id;
  }

  /** The lane a dot uses when it passes a column without stopping. */
  function laneFor(layer, from, to) {
    if (layer !== 'money') return from.startsWith('end/') ? 'lane/admin' : 'lane/care';
    if (from.startsWith('payer/')) return 'lane/admin';
    if (from === 'elsewhere') return 'lane/gifts';
    return to.startsWith('provider/') ? 'lane/direct' : 'lane/premiums';
  }

  /** Every stop in order, one per column, lanes included. */
  function route(layer, paths, open) {
    const out = [];
    for (let k = 0; k < paths.length; k++) {
      const here = visible(paths[k], open);
      if (k > 0) {
        const step = columnOf(paths[k]) > columnOf(paths[k - 1]) ? 1 : -1;
        for (let c = columnOf(paths[k - 1]) + step; c !== columnOf(paths[k]); c += step)
          out.push(`${laneFor(layer, paths[k - 1], paths[k])}@${c}`);
      }
      out.push(here);
    }
    return out;
  }

  const columnOfStop = (id) => (isLane(id) ? Number(id.split('@')[1]) : columnOf(id));

  /** Money between neighbouring boxes, and money through every box, at the chosen detail. */
  function network(sim, amounts, open) {
    const links = new Map();
    const through = new Map();
    sim.money.forEach(([from, to, , , copied], r) => {
      const amount = amounts[r];
      if (!(amount > 0)) return;
      const stops = route('money', [sim.nodes[from][0], sim.nodes[to][0]], open);
      for (let k = 1; k < stops.length; k++) {
        const key = `${stops[k - 1]}>${stops[k]}`;
        let link = links.get(key);
        if (!link)
          links.set(key, (link = { from: stops[k - 1], to: stops[k], amount: 0, copied: 0 }));
        link.amount += amount;
        if (copied) link.copied += amount;
        // Count money once per box: where it arrives, or where it starts.
        through.set(stops[k], (through.get(stops[k]) ?? 0) + amount);
      }
      if (columnOf(stops[0]) === 0) through.set(stops[0], (through.get(stops[0]) ?? 0) + amount);
    });
    return { links, through };
  }

  /** Sort key: position of the big box in its column, then children by today's size. */
  function sorter(sizeToday) {
    const rank = (id) => {
      const parts = plain(id).split('/');
      const top = parts.slice(0, 2).join('/');
      const keys = [ORDER[columnOfStop(id)].indexOf(top)];
      for (let d = 3; d <= parts.length; d++) {
        const last = parts[d - 1];
        keys.push(
          last === 'rest'
            ? Infinity
            : parts[0] === 'people'
              ? Number(last)
              : -(sizeToday.get(parts.slice(0, d).join('/')) ?? 0),
        );
      }
      return keys;
    };
    return (a, b) => {
      const [x, y] = [rank(a), rank(b)];
      for (let k = 0; k < Math.max(x.length, y.length); k++) {
        const d = (x[k] ?? 0) - (y[k] ?? 0);
        if (d !== 0 && !Number.isNaN(d)) return d;
      }
      return a < b ? -1 : 1;
    };
  }

  /** Size of every box at every level of detail, for ordering and for the details panel. */
  function sizes(sim, amounts) {
    const out = new Map();
    sim.money.forEach(([from, to], r) => {
      const add = (path) => {
        const parts = path.split('/');
        for (let d = Math.min(2, parts.length); d <= parts.length; d++) {
          const id = parts.slice(0, d).join('/');
          out.set(id, (out.get(id) ?? 0) + amounts[r]);
        }
      };
      add(sim.nodes[to][0]);
      if (columnOf(sim.nodes[from][0]) === 0) add(sim.nodes[from][0]);
    });
    return out;
  }

  const HEADER = 20;
  const SMALL = 20;
  const CARE_LANE = 40;

  /**
   * Place the boxes. Height is proportional to money, except that very small boxes are drawn
   * tall enough to read. Under a policy a box keeps its slot from today and `fill` shows how
   * much of it is left, so the change is visible where it happens.
   */
  function layout({ now, today, sizeToday, width, perMillion, careLane }) {
    const boxWidth = Math.max(96, Math.min(148, width * 0.13));
    const gapWidth = (width - 5 * boxWidth) / 4;
    const order = sorter(sizeToday);
    const columns = Array.from({ length: 5 }, () => []);
    for (const id of new Set([...now.through.keys(), ...today.through.keys()]))
      columns[columnOfStop(id)].push(id);
    if (careLane) for (const c of [1, 2]) columns[c].push(`lane/care@${c}`);

    const boxes = new Map();
    const headers = [];
    const drafts = columns.map((ids) => {
      ids.sort(order);
      const items = [];
      let previous = [];
      for (const id of ids) {
        const parts = id.split('/');
        const inside = [];
        for (let d = 2; d < parts.length; d++) inside.push(parts.slice(0, d).join('/'));
        const amount = now.through.get(id) ?? 0;
        const was = today.through.get(id) ?? 0;
        const biggest = Math.max(amount, was);
        const slot = plain(id) === 'lane/care' ? CARE_LANE : Math.max(SMALL, biggest * perMillion);
        items.push({
          id,
          amount,
          was,
          slot,
          fill: plain(id) === 'lane/care' ? slot : (slot * amount) / biggest,
          opened: inside.filter((x) => !previous.includes(x)),
          loose: !(inside.length > 0 && previous.length > 0 && inside[0] === previous[0]),
        });
        previous = inside;
      }
      return items;
    });
    const gap = (item, k) => (k === 0 ? 0 : item.loose ? 8 : 3);
    const heights = drafts.map((items) =>
      sum(items.map((x, k) => x.slot + gap(x, k) + x.opened.length * HEADER)),
    );
    const height = Math.max(...heights);
    drafts.forEach((items, col) => {
      const joints = items.filter((x, k) => k > 0 && x.loose).length;
      const extra = joints ? (height - heights[col]) / joints : 0;
      const x = col * (boxWidth + gapWidth);
      let y = joints ? 0 : (height - heights[col]) / 2;
      items.forEach((item, k) => {
        y += gap(item, k) + (k > 0 && item.loose ? extra : 0);
        for (const id of item.opened) {
          headers.push({ id, col, x, y, w: boxWidth });
          y += HEADER;
        }
        const { id, amount, was, slot, fill } = item;
        boxes.set(id, { id, col, x, y, w: boxWidth, h: slot, fill, amount, was });
        y += slot;
      });
    });
    return { boxes, headers, height, boxWidth, gapWidth };
  }

  /** Where each link leaves one box and enters the next, stacked so that links do not cross. */
  function ports(links, boxes) {
    const out = new Map();
    const leaving = new Map();
    const arriving = new Map();
    for (const link of links.values()) {
      group(leaving, link.from, link);
      group(arriving, link.to, link);
      out.set(`${link.from}>${link.to}`, { ...link, a0: 0, a1: 0, b0: 0, b1: 0 });
    }
    const stack = (sides, other, start, end) => {
      for (const [id, list] of sides) {
        const box = boxes.get(id);
        if (!box) continue;
        list.sort((p, q) => boxes.get(p[other]).y - boxes.get(q[other]).y);
        const total = sum(list.map((l) => l.amount));
        let y = box.y;
        for (const l of list) {
          const port = out.get(`${l.from}>${l.to}`);
          port[start] = y;
          y += (box.fill * l.amount) / total;
          port[end] = y;
        }
      }
    };
    stack(leaving, 'to', 'a0', 'a1');
    stack(arriving, 'from', 'b0', 'b1');
    return out;
  }

  /** How many dots use each link, for patients and work, whose links have no money of their own. */
  function countLinks(dots, sim, open) {
    const links = new Map();
    for (const d of dots) {
      const stops = route(
        d.layer,
        d.stops.map((n) => sim.nodes[n][0]),
        open,
      );
      for (let k = 1; k < stops.length; k++) {
        const key = `${stops[k - 1]}>${stops[k]}`;
        const link = links.get(key);
        if (link) link.amount += 1;
        else links.set(key, { from: stops[k - 1], to: stops[k], amount: 1, copied: 0 });
      }
    }
    return links;
  }

  const fraction = (x) => x - Math.floor(x);

  /**
   * Give every dot its path on screen: the heights at which it leaves and enters each box.
   * Heights and starting times are spread evenly, with enough noise to hide the pattern.
   */
  function trace(dots, sim, open, portsOf) {
    const used = new Map();
    const noise = random(dots[0]?.layer ?? '');
    const spacing = 1 / Math.sqrt(dots.length || 1);
    dots.forEach((d, i) => {
      const paths = d.stops.map((n) => sim.nodes[n][0]);
      d.phase ??= fraction((i + 1) * 0.7548776662466927 + (noise() - 0.5) * 2 * spacing);
      d.route = route(d.layer, paths, open);
      // Which step of the full-detail route each hop on screen belongs to.
      d.leg = paths
        .slice(1)
        .flatMap((p, k) => Array(Math.abs(columnOf(p) - columnOf(paths[k]))).fill(k));
      d.exit = [];
      d.enter = [];
      for (let k = 1; k < d.route.length; k++) {
        const key = `${d.route[k - 1]}>${d.route[k]}`;
        const nth = used.get(key) ?? 0;
        used.set(key, nth + 1);
        const f = fraction((nth + 1) * 0.5698402909980532);
        const p = portsOf.get(key);
        d.exit.push(p.a0 + f * (p.a1 - p.a0));
        d.enter.push(p.b0 + f * (p.b1 - p.b0));
      }
    });
  }

  const ease = (s) => s * s * (3 - 2 * s);

  /**
   * Position of a dot, where time 0 to 1 is one trip across the whole map. Every dot sets off
   * once per trip, so a stream looks as dense as it is large. Dots with a short route arrive
   * early and wait out of sight: null.
   */
  function position(d, time, { boxWidth, gapWidth }) {
    const step = boxWidth + gapWidth;
    const first = columnOfStop(d.route[0]);
    const last = columnOfStop(d.route[d.route.length - 1]);
    const direction = last > first ? 1 : -1;
    const hops = d.route.length - 1;
    const travelled = fraction(time + d.phase) * (LAST * step - boxWidth);
    if (travelled > hops * step - boxWidth) return null;
    const hop = Math.min(hops - 1, Math.floor(travelled / step));
    const into = travelled - hop * step;
    const start = first * step + (direction > 0 ? boxWidth : 0);
    const x = start + direction * travelled;
    if (into <= gapWidth) {
      const s = ease(into / gapWidth);
      return { x, y: d.exit[hop] + s * (d.enter[hop] - d.exit[hop]), hop, moving: true };
    }
    // Crossing a column: through a lane in the open, or out of sight behind a box.
    const s = (into - gapWidth) / boxWidth;
    return { x, y: d.enter[hop] + s * (d.exit[hop + 1] - d.enter[hop]), hop, moving: false };
  }

  /**
   * Follow money from one or more boxes to both ends of the network, assuming it mixes in every
   * box. Returns who paid it in the first place and who receives it in the end.
   */
  function follow(sim, amounts, ids) {
    const path = (n) => sim.nodes[n][0];
    const inside = (n) => [ids].flat().some((x) => path(n) === x || path(n).startsWith(`${x}/`));
    const into = new Map();
    const out = new Map();
    sim.money.forEach(([from, to], r) => {
      if (!(amounts[r] > 0)) return;
      group(out, from, r);
      group(into, to, r);
    });
    const total = (rows) => sum((rows ?? []).map((r) => amounts[r]));
    const walk = (next, side, columns) => {
      const reach = new Map();
      sim.nodes.forEach((_, n) => {
        if (inside(n)) reach.set(n, Math.max(total(out.get(n)), total(into.get(n))));
      });
      for (const column of columns)
        for (const [n, amount] of [...reach]) {
          if (columnOf(path(n)) !== column || !next.has(n)) continue;
          const all = total(next.get(n));
          for (const r of next.get(n)) {
            const other = sim.money[r][side];
            reach.set(other, (reach.get(other) ?? 0) + (amount * amounts[r]) / all);
          }
          reach.delete(n);
        }
      const ends = new Map();
      for (const [n, amount] of reach) {
        const key = visible(path(n), new Set());
        if (!(amount > 0) || inside(n)) continue;
        ends.set(key, (ends.get(key) ?? 0) + amount);
      }
      return [...ends].sort((a, b) => b[1] - a[1]);
    };
    return { payers: walk(into, 0, [4, 3, 2, 1]), receivers: walk(out, 1, [0, 1, 2, 3]) };
  }

  /** Amounts as whole parts of 100, or of another number, that still add up to it. */
  function ofHundred(amounts, total = 100) {
    const exact = amounts.map((x) => (total * x) / sum(amounts));
    const parts = exact.map(Math.floor);
    const byRest = exact.map((x, k) => [x - parts[k], k]).sort((a, b) => b[0] - a[0]);
    for (const [, k] of byRest.slice(0, total - sum(parts))) parts[k]++;
    return parts;
  }

  return {
    amountsUnder,
    columnOf,
    columnOfStop,
    countLinks,
    ease,
    follow,
    isLane,
    layout,
    moneyDots,
    network,
    ofHundred,
    patientDots,
    plain,
    ports,
    position,
    random,
    route,
    sizes,
    spread,
    sum,
    trace,
    visible,
    workDots,
  };
})();
