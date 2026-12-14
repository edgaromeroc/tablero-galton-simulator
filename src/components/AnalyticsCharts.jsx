import { useState, useMemo } from "react";
import { GlassCard } from "./LiquidGlass.jsx";

function fmt(v, digits = 2) {
  return Number.isFinite(v) ? v.toFixed(digits) : "—";
}

/**
 * 1. Distribution Chart: Observed Histogram + Exact Binomial(R, p) PMF +
 *    Smooth Theoretical Normal Curve + Real Numeric Mean/Theoretical Reference Lines.
 */
export function DistributionChart({ analysis }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const W = 680;
  const H = 290;
  const pad = { top: 28, right: 20, bottom: 38, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { binRows, smoothCurves, rows, mu, theoretical } = analysis;

  const maxY = useMemo(() => {
    let m = 1;
    for (const r of binRows) {
      m = Math.max(m, r.count, r.expectedBinom, r.expectedNormalTheo);
    }
    for (const c of smoothCurves) {
      m = Math.max(m, c.normalTheo);
    }
    return m * 1.14;
  }, [binRows, smoothCurves]);

  const xMin = -0.6;
  const xMax = rows + 0.6;
  const sx = (x) => pad.left + ((x - xMin) / (xMax - xMin)) * plotW;
  const sy = (y) => pad.top + plotH - (y / maxY) * plotH;

  // Build smooth SVG path for theoretical normal PDF
  const normalPath = useMemo(() => {
    if (!smoothCurves.length) return "";
    return smoothCurves
      .map((pt, i) => `${i === 0 ? "M" : "L"}${sx(pt.x).toFixed(2)},${sy(pt.normalTheo).toFixed(2)}`)
      .join(" ");
  }, [smoothCurves, maxY, rows]);

  // Build exact Binomial PMF connecting path
  const binomPath = useMemo(() => {
    return binRows
      .map((r, i) => `${i === 0 ? "M" : "L"}${sx(r.k).toFixed(2)},${sy(r.expectedBinom).toFixed(2)}`)
      .join(" ");
  }, [binRows, maxY, rows]);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * maxY);
  const barWidth = Math.max(8, Math.min(34, (plotW / (rows + 1.2)) * 0.68));
  const activeRow = hoverIdx !== null ? binRows[hoverIdx] : null;

  return (
    <GlassCard className="chart-card">
      <div className="chart-card-header">
        <div>
          <h3 className="chart-title">Distribución Observada vs Modelos Teóricos</h3>
          <p className="chart-subtitle">
            Histograma de frecuencias comparado con Binomial({rows}, {analysis.p.toFixed(2)}) y aproximación Normal
          </p>
        </div>
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: "var(--chart-bar-top)" }} />
            Observado
          </span>
          <span className="legend-item">
            <span className="legend-line" style={{ background: "var(--chart-binom)" }} />
            Binomial exacta
          </span>
          <span className="legend-item">
            <span className="legend-line" style={{ background: "var(--chart-normal)" }} />
            Normal N(μ₀, σ₀)
          </span>
        </div>
      </div>

      <div className="chart-svg-wrap" onMouseLeave={() => setHoverIdx(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
          <defs>
            <linearGradient id="galtonBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-bar-top)" stopOpacity="0.92" />
              <stop offset="100%" stopColor="var(--chart-bar-bottom)" stopOpacity="0.55" />
            </linearGradient>
            <linearGradient id="galtonBarGradHover" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-cyan)" stopOpacity="1" />
              <stop offset="100%" stopColor="var(--accent-blue)" stopOpacity="0.82" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines */}
          {yTicks.map((val, i) => {
            const y = sy(val);
            return (
              <g key={i}>
                <line x1={pad.left} x2={W - pad.right} y1={y} y2={y} stroke="var(--chart-grid)" strokeWidth="1" />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--chart-axis)"
                  fontSize="11"
                  className="tabular"
                >
                  {Math.round(val)}
                </text>
              </g>
            );
          })}

          {/* Theoretical mean reference line (true numeric position!) */}
          <line
            x1={sx(theoretical.mean)}
            x2={sx(theoretical.mean)}
            y1={pad.top - 4}
            y2={pad.top + plotH}
            stroke="var(--chart-binom)"
            strokeWidth="1.4"
            strokeDasharray="4 4"
            opacity="0.7"
          />

          {/* Observed mean reference line (true numeric position!) */}
          <line
            x1={sx(mu)}
            x2={sx(mu)}
            y1={pad.top - 6}
            y2={pad.top + plotH}
            stroke="var(--accent-green)"
            strokeWidth="1.8"
            strokeDasharray="6 3"
          />
          <text
            x={sx(mu)}
            y={pad.top - 11}
            textAnchor="middle"
            fill="var(--accent-green)"
            fontSize="11"
            fontWeight="600"
            className="tabular"
          >
            x̄ = {fmt(mu, 2)}
          </text>

          {/* Histogram bars */}
          {binRows.map((r, i) => {
            const cx = sx(r.k);
            const y = sy(r.count);
            const h = Math.max(0, pad.top + plotH - y);
            const isHover = hoverIdx === i;
            return (
              <g key={r.k} onMouseEnter={() => setHoverIdx(i)} style={{ cursor: "pointer" }}>
                {/* Invisible wider hit column for effortless hover */}
                <rect
                  x={cx - (plotW / (rows + 1.2)) * 0.5}
                  y={pad.top}
                  width={plotW / (rows + 1.2)}
                  height={plotH}
                  fill="transparent"
                />
                <rect
                  x={cx - barWidth * 0.5}
                  y={y}
                  width={barWidth}
                  height={h}
                  rx={Math.min(6, barWidth * 0.28)}
                  fill={isHover ? "url(#galtonBarGradHover)" : "url(#galtonBarGrad)"}
                  style={{ transition: "all 0.22s cubic-bezier(0.22, 1, 0.36, 1)" }}
                />
                {/* X-axis bin label */}
                <text
                  x={cx}
                  y={H - 14}
                  textAnchor="middle"
                  fill={isHover ? "var(--text-primary)" : "var(--chart-axis)"}
                  fontSize="11"
                  fontWeight={isHover ? "600" : "400"}
                  className="tabular"
                >
                  {r.k}
                </text>
              </g>
            );
          })}

          {/* Smooth theoretical Normal curve */}
          <path
            d={normalPath}
            fill="none"
            stroke="var(--chart-normal)"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.92"
            style={{ pointerEvents: "none" }}
          />

          {/* Exact Binomial PMF curve & circular markers */}
          <path
            d={binomPath}
            fill="none"
            stroke="var(--chart-binom)"
            strokeWidth="2"
            strokeDasharray="5 4"
            opacity="0.88"
            style={{ pointerEvents: "none" }}
          />
          {binRows.map((r, i) => (
            <circle
              key={r.k}
              cx={sx(r.k)}
              cy={sy(r.expectedBinom)}
              r={hoverIdx === i ? 4.8 : 3.2}
              fill="var(--chart-binom)"
              stroke="var(--bg-canvas)"
              strokeWidth="1.5"
              style={{ pointerEvents: "none", transition: "r 0.16s ease" }}
            />
          ))}

          {/* X-axis caption */}
          <text
            x={pad.left + plotW * 0.5}
            y={H - 1}
            textAnchor="middle"
            fill="var(--text-tertiary)"
            fontSize="10.5"
          >
            Canal k (número de desvíos a la derecha)
          </text>
        </svg>

        {activeRow && (
          <div
            className="chart-tooltip tabular"
            style={{
              left: `${Math.min(72, Math.max(6, ((sx(activeRow.k) / W) * 100) - 10))}%`,
              top: 10,
            }}
          >
            <div className="chart-tooltip-title">Canal k = {activeRow.k}</div>
            <div className="chart-tooltip-row">
              <span>Observado</span>
              <strong>
                {activeRow.count} ({fmt(activeRow.pct, 1)}%)
              </strong>
            </div>
            <div className="chart-tooltip-row">
              <span>Binomial exacta</span>
              <strong>
                {fmt(activeRow.expectedBinom, 1)} ({fmt(activeRow.expectedBinomPct, 1)}%)
              </strong>
            </div>
            <div className="chart-tooltip-row">
              <span>Normal (corr. cont.)</span>
              <strong>{fmt(activeRow.expectedNormalTheo, 1)}</strong>
            </div>
            <div className="chart-tooltip-row">
              <span>Residuo (O − E)</span>
              <strong style={{ color: Math.abs(activeRow.stdResidual) > 2 ? "var(--accent-amber)" : "var(--text-primary)" }}>
                {activeRow.residual >= 0 ? "+" : ""}
                {fmt(activeRow.residual, 1)}
              </strong>
            </div>
          </div>
        )}
      </div>
    </GlassCard>
  );
}

