import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LineChart, Line, ScatterChart, Scatter, ReferenceLine, ComposedChart, Area } from "recharts";

// ═══════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════
const NUM_ROWS = 13;
const NUM_COLS = NUM_ROWS + 1;
const BALL_RADIUS = 5;
const PIN_RADIUS = 5;
const ALPHA = 0.05;

// ═══════════════════════════════════════════════════════════════
// PURE-JS STATISTICS
// ═══════════════════════════════════════════════════════════════

function expandFrequencies(buckets) {
  const out = [];
  buckets.forEach((count, i) => { for (let j = 0; j < count; j++) out.push(i + 1); });
  return out;
}

function mean(arr) { return arr.reduce((a, b) => a + b, 0) / arr.length; }

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 !== 0 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function mode(arr) {
  const freq = {};
  arr.forEach(v => { freq[v] = (freq[v] || 0) + 1; });
  let maxF = 0, modeVal = arr[0];
  Object.entries(freq).forEach(([v, f]) => { if (f > maxF) { maxF = f; modeVal = Number(v); } });
  return modeVal;
}

function variance(arr, mu) { return arr.reduce((s, v) => s + (v - mu) ** 2, 0) / (arr.length - 1); }
function stddev(arr, mu) { return Math.sqrt(variance(arr, mu)); }

function skewness(arr, mu, sd) {
  const n = arr.length;
  const m3 = arr.reduce((s, v) => s + ((v - mu) / sd) ** 3, 0);
  return (n / ((n - 1) * (n - 2))) * m3;
}

function kurtosis(arr, mu, sd) {
  const n = arr.length;
  const m4 = arr.reduce((s, v) => s + ((v - mu) / sd) ** 4, 0);
  return ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * m4 - (3 * (n - 1) ** 2) / ((n - 2) * (n - 3));
}

// Normal CDF (Abramowitz & Stegun approximation)
function normalCDF(x) {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x) / Math.SQRT2;
  const t = 1.0 / (1.0 + p * x);
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1.0 + sign * y);
}

// Normal PDF
function normalPDF(x, mu, sd) { return Math.exp(-0.5 * ((x - mu) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI)); }

// Inverse normal (rational approximation – Beasley-Springer-Moro)
function normalPPF(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;
  const a = [0, -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];
  const b = [0, -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [0, -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0, -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];
  const d = [0, 7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0, 3.754408661907416e0];
  const pLow = 0.02425, pHigh = 1 - pLow;
  let q, r;
  if (p < pLow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[1]*q+c[2])*q+c[3])*q+c[4])*q+c[5])*q+c[6]) / ((((d[1]*q+d[2])*q+d[3])*q+d[4])*q+1);
  } else if (p <= pHigh) {
    q = p - 0.5; r = q * q;
    return (((((a[1]*r+a[2])*r+a[3])*r+a[4])*r+a[5])*r+a[6])*q / (((((b[1]*r+b[2])*r+b[3])*r+b[4])*r+b[5])*r+1);
  } else {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[1]*q+c[2])*q+c[3])*q+c[4])*q+c[5])*q+c[6]) / ((((d[1]*q+d[2])*q+d[3])*q+d[4])*q+1);
  }
}

// ── Shapiro-Wilk (approximation via Royston 1992 for n>5000 uses normaltest fallback) ──
function shapiroWilk(data) {
  const n = data.length;
  if (n < 3) return { W: 1, p: 1 };
  const sorted = [...data].sort((a, b) => a - b);
  const mu = mean(sorted);
  const ss = sorted.reduce((s, v) => s + (v - mu) ** 2, 0);
  if (ss === 0) return { W: 1, p: 1 };

  // Approximate a_i coefficients using Blom's formula + normal order statistics
  const m = sorted.map((_, i) => normalPPF((i + 1 - 0.375) / (n + 0.25)));
  const mSS = m.reduce((s, v) => s + v * v, 0);
  const mNorm = Math.sqrt(mSS);
  const a = m.map(v => v / mNorm);

  let num = 0;
  for (let i = 0; i < n; i++) num += a[i] * sorted[i];
  const W = (num * num) / ss;

  // Royston p-value approximation
  let p;
  if (n <= 11) {
    const gamma = 0.459 * n - 2.273;
    const y = -Math.log(gamma - Math.log(1 - W));
    const mu2 = -0.0006714 * n * n * n + 0.025054 * n * n - 0.39978 * n + 0.5440;
    const sd2 = Math.exp(-0.0020322 * n * n * n + 0.062767 * n * n - 0.77857 * n + 1.3822);
    p = normalCDF((y - mu2) / sd2);
  } else {
    const y = Math.log(1 - W);
    const ln = Math.log(n);
    const mu2 = 0.0038915 * ln * ln * ln - 0.083751 * ln * ln - 0.31082 * ln - 1.5861;
    const sd2 = Math.exp(0.0030302 * ln * ln - 0.082676 * ln - 0.4803);
    p = 1 - normalCDF((y - mu2) / sd2);
  }
  return { W: Math.min(W, 1), p: Math.max(0, Math.min(1, p)) };
}

