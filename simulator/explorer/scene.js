// Paints the town. What stands where and who is out comes from town.js. What to show, and what
// a click means, is decided in townview.js.
globalThis.Scene = (() => {
  const { Dots, Town } = globalThis;
  const { BLOCKS, IN, OUT, PIECES, PLOTS, ROADS, SITES, STREETS } = Town;
  const { sum } = Dots;

  // ---------- Camera ----------

  const ACROSS = 52; // tiles from one side of the picture to the other
  const ABOVE = 4.7; // tiles kept free above the back corner, for tall buildings and their names
  const DEEP = 19.4;

  /** Looks down on the town from the front: x runs to the lower right, y to the lower left. */
  function camera(width) {
    const a = width / ACROSS;
    const [cx, top] = [width / 2, ABOVE * a];
    return {
      a,
      width,
      height: Math.ceil(top + DEEP * a),
      at: (x, y, z = 0) => [cx + (x - y) * a, top + ((x + y) * a) / 2 - z * a],
      /** The spot on the ground under a point of the picture. */
      ground: (X, Y) => {
        const [u, v] = [(X - cx) / a, (2 * (Y - top)) / a];
        return [(u + v) / 2, (v - u) / 2];
      },
    };
  }

  // ---------- Colors ----------

  const NIGHT = '#071a30';
  const LIT = '#ffd98a';
  const LAND = {
    side: '#54708b',
    under: '#2c4560',
    pave: '#a7b9c9',
    street: '#334d68',
    line: '#7e97ae',
    lawn: '#6fa58f',
    path: '#c5d2dd',
  };
  /** One roof color per neighborhood, in the order of Town.GROUPS. */
  const ROOFS = ['#6f97c9', '#a58ccd', '#aab4bf', '#dd9f63', '#b3625c'];
  /** Building materials: the side facing left, the side facing right, the top. */
  const STONE = ['#efe8dc', '#cbc0ae', '#f8f4ec'];
  const WHITE = ['#f4f8fb', '#c2d1df', '#ffffff'];
  const BRICK = ['#d9a88d', '#b27d63', '#ead0c0'];
  const GLASS = [
    ['#8fbbe0', '#6594bf', '#cfe1f0'],
    ['#a3c4dc', '#7a9fbd', '#dbe8f1'],
    ['#86acd6', '#5d86b4', '#c9dcef'],
    ['#9bc0d3', '#7099b0', '#d6e6ee'],
    ['#94b2dc', '#6a8bba', '#d0dcf0'],
    ['#a9c6e4', '#7fa1c4', '#dee9f5'],
  ];
  const PANE = '#6f8fae';
  const SIGN = '#1d6fb8';

  const channels = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
  const mixed = new Map();
  /** A color, part of the way to another one. */
  function mix(a, b, s) {
    if (s <= 0) return a;
    const key = `${a}${b}${Math.round(s * 50)}`;
    let out = mixed.get(key);
    if (!out) {
      const [p, q] = [channels(a), channels(b)];
      const part = p.map((x, k) => Math.round(x + s * (q[k] - x)));
      out = `#${part.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
      mixed.set(key, out);
    }
    return out;
  }

  const fraction = (x) => x - Math.floor(x);
  /** Scattered but repeatable numbers between 0 and 1. */
  const scatter = (a, b = 0, c = 0) =>
    fraction((a + 1) * 0.7548776662 + (b + 1) * 0.5698402909 + (c + 1) * 0.3819660112);

  // ---------- Brushes ----------

  /** Tools that paint in town coordinates. `dark` runs from 0 at noon to 1 at night. */
  function brushes(ctx, cam, dark) {
    const { a, at } = cam;
    const tone = (c) => mix(c, NIGHT, 0.6 * dark);
    ctx.lineJoin = 'round';

    const outline = (points) => {
      points.forEach(([x, y, z], k) => {
        const [X, Y] = at(x, y, z);
        if (k === 0) ctx.moveTo(X, Y);
        else ctx.lineTo(X, Y);
      });
      ctx.closePath();
    };
    /** A flat shape. The hairline closes the gaps that would show between neighbors. */
    const shape = (points, color) => {
      ctx.beginPath();
      outline(points);
      ctx.fillStyle = ctx.strokeStyle = tone(color);
      ctx.lineWidth = 0.6;
      ctx.fill();
      ctx.stroke();
    };
    const flat = ([x0, y0, x1, y1], z, color) =>
      shape(
        [
          [x0, y0, z],
          [x1, y0, z],
          [x1, y1, z],
          [x0, y1, z],
        ],
        color,
      );
    /** The two walls we can see. Both are read from left to right: u runs from 0 to 1. */
    const wall = ([x0, y0, x1, y1], side) =>
      side === 'left'
        ? (u, z) => [x0 + u * (x1 - x0), y1, z]
        : (u, z) => [x1, y1 - u * (y1 - y0), z];
    const patch = (on, u0, u1, z0, z1, color) =>
      shape([on(u0, z0), on(u1, z0), on(u1, z1), on(u0, z1)], color);
    const box = (b, z0, z1, [left, right, top]) => {
      patch(wall(b, 'left'), 0, 1, z0, z1, left);
      patch(wall(b, 'right'), 0, 1, z0, z1, right);
      flat(b, z1, top);
    };
    /** Shadow on the ground. The sun stands at the back left. */
    const shadow = ([x0, y0, x1, y1], z) => {
      if (dark > 0.9) return;
      const [dx, dy] = [0.42 * z, 0.16 * z];
      ctx.beginPath();
      outline([
        [x1, y0, 0],
        [x1 + dx, y0 + dy, 0],
        [x1 + dx, y1 + dy, 0],
        [x0 + dx, y1 + dy, 0],
        [x0, y1, 0],
        [x1, y1, 0],
      ]);
      ctx.fillStyle = `rgba(10, 30, 52, ${0.26 * (1 - dark)})`;
      ctx.fill();
    };
    /** Rows of windows. Some of them are lit after dark. */
    const windows = (on, cols, rows, z0, z1, more = {}) => {
      const { w = 0.56, h = 0.5, seed = 0, lit = 0.42, glass = PANE } = more;
      const lots = [[], []];
      for (let c = 0; c < cols; c++)
        for (let r = 0; r < rows; r++) {
          const [u0, u1] = [(c + (1 - w) / 2) / cols, (c + (1 + w) / 2) / cols];
          const step = (z1 - z0) / rows;
          const [low, high] = [z0 + (r + (1 - h) / 2) * step, z0 + (r + (1 + h) / 2) * step];
          lots[scatter(c, r, seed) < lit ? 1 : 0].push([
            on(u0, low),
            on(u1, low),
            on(u1, high),
            on(u0, high),
          ]);
        }
      lots.forEach((list, k) => {
        ctx.beginPath();
        list.forEach(outline);
        ctx.fillStyle = k === 1 ? mix(tone(glass), LIT, dark) : tone(glass);
        ctx.fill();
      });
    };
    /** Letters painted on a wall. */
    const letters = (on, u, z, size, text, color) => {
      const [X, Y] = at(...on(u, z));
      const [X1, Y1] = at(...on(u + 0.1, z));
      ctx.save();
      ctx.transform(1, (Y1 - Y) / (X1 - X), 0, 1, X, Y);
      ctx.font = `700 ${size * a}px "Hanken Grotesk", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(text, 0, size * a * 0.06);
      ctx.restore();
    };
    /** A round slab: chimneys, domes, helipads. */
    const drum = (x, y, z0, z1, r, [left, right, top]) => {
      const [X, Y0] = at(x, y, z0);
      const Y1 = at(x, y, z1)[1];
      const R = r * a * Math.SQRT2;
      const fill = ctx.createLinearGradient(X - R, 0, X + R, 0);
      fill.addColorStop(0, tone(left));
      fill.addColorStop(1, tone(right));
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(X, Y0, R, R / 2, 0, 0, Math.PI);
      ctx.lineTo(X - R, Y1);
      ctx.ellipse(X, Y1, R, R / 2, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = tone(top);
      ctx.beginPath();
      ctx.ellipse(X, Y1, R, R / 2, 0, 0, 2 * Math.PI);
      ctx.fill();
    };
    const dome = (x, y, z, r, tall, [left, right]) => {
      const [X, Y] = at(x, y, z);
      const R = r * a * Math.SQRT2;
      const fill = ctx.createLinearGradient(X - R, 0, X + R, 0);
      fill.addColorStop(0, tone(left));
      fill.addColorStop(0.35, tone(left));
      fill.addColorStop(1, tone(right));
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(X, Y, R, R / 2, 0, 0, Math.PI);
      ctx.ellipse(X, Y, R, tall * a, 0, Math.PI, 2 * Math.PI);
      ctx.fill();
    };
    const pole = (x, y, z0, z1, color, thick = 0.05) => {
      ctx.strokeStyle = tone(color);
      ctx.lineWidth = Math.max(1, thick * a);
      ctx.beginPath();
      ctx.moveTo(...at(x, y, z0));
      ctx.lineTo(...at(x, y, z1));
      ctx.stroke();
    };
    const flag = (x, y, z, color) => {
      pole(x, y, z, z + 0.62, '#e8eef4');
      const [X, Y] = at(x, y, z + 0.62);
      ctx.fillStyle = tone(color);
      ctx.beginPath();
      ctx.moveTo(X, Y);
      ctx.lineTo(X + 0.36 * a, Y + 0.07 * a);
      ctx.lineTo(X + 0.36 * a, Y + 0.27 * a);
      ctx.lineTo(X, Y + 0.22 * a);
      ctx.fill();
    };
    /** Cloth over a shop window, striped. */
    const awning = (on, u0, u1, z, out, colors, stripes) => {
      for (let k = 0; k < stripes; k++) {
        const [p, q] = [k, k + 1].map((x) => u0 + (x / stripes) * (u1 - u0));
        shape([on(p, z), on(q, z), out(q, z - 0.16), out(p, z - 0.16)], colors[k % 2]);
      }
    };
    const tree = (x, y, r) => {
      const [X, Y] = at(x, y);
      const R = r * a;
      if (dark < 0.9) {
        ctx.fillStyle = `rgba(10, 30, 52, ${0.22 * (1 - dark)})`;
        ctx.beginPath();
        ctx.ellipse(X + 0.7 * R, Y + 0.25 * R, 1.1 * R, 0.5 * R, 0, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.strokeStyle = tone('#7a6552');
      ctx.lineWidth = Math.max(1, 0.28 * R);
      ctx.beginPath();
      ctx.moveTo(X, Y);
      ctx.lineTo(X, Y - 0.9 * R);
      ctx.stroke();
      const leaf = (dx, dy, s, color) => {
        ctx.fillStyle = tone(color);
        ctx.beginPath();
        ctx.arc(X + dx * R, Y - dy * R, s * R, 0, 2 * Math.PI);
        ctx.fill();
      };
      leaf(0.12, 1.5, 0.95, '#2f7565');
      leaf(-0.22, 1.75, 0.68, '#4b9680');
    };
    return {
      a,
      at,
      awning,
      box,
      dome,
      drum,
      flag,
      flat,
      letters,
      outline,
      patch,
      pole,
      shadow,
      shape,
      tone,
      tree,
      wall,
      windows,
    };
  }

  // ---------- The land ----------

  /** The edge of the town, clockwise from the back corner. */
  const SHORE = [
    [-0.6, -0.6],
    [23.6, -0.6],
    [23.6, 13.6],
    [18.6, 13.6],
    [18.6, 18.6],
    [13.6, 18.6],
    [13.6, 23.6],
    [-0.6, 23.6],
  ];

  function paintLand(ctx, cam, town, dark) {
    const b = brushes(ctx, cam, dark);
    const thick = 0.55;
    // Sides of the slab that face us: those where the shore runs toward +y or toward -x.
    SHORE.forEach(([x0, y0], k) => {
      const [x1, y1] = SHORE[(k + 1) % SHORE.length];
      if (!(y1 > y0 || x1 < x0)) return;
      const side = (z0, z1) => [
        [x0, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x0, y0, z1],
      ];
      b.shape(side(-thick, 0), y1 > y0 ? LAND.under : LAND.side);
    });
    b.shape(
      SHORE.map(([x, y]) => [x, y, 0]),
      LAND.pave,
    );
    // Roads out of town fade away.
    for (const [id, [x, y]] of Object.entries(ROADS))
      for (let k = 0; k < 12; k++) {
        ctx.globalAlpha = 1 - k / 12;
        const [p, q] = [22.9 + (k * 5) / 12, 22.9 + ((k + 1) * 5) / 12];
        b.flat(id === OUT ? [p, y - 0.5, q, y + 0.5] : [x - 0.5, p, x + 0.5, q], 0, LAND.street);
      }
    ctx.globalAlpha = 1;
    for (const [[x0, y0], [x1, y1]] of PIECES)
      b.flat([x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5], 0, LAND.street);
    ctx.strokeStyle = b.tone(LAND.line);
    ctx.lineWidth = Math.max(0.8, 0.05 * cam.a);
    ctx.setLineDash([0.26 * cam.a, 0.3 * cam.a]);
    ctx.beginPath();
    for (const [p, q] of PIECES) {
      const along = (s) => cam.at(p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1]));
      ctx.moveTo(...along(0.14));
      ctx.lineTo(...along(0.86));
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [i, j] of BLOCKS)
      b.flat(
        [STREETS[i] + 0.58, STREETS[j] + 0.58, STREETS[i + 1] - 0.58, STREETS[j + 1] - 0.58],
        0,
        LAND.lawn,
      );
    const things = [
      ...town.homes.map((h, k) => ({ at: h.at, home: h, k })),
      ...town.trees.map((at, k) => ({ at, k })),
      ...STREET_TREES.map((at, k) => ({ at, k })),
    ].sort((p, q) => p.at[0] + p.at[1] - q.at[0] - q.at[1]);
    // Garden paths first, so that they never cross a house.
    ctx.strokeStyle = b.tone(LAND.path);
    ctx.lineWidth = Math.max(0.8, 0.07 * cam.a);
    ctx.beginPath();
    for (const { home } of things) {
      if (!home) continue;
      const [x, y] = home.at;
      const { curb, street } = home.stop;
      const to = street.startsWith('x')
        ? [curb[0] + Math.sign(x - curb[0]) * 0.52, y]
        : [x, curb[1] + Math.sign(y - curb[1]) * 0.52];
      if (Math.abs(to[0] - x) + Math.abs(to[1] - y) > 1) continue;
      ctx.moveTo(...cam.at(x, y));
      ctx.lineTo(...cam.at(...to));
    }
    ctx.stroke();
    for (const { at, home, k } of things)
      if (home) house(b, home, k);
      else b.tree(...at, 0.17 + 0.07 * scatter(k));
  }

  /** Trees on the pavement between the big buildings. */
  const STREET_TREES = [
    [0.4, 0.3],
    [1.4, 0.4],
    [0.3, 0.95],
    [1.55, 6.58],
    [1.55, 9.1],
    [1.55, 11.42],
    [1.55, 18.05],
    [0.5, 23.05],
    [1.3, 23.1],
    [6.7, 1.4],
    [11.5, 1.4],
    [14.05, 1.4],
    [17.4, 1.45],
    [21.32, 1.4],
    [23.3, 0.5],
    [23.3, 1.3],
  ];

  /** Half the width of a house, and how high its walls and roof reach. */
  const measure = (home) => ({
    half: 0.165 + 0.011 * Math.min(home.people.length, 6),
    walls: 0.2 + 0.035 * home.band,
    roof: 0.17,
  });
  function house(b, home, k) {
    const { half, walls, roof } = measure(home);
    const [x, y] = home.at;
    const plan = [x - half, y - half, x + half, y + half];
    const [x0, y0, x1, y1] = plan;
    const pale = mix('#fbf6ec', '#d9e3ec', scatter(k, 3));
    const shade = mix(pale, '#5f7d9c', 0.34);
    const cover = mix(ROOFS[home.group], scatter(k, 5) < 0.5 ? '#ffffff' : '#0a2540', 0.1);
    b.shadow(plan, walls + 0.1);
    b.patch(b.wall(plan, 'left'), 0, 1, 0, walls, pale);
    b.patch(b.wall(plan, 'right'), 0, 1, 0, walls, shade);
    // The gable end faces the street.
    const [e, top] = [0.035, walls + roof];
    if (home.stop.street.startsWith('x')) {
      b.shape(
        [
          [x1, y0, walls],
          [x1, y1, walls],
          [x1, y, top],
        ],
        shade,
      );
      b.shape(
        [
          [x0 - e, y1 + e, walls - 0.02],
          [x1 + e, y1 + e, walls - 0.02],
          [x1 + e, y, top],
          [x0 - e, y, top],
        ],
        cover,
      );
    } else {
      b.shape(
        [
          [x0, y1, walls],
          [x1, y1, walls],
          [x, y1, top],
        ],
        pale,
      );
      b.shape(
        [
          [x1 + e, y1 + e, walls - 0.02],
          [x1 + e, y0 - e, walls - 0.02],
          [x, y0 - e, top],
          [x, y1 + e, top],
        ],
        mix(cover, '#0a2540', 0.22),
      );
    }
    const more = { w: 0.42, h: 0.5, lit: 0.62 };
    b.windows(b.wall(plan, 'left'), 2, 1, 0.04, walls, { ...more, seed: k });
    b.windows(b.wall(plan, 'right'), 2, 1, 0.04, walls, { ...more, seed: k + 7 });
  }

  // ---------- Buildings ----------

  /** Tiles of building for each $ that passes through in a year. */
  const TILES = 2.5e-6;
  const GAP = 0.08; // between insurers

  /**
   * The solid parts of a site: [x0, y0, x1, y1, height]. The ground they stand on is set by
   * today's money. The height follows the money now, so volume always stands for dollars.
   */
  function solids(site, today, now) {
    if (site.split) {
      const widths = today.parts.map(Math.sqrt);
      const room = site.length - GAP * (widths.length - 1);
      const each = widths.map((w) => (w * room) / sum(widths));
      let from = 0;
      return each.map((w, k) => {
        const plan = Town.corners(site, [from, from + w, 0.1, 1.7]);
        from += w + GAP;
        return [...plan, (TILES * now.parts[k]) / (w * 1.6)];
      });
    }
    const area = sum(site.parts.map(([s0, s1, back, front, h]) => (s1 - s0) * (front - back) * h));
    const unit = (TILES * now.through) / area;
    return site.parts.map((part) => [...Town.corners(site, part), unit * part[4]]);
  }

  const floors = (z, tall = 0.36) => Math.max(1, Math.round(z / tall));

  const PAINT = {
    'payer/private': (b, parts) =>
      parts.forEach(([x0, y0, x1, y1, z], k) => {
        const plan = [x0, y0, x1, y1];
        const look = GLASS[k % GLASS.length];
        b.box(plan, 0, z, look);
        const glass = mix(look[1], '#23415f', 0.42);
        const band = { w: 0.92, h: 0.5, glass, lit: 0.5 };
        b.windows(b.wall(plan, 'left'), 2, floors(z, 0.27), 0.1, z, { ...band, seed: k });
        b.windows(b.wall(plan, 'right'), 2, floors(z, 0.27), 0.1, z, { ...band, seed: k + 3 });
        if (z < 0.4) return;
        const [mx, my, w] = [(x0 + x1) / 2, (y0 + y1) / 2, 0.24 * (y1 - y0)];
        b.box([mx - 0.4, my - w, mx + 0.4, my + w], z, z + 0.14, look);
        if (k % 3 === 0) b.pole(mx, my, z + 0.14, z + 0.7, '#dfe9f2');
      }),
    'payer/medicare': (b, [part]) => civic(b, part, 5, SIGN),
    'payer/medicaid': (b, [part]) => civic(b, part, 4, '#7a5ea8'),
    'payer/other': (b, [part]) => civic(b, part, 3, null),
    'government/federal': (b, [[x0, y0, x1, y1, z]]) => {
      const plan = [x0, y0, x1, y1];
      const front = b.wall(plan, 'right');
      b.box(plan, 0, z, STONE);
      b.windows(b.wall(plan, 'left'), 4, floors(z, 0.62), 0.25, z - 0.2, { w: 0.4, h: 0.66 });
      // A row of columns in front of a deep porch.
      const [low, high] = [0.18, z - 0.42];
      b.patch(front, 0.07, 0.93, low, high, '#8b8173');
      b.windows(front, 9, floors(z, 0.62), low + 0.1, high, { w: 0.44, h: 0.6, seed: 9 });
      for (let k = 0; k < 10; k++) {
        const u = 0.07 + (k / 9) * 0.835;
        b.patch(front, u, u + 0.026, low, high, '#f6f0e5');
      }
      b.patch(front, 0.03, 0.97, high, high + 0.1, '#e8dfcf');
      const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
      const roof = [x0 + 0.12, y0 + 0.12, x1 - 0.12, y1 - 0.12];
      b.flat(roof, z, '#e4dccd');
      b.drum(cx, cy, z, z + 0.34, 0.52, ['#f4eee2', '#bfb4a1', '#efe8da']);
      b.dome(cx, cy, z + 0.34, 0.47, 0.72, ['#a9c7d6', '#6f93a8']);
      b.drum(cx, cy, z + 0.98, z + 1.12, 0.1, STONE);
      b.flag(cx, cy, z + 1.12, '#e9eef4');
    },
    employers: (b, [office, works]) => {
      const tower = office.slice(0, 4);
      const z = office[4];
      b.box(tower, 0, z, BRICK);
      const grid = { w: 0.5, h: 0.52 };
      b.windows(b.wall(tower, 'left'), 4, floors(z), 0.12, z - 0.06, { ...grid, seed: 1 });
      b.windows(b.wall(tower, 'right'), 4, floors(z), 0.12, z - 0.06, { ...grid, seed: 2 });
      b.box([0.5, tower[1] + 0.35, 1.1, tower[1] + 0.95], z, z + 0.16, BRICK);
      // A workshop with a saw-tooth roof.
      const [x0, y0, x1, y1, low] = works;
      b.box(works.slice(0, 4), 0, low, BRICK);
      b.windows(b.wall(works, 'right'), 8, 1, 0.1, low - 0.06, { w: 0.62, h: 0.62, seed: 4 });
      b.windows(b.wall(works, 'left'), 4, 1, 0.1, low - 0.06, { w: 0.62, h: 0.62, seed: 5 });
      const teeth = 4;
      for (let k = 0; k < teeth; k++) {
        const [p, q] = [k, k + 1].map((x) => y0 + (x / teeth) * (y1 - y0));
        const high = low + 0.3;
        b.shape(
          [
            [x0, p, low],
            [x1, p, low],
            [x1, q, high],
            [x0, q, high],
          ],
          '#c9d3dc',
        );
        b.shape(
          [
            [x1, p, low],
            [x1, q, low],
            [x1, q, high],
          ],
          BRICK[1],
        );
        b.shape(
          [
            [x0, q, low],
            [x1, q, low],
            [x1, q, high],
            [x0, q, high],
          ],
          '#8fb0c9',
        );
      }
      b.drum(0.35, y0 + 0.25, low, low + 1.05, 0.1, [BRICK[0], BRICK[1], '#5d4a40']);
    },
    'provider/hospital': (b, parts) => {
      parts.forEach(([x0, y0, x1, y1, z], k) => {
        const plan = [x0, y0, x1, y1];
        const [left, right] = [b.wall(plan, 'left'), b.wall(plan, 'right')];
        b.box(plan, 0, z, WHITE);
        if (k !== 1) {
          b.windows(left, 4, floors(z), 0.08, z - 0.05, { seed: k, lit: 0.7 });
          b.windows(right, 5, floors(z), 0.08, z - 0.05, { seed: k + 5, lit: 0.7 });
          return;
        }
        const sign = Math.min(0.72, z * 0.4);
        b.windows(left, 5, floors(z - sign - 0.35), 0.35, z - sign, { seed: 2, lit: 0.75 });
        b.windows(right, 5, floors(z), 0.08, z - 0.05, { seed: 6, lit: 0.75 });
        b.patch(left, 0.5 - 0.32, 0.5 + 0.32, z - sign + 0.02, z - 0.06, SIGN);
        b.letters(left, 0.5, z - sign / 2 - 0.02, sign * 0.86, 'H', '#ffffff');
        b.patch(left, 0.3, 0.7, 0, 0.26, '#3f6486');
        const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
        b.drum(mx, my, z, z + 0.05, 0.5, ['#7f95a9', '#6b8196', '#93a7b9']);
        b.drum(mx, my, z + 0.05, z + 0.05, 0.4, ['#ffffff', '#ffffff', '#ffffff']);
        b.drum(mx, my, z + 0.05, z + 0.05, 0.34, ['#93a7b9', '#93a7b9', '#93a7b9']);
      });
    },
    'provider/physician': (b, parts) =>
      parts.forEach(([x0, y0, x1, y1, z], k) => {
        const plan = [x0, y0, x1, y1];
        const [left, right] = [b.wall(plan, 'left'), b.wall(plan, 'right')];
        b.box(plan, 0, z, WHITE);
        const above = Math.min(0.42, z * 0.4);
        b.windows(left, 3, floors(z - above), above, z - 0.04, { seed: k, w: 0.6 });
        b.windows(right, 4, floors(z), 0.1, z - 0.04, { seed: k + 4, w: 0.5 });
        b.patch(left, 0.1, 0.9, 0, above * 0.72, '#8aa9c4');
        b.patch(left, 0.42, 0.58, 0, above * 0.72, '#33536f');
        b.awning(
          left,
          0.04,
          0.96,
          above,
          (u, h) => [x0 + u * (x1 - x0), y1 + 0.16, h],
          ['#4f8fc6', '#4f8fc6'],
          1,
        );
        b.box([x0 + 0.2, y0 + 0.35, x0 + 0.55, y0 + 0.75], z, z + 0.12, WHITE);
      }),
    'provider/clinics': (b, [[x0, y0, x1, y1, z]]) => {
      const plan = [x0, y0, x1, y1];
      const [left, right] = [b.wall(plan, 'left'), b.wall(plan, 'right')];
      b.box(plan, 0, z, WHITE);
      const above = Math.min(0.42, z * 0.6);
      b.windows(right, 3, floors(z), 0.08, z - 0.04, { seed: 1, w: 0.6 });
      b.patch(left, 0.12, 0.88, 0.04, above * 0.8, '#8fb4d0');
      b.patch(left, 0.36, 0.64, 0, above * 0.8, '#33536f');
      const out = (u, h) => [x0 + u * (x1 - x0), y1 + 0.1, h];
      b.awning(left, 0, 1, above, out, ['#2f9e74', '#ffffff'], 5);
      // A green board with a white cross on the roof.
      const board = [x0 + 0.05, y1 - 0.12, x1 - 0.05, y1 - 0.04];
      b.box(board, z, z + 0.46, ['#2f9e74', '#1f7354', '#5fc09b']);
      b.letters(b.wall(board, 'left'), 0.5, z + 0.22, 0.56, '+', '#ffffff');
    },
    'provider/drugs': (b, [[x0, y0, x1, y1, z]]) => {
      const plan = [x0, y0, x1, y1];
      const [left, right] = [b.wall(plan, 'left'), b.wall(plan, 'right')];
      b.box(plan, 0, z, WHITE);
      const above = Math.min(0.5, z * 0.45);
      const sign = Math.min(0.78, z - above - 0.1);
      b.windows(right, 5, floors(z), 0.1, z - 0.04, { seed: 3 });
      b.patch(left, 0.06, 0.94, 0.05, above * 0.76, '#8fb4d0');
      b.patch(left, 0.44, 0.56, 0, above * 0.76, '#33536f');
      b.awning(
        left,
        0.02,
        0.98,
        above,
        (u, h) => [x0 + u * (x1 - x0), y1 + 0.2, h],
        ['#ffffff', '#4f8fc6'],
        8,
      );
      if (sign > 0.2) {
        const mid = above + 0.06 + sign / 2;
        b.patch(left, 0.22, 0.78, mid - sign / 2, mid + sign / 2, SIGN);
        b.letters(left, 0.5, mid, sign * 0.82, 'Rx', '#ffffff');
      }
    },
    'provider/other': (b, parts) =>
      parts.forEach(([x0, y0, x1, y1, z], k) => {
        const plan = [x0, y0, x1, y1];
        const [left, right] = [b.wall(plan, 'left'), b.wall(plan, 'right')];
        const look = [WHITE, BRICK, STONE][k];
        b.box(plan, 0, z, look);
        const above = Math.min(0.42, z * 0.55);
        b.windows(left, 2, floors(z - above), above, z - 0.04, { seed: k, w: 0.5 });
        b.windows(right, 4, floors(z), 0.1, z - 0.04, { seed: k + 4 });
        b.patch(left, 0.1, 0.9, 0.03, above * 0.74, '#8fb4d0');
        b.awning(
          left,
          0.02,
          0.98,
          above,
          (u, h) => [x0 + u * (x1 - x0), y1 + 0.18, h],
          [
            ['#ffffff', '#6fa3cf'],
            ['#ffffff', '#9a86c4'],
            ['#ffffff', '#7a97b3'],
          ][k],
          5,
        );
      }),
    'provider/longTerm': (b, parts) =>
      parts.forEach(([x0, y0, x1, y1, z], k) => {
        const plan = [x0, y0, x1, y1];
        b.box(plan, 0, z, ['#fbf3e6', '#d8c9b2', '#fbf3e6']);
        const more = { w: 0.46, h: 0.52, lit: 0.6 };
        b.windows(b.wall(plan, 'left'), 5, floors(z), 0.06, z - 0.02, { ...more, seed: k });
        b.windows(b.wall(plan, 'right'), 4, floors(z), 0.06, z - 0.02, { ...more, seed: k + 2 });
        // A long pitched roof, like a big house.
        const [e, my, top] = [0.07, (y0 + y1) / 2, z + 0.42];
        b.shape(
          [
            [x1, y0, z],
            [x1, y1, z],
            [x1, my, top],
          ],
          '#d8c9b2',
        );
        b.shape(
          [
            [x0 - e, y1 + e, z - 0.03],
            [x1 + e, y1 + e, z - 0.03],
            [x1 + e, my, top],
            [x0 - e, my, top],
          ],
          '#8d7f9f',
        );
      }),
    'provider/publicHealth': (b, [[x0, y0, x1, y1, z]]) => {
      const plan = [x0, y0, x1, y1];
      b.box(plan, 0, z, WHITE);
      const band = { w: 0.94, h: 0.42, lit: 0.55 };
      b.windows(b.wall(plan, 'left'), 1, floors(z), 0.1, z - 0.04, { ...band, seed: 1 });
      b.windows(b.wall(plan, 'right'), 1, floors(z), 0.1, z - 0.04, { ...band, seed: 2 });
      const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
      b.drum(mx - 0.3, my, z, z + 0.12, 0.3, WHITE);
      b.dome(mx - 0.3, my, z + 0.12, 0.28, 0.44, ['#dbe7f1', '#8fa9c0']);
      b.pole(mx + 0.4, my, z, z + 0.7, '#dfe9f2');
    },
  };

  /** Offices of a public program: pale stone, tall windows, a colored band under the roof. */
  function civic(b, [x0, y0, x1, y1, z], cols, band) {
    const plan = [x0, y0, x1, y1];
    b.box(plan, 0, z, STONE);
    const sides = [
      ['left', Math.max(3, cols - 1)],
      ['right', cols + 1],
    ];
    for (const [side, n] of sides) {
      const on = b.wall(plan, side);
      b.windows(on, n, floors(z, 0.5), 0.3, z - 0.26, { w: 0.46, h: 0.68, seed: n + x0 });
      b.patch(on, 0, 1, 0, 0.12, '#b9ae9c');
      b.patch(on, 0, 1, z - 0.16, z - 0.02, band ?? '#a89e8d');
    }
    b.patch(b.wall(plan, 'right'), 0.42, 0.58, 0, 0.36, '#6d6355');
    b.flat([x0 + 0.12, y0 + 0.12, x1 - 0.12, y1 - 0.12], z, '#e2d9c9');
    b.box([x0 + 0.5, y0 + 0.5, x0 + 1, y0 + 1.05], z, z + 0.18, STONE);
  }

  /** Everything along the two edges, from the back to the front. */
  function paintSites(ctx, cam, plans, dark) {
    const b = brushes(ctx, cam, dark);
    for (const { parts } of plans.values())
      for (const [x0, y0, x1, y1, z] of parts) b.shadow([x0, y0, x1, y1], Math.min(z, 3.2));
    for (const site of [...SITES].sort((p, q) => p.at - q.at)) {
      const { parts } = plans.get(site.id);
      if (sum(parts.map((p) => p[4])) > 0) PAINT[site.id](b, parts);
    }
  }

  /** A building by itself on a lawn, for a picture outside the town. An ambulance may stand there. */
  function paintAlone(ctx, cam, id, parts, lawn, van) {
    const b = brushes(ctx, cam, 0);
    b.flat(lawn, 0, LAND.lawn);
    for (const [x0, y0, x1, y1, z] of parts) b.shadow([x0, y0, x1, y1], Math.min(z, 3.2));
    PAINT[id](b, parts);
    if (van) ambulance(ctx, cam, ...van, true, false);
  }

  /** Outline of a solid as we see it. */
  const silhouette = ([x0, y0, x1, y1, z]) => [
    [x0, y1, 0],
    [x1, y1, 0],
    [x1, y0, 0],
    [x1, y0, z],
    [x0, y0, z],
    [x0, y1, z],
  ];
  /** Its visible edges, for showing how large it was. */
  const edges = ([x0, y0, x1, y1, z]) => [
    [
      [x0, y1, 0],
      [x0, y1, z],
      [x0, y0, z],
      [x1, y0, z],
      [x1, y0, 0],
    ],
    [
      [x0, y1, z],
      [x1, y1, z],
      [x1, y0, z],
    ],
    [
      [x1, y1, 0],
      [x1, y1, z],
    ],
  ];
  function paintGhost(ctx, cam, parts) {
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (const part of parts)
      for (const line of edges(part))
        line.forEach((p, k) => (k ? ctx.lineTo(...cam.at(...p)) : ctx.moveTo(...cam.at(...p))));
    ctx.stroke();
    ctx.restore();
  }
  /** One clean outline around solids, also where they overlap in the picture. */
  function paintGlow(ctx, cam, parts, color) {
    const layer = document.createElement('canvas');
    layer.width = ctx.canvas.width;
    layer.height = ctx.canvas.height;
    const on = layer.getContext('2d');
    on.setTransform(ctx.getTransform());
    on.beginPath();
    for (const part of parts) {
      silhouette(part).forEach((p, k) =>
        k ? on.lineTo(...cam.at(...p)) : on.moveTo(...cam.at(...p)),
      );
      on.closePath();
    }
    on.strokeStyle = color;
    on.lineWidth = 5;
    on.lineJoin = 'round';
    on.stroke();
    on.globalCompositeOperation = 'destination-out';
    on.fill();
    ctx.drawImage(layer, 0, 0, cam.width, cam.height);
  }
  /** Outline of a flat square on the ground. */
  function paintBlock(ctx, cam, [x0, y0, x1, y1], color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(...cam.at(x0, y0));
    for (const [x, y] of [
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ])
      ctx.lineTo(...cam.at(x, y));
    ctx.closePath();
    ctx.stroke();
  }

  // ---------- People, bills and coins ----------

  const SKIN = ['#f3d6bc', '#e2b78f', '#c99468', '#9c6a46', '#734a33'];
  const turn = 2 * Math.PI;

  /** Radius of a coin. Its area stands for its dollars. */
  /** Figures are drawn larger than life, so that they can be seen. */
  const figure = (cam) => 1.18 * Math.max(0.78, cam.a / 22.7);
  const coinSize = (dollars, a) =>
    Math.max(1.7, Math.min(26, 0.165 * Math.sqrt(dollars))) * Math.max(0.75, a / 22.7);

  function person(ctx, X, Y, s, color, stride, tint) {
    const swing = 1.9 * Math.sin(stride) * s;
    ctx.fillStyle = 'rgba(4, 16, 30, 0.35)';
    ctx.beginPath();
    ctx.ellipse(X, Y, 3.4 * s, 1.5 * s, 0, 0, turn);
    ctx.fill();
    ctx.strokeStyle = '#0a2034';
    ctx.lineWidth = 1.7 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(X - 0.9 * s, Y - 4.5 * s);
    ctx.lineTo(X - 0.9 * s + swing, Y - 0.4 * s);
    ctx.moveTo(X + 0.9 * s, Y - 4.5 * s);
    ctx.lineTo(X + 0.9 * s - swing, Y - 0.4 * s);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(X - 2.9 * s, Y - 10 * s, 5.8 * s, 6.6 * s, 2.4 * s);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y - 12 * s, 2.5 * s, 0, turn);
    ctx.stroke();
    ctx.fillStyle = tint;
    ctx.fill();
  }

  function sheet(ctx, X, Y, s, lost) {
    ctx.save();
    ctx.translate(X, Y - 9 * s);
    ctx.rotate(-0.12);
    ctx.fillStyle = lost ? '#c3ccd5' : '#ffffff';
    ctx.strokeStyle = '#0a2034';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.rect(-3.6 * s, -4.8 * s, 7.2 * s, 9.6 * s);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#7d93a8';
    ctx.lineWidth = Math.max(0.7, 0.8 * s);
    ctx.beginPath();
    for (const y of [-2.4, 0, 2.4]) {
      ctx.moveTo(-2.2 * s, y * s);
      ctx.lineTo((y > 2 ? 0.4 : 2.2) * s, y * s);
    }
    ctx.stroke();
    ctx.restore();
  }

  function coin(ctx, X, Y, r, color, s) {
    ctx.fillStyle = 'rgba(4, 16, 30, 0.3)';
    ctx.beginPath();
    ctx.ellipse(X, Y, 0.8 * r, 0.35 * r, 0, 0, turn);
    ctx.fill();
    const y = Y - r - 3 * s;
    ctx.fillStyle = color;
    ctx.strokeStyle = r > 3 ? '#fff' : '#0a2034';
    ctx.lineWidth = r > 6 ? 1.3 : 0.8;
    ctx.beginPath();
    ctx.arc(X, y, r, 0, turn);
    ctx.fill();
    ctx.stroke();
    if (r < 5) return;
    ctx.fillStyle = '#0a2034';
    ctx.font = `700 ${1.35 * r}px "Hanken Grotesk", "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('$', X, y + 0.08 * r);
  }

  function ambulance(ctx, cam, x, y, alongX, blink) {
    const b = brushes(ctx, cam, 0);
    const plan = (from, to, half) =>
      alongX ? [x + from, y - half, x + to, y + half] : [x - half, y + from, x + half, y + to];
    b.shadow(plan(-0.42, 0.42, 0.2), 0.3);
    b.box(plan(-0.42, 0.42, 0.2), 0.07, 0.44, ['#ffffff', '#ccd8e3', '#ffffff']);
    for (const side of ['left', 'right']) {
      const on = b.wall(plan(-0.42, 0.42, 0.2), side);
      b.patch(on, 0, 1, 0.16, 0.24, SIGN);
      b.windows(on, 2, 1, 0.26, 0.42, { w: 0.6, h: 0.8, glass: '#33536f' });
    }
    const [X, Y] = cam.at(x, y, 0.5);
    ctx.fillStyle = blink ? '#8fd3ff' : '#2f6fb0';
    ctx.beginPath();
    ctx.arc(X, Y, 0.11 * cam.a, 0, turn);
    ctx.fill();
  }

  /** Where a click should find something that moves. */
  function handle(item, cam) {
    const [X, Y] = cam.at(item.x, item.y);
    const s = figure(cam);
    if (item.leg.kind === 'coin') return [X, Y - coinSize(item.leg.amount, cam.a) - 3 * s];
    return [X, Y - (item.leg.kind === 'bill' ? 9 : 7) * s];
  }

  /**
   * Paint everything that moves, from back to front. `look(item)` says how strongly to show
   * it: 0 hides it, 1 is normal.
   */
  function paintMoving(ctx, cam, items, { ink, look, small, now }) {
    const s = figure(cam);
    items.sort((p, q) => p.x + p.y - q.x - q.y);
    for (const item of items) {
      const { leg, x, y } = item;
      const strength = look(item);
      if (strength <= 0) continue;
      ctx.globalAlpha = strength;
      const [X, Y] = cam.at(x, y);
      const id = leg.who ?? leg.visit?.who ?? 0;
      if (leg.kind === 'patient' || leg.kind === 'worker')
        person(
          ctx,
          X,
          Y,
          s * (leg.kind === 'patient' && small(leg.who) ? 0.72 : 1),
          leg.kind === 'patient' ? ink.patients : ink.work,
          (X + 2 * Y) * 0.45,
          SKIN[Math.floor(5 * scatter(id))],
        );
      else if (leg.kind === 'ambulance')
        ambulance(ctx, cam, x, y, item.alongX, Math.floor(now / 220) % 2 === 0);
      else if (leg.kind === 'bill') sheet(ctx, X, Y, s, leg.lost);
      else coin(ctx, X, Y, coinSize(leg.amount, cam.a), ink.money, s);
    }
    ctx.globalAlpha = 1;
  }

  /** Ring on the ground around somebody. */
  function paintRing(ctx, cam, x, y, r, color) {
    const [X, Y] = cam.at(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(X, Y, r * cam.a * Math.SQRT2, (r * cam.a) / Math.SQRT2, 0, 0, turn);
    ctx.stroke();
  }
  function paintTrail(ctx, cam, { line }) {
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([2, 5]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    line.forEach(([x, y], k) => (k ? ctx.lineTo(...cam.at(x, y)) : ctx.moveTo(...cam.at(x, y))));
    ctx.stroke();
    ctx.restore();
  }

  /** How dark it is: 0 by day, 1 at night. */
  function darkness(t) {
    const hour = 24 * fraction(t);
    const ramp = (from, to) => Dots.ease(Math.max(0, Math.min(1, (hour - from) / (to - from))));
    return hour < 12 ? 1 - ramp(5, 7) : ramp(19, 21);
  }

  /** Whether a point of the picture lies inside a building. */
  function hits(cam, part, X, Y) {
    const points = silhouette(part).map((p) => cam.at(...p));
    let inside = false;
    points.forEach(([x0, y0], k) => {
      const [x1, y1] = points[(k + 1) % points.length];
      if (y0 > Y !== y1 > Y && X < ((x1 - x0) * (Y - y0)) / (y1 - y0) + x0) inside = !inside;
    });
    return inside;
  }

  return {
    IN,
    PLOTS,
    ROOFS,
    camera,
    coinSize,
    darkness,
    handle,
    hits,
    measure,
    mix,
    paintAlone,
    paintBlock,
    paintGhost,
    paintGlow,
    paintLand,
    paintMoving,
    paintRing,
    paintSites,
    paintTrail,
    silhouette,
    solids,
  };
})();
