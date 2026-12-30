// The way around the page. It has eleven chapters, and one of them is open at a time. The address
// names the open chapter or something in it, so links, the Back button and a reload all work. Closed
// chapters are `hidden="until-found"`: the browser's own search still finds what is in them.
globalThis.Chapters = (() => {
  const { $, el } = globalThis.UI;

  const chapters = [...document.querySelectorAll('.chapter')];
  /** The short names in the bar at the top, by chapter. */
  const names = new Map(
    [...document.querySelectorAll('#bar li a')].map((a) => [a.hash.slice(1), a.textContent]),
  );
  const titleOf = (chapter) => chapter.querySelector('h1').textContent;
  let current = null;

  /** Open one chapter and close the others. */
  function open(chapter) {
    if (chapter === current) return;
    current = chapter;
    for (const c of chapters)
      if (c === chapter) c.removeAttribute('hidden');
      else c.setAttribute('hidden', 'until-found');
    for (const a of document.querySelectorAll('#bar li a, #toc > ul > li > a')) {
      const here = a.hash === `#${chapter.id}`;
      if (here) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
      a.parentElement.classList.toggle('open', here);
    }
    $('here').textContent = names.get(chapter.id);
    document.title = `${names.get(chapter.id)} \u00b7 Health cost simulator`;
  }

  // ---------- Visits ----------

  /** What the address names, if the page has it, and the chapter it is in. */
  const named = () => document.getElementById(location.hash.slice(1));
  const chapterOf = (node) => node?.closest('.chapter');

  /**
   * Every visit to a place on the page has a number, which the browser's history keeps. It tells a
   * step back, which returns to the same spot and button, from a new visit, which starts at the top
   * of its target. `left` has what each visit needs for that: how far down the page it was, what the
   * reader used last, and which chapter sent them to the town.
   */
  let visit = Date.now(); // higher than any number from before a reload
  let sentBy;
  const left = new Map([[visit, { y: 0 }]]);
  /** Write the number, and maybe another address, into the history. Some frames do not allow it. */
  function note(address) {
    try {
      history.replaceState({ visit }, '', address);
    } catch {
      // The page works without it. Only a step back is less exact.
    }
  }
  /** Who scrolls on a step back: the browser ("auto") or this page ("manual"). */
  function scrolls(mode) {
    try {
      history.scrollRestoration = mode;
    } catch {
      // As above.
    }
  }

  /** Show where a link leads. A closed row opens. */
  function goTo(target) {
    if (target.matches('details')) target.open = true;
    target.scrollIntoView();
  }
  /** Move the keyboard and screen readers there too. */
  function focusOn(target) {
    const spot =
      target.querySelector(target.matches('details') ? 'summary' : 'h1, h2, h3') ?? target;
    if (spot.tabIndex < 0) spot.tabIndex = -1;
    spot.focus({ preventScroll: true });
  }
  const shut = (id) => {
    if ($(id).hidePopover && $(id).matches(':popover-open')) $(id).hidePopover();
  };

  function arrive({ state }) {
    shut('toc');
    shut('word');
    const again = left.has(state?.visit);
    visit = again ? state.visit : visit + 1;
    if (!again) {
      left.set(visit, { from: sentBy, y: scrollY });
      note();
    }
    sentBy = undefined;
    const { from, used, y } = left.get(visit);
    $('return').hidden = from === undefined;
    $('return').firstElementChild.textContent = `Back to: ${from}`;

    const target = named();
    if (location.hash && !chapterOf(target)) return;
    open(chapterOf(target) ?? chapters[0]);
    if (again) {
      scrollTo(0, y);
      if (used?.isConnected) used.focus({ preventScroll: true });
    } else if (target) {
      goTo(target);
      // The browser goes there too, right after this, and takes the focus away. So this waits.
      setTimeout(focusOn, 0, target);
    } else scrollTo(0, 0);
    left.get(visit).y = scrollY;
  }

  /** Show a change or a year in the town. A link there leads back to where the reader was. */
  function toTown(page, { policy, year }) {
    sentBy = names.get(current.id);
    location.hash = 'map';
    open(chapters[0]);
    page.show('town');
    if (year) page.setYear(year);
    else page.setPolicy(policy);
  }

  // ---------- Contents ----------

  /** A sentence as a copy, with the words that are explained on a click as plain text. */
  function plain(node) {
    const copy = node.cloneNode(true);
    for (const term of copy.querySelectorAll('.term')) term.replaceWith(...term.childNodes);
    return copy.childNodes;
  }
  /** The parts of a chapter: [where a link leads, its name]. */
  const partsOf = (chapter) =>
    [...chapter.querySelectorAll('section')].flatMap((section) =>
      section.dataset.name
        ? [[section.id, section.dataset.name]]
        : [...section.querySelectorAll('h2')].map((h) => [h.id || section.id, h.textContent]),
    );
  const linksTo = (parts) =>
    el(
      'ul',
      { role: 'list' },
      parts.map(([id, name]) => el('li', {}, el('a', { href: `#${id}` }, name))),
    );

  function contents() {
    $('toc').append(
      el(
        'ul',
        { role: 'list' },
        chapters.map((c) =>
          el('li', {}, el('a', { href: `#${c.id}` }, names.get(c.id)), linksTo(partsOf(c))),
        ),
      ),
    );
    chapters.forEach((c, k) => {
      if (k > 0) {
        $('answer-list').append(
          el(
            'li',
            {},
            el('h3', {}, el('a', { href: `#${c.id}` }, titleOf(c))),
            el('p', {}, ...plain(c.querySelector('.answer'))),
          ),
        );
        c.querySelector('header').append(
          el('nav', { class: 'within', 'aria-label': 'In this chapter' }, linksTo(partsOf(c))),
        );
      }
      const way = (word, other) =>
        other
          ? el(
              'a',
              { href: `#${other.id}`, class: word.toLowerCase() },
              el('small', {}, word),
              ' ',
              el('span', {}, titleOf(other)),
            )
          : '';
      c.append(
        el(
          'nav',
          { class: 'onward night', 'aria-label': 'Previous and next chapter' },
          way('Previous', chapters[k - 1]),
          way('Next', chapters[k + 1]),
        ),
      );
    });
  }

  // ---------- Words ----------

  /** Show what a word means, right below it. A second click hides it again. */
  function explain(term) {
    const box = $('word');
    const { w } = term.dataset;
    const shown = box.matches(':popover-open');
    if (shown && box.dataset.w === w) {
      box.hidePopover();
      return;
    }
    box.dataset.w = w;
    $('word-name').textContent = $(`word-${w}`).textContent;
    $('word-text').textContent = $(`word-${w}`).nextElementSibling.textContent;
    const [at] = term.getClientRects();
    const room = document.documentElement.clientWidth - 12 - Math.min(360, innerWidth - 24);
    box.style.left = `${Math.max(12, Math.min(at.left, room)) + scrollX}px`;
    box.style.top = `${at.bottom + 8 + scrollY}px`;
    if (!shown) box.showPopover({ source: term });
    box.scrollIntoView({ block: 'nearest' });
  }

  function fill() {
    contents();
    document.addEventListener(
      'click',
      (event) => {
        const used = event.target.closest('a, button, summary');
        if (!used) return;
        const here = left.get(visit);
        here.y = scrollY;
        if (!used.closest('#bar, #toc, #word')) here.used = used;
        if (used.matches('.term') && used.popoverTargetElement) {
          event.preventDefault();
          explain(used);
        }
      },
      { capture: true },
    );
    document.querySelector('.skip').addEventListener('click', (event) => {
      event.preventDefault();
      scrollTo(0, 0);
      focusOn(current);
    });
    $('return').addEventListener('click', (event) => {
      event.preventDefault();
      history.back();
    });
    addEventListener('scroll', () => (left.get(visit).y = scrollY), { passive: true });
    addEventListener('popstate', arrive);
    // While the page is open, a step back is up to `arrive`. A reload is up to the browser.
    addEventListener('pageshow', () => setTimeout(scrolls, 0, 'manual'));
    addEventListener('pagehide', () => scrolls('auto'));
    // The browser's search has found something in a closed chapter.
    for (const chapter of chapters)
      chapter.addEventListener('beforematch', () => {
        open(chapter);
        setTimeout(() => {
          if (chapterOf(named()) !== chapter) note(`#${chapter.id}`);
        });
      });

    note();
    const target = named();
    open(chapterOf(target) ?? chapters[0]);
    // The browser has looked for the target already, but these scripts have only made some of them.
    const [load] = performance.getEntriesByType('navigation');
    if (chapterOf(target) && load?.type !== 'reload') goTo(target);
  }

  return { fill, toTown };
})();