// ── D'Agostino-Pearson ──
function dagostinoPearson(data) {
  const n = data.length;
  if (n < 20) return { K2: NaN, p: NaN };
  const mu = mean(data);
  const sd = stddev(data, mu);
  const skew = skewness(data, mu, sd);
  const kurt = kurtosis(data, mu, sd);

  // Skewness test Z1
  const G1 = skew;
  const varG1 = 6 * n * (n - 1) / ((n - 2) * (n + 1) * (n + 3));
  const Z1 = G1 / Math.sqrt(varG1);

  // Kurtosis test Z2 (simplified)
  const G2 = kurt;
  const varG2 = 24 * n * (n - 1) * (n - 1) / ((n - 2) * (n + 1) * (n + 3) * (n + 5));
  const Z2 = G2 / Math.sqrt(varG2);

  const K2 = Z1 * Z1 + Z2 * Z2;
  // Chi-squared CDF with 2 df: P = 1 - exp(-K2/2)
  const p = Math.exp(-K2 / 2);
  return { K2, p: Math.max(0, Math.min(1, p)) };
}

// ── Anderson-Darling ──
function andersonDarling(data) {
  const n = data.length;
  const sorted = [...data].sort((a, b) => a - b);
  const mu = mean(sorted);
  const sd = stddev(sorted, mu);

  let A2 = 0;
  for (let i = 0; i < n; i++) {
    const z = (sorted[i] - mu) / sd;
    const Fi = normalCDF(z);
    const Fni = normalCDF((sorted[n - 1 - i] - mu) / sd);
    const logFi = Math.log(Math.max(Fi, 1e-15));
    const logFni = Math.log(Math.max(1 - Fni, 1e-15));
    A2 += (2 * (i + 1) - 1) * (logFi + logFni);
  }
  A2 = -n - A2 / n;
  // Correction factor
  A2 *= (1 + 0.75 / n + 2.25 / (n * n));

  // Critical values for normal distribution (standard table)
  const criticals = [
    { level: "15%", value: 0.576 },
    { level: "10%", value: 0.656 },
    { level: "5%",  value: 0.787 },
    { level: "2.5%", value: 0.918 },
    { level: "1%",  value: 1.092 },
  ];
  return { A2, criticals };
}

// ── Master stats function ──
function computeAllStats(buckets) {
  const data = expandFrequencies(buckets);
  if (data.length < 3) return null;
  const mu = mean(data);
  const sd = stddev(data, mu);
  const med = median(data);
  const mo = mode(data);
  const vari = variance(data, mu);
  const rng = Math.max(...data) - Math.min(...data);
  const skew = skewness(data, mu, sd);
  const kurt = kurtosis(data, mu, sd);
  const sw = shapiroWilk(data);
  const dp = dagostinoPearson(data);
  const ad = andersonDarling(data);

  return { data, mu, sd, med, mo, vari, rng, skew, kurt, sw, dp, ad, n: data.length };
}

// ═══════════════════════════════════════════════════════════════
// GALTON BOARD CANVAS SIMULATION
// ═══════════════════════════════════════════════════════════════
function randomBallColor() {
  const t = Math.random();
  const r = Math.round(232 + (212 - 232) * t);
  const g = Math.round(168 + (74 - 168) * t);
  const b = Math.round(56 + (42 - 56) * t);
  return `rgb(${r},${g},${b})`;
}

function getLayout(W, H) {
  const topPad = 55;
  const bottomPad = 100;
  const availW = W - 48;
  const colSpacing = availW / NUM_COLS;
  const rowSpacing = (H - topPad - bottomPad) * 0.55 / NUM_ROWS;
  const pins = [];
  for (let r = 0; r < NUM_ROWS; r++) {
    const count = r + 1;
    const totalW = (count - 1) * colSpacing;
    const startX = W / 2 - totalW / 2;
    for (let c = 0; c < count; c++) pins.push({ x: startX + c * colSpacing, y: topPad + r * rowSpacing });
  }
  const bucketY = topPad + NUM_ROWS * rowSpacing + 18;
  const bucketSlots = [];
  const totalBW = (NUM_COLS - 1) * colSpacing;
  const bsx = W / 2 - totalBW / 2;
  for (let i = 0; i < NUM_COLS; i++) bucketSlots.push({ x: bsx + i * colSpacing, y: bucketY });
  return { pins, bucketSlots, colSpacing, rowSpacing, topPad, bucketY, W, H };
}

