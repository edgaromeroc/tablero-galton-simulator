import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  Sparkles,
} from "lucide-react";
import { GlassCard } from "./LiquidGlass.jsx";
import { DEFAULT_ALPHA } from "../math/statistics.js";

function fmt(v, digits = 4) {
  return Number.isFinite(v) ? v.toFixed(digits) : "—";
}

function fmtP(p) {
  if (!Number.isFinite(p)) return "—";
  if (p === 0) return "< 1.00e-16";
  if (p < 0.0001) return p.toExponential(2);
  return p.toFixed(4);
}

function StatusBadge({ state, label }) {
  const Icon =
    state === "pass"
      ? CheckCircle2
      : state === "warn"
      ? AlertTriangle
      : state === "info"
      ? Info
      : XCircle;
  return (
    <span className={`status-pill ${state}`}>
      <Icon size={13} strokeWidth={2.1} />
      {label}
    </span>
  );
}

export function StatisticalTestsPanel({ analysis }) {
  const { gof, sw, dp, ad, swContinuous, adContinuous, discretizationNotice, rows, p, n } = analysis;
  const alpha = DEFAULT_ALPHA;

  const chi2Pass = gof.valid && gof.pChi2 > alpha;
  const gPass = gof.valid && gof.pG > alpha;
  const swPass = sw.valid && sw.p > alpha;
  const dpPass = dp.valid && dp.p > alpha;
  const adCrit5 = ad.criticals[2].value; // 0.752 (Stephens 1986)
  const adPass = ad.valid && ad.A2 < adCrit5;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Scientific transparency callout about discrete Binomial vs continuous Normal */}
      <div className="callout-banner">
        <Info size={18} strokeWidth={1.9} />
        <div>
          <strong style={{ fontWeight: 600 }}>
            Rigor estadístico: Binomial({rows}, {p.toFixed(2)}) vs Normal continua.
          </strong>{" "}
          Un tablero de Galton con {rows} filas genera una variable{" "}
          <strong>discreta</strong> en {rows + 1} canales enteros. La prueba primaria para validar
          el tablero es <strong>Pearson χ² / G-Test contra la Binomial exacta</strong>.{" "}
          {discretizationNotice && (
            <>
              Con N = {n.toLocaleString()} bolitas ({(analysis.tieRatio * 100).toFixed(1)}% de empates
              enteros), las pruebas continuas exactas (Shapiro-Wilk y Anderson-Darling) detectan la
              cuantización discreta incluso en un tablero perfecto; por eso también mostramos su
              referencia con corrección de continuidad (±0.5) y D’Agostino-Pearson sobre momentos.
            </>
          )}
        </div>
      </div>

      {/* Primary Exact Discrete Goodness-of-Fit Cards */}
      <div className="tests-grid">
        <GlassCard className="test-card">
          <div className="test-card-head">
            <div>
              <div className="test-card-title">Pearson χ² — Bondad de Ajuste Binomial</div>
              <p className="test-card-desc">
                Prueba exacta principal frente a Binomial({rows}, {p.toFixed(2)}) con agrupación
                automática de colas (regla de Cochran, E ≥ 5).
              </p>
            </div>
            {gof.valid ? (
              <StatusBadge
                state={chi2Pass ? "pass" : "fail"}
                label={chi2Pass ? "Ajuste óptimo" : "Desviación"}
              />
            ) : (
              <StatusBadge state="warn" label="Muestra pequeña" />
            )}
          </div>

          <div className="test-stats-strip tabular">
            <div className="test-kv">
              <span>Estadístico χ²</span>
              <span>{gof.valid ? fmt(gof.chi2, 4) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>Grados de libertad</span>
              <span>{gof.valid ? `df = ${gof.df}` : "—"}</span>
            </div>
            <div className="test-kv">
              <span>p-value exacto</span>
              <span>{gof.valid ? fmtP(gof.pChi2) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>Categorías (E ≥ 5)</span>
              <span>{gof.valid ? `${gof.pooledBins} / ${gof.totalBins}` : "—"}</span>
            </div>
          </div>

          <p className="test-card-desc">
            {!gof.valid
              ? gof.note
              : chi2Pass
              ? `No se rechaza H₀ (p = ${fmtP(gof.pChi2)} > α = ${alpha}). Las frecuencias observadas coinciden fielmente con la distribución teórica Binomial(${rows}, ${p.toFixed(2)}).`
              : `Se rechaza H₀ (p = ${fmtP(gof.pChi2)} ≤ α = ${alpha}). Existe desviación estadísticamente significativa respecto a Binomial(${rows}, ${p.toFixed(2)}).`}
          </p>
        </GlassCard>

        <GlassCard className="test-card">
          <div className="test-card-head">
            <div>
              <div className="test-card-title">G-Test y Convergencia Empírica</div>
              <p className="test-card-desc">
                Prueba de razón de verosimilitud (G = 2·Σ O·ln(O/E)) y distancia de variación total
                (TVD) hacia la Binomial exacta.
              </p>
            </div>
            {gof.valid ? (
              <StatusBadge
                state={gPass ? "pass" : "fail"}
                label={gPass ? "Consistente" : "Desviación"}
              />
            ) : (
              <StatusBadge state="warn" label="Muestra pequeña" />
            )}
          </div>

          <div className="test-stats-strip tabular">
            <div className="test-kv">
              <span>Estadístico G</span>
              <span>{gof.valid ? fmt(gof.gStat, 4) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>p-value (G-Test)</span>
              <span>{gof.valid ? fmtP(gof.pG) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>TVD</span>
              <span>{Number.isFinite(gof.tvd) ? `${(gof.tvd * 100).toFixed(2)}%` : "—"}</span>
            </div>
            <div className="test-kv">
              <span>Error máx. De Moivre</span>
              <span>{(analysis.theoretical.maxNormalCdfError * 100).toFixed(2)}%</span>
            </div>
          </div>

          <p className="test-card-desc">
            El índice de convergencia empírica alcanza{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {analysis.convergencePct.toFixed(1)}%
            </strong>{" "}
            (1 − TVD). El error teórico máximo de aproximar Binomial({rows}, {p.toFixed(2)}) con una
            Normal continua es {(analysis.theoretical.maxNormalCdfError * 100).toFixed(2)}%.
          </p>
        </GlassCard>
      </div>

      {/* SciPy-Verified Normality Test Suite */}
      <div className="tests-grid">
        {/* D'Agostino-Pearson */}
        <GlassCard className="test-card">
          <div className="test-card-head">
            <div>
              <div className="test-card-title">D’Agostino-Pearson Omnibus K²</div>
              <p className="test-card-desc">
                Transformación exacta Johnson Sᵤ (asimetría) + Anscombe-Glynn (curtosis). Evalúa la
                forma global de campana sin penalizar empates discretos.
              </p>
            </div>
            {!dp.valid ? (
              <StatusBadge state="warn" label="N < 20" />
            ) : (
              <StatusBadge
                state={dpPass ? "pass" : "fail"}
                label={dpPass ? "Forma Normal" : "No Normal"}
              />
            )}
          </div>

          <div className="test-stats-strip tabular">
            <div className="test-kv">
              <span>K² (df = 2)</span>
              <span>{dp.valid ? fmt(dp.K2, 4) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>p-value</span>
              <span>{dp.valid ? fmtP(dp.p) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>Z₁ (Asimetría)</span>
              <span>{dp.valid ? fmt(dp.zSkew, 3) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>Z₂ (Curtosis)</span>
              <span>{dp.valid ? fmt(dp.zKurt, 3) : "—"}</span>
            </div>
          </div>

          <p className="test-card-desc">
            {!dp.valid
              ? dp.note
              : dpPass
              ? `No se rechaza H₀ (p = ${fmtP(dp.p)} > ${alpha}). La asimetría y curtosis son estadísticamente compatibles con una campana gaussiana.`
              : `Se rechaza H₀ (p = ${fmtP(dp.p)} ≤ ${alpha}). ${
                  Math.abs(p - 0.5) > 0.05
                    ? `Con p = ${p.toFixed(2)} ≠ 0.50 el sesgo esperado es γ₁ = ${analysis.theoretical.skewness.toFixed(3)}.`
                    : `La curtosis teórica exacta de Binomial(${rows}, 0.5) es ${analysis.theoretical.excessKurtosis.toFixed(3)} (ligeramente platicúrtica con N grande).`
                }`}
          </p>
        </GlassCard>

        {/* Shapiro-Wilk AS R94 */}
        <GlassCard className="test-card">
          <div className="test-card-head">
            <div>
              <div className="test-card-title">Shapiro-Wilk (Royston AS R94)</div>
              <p className="test-card-desc">
                Algoritmo completo de Royston (1995) idéntico a SciPy/R, con pesos polinomiales
                exactos aₙ y aₙ₋₁.
              </p>
            </div>
            {!sw.valid ? (
              <StatusBadge state="warn" label="No aplicable" />
            ) : swPass ? (
              <StatusBadge state="pass" label="Normal" />
            ) : discretizationNotice && swContinuous.valid && swContinuous.p > alpha ? (
              <StatusBadge state="info" label="Empates discretos" />
            ) : (
              <StatusBadge state="fail" label="No Normal" />
            )}
          </div>

          <div className="test-stats-strip tabular">
            <div className="test-kv">
              <span>W (datos enteros)</span>
              <span>{sw.valid ? fmt(sw.W, 5) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>p-value (enteros)</span>
              <span>{sw.valid ? fmtP(sw.p) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>W (corr. ±0.5)</span>
              <span>{swContinuous.valid ? fmt(swContinuous.W, 5) : "—"}</span>
            </div>
            <div className="test-kv">
              <span>p-value (corr. ±0.5)</span>
              <span>{swContinuous.valid ? fmtP(swContinuous.p) : "—"}</span>
            </div>
          </div>

          <p className="test-card-desc">
            {!sw.valid
              ? sw.note
              : swPass
              ? `No se rechaza H₀ (W = ${fmt(sw.W, 4)}, p = ${fmtP(sw.p)}).`
              : discretizationNotice && swContinuous.valid && swContinuous.p > alpha
              ? `En datos enteros rechaza por empates (p = ${fmtP(sw.p)}), pero al aplicar corrección de continuidad uniforme (±0.5) confirma normalidad (W = ${fmt(swContinuous.W, 4)}, p = ${fmtP(swContinuous.p)}).`
              : `Se rechaza H₀ (W = ${fmt(sw.W, 4)}, p = ${fmtP(sw.p)} ≤ ${alpha}).`}
          </p>
        </GlassCard>
      </div>

      {/* Anderson-Darling with Stephens 1986 Critical Table */}
      <GlassCard className="test-card">
        <div className="test-card-head">
          <div>
            <div className="test-card-title">Anderson-Darling (Stephens 1986 — Caso 3)</div>
            <p className="test-card-desc">
              Estadístico ajustado A²* = A²·(1 + 0.75/n + 2.25/n²) con valores críticos exactos de la
              Tabla 4.7 y p-value de la Tabla 4.9. Alta sensibilidad a colas y saltos discretos.
            </p>
          </div>
          {!ad.valid ? (
            <StatusBadge state="warn" label="No aplicable" />
          ) : adPass ? (
            <StatusBadge state="pass" label="Normal (5%)" />
          ) : discretizationNotice && adContinuous.valid && adContinuous.A2 < adCrit5 ? (
            <StatusBadge state="info" label="Empates discretos" />
          ) : (
            <StatusBadge state="fail" label="Rechaza (5%)" />
          )}
        </div>

        <div className="test-stats-strip tabular">
          <div className="test-kv">
            <span>A²* (enteros)</span>
            <span>{ad.valid ? fmt(ad.A2, 4) : "—"}</span>
          </div>
          <div className="test-kv">
            <span>p-value (enteros)</span>
            <span>{ad.valid ? fmtP(ad.p) : "—"}</span>
          </div>
          <div className="test-kv">
            <span>A²* (corr. ±0.5)</span>
            <span>{adContinuous.valid ? fmt(adContinuous.A2, 4) : "—"}</span>
          </div>
          <div className="test-kv">
            <span>p-value (corr. ±0.5)</span>
            <span>{adContinuous.valid ? fmtP(adContinuous.p) : "—"}</span>
          </div>
          <div className="test-kv">
            <span>Crítico (α = 5%)</span>
            <span>{adCrit5.toFixed(3)}</span>
          </div>
        </div>

        {ad.valid && (
          <div className="lg-table-wrap">
            <table className="lg-table tabular">
              <thead>
                <tr>
                  <th>Nivel α</th>
                  <th>Valor Crítico (Stephens 1986)</th>
                  <th>Decisión (Enteros)</th>
                  <th>Decisión (Corr. Continuidad ±0.5)</th>
                </tr>
              </thead>
              <tbody>
                {ad.criticals.map((c) => {
                  const rejRaw = ad.A2 > c.value;
                  const rejCont = adContinuous.valid && adContinuous.A2 > c.value;
                  return (
                    <tr key={c.level}>
                      <td style={{ fontWeight: 600 }}>{c.level}</td>
                      <td>{c.value.toFixed(3)}</td>
                      <td>
                        <span style={{ color: rejRaw ? "var(--badge-fail-fg)" : "var(--badge-pass-fg)", fontWeight: 500 }}>
                          {rejRaw ? "Rechaza H₀" : "No rechaza H₀"}
                        </span>
                      </td>
                      <td>
                        <span style={{ color: rejCont ? "var(--badge-fail-fg)" : "var(--badge-pass-fg)", fontWeight: 500 }}>
                          {rejCont ? "Rechaza H₀" : "No rechaza H₀"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
}

export function FrequencyTablePanel({ analysis }) {
  const maxCount = Math.max(1, ...analysis.binRows.map((r) => r.count));

  return (
    <GlassCard className="chart-card">
      <div className="chart-card-header">
        <div>
          <h3 className="chart-title">Tabla de Frecuencias y Residuos</h3>
          <p className="chart-subtitle">
            Comparación canal por canal entre observación empírica, expectativa Binomial({analysis.rows},{" "}
            {analysis.p.toFixed(2)}) y distribución acumulada
          </p>
        </div>
        <span className="status-pill info tabular">
          <Sparkles size={12} /> N = {analysis.n.toLocaleString()} bolitas
        </span>
      </div>

      <div className="lg-table-wrap">
        <table className="lg-table tabular">
          <thead>
            <tr>
              <th>Canal k</th>
              <th>Observado</th>
              <th>Obs %</th>
              <th>Esperado Binomial</th>
              <th>Residuo (O − E)</th>
              <th>CDF Obs %</th>
              <th>CDF Binomial %</th>
              <th style={{ minWidth: 110 }}>Proporción</th>
            </tr>
          </thead>
          <tbody>
            {analysis.binRows.map((r) => {
              const barPct = (r.count / maxCount) * 100;
              return (
                <tr key={r.k}>
                  <td style={{ fontWeight: 600 }}>{r.k}</td>
                  <td style={{ fontWeight: 600 }}>{r.count.toLocaleString()}</td>
                  <td>{r.pct.toFixed(2)}%</td>
                  <td style={{ color: "var(--text-secondary)" }}>{r.expectedBinom.toFixed(2)}</td>
                  <td
                    style={{
                      color:
                        Math.abs(r.stdResidual) > 2
                          ? "var(--accent-amber)"
                          : "var(--text-secondary)",
                      fontWeight: Math.abs(r.stdResidual) > 2 ? 600 : 400,
                    }}
                  >
                    {r.residual >= 0 ? "+" : ""}
                    {r.residual.toFixed(2)}
                  </td>
                  <td>{r.obsCdf.toFixed(1)}%</td>
                  <td style={{ color: "var(--text-secondary)" }}>{r.binomCdf.toFixed(1)}%</td>
                  <td>
                    <div
                      style={{
                        width: "100%",
                        height: 6,
                        borderRadius: 999,
                        background: "var(--seg-track-bg)",
                        overflow: "hidden",
                      }}
                    >
                      <div className="bar-inline" style={{ width: `${barPct}%`, display: "block" }} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </GlassCard>
  );
}
