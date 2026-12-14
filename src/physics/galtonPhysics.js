// ═══════════════════════════════════════════════════════════════════════════
// GALTON BOARD 3D PARABOLIC KINEMATICS & EXACT BINOMIAL PHYSICS ENGINE
// Frame-rate independent (dt-based), zero bias, supports up to 5,000 spheres
// ═══════════════════════════════════════════════════════════════════════════

export const MAX_BALLS = 5000;

/**
 * Compute exact equilateral 3D board geometry for any row count (6..16).
 * Y points UP in Three.js world space.
 */
export function createBoardLayout(rows = 12) {
  const numCols = rows + 1;
  const maxTriW = 9.8;
  const maxTriH = 6.9;

  // Hexagonal equilateral spacing: rowSpacing = colSpacing * sqrt(3)/2
  const colSpacing = Math.min(0.92, maxTriW / numCols, maxTriH / (rows * 0.8660254));
  const rowSpacing = colSpacing * 0.8660254;

  const ballRadius = colSpacing * 0.255;
  const pinRadius = colSpacing * 0.142;
  const chamberDepth = Math.max(0.88, ballRadius * 5.2);

  const topPinY = 4.6;
  const funnelTipY = topPinY + rowSpacing * 1.15;
  const funnelTopY = funnelTipY + 1.55;

  const pins = [];
  for (let r = 0; r < rows; r++) {
    const y = topPinY - r * rowSpacing;
    for (let c = 0; c <= r; c++) {
      const x = (c - r * 0.5) * colSpacing;
      pins.push({
        index: pins.length,
        row: r,
        col: c,
        x,
        y,
      });
    }
  }

  const lastPinY = topPinY - (rows - 1) * rowSpacing;
  const binTopY = lastPinY - rowSpacing * 0.95;
  const binFloorY = -6.55;
  const binHeight = binTopY - binFloorY;

  const bins = [];
  for (let k = 0; k < numCols; k++) {
    const x = (k - rows * 0.5) * colSpacing;
    bins.push({ k, x, topY: binTopY, floorY: binFloorY });
  }

  const boardInnerWidth = numCols * colSpacing + colSpacing * 0.55;
  const boardOuterWidth = boardInnerWidth + 0.72;
  const boardTopY = funnelTopY + 0.35;
  const boardBottomY = binFloorY - 0.55;
  const boardHeight = boardTopY - boardBottomY;
  const boardCenterY = (boardTopY + boardBottomY) * 0.5;

  return {
    rows,
    numCols,
    colSpacing,
    rowSpacing,
    ballRadius,
    pinRadius,
    chamberDepth,
    topPinY,
    funnelTipY,
    funnelTopY,
    lastPinY,
    binTopY,
    binFloorY,
    binHeight,
    boardInnerWidth,
    boardOuterWidth,
    boardTopY,
    boardBottomY,
    boardHeight,
    boardCenterY,
    pins,
    bins,
  };
}

/** Map (row, col) to flat pin index in triangular lattice: r*(r+1)/2 + c */
export function getPinIndex(row, col) {
  return (row * (row + 1)) / 2 + col;
}

/**
 * Compute settled 3D coordinates (x, y, z) for the j-th ball in column k,
 * with clean multi-depth 3D packing and smooth height compression if column grows tall.
 */
