/* the window that keeps the edges of each slice from adding noise */
export const hann = (n) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/* a fast Fourier transform of a fixed size, done in place. w is the square root of the hann window, for taking sound
   apart and putting it back together */
export function createFft(n) {
  const c = new Float64Array(n / 2),
    s = new Float64Array(n / 2),
    w = new Float64Array(n),
    rev = new Uint32Array(n),
    bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) {
    c[i] = Math.cos((2 * Math.PI * i) / n);
    s[i] = -Math.sin((2 * Math.PI * i) / n);
  }
  for (let i = 0; i < n; i++) {
    w[i] = Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    let r = 0;
    for (let b = 0; b < bits; b++) if ((i >> b) & 1) r |= 1 << (bits - 1 - b);
    rev[i] = r;
  }
  return {
    n,
    w,
    go(re, im) {
      for (let i = 0; i < n; i++) {
        const j = rev[i];
        if (i < j) {
          let t = re[i];
          re[i] = re[j];
          re[j] = t;
          t = im[i];
          im[i] = im[j];
          im[j] = t;
        }
      }
      for (let L = 2; L <= n; L <<= 1) {
        const h = L >> 1,
          st = n / L;
        for (let i = 0; i < n; i += L)
          for (let k = 0; k < h; k++) {
            const x = i + k,
              y = x + h,
              cc = c[k * st],
              ss = s[k * st],
              a = re[y] * cc - im[y] * ss,
              b = re[y] * ss + im[y] * cc;
            re[y] = re[x] - a;
            im[y] = im[x] - b;
            re[x] += a;
            im[x] += b;
          }
      }
    },
  };
}
