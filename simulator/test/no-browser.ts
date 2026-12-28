// The little of a browser that explorer/ui.js asks for while it loads. Import this before it.
Object.assign(globalThis, {
  document: { getElementById: () => ({}), documentElement: {} },
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  matchMedia: () => ({ matches: false }),
  addEventListener: () => {},
});
