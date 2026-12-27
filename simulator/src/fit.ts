// Straight-line comparisons between many hospitals: how much does one thing change with others?
// Weighted least squares, with three options that matter here:
//   - `within`: compare hospitals only with others of their own group, such as their state
//   - `alike`: hospitals of one company are not independent cases, so they count as one for the error
//   - `instead`: where a cause was measured together with the effect, and shares its errors, only
//     the part of it that goes with something measured separately is used (an instrument)

export interface Question {
  /** What is to be explained, case by case. */
  effect: number[];
  /** One list per cause. */
  causes: number[][];
  instead?: number[][];
  weight: number[];
  within?: unknown[];
  alike: unknown[];
}

export interface Answer {
  /** Change in the effect for one more unit of each cause, the others held constant. */
  slopes: number[];
  /** 95% of the time the truth is within this distance. */
  give: number[];
  /** Share of the differences explained. */
  explained: number;
}

/** Inverse of a small square matrix. */
function inverse(m: number[][]): number[][] {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let top = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[top]![c]!)) top = r;
    if (Math.abs(a[top]![c]!) < 1e-12) throw new Error('two causes say the same thing');
    [a[c], a[top]] = [a[top]!, a[c]!];
    const lead = a[c]![c]!;
    a[c] = a[c]!.map((x) => x / lead);
    for (let r = 0; r < n; r++) {
      const k = a[r]![c]!;
      if (r !== c && k !== 0) a[r] = a[r]!.map((x, j) => x - k * a[c]![j]!);
    }
  }
  return a.map((row) => row.slice(n));
}

/** Each value minus the weighted average of its group. */
export function apartFrom(values: number[], weight: number[], group?: unknown[]): number[] {
  const groups = new Map<unknown, { w: number; s: number }>();
  values.forEach((v, k) => {
    const g = groups.get(group?.[k]) ?? { w: 0, s: 0 };
    groups.set(group?.[k], { w: g.w + weight[k]!, s: g.s + weight[k]! * v });
  });
  return values.map((v, k) => {
    const g = groups.get(group?.[k])!;
    return v - g.s / g.w;
  });
}

export function fit(q: Question): Answer {
  const { weight } = q;
  const beside = (list: number[]): number[] => apartFrom(list, weight, q.within);
  const y = beside(q.effect);
  const x = q.causes.map(beside);
  const z = q.instead?.map(beside) ?? x;
  const both = (a: number[], b: number[]): number =>
    a.reduce((s, v, k) => s + weight[k]! * v * b[k]!, 0);

  const turn = inverse(z.map((row) => x.map((column) => both(row, column))));
  const zy = z.map((row) => both(row, y));
  const slopes = turn.map((row) => row.reduce((s, v, j) => s + v * zy[j]!, 0));
  const rest = y.map((v, k) => v - slopes.reduce((s, b, j) => s + b * x[j]![k]!, 0));

  const pulls = new Map<unknown, number[]>();
  rest.forEach((e, k) => {
    const pull = pulls.get(q.alike[k]) ?? z.map(() => 0);
    pulls.set(
      q.alike[k],
      pull.map((s, j) => s + weight[k]! * e * z[j]![k]!),
    );
  });
  const few = pulls.size / (pulls.size - 1);
  const give = turn.map((row) => {
    let variance = 0;
    for (const pull of pulls.values())
      variance += row.reduce((s, v, j) => s + v * pull[j]!, 0) ** 2;
    return 1.96 * Math.sqrt(few * variance);
  });
  return { slopes, give, explained: 1 - both(rest, rest) / both(y, y) };
}
