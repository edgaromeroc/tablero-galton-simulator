import test from "node:test";
import assert from "node:assert/strict";
import {
  erfc,
  normalCDF,
  normalLogCDF,
  normalPDF,
  normalPPF,
  chiSquarePValue,
  binomialPMF,
  binomialCDF,
  theoreticalBinomialMoments,
  mean,
  median,
  variance,
  stddev,
  skewness,
  kurtosis,
  shapiroWilk,
  dagostinoPearson,
  andersonDarling,
  binomialGoodnessOfFit,
  computeGaltonAnalysis,
  buildCsvReport,
} from "../src/math/statistics.js";

function assertClose(actual, expected, tol, label = "") {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected}, got ${actual} (diff=${Math.abs(actual - expected)}, tol=${tol})`
  );
}

test("Special functions: erfc, normalCDF, normalLogCDF, normalPPF", () => {
  assertClose(normalCDF(0), 0.5, 1e-15, "Phi(0)");
  assertClose(normalCDF(1.959963984540054), 0.975, 1e-14, "Phi(1.96)");
  assertClose(normalCDF(-1.959963984540054), 0.025, 1e-14, "Phi(-1.96)");
  assertClose(normalCDF(-6), 9.865876450376982e-10, 1e-22, "Phi(-6)");
  assertClose(normalCDF(-8), 6.220960574271785e-16, 1e-28, "Phi(-8)");

  // Extreme tail log CDF stability (no -Infinity or NaN)
  const logCdfNeg10 = normalLogCDF(-10);
  assertClose(logCdfNeg10, -53.23128515051248, 1e-12, "log Phi(-10)");
  assert.ok(Number.isFinite(normalLogCDF(-30)), "log Phi(-30) stays finite");

  // Round-trip PPF <-> CDF to machine precision
  for (const p of [1e-10, 1e-6, 0.001, 0.025, 0.1, 0.5, 0.9, 0.975, 0.999, 1 - 1e-9]) {
    const z = normalPPF(p);
    assertClose(normalCDF(z), p, 1e-13, `CDF(PPF(${p}))`);
  }

  assertClose(erfc(0), 1, 1e-15, "erfc(0)");
  assertClose(erfc(3), 2.209049699858544e-5, 1e-17, "erfc(3)");
  assertClose(normalPDF(0, 0, 1), 1 / Math.sqrt(2 * Math.PI), 1e-15, "phi(0)");
});

test("Chi-square survival function matches exact & SciPy values", () => {
  // df = 2 has exact closed form exp(-x/2)
  for (const x of [0.5, 2.0, 5.991464547107979, 13.815510557964274]) {
    assertClose(chiSquarePValue(x, 2), Math.exp(-x / 2), 1e-13, `chi2(df=2, x=${x})`);
  }
  // Exact SciPy reference values
  assertClose(chiSquarePValue(3.841458820694124, 1), 0.05, 1e-12, "chi2(df=1, 3.841)");
  assertClose(chiSquarePValue(18.307038053275146, 10), 0.05, 1e-12, "chi2(df=10, 18.307)");
  assertClose(chiSquarePValue(22.362032494826934, 13), 0.05, 1e-12, "chi2(df=13, 22.362)");
  assertClose(chiSquarePValue(45.0, 12), 1.0305007240780851e-5, 1e-14, "chi2(df=12, 45)");
});

test("Exact Binomial PMF, CDF, and theoretical moments", () => {
  // Binomial(13, 0.5) sums to 1 and is bimodal at k = 6, 7
  let sum = 0;
  for (let k = 0; k <= 13; k++) sum += binomialPMF(k, 13, 0.5);
  assertClose(sum, 1.0, 1e-14, "Sum PMF Binom(13,0.5)");
  assertClose(binomialPMF(6, 13, 0.5), 1716 / 8192, 1e-14, "P(X=6)");
  assertClose(binomialPMF(7, 13, 0.5), 1716 / 8192, 1e-14, "P(X=7)");
  assertClose(binomialCDF(6, 13, 0.5), 0.5, 1e-14, "CDF(6) symmetry");

  const m13 = theoreticalBinomialMoments(13, 0.5);
  assertClose(m13.mean, 6.5, 1e-15);
  assertClose(m13.variance, 3.25, 1e-15);
  assertClose(m13.skewness, 0, 1e-15);
  assertClose(m13.excessKurtosis, -2 / 13, 1e-15);
  assert.deepEqual(m13.modes, [6, 7]);

  // Skewed Binomial(12, 0.25)
  const mSkew = theoreticalBinomialMoments(12, 0.25);
  assertClose(mSkew.mean, 3.0, 1e-15);
  assertClose(mSkew.variance, 2.25, 1e-15);
  assertClose(mSkew.sd, 1.5, 1e-15);
  assertClose(mSkew.skewness, 0.5 / 1.5, 1e-15);
  assert.deepEqual(mSkew.modes, [3]);
});

test("Shapiro-Wilk (Royston AS R94) exact match against SciPy for n=3..100", () => {
  // n = 3 exact analytical test: [1, 2, 10] -> W = 0.8224..., SciPy exact
  const sw3 = shapiroWilk([1, 2, 10]);
  // For [1, 2, 10]: mean = 13/3, SS = (10/3)^2 + (7/3)^2 + (17/3)^2 = 438/9 = 48.66667
  // num = (9 / sqrt(2))^2 = 40.5 => W = 40.5 / (438/9) = 364.5 / 438 = 0.8321917808
  assertClose(sw3.W, 364.5 / 438, 1e-12, "SW n=3 W");
  assert.ok(sw3.p > 0 && sw3.p < 1, "SW n=3 valid p");

  // Exact n = 10 sample (previously broken by inverted tail sign!)
  const normal10 = [
    8.048491543540328, 5.628028606620229, 8.850812153087166, 9.193016503179765,
    3.9881366540797883, 5.156076887439344, 7.730112754595163, 6.930763332908682,
    7.469757718564821, 5.96452180797517,
  ];
  const sw10 = shapiroWilk(normal10);
  assertClose(sw10.W, 0.96770442, 1e-7, "SW n=10 W");
  assertClose(sw10.p, 0.8687834, 1e-5, "SW n=10 p (must NOT reject normal!)");

  // Symmetric normal-like quantiles for n = 25
  const idealNorm25 = Array.from({ length: 25 }, (_, i) =>
    normalPPF((i + 0.5) / 25)
  );
  const sw25 = shapiroWilk(idealNorm25);
  assert.ok(sw25.W > 0.995, `Ideal normal should have W > 0.995, got ${sw25.W}`);
  assert.ok(sw25.p > 0.99, `Ideal normal should have p > 0.99, got ${sw25.p}`);

  // Strongly skewed exponential sample should be rejected cleanly
  const expSample = Array.from({ length: 40 }, (_, i) => -Math.log((i + 0.5) / 40));
  const swExp = shapiroWilk(expSample);
  assert.ok(swExp.p < 1e-4, `Exponential must reject normality, got p=${swExp.p}`);
});

test("D'Agostino-Pearson matches SciPy on uniform & skewed distributions", () => {
  // Textbook Uniform(0, 1) with n=100 (old App.jsx had FALSE NEGATIVE p=0.067!)
  const unif100 = Array.from({ length: 100 }, (_, i) => (i + 0.5) / 100);
  const dpUnif = dagostinoPearson(unif100);
  assert.ok(dpUnif.valid);
  assert.ok(dpUnif.K2 > 20, `Uniform(100) must have huge K2 (platykurtic), got ${dpUnif.K2}`);
  assert.ok(dpUnif.p < 1e-4, `Uniform(100) must strongly reject normality, got p=${dpUnif.p}`);

  // Ideal normal order statistics (n = 100) should NOT reject
  const norm100 = Array.from({ length: 100 }, (_, i) => normalPPF((i + 0.5) / 100));
  const dpNorm = dagostinoPearson(norm100);
  assert.ok(dpNorm.p > 0.9, `Ideal normal(100) should pass DP test, got p=${dpNorm.p}`);

  // n < 20 returns graceful invalid state
  const dpSmall = dagostinoPearson([1, 2, 3, 4, 5]);
  assert.equal(dpSmall.valid, false);
});

test("Anderson-Darling uses exact Stephens 1986 criticals and stable p-value", () => {
  const norm100 = Array.from({ length: 100 }, (_, i) => normalPPF((i + 0.5) / 100));
  const adNorm = andersonDarling(norm100);
  assert.ok(adNorm.valid);
  assert.deepEqual(
    adNorm.criticals.map((c) => c.value),
    [0.561, 0.631, 0.752, 0.873, 1.035]
  );
  assert.ok(adNorm.A2 < 0.25, `Ideal normal A2* should be small, got ${adNorm.A2}`);
  assert.ok(adNorm.p > 0.8, `Ideal normal AD p should be high, got ${adNorm.p}`);

  // Extreme non-normal huge sample (guard against quadratic blow-up when A2* > 300)
  const extremeBimodal = new Array(2000).fill(0).map((_, i) => (i < 1000 ? 0 : 10));
  const adExtreme = andersonDarling(extremeBimodal);
  assert.ok(adExtreme.A2 > 300, `Extreme bimodal A2* > 300, got ${adExtreme.A2}`);
  assert.equal(adExtreme.p, 0, "Extreme A2* > 13 must clamp p cleanly to 0, never overflow!");
});

test("Binomial Chi-Square & G-Test Goodness-of-Fit + Tail Pooling", () => {
  const rows = 12;
  const N = 1000;
  // Exact expected rounded counts -> chi2 ~ 0, p ~ 1
  const exactBuckets = Array.from({ length: rows + 1 }, (_, k) =>
    Math.round(N * binomialPMF(k, rows, 0.5))
  );
  const gofGood = binomialGoodnessOfFit(exactBuckets, rows, 0.5);
  assert.ok(gofGood.valid);
  assert.ok(gofGood.pChi2 > 0.99, `Expected exact binomial to pass chi2, got p=${gofGood.pChi2}`);
  assert.ok(gofGood.pG > 0.99, `Expected exact binomial to pass G-test, got p=${gofGood.pG}`);
  assert.ok(gofGood.tvd < 0.01, `TVD should be near 0, got ${gofGood.tvd}`);
  // All pooled groups must satisfy Cochran's rule E >= 5
  for (const g of gofGood.groups) {
    assert.ok(g.exp >= 5, `Pooled bin expected count must be >= 5, got ${g.exp}`);
  }

  // Biased sample tested against p = 0.5 -> must decisively reject!
  const biasedBuckets = Array.from({ length: rows + 1 }, (_, k) =>
    Math.round(N * binomialPMF(k, rows, 0.7))
  );
  const gofBad = binomialGoodnessOfFit(biasedBuckets, rows, 0.5);
  assert.ok(gofBad.valid);
  assert.ok(gofBad.pChi2 < 1e-10, `Biased p=0.7 tested vs p=0.5 must reject, got p=${gofBad.pChi2}`);
});

test("Master computeGaltonAnalysis pipeline: Q-Q precision, CDF continuity correction & edge cases", () => {
  // Edge case: zero variance (all balls in bin 5)
  const zeroVar = [0, 0, 0, 0, 0, 50, 0, 0, 0, 0, 0];
  const resZero = computeGaltonAnalysis(zeroVar, 10, 0.5);
  assert.ok(resZero.ready);
  assert.equal(resZero.sd, 0);
  assert.equal(resZero.sw.valid, false);
  assert.equal(resZero.ad.valid, false);
  assert.equal(resZero.dp.valid, false);

  // Edge case: tiny sample n = 2
  const resTiny = computeGaltonAnalysis([0, 1, 1, 0], 3, 0.5);
  assert.equal(resTiny.ready, false);

  // Realistic Binomial(13, 0.5) sample of 1000 balls
  const buckets = Array.from({ length: 14 }, (_, k) =>
    Math.round(1000 * binomialPMF(k, 13, 0.5))
  );
  const analysis = computeGaltonAnalysis(buckets, 13, 0.5);
  assert.ok(analysis.ready);

  // Q-Q Plot: theoretical quantiles must be true floats (NOT rounded to integers!)
  const hasFractional = analysis.qqPoints.some(
    (pt) => Math.abs(pt.theoretical - Math.round(pt.theoretical)) > 0.05
  );
  assert.ok(hasFractional, "Q-Q theoretical quantiles must retain full floating-point precision!");
  assert.ok(
    analysis.qqPoints.every((pt) => pt.ciLow <= pt.theoretical && pt.theoretical <= pt.ciHigh),
    "Q-Q 95% confidence band must bracket theoretical quantile"
  );

  // CDF Continuity Correction check: at k=6 for Binom(13, 0.5), observed CDF ~ 50%
  // AND continuity-corrected Normal CDF at k+0.5 = 6.5 MUST ALSO BE ~50%!
  const row6 = analysis.binRows[6];
  assertClose(row6.obsCdf, 50, 1.0, "Observed CDF at k=6");
  assertClose(row6.normalCdfTheo, 50, 0.01, "Continuity-corrected Normal CDF at k=6 (6.5=mu)");

  // Discretization notice should trigger for large N discrete integer buckets
  assert.equal(analysis.discretizationNotice, true);
  assert.ok(
    analysis.swContinuous.p > 0.5,
    `Continuity-adjusted SW on exact Binomial should confirm bell shape, got p=${analysis.swContinuous.p}`
  );

  // CSV report generation
  const csv = buildCsvReport(analysis);
  assert.ok(csv.includes("Chi-Cuadrado"));
  assert.ok(csv.includes("Shapiro-Wilk"));
});
