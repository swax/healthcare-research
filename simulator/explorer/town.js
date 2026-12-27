// The town: where everything stands, which streets lead there, and who is on them at any moment.
// Nothing here draws or touches the page, so the tests can load it too.
//
// Everything follows from the clock. Each resident's year is laid out once, from what the
// simulation says they did, so the page can jump to any moment, or run faster or slower, and
// always show the same people on the same errands.
globalThis.Town = (() => {
  const { random, spread, sum } = globalThis.Dots;

  // ---------- The ground, measured in tiles ----------

  /** Middle of each street. Streets run both ways across the town and are one tile wide. */
  const STREETS = [2.5, 7.5, 12.5, 17.5, 22.5];
  const N = STREETS.length;
  /** Blocks of homes, in an order where each touches the next, so neighborhoods stay whole. */
  const BLOCKS = [
    ...[
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 3],
    ],
    ...[
      [1, 2],
      [2, 2],
      [2, 1],
      [3, 1],
      [3, 0],
      [2, 0],
    ],
  ];
  const PLOTS = 7; // homes along each side of a block

  /** Neighborhoods, by how most adults in a home are covered. `covers` are coverage codes. */
  const GROUPS = [
    { id: 'people/employer', name: 'Job insurance', covers: [1], paths: ['people/employer'] },
    {
      id: 'people/nongroup',
      name: 'Own plan, military',
      covers: [2, 7],
      paths: ['people/nongroup', 'people/military'],
    },
    { id: 'people/uninsured', name: 'Uninsured', covers: [0], paths: ['people/uninsured'] },
    {
      id: 'people/medicaid',
      name: 'Medicaid',
      covers: [3, 4],
      paths: ['people/medicaid', 'people/chip'],
    },
    {
      id: 'people/medicare',
      name: 'Medicare',
      covers: [5, 6],
      paths: ['people/medicare', 'people/medicareAdvantage'],
    },
  ];

  /**
   * Buildings with a part in health care. Those that pay stand along the left edge, those that
   * give care along the right. Each part is a box: [start, end, back, front, relative height].
   * Start and end run along the edge from `at`; back and front run away from it.
   */
  const CLINIC = 'provider/clinics';
  const LABS = 'provider/publicHealth';
  const SITES = [
    {
      id: 'payer/private',
      name: 'Insurers',
      edge: 'left',
      at: 1.3,
      paths: ['payer/private'],
      split: ['blue', 'united', 'aetna', 'cigna', 'kaiser', 'regional'],
      length: 5,
    },
    {
      id: 'payer/medicare',
      name: 'Medicare',
      edge: 'left',
      at: 6.8,
      paths: ['payer/medicare'],
      parts: [[0, 2.1, 0.1, 1.75, 1]],
    },
    {
      id: 'payer/medicaid',
      name: 'Medicaid',
      edge: 'left',
      at: 9.3,
      paths: ['payer/medicaid'],
      parts: [[0, 1.9, 0.1, 1.75, 1]],
    },
    {
      id: 'payer/other',
      name: 'Other programs',
      edge: 'left',
      at: 11.6,
      paths: ['payer/other', 'payer/military', 'payer/publicHealth', 'payer/investment'],
      parts: [[0, 1.8, 0.1, 1.75, 1]],
    },
    {
      id: 'government/federal',
      name: 'Town hall',
      edge: 'left',
      at: 13.9,
      paths: ['government/federal', 'government/state'],
      parts: [[0, 3.9, 0, 1.75, 1]],
    },
    {
      id: 'employers',
      name: 'Employers',
      edge: 'left',
      at: 18.3,
      paths: ['employers'],
      parts: [
        [0, 1.4, 0.1, 1.7, 1.5],
        [1.6, 4.3, 0.1, 1.7, 0.7],
      ],
    },
    {
      id: 'provider/hospital',
      name: 'Hospital',
      edge: 'right',
      at: 2.7,
      paths: ['provider/hospital'],
      parts: [
        [0, 1.05, 0.15, 1.6, 0.62],
        [1.05, 2.55, 0, 1.7, 1.25],
        [2.55, 3.6, 0.15, 1.6, 0.62],
      ],
    },
    {
      id: 'provider/physician',
      name: 'Doctors',
      edge: 'right',
      at: 7.1,
      paths: ['provider/physician'],
      parts: [
        [0, 0.9, 0.2, 1.6, 1],
        [1.05, 1.95, 0.2, 1.6, 0.7],
        [2.1, 3, 0.2, 1.6, 1.15],
        [3.15, 4, 0.2, 1.6, 0.6],
      ],
    },
    // Only there when a policy opens it.
    {
      id: CLINIC,
      name: 'Quick clinic',
      edge: 'right',
      at: 11.22,
      paths: ['provider/clinics'],
      parts: [[0, 0.56, 1.05, 1.9, 1]],
    },
    {
      id: 'provider/drugs',
      name: 'Pharmacy',
      edge: 'right',
      at: 11.9,
      paths: ['provider/drugs', 'provider/other/nondurable'],
      parts: [[0, 1.8, 0.2, 1.6, 1]],
    },
    {
      id: 'provider/other',
      name: 'Dentists, therapists',
      edge: 'right',
      at: 14.4,
      paths: ['provider/other/dental', 'provider/other/otherProf', 'provider/other/dme'],
      parts: [
        [0, 0.8, 0.3, 1.6, 1],
        [0.95, 1.75, 0.3, 1.6, 0.7],
        [1.9, 2.7, 0.3, 1.6, 0.9],
      ],
    },
    {
      id: 'provider/longTerm',
      name: 'Nursing, home care',
      edge: 'right',
      at: 17.7,
      paths: ['provider/longTerm'],
      parts: [
        [0, 1.9, 0.3, 1.6, 0.8],
        [2.05, 3.4, 0.3, 1.6, 1.1],
      ],
    },
    {
      id: LABS,
      name: 'Labs, public health',
      edge: 'right',
      at: 21.6,
      paths: ['provider/publicHealth', 'provider/investment'],
      parts: [[0, 1.5, 0.3, 1.5, 1]],
    },
  ];
  /** Sites that give care, in the order of PLACES in src/town.ts. */
  const CARE = [
    'provider/hospital',
    'provider/physician',
    'provider/drugs',
    'provider/other',
    'provider/longTerm',
  ];
  /** Where a bill comes from, by place. A quick clinic counts as one place more. */
  const GIVES = [...CARE, CLINIC];
  const INSURERS = 'payer/private';
  /** Where a bill goes, by payer code: private plans, Medicare, Medicaid, CHIP, military. */
  const PAYER = [
    null,
    INSURERS,
    'payer/medicare',
    'payer/medicaid',
    'payer/medicaid',
    'payer/other',
    'payer/other',
    'payer/other',
  ];
  const UNPAID = 8;
  /** The roads out of town: money that leaves, and outside money that comes in. */
  const OUT = 'out';
  const IN = 'elsewhere';
  const ROADS = { [OUT]: [27, 2.5], [IN]: [2.5, 27] };

  const inside = (path, paths) => paths.some((p) => path === p || path.startsWith(`${p}/`));
  const siteOf = (path) => SITES.find((s) => inside(path, s.paths));

  // ---------- Streets ----------

  const crossing = (n) => [STREETS[Math.floor(n / N)], STREETS[n % N]];
  const node = (i, j) => i * N + j;
  const built = new Set(BLOCKS.map(([i, j]) => `${i},${j}`));
  /** Crossings one step away: first those reached by moving along x, then along y. */
  const neighbors = Array.from({ length: N * N }, (_, n) => {
    const [i, j] = [Math.floor(n / N), n % N];
    // A piece of street exists along an edge with buildings, or beside a block of homes.
    const alongX = (k) => j === 0 || built.has(`${k},${j - 1}`) || built.has(`${k},${j}`);
    const alongY = (k) => i === 0 || built.has(`${i - 1},${k}`) || built.has(`${i},${k}`);
    const out = [];
    if (i > 0 && alongX(i - 1)) out.push([node(i - 1, j), 0]);
    if (i < N - 1 && alongX(i)) out.push([node(i + 1, j), 0]);
    if (j > 0 && alongY(j - 1)) out.push([node(i, j - 1), 1]);
    if (j < N - 1 && alongY(j)) out.push([node(i, j + 1), 1]);
    return out;
  });
  /** Every piece of street, as the two crossings it joins. */
  const PIECES = neighbors.flatMap((list, n) =>
    list.filter(([m]) => m > n).map(([m]) => [crossing(n), crossing(m)]),
  );
  /** steps[target][n]: pieces of street between two crossings. */
  const steps = neighbors.map((_, target) => {
    const far = Array(N * N).fill(Infinity);
    far[target] = 0;
    const queue = [target];
    for (const n of queue)
      for (const [m] of neighbors[n])
        if (far[m] === Infinity) {
          far[m] = far[n] + 1;
          queue.push(m);
        }
    return far;
  });

  const gap = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
  /** Place beside a street: `at` is the door, `curb` the spot on the street in front of it. */
  const beside = (at, axis, line, along) => {
    const piece = Math.max(
      0,
      STREETS.findLastIndex((x) => x <= along),
    );
    const [p, q] = [Math.min(piece, N - 2), Math.min(piece, N - 2) + 1];
    const curb = axis === 'x' ? [STREETS[line], along] : [along, STREETS[line]];
    const ends = axis === 'x' ? [node(line, p), node(line, q)] : [node(p, line), node(q, line)];
    return { at, curb, street: `${axis}${line}:${p}`, ends };
  };

  /** Shortest way along the streets. `turn` picks between equally short ones. */
  function route(a, b, turn = 0) {
    const points = [a.at, a.curb];
    if (a.street !== b.street) {
      let best = null;
      for (const p of a.ends)
        for (const q of b.ends) {
          const length = gap(a.curb, crossing(p)) + 5 * steps[q][p] + gap(crossing(q), b.curb);
          if (!best || length < best.length - 1e-6) best = { length, p, q };
        }
      let n = best.p;
      points.push(crossing(n));
      while (n !== best.q) {
        const closer = neighbors[n].filter(([m]) => steps[best.q][m] < steps[best.q][n]);
        n = (closer.find(([, axis]) => axis === turn) ?? closer[0])[0];
        points.push(crossing(n));
      }
    }
    points.push(b.curb, b.at);
    return points.filter((p, k) => k === 0 || gap(p, points[k - 1]) > 1e-6);
  }

  /** A route kept to one side of the street, so that the two directions do not collide. */
  function walk(points, side) {
    const step = (p, q) => [Math.sign(q[0] - p[0]), Math.sign(q[1] - p[1])];
    const last = points.length - 1;
    const line = points.map((p, k) => {
      if (k === 0 || k === last) return p;
      const [a, b] = [step(points[k - 1], p), step(p, points[k + 1])];
      const straight = a[0] === b[0] && a[1] === b[1];
      const n = straight ? [-a[1], a[0]] : [-a[1] - b[1], a[0] + b[0]];
      return [p[0] + side * n[0], p[1] + side * n[1]];
    });
    const reach = [0];
    for (let k = 1; k <= last; k++)
      reach.push(
        reach[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]),
      );
    return { line, reach, length: reach[last] };
  }
  /** Where someone is after walking a share of a route. */
  function spot({ line, reach, length }, share) {
    const s = Math.max(0, Math.min(1, share)) * length;
    let k = 1;
    while (k < line.length - 1 && reach[k] < s) k++;
    const f = reach[k] > reach[k - 1] ? (s - reach[k - 1]) / (reach[k] - reach[k - 1]) : 1;
    const [p, q] = [line[k - 1], line[k]];
    return {
      x: p[0] + f * (q[0] - p[0]),
      y: p[1] + f * (q[1] - p[1]),
      alongX: Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]),
    };
  }

  // ---------- Homes ----------

  /** Give every home a plot in its neighborhood, larger homes together. */
  function settle(sim) {
    const { homes, residents } = sim.town;
    const rng = random('plots');
    let first = 0;
    const list = homes.map(([income, size, band]) => {
      const people = Array.from({ length: size }, (_, k) => first + k);
      first += size;
      const adults = people.filter((i) => residents[i][0] >= 18);
      const votes = GROUPS.map(
        (g) =>
          (adults.length ? adults : people).filter((i) => g.covers.includes(residents[i][3]))
            .length,
      );
      return { income, band, people, group: votes.indexOf(Math.max(...votes)) };
    });
    const crowd = GROUPS.map((_, g) => list.filter((x) => x.group === g));
    const share = crowd.map((x) => Math.max(1, Math.ceil(x.length / PLOTS ** 2)));
    while (sum(share) < BLOCKS.length) {
      const density = crowd.map((x, g) => x.length / share[g]);
      share[density.indexOf(Math.max(...density))] += 1;
    }
    // Homes line the streets first. What is left in the middle of a block becomes garden.
    const plots = Array.from({ length: PLOTS ** 2 }, (_, k) => [Math.floor(k / PLOTS), k % PLOTS]);
    const edge = ([u, v]) => Math.min(u, v, PLOTS - 1 - u, PLOTS - 1 - v);
    const center = ([i, j], [u, v]) => [
      STREETS[i] + 0.5 + ((u + 0.5) * 4) / PLOTS,
      STREETS[j] + 0.5 + ((v + 0.5) * 4) / PLOTS,
    ];
    const trees = [];
    let block = 0;
    const groups = GROUPS.map((g, x) => {
      const blocks = BLOCKS.slice(block, (block += share[x]));
      const mine = crowd[x].sort((a, b) => b.income - a.income);
      blocks.forEach((b, k) => {
        const from = Math.round((k * mine.length) / blocks.length);
        const here = mine.slice(from, Math.round(((k + 1) * mine.length) / blocks.length));
        const order = plots
          .map((p) => ({ p, rank: edge(p) + 0.9 * rng() }))
          .sort((p, q) => p.rank - q.rank);
        order.forEach(({ p }, n) => {
          const at = center(b, p);
          if (n < here.length) Object.assign(here[n], { at, block: b, ...curbOf(b, p, at) });
          else trees.push(at);
        });
      });
      // The name goes on the block in the middle of town, or else on the front one.
      const middle = blocks.find(([i, j]) => i === 1 && j === 1);
      const front = blocks.reduce((a, b) => (b[0] + b[1] > a[0] + a[1] ? b : a));
      return { ...g, blocks, sign: middle ?? front, homes: mine };
    });
    return { homes: list, groups, trees };
  }
  function curbOf([i, j], [u, v], at) {
    const m = PLOTS - 1;
    const sides = [
      [u, () => beside(at, 'x', i, at[1])],
      [m - u, () => beside(at, 'x', i + 1, at[1])],
      [v, () => beside(at, 'y', j, at[0])],
      [m - v, () => beside(at, 'y', j + 1, at[0])],
    ].sort((a, b) => a[0] - b[0]);
    return { stop: sides[0][1]() };
  }

  /** Corners of a part of a site: [x0, y0, x1, y1]. */
  const corners = (site, [s0, s1, back, front]) =>
    site.edge === 'left'
      ? [back, site.at + s0, front, site.at + s1]
      : [site.at + s0, back, site.at + s1, front];
  function stopOf(site) {
    const length = site.length ?? Math.max(...site.parts.map((p) => p[1]));
    const front = site.split ? 1.7 : Math.max(...site.parts.map((p) => p[3]));
    const along = Math.max(STREETS[0], site.at + length / 2);
    return site.edge === 'left'
      ? beside([front, along], 'x', 0, along)
      : beside([along, front], 'y', 0, along);
  }

  // ---------- A year of errands ----------

  /** How a kind of care looks from the street: earliest and latest arrival, hours inside. */
  const VISITS = {
    inpatient: [9, 21, 116],
    birth: [1, 23, 48],
    newborn: [1, 23, 48],
    emergency: [7, 27, 4],
    opSurgery: [7, 10, 5],
    opTests: [8, 15, 1],
    opDrugs: [8, 13, 3],
    primaryVisit: [8.5, 16.5, 0.8],
    specialistVisit: [8.5, 16.5, 0.8],
    mentalVisit: [9, 17, 1],
    clinicInfusions: [7, 13, 3.5],
    therapy: [8, 18, 1],
    dental: [8, 16, 1],
    equipment: [9, 17, 0.5],
    skilled: [11, 16, 480],
    tests: [8.5, 16, 0.7],
    procedures: [8, 14, 2],
    pickup: [9.5, 19, 0.3],
    aide: [8, 17, 1.5],
    month: [10, 11, 0],
  };
  /** These cannot wait for a weekday. */
  const ANY_DAY = new Set(['inpatient', 'birth', 'newborn', 'emergency', 'pickup', 'aide']);
  /** Usually part of another visit, though somebody bills for it separately. */
  const PART_OF = {
    tests: ['primaryVisit', 'specialistVisit', 'emergency', 'inpatient', 'opSurgery'],
    procedures: ['opSurgery', 'inpatient', 'specialistVisit', 'primaryVisit', 'emergency'],
    ambulance: ['emergency', 'inpatient'],
  };
  const HOME_CARE = new Set(['homeHealth', 'community', 'homeAide']);
  const YEAR = 365;
  /** 2023 began on a Sunday. */
  const weekday = (day) => (((day % 7) + 7) % 7) | 0;
  const wrap = (day) => ((day % YEAR) + YEAR) % YEAR;

  /**
   * Turn what one resident did in the year into errands. A trip has one main reason and can
   * carry several bills: [place, payer code, $]. Payer 0 is the patient.
   */
  function errands(sim, who, birthdays, home) {
    const { care, year } = sim.town;
    const rng = random(`resident ${who}`);
    const trips = [];
    const placeFor = (where) => {
      let u = rng();
      for (const [place, share] of where) if ((u -= share) < 0) return place;
      return where[where.length - 1][0];
    };
    const plan = (id, place, day, more = {}) => {
      const [from, to, hours] = VISITS[id];
      let d = Math.floor(day);
      if (!ANY_DAY.has(id)) while (weekday(d) % 6 === 0) d = d >= YEAR - 2 ? d - 2 : d + 1;
      const arrive = d + (from + rng() * (to - from)) / 24;
      const trip = { who, id, place, arrive, hours, bills: [], luck: rng(), ...more };
      trips.push(trip);
      return trip;
    };
    /** Put `parts` of a yearly amount on a trip. */
    const bill = (trip, place, [, , own, ...rest], parts) => {
      const add = (payer, amount) => {
        const old = trip.bills.find((b) => b[0] === place && b[1] === payer);
        if (old) old[2] += amount;
        else trip.bills.push([place, payer, amount]);
      };
      if (own > 0) add(0, own * parts);
      for (let k = 0; k < rest.length; k += 2) add(rest[k], rest[k + 1] * parts);
    };

    const rows = year[who].map((row) => ({ row, id: care[row[0]][0], where: care[row[0]][2] }));
    const extras = [];
    const shelf = [];
    for (const x of rows) {
      const { row, id, where } = x;
      const times = row[1];
      if (PART_OF[id]) extras.push(x);
      else if (where[0][0] === 2) shelf.push(x);
      else if (id === 'nursing')
        for (let m = 0; m < 12; m++)
          bill(plan('month', 4, 27 + m * 30.4, { still: true }), 4, row, 1 / 12);
      else if (HOME_CARE.has(id)) {
        // Nurses come for a month at a time, aides every other day.
        const visits = id === 'homeHealth' ? 8 * times : 156;
        const pay = id === 'homeHealth' ? 8 : 13;
        const start = rng() * (id === 'homeHealth' ? 330 : 2);
        for (let v = 0; v < visits; v++) {
          const day =
            id === 'homeHealth'
              ? wrap(start + Math.floor(v / 8) * 40 + (v % 8) * 4)
              : start + (v * 363) / visits;
          const trip = plan('aide', 4, day, { comes: true });
          if (v % pay === pay - 1) bill(trip, 4, row, pay / visits);
        }
      } else
        for (let v = 0; v < times; v++) {
          let day = ((v + rng()) / times) * (YEAR - 1);
          // Mother and child arrive together.
          if (id === 'birth') birthdays.set(home, day);
          if (id === 'newborn') day = birthdays.get(home) ?? day;
          const place = placeFor(where);
          const trip = plan(id, place, day);
          bill(trip, place, row, 1 / times);
          // The visit alone, before tests and other extras join it.
          trip.visit = trip.bills.map((b) => [...b]);
        }
    }
    for (const { row, id, where } of extras) {
      const hosts = trips.filter((t) => PART_OF[id].includes(t.id));
      for (let v = 0; v < row[1]; v++) {
        const place = placeFor(where);
        const host = hosts.length
          ? hosts[Math.floor(rng() * hosts.length)]
          : id === 'ambulance'
            ? plan('emergency', 0, rng() * (YEAR - 1))
            : plan(id, place, rng() * (YEAR - 1));
        if (id === 'ambulance') host.ambulance = true;
        bill(host, place, row, 1 / row[1]);
      }
    }
    // One trip to the pharmacy collects everything that is due.
    const pickups = Math.min(12, Math.max(0, ...shelf.map((x) => x.row[1])));
    const visits = Array.from({ length: pickups }, (_, k) =>
      plan('pickup', 2, ((k + 0.2 + 0.6 * rng()) / pickups) * (YEAR - 1)),
    );
    for (const { row } of shelf) {
      const used = Math.min(row[1], pickups);
      for (let k = 0; k < used; k++)
        bill(visits[Math.floor(((k + 0.5) * pickups) / used)], 2, row, 1 / used);
    }
    // Nobody can be in two places at once.
    trips.sort((a, b) => a.arrive - b.arrive);
    let free = 0;
    for (const t of trips) {
      if (!t.still && !t.comes) {
        while (t.arrive < free && t.arrive < YEAR - 1) t.arrive += 1;
        free = t.arrive + t.hours / 24 + 0.2;
      }
      t.leave = t.arrive + t.hours / 24;
    }
    return trips;
  }

  // ---------- Opening the town ----------

  /** Tiles per hour: slow enough to see, so that a trip across town takes about two hours. */
  const SPEED = { patient: 9.5, worker: 9.5, ambulance: 16, bill: 17, coin: 14 };
  /** Side of the street each kind keeps to. */
  const SIDE = { patient: 0.24, ambulance: 0.24, worker: 0.36, bill: 0.1, coin: 0.1 };
  /** One coin of regular money, $. Payments for care are drawn at their own size. */
  const COIN = 500;

  const STAFF = {
    'end/doctors': ['physicians'],
    'end/nurses': ['nurses'],
    'end/caregivers': ['otherClinical', 'aides'],
    'end/office': ['admin'],
    'end/support': ['otherStaff'],
  };

  function open(sim) {
    const { town } = sim;
    const people = 1000 * sum(sim.heads.map((r) => r[1]));
    /** $ millions a year in the country to $ a year in the town. */
    const scale = (1e6 * town.residents.length) / people;
    const ground = settle(sim);
    const homeOf = [];
    ground.homes.forEach((h, k) => h.people.forEach((i) => (homeOf[i] = k)));
    const stops = Object.fromEntries(SITES.map((s) => [s.id, stopOf(s)]));
    for (const [id, at] of Object.entries(ROADS)) {
      const n = id === OUT ? node(N - 1, 0) : node(0, N - 1);
      stops[id] = { at, curb: crossing(n), street: id, ends: [n] };
    }

    // The year.
    const birthdays = new Map();
    const trips = town.residents.flatMap((_, i) => errands(sim, i, birthdays, homeOf[i]));
    const comes = Array.from({ length: YEAR }, () => []);
    const goes = Array.from({ length: YEAR }, () => []);
    const tripsOf = town.residents.map(() => []);
    for (const t of trips) {
      comes[Math.floor(wrap(t.arrive))].push(t);
      goes[Math.floor(wrap(t.leave))].push(t);
      if (!t.still) tripsOf[t.who].push(t);
    }
    const long = trips.filter((t) => t.hours >= 24);
    const inNursingHome = new Set(trips.filter((t) => t.still).map((t) => t.who));

    // Health workers and their hours.
    const jobs = town.jobs.map(([place, kind, pay], j) => {
      const rng = random(`job ${j}`);
      const k = ['hospital', 'doctors', 'pharmacy', 'others', 'longTerm'].indexOf(place);
      const site = k >= 0 ? CARE[k] : place === 'insurers' ? INSURERS : OUT;
      const always = place === 'hospital' || place === 'longTerm';
      const u = rng();
      return {
        who: town.residents.findIndex((r) => r[5] === j),
        site,
        kind,
        pay,
        always,
        start: always ? (u < 0.5 ? 7 : u < 0.8 ? 15 : 23) : 8 + rng(),
        hours: always ? 8.5 : 9,
        off: Math.floor(rng() * 7),
      };
    });
    const works = (job, day) => (job.always ? weekday(day + job.off) < 5 : weekday(day) % 6 !== 0);

    /** Today, or what a policy does to visits, prices and bills. */
    let change = null;
    let coins = [];
    const cache = new Map();
    const ratio = (who, place, x) =>
      change ? change.ratios[(town.residents[who][3] * CARE.length + place) * 3 + x] : 1;
    /** Whether a trip goes to the quick clinic instead. It is open from 8 to 8. */
    function isQuick(t) {
      const moves = change?.clinics?.moves;
      const hour = 24 * (t.arrive % 1);
      if (!moves || t.ambulance || hour < 8 || hour > 20) return false;
      const share =
        t.id === 'emergency'
          ? moves[2]
          : t.id === 'primaryVisit'
            ? moves[town.residents[t.who][0] < 18 ? 0 : 1]
            : 0;
      // Any digits of the trip's number further on are as good as a second draw.
      return (t.luck * 997) % 1 < share;
    }
    const goesTo = (t) => (isQuick(t) ? CLINIC : CARE[t.place]);
    const leaves = (t) => (isQuick(t) ? t.arrive + 0.4 / 24 : t.leave);
    /** Whether a trip still happens under the policy, or happens a second or third time. */
    const happens = (t, again = 0) =>
      t.still || t.comes
        ? again === 0
        : t.luck < (isQuick(t) ? change.clinics.visits : ratio(t.who, t.place, 0)) - again;
    const TIMES = [0, 1, 2];

    /** Bills of a trip, as they are under the policy, the first time or a later one. */
    function billsOf(trip, again = 0) {
      if (!change) return trip.bills;
      const out = [];
      let { bills } = trip;
      if (isQuick(trip)) {
        const price = change.clinics.price[town.residents[trip.who][3]];
        const times = price[trip.id === 'emergency' ? 1 : 0];
        for (const [, payer, x] of trip.visit)
          if (payer !== UNPAID) out.push([CARE.length, payer, x * times]);
        const alone = (place, payer) =>
          sum(trip.visit.filter((b) => b[0] === place && b[1] === payer).map((b) => b[2]));
        // Extra visits to the clinic bring no extra tests.
        bills = (again > 0 ? [] : bills)
          .map(([place, payer, x]) => [place, payer, x - alone(place, payer)])
          .filter((b) => b[2] > 0.5);
      }
      for (const place of new Set(bills.map((b) => b[0]))) {
        const here = bills.filter((b) => b[0] === place);
        const amount = (test) => sum(here.filter((b) => test(b[1])).map((b) => b[2]));
        const own = amount((p) => p === 0);
        const others = amount((p) => p !== 0 && p !== UNPAID);
        const paid = (own + others) * ratio(trip.who, place, 1);
        const joins = change.everyone && town.residents[trip.who][3] === 0;
        const mine =
          others === 0 && !joins ? paid : Math.min(paid, own * ratio(trip.who, place, 2));
        if (mine > 0) out.push([place, 0, mine]);
        const rest = paid - mine;
        if (rest <= 0) continue;
        if (change.onePlan) out.push([place, 2, rest]);
        else if (joins) out.push([place, 1, rest]);
        else
          for (const [, payer, x] of here)
            if (payer !== 0 && payer !== UNPAID) out.push([place, payer, (rest * x) / others]);
      }
      if (!change.everyone) out.push(...bills.filter((b) => b[1] === UNPAID));
      return out;
    }

    // Regular money: everything except care that is billed visit by visit.
    const homesWith = GROUPS.flatMap((g) => g.covers).reduce((out, c) => {
      out[c] = ground.homes.filter((h) => h.people.some((i) => town.residents[i][3] === c));
      return out;
    }, []);
    const coverageOf = Object.fromEntries(
      GROUPS.flatMap((g) => g.paths.map((p, k) => [p, g.covers[k]])),
    );
    const insurancePay = 1.42 * sum(jobs.filter((j) => j.site === INSURERS).map((j) => j.pay));
    const amountsOf = (amounts) =>
      sim.money.map(([from, to, what, , copied], r) => ({
        from: sim.nodes[from][0],
        to: sim.nodes[to][0],
        what: sim.what[what],
        copied: copied === 1,
        dollars: Math.max(0, amounts[r] * scale),
        row: r,
      }));

    /** One week of regular coins, in the right proportions. */
    function weekOfCoins(rows) {
      const kept = rows.filter(
        (r) => r.dollars > 0 && (r.copied || (r.what !== 'claims' && r.what !== 'out of pocket')),
      );
      const running = sum(
        kept.filter((r) => r.to === 'end/insurers/running').map((r) => r.dollars),
      );
      const rng = random('coins');
      const n = Math.round(sum(kept.map((r) => r.dollars)) / COIN / (YEAR / 7));
      const list = spread(
        n,
        kept.map((r) => r.dollars),
        0.5,
      ).map((k) => {
        const { from, to, copied, row } = kept[k];
        const start = place(from);
        // Pay goes home with the staff. The rest of what providers spend leaves town.
        const kinds = STAFF[to];
        // The quick clinic hires from the doctors' offices.
        const employer = start.site === CLINIC ? CARE[1] : start.site;
        let staff = kinds
          ? jobs.filter((j) => j.site === employer && kinds.includes(j.kind) && j.who >= 0)
          : [];
        if (to === 'end/insurers/running' && rng() < insurancePay / running)
          staff = jobs.filter((j) => j.site === INSURERS && j.who >= 0);
        const end = to.startsWith('end/') ? { site: OUT, staff } : place(to);
        return { start, end, copied, lost: to === 'end/untraced', row };
      });
      for (let k = list.length - 1; k > 0; k--) {
        const j = Math.floor(rng() * (k + 1));
        [list[k], list[j]] = [list[j], list[k]];
      }
      return list;
    }
    function place(path) {
      if (path.startsWith('people/')) {
        const [, group, band] = path.split('/');
        const homes = homesWith[coverageOf[`people/${group}`]];
        const same = homes.filter((h) => h.band === Number(band));
        return { homes: same.length ? same : homes };
      }
      return { site: path === IN ? IN : siteOf(path).id };
    }

    /** One journey: who or what, between which places, when. Times are in days. */
    function leg(kind, a, b, time, { ends = false, ...more } = {}) {
      const stop = (x) => (typeof x === 'string' ? stops[x] : ground.homes[x].stop);
      const turn = more.turn ?? 0;
      const path = walk(route(stop(a), stop(b), turn), SIDE[kind]);
      const days = Math.max(0.6, path.length / SPEED[kind]) / 24;
      const start = ends ? time - days : time;
      const home = typeof a === 'number' ? a : typeof b === 'number' ? b : -1;
      return { kind, from: a, to: b, home, path, start, end: start + days, ...more };
    }

    /** Everything that sets off on one day. */
    function day(d) {
      const known = cache.get(d);
      if (known) return known;
      const out = [];
      const [m, whole] = [wrap(d), d - wrap(d)];
      for (const again of TIMES) {
        const late = 7 * again;
        const on = (list) => list[wrap(m - late)].filter((t) => happens(t, again));
        const shift = whole + late + (m - late < 0 ? -YEAR : 0);
        for (const t of on(comes)) {
          if (t.still) continue;
          const time = shift + t.arrive;
          const turn = t.luck < 0.5 ? 0 : 1;
          const base = inNursingHome.has(t.who) ? CARE[4] : homeOf[t.who];
          if (t.comes) {
            const go = leg('worker', CARE[4], homeOf[t.who], time, { ends: true, turn, visit: t });
            const back = leg('worker', homeOf[t.who], CARE[4], time + t.hours / 24, { turn });
            out.push(go, back);
          } else if (t.id !== 'newborn' && base !== goesTo(t))
            out.push(
              leg(t.ambulance ? 'ambulance' : 'patient', base, goesTo(t), time, {
                ends: true,
                turn,
                who: t.who,
                trip: t,
                carries: sum(
                  billsOf(t, again)
                    .filter((b) => b[1] === 0)
                    .map((b) => b[2]),
                ),
              }),
            );
        }
        for (const t of on(goes)) {
          const time = shift + leaves(t);
          const turn = t.luck < 0.5 ? 1 : 0;
          const base = inNursingHome.has(t.who) ? CARE[4] : homeOf[t.who];
          if (!t.still && !t.comes && base !== goesTo(t))
            out.push(leg('patient', goesTo(t), base, time, { turn, who: t.who, trip: t }));
          billsOf(t, again).forEach(([p, payer, amount], k) => {
            const sent = time + (0.3 + 0.35 * k) / 24;
            const more = { who: t.who, trip: t, amount, payer, turn };
            if (payer === 0) {
              // Patients pay when they come. Care at home is paid from home.
              if (t.still || t.comes) out.push(leg('coin', homeOf[t.who], GIVES[p], sent, more));
              return;
            }
            if (payer === UNPAID) {
              out.push(leg('bill', GIVES[p], homeOf[t.who], sent, { ...more, lost: true }));
              return;
            }
            const claim = leg('bill', GIVES[p], PAYER[payer], sent, more);
            out.push(claim, leg('coin', PAYER[payer], GIVES[p], claim.end + 0.3 / 24, more));
          });
        }
      }
      for (const job of jobs) {
        if (job.who < 0 || !works(job, d)) continue;
        const start = d + job.start / 24;
        const more = { who: job.who, job, turn: job.off % 2 };
        out.push(leg('worker', homeOf[job.who], job.site, start, { ...more, ends: true }));
        out.push(leg('worker', job.site, homeOf[job.who], start + job.hours / 24, more));
      }
      const n = coins.length;
      const today = weekday(d);
      const [from, to] = [Math.floor((today * n) / 7), Math.floor(((today + 1) * n) / 7)];
      const rng = random(`coins ${m}`);
      for (let k = from; k < to; k++) {
        const c = coins[k];
        const pick = (x) => {
          if (x.homes) return ground.homes.indexOf(x.homes[Math.floor(rng() * x.homes.length)]);
          if (x.staff?.length) return homeOf[x.staff[Math.floor(rng() * x.staff.length)].who];
          return x.site;
        };
        const time = d + (7 + (13 * (k - from + rng())) / (to - from)) / 24;
        const more = { amount: COIN, regular: true, row: c.row, copied: c.copied || c.lost };
        out.push(leg('coin', pick(c.start), pick(c.end), time, { ...more, turn: k % 2 }));
      }
      out.sort((a, b) => a.start - b.start);
      cache.set(d, out);
      if (cache.size > 8) cache.delete(cache.keys().next().value);
      return out;
    }

    /** Everyone and everything on the streets at a moment. */
    function moving(t) {
      const out = [];
      const d = Math.floor(t);
      // Somebody due just after midnight sets off the evening before.
      for (const x of [d - 1, d, d + 1])
        for (const l of day(x))
          if (l.start <= t && t < l.end)
            out.push({ leg: l, ...spot(l.path, (t - l.start) / (l.end - l.start)) });
      return out;
    }

    /** Patients and staff in each building at a moment. */
    function indoors(t) {
      const out = Object.fromEntries(SITES.map((s) => [s.id, { patients: 0, staff: 0 }]));
      out[CARE[4]].patients = inNursingHome.size;
      const at = wrap(t);
      const count = (x, now, again = 0) => {
        if (x.still || x.comes || x.arrive > now || now >= leaves(x) || !happens(x, again)) return;
        out[goesTo(x)].patients += 1;
      };
      for (const x of long) {
        count(x, at);
        count(x, at + YEAR);
      }
      for (const again of TIMES)
        for (const back of [0, 1]) {
          const m = Math.floor(at) - back - 7 * again;
          for (const x of comes[wrap(m)])
            if (x.hours < 24) count(x, at - 7 * again + (m < 0 ? YEAR : 0), again);
        }
      for (const job of jobs)
        for (const d of [Math.floor(t) - 1, Math.floor(t)]) {
          const start = d + job.start / 24;
          if (job.who < 0 || !out[job.site] || !works(job, d)) continue;
          if (start <= t && t < start + job.hours / 24) out[job.site].staff += 1;
        }
      return out;
    }

    /** What the day has brought so far. */
    function soFar(t) {
      const d = Math.floor(t);
      let patients = 0;
      let dollars = 0;
      for (const l of day(d)) {
        if (l.end > t) continue;
        if ((l.kind === 'patient' || l.kind === 'ambulance') && typeof l.to === 'string') {
          patients += 1;
          dollars += l.carries ?? 0;
        }
        if (l.kind === 'coin' && l.trip) dollars += l.amount;
      }
      return { patients, dollars };
    }

    /** The last big moment before t: a stay, a birth, an emergency or a large bill. */
    function latest(t) {
      for (let d = Math.floor(t); d > t - 4; d--) {
        const big = goes[wrap(d)]
          .filter((x) => {
            const time = x.leave - wrap(d) + d;
            if (time > t || x.still || x.comes || x.id === 'newborn' || !happens(x) || isQuick(x))
              return false;
            return ANY_DAY.has(x.id) ? x.id !== 'pickup' : sum(x.bills.map((b) => b[2])) > 2500;
          })
          .sort((a, b) => b.leave - a.leave)[0];
        if (big) return big;
      }
      return null;
    }

    /** What keeps a resident from being at home at a moment, if anything: a trip or a job. */
    function busy(who, t) {
      const at = wrap(t);
      const trip = tripsOf[who].find(
        (x) =>
          !x.comes && happens(x) && ((x.arrive <= at && at < leaves(x)) || at + YEAR < x.leave),
      );
      if (trip) return { trip };
      const job = jobs.find((j) => j.who === who);
      const onShift = (d) =>
        works(job, d) && d + job.start / 24 <= t && t < d + (job.start + job.hours) / 24;
      return job && (onShift(Math.floor(t)) || onShift(Math.floor(t) - 1)) ? { job } : null;
    }

    /** The walk or ride that starts a trip. */
    function setsOff({ trip, time }) {
      for (const d of [Math.floor(time), Math.floor(time) + 1])
        for (const l of day(d)) if (l.trip === trip && Math.abs(l.end - time) < 0.01) return l;
      return null;
    }

    /** When this resident next sets off for care, or somebody comes to them. */
    function nextTrip(who, t) {
      const at = wrap(t);
      const list = tripsOf[who].filter((x) => x.id !== 'newborn' && happens(x));
      if (!list.length) return null;
      const next = list.find((x) => x.arrive > at + 0.2) ?? list[0];
      return { trip: next, time: t - at + next.arrive + (next.arrive > at ? 0 : YEAR) };
    }

    /** Money through each site in a year, what stays there, and its size by insurer, $. */
    function sizes(amounts) {
      const rows = amountsOf(amounts);
      const total = (test) => sum(rows.filter(test).map((r) => r.dollars));
      const out = {};
      for (const s of SITES) {
        const spent = total((r) => inside(r.from, s.paths) && r.to.startsWith('end/'));
        out[s.id] = {
          through: total((r) => inside(r.to, s.paths)),
          kept: spent,
          parts: s.split?.map((x) => total((r) => inside(r.to, [`${s.id}/${x}`]))),
        };
      }
      const leaves = total((r) => r.to.startsWith('end/') && !STAFF[r.to]);
      const pay = total((r) => STAFF[r.to] !== undefined && r.from.startsWith('provider/'));
      const labs = total((r) => STAFF[r.to] !== undefined && siteOf(r.from)?.id === LABS);
      out[OUT] = { through: leaves + labs, kept: 0 };
      out[IN] = { through: total((r) => r.from === IN), kept: 0 };
      out.staff = pay - labs;
      out.total = total((r) => r.from.startsWith('people/') || r.from === IN);
      return out;
    }

    /** Show today, or the town under a policy. */
    function live(amounts, policy) {
      change = policy?.visits ?? null;
      coins = weekOfCoins(amountsOf(amounts));
      cache.clear();
    }

    return {
      ...ground,
      scale,
      sites: SITES,
      stops,
      homeOf,
      jobs,
      trips,
      inNursingHome,
      billsOf,
      busy,
      day,
      goesTo,
      indoors,
      isQuick,
      latest,
      live,
      moving,
      nextTrip,
      setsOff,
      sizes,
      soFar,
      tripsOf,
    };
  }

  return {
    BLOCKS,
    CARE,
    CLINIC,
    COIN,
    GROUPS,
    IN,
    OUT,
    PAYER,
    PIECES,
    PLOTS,
    ROADS,
    SITES,
    STREETS,
    UNPAID,
    YEAR,
    corners,
    open,
    route,
    siteOf,
    spot,
    walk,
    weekday,
    wrap,
  };
})();