// ═══════════════════════════════════════════════════════════════
// MAIN APP
// ═══════════════════════════════════════════════════════════════
export default function App() {
  // ── Galton state ──
  const canvasRef = useRef(null);
  const ballsRef = useRef([]);
  const bucketsRef = useRef(new Array(NUM_COLS).fill(0));
  const droppedRef = useRef(0);
  const totalRef = useRef(0);
  const speedRef = useRef(1);
  const isRunningRef = useRef(false);
  const loopRef = useRef(null);
  const statsRef = useRef(null);

  const [totalBalls, setTotalBalls] = useState(300);
  const [speed, setSpeed] = useState(2);
  const [isRunning, setIsRunning] = useState(false);
  const [dropped, setDropped] = useState(0);
  const [buckets, setBuckets] = useState(new Array(NUM_COLS).fill(0));
  const [finished, setFinished] = useState(false);
  const [showStats, setShowStats] = useState(false);

  // ── Ball physics (modelo discreto binomial) ──
  // En un Galton real cada bolita en cada pin tiene exactamente 2 opciones:
  // ir a la izquierda o a la derecha con probabilidad 50/50.
  // El bucket final = cantidad de "derechas" en NUM_ROWS lanzamientos.
  // Esto es distribución Binomial(NUM_ROWS, 0.5) → converge a Normal.
  // Se pre-computa el camino completo (waypoints) y luego se anima suavemente.
  function createBall(layout) {
    const { pins, bucketSlots, colSpacing, W, H, bucketY } = layout;

    // Generar decisiones: en cada fila, 0 = izquierda, 1 = derecha
    const decisions = [];
    let rights = 0;
    for (let r = 0; r < NUM_ROWS; r++) {
      const goRight = Math.random() < 0.5 ? 1 : 0;
      decisions.push(goRight);
      rights += goRight;
    }
    // El bucket destino es la cantidad de "derechas"
    const targetBucket = rights;

    // Construir waypoints: un solo punto por fila (la salida tras la decisión).
    // La bolita va directamente de salida a salida, sin detenerse en el pin.
    const rowSpacing = (H - layout.topPad - 100) * 0.55 / NUM_ROWS;
    const waypoints = [];

    // Punto de entrada (centro superior)
    waypoints.push({ x: W / 2, y: layout.topPad - 18 });

    let acumDerechas = 0;
    for (let r = 0; r < NUM_ROWS; r++) {
      const count = r + 1;
      const totalW = (count - 1) * colSpacing;
      const startX = W / 2 - totalW / 2;
      const pinX = startX + acumDerechas * colSpacing;
      const pinY = layout.topPad + r * rowSpacing;

      // Solo el punto de salida: desplazado lateralmente según la decisión
      // y situado entre esta fila y la siguiente (punto medio vertical)
      const offsetX = decisions[r] === 1 ? colSpacing * 0.5 : -colSpacing * 0.5;
      waypoints.push({ x: pinX + offsetX, y: pinY + rowSpacing * 0.5 });

      acumDerechas += decisions[r];
    }

    // Punto final: el bucket destino
    waypoints.push({ x: bucketSlots[targetBucket].x, y: bucketY + 10 });

    return {
      color: randomBallColor(),
      settled: false,
      targetBucket,
      waypoints,
      waypointIndex: 0,   // cuál waypoint se va persiguiendo ahora
      x: waypoints[0].x,
      y: waypoints[0].y,
      progress: 0,         // 0→1 dentro del segmento actual
    };
  }

  function updateBall(ball) {
    if (ball.settled) return;

    const spd = speedRef.current;
    const from = ball.waypoints[ball.waypointIndex];
    const to   = ball.waypoints[ball.waypointIndex + 1];

    // Largo en píxeles del segmento actual
    const dx = to.x - from.x, dy = to.y - from.y;
    const segLen = Math.sqrt(dx * dx + dy * dy) || 1;

    // Avance en píxeles por frame, escalado por velocidad
    const PX_PER_FRAME = 3.5 * spd;
    ball.progress += PX_PER_FRAME / segLen;   // normaliza a 0→1

    if (ball.progress >= 1) {
      ball.waypointIndex++;
      ball.progress = 0;

      if (ball.waypointIndex >= ball.waypoints.length - 1) {
        ball.x = ball.waypoints[ball.waypoints.length - 1].x;
        ball.y = ball.waypoints[ball.waypoints.length - 1].y;
        ball.settled = true;
        bucketsRef.current[ball.targetBucket]++;
        setBuckets([...bucketsRef.current]);
        return;
      }
    }

    // Interpolación lineal entre waypoints
    const cur  = ball.waypoints[ball.waypointIndex];
    const next = ball.waypoints[ball.waypointIndex + 1];
    const t = ball.progress;
    ball.x = cur.x + (next.x - cur.x) * t;
    ball.y = cur.y + (next.y - cur.y) * t;
  }

  // ── Canvas draw ──
  function draw(layout) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const { W, H, pins, bucketSlots, colSpacing, bucketY } = layout;

    // BG
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#3b2510"); bg.addColorStop(1, "#2a1a0a");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // Grain
    ctx.strokeStyle = "rgba(255,220,170,0.035)"; ctx.lineWidth = 1;
    for (let i = 0; i < H; i += 7) { ctx.beginPath(); ctx.moveTo(0, i + Math.sin(i * 0.05) * 3); ctx.lineTo(W, i + Math.sin(i * 0.07 + 1) * 2); ctx.stroke(); }
    // Frame
    ctx.strokeStyle = "#6b4a2a"; ctx.lineWidth = 5; ctx.strokeRect(2, 2, W - 4, H - 4);
    ctx.strokeStyle = "#8b6d4a"; ctx.lineWidth = 2; ctx.strokeRect(7, 7, W - 14, H - 14);

    // Pins
    for (const pin of pins) {
      ctx.beginPath(); ctx.arc(pin.x + 1, pin.y + 2, PIN_RADIUS, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fill();
      ctx.beginPath(); ctx.arc(pin.x, pin.y, PIN_RADIUS, 0, Math.PI * 2);
      const pg = ctx.createRadialGradient(pin.x - 1.5, pin.y - 1.5, 1, pin.x, pin.y, PIN_RADIUS);
      pg.addColorStop(0, "#7a7a8a"); pg.addColorStop(1, "#3a3a45"); ctx.fillStyle = pg; ctx.fill();
      ctx.beginPath(); ctx.arc(pin.x - 1.5, pin.y - 1.5, PIN_RADIUS * 0.35, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.fill();
    }

    // Bucket dividers
    ctx.strokeStyle = "#6b4a2a"; ctx.lineWidth = 3;
    for (let i = 0; i <= NUM_COLS; i++) {
      const x = bucketSlots[0].x - colSpacing / 2 + i * colSpacing;
      ctx.beginPath(); ctx.moveTo(x, bucketY - 4); ctx.lineTo(x, H - 10); ctx.stroke();
    }

    // Settled balls stacked
    const bucketBalls = Array.from({ length: NUM_COLS }, () => []);
    ballsRef.current.filter(b => b.settled).forEach(b => { if (b.targetBucket >= 0) bucketBalls[b.targetBucket].push(b); });

    // Altura disponible para apilar: desde el fondo hasta bucketY (donde terminan los pines)
    const stackBottom = H - 14;
    const stackTop = bucketY + 4;
    const maxStackH = stackBottom - stackTop;
    // La columna más llena decide el radio dinámico global
    const maxCount = Math.max(...bucketsRef.current, 1);
    // Radio dinámico: se reduce si no entran todas las bolitas con tamaño normal
    const rDynamic = Math.min(BALL_RADIUS, (maxStackH / maxCount) / 2.1);
    const stackGap = rDynamic * 2.1;

    bucketBalls.forEach((balls, i) => {
      balls.forEach((b, j) => {
        const bx = bucketSlots[i].x;
        const by = stackBottom - rDynamic - j * stackGap;
        if (by < stackTop) return; // no dibujar si se sale de la zona permitida
        ctx.beginPath(); ctx.arc(bx + 0.8, by + 0.8, rDynamic, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fill();
        ctx.beginPath(); ctx.arc(bx, by, rDynamic, 0, Math.PI * 2);
        const g = ctx.createRadialGradient(bx - rDynamic * 0.3, by - rDynamic * 0.3, rDynamic * 0.1, bx, by, rDynamic);
        g.addColorStop(0, b.color); g.addColorStop(1, "#8b3a1a"); ctx.fillStyle = g; ctx.fill();
      });
    });

    // Falling balls
    ballsRef.current.filter(b => !b.settled).forEach(b => {
      ctx.beginPath(); ctx.arc(b.x + 1, b.y + 1.5, BALL_RADIUS, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fill();
      ctx.beginPath(); ctx.arc(b.x, b.y, BALL_RADIUS, 0, Math.PI * 2);
      const g = ctx.createRadialGradient(b.x - 1.5, b.y - 1.5, 1, b.x, b.y, BALL_RADIUS);
      g.addColorStop(0, b.color); g.addColorStop(1, "#8b3a1a"); ctx.fillStyle = g; ctx.fill();
    });

    // Funnel
    ctx.fillStyle = "#5a3a1a";
    ctx.beginPath(); ctx.moveTo(W / 2 - 38, 0); ctx.lineTo(W / 2 - 7, layout.topPad - 8); ctx.lineTo(W / 2 + 7, layout.topPad - 8); ctx.lineTo(W / 2 + 38, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#7a5a3a"; ctx.fillRect(W / 2 - 5, 0, 10, layout.topPad - 8);
  }

  // ── Animation loop ──
  const animate = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) { loopRef.current = requestAnimationFrame(animate); return; }
    const layout = getLayout(canvas.width, canvas.height);

    if (isRunningRef.current && droppedRef.current < totalRef.current) {
      const perFrame = Math.max(1, Math.floor(speedRef.current * 0.8));
      for (let i = 0; i < perFrame && droppedRef.current < totalRef.current; i++) {
        ballsRef.current.push(createBall(layout));
        droppedRef.current++;
      }
      setDropped(droppedRef.current);
    }
    ballsRef.current.forEach(b => updateBall(b));
    draw(layout);

    if (ballsRef.current.length > 0 && ballsRef.current.every(b => b.settled) && droppedRef.current >= totalRef.current && isRunningRef.current) {
      isRunningRef.current = false;
      setIsRunning(false);
      setFinished(true);
      setShowStats(true);
      setTimeout(() => statsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 400);
    }
    loopRef.current = requestAnimationFrame(animate);
  }, []);

  useEffect(() => { loopRef.current = requestAnimationFrame(animate); return () => cancelAnimationFrame(loopRef.current); }, [animate]);
  useEffect(() => { speedRef.current = speed; }, [speed]);

  // ── Controls ──
  function handleStart() {
    reset();
    isRunningRef.current = true; setIsRunning(true); setFinished(false); setShowStats(false);
    totalRef.current = totalBalls;
  }
  function handlePause() { isRunningRef.current = false; setIsRunning(false); }
  function handleResume() { isRunningRef.current = true; setIsRunning(true); }
  function reset() {
    ballsRef.current = []; bucketsRef.current = new Array(NUM_COLS).fill(0);
    droppedRef.current = 0; totalRef.current = 0;
    isRunningRef.current = false; setIsRunning(false); setDropped(0);
    setBuckets(new Array(NUM_COLS).fill(0)); setFinished(false); setShowStats(false);
  }

  // ═══════════════════════════════════════════════════════════
  // STATISTICS SECTION
  // ═══════════════════════════════════════════════════════════
  const stats = useMemo(() => showStats ? computeAllStats(buckets) : null, [buckets, showStats]);

  // Chart data
  const barData = useMemo(() => {
    if (!stats) return [];
    const total = stats.n;
    return buckets.map((count, i) => ({
      col: i + 1,
      frecuencia: count,
      normal: Math.round(total * normalPDF(i + 1, stats.mu, stats.sd) * 1000) / 1000,
    }));
  }, [buckets, stats]);

  const cdfData = useMemo(() => {
    if (!stats) return [];
    const total = stats.n;
    let cum = 0;
    return buckets.map((count, i) => {
      cum += count;
      return {
        col: i + 1,
        observada: Math.round((cum / total) * 1000) / 10,
        teorica: Math.round(normalCDF((i + 1 - stats.mu) / stats.sd) * 1000) / 10,
      };
    });
  }, [buckets, stats]);

  const qqData = useMemo(() => {
    if (!stats) return [];
    const sorted = [...stats.data].sort((a, b) => a - b);
    const n = sorted.length;
    // Subsample if too many points
    const step = Math.max(1, Math.floor(n / 200));
    const points = [];
    for (let i = 0; i < n; i += step) {
      const p = (i + 1 - 0.375) / (n + 0.25);
      points.push({ teorico: Math.round(normalPPF(p) * stats.sd + stats.mu, 2), observado: sorted[i] });
    }
    return points;
  }, [stats]);

  // CSV export
  function exportCSV() {
    if (!stats) return;
    const lines = [];
    lines.push("=== DATOS DE FRECUENCIAS ===");
    lines.push("Columna,Frecuencia,Porcentaje (%),Frecuencia Acumulada,Porc. Acumulado (%)");
    let cum = 0;
    buckets.forEach((c, i) => { cum += c; lines.push(`${i+1},${c},${(c/stats.n*100).toFixed(1)},${cum},${(cum/stats.n*100).toFixed(1)}`); });
    lines.push("");
    lines.push("=== ESTADÍSTICAS DESCRIPTIVAS ===");
    lines.push("Indicador,Valor");
    lines.push(`Total,${stats.n}`);
    lines.push(`Media,${stats.mu.toFixed(4)}`);
    lines.push(`Mediana,${stats.med}`);
    lines.push(`Moda,${stats.mo}`);
    lines.push(`Varianza,${stats.vari.toFixed(4)}`);
    lines.push(`Desviación Estándar,${stats.sd.toFixed(4)}`);
    lines.push(`Rango,${stats.rng}`);
    lines.push(`Skewness,${stats.skew.toFixed(4)}`);
    lines.push(`Kurtosis,${stats.kurt.toFixed(4)}`);
    lines.push("");
    lines.push("=== SHAPIRO-WILK ===");
    lines.push(`W,${stats.sw.W.toFixed(4)}`);
    lines.push(`p-value,${stats.sw.p.toFixed(4)}`);
    lines.push(`Resultado,${stats.sw.p > ALPHA ? "No se rechaza H0" : "Se rechaza H0"}`);
    lines.push("");
    lines.push("=== D'AGOSTINO-PEARSON ===");
    lines.push(`K2,${stats.dp.K2.toFixed(4)}`);
    lines.push(`p-value,${stats.dp.p.toFixed(4)}`);
    lines.push(`Resultado,${stats.dp.p > ALPHA ? "No se rechaza H0" : "Se rechaza H0"}`);
    lines.push("");
    lines.push("=== ANDERSON-DARLING ===");
    lines.push(`A2,${stats.ad.A2.toFixed(4)}`);
    lines.push("Nivel,Valor Crítico,Decisión");
    stats.ad.criticals.forEach(c => lines.push(`${c.level},${c.value},${stats.ad.A2 > c.value ? "Se rechaza" : "No se rechaza"}`));

    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "galton_analisis.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  // ═══════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════
  const S = styles;

  return (
    <div style={S.root}>
      {/* ── HEADER ── */}
      <div style={S.header}>
        <h1 style={S.title}>Tablero de Galton</h1>
        <p style={S.subtitle}>Simulación interactiva · Análisis estadístico completo</p>
      </div>

      {/* ── GALTON BOARD ── */}
      <div style={S.boardSection}>
        {/* Controls */}
        <div style={S.controls}>
          <label style={S.controlLabel}>
            Bolitas:
            <input type="number" min={10} max={2000} step={10} value={totalBalls}
              onChange={e => setTotalBalls(Math.max(10, Math.min(2000, Number(e.target.value))))}
              disabled={isRunning} style={S.numInput} />
          </label>
          <label style={S.controlLabel}>
            Velocidad:
            <input type="range" min={0.5} max={5} step={0.5} value={speed}
              onChange={e => setSpeed(Number(e.target.value))} style={{ width: 80, accentColor: "#d4a84b" }} />
            <span style={{ color: "#d4a84b", width: 28 }}>{speed}x</span>
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            {!isRunning && !finished && <Btn onClick={handleStart} color="#d4a84b">▶ Iniciar</Btn>}
            {isRunning && <Btn onClick={handlePause} color="#7a9a5a">⏸ Pausar</Btn>}
            {!isRunning && finished && <Btn onClick={handleStart} color="#d4a84b">▶ Volver a jugar</Btn>}
            {finished && !isRunning && <Btn onClick={() => statsRef.current?.scrollIntoView({ behavior: "smooth" })} color="#5a8ab5">📊 Ver análisis</Btn>}
            {(isRunning || finished || dropped > 0) && <Btn onClick={reset} color="#8a5a4a">↺ Reiniciar</Btn>}
            {!isRunning && !finished && dropped > 0 && <Btn onClick={handleResume} color="#7a9a5a">▶ Reanudar</Btn>}
          </div>
        </div>
        {(isRunning || finished || dropped > 0) && (
          <div style={S.progress}>{dropped} / {totalBalls} bolitas{finished && <span style={{ color: "#d4a84b", marginLeft: 10 }}>✓ Completado</span>}</div>
        )}
        <canvas ref={canvasRef} width={420} height={560} style={S.canvas} />
      </div>

      {/* ── STATS SECTION ── */}
      {showStats && stats && (
        <div ref={statsRef} style={S.statsSection}>
          <div style={S.sectionHeader}>
            <h2 style={S.sectionTitle}>📊 Análisis Estadístico</h2>
            <Btn onClick={exportCSV} color="#5a8ab5">⬇️ Exportar CSV</Btn>
          </div>

          {/* Metric cards */}
          <div style={S.metricsGrid}>
            {[
              ["Media (μ)", stats.mu.toFixed(2)],
              ["Mediana", stats.med],
              ["Moda", stats.mo],
              ["Desv. Estándar (σ)", stats.sd.toFixed(2)],
              ["Varianza (σ²)", stats.vari.toFixed(2)],
              ["Rango", stats.rng],
              ["Total Bolitas", stats.n.toLocaleString()],
              ["Columnas usadas", `${buckets.filter(b => b > 0).length}/${NUM_COLS}`],
            ].map(([label, value]) => (
              <div key={label} style={S.metricCard}>
                <div style={S.metricValue}>{value}</div>
                <div style={S.metricLabel}>{label}</div>
              </div>
            ))}
          </div>

          {/* Skewness + Kurtosis */}
          <div style={S.shapeRow}>
            <div style={S.shapeCard}>
              <div style={S.shapeLabel}>Asimetría (Skewness)</div>
              <div style={S.shapeValue}>{stats.skew.toFixed(3)}</div>
              <div style={S.shapeBadge}>{Math.abs(stats.skew) < 0.5 ? "Simétrica ✅" : stats.skew > 0 ? "Sesgo positivo ⚠️" : "Sesgo negativo ⚠️"}</div>
            </div>
            <div style={S.shapeCard}>
              <div style={S.shapeLabel}>Curtosis (exceso)</div>
              <div style={S.shapeValue}>{stats.kurt.toFixed(3)}</div>
              <div style={S.shapeBadge}>{Math.abs(stats.kurt) < 0.5 ? "Mesokúrtica ✅" : stats.kurt > 0 ? "Leptokúrtica ⚠️" : "Platikúrtica ⚠️"}</div>
            </div>
          </div>

          {/* Bar chart */}
          <div style={S.chartBox}>
            <div style={S.chartTitle}>Distribución de frecuencias vs Curva Normal</div>
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={barData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#3a3020" />
                <XAxis dataKey="col" tick={{ fill: "#9a8060", fontSize: 11 }} />
                <YAxis tick={{ fill: "#9a8060", fontSize: 11 }} />
                <Tooltip contentStyle={S.tooltip} />
                <Legend wrapperStyle={{ color: "#9a8060", fontSize: 12 }} />
                <Bar dataKey="frecuencia" name="Datos Observados" fill="#37536d" radius={[2,2,0,0]} />
                <Line type="monotone" dataKey="normal" name="Normal Teórica" stroke="#dc3232" strokeWidth={2.5} dot={false} />
                <ReferenceLine x={stats.mu} stroke="#00a064" strokeWidth={2} strokeDasharray="6 3"
                  label={{ value: `Media: ${stats.mu.toFixed(2)}`, fill: "#00a064", fontSize: 11, position: "top" }} />
                <ReferenceLine x={stats.med} stroke="#b450c8" strokeWidth={2} strokeDasharray="3 3"
                  label={{ value: `Mediana: ${stats.med}`, fill: "#b450c8", fontSize: 11, position: "top", dy: 14 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* CDF chart */}
          <div style={S.chartBox}>
            <div style={S.chartTitle}>Distribución Acumulativa (CDF)</div>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={cdfData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#3a3020" />
                <XAxis dataKey="col" tick={{ fill: "#9a8060", fontSize: 11 }} />
                <YAxis tick={{ fill: "#9a8060", fontSize: 11 }} unit="%" domain={[0, 100]} />
                <Tooltip contentStyle={S.tooltip} />
                <Legend wrapperStyle={{ color: "#9a8060", fontSize: 12 }} />
                <ReferenceLine y={50} stroke="#555" strokeDasharray="4 4" label={{ value: "50%", fill: "#666", fontSize: 10 }} />
                <Line type="monotone" dataKey="observada" name="CDF Observada" stroke="#37536d" strokeWidth={2.5} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="teorica" name="CDF Normal Teórica" stroke="#dc3232" strokeWidth={2} strokeDasharray="5 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Q-Q Plot */}
          <div style={S.chartBox}>
            <div style={S.chartTitle}>Q-Q Plot (Cuantiles Teóricos vs Observados)</div>
            <ResponsiveContainer width="100%" height={240}>
              <ScatterChart margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#3a3020" />
                <XAxis dataKey="teorico" name="Teórico" tick={{ fill: "#9a8060", fontSize: 11 }} label={{ value: "Cuantiles Teóricos", fill: "#9a8060", fontSize: 11, position: "bottom", offset: -2 }} />
                <YAxis dataKey="observado" name="Observado" tick={{ fill: "#9a8060", fontSize: 11 }} label={{ value: "Observados", fill: "#9a8060", fontSize: 11, angle: -90, position: "insideLeft" }} />
                <Tooltip contentStyle={S.tooltip} />
                <Scatter name="Datos" data={qqData} fill="#37536d" opacity={0.7} />
              </ScatterChart>
            </ResponsiveContainer>
            <div style={S.qqNote}>Línea recta = normalidad perfecta. Las curvas en los extremos indican desviación en las colas.</div>
          </div>

          {/* Normality tests */}
          <div style={S.chartBox}>
            <div style={S.chartTitle}>🧪 Pruebas de Normalidad</div>

            {/* Summary table */}
            <div style={S.testTable}>
              <div style={{ ...S.testRow, ...S.testHeader }}>
                <span>Prueba</span><span>Estadístico</span><span>p-value / Crítico</span><span>Resultado</span>
              </div>
              <div style={S.testRow}>
                <span>Shapiro-Wilk</span>
                <span>W = {stats.sw.W.toFixed(4)}</span>
                <span>p = {stats.sw.p.toFixed(4)}</span>
                <span style={{ color: stats.sw.p > ALPHA ? "#7acd7a" : "#cd7a7a" }}>{stats.sw.p > ALPHA ? "Normal ✅" : "No Normal ❌"}</span>
              </div>
              <div style={S.testRow}>
                <span>D'Agostino-Pearson</span>
                <span>{isNaN(stats.dp.K2) ? "N/A" : `K² = ${stats.dp.K2.toFixed(4)}`}</span>
                <span>{isNaN(stats.dp.p) ? "N/A (<20)" : `p = ${stats.dp.p.toFixed(4)}`}</span>
                <span style={{ color: isNaN(stats.dp.p) ? "#9a8060" : stats.dp.p > ALPHA ? "#7acd7a" : "#cd7a7a" }}>
                  {isNaN(stats.dp.p) ? "Insuficientes datos ⚠️" : stats.dp.p > ALPHA ? "Normal ✅" : "No Normal ❌"}
                </span>
              </div>
              <div style={S.testRow}>
                <span>Anderson-Darling</span>
                <span>A² = {stats.ad.A2.toFixed(4)}</span>
                <span>Crítico (5%) = {stats.ad.criticals[2].value}</span>
                <span style={{ color: stats.ad.A2 < stats.ad.criticals[2].value ? "#7acd7a" : "#cd7a7a" }}>
                  {stats.ad.A2 < stats.ad.criticals[2].value ? "Normal ✅" : "No Normal ❌"}
                </span>
              </div>
            </div>

            {/* Detailed explanations */}
            <div style={{ marginTop: 16 }}>
              <TestDetail label="1️⃣ Shapiro-Wilk" desc="Prueba general de normalidad, muy potente con muestras pequeñas y medianas."
                isNormal={stats.sw.p > ALPHA}
                msg={stats.sw.p > ALPHA
                  ? `No se rechaza H₀ (p = ${stats.sw.p.toFixed(4)} > α = ${ALPHA}). Los datos son consistentes con una distribución normal.`
                  : `Se rechaza H₀ (p = ${stats.sw.p.toFixed(4)} ≤ α = ${ALPHA}). Los datos se desvían significativamente de la normalidad.`} />

              <TestDetail label="2️⃣ D'Agostino-Pearson" desc="Combina asimetría y curtosis en una sola decisión. Detecta si el tablero produce la forma correcta."
                isNormal={!isNaN(stats.dp.p) && stats.dp.p > ALPHA}
                isNA={isNaN(stats.dp.p)}
                msg={isNaN(stats.dp.p) ? "Se requieren mínimo 20 muestras." :
                  stats.dp.p > ALPHA
                    ? `No se rechaza H₀ (p = ${stats.dp.p.toFixed(4)} > α = ${ALPHA}). Asimetría y curtosis son consistentes con normalidad.`
                    : `Se rechaza H₀ (p = ${stats.dp.p.toFixed(4)} ≤ α = ${ALPHA}). La forma de la distribución se desvía de la normalidad.`} />

              <TestDetail label="3️⃣ Anderson-Darling" desc="Sensible a las colas. Detecta problemas físicos en los extremos del tablero."
                isNormal={stats.ad.A2 < stats.ad.criticals[2].value}
                msg={stats.ad.A2 < stats.ad.criticals[2].value
                  ? `A² = ${stats.ad.A2.toFixed(4)} < Crítico (5%) = ${stats.ad.criticals[2].value}. No hay desviación en las colas.`
                  : `A² = ${stats.ad.A2.toFixed(4)} ≥ Crítico (5%) = ${stats.ad.criticals[2].value}. Las colas se desvían de la normalidad.`} />
            </div>

            {/* AD detail table */}
            <div style={{ marginTop: 14 }}>
              <div style={{ ...S.testRow, ...S.testHeader, gridTemplateColumns: "1fr 1fr 1fr" }}>
                <span>Nivel de Significancia</span><span>Valor Crítico</span><span>Decisión</span>
              </div>
              {stats.ad.criticals.map(c => (
                <div key={c.level} style={{ ...S.testRow, gridTemplateColumns: "1fr 1fr 1fr" }}>
                  <span>{c.level}</span>
                  <span>{c.value}</span>
                  <span style={{ color: stats.ad.A2 > c.value ? "#cd7a7a" : "#7acd7a" }}>{stats.ad.A2 > c.value ? "Se rechaza H₀ ❌" : "No se rechaza H₀ ✅"}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Frequency table */}
          <div style={S.chartBox}>
            <div style={S.chartTitle}>📋 Tabla de Frecuencias</div>
            <div style={S.freqTable}>
              <div style={{ ...S.freqRow, ...S.freqHeader }}>
                <span>Columna</span><span>Frecuencia</span><span>Porcentaje</span><span>Freq. Acumulada</span><span>Porc. Acumulado</span>
              </div>
              {(() => {
                let cum = 0;
                return buckets.map((c, i) => {
                  cum += c;
                  return (
                    <div key={i} style={S.freqRow}>
                      <span>{i + 1}</span>
                      <span>{c}</span>
                      <span>{(c / stats.n * 100).toFixed(1)}%</span>
                      <span>{cum}</span>
                      <span>{(cum / stats.n * 100).toFixed(1)}%</span>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <div style={S.footer}>
        <p>Tablero de Galton — Demostración de la Distribución Normal</p>
        <p style={{ color: "#5a4a3a" }}>También conocido como Quincunx · Bean Machine</p>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUB-COMPONENTS
// ═══════════════════════════════════════════════════════════════
function Btn({ onClick, color, children }) {
  return (
    <button onClick={onClick} style={{
      padding: "5px 14px", borderRadius: 6, border: "none", background: color,
      color: "#fff", fontSize: "0.75rem", cursor: "pointer", fontFamily: "Georgia, serif",
      letterSpacing: "0.04em", boxShadow: "0 2px 6px rgba(0,0,0,0.3)", whiteSpace: "nowrap",
    }}>{children}</button>
  );
}

function TestDetail({ label, desc, isNormal, isNA, msg }) {
  const bg = isNA ? "#2a2418" : isNormal ? "rgba(100,160,100,0.12)" : "rgba(180,100,80,0.15)";
  const border = isNA ? "#4a4030" : isNormal ? "rgba(100,180,100,0.3)" : "rgba(200,100,80,0.3)";
  return (
    <div style={{ background: bg, border: `1px solid ${border}`, borderRadius: 8, padding: "10px 14px", marginBottom: 8 }}>
      <div style={{ color: "#d4a84b", fontSize: "0.78rem", fontWeight: "bold", marginBottom: 2 }}>{label}</div>
      <div style={{ color: "#7a6a50", fontSize: "0.7rem", marginBottom: 4 }}>{desc}</div>
      <div style={{ color: "#c8b888", fontSize: "0.72rem" }}>{msg}</div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════════════
const styles = {
  root: { minHeight: "100vh", background: "linear-gradient(160deg, #1a1208 0%, #0f0c06 100%)", color: "#e8d5b0", fontFamily: "Georgia, serif", padding: "0 16px 40px" },
  header: { textAlign: "center", padding: "28px 0 12px" },
  title: { fontSize: "1.8rem", fontWeight: 400, letterSpacing: "0.14em", textTransform: "uppercase", color: "#d4a84b", margin: 0, textShadow: "0 2px 8px rgba(0,0,0,0.5)" },
  subtitle: { fontSize: "0.75rem", color: "#7a6a50", margin: "4px 0 0", letterSpacing: "0.1em" },
  boardSection: { display: "flex", flexDirection: "column", alignItems: "center" },
  controls: { display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "center", marginBottom: 8 },
  controlLabel: { fontSize: "0.72rem", color: "#9a8060", display: "flex", alignItems: "center", gap: 6 },
  numInput: { width: 60, padding: "3px 5px", borderRadius: 5, border: "1px solid #5a4a2a", background: "#2a1f10", color: "#e8d5b0", fontSize: "0.78rem", textAlign: "center" },
  progress: { fontSize: "0.7rem", color: "#7a6a4a", marginBottom: 6, textAlign: "center" },
  canvas: { borderRadius: 10, boxShadow: "0 8px 32px rgba(0,0,0,0.6)", maxWidth: "100%" },

  statsSection: { maxWidth: 860, width: "100%", margin: "32px auto 0", paddingTop: 10 },
  sectionHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  sectionTitle: { fontSize: "1.2rem", color: "#d4a84b", margin: 0, fontWeight: 400, letterSpacing: "0.06em" },

  metricsGrid: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 12 },
  metricCard: { background: "#1e1610", border: "1px solid #3a2e1e", borderRadius: 8, padding: "10px 8px", textAlign: "center" },
  metricValue: { fontSize: "1.15rem", color: "#d4a84b", fontWeight: "bold" },
  metricLabel: { fontSize: "0.62rem", color: "#7a6a50", marginTop: 2, textTransform: "uppercase", letterSpacing: "0.06em" },

  shapeRow: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 },
  shapeCard: { background: "#1e1610", border: "1px solid #3a2e1e", borderRadius: 8, padding: "10px 12px" },
  shapeLabel: { fontSize: "0.65rem", color: "#7a6a50", textTransform: "uppercase", letterSpacing: "0.06em" },
  shapeValue: { fontSize: "1.1rem", color: "#d4a84b", fontWeight: "bold", margin: "3px 0" },
  shapeBadge: { fontSize: "0.68rem", color: "#9a8060" },

  chartBox: { background: "#1e1610", border: "1px solid #3a2e1e", borderRadius: 10, padding: "14px 12px", marginBottom: 14 },
  chartTitle: { fontSize: "0.78rem", color: "#d4a84b", marginBottom: 10, letterSpacing: "0.04em" },
  tooltip: { background: "#2a1f10", border: "1px solid #5a4a2a", borderRadius: 6, color: "#e8d5b0", fontSize: "0.7rem" },
  qqNote: { fontSize: "0.65rem", color: "#5a4a3a", textAlign: "center", marginTop: 6 },

  testTable: { marginBottom: 4 },
  testHeader: { background: "#2a2010", color: "#9a8060", fontWeight: "bold" },
  testRow: { display: "grid", gridTemplateColumns: "1.4fr 1fr 1.2fr 1fr", gap: 4, padding: "6px 10px", borderBottom: "1px solid #2a2418", fontSize: "0.68rem", color: "#c8b888", alignItems: "center" },

  freqTable: { maxHeight: 260, overflowY: "auto" },
  freqHeader: { background: "#2a2010", color: "#9a8060", fontWeight: "bold", position: "sticky", top: 0, zIndex: 1 },
  freqRow: { display: "grid", gridTemplateColumns: "repeat(5, 1fr)", padding: "5px 10px", borderBottom: "1px solid #2a2418", fontSize: "0.68rem", color: "#c8b888", textAlign: "center" },

  footer: { textAlign: "center", marginTop: 40, color: "#5a4a3a", fontSize: "0.7rem" },
};
