/* Runs the decision trees that judge candidates. They were trained on generated songs. */
let trees;

export async function loadTrees() {
  trees ??= (await import('./trained-trees.js')).default;
}

export const trainedTrees = () => trees;

/* M: one set of trees, X: rows of w features. Returns how likely each row is to be real, 0 to 1 */
export function scoreTrees(M, X, w) {
  const n = X.length / w,
    out = new Float32Array(n),
    { root, f, t, l, r } = M;
  for (let i = 0; i < n; i++) {
    let s = M.base;
    const o = i * w;
    for (let q = 0; q < root.length; q++) {
      let j = root[q];
      while (f[j] >= 0) j = X[o + f[j]] <= t[j] ? l[j] : r[j];
      s += t[j];
    }
    out[i] = 1 / (1 + Math.exp(-s));
  }
  return out;
}
