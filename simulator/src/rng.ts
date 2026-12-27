// Repeatable randomness.
//
// Every random draw comes from a stream keyed by (seed, who, what for). Two consequences:
//   1. A run can be repeated exactly, and one person's year can be replayed on its own.
//   2. When a policy changes, each person keeps the same luck: the same accident, the same
//      cancer. Differences between two runs are then caused by the policy, not by chance,
//      so a small sample gives sharp answers.

/** Mix three integers into one well-scrambled 32-bit seed. */
export function mix(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ b, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16) ^ c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x165667b1);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A small, fast generator (mulberry32). One instance is reused by re-seeding it. */
export class Rng {
  #state = 0;

  seed(a: number, b: number, c: number): this {
    this.#state = mix(a, b, c) | 0;
    return this;
  }

  /** Uniform on (0, 1). Never returns exactly 0 or 1. */
  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) | 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296;
  }

  /** Standard normal. One uniform in, one normal out, so streams stay aligned across runs. */
  normal(): number {
    return inverseNormal(this.next());
  }

  /** Integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}

/** Inverse of the standard normal distribution (Acklam's rational approximation). */
export function inverseNormal(p: number): number {
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716,
    2.506628277459239,
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972,
    -13.28068155288572,
  ];
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734,
    4.374664141464968, 2.938163982698783,
  ];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q: number): number =>
    (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
    ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 0.97575) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) /
    (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1)
  );
}

/** How many events happen, given an average rate and one uniform draw. */
export function poisson(u: number, rate: number): number {
  if (rate <= 0) return 0;
  if (rate > 40) return Math.max(0, Math.round(rate + Math.sqrt(rate) * inverseNormal(u)));
  let p = Math.exp(-rate);
  let cumulative = p;
  let k = 0;
  while (u > cumulative && k < 400) {
    k += 1;
    p *= rate / k;
    cumulative += p;
  }
  return k;
}

/** Lognormal multiplier with mean 1 and the given coefficient of variation. */
export function lognormal(z: number, cv: number): number {
  const s2 = Math.log(1 + cv * cv);
  return Math.exp(Math.sqrt(s2) * z - s2 / 2);
}

/** Index of the bucket a uniform draw falls into, for weights that need not sum to 1. */
export function pick(u: number, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let x = u * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i]!;
    if (x < 0) return i;
  }
  return weights.length - 1;
}

/** Shuffle in place. */
export function shuffle<T>(list: T[], rng: Rng): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}