export function computeSettledPosition(layout, binIdx, stackIndex, maxBinCount) {
  const { bins, colSpacing, ballRadius, binFloorY, binHeight, chamberDepth } = layout;
  const binX = bins[binIdx].x;
  const usableH = binHeight - ballRadius * 1.4;

  // Pack 2 sub-columns in X and 2 sub-layers in Z inside each glass channel when counts grow
  const lanesX = maxBinCount > 45 ? 2 : 1;
  const lanesZ = maxBinCount > 18 ? 2 : 1;
  const perLayer = lanesX * lanesZ;

  const layer = Math.floor(stackIndex / perLayer);
  const slot = stackIndex % perLayer;
  const laneX = slot % lanesX;
  const laneZ = Math.floor(slot / lanesX);

  const maxLayers = Math.max(1, Math.ceil(maxBinCount / perLayer));
  const nominalPitchY = ballRadius * 1.88;
  const requiredH = maxLayers * nominalPitchY;
  const scale = requiredH > usableH ? Math.max(0.32, usableH / requiredH) : 1;
  const rScaled = ballRadius * scale;
  const pitchY = Math.min(nominalPitchY * scale, usableH / maxLayers);

  const maxOffsetX = Math.min(colSpacing * 0.22, rScaled * 0.92);
  const offsetX =
    lanesX === 1
      ? (layer % 2 === 0 ? -1 : 1) * rScaled * 0.12
      : (laneX === 0 ? -1 : 1) * maxOffsetX;

  const maxOffsetZ = Math.min(chamberDepth * 0.24, rScaled * 0.95);
  const offsetZ = lanesZ === 1 ? 0 : (laneZ === 0 ? -1 : 1) * maxOffsetZ;

  const y = binFloorY + rScaled + layer * pitchY;
  return {
    x: binX + offsetX,
    y: Math.min(y, layout.binTopY - rScaled * 0.6),
    z: offsetZ,
    scale,
  };
}

/**
 * Core Galton Simulation Engine.
 * Decoupled from React & Three.js so it can be unit tested directly.
 */
export class GaltonSimulationEngine {
  constructor({ rows = 12, p = 0.5, totalBalls = 400, speed = 1.5 } = {}) {
    this.rows = rows;
    this.p = p;
    this.totalBalls = totalBalls;
    this.speed = speed;
    this.layout = createBoardLayout(rows);
    this.reset(rows, p, totalBalls);
  }

  reset(rows = this.rows, p = this.p, totalBalls = this.totalBalls) {
    this.rows = rows;
    this.p = p;
    this.totalBalls = Math.min(MAX_BALLS, Math.max(10, totalBalls));
    this.layout = createBoardLayout(rows);

    this.balls = [];
    this.buckets = new Array(rows + 1).fill(0);
    this.pinImpacts = new Float32Array(this.layout.pins.length);
    this.droppedCount = 0;
    this.settledCount = 0;
    this.maxBucketCount = 0;
    this.isRunning = false;
    this.isPaused = false;
    this.isFinished = false;
    this.spawnAccumulator = 0;
    this.needsSettledRelayout = false;
  }

  setConfig({ rows, p, totalBalls, speed }) {
    if (typeof speed === "number") this.speed = speed;
    if (typeof totalBalls === "number") {
      this.totalBalls = Math.min(MAX_BALLS, Math.max(10, totalBalls));
    }
    if (typeof p === "number") this.p = p;
    if (typeof rows === "number" && rows !== this.rows) {
      this.reset(rows, this.p, this.totalBalls);
    }
  }

  start() {
    this.reset(this.rows, this.p, this.totalBalls);
    this.isRunning = true;
    this.isPaused = false;
    this.isFinished = false;
  }

  pause() {
    if (this.isRunning) {
      this.isRunning = false;
      this.isPaused = true;
    }
  }

  resume() {
    if (this.isPaused && !this.isFinished) {
      this.isRunning = true;
      this.isPaused = false;
    }
  }

  /** Add extra balls on top of the current experiment without wiping existing results. */
  addBatch(count = 100) {
    const allowed = Math.min(count, MAX_BALLS - this.totalBalls);
    if (allowed <= 0) return 0;
    this.totalBalls += allowed;
    this.isFinished = false;
    this.isPaused = false;
    this.isRunning = true;
    return allowed;
  }

