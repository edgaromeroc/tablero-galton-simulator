import { useCallback } from "react";

/**
 * Interactive Apple Liquid Glass surface card with dynamic cursor-tracking
 * optical specular highlight.
 */
export function GlassCard({ children, className = "", style, ...rest }) {
  const handlePointerMove = useCallback((e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.style.setProperty("--mx", `${x}px`);
    e.currentTarget.style.setProperty("--my", `${y}px`);
  }, []);

  return (
    <div
      className={`lg-surface ${className}`}
      onPointerMove={handlePointerMove}
      style={style}
      {...rest}
    >
      {children}
    </div>
  );
}

/**
 * Apple Liquid Glass Segmented Control with spring-animated sliding thumb pill.
 */
export function SegmentedControl({ options, value, onChange, compact = false, ariaLabel }) {
  const activeIdx = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );
  const count = options.length;

  return (
    <div
      className={`lg-segmented ${compact ? "compact" : ""}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      <div
        className="lg-segmented-thumb"
        style={{
          width: `calc((100% - 6px) / ${count})`,
          transform: `translateX(${activeIdx * 100}%)`,
        }}
      />
      {options.map((opt) => {
        const isActive = opt.value === value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={opt.ariaLabel || opt.label}
            title={opt.ariaLabel || opt.label}
            className={`lg-segmented-item ${isActive ? "active" : ""}`}
            onClick={() => onChange(opt.value)}
          >
            {Icon && <Icon size={compact ? 13 : 14} strokeWidth={1.9} />}
            {opt.label ? <span>{opt.label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Tactile Apple Continuous Glass Slider with live percentage track gradient.
 */
export function GlassSlider({
  label,
  value,
  displayValue,
  min,
  max,
  step = 1,
  disabled = false,
  onChange,
  icon: Icon,
  quickAction,
}) {
  const pct = ((value - min) / Math.max(1e-9, max - min)) * 100;

  return (
    <div className="slider-row">
      <div className="slider-header">
        <span className="slider-label">
          {Icon && <Icon size={14} strokeWidth={1.8} />}
          {label}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {quickAction}
          <span className="slider-value-pill tabular">{displayValue ?? value}</span>
        </div>
      </div>
      <input
        type="range"
        className="lg-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ "--pct": `${pct}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/**
 * Authentic iOS / macOS Liquid Glass Toggle Switch.
 */
export function GlassSwitch({ label, description, checked, onChange }) {
  return (
    <div className="toggle-row">
      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--text-primary)" }}>
          {label}
        </span>
        {description && (
          <span style={{ fontSize: "0.71rem", color: "var(--text-tertiary)" }}>{description}</span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`lg-switch ${checked ? "on" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="lg-switch-knob" />
      </button>
    </div>
  );
}
