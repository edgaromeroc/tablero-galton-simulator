# Tablero de Galton — Laboratorio 3D & Análisis Estadístico

Simulador 3D fotorrealista del Tablero de Galton (*Quincunx / Bean Machine*) diseñado con el lenguaje visual **Apple Liquid Glass** (superficies ópticas translúcidas, refracción especular, físicas de resorte, tipografía SF Pro con cifras tabulares y modos Oscuro/Claro adaptativos) y respaldado por un **motor estadístico de precisión verificado contra SciPy 1.17.0**.

---

## Arquitectura del proyecto

```
tablero-galton-simulator/
├── index.html                           ← Entrada HTML
├── main.jsx                             ← Punto de montaje de React 18
├── App.jsx                              ← Estudio principal + Inspector Liquid Glass + Laboratorio
├── vite.config.js                       ← Configuración de Vite con code-splitting para Three.js
├── src/
│   ├── math/statistics.js               ← Motor estadístico exacto verificado contra SciPy
│   ├── physics/galtonPhysics.js         ← Cinemática 3D parabólica independiente del framerate
│   ├── audio/galtonAudio.js             ← Síntesis acústica cristalina opcional (Web Audio API)
│   ├── components/
│   │   ├── GaltonBoard3D.jsx            ← Escena WebGL PBR 3D en tiempo real (Three.js)
│   │   ├── LiquidGlass.jsx              ← Primitivas Apple Liquid Glass (GlassCard, SegmentedControl, Sliders)
│   │   ├── AnalyticsCharts.jsx          ← Gráficos SVG interactivos (Histograma, CDF escalonada, Q-Q con IC 95%)
│   │   └── StatisticalTestsPanel.jsx    ← Pruebas χ², G-Test, Shapiro-Wilk AS R94, D'Agostino-Pearson, Anderson-Darling
│   └── styles/liquid-glass.css          ← Sistema de diseño completo Liquid Glass (Oscuro y Claro)
├── blender/
│   └── generate_galton_board.py         ← Generador procedural paramétrico para Blender 4.x / Cycles
└── tests/
    ├── statistics.test.js               ← Suite de pruebas matemáticas (precisión vs SciPy)
    └── physics.test.js                  ← Suite de pruebas físicas (insesgadez Binomial y pausa real)
```

---

## Instalación y ejecución local

**Requisitos:** Node.js 18 o superior.

```bash
npm install
npm test        # Ejecuta las 10 pruebas unitarias matemáticas y físicas
npm run dev     # Inicia el servidor local en http://localhost:5173
npm run build   # Genera el bundle optimizado en dist/
```

### Escena paramétrica opcional en Blender 4.x

Si deseas abrir y renderizar la misma geometría en Blender con Cycles:

```bash
blender --python blender/generate_galton_board.py
```

---

## Precisión estadística verificada contra SciPy

- **Funciones especiales (`erfc` Cody 1969, `normalPPF` Acklam + refinamiento Halley, `chiSquarePValue` Lanczos + Lentz):** precisión de doble punto flotante (`~10⁻¹³ – 10⁻¹⁵`).
- **Bondad de ajuste exacta a $\text{Binomial}(R, p)$:** prueba **Pearson $\chi^2$** con agrupación automática de colas (regla de Cochran $E \ge 5$), **G-Test** de razón de verosimilitud, Distancia de Variación Total (TVD) y cota de De Moivre–Laplace.
- **Shapiro-Wilk (Royston 1995 AS R94):** pesos polinomiales exactos $a_n, a_{n-1}$ y $p$-value exacto para $n \le 11$ y $n \ge 12$ (error máximo $< 2.5 \times 10^{-8}$ frente a `scipy.stats.shapiro`).
- **D'Agostino-Pearson Omnibus $K^2$:** transformaciones exactas Johnson $S_U$ (`skewtest`) y Anscombe-Glynn (`kurtosistest`) (error máximo $< 4 \times 10^{-12}$ frente a `scipy.stats.normaltest`).
- **Anderson-Darling (Stephens 1986):** tabla moderna de valores críticos (`0.561, 0.631, 0.752, 0.873, 1.035`), $p$-value de Tabla 4.9 y comparación transparente con corrección de continuidad ($\pm 0.5$) para explicar los empates discretos.
