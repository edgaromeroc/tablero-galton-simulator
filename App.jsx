import { useState, useRef, useMemo, useCallback, useEffect } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Zap,
  Plus,
  Download,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  BarChart3,
  Activity,
  FlaskConical,
  Table2,
  Sliders,
  Gauge,
  Scale,
  Layers,
  Sparkles,
  CheckCircle2,
  Compass,
} from "lucide-react";
import GaltonBoard3D, { CAMERA_PRESETS } from "./src/components/GaltonBoard3D.jsx";
import {
  GlassCard,
  SegmentedControl,
  GlassSlider,
  GlassSwitch,
} from "./src/components/LiquidGlass.jsx";
import {
  DistributionChart,
  CdfChart,
  QqPlotChart,
} from "./src/components/AnalyticsCharts.jsx";
import {
  StatisticalTestsPanel,
  FrequencyTablePanel,
} from "./src/components/StatisticalTestsPanel.jsx";
import { GaltonSimulationEngine, MAX_BALLS } from "./src/physics/galtonPhysics.js";
import {
  computeGaltonAnalysis,
  buildCsvReport,
  theoreticalBinomialMoments,
  DEFAULT_ALPHA,
} from "./src/math/statistics.js";
import { galtonAudio } from "./src/audio/galtonAudio.js";

const INITIAL_ROWS = 12;
const INITIAL_BALLS = 400;
const INITIAL_P = 0.5;
const INITIAL_SPEED = 1.8;

function fmt(v, digits = 2) {
  return Number.isFinite(v) ? v.toFixed(digits) : "—";
}

