import test from "node:test";
import assert from "node:assert/strict";
import { GaltonSimulationEngine } from "../src/physics/galtonPhysics.js";
import { binomialGoodnessOfFit, mean, stddev } from "../src/math/statistics.js";

// Deterministic PRNG (Mulberry32) so tests are 100% reproducible
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("Physics engine produces statistically unbiased Binomial(12, 0.5) & Binomial(12, 0.3)", () => {
  const rngFair = mulberry32(20261214);
  const simFair = new GaltonSimulationEngine({ rows: 12, p: 0.5, totalBalls: 5000 });
  simFair.completeInstantly(rngFair);

  assert.equal(simFair.settledCount, 5000);
  assert.equal(simFair.buckets.reduce((a, b) => a + b, 0), 5000);

  const gofFair = binomialGoodnessOfFit(simFair.buckets, 12, 0.5);
  assert.ok(gofFair.valid);
  assert.ok(
    gofFair.pChi2 > 0.01,
    `Fair Galton physics must pass Binomial(12, 0.5) chi-square test, got p=${gofFair.pChi2}`
  );

  // Biased p = 0.30
  const rngBias = mulberry32(987654321);
  const simBias = new GaltonSimulationEngine({ rows: 12, p: 0.3, totalBalls: 4000 });
  simBias.completeInstantly(rngBias);
  const gofBias = binomialGoodnessOfFit(simBias.buckets, 12, 0.3);
  assert.ok(gofBias.valid);
  assert.ok(
    gofBias.pChi2 > 0.01,
    `Biased p=0.3 Galton physics must pass Binomial(12, 0.3) chi-square test, got p=${gofBias.pChi2}`
  );
  // Check mean is within 3 SE of 12 * 0.3 = 3.6
  const sample = [];
  simBias.buckets.forEach((c, k) => { for (let i = 0; i < c; i++) sample.push(k); });
  const se = Math.sqrt(12 * 0.3 * 0.7 / 4000);
  assert.ok(Math.abs(mean(sample) - 3.6) < 3 * se, "Sample mean within 3 SE of 3.6");
  assert.ok(Math.abs(stddev(sample) - Math.sqrt(12 * 0.3 * 0.7)) < 0.08, "Sample SD matches theory");
});

test("Pause genuinely freezes every falling ball mid-air (regression test for App.jsx bug)", () => {
  const rng = mulberry32(42);
  const sim = new GaltonSimulationEngine({ rows: 12, p: 0.5, totalBalls: 100, speed: 2 });
  sim.start();

  // Advance 30 frames so balls are mid-flight
  for (let i = 0; i < 30; i++) sim.step(1 / 60, rng);
  assert.ok(sim.balls.length > 5, "Should have active falling balls");

  sim.pause();
  const snapshot = sim.balls.map((b) => ({ x: b.x, y: b.y, z: b.z, phase: b.phase }));

  // Advance 20 frames while paused
  for (let i = 0; i < 20; i++) sim.step(1 / 60, rng);
  const afterPause = sim.balls.map((b) => ({ x: b.x, y: b.y, z: b.z, phase: b.phase }));
  assert.deepEqual(afterPause, snapshot, "All ball coordinates must stay bit-identical while paused!");

  // Resume and finish cleanly
  sim.resume();
  let steps = 0;
  while (!sim.isFinished && steps < 3000) {
    sim.step(1 / 60, rng);
    steps++;
  }
  assert.equal(sim.isFinished, true);
  assert.equal(sim.settledCount, 100);
  assert.equal(sim.buckets.reduce((a, b) => a + b, 0), 100);
});
