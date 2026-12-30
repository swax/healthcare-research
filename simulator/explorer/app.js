// The page: what the town and the money map share, and the switch between them.
{
  const { Chapters, Dots, Lookup, MapView, Sections, TownView, UI } = globalThis;
  const { $, calm, el, GROUP, LAYERS, sim } = UI;

  const amountsToday = Dots.amountsUnder(sim);
  const sizeToday = Dots.sizes(sim, amountsToday);
  /**
   * What every part of the page can see. Amounts are $ millions a year for the country. The
   * year is only for the town: the money map always shows today.
   */
  const page = {
    policy: null,
    year: sim.year,
    amountsToday,
    sizeToday,
    amounts: amountsToday,
    sizeNow: sizeToday,
    legend,
    setPolicy,
    setYear,
    show,
    /** Go to the town with a change or a year: { policy } or { year }. */
    toTown: (change) => Chapters.toTown(page, change),
  };
  const views = { town: TownView.open(page), map: MapView.open(page) };
  let shown = 'town';
  let playing = !calm;

  const YEARS = [sim.then.year, sim.year];

  /** Show a change to today's system, or another year. Changes only exist for today. */
  function turnTo(policy, year) {
    page.policy = policy;
    page.year = policy ? sim.year : year;
    page.amounts = policy ? Dots.amountsUnder(sim, policy) : amountsToday;
    page.sizeNow = policy ? Dots.sizes(sim, page.amounts) : sizeToday;
    $('policy').value = policy?.id ?? '';
    for (const y of YEARS) $(`year-${y}`).setAttribute('aria-pressed', String(y === page.year));
    views[shown].update();
    views[shown].describe();
    legend();
  }
  function setPolicy(id) {
    turnTo(sim.policies.find((p) => p.id === id) ?? null, page.year);
  }
  function setYear(year) {
    if (year !== page.year) turnTo(null, year);
  }

  function legend() {
    const text = views[shown].legend();
    for (const layer of LAYERS) {
      const button = $(`layer-${layer}`);
      button.setAttribute('aria-pressed', String(views[shown].layers.has(layer)));
      button.querySelector('small').textContent = text[layer];
    }
  }

  function show(name) {
    shown = name;
    for (const id of Object.keys(views)) {
      $(`${id}-view`).hidden = id !== name;
      $(`show-${id}`).setAttribute('aria-pressed', String(id === name));
      for (const node of document.querySelectorAll(`[data-only="${id}"]`))
        node.hidden = id !== name;
    }
    UI.hideTip();
    legend();
    views[name].resize();
    views[name].update();
    views[name].describe();
  }

  // ---------- Controls ----------

  for (const id of Object.keys(views)) $(`show-${id}`).addEventListener('click', () => show(id));
  for (const y of YEARS) $(`year-${y}`).addEventListener('click', () => setYear(y));
  for (const layer of LAYERS)
    $(`layer-${layer}`).addEventListener('click', () => {
      const { layers } = views[shown];
      if (!layers.delete(layer)) layers.add(layer);
      legend();
      views[shown].relayer();
    });
  const playText = () => ($('play').textContent = playing ? 'Pause' : 'Play');
  $('play').addEventListener('click', () => {
    playing = !playing;
    playText();
  });
  $('policy').append(
    el('option', { value: '' }, 'No change'),
    ...Object.entries(GROUP).map(([g, name]) =>
      el(
        'optgroup',
        { label: name },
        sim.policies
          .filter((p) => p.group === g)
          .map((p) => el('option', { value: p.id }, p.label)),
      ),
    ),
  );
  $('policy').addEventListener('change', (event) => setPolicy(event.target.value || null));

  Sections.fill(page);
  Lookup.fill();
  Chapters.fill();

  // ---------- Start ----------

  /** `kept` is what the reader had chosen before the page reloaded itself, if anything. */
  function start(kept) {
    if (kept?.place && !location.hash) location.hash = kept.place;
    if (YEARS.includes(kept?.year)) page.year = kept.year;
    for (const [id, view] of Object.entries(views)) view.load(kept?.[id]);
    Lookup.load(kept?.hospital);
    playing = kept?.playing ?? !calm;
    playText();
    show(kept?.shown ?? 'town');
    turnTo(sim.policies.find((p) => p.id === kept?.policy) ?? null, page.year);

    const visible = new Set();
    const watch = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries)
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
    });
    const measure = new ResizeObserver(() => views[shown].resize());
    for (const view of Object.values(views)) {
      watch.observe(view.screen);
      measure.observe(view.screen);
    }
    let last = performance.now();
    const frame = (now) => {
      requestAnimationFrame(frame);
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (visible.has(views[shown].screen)) views[shown].frame(now, playing ? seconds : 0);
    };
    requestAnimationFrame(frame);
    // The town paints letters on its signs, so it has to wait for the font.
    document.fonts?.ready.then(() => views[shown].resize());
  }

  // When a new version is published, an open page reloads. This hands the reader's choices over.
  const hot = window.claude?.hot;
  hot?.snapshot(() => ({
    place: location.hash,
    shown,
    playing,
    year: page.year,
    policy: page.policy?.id ?? null,
    hospital: Lookup.save(),
    town: views.town.save(),
    map: views.map.save(),
  }));
  if (hot?.ready) hot.ready(start);
  else start(hot?.data);
}