export default function App() {
  // ── Visual & UX State ──
  const [theme, setTheme] = useState("dark");
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [sphereFinish, setSphereFinish] = useState("sapphire");
  const [showTheoryCurve, setShowTheoryCurve] = useState(true);
  const [cameraPreset, setCameraPreset] = useState("studio");
  const [cameraTrigger, setCameraTrigger] = useState(0);
  const [activeTab, setActiveTab] = useState("distribution");

  // ── Experiment Parameters ──
  const [rows, setRows] = useState(INITIAL_ROWS);
  const [totalBalls, setTotalBalls] = useState(INITIAL_BALLS);
  const [probP, setProbP] = useState(INITIAL_P);
  const [speed, setSpeed] = useState(INITIAL_SPEED);

  // ── Decoupled 3D Physics Engine Ref ──
  const engineRef = useRef(null);
  if (!engineRef.current) {
    engineRef.current = new GaltonSimulationEngine({
      rows: INITIAL_ROWS,
      p: INITIAL_P,
      totalBalls: INITIAL_BALLS,
      speed: INITIAL_SPEED,
    });
  }

  // ── Throttled Telemetry Snapshot (synced at ~12Hz from 3D loop) ──
  const [telemetry, setTelemetry] = useState(() => ({
    dropped: 0,
    settled: 0,
    total: INITIAL_BALLS,
    buckets: new Array(INITIAL_ROWS + 1).fill(0),
    isRunning: false,
    isPaused: false,
    isFinished: false,
  }));

  const analyticsSectionRef = useRef(null);

  // Apply theme attribute to root document for seamless scrollbar & ambient transitions
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Auto-launch an engaging live opening run on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      const eng = engineRef.current;
      if (eng && eng.droppedCount === 0 && !eng.isRunning) {
        eng.start();
      }
    }, 350);
    return () => clearTimeout(timer);
  }, []);

  // Sync sound preference with Web Audio synthesizer
  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      galtonAudio.setEnabled(next);
      return next;
    });
  }, []);

  const syncSnapshot = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    setTelemetry({
      dropped: eng.droppedCount,
      settled: eng.settledCount,
      total: eng.totalBalls,
      buckets: [...eng.buckets],
      isRunning: eng.isRunning,
      isPaused: eng.isPaused,
      isFinished: eng.isFinished,
    });
  }, []);

  // ── Parameter Handlers ──
  const handleRowsChange = useCallback(
    (nextRows) => {
      setRows(nextRows);
      engineRef.current.reset(nextRows, probP, totalBalls);
      syncSnapshot();
    },
    [probP, totalBalls, syncSnapshot]
  );

  const handleProbChange = useCallback(
    (nextP) => {
      const cleanP = Math.round(nextP * 100) / 100;
      setProbP(cleanP);
      engineRef.current.setConfig({ p: cleanP });
    },
    []
  );

  const handleTotalBallsChange = useCallback((nextTotal) => {
    setTotalBalls(nextTotal);
    engineRef.current.setConfig({ totalBalls: nextTotal });
    setTelemetry((prev) => ({ ...prev, total: nextTotal }));
  }, []);

  const handleSpeedChange = useCallback((nextSpeed) => {
    setSpeed(nextSpeed);
    engineRef.current.setConfig({ speed: nextSpeed });
  }, []);

  // ── Playback Controls ──
  const handleStart = useCallback(() => {
    engineRef.current.setConfig({ rows, p: probP, totalBalls, speed });
    engineRef.current.start();
    syncSnapshot();
  }, [rows, probP, totalBalls, speed, syncSnapshot]);

  const handlePauseResume = useCallback(() => {
    const eng = engineRef.current;
    if (eng.isRunning) {
      eng.pause();
    } else if (eng.isPaused) {
      eng.resume();
    } else if (eng.isFinished) {
      eng.setConfig({ rows, p: probP, totalBalls, speed });
      eng.start();
    } else {
      eng.setConfig({ rows, p: probP, totalBalls, speed });
      eng.start();
    }
    syncSnapshot();
  }, [rows, probP, totalBalls, speed, syncSnapshot]);

  const handleAddBatch = useCallback(() => {
    const eng = engineRef.current;
    const added = eng.addBatch(200);
    if (added > 0) {
      setTotalBalls(eng.totalBalls);
      syncSnapshot();
    }
  }, [syncSnapshot]);

  const handleInstantComplete = useCallback(() => {
    const eng = engineRef.current;
    if (eng.droppedCount === 0 || eng.isFinished) {
      eng.reset(rows, probP, totalBalls);
    }
    eng.completeInstantly();
    syncSnapshot();
  }, [rows, probP, totalBalls, syncSnapshot]);

  const handleReset = useCallback(() => {
    engineRef.current.reset(rows, probP, totalBalls);
    syncSnapshot();
  }, [rows, probP, totalBalls, syncSnapshot]);

  const handleCameraPreset = useCallback((preset) => {
    setCameraPreset(preset);
    setCameraTrigger((t) => t + 1);
  }, []);

  // ── Live Statistical Analysis Pipeline ──
  const analysis = useMemo(
    () => computeGaltonAnalysis(telemetry.buckets, rows, probP),
    [telemetry.buckets, rows, probP]
  );

  const theoretical = useMemo(
    () => theoreticalBinomialMoments(rows, probP),
    [rows, probP]
  );

  const progressPct =
    telemetry.total > 0 ? Math.min(100, (telemetry.settled / telemetry.total) * 100) : 0;

  const handleExportCSV = useCallback(() => {
    if (!analysis.ready) return;
    const csv = buildCsvReport(analysis);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `galton_R${rows}_p${probP.toFixed(2)}_N${analysis.n}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [analysis, rows, probP]);

  // ── Camera & Style Options ──
  const cameraOptions = useMemo(
    () =>
      Object.entries(CAMERA_PRESETS).map(([key, val]) => ({
        value: key,
        label: val.label,
      })),
    []
  );

  const finishOptions = useMemo(
    () => [
      { value: "sapphire", label: "Zafiro" },
      { value: "titanium", label: "Titanio" },
      { value: "spectrum", label: "Espectro σ" },
    ],
    []
  );

  const tabOptions = useMemo(
    () => [
      { value: "distribution", label: "Distribución y CDF", icon: BarChart3 },
      { value: "qq", label: "Q-Q y Forma", icon: Activity },
      { value: "tests", label: "Pruebas Exactas", icon: FlaskConical },
      { value: "table", label: "Frecuencias", icon: Table2 },
    ],
    []
  );

  const liveStatusDot = telemetry.isRunning
    ? "running"
    : telemetry.isPaused
    ? "paused"
    : telemetry.isFinished
    ? "finished"
    : "";

  const liveStatusText = telemetry.isRunning
    ? "Simulando"
    : telemetry.isPaused
    ? "Pausado"
    : telemetry.isFinished
    ? "Completado"
    : "Listo";

  return (
    <div className="app-shell">
      {/* Ambient luminous wallpaper canvas behind Liquid Glass surfaces */}
      <div className="ambient-backdrop" aria-hidden="true">
        <div className="ambient-orb ambient-orb-1" />
        <div className="ambient-orb ambient-orb-2" />
        <div className="ambient-orb ambient-orb-3" />
      </div>

      {/* ── FLOATING LIQUID GLASS NAVIGATION BAR ── */}
      <header className="top-nav-wrap">
        <nav className="top-nav lg-pill" aria-label="Navegación principal">
          <div className="brand-lockup">
            <div className="brand-mark" aria-hidden="true">
              <Sparkles size={18} strokeWidth={2.1} />
            </div>
            <div>
              <div className="brand-title">Tablero de Galton</div>
              <div className="brand-sub">Laboratorio 3D · Binomial & Teorema Central del Límite</div>
            </div>
          </div>

          <div className="nav-actions">
            <button
              type="button"
              className="lg-btn"
              onClick={() =>
                analyticsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              <BarChart3 size={15} strokeWidth={1.9} />
              <span>Análisis</span>
            </button>

            <button
              type="button"
              className="lg-btn"
              onClick={handleExportCSV}
              disabled={!analysis.ready}
              title="Exportar reporte estadístico en CSV"
            >
              <Download size={15} strokeWidth={1.9} />
              <span>CSV</span>
            </button>

            <button
              type="button"
              className="lg-btn lg-btn-icon"
              onClick={toggleSound}
              title={soundEnabled ? "Silenciar impactos acústicos" : "Activar sonido cristalino de pines"}
              aria-label={soundEnabled ? "Silenciar audio" : "Activar audio"}
            >
              {soundEnabled ? <Volume2 size={16} strokeWidth={1.9} /> : <VolumeX size={16} strokeWidth={1.9} />}
            </button>

            <SegmentedControl
              compact
              ariaLabel="Apariencia"
              value={theme}
              onChange={setTheme}
              options={[
                { value: "dark", label: "", ariaLabel: "Modo oscuro Liquid Glass", icon: Moon },
                { value: "light", label: "", ariaLabel: "Modo claro Liquid Glass", icon: Sun },
              ]}
            />
          </div>
        </nav>
      </header>

      {/* ── MAIN WORKSPACE ── */}
      <main className="workspace-container">
        {/* HERO STUDIO: 3D PBR GALTON BOARD + FLOATING LIQUID GLASS INSPECTOR */}
        <section className="studio-grid">
          {/* 3D Interactive Stage */}
          <GlassCard className="stage-card">
            <GaltonBoard3D
              engineRef={engineRef}
              rows={rows}
              p={probP}
              totalBalls={totalBalls}
              theme={theme}
              sphereFinish={sphereFinish}
              showTheoryCurve={showTheoryCurve}
              cameraPreset={cameraPreset}
              cameraTrigger={cameraTrigger}
              onTelemetryTick={setTelemetry}
            />

            {/* Top Floating HUD: Live Status & Camera Switcher */}
            <div className="stage-hud-top">
              <div className="lg-pill stage-live-badge tabular">
                <span className={`live-dot ${liveStatusDot}`} />
                <div className="live-metric-mini">
                  <span>{liveStatusText}</span>
                  <span>
                    {telemetry.settled.toLocaleString()} / {telemetry.total.toLocaleString()}
                  </span>
                </div>
                <div className="stage-hud-divider" />
                <div className="live-metric-mini">
                  <span>Media x̄</span>
                  <span>{analysis.ready ? fmt(analysis.mu, 2) : "—"}</span>
                </div>
                <div className="stage-hud-divider" />
                <div className="live-metric-mini">
                  <span>Ajuste χ²</span>
                  <span
                    style={{
                      color:
                        analysis.ready && analysis.gof.valid
                          ? analysis.gof.pChi2 > DEFAULT_ALPHA
                            ? "var(--badge-pass-fg)"
                            : "var(--badge-fail-fg)"
                          : "var(--text-primary)",
                    }}
                  >
                    {analysis.ready && analysis.gof.valid
                      ? `p = ${analysis.gof.pChi2.toFixed(2)}`
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="lg-pill" style={{ padding: 4 }}>
                <SegmentedControl
                  compact
                  ariaLabel="Vista de cámara 3D"
                  value={cameraPreset}
                  onChange={handleCameraPreset}
                  options={cameraOptions}
                />
              </div>
            </div>

            {/* Bottom Floating Liquid Glass Playback Dock */}
            <div className="stage-hud-bottom">
              <div className="lg-pill playback-dock">
                <button
                  type="button"
                  className="lg-btn lg-btn-primary"
                  onClick={handlePauseResume}
                >
                  {telemetry.isRunning ? (
                    <>
                      <Pause size={15} strokeWidth={2.2} />
                      <span>Pausar</span>
                    </>
                  ) : telemetry.isPaused ? (
                    <>
                      <Play size={15} strokeWidth={2.2} />
                      <span>Reanudar</span>
                    </>
                  ) : telemetry.isFinished ? (
                    <>
                      <Play size={15} strokeWidth={2.2} />
                      <span>Nueva serie</span>
                    </>
                  ) : (
                    <>
                      <Play size={15} strokeWidth={2.2} />
                      <span>Iniciar</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className="lg-btn"
                  onClick={handleAddBatch}
                  disabled={totalBalls >= MAX_BALLS}
                  title="Añadir 200 bolitas adicionales sin reiniciar el tablero"
                >
                  <Plus size={15} strokeWidth={2.1} />
                  <span>+200</span>
                </button>

                <button
                  type="button"
                  className="lg-btn lg-btn-subtle-accent"
                  onClick={handleInstantComplete}
                  title="Ejecutar o completar al instante mediante muestreo Binomial exacto"
                >
                  <Zap size={14} strokeWidth={2.1} />
                  <span>Instantáneo</span>
                </button>

                <button
                  type="button"
                  className="lg-btn lg-btn-icon"
                  onClick={handleReset}
                  title="Reiniciar tablero"
                  aria-label="Reiniciar tablero"
                >
                  <RotateCcw size={15} strokeWidth={2} />
                </button>
              </div>
              <span className="stage-hint">
                Arrastra para rotar en 3D · Rueda para acercar · Doble clic para centrar
              </span>
            </div>
          </GlassCard>

          {/* Right Floating Liquid Glass Inspector Sheet */}
          <GlassCard className="inspector-card">
            <div className="inspector-header">
              <div>
                <h1 className="section-heading">Inspector de Simulación</h1>
                <p className="section-kicker">Parámetros físicos y telemetría en tiempo real</p>
              </div>
              <Sliders size={17} strokeWidth={1.8} style={{ color: "var(--text-tertiary)" }} />
            </div>

            {/* Progress indicator */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "0.75rem",
                  color: "var(--text-secondary)",
                }}
                className="tabular"
              >
                <span>Progreso de caída</span>
                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  {progressPct.toFixed(0)}%
                </span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            <div className="control-group">
              <GlassSlider
                label="Cantidad de bolitas (N)"
                icon={Sparkles}
                value={totalBalls}
                displayValue={totalBalls.toLocaleString()}
                min={50}
                max={MAX_BALLS}
                step={50}
                disabled={telemetry.isRunning}
                onChange={handleTotalBallsChange}
              />

              <GlassSlider
                label="Filas de pines (R)"
                icon={Layers}
                value={rows}
                displayValue={`${rows} filas (${rows + 1} canales)`}
                min={6}
                max={16}
                step={1}
                disabled={telemetry.isRunning}
                onChange={handleRowsChange}
              />

              <GlassSlider
                label="Probabilidad derecha (p)"
                icon={Scale}
                value={probP}
                displayValue={probP.toFixed(2)}
                min={0.15}
                max={0.85}
                step={0.01}
                onChange={handleProbChange}
                quickAction={
                  Math.abs(probP - 0.5) > 0.005 ? (
                    <button
                      type="button"
                      className="lg-btn"
                      style={{ height: 22, padding: "0 8px", fontSize: "0.68rem" }}
                      onClick={() => handleProbChange(0.5)}
                    >
                      0.50 justo
                    </button>
                  ) : null
                }
              />

              <GlassSlider
                label="Velocidad física"
                icon={Gauge}
                value={speed}
                displayValue={`${speed.toFixed(1)}×`}
                min={0.5}
                max={6.0}
                step={0.5}
                onChange={handleSpeedChange}
              />
            </div>

            <div className="inspector-divider" />

            {/* 3D Hardware Appearance Controls */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span className="slider-label">
                  <Compass size={14} strokeWidth={1.8} />
                  Acabado de esferas
                </span>
                <SegmentedControl
                  compact
                  ariaLabel="Acabado de esferas 3D"
                  value={sphereFinish}
                  onChange={setSphereFinish}
                  options={finishOptions}
                />
              </div>

              <GlassSwitch
                label="Curva teórica 3D en vidrio"
                description="Proyección óptica de Binomial(R, p) en el fondo"
                checked={showTheoryCurve}
                onChange={setShowTheoryCurve}
              />
            </div>

            <div className="inspector-divider" />

            {/* Live Observed vs Theoretical Telemetry */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-secondary)" }}>
                  Observado vs Teórico Binomial({rows}, {probP.toFixed(2)})
                </span>
                {analysis.ready && (
                  <span className="status-pill info tabular">
                    Convergencia {analysis.convergencePct.toFixed(1)}%
                  </span>
                )}
              </div>

              <div className="telemetry-grid tabular">
                <div className="mini-stat">
                  <span className="mini-stat-label">Media muestral (x̄)</span>
                  <span className="mini-stat-value">{analysis.ready ? fmt(analysis.mu, 3) : "—"}</span>
                  <span className="mini-stat-sub">Teórica μ₀ = {theoretical.mean.toFixed(2)}</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">Desv. estándar (s)</span>
                  <span className="mini-stat-value">{analysis.ready ? fmt(analysis.sd, 3) : "—"}</span>
                  <span className="mini-stat-sub">Teórica σ₀ = {theoretical.sd.toFixed(3)}</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">Asimetría (G₁)</span>
                  <span className="mini-stat-value">{analysis.ready ? fmt(analysis.skew, 3) : "—"}</span>
                  <span className="mini-stat-sub">Teórica γ₁ = {theoretical.skewness.toFixed(3)}</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">Curtosis exceso (G₂)</span>
                  <span className="mini-stat-value">{analysis.ready ? fmt(analysis.kurt, 3) : "—"}</span>
                  <span className="mini-stat-sub">
                    Teórica γ₂ = {theoretical.excessKurtosis.toFixed(3)}
                  </span>
                </div>
              </div>
            </div>
          </GlassCard>
        </section>

        {/* ── LABORATORY ANALYTICS WORKSPACE ── */}
        <section ref={analyticsSectionRef} className="analytics-section">
          <GlassCard className="analytics-toolbar">
            <div className="analytics-title-group">
              <h2 className="section-heading">Laboratorio Estadístico</h2>
              <p className="section-kicker">
                Cálculos exactos validados contra SciPy · Actualización en vivo con cada serie
              </p>
            </div>

            <SegmentedControl
              ariaLabel="Secciones de análisis estadístico"
              value={activeTab}
              onChange={setActiveTab}
              options={tabOptions}
            />
          </GlassCard>

          {!analysis.ready ? (
            <GlassCard style={{ padding: "42px 24px", textAlign: "center" }}>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.92rem" }}>
                Inicia la simulación o pulsa <strong>Instantáneo</strong> para generar el análisis
                estadístico completo (se requieren al menos 3 bolitas asentadas).
              </p>
              <div style={{ marginTop: 16 }}>
                <button type="button" className="lg-btn lg-btn-primary" onClick={handleStart}>
                  <Play size={15} />
                  <span>Iniciar simulación</span>
                </button>
              </div>
            </GlassCard>
          ) : (
            <>
              {/* High-Level Metric Ribbon */}
              <div className="hero-metrics-grid tabular">
                <GlassCard className="metric-card">
                  <div className="metric-card-top">
                    <span>Media e IC 95%</span>
                    <CheckCircle2 size={14} style={{ color: "var(--accent-green)" }} />
                  </div>
                  <div className="metric-card-value">{fmt(analysis.mu, 3)}</div>
                  <div className="metric-card-compare">
                    IC 95%: [{fmt(analysis.ci95[0], 2)}, {fmt(analysis.ci95[1], 2)}] · μ₀ ={" "}
                    {theoretical.mean.toFixed(2)}
                  </div>
                </GlassCard>

                <GlassCard className="metric-card">
                  <div className="metric-card-top">
                    <span>Dispersión (s / s²)</span>
                    <Activity size={14} style={{ color: "var(--accent-blue)" }} />
                  </div>
                  <div className="metric-card-value">
                    {fmt(analysis.sd, 3)}
                    <span
                      style={{
                        fontSize: "0.86rem",
                        fontWeight: 500,
                        color: "var(--text-secondary)",
                        marginLeft: 6,
                      }}
                    >
                      (s² = {fmt(analysis.vari, 2)})
                    </span>
                  </div>
                  <div className="metric-card-compare">
                    Teórica σ₀ = {theoretical.sd.toFixed(3)} · IQR = {fmt(analysis.iqr, 1)}
                  </div>
                </GlassCard>

                <GlassCard className="metric-card">
                  <div className="metric-card-top">
                    <span>Mediana y Moda(s)</span>
                    <Layers size={14} style={{ color: "var(--accent-cyan)" }} />
                  </div>
                  <div className="metric-card-value">
                    {fmt(analysis.med, 1)}
                    <span
                      style={{
                        fontSize: "0.86rem",
                        fontWeight: 500,
                        color: "var(--text-secondary)",
                        marginLeft: 8,
                      }}
                    >
                      Mo: {analysis.modes.join(" & ")}
                    </span>
                  </div>
                  <div className="metric-card-compare">
                    Moda teórica: {theoretical.modes.join(" & ")} · Rango: {analysis.minVal}–
                    {analysis.maxVal}
                  </div>
                </GlassCard>

                <GlassCard className="metric-card">
                  <div className="metric-card-top">
                    <span>Bondad de Ajuste (χ²)</span>
                    <FlaskConical size={14} style={{ color: "var(--accent-indigo)" }} />
                  </div>
                  <div className="metric-card-value">
                    {analysis.gof.valid ? fmt(analysis.gof.chi2, 2) : "—"}
                    <span
                      style={{
                        fontSize: "0.86rem",
                        fontWeight: 600,
                        marginLeft: 8,
                        color:
                          analysis.gof.valid && analysis.gof.pChi2 > DEFAULT_ALPHA
                            ? "var(--badge-pass-fg)"
                            : "var(--badge-fail-fg)",
                      }}
                    >
                      {analysis.gof.valid ? `p = ${analysis.gof.pChi2.toFixed(3)}` : ""}
                    </span>
                  </div>
                  <div className="metric-card-compare">
                    {analysis.gof.valid
                      ? `df = ${analysis.gof.df} · Convergencia ${analysis.convergencePct.toFixed(1)}%`
                      : "Acumula ≥ 10 bolitas para χ²"}
                  </div>
                </GlassCard>
              </div>

              {/* Active Analytics Tab Content */}
              {activeTab === "distribution" && (
                <div className="charts-two-col">
                  <DistributionChart analysis={analysis} />
                  <CdfChart analysis={analysis} />
                </div>
              )}

              {activeTab === "qq" && (
                <div className="charts-two-col">
                  <QqPlotChart analysis={analysis} />
                  <GlassCard className="chart-card" style={{ justifyContent: "space-between" }}>
                    <div>
                      <h3 className="chart-title">Diagnóstico de Forma y Momentos</h3>
                      <p className="chart-subtitle">
                        Comparación directa entre la geometría muestral y los momentos exactos de
                        Binomial({rows}, {probP.toFixed(2)})
                      </p>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div className="mini-stat">
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <span className="mini-stat-label">Asimetría (Fisher-Pearson G₁)</span>
                          <span
                            className={`status-pill ${
                              Math.abs(analysis.skew - theoretical.skewness) < 0.35
                                ? "pass"
                                : "warn"
                            }`}
                          >
                            {Math.abs(analysis.skew) < 0.25
                              ? "Simétrica"
                              : analysis.skew > 0
                              ? "Sesgo derecho"
                              : "Sesgo izquierdo"}
                          </span>
                        </div>
                        <div className="mini-stat-value tabular" style={{ marginTop: 4 }}>
                          {fmt(analysis.skew, 4)}
                        </div>
                        <div className="mini-stat-sub tabular">
                          Valor teórico exacto γ₁ = (1 − 2p) / √(Rp(1−p)) ={" "}
                          {theoretical.skewness.toFixed(4)}
                        </div>
                      </div>

                      <div className="mini-stat">
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <span className="mini-stat-label">Curtosis de Exceso (Fisher G₂)</span>
                          <span
                            className={`status-pill ${
                              Number.isFinite(analysis.kurt) && Math.abs(analysis.kurt) < 0.5
                                ? "pass"
                                : "warn"
                            }`}
                          >
                            {!Number.isFinite(analysis.kurt)
                              ? "N < 4"
                              : Math.abs(analysis.kurt) < 0.45
                              ? "Mesocúrtica"
                              : analysis.kurt > 0
                              ? "Leptocúrtica"
                              : "Platicúrtica"}
                          </span>
                        </div>
                        <div className="mini-stat-value tabular" style={{ marginTop: 4 }}>
                          {fmt(analysis.kurt, 4)}
                        </div>
                        <div className="mini-stat-sub tabular">
                          Valor teórico exacto γ₂ = (1 − 6p(1−p)) / (Rp(1−p)) ={" "}
                          {theoretical.excessKurtosis.toFixed(4)}
                        </div>
                      </div>

                      <div className="mini-stat">
                        <span className="mini-stat-label">Regla Empírica (68 – 95 – 99.7%)</span>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, 1fr)",
                            gap: 10,
                            marginTop: 6,
                          }}
                          className="tabular"
                        >
                          {[1, 2, 3].map((kSig) => {
                            let inside = 0;
                            for (const r of analysis.binRows) {
                              if (
                                analysis.sd > 0 &&
                                Math.abs(r.k - analysis.mu) <= kSig * analysis.sd
                              ) {
                                inside += r.count;
                              }
                            }
                            const pct = (inside / analysis.n) * 100;
                            const target = kSig === 1 ? "68.3%" : kSig === 2 ? "95.4%" : "99.7%";
                            return (
                              <div key={kSig}>
                                <div style={{ fontSize: "0.7rem", color: "var(--text-tertiary)" }}>
                                  ±{kSig}σ (esp. {target})
                                </div>
                                <div style={{ fontSize: "1.05rem", fontWeight: 600 }}>
                                  {pct.toFixed(1)}%
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </GlassCard>
                </div>
              )}

              {activeTab === "tests" && <StatisticalTestsPanel analysis={analysis} />}

              {activeTab === "table" && <FrequencyTablePanel analysis={analysis} />}
            </>
          )}
        </section>
      </main>

      {/* Minimal Apple-grade Footer */}
      <footer className="app-footer">
        <span>Tablero de Galton · Simulador 3D PBR & Análisis Estadístico Exacto</span>
        <span className="tabular">
          Motor matemático verificado contra SciPy · Quincunx / Bean Machine
        </span>
      </footer>
    </div>
  );
}
