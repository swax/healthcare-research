// How the page is put together: every chapter can be found, every link leads somewhere, and every
// number and explained word has something behind it. Reads the files as text, without a browser.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../explorer/data.js';
import '../explorer/dots.js';
import '../explorer/town.js';
import '../explorer/scene.js';
import type { Pack } from '../src/explorer.ts';
import { evidence } from '../src/load.ts';

const { SIM: sim, Scene } = globalThis as unknown as {
  SIM: Pack;
  Scene: { camera(width: number): { height: number } };
};
const read = (name: string): string => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const html = read('explorer/index.html');
const body = html.slice(html.indexOf('<body'));
const every = (pattern: RegExp, text = body): string[] =>
  [...text.matchAll(pattern)].map((m) => m[1]!);

const scripts = every(/<script src="([\w.-]+)"/g);
/** The scripts that build the page, without the data. */
const code = scripts
  .filter((name) => name !== 'data.js' && name !== 'hospitals.js')
  .map((name) => read(`explorer/${name}`))
  .join('\n');
const ids = every(/ id="([\w-]+)"/g);
const chapters = body
  .split(/<article(?=\s)/)
  .slice(1)
  .map((text) => ({ id: every(/^[^>]* id="([\w-]+)"/g, text)[0]!, text }));

test('the page loads every script in its folder, except the one that must not be shared', () => {
  const files = readdirSync(new URL('../explorer/', import.meta.url));
  const expected = files.filter((name) => name.endsWith('.js') && name !== 'rand.js');
  assert.deepEqual([...scripts].sort(), expected.sort());
});

test('every chapter has a title, a short answer and a link in the bar', () => {
  assert.equal(chapters.length, 11);
  const [search] = every(/name="claude:search"\s+content="([^"]+)"/g, html);
  assert.ok(search!.length < 600 && search!.includes('eleven chapters'), 'the text for search');

  const bar = body.slice(body.indexOf('id="bar"'), body.indexOf('id="toc"'));
  assert.deepEqual(
    every(/href="#([\w-]+)"/g, bar),
    chapters.map((c) => c.id),
  );
  for (const { id, text } of chapters) {
    assert.ok(text.includes(`<h1 id="${id}-title">`), `${id}: title`);
    assert.equal(every(/class="(answer)"/g, text).length, 1, `${id}: one short answer`);
    const levels = every(/<h([1-6])/g, text).map(Number);
    assert.equal(levels.filter((n) => n === 1).length, 1, `${id}: one title`);
    levels.forEach((n, k) =>
      assert.ok(n === 1 ? k === 0 : n <= levels[k - 1]! + 1, `${id}: heading ${k + 1} skips`),
    );
    // The contents list every section by its name, or by its headings.
    for (const section of text.split('<section').slice(1)) {
      const [tag] = section.split('>');
      assert.match(tag!, / id="/, `${id}: a section without an address`);
      assert.match(section, / data-name="|<h2|id="lever-list"/, `${id}: a section without a name`);
    }
  }
});

test('every link on the page leads somewhere', () => {
  assert.equal(new Set(ids).size, ids.length, 'an id is used twice');
  const made = sim.policies.flatMap((p) => [`change-${p.id}`, `changes-${p.group}`]);
  const targets = new Set([...ids, ...made]);
  const links = [
    ...every(/href="#([^"]*)"/g),
    ...every(/href: '#([^']*)'/g, code),
    ...every(/location\.hash = '([^']*)'/g, code),
  ];
  assert.ok(links.length > 20);
  for (const link of links) assert.ok(targets.has(link), `#${link}`);
  // Links from the documents, and those that people saved before the page had chapters.
  const documents = ['README.md', 'FINDINGS.md', 'docs/MODEL.md'].map(read).join('\n');
  const saved =
    'map why prices hospitals first fees clinic stuck made market refuse say-no big-bills states since-1999 levers trust';
  for (const link of [...every(/index\.html#([\w-]+)/g, documents), ...saved.split(' ')])
    assert.ok(targets.has(link), `#${link}, from elsewhere`);
  for (const id of every(/aria-(?:labelledby|describedby|controls)="([\w-]+)"/g))
    assert.ok(targets.has(id), `a name from ${id}`);
  // Names that claude.ai keeps for itself.
  for (const id of targets)
    assert.doesNotMatch(id, /^(settings|sidebar|customize|upgrade|downloads|comment-.*)$/);
});

test('every number and every explained word on the page has something behind it', () => {
  const numbers = new Set(every(/ data-n="(\w+)"/g));
  assert.ok(numbers.size > 100);
  for (const name of numbers) {
    // Both ends of a stretch of time are named in one go.
    const [, stem] = /^(\w+?)(?:From|To)$/.exec(name) ?? [];
    const given = new RegExp(`\\b${name}(:|,\\s*\\n)${stem ? `|'${stem}'` : ''}`);
    assert.ok(given.test(code), `no script gives ${name}`);
  }
  const words = new Set(every(/ data-w="([\w-]+)"/g));
  const explained = ids.filter((id) => id.startsWith('word-') && !/^word-(name|text)$/.test(id));
  assert.deepEqual([...words].map((w) => `word-${w}`).sort(), explained.sort());
});

test('what the page says without the data is true', () => {
  // The town keeps its place while the scripts load.
  const [wide, high] = /aspect-ratio: ([\d.]+) \/ ([\d.]+)/.exec(html)!.slice(1).map(Number);
  assert.ok(Math.abs(Scene.camera(5200).height / 5200 - high! / wide!) < 0.0005);
  const { privatePaymentToCost: byPrivate, medicarePaymentToCost: medicare } = evidence.facts;
  assert.ok(body.replace(/\s+/g, ' ').includes('own survey about 1.7.'));
  assert.equal((byPrivate.v[0]! / medicare.v[0]!).toFixed(1), '1.7');
});
