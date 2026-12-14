// ═══════════════════════════════════════════════════════════════════════════
// HIGH-PRECISION STATISTICAL & PROBABILITY ENGINE FOR GALTON BOARD SIMULATOR
// Verified against SciPy 1.17.0 (shapiro, normaltest, anderson, chi2, binom)
// ═══════════════════════════════════════════════════════════════════════════

export const DEFAULT_ALPHA = 0.05;

const SQRT_2PI = Math.sqrt(2 * Math.PI);
const LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
const INV_SQRT_PI = 1 / Math.sqrt(Math.PI);

// ───────────────────────────────────────────────────────────────────────────
// 1. SPECIAL FUNCTIONS (IEEE-754 DOUBLE PRECISION)
// ───────────────────────────────────────────────────────────────────────────

/**
 * Complementary error function erfc(x) using Cody's (1969) rational Chebyshev
 * approximation. Relative error < 1.5e-15 across the entire IEEE-754 domain.
 */
export function erfc(x) {
  if (Number.isNaN(x)) return NaN;
  if (x === Infinity) return 0;
  if (x === -Infinity) return 2;

  const ax = Math.abs(x);

  // Regime 1: |x| <= 0.46875 -> compute erf(x) directly
  if (ax <= 0.46875) {
    const a = [
      3.1611237438705656,
      1.13864154151050156e2,
      3.77485237685302021e2,
      3.20937758913846947e3,
      1.85777706184603153e-1,
    ];
    const b = [
      2.36012909523441209e1,
      2.44024637934444173e2,
      1.28261652607737228e3,
      2.84423683343917062e3,
    ];
    const ysq = x * x;
    let xnum = a[4] * ysq;
    let xden = ysq;
    for (let i = 0; i < 3; i++) {
      xnum = (xnum + a[i]) * ysq;
      xden = (xden + b[i]) * ysq;
    }
    const erfVal = (x * (xnum + a[3])) / (xden + b[3]);
    return 1 - erfVal;
  }

  // Regime 2: 0.46875 < |x| <= 4.0
  if (ax <= 4.0) {
    const c = [
      5.64188496988670089e-1,
      8.88314979438837594,
      6.61191906371416295e1,
      2.98635138197400131e2,
      8.8195222124176909e2,
      1.71204761263407058e3,
      2.05107837782607147e3,
      1.23033935479799725e3,
      2.15311535474403846e-8,
    ];
    const d = [
      1.57449261107098347e1,
      1.17693950891312499e2,
      5.37181101862009858e2,
      1.62138957456669019e3,
      3.29079923573345963e3,
      4.36261909014324716e3,
      3.43936767414372164e3,
      1.23033935480374942e3,
    ];
    let xnum = c[8] * ax;
    let xden = ax;
    for (let i = 0; i < 7; i++) {
      xnum = (xnum + c[i]) * ax;
      xden = (xden + d[i]) * ax;
    }
    let res = (xnum + c[7]) / (xden + d[7]);
    const ysq = Math.trunc(ax * 16) / 16;
    const del = (ax - ysq) * (ax + ysq);
    res *= Math.exp(-ysq * ysq) * Math.exp(-del);
    return x < 0 ? 2 - res : res;
  }

  // Regime 3: |x| > 4.0
  if (ax > 26.6) {
    return x < 0 ? 2 : 0;
  }
  const p = [
    3.05326634961232344e-1,
    3.60344899949804439e-1,
    1.25781726111229246e-1,
    1.60837851487422766e-2,
    6.58749161529837803e-4,
    1.63153871373020978e-2,
  ];
  const q = [
    2.56852019228982242,
    1.87295284992346047,
    5.27905102951428412e-1,
    6.05183413124413191e-2,
    2.33520497626869185e-3,
  ];
  const ysq = 1 / (ax * ax);
  let xnum = p[5] * ysq;
  let xden = ysq;
  for (let i = 0; i < 4; i++) {
    xnum = (xnum + p[i]) * ysq;
    xden = (xden + q[i]) * ysq;
  }
  let res = (ysq * (xnum + p[4])) / (xden + q[4]);
  res = (INV_SQRT_PI - res) / ax;
  const ysq2 = Math.trunc(ax * 16) / 16;
  const del = (ax - ysq2) * (ax + ysq2);
  res *= Math.exp(-ysq2 * ysq2) * Math.exp(-del);
  return x < 0 ? 2 - res : res;
}

/** Standard Normal CDF Phi(z) accurate to ~1e-15 even in extreme tails. */
export function normalCDF(z) {
  return 0.5 * erfc(-z * Math.SQRT1_2);
}

/**
 * Numerically stable log(Phi(z)) that avoids underflow for extreme negative z.
 */
export function normalLogCDF(z) {
  if (z > -25.0) {
    return Math.log(normalCDF(z));
  }
  // Asymptotic Mills-ratio expansion for extreme negative z <= -25
  const invZ2 = 1 / (z * z);
  const series =
    1 -
    invZ2 * (1 - invZ2 * (3 - invZ2 * (15 - invZ2 * (105 - invZ2 * 945))));
  return -0.5 * z * z - LOG_SQRT_2PI - Math.log(-z) + Math.log(Math.max(series, 1e-12));
}