  /** Spawn one ball with exact Bernoulli(p) decisions & realistic parabolic segments. */
  spawnBall(rng = Math.random) {
    const L = this.layout;
    const decisions = new Uint8Array(this.rows);
    let rights = 0;
    for (let r = 0; r < this.rows; r++) {
      const goRight = rng() < this.p ? 1 : 0;
      decisions[r] = goRight;
      rights += goRight;
    }

    const contactOffset = L.pinRadius + L.ballRadius * 1.02;
    const zBase = (rng() - 0.5) * L.chamberDepth * 0.24;

    // Build parabolic segment table:
    // seg 0: funnel drop -> pin (0, 0) crown
    // seg 1..rows: bounce off pin (r, col) -> next pin crown (or bin entry for last row)
    const segments = [];

    // Segment 0: Free fall from funnel to Row 0 Pin 0
    const entryX = (rng() - 0.5) * L.ballRadius * 0.45;
    segments.push({
      x0: entryX,
      y0: L.funnelTopY - 0.25,
      x1: 0,
      y1: L.topPinY + contactOffset,
      duration: 0.22 + rng() * 0.03,
      gravityRatio: 1.0, // pure downward acceleration (v_y0 ~ 0)
      hitPinIndex: 0,
      dir: 0,
    });

    let col = 0;
    for (let r = 0; r < this.rows; r++) {
      const dir = decisions[r] === 1 ? 1 : -1;
      const pin = L.pins[getPinIndex(r, col)];
      const startX = pin.x + dir * L.pinRadius * 0.35;
      const startY = pin.y + contactOffset * 0.96;

      const nextCol = col + decisions[r];
      let endX;
      let endY;
      let nextPinIndex = -1;

      if (r < this.rows - 1) {
        nextPinIndex = getPinIndex(r + 1, nextCol);
        const nextPin = L.pins[nextPinIndex];
        endX = nextPin.x;
        endY = nextPin.y + contactOffset;
      } else {
        // Exit last pin row into bin channel center
        endX = L.bins[nextCol].x;
        endY = L.binTopY;
      }

      // Authentic upward hop ratio (1.42..1.68 -> real bounce apex off each peg!)
      const hopRatio = 1.45 + rng() * 0.22;
      const baseDur = Math.sqrt(L.rowSpacing / 9.2);
      const duration = baseDur * (0.92 + rng() * 0.16);

      segments.push({
        x0: startX,
        y0: startY,
        x1: endX,
        y1: endY,
        duration,
        gravityRatio: hopRatio,
        hitPinIndex: nextPinIndex,
        dir,
      });

      col = nextCol;
    }

    const ball = {
      id: this.balls.length,
      targetBin: rights,
      phase: "falling", // "falling" | "channelDrop" | "settlingBounce" | "settled"
      segments,
      segIdx: 0,
      segTime: 0,
      x: entryX,
      y: L.funnelTopY - 0.25,
      z: zBase,
      zBase,
      vx: 0,
      vy: 0,
      rotZ: rng() * Math.PI * 2,
      scale: 1,
      stackIndex: -1,
      settleTarget: null,
      bounceTime: 0,
      colorT: rng(),
    };

    this.balls.push(ball);
    this.droppedCount++;
    return ball;
  }

  /**
   * Instantaneously complete all remaining balls using exact Binomial(R, p) sampling,
   * settling them cleanly into their 3D crystal stacks.
   */
  completeInstantly(rng = Math.random) {
    // 1. Settle any balls currently mid-air
    for (const ball of this.balls) {
      if (ball.phase !== "settled") {
        this._commitBallToBucket(ball);
      }
    }
    // 2. Spawn & immediately settle remaining un-dropped balls
    while (this.droppedCount < this.totalBalls) {
      let rights = 0;
      for (let r = 0; r < this.rows; r++) {
        if (rng() < this.p) rights++;
      }
      const ball = {
        id: this.balls.length,
        targetBin: rights,
        phase: "settled",
        segments: null,
        segIdx: 0,
        segTime: 0,
        x: 0,
        y: 0,
        z: 0,
        zBase: 0,
        vx: 0,
        vy: 0,
        rotZ: rng() * Math.PI * 2,
        scale: 1,
        stackIndex: -1,
        settleTarget: null,
        bounceTime: 0,
        colorT: rng(),
      };
      this.balls.push(ball);
      this.droppedCount++;
      this._commitBallToBucket(ball);
    }

    this._relayoutAllSettled();
    this.isRunning = false;
    this.isPaused = false;
    this.isFinished = true;
  }

