// Parameter files wrap every number as { v, u, s, c, n }: value, unit, source, confidence,
// note. The model wants just the values; this strips the wrapping and keeps the types.
import type { raw } from './load.ts';

export type Confidence = 'reported' | 'estimate' | 'calibrated' | 'assumption';

/** Anything with a `v` becomes that value; keys starting with "_" are comments. */
export type Unwrap<T> = T extends { v: infer V }
  ? V
  : T extends object
    ? { [K in keyof T as K extends `_${string}` ? never : K]: Unwrap<T[K]> }
    : T;

export type Params = Unwrap<typeof raw>;

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

export function unwrap<T>(node: T): Unwrap<T> {
  if (!isObject(node)) return node as Unwrap<T>;
  if ('v' in node) return node.v as Unwrap<T>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node))
    if (!key.startsWith('_')) out[key] = unwrap(value);
  return out as Unwrap<T>;
}

/**
 * The same parameters with some of them changed, both still wrapped. A changed value brings its
 * own source and note. Where a value is a set of numbers, those left out of the change stay.
 */
export function overlay<T>(base: T, change: unknown, path = ''): T {
  if (!isObject(base) || !isObject(change)) throw new Error(`${path} cannot be changed like this`);
  if ('v' in base) {
    if (!('v' in change)) throw new Error(`${path} needs a value`);
    return { u: base.u, ...change, v: merged(base.v, change.v) } as T;
  }
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(change)) {
    if (!(key in base)) throw new Error(`no such parameter: ${path}${key}`);
    out[key] = overlay(base[key], value, `${path}${key}.`);
  }
  return out as T;
}
const merged = (base: unknown, change: unknown): unknown =>
  isObject(base) && isObject(change)
    ? {
        ...base,
        ...Object.fromEntries(Object.entries(change).map(([k, x]) => [k, merged(base[k], x)])),
      }
    : change;

export interface ParamRow {
  path: string;
  value: unknown;
  unit: string;
  source: string;
  confidence: Confidence;
  note: string;
}

/** Every wrapped number in a parameter tree, for the audit table and the tests. */
export function listParams(node: unknown, path = ''): ParamRow[] {
  if (!isObject(node)) return [];
  if ('v' in node)
    return [
      {
        path,
        value: node.v,
        unit: String(node.u ?? ''),
        source: String(node.s ?? ''),
        confidence: (node.c ?? '') as Confidence,
        note: String(node.n ?? ''),
      },
    ];
  return Object.entries(node)
    .filter(([key]) => !key.startsWith('_'))
    .flatMap(([key, value]) => listParams(value, path ? `${path}.${key}` : key));
}