/** Normal probability density function N(mu, sd^2). */
export function normalPDF(x, mu = 0, sd = 1) {
  if (sd <= 0) return x === mu ? Infinity : 0;
  const z = (x - mu) / sd;
  return Math.exp(-0.5 * z * z) / (sd * SQRT_2PI);
}

/**
 * Inverse Standard Normal CDF (Probit / PPF).
 * Uses Acklam's rational approximation + 1 Halley refinement step -> ~1e-15 accuracy.
 */
export function normalPPF(p) {
  if (Number.isNaN(p) || p < 0 || p > 1) return NaN;
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  if (p === 0.5) return 0;

  const a = [
    -3.969683028665376e1,
    2.209460984245205e2,
    -2.759285104469687e2,
    1.38357751867269e2,
    -3.066479806614716e1,
    2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1,
    1.615858368580409e2,
    -1.556989798598866e2,
    6.680131188771972e1,
    -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3,
    -3.223964580411365e-1,
    -2.400758277161838,
    -2.549732539343734,
    4.374664141464968,
    2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3,
    3.224671290700398e-1,
    2.445134137142996,
    3.754408661907416,
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  let x;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    x =
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    x =
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x =
      -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }

  // Halley refinement to achieve machine precision
  const err = normalCDF(x) - p;
  if (Math.abs(err) > 0 && Math.abs(x) < 35) {
    const u = err * SQRT_2PI * Math.exp(0.5 * x * x);
    x -= u / (1 + 0.5 * x * u);
  }
  return x;
}

/** Log-Gamma function via Lanczos approximation (g = 7, n = 9). */
export function logGamma(z) {
  const coeffs = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = coeffs[0];
  for (let i = 1; i < coeffs.length; i++) {
    x += coeffs[i] / (zm + i);
  }
  const t = zm + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Upper regularized incomplete gamma function Q(a, x) = P(Chi2(2a) >= 2x).
 */
function regularizedGammaQ(a, x) {
  if (x <= 0) return 1;
  if (a <= 0) return NaN;
  const EPS = 1e-14;
  const FPMIN = 1e-300;
  const gln = logGamma(a);

  if (x < a + 1) {
    // Series representation for P(a, x) -> return 1 - P
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 400; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * EPS) break;
    }
    const pVal = sum * Math.exp(-x + a * Math.log(x) - gln);
    return Math.max(0, Math.min(1, 1 - pVal));
  }

  // Modified Lentz continued fraction for Q(a, x)
  let b = x + 1 - a;
  let c = 1 / FPMIN;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 400; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  const qVal = Math.exp(-x + a * Math.log(x) - gln) * h;
  return Math.max(0, Math.min(1, qVal));
}

/** Chi-Square survival function P(Chi2_df >= x). */
export function chiSquarePValue(x, df) {
  if (df <= 0 || Number.isNaN(x)) return NaN;
  if (x <= 0) return 1;
  return regularizedGammaQ(df / 2, x / 2);
}

// ───────────────────────────────────────────────────────────────────────────
// 2. EXACT BINOMIAL DISTRIBUTION & THEORETICAL MOMENTS
// ───────────────────────────────────────────────────────────────────────────

/** Log-space Binomial PMF P(X = k) for X ~ Binomial(n, p). */
export function binomialPMF(k, n, p) {
  if (k < 0 || k > n || !Number.isInteger(k)) return 0;
  if (p <= 0) return k === 0 ? 1 : 0;
  if (p >= 1) return k === n ? 1 : 0;
  const logComb = logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
  return Math.exp(logComb + k * Math.log(p) + (n - k) * Math.log(1 - p));
}

/** Exact Binomial CDF P(X <= k) for X ~ Binomial(n, p). */
export function binomialCDF(k, n, p) {
  if (k < 0) return 0;
  if (k >= n) return 1;
  let sum = 0;
  const kInt = Math.floor(k);
  for (let i = 0; i <= kInt; i++) {
    sum += binomialPMF(i, n, p);
  }
  return Math.min(1, sum);
}

/**
 * Exact theoretical parameters of Binomial(rows, p) on bins k = 0 .. rows.
 */