/**
 * 2. Empirical CDF Step Function vs Exact Binomial CDF vs Continuity-Corrected Normal CDF.
 * Fixes the half-bin continuity correction shift from the original implementation.
 */
export function CdfChart({ analysis }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const W = 680;
  const H = 290;
  const pad = { top: 24, right: 20, bottom: 38, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { binRows, rows } = analysis;
  const sx = (k) => pad.left + (k / Math.max(1, rows)) * plotW;
  const sy = (pct) => pad.top + plotH - (pct / 100) * plotH;

  // Step-after path for true discrete Empirical CDF
  const stepPath = useMemo(() => {
    if (!binRows.length) return "";
    let d = `M${sx(0).toFixed(2)},${sy(binRows[0].obsCdf).toFixed(2)}`;
    for (let i = 1; i < binRows.length; i++) {
      d += ` H${sx(i).toFixed(2)} V${sy(binRows[i].obsCdf).toFixed(2)}`;
    }
    return d;
  }, [binRows, rows]);

  const binomCdfPath = useMemo(() => {
    return binRows
      .map((r, i) => `${i === 0 ? "M" : "L"}${sx(r.k).toFixed(2)},${sy(r.binomCdf).toFixed(2)}`)
      .join(" ");
  }, [binRows, rows]);

  const normalCdfPath = useMemo(() => {
    return binRows
      .map((r, i) => `${i === 0 ? "M" : "L"}${sx(r.k).toFixed(2)},${sy(r.normalCdfTheo).toFixed(2)}`)
      .join(" ");
  }, [binRows, rows]);

  const activeRow = hoverIdx !== null ? binRows[hoverIdx] : null;

  return (
    <GlassCard className="chart-card">
      <div className="chart-card-header">
        <div>
          <h3 className="chart-title">Distribución Acumulativa (CDF)</h3>
          <p className="chart-subtitle">
            Función escalonada empírica frente a Binomial y Normal con corrección de continuidad Φ((k + 0.5 − μ₀)/σ₀)
          </p>
        </div>
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-line" style={{ background: "var(--accent-blue)" }} />
            Empírica
          </span>
          <span className="legend-item">
            <span className="legend-line" style={{ background: "var(--chart-binom)" }} />
            Binomial
          </span>
          <span className="legend-item">
            <span className="legend-line" style={{ background: "var(--chart-normal)" }} />
            Normal (k + 0.5)
          </span>
        </div>
      </div>

      <div className="chart-svg-wrap" onMouseLeave={() => setHoverIdx(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
          {[0, 25, 50, 75, 100].map((v) => {
            const y = sy(v);
            return (
              <g key={v}>
                <line
                  x1={pad.left}
                  x2={W - pad.right}
                  y1={y}
                  y2={y}
                  stroke={v === 50 ? "var(--glass-border-strong)" : "var(--chart-grid)"}
                  strokeDasharray={v === 50 ? "4 4" : undefined}
                  strokeWidth="1"
                />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" fill="var(--chart-axis)" fontSize="11" className="tabular">
                  {v}%
                </text>
              </g>
            );
          })}

          {/* Continuity-corrected Normal CDF */}
          <path d={normalCdfPath} fill="none" stroke="var(--chart-normal)" strokeWidth="2" strokeDasharray="5 3" opacity="0.9" />

          {/* Exact Binomial CDF */}
          <path d={binomCdfPath} fill="none" stroke="var(--chart-binom)" strokeWidth="2" opacity="0.88" />

          {/* Empirical step-function CDF */}
          <path d={stepPath} fill="none" stroke="var(--accent-blue)" strokeWidth="2.5" strokeLinejoin="round" />

          {/* Interactive hit points */}
          {binRows.map((r, i) => {
            const cx = sx(r.k);
            const isHover = hoverIdx === i;
            return (
              <g key={r.k} onMouseEnter={() => setHoverIdx(i)} style={{ cursor: "pointer" }}>
                <rect
                  x={cx - plotW / Math.max(2, rows * 2)}
                  y={pad.top}
                  width={plotW / Math.max(1, rows)}
                  height={plotH}
                  fill="transparent"
                />
                {isHover && (
                  <line
                    x1={cx}
                    x2={cx}
                    y1={pad.top}
                    y2={pad.top + plotH}
                    stroke="var(--glass-border-strong)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={cx}
                  cy={sy(r.obsCdf)}
                  r={isHover ? 5 : 3}
                  fill="var(--accent-blue)"
                  stroke="var(--bg-canvas)"
                  strokeWidth="1.5"
                />
                <text
                  x={cx}
                  y={H - 14}
                  textAnchor="middle"
                  fill={isHover ? "var(--text-primary)" : "var(--chart-axis)"}
                  fontSize="11"
                  className="tabular"
                >
                  {r.k}
                </text>
              </g>
            );
          })}

          <text x={pad.left + plotW * 0.5} y={H - 1} textAnchor="middle" fill="var(--text-tertiary)" fontSize="10.5">
            Canal k (probabilidad acumulada P(X ≤ k))
          </text>
        </svg>

        {activeRow && (
          <div
            className="chart-tooltip tabular"
            style={{
              left: `${Math.min(68, Math.max(8, (sx(activeRow.k) / W) * 100 - 14))}%`,
              top: 12,
            }}
          >
            <div className="chart-tooltip-title">P(X ≤ {activeRow.k})</div>
            <div className="chart-tooltip-row">
              <span>Empírica</span>
              <strong>{fmt(activeRow.obsCdf, 2)}%</strong>
            </div>
            <div className="chart-tooltip-row">
              <span>Binomial exacta</span>
              <strong>{fmt(activeRow.binomCdf, 2)}%</strong>
            </div>
            <div className="chart-tooltip-row">
              <span>Normal (corr. +0.5)</span>
              <strong>{fmt(activeRow.normalCdfTheo, 2)}%</strong>
            </div>
          </div>
        )}
      </div>
    </GlassCard>
  );
}

/**
 * 3. Precision Q-Q Plot with exact floating-point theoretical quantiles,
 *    45-degree identity line, and 95% pointwise normal confidence envelope.
 */
export function QqPlotChart({ analysis }) {
  const [hoverPt, setHoverPt] = useState(null);

  const W = 680;
  const H = 290;
  const pad = { top: 22, right: 24, bottom: 40, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { qqPoints, rows } = analysis;

  const { domMin, domMax } = useMemo(() => {
    if (!qqPoints.length) return { domMin: 0, domMax: rows };
    let lo = 0;
    let hi = rows;
    for (const pt of qqPoints) {
      lo = Math.min(lo, pt.theoretical, pt.observed);
      hi = Math.max(hi, pt.theoretical, pt.observed);
    }
    const margin = Math.max(0.5, (hi - lo) * 0.08);
    return { domMin: lo - margin, domMax: hi + margin };
  }, [qqPoints, rows]);

  const sx = (v) => pad.left + ((v - domMin) / Math.max(1e-6, domMax - domMin)) * plotW;
  const sy = (v) => pad.top + plotH - ((v - domMin) / Math.max(1e-6, domMax - domMin)) * plotH;

  // 95% confidence envelope polygon
  const bandPath = useMemo(() => {
    if (qqPoints.length < 2) return "";
    const upper = qqPoints
      .map((pt, i) => `${i === 0 ? "M" : "L"}${sx(pt.theoretical).toFixed(2)},${sy(Math.min(domMax, pt.ciHigh)).toFixed(2)}`)
      .join(" ");
    const lower = [...qqPoints]
      .reverse()
      .map((pt) => `L${sx(pt.theoretical).toFixed(2)},${sy(Math.max(domMin, pt.ciLow)).toFixed(2)}`)
      .join(" ");
    return `${upper} ${lower} Z`;
  }, [qqPoints, domMin, domMax]);

  const ticks = useMemo(() => {
    const out = [];
    const step = Math.max(1, Math.ceil((domMax - domMin) / 6));
    const start = Math.ceil(domMin);
    for (let v = start; v <= Math.floor(domMax); v += step) out.push(v);
    return out;
  }, [domMin, domMax]);

  return (
    <GlassCard className="chart-card">
      <div className="chart-card-header">
        <div>
          <h3 className="chart-title">Gráfico Q-Q Normal (con Banda IC 95%)</h3>
          <p className="chart-subtitle">
            Cuantiles teóricos continuos exactos frente a observaciones discretas — los escalones horizontales reflejan los canales enteros
          </p>
        </div>
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: "var(--accent-blue)", borderRadius: "50%" }} />
            Cuantiles
          </span>
          <span className="legend-item">
            <span className="legend-line" style={{ background: "var(--chart-normal)" }} />
            Recta y = x
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: "var(--chart-band)", border: "1px solid var(--accent-blue)" }} />
            Banda 95%
          </span>
        </div>
      </div>

      <div className="chart-svg-wrap" onMouseLeave={() => setHoverPt(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
          {/* Grid */}
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.left} x2={W - pad.right} y1={sy(v)} y2={sy(v)} stroke="var(--chart-grid)" strokeWidth="1" />
              <line x1={sx(v)} x2={sx(v)} y1={pad.top} y2={pad.top + plotH} stroke="var(--chart-grid)" strokeWidth="1" />
              <text x={pad.left - 8} y={sy(v) + 4} textAnchor="end" fill="var(--chart-axis)" fontSize="11" className="tabular">
                {v}
              </text>
              <text x={sx(v)} y={H - 16} textAnchor="middle" fill="var(--chart-axis)" fontSize="11" className="tabular">
                {v}
              </text>
            </g>
          ))}

          {/* 95% Confidence envelope */}
          {bandPath && <path d={bandPath} fill="var(--chart-band)" />}

          {/* Exact 45° reference line y = x */}
          <line
            x1={sx(domMin)}
            y1={sy(domMin)}
            x2={sx(domMax)}
            y2={sy(domMax)}
            stroke="var(--chart-normal)"
            strokeWidth="1.8"
            strokeDasharray="6 4"
          />

          {/* Scatter points */}
          {qqPoints.map((pt, i) => {
            const isHover = hoverPt === pt;
            return (
              <circle
                key={i}
                cx={sx(pt.theoretical)}
                cy={sy(pt.observed)}
                r={isHover ? 5.5 : 3.2}
                fill={isHover ? "var(--accent-cyan)" : "var(--accent-blue)"}
                opacity={isHover ? 1 : 0.78}
                stroke={isHover ? "#ffffff" : "none"}
                strokeWidth="1.5"
                style={{ cursor: "pointer", transition: "r 0.14s ease" }}
                onMouseEnter={() => setHoverPt(pt)}
              />
            );
          })}

          <text x={pad.left + plotW * 0.5} y={H - 2} textAnchor="middle" fill="var(--text-tertiary)" fontSize="10.5">
            Cuantiles teóricos normales (μ + σ·z)
          </text>
          <text
            x={14}
            y={pad.top + plotH * 0.5}
            textAnchor="middle"
            fill="var(--text-tertiary)"
            fontSize="10.5"
            transform={`rotate(-90 14 ${pad.top + plotH * 0.5})`}
          >
            Observados
          </text>
        </svg>

        {hoverPt && (
          <div
            className="chart-tooltip tabular"
            style={{
              left: `${Math.min(70, Math.max(8, (sx(hoverPt.theoretical) / W) * 100 - 12))}%`,
              top: 12,
            }}
          >
            <div className="chart-tooltip-title">Cuantil Normal (z = {fmt(hoverPt.z, 2)})</div>
            <div className="chart-tooltip-row">
              <span>Teórico</span>
              <strong>{fmt(hoverPt.theoretical, 3)}</strong>
            </div>
            <div className="chart-tooltip-row">
              <span>Observado</span>
              <strong>{hoverPt.observed}</strong>
            </div>
            <div className="chart-tooltip-row">
              <span>IC 95%</span>
              <strong>
                [{fmt(hoverPt.ciLow, 2)}, {fmt(hoverPt.ciHigh, 2)}]
              </strong>
            </div>
          </div>
        )}
      </div>
    </GlassCard>
  );
}