  _commitBallToBucket(ball) {
    const binIdx = ball.targetBin;
    const stackIndex = this.buckets[binIdx];
    this.buckets[binIdx]++;
    this.settledCount++;
    ball.stackIndex = stackIndex;
    ball.phase = "settled";

    const prevMax = this.maxBucketCount;
    if (this.buckets[binIdx] > this.maxBucketCount) {
      this.maxBucketCount = this.buckets[binIdx];
    }
    if (this.maxBucketCount !== prevMax) {
      this.needsSettledRelayout = true;
    }

    const pos = computeSettledPosition(this.layout, binIdx, stackIndex, this.maxBucketCount);
    ball.x = pos.x;
    ball.y = pos.y;
    ball.z = pos.z;
    ball.scale = pos.scale;
  }

  _relayoutAllSettled() {
    for (const ball of this.balls) {
      if (ball.phase === "settled") {
        const pos = computeSettledPosition(
          this.layout,
          ball.targetBin,
          ball.stackIndex,
          this.maxBucketCount
        );
        ball.x = pos.x;
        ball.y = pos.y;
        ball.z = pos.z;
        ball.scale = pos.scale;
      }
    }
    this.needsSettledRelayout = false;
  }

  /**
   * Advance simulation by `rawDt` seconds.
   * When paused or not running, balls remain completely frozen (fixes original bug!).
   * Returns events { pinHits: [{ pinIndex, binNorm }], settledNow: number, justFinished: boolean }.
   */
  step(rawDt, rng = Math.random) {
    const events = { pinHits: [], settledNow: 0, justFinished: false };

    // Decay pin impact halos gently even while paused so glow never freezes awkwardly
    const clampedRealDt = Math.min(rawDt, 0.05);
    const decay = Math.exp(-clampedRealDt * 9.5);
    for (let i = 0; i < this.pinImpacts.length; i++) {
      if (this.pinImpacts[i] > 0.004) {
        this.pinImpacts[i] *= decay;
      } else {
        this.pinImpacts[i] = 0;
      }
    }

    if (!this.isRunning) {
      return events;
    }

    // Time-scaled simulation dt (smooth across 60Hz, 120Hz, 144Hz monitors!)
    const simDt = clampedRealDt * this.speed;

    // 1. Continuous rate-controlled spawning (scales nicely with totalBalls & speed)
    if (this.droppedCount < this.totalBalls) {
      const baseRate = this.totalBalls > 1200 ? 48 : this.totalBalls > 400 ? 28 : 16;
      const ballsPerSecond = baseRate * this.speed;
      this.spawnAccumulator += clampedRealDt * ballsPerSecond;
      const toSpawn = Math.min(
        Math.floor(this.spawnAccumulator),
        this.totalBalls - this.droppedCount,
        24 // cap per-frame spawns to prevent spikes
      );
      if (toSpawn > 0) {
        this.spawnAccumulator -= toSpawn;
        for (let i = 0; i < toSpawn; i++) {
          this.spawnBall(rng);
        }
      }
    }

    // 2. Integrate active balls with exact parabolic flight & channel settling
    const L = this.layout;
    const channelGravity = 26.0;

    for (const ball of this.balls) {
      if (ball.phase === "settled") continue;

      if (ball.phase === "falling") {
        let remainingDt = simDt;
        while (remainingDt > 0 && ball.phase === "falling") {
          const seg = ball.segments[ball.segIdx];
          const timeLeftInSeg = seg.duration - ball.segTime;

          if (remainingDt >= timeLeftInSeg) {
            // Reach end of segment -> carry over excess time smoothly (zero jitter!)
            remainingDt -= timeLeftInSeg;

            if (seg.hitPinIndex >= 0) {
              this.pinImpacts[seg.hitPinIndex] = 1.0;
              const pin = L.pins[seg.hitPinIndex];
              events.pinHits.push({
                pinIndex: seg.hitPinIndex,
                normX: pin.x / (L.boardInnerWidth * 0.5),
              });
            }

            ball.segIdx++;
            ball.segTime = 0;

            if (ball.segIdx >= ball.segments.length) {
              // Transition to vertical channel free-fall toward exact settled stack position
              ball.phase = "channelDrop";
              ball.x = seg.x1;
              ball.y = seg.y1;
              ball.vy = -4.2;
              ball.vx = 0;
              // Reserve its target stack slot right on channel arrival? No, commit when it touches down!
              break;
            }
          } else {
            ball.segTime += remainingDt;
            remainingDt = 0;
          }
        }

        if (ball.phase === "falling") {
          const seg = ball.segments[ball.segIdx];
          const t = Math.min(1, ball.segTime / seg.duration);
          const dy = seg.y0 - seg.y1;
          // Parabolic trajectory:
          // y(t) = y0 + (halfG - dy) * t - halfG * t^2
          // At t=0: y0; at t=1: y0 - dy = y1; when gravityRatio > 1, produces upward rebound apex!
          const halfG = seg.gravityRatio * dy;
          ball.x = seg.x0 + (seg.x1 - seg.x0) * t;
          ball.y = seg.y0 + (halfG - dy) * t - halfG * t * t;
          // Subtle organic Z breathing during bounces
          ball.z = ball.zBase * (0.85 + 0.15 * Math.sin(t * Math.PI));
          // Authentic roll rotation
          const vx = (seg.x1 - seg.x0) / seg.duration;
          ball.rotZ -= (vx / L.ballRadius) * simDt * 0.65;
        }
      }

      if (ball.phase === "channelDrop") {
        const previewPos = computeSettledPosition(
          L,
          ball.targetBin,
          this.buckets[ball.targetBin],
          Math.max(this.maxBucketCount, this.buckets[ball.targetBin] + 1)
        );
        ball.vy -= channelGravity * simDt;
        ball.y += ball.vy * simDt;
        // Smoothly align X and Z into its crystal lane as it drops down the channel
        const alignAlpha = Math.min(1, simDt * 12);
        ball.x += (previewPos.x - ball.x) * alignAlpha;
        ball.z += (previewPos.z - ball.z) * alignAlpha;
        ball.scale += (previewPos.scale - ball.scale) * alignAlpha;

        if (ball.y <= previewPos.y) {
          this._commitBallToBucket(ball);
          ball.phase = "settlingBounce";
          ball.bounceTime = 0;
          ball.bounceAmp = Math.min(0.24, Math.abs(ball.vy) * 0.022);
          events.settledNow++;
        }
      } else if (ball.phase === "settlingBounce") {
        ball.bounceTime += simDt;
        const pos = computeSettledPosition(L, ball.targetBin, ball.stackIndex, this.maxBucketCount);
        const dur = 0.24;
        if (ball.bounceTime >= dur) {
          ball.phase = "settled";
          ball.x = pos.x;
          ball.y = pos.y;
          ball.z = pos.z;
          ball.scale = pos.scale;
        } else {
          // Damped elastic micro-bounce on stack landing
          const u = ball.bounceTime / dur;
          const hop = Math.abs(Math.sin(u * Math.PI * 1.5)) * Math.exp(-u * 3.8) * ball.bounceAmp;
          ball.x = pos.x;
          ball.y = pos.y + hop;
          ball.z = pos.z;
          ball.scale = pos.scale;
        }
      }
    }

    if (this.needsSettledRelayout) {
      this._relayoutAllSettled();
    }

    // 3. Detect full completion
    if (
      this.droppedCount >= this.totalBalls &&
      this.settledCount >= this.totalBalls &&
      this.balls.every((b) => b.phase === "settled")
    ) {
      this.isRunning = false;
      this.isPaused = false;
      this.isFinished = true;
      events.justFinished = true;
    }

    return events;
  }
}