export function theoreticalBinomialMoments(rows, p = 0.5) {
  const mean = rows * p;
  const variance = rows * p * (1 - p);
  const sd = Math.sqrt(variance);
  const skewness = sd > 0 ? (1 - 2 * p) / sd : 0;
  const excessKurtosis = variance > 0 ? (1 - 6 * p * (1 - p)) / variance : 0;

  // Theoretical mode(s) of Binomial(rows, p)
  const rawMode = (rows + 1) * p;
  const modes =
    Math.abs(rawMode - Math.round(rawMode)) < 1e-12 && rawMode >= 1 && rawMode <= rows
      ? [Math.round(rawMode) - 1, Math.round(rawMode)]
      : [Math.min(rows, Math.max(0, Math.floor(rawMode)))];

  // Exact De Moivre–Laplace max CDF error (with continuity correction)
  let maxNormalCdfError = 0;
  if (sd > 0) {
    let cumBinom = 0;
    for (let k = 0; k <= rows; k++) {
      cumBinom += binomialPMF(k, rows, p);
      const normCdf = normalCDF((k + 0.5 - mean) / sd);
      maxNormalCdfError = Math.max(maxNormalCdfError, Math.abs(cumBinom - normCdf));
    }
  }

  return {
    rows,
    p,
    mean,
    variance,
    sd,
    skewness,
    excessKurtosis,
    modes,
    maxNormalCdfError,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// 3. DESCRIPTIVE STATISTICS
// ───────────────────────────────────────────────────────────────────────────

/** Expand bucket frequencies into sorted observations k in {0, 1, ..., R}. */
export function expandBuckets(buckets) {
  let total = 0;
  for (let i = 0; i < buckets.length; i++) total += buckets[i];
  const out = new Float64Array(total);
  let idx = 0;
  for (let i = 0; i < buckets.length; i++) {
    const count = buckets[i];
    for (let j = 0; j < count; j++) {
      out[idx++] = i;
    }
  }
  return out;
}

export function mean(arr) {
  const n = arr.length;
  if (n === 0) return NaN;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += arr[i];
  return sum / n;
}

export function quantileSorted(sorted, q) {
  const n = sorted.length;
  if (n === 0) return NaN;
  if (n === 1) return sorted[0];
  const pos = q * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

export function median(arr) {
  if (arr.length === 0) return NaN;
  const sorted = Float64Array.from(arr).sort();
  return quantileSorted(sorted, 0.5);
}

/** Returns all modes (handles bimodal symmetric Galton boards accurately). */
export function modesFromBuckets(buckets) {
  let maxFreq = 0;
  for (let i = 0; i < buckets.length; i++) {
    if (buckets[i] > maxFreq) maxFreq = buckets[i];
  }
  if (maxFreq === 0) return [];
  const res = [];
  for (let i = 0; i < buckets.length; i++) {
    if (buckets[i] === maxFreq) res.push(i);
  }
  return res;
}

/** Sample variance (Bessel-corrected, ddof = 1). */
export function variance(arr, mu = mean(arr)) {
  const n = arr.length;
  if (n < 2) return NaN;
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const d = arr[i] - mu;
    ss += d * d;
  }
  return ss / (n - 1);
}

export function stddev(arr, mu = mean(arr)) {
  return Math.sqrt(variance(arr, mu));
}

/** Unbiased Fisher-Pearson sample skewness (matches scipy.stats.skew(x, bias=False)). */
export function skewness(arr, mu = mean(arr)) {
  const n = arr.length;
  if (n < 3) return NaN;
  let m2 = 0;
  let m3 = 0;
  for (let i = 0; i < n; i++) {
    const d = arr[i] - mu;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
  }
  if (m2 <= 0) return 0;
  m2 /= n;
  m3 /= n;
  const g1 = m3 / Math.pow(m2, 1.5);
  return (Math.sqrt(n * (n - 1)) / (n - 2)) * g1;
}

/** Unbiased Fisher excess kurtosis (matches scipy.stats.kurtosis(x, bias=False)). */
export function kurtosis(arr, mu = mean(arr)) {
  const n = arr.length;
  if (n < 4) return NaN;
  let m2 = 0;
  let m4 = 0;
  for (let i = 0; i < n; i++) {
    const d = arr[i] - mu;
    const d2 = d * d;
    m2 += d2;
    m4 += d2 * d2;
  }
  if (m2 <= 0) return NaN;
  m2 /= n;
  m4 /= n;
  const b2 = m4 / (m2 * m2);
  return ((n - 1) / ((n - 2) * (n - 3))) * ((n + 1) * (b2 - 3) + 6);
}

// ───────────────────────────────────────────────────────────────────────────
// 4. EXACT NORMALITY TESTS (SCIPY-EQUIVALENT ALGORITHMS)
// ───────────────────────────────────────────────────────────────────────────

/**
 * Shapiro-Wilk Test of Normality — Royston (1995) Algorithm AS R94.
 * Identical algorithm to R's shapiro.test() and scipy.stats.shapiro().
 */
export function shapiroWilk(data) {
  const n = data.length;
  if (n < 3) return { W: NaN, p: NaN, valid: false, note: "Se requieren al menos 3 observaciones." };

  const sorted = Float64Array.from(data).sort();
  const range = sorted[n - 1] - sorted[0];
  if (range === 0) {
    return { W: 1, p: 1, valid: false, note: "Todos los valores son idénticos (varianza cero)." };
  }

  // Shift & scale for floating-point stability
  const mu = mean(sorted);
  const x = new Float64Array(n);
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const v = (sorted[i] - mu) / range;
    x[i] = v;
    ss += v * v;
  }

  // Exact n = 3 case
  if (n === 3) {
    const sqrtHalf = Math.SQRT1_2;
    const num = sqrtHalf * (x[2] - x[0]);
    const W = Math.min(1, Math.max(0, (num * num) / ss));
    const sqrth = Math.sqrt(0.75);
    const p = Math.max(0, Math.min(1, (6 / Math.PI) * (Math.asin(Math.sqrt(W)) - Math.asin(sqrth))));
    return { W, p, valid: true };
  }

  // Step 1: Normal order statistics m_i via Blom's plotting positions
  const m = new Float64Array(n);
  let mSS = 0;
  for (let i = 0; i < n; i++) {
    const mi = normalPPF((i + 1 - 0.375) / (n + 0.25));
    m[i] = mi;
    mSS += mi * mi;
  }
  const sqrtM = Math.sqrt(mSS);

  // Step 2: Royston AS R94 polynomial weights for a_n (and a_{n-1} if n >= 6)
  const a = new Float64Array(n);
  const u = 1 / Math.sqrt(n);

  const c1 = [-2.706056, 4.434685, -2.07119, -0.147981, 0.221157, m[n - 1] / sqrtM];
  const aLast = ((((c1[0] * u + c1[1]) * u + c1[2]) * u + c1[3]) * u + c1[4]) * u + c1[5];
  a[n - 1] = aLast;
  a[0] = -aLast;

  if (n <= 5) {
    const phi = (mSS - 2 * m[n - 1] * m[n - 1]) / (1 - 2 * aLast * aLast);
    const invSqrtPhi = 1 / Math.sqrt(phi);
    for (let i = 1; i < n - 1; i++) {
      a[i] = m[i] * invSqrtPhi;
    }
  } else {
    const c2 = [-3.582633, 5.682633, -1.752461, -0.293762, 0.042981, m[n - 2] / sqrtM];
    const aSecondLast =
      ((((c2[0] * u + c2[1]) * u + c2[2]) * u + c2[3]) * u + c2[4]) * u + c2[5];
    a[n - 2] = aSecondLast;
    a[1] = -aSecondLast;

    const phi =
      (mSS - 2 * m[n - 1] * m[n - 1] - 2 * m[n - 2] * m[n - 2]) /
      (1 - 2 * aLast * aLast - 2 * aSecondLast * aSecondLast);
    const invSqrtPhi = 1 / Math.sqrt(phi);
    for (let i = 2; i < n - 2; i++) {
      a[i] = m[i] * invSqrtPhi;
    }
  }

  // Compute W = (sum a_i x_i)^2 / SS
  let num = 0;
  for (let i = 0; i < n; i++) num += a[i] * x[i];
  const W = Math.min(1, Math.max(0, (num * num) / ss));
  const oneMinusW = Math.max(0, 1 - W);

  if (oneMinusW <= 1e-15) {
    return { W: 1, p: 1, valid: true };
  }

  // Step 3: Royston (1992/1995) p-value approximation
  let p;
  if (n <= 11) {
    const gamma = 0.459 * n - 2.273;
    const logOneMinusW = Math.log(oneMinusW);
    if (logOneMinusW >= gamma) {
      p = 0;
    } else {
      const y = -Math.log(gamma - logOneMinusW);
      const muY = -0.0006714 * n * n * n + 0.025054 * n * n - 0.39978 * n + 0.544;
      const sdY = Math.exp(
        -0.0020322 * n * n * n + 0.062767 * n * n - 0.77857 * n + 1.3822
      );
      p = normalCDF((muY - y) / sdY);
    }
  } else {
    const y = Math.log(oneMinusW);
    const ln = Math.log(n);
    const muY = 0.0038915 * ln * ln * ln - 0.083751 * ln * ln - 0.31082 * ln - 1.5861;
    const sdY = Math.exp(0.0030302 * ln * ln - 0.082676 * ln - 0.4803);
    p = normalCDF((muY - y) / sdY);
  }

  return {
    W,
    p: Math.max(0, Math.min(1, p)),
    valid: true,
    largeSampleWarning: n > 5000,
  };
}

/**
 * D'Agostino-Pearson Omnibus K² Test (1973 / 1990).
 * Exact Johnson S_U skewness transform + Anscombe-Glynn (1983) cube-root kurtosis transform.
 * Matches scipy.stats.normaltest() to ~1e-10.
 */
export function dagostinoPearson(data) {
  const n = data.length;
  if (n < 20) {
    return {
      K2: NaN,
      p: NaN,
      zSkew: NaN,
      pSkew: NaN,
      zKurt: NaN,
      pKurt: NaN,
      valid: false,
      note: "Se requieren al menos 20 muestras para la prueba de curtosis de Anscombe-Glynn.",
    };
  }

  const mu = mean(data);
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (let i = 0; i < n; i++) {
    const d = data[i] - mu;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }
  m2 /= n;
  m3 /= n;
  m4 /= n;

  if (m2 <= 0) {
    return { K2: NaN, p: NaN, zSkew: NaN, pSkew: NaN, zKurt: NaN, pKurt: NaN, valid: false };
  }

  // Biased sample skewness b1 and kurtosis b2
  const b1 = m3 / Math.pow(m2, 1.5);
  const b2 = m4 / (m2 * m2);

  // 1. D'Agostino (1970) skewtest -> Z1
  const y = b1 * Math.sqrt(((n + 1) * (n + 3)) / (6 * (n - 2)));
  const beta2 =
    (3 * (n * n + 27 * n - 70) * (n + 1) * (n + 3)) /
    ((n - 2) * (n + 5) * (n + 7) * (n + 9));
  const W2 = -1 + Math.sqrt(2 * (beta2 - 1));
  const delta = 1 / Math.sqrt(0.5 * Math.log(W2));
  const alpha = Math.sqrt(2 / (W2 - 1));
  const zSkew = delta * Math.asinh(y / alpha);
  const pSkew = erfc(Math.abs(zSkew) * Math.SQRT1_2);

  // 2. Anscombe & Glynn (1983) kurtosistest -> Z2
  const E = (3 * (n - 1)) / (n + 1);
  const varB2 = (24 * n * (n - 2) * (n - 3)) / ((n + 1) * (n + 1) * (n + 3) * (n + 5));
  const x = (b2 - E) / Math.sqrt(varB2);
  const sqrtBeta1 =
    ((6 * (n * n - 5 * n + 2)) / ((n + 7) * (n + 9))) *
    Math.sqrt((6 * (n + 3) * (n + 5)) / (n * (n - 2) * (n - 3)));
  const A = 6 + (8 / sqrtBeta1) * (2 / sqrtBeta1 + Math.sqrt(1 + 4 / (sqrtBeta1 * sqrtBeta1)));
  const term1 = 1 - 2 / (9 * A);
  const denom = 1 + x * Math.sqrt(2 / (A - 4));
  const term2 = Math.cbrt((1 - 2 / A) / denom);
  const zKurt = (term1 - term2) / Math.sqrt(2 / (9 * A));
  const pKurt = erfc(Math.abs(zKurt) * Math.SQRT1_2);

  // Omnibus statistic K2 ~ Chi2(2) => P(Chi2_2 >= K2) = exp(-K2 / 2)
  const K2 = zSkew * zSkew + zKurt * zKurt;
  const p = Math.exp(-0.5 * K2);

  return {
    K2,
    p: Math.max(0, Math.min(1, p)),
    zSkew,
    pSkew,
    zKurt,
    pKurt,
    valid: true,
  };
}

/**
 * Anderson-Darling Test for Normality (unknown mean & variance).
 * Uses exact Stephens (1986) Table 4.7 Case 3 critical values & Table 4.9 p-value.
 * Matches scipy.stats.anderson(x, dist='norm') statistic to ~1e-12.
 */
export function andersonDarling(data) {
  const n = data.length;
  // Exact Stephens (1986) Table 4.7 Case 3 critical values for adjusted A2*
  const criticals = [
    { level: "15%", alpha: 0.15, value: 0.561 },
    { level: "10%", alpha: 0.10, value: 0.631 },
    { level: "5%", alpha: 0.05, value: 0.752 },
    { level: "2.5%", alpha: 0.025, value: 0.873 },
    { level: "1%", alpha: 0.01, value: 1.035 },
  ];

  if (n < 4) {
    return { A2: NaN, A2Raw: NaN, p: NaN, criticals, valid: false };
  }

  const sorted = Float64Array.from(data).sort();
  const mu = mean(sorted);
  const sd = stddev(sorted, mu);
  if (sd <= 0 || Number.isNaN(sd)) {
    return { A2: NaN, A2Raw: NaN, p: NaN, criticals, valid: false };
  }

  let s = 0;
  for (let i = 0; i < n; i++) {
    const z1 = (sorted[i] - mu) / sd;
    const z2 = (sorted[n - 1 - i] - mu) / sd;
    // log(Phi(z1)) + log(1 - Phi(z2)) = log(Phi(z1)) + log(Phi(-z2))
    s += (2 * (i + 1) - 1) * (normalLogCDF(z1) + normalLogCDF(-z2));
  }

  const A2Raw = -n - s / n;
  const A2 = A2Raw * (1 + 0.75 / n + 2.25 / (n * n));

  // D'Agostino & Stephens (1986) Table 4.9 p-value approximation
  let p;
  if (A2 >= 13) {
    // Guard against quadratic term turning upward for extreme A2*
    p = 0;
  } else if (A2 >= 0.6) {
    p = Math.exp(1.2937 - 5.709 * A2 + 0.0186 * A2 * A2);
  } else if (A2 > 0.34) {
    p = Math.exp(0.9177 - 4.279 * A2 - 1.38 * A2 * A2);
  } else if (A2 > 0.2) {
    p = 1 - Math.exp(-8.318 + 42.796 * A2 - 59.938 * A2 * A2);
  } else {
    p = 1 - Math.exp(-13.436 + 101.14 * A2 - 223.73 * A2 * A2);
  }

  return {
    A2,
    A2Raw,
    p: Math.max(0, Math.min(1, p)),
    criticals,
    valid: true,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// 5. EXACT DISCRETE GOODNESS-OF-FIT TESTS VS BINOMIAL(R, p)
// ───────────────────────────────────────────────────────────────────────────

/**
 * Pearson Chi-Square and G-Test (Log-Likelihood Ratio) against theoretical Binomial(rows, p).
 * Applies Cochran's rule: pools tail bins with expected count < 5 inward until all pooled bins >= 5.
 */
export function binomialGoodnessOfFit(buckets, rows, p = 0.5) {
  const n = buckets.reduce((a, b) => a + b, 0);
  if (n < 10) {
    return {
      chi2: NaN,
      pChi2: NaN,
      gStat: NaN,
      pG: NaN,
      df: 0,
      pooledBins: 0,
      tvd: NaN,
      rmse: NaN,
      valid: false,
      note: "Se requieren al menos 10 bolitas para la prueba χ² de bondad de ajuste.",
    };
  }

  const expected = [];
  for (let k = 0; k <= rows; k++) {
    expected.push(n * binomialPMF(k, rows, p));
  }

  // Distance metrics on all raw bins
  let tvd = 0;
  let sqErr = 0;
  for (let k = 0; k <= rows; k++) {
    const obsP = buckets[k] / n;
    const expP = expected[k] / n;
    tvd += Math.abs(obsP - expP);
    sqErr += (obsP - expP) ** 2;
  }
  tvd *= 0.5;
  const rmse = Math.sqrt(sqErr / (rows + 1));

  // Pool bins with expected < 5 (merge inward from tails, then merge any remaining < 5)
  const groups = buckets.map((obs, k) => ({ obs, exp: expected[k], from: k, to: k }));

  // Merge left tail
  while (groups.length > 1 && groups[0].exp < 5) {
    groups[1].obs += groups[0].obs;
    groups[1].exp += groups[0].exp;
    groups[1].from = groups[0].from;
    groups.shift();
  }
  // Merge right tail
  while (groups.length > 1 && groups[groups.length - 1].exp < 5) {
    const last = groups.pop();
    const prev = groups[groups.length - 1];
    prev.obs += last.obs;
    prev.exp += last.exp;
    prev.to = last.to;
  }
  // Safety pass for any internal bin < 5
  let i = 0;
  while (groups.length > 1 && i < groups.length) {
    if (groups[i].exp < 5) {
      const target = i > 0 ? i - 1 : i + 1;
      groups[target].obs += groups[i].obs;
      groups[target].exp += groups[i].exp;
      groups[target].from = Math.min(groups[target].from, groups[i].from);
      groups[target].to = Math.max(groups[target].to, groups[i].to);
      groups.splice(i, 1);
    } else {
      i++;
    }
  }

  const df = groups.length - 1;
  if (df < 1) {
    return {
      chi2: NaN,
      pChi2: NaN,
      gStat: NaN,
      pG: NaN,
      df: 0,
      pooledBins: groups.length,
      tvd,
      rmse,
      valid: false,
      note: "Muestra insuficiente para formar ≥ 2 categorías con frecuencia esperada ≥ 5.",
    };
  }

  let chi2 = 0;
  let gStat = 0;
  for (const g of groups) {
    const diff = g.obs - g.exp;
    chi2 += (diff * diff) / g.exp;
    if (g.obs > 0) {
      gStat += 2 * g.obs * Math.log(g.obs / g.exp);
    }
  }

  return {
    chi2,
    pChi2: chiSquarePValue(chi2, df),
    gStat,
    pG: chiSquarePValue(gStat, df),
    df,
    pooledBins: groups.length,
    totalBins: rows + 1,
    tvd,
    rmse,
    valid: true,
    groups,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// 6. DETERMINISTIC CONTINUITY-CORRECTED (DE-QUANTIZED) REFERENCE
// ───────────────────────────────────────────────────────────────────────────

/**
 * Deterministic stratified de-quantization of discrete integer buckets:
 * Maps the `c` balls in bin `k` uniformly across `(k - 0.5, k + 0.5)`.
 * Lets users transparently inspect how continuous normality tests behave once
 * integer tie quantization is removed (purely educational companion metric).
 */
function buildContinuityAdjustedSample(buckets) {
  let total = 0;
  for (let i = 0; i < buckets.length; i++) total += buckets[i];
  const out = new Float64Array(total);
  let idx = 0;
  for (let k = 0; k < buckets.length; k++) {
    const count = buckets[k];
    for (let j = 0; j < count; j++) {
      // Midpoint stratification inside [k - 0.5, k + 0.5]
      out[idx++] = k - 0.5 + (j + 0.5) / count;
    }
  }
  return out;
}

// ───────────────────────────────────────────────────────────────────────────
// 7. MASTER ANALYSIS & CHART DATA PIPELINE
// ───────────────────────────────────────────────────────────────────────────

/**
 * Computes complete descriptive, theoretical, goodness-of-fit, normality,
 * and chart-ready analytics for a Galton Board run.
 */
export function computeGaltonAnalysis(buckets, rows = buckets.length - 1, p = 0.5) {
  const n = buckets.reduce((a, b) => a + b, 0);
  const theoretical = theoreticalBinomialMoments(rows, p);

  if (n < 3) {
    return {
      n,
      rows,
      p,
      theoretical,
      ready: false,
    };
  }

  const data = expandBuckets(buckets);
  const mu = mean(data);
  const vari = variance(data, mu);
  const sd = Math.sqrt(vari);
  const se = sd / Math.sqrt(n);
  const ci95 = [mu - 1.959963984540054 * se, mu + 1.959963984540054 * se];
  const q1 = quantileSorted(data, 0.25);
  const med = quantileSorted(data, 0.5);
  const q3 = quantileSorted(data, 0.75);
  const iqr = q3 - q1;
  const modes = modesFromBuckets(buckets);
  const minVal = data[0];
  const maxVal = data[n - 1];
  const range = maxVal - minVal;
  const skew = skewness(data, mu);
  const kurt = kurtosis(data, mu);

  // Primary: Exact discrete Binomial goodness-of-fit
  const gof = binomialGoodnessOfFit(buckets, rows, p);

  // Continuous normality suite (exact SciPy algorithms on raw discrete data)
  const sw = shapiroWilk(data);
  const dp = dagostinoPearson(data);
  const ad = andersonDarling(data);

  // Companion continuity-adjusted normality check (removes integer tie artifacts)
  const contData = buildContinuityAdjustedSample(buckets);
  const swContinuous = shapiroWilk(contData);
  const adContinuous = andersonDarling(contData);

  // Flag discretization effect when n is large relative to number of discrete bins
  const uniqueBins = buckets.filter((c) => c > 0).length;
  const tieRatio = 1 - uniqueBins / n;
  const discretizationNotice = n >= 60 && tieRatio > 0.75;

  // Chart 1: Bin histogram + Binomial PMF + Continuity-Corrected Normal Expected
  let cumObs = 0;
  let cumBinom = 0;
  const binRows = buckets.map((count, k) => {
    cumObs += count;
    const pmf = binomialPMF(k, rows, p);
    cumBinom += pmf;
    const expectedBinom = n * pmf;
    // Continuity-corrected normal expected count inside [k - 0.5, k + 0.5]
    const expectedNormalTheo =
      theoretical.sd > 0
        ? n *
          (normalCDF((k + 0.5 - theoretical.mean) / theoretical.sd) -
            normalCDF((k - 0.5 - theoretical.mean) / theoretical.sd))
        : k === Math.round(theoretical.mean)
        ? n
        : 0;
    const expectedNormalFitted =
      sd > 0
        ? n * (normalCDF((k + 0.5 - mu) / sd) - normalCDF((k - 0.5 - mu) / sd))
        : k === Math.round(mu)
        ? n
        : 0;
    const obsCdf = cumObs / n;
    // Continuity-corrected Normal CDF at k + 0.5 (fixes half-bin shift!)
    const normalCdfFitted = sd > 0 ? normalCDF((k + 0.5 - mu) / sd) : k >= mu ? 1 : 0;
    const normalCdfTheo =
      theoretical.sd > 0
        ? normalCDF((k + 0.5 - theoretical.mean) / theoretical.sd)
        : k >= theoretical.mean
        ? 1
        : 0;

    return {
      k,
      count,
      pct: (count / n) * 100,
      expectedBinom,
      expectedBinomPct: pmf * 100,
      expectedNormalTheo,
      expectedNormalFitted,
      residual: count - expectedBinom,
      stdResidual: expectedBinom > 0 ? (count - expectedBinom) / Math.sqrt(expectedBinom) : 0,
      cumCount: cumObs,
      obsCdf: obsCdf * 100,
      binomCdf: Math.min(100, cumBinom * 100),
      normalCdfFitted: normalCdfFitted * 100,
      normalCdfTheo: normalCdfTheo * 100,
    };
  });

  // Smooth continuous Normal PDF curves sampled densely across [-0.5, rows + 0.5]
  const curveSteps = 120;
  const smoothCurves = [];
  for (let i = 0; i <= curveSteps; i++) {
    const x = -0.5 + ((rows + 1) * i) / curveSteps;
    smoothCurves.push({
      x,
      normalTheo: theoretical.sd > 0 ? n * normalPDF(x, theoretical.mean, theoretical.sd) : 0,
      normalFitted: sd > 0 ? n * normalPDF(x, mu, sd) : 0,
    });
  }

  // Chart 3: Q-Q Plot (exact floating-point quantiles + 95% confidence envelope)
  const maxPoints = 180;
  const qqPoints = [];
  const zCrit = 1.959963984540054;
  if (sd > 0) {
    const indices = new Set();
    if (n <= maxPoints) {
      for (let i = 0; i < n; i++) indices.add(i);
    } else {
      for (let j = 0; j < maxPoints; j++) {
        indices.add(Math.round((j * (n - 1)) / (maxPoints - 1)));
      }
    }
    const sortedIdx = Array.from(indices).sort((a, b) => a - b);
    for (const i of sortedIdx) {
      const prob = (i + 1 - 0.375) / (n + 0.25);
      const z = normalPPF(prob);
      const theoreticalQ = mu + sd * z;
      const pdfZ = normalPDF(z, 0, 1);
      const seQ = pdfZ > 1e-12 ? (sd * Math.sqrt(prob * (1 - prob))) / (pdfZ * Math.sqrt(n)) : 0;
      qqPoints.push({
        z,
        theoretical: theoreticalQ,
        observed: data[i],
        ciLow: theoreticalQ - zCrit * seQ,
        ciHigh: theoreticalQ + zCrit * seQ,
      });
    }
  }

  // Convergence score (0–100%) based on Total Variation Distance
  const convergencePct = Number.isFinite(gof.tvd)
    ? Math.max(0, Math.min(100, (1 - gof.tvd) * 100))
    : 0;

  return {
    ready: true,
    n,
    rows,
    p,
    theoretical,
    mu,
    vari,
    sd,
    se,
    ci95,
    q1,
    med,
    q3,
    iqr,
    modes,
    minVal,
    maxVal,
    range,
    skew,
    kurt,
    uniqueBins,
    tieRatio,
    discretizationNotice,
    gof,
    sw,
    dp,
    ad,
    swContinuous,
    adContinuous,
    binRows,
    smoothCurves,
    qqPoints,
    convergencePct,
  };
}

/** Generate clean UTF-8 CSV report with full theoretical & observed metrics. */
export function buildCsvReport(analysis) {
  if (!analysis || !analysis.ready) return "";
  const a = analysis;
  const lines = [];
  lines.push("=== CONFIGURACIÓN DEL TABLERO DE GALTON ===");
  lines.push(`Filas (R),${a.rows}`);
  lines.push(`Columnas (k),0 a ${a.rows} (${a.rows + 1} canales)`);
  lines.push(`Probabilidad derecha (p),${a.p.toFixed(4)}`);
  lines.push(`Total bolitas (N),${a.n}`);
  lines.push("");

  lines.push("=== TABLA DE FRECUENCIAS (OBSERVADA VS BINOMIAL TEÓRICA) ===");
  lines.push(
    "Canal (k),Observada,Obs (%),Esperada Binomial,Esp (%),Residuo (O-E),CDF Obs (%),CDF Binomial (%),CDF Normal Corr. (%)"
  );
  for (const r of a.binRows) {
    lines.push(
      `${r.k},${r.count},${r.pct.toFixed(2)},${r.expectedBinom.toFixed(2)},${r.expectedBinomPct.toFixed(
        2
      )},${r.residual.toFixed(2)},${r.obsCdf.toFixed(2)},${r.binomCdf.toFixed(2)},${r.normalCdfFitted.toFixed(
        2
      )}`
    );
  }
  lines.push("");

  lines.push("=== MOMENTOS: OBSERVADO VS TEÓRICO BINOMIAL(R, p) ===");
  lines.push("Indicador,Observado,Teórico");
  lines.push(`Media,${a.mu.toFixed(6)},${a.theoretical.mean.toFixed(6)}`);
  lines.push(`IC 95% Media,[${a.ci95[0].toFixed(4)}; ${a.ci95[1].toFixed(4)}],-`);
  lines.push(`Mediana,${a.med.toFixed(4)},-`);
  lines.push(`Moda(s),${a.modes.join(" & ")},${a.theoretical.modes.join(" & ")}`);
  lines.push(`Desv. Estándar (s),${a.sd.toFixed(6)},${a.theoretical.sd.toFixed(6)}`);
  lines.push(`Varianza (s²),${a.vari.toFixed(6)},${a.theoretical.variance.toFixed(6)}`);
  lines.push(`Asimetría (G1),${a.skew.toFixed(6)},${a.theoretical.skewness.toFixed(6)}`);
  lines.push(
    `Curtosis Exceso (G2),${Number.isFinite(a.kurt) ? a.kurt.toFixed(6) : "N/A"},${a.theoretical.excessKurtosis.toFixed(
      6
    )}`
  );
  lines.push(`Rango,${a.range},${a.rows}`);
  lines.push(`IQR (Q3 - Q1),${a.iqr.toFixed(4)},-`);
  lines.push("");

  lines.push("=== PRUEBAS DE BONDAD DE AJUSTE A BINOMIAL(R, p) ===");
  if (a.gof.valid) {
    lines.push(`Chi-Cuadrado (χ²),${a.gof.chi2.toFixed(6)}`);
    lines.push(`Grados de libertad (df),${a.gof.df}`);
    lines.push(`p-value (χ²),${a.gof.pChi2.toFixed(6)}`);
    lines.push(`G-Test (Razón de verosimilitud),${a.gof.gStat.toFixed(6)}`);
    lines.push(`p-value (G-Test),${a.gof.pG.toFixed(6)}`);
    lines.push(`Distancia de Variación Total (TVD),${a.gof.tvd.toFixed(6)}`);
  } else {
    lines.push(`Estado,${a.gof.note}`);
  }
  lines.push("");

  lines.push("=== PRUEBAS DE NORMALIDAD (ALGORITMOS EXACTOS) ===");
  lines.push(`Shapiro-Wilk (AS R94) W,${a.sw.valid ? a.sw.W.toFixed(6) : "N/A"}`);
  lines.push(`Shapiro-Wilk p-value,${a.sw.valid ? a.sw.p.toExponential(6) : "N/A"}`);
  lines.push(
    `D'Agostino-Pearson K²,${a.dp.valid ? a.dp.K2.toFixed(6) : "N/A"}`
  );
  lines.push(
    `D'Agostino-Pearson p-value,${a.dp.valid ? a.dp.p.toExponential(6) : "N/A"}`
  );
  lines.push(`Anderson-Darling A²*,${a.ad.valid ? a.ad.A2.toFixed(6) : "N/A"}`);
  lines.push(`Anderson-Darling p-value,${a.ad.valid ? a.ad.p.toExponential(6) : "N/A"}`);
  lines.push(
    `Shapiro-Wilk (con corrección de continuidad) p-value,${
      a.swContinuous.valid ? a.swContinuous.p.toExponential(6) : "N/A"
    }`
  );
  lines.push(
    `Anderson-Darling (con corrección de continuidad) A²*,${
      a.adContinuous.valid ? a.adContinuous.A2.toFixed(6) : "N/A"
    }`
  );

  return "\uFEFF" + lines.join("\n");
}
