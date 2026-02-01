# 🎲 Tablero de Galton — Simulación Interactiva

Simulación animada del Tablero de Galton (Quincunx) con análisis estadístico completo. Todo construido con React + JS puro, sin backend ni dependencias externas pesadas.

---

## 📦 Estructura del proyecto

```
galton-board/
├── index.html              ← Entrada HTML (Vite la sirve directamente)
├── vite.config.js          ← Configuración de Vite
├── package.json            ← Dependencias y scripts
├── README.md               ← Este archivo
└── src/
    ├── main.jsx            ← Punto de montaje de React
    └── App.jsx             ← Toda la aplicación (simulación + análisis)
```

---

## 🚀 Instalación y uso local

**Requisitos:** Node.js 18 o superior instalado.

```bash
# 1. Clonar el repositorio
git clone https://github.com/TU_USUARIO/galton-board.git
cd galton-board

# 2. Instalar dependencias
npm install

# 3. Iniciar servidor de desarrollo
npm run dev
```

Abre `http://localhost:5173` en tu navegador.

---

## 🌐 Deploy a GitHub Pages

Este es el paso clave. Se hace una sola vez y luego cada actualización es automática.

### Paso 1 — Crear el repositorio en GitHub

Ve a https://github.com/new, crea un repositorio público con cualquier nombre (ej: `galton-board`), y haz push de estos archivos.

### Paso 2 — Instalar gh-pages (si no lo hiciste con npm install)

```bash
npm install
```

Esto ya instala `gh-pages` porque está en las devDependencies.

### Paso 3 — Hacer deploy

```bash
npm run deploy
```

Este comando hace automáticamente:
1. Ejecuta `vite build` → genera la carpeta `dist/` con todo optimizado
2. Toma esa carpeta `dist/` y la publica en la rama `gh-pages` de tu repositorio

### Paso 4 — Activar GitHub Pages

1. Ve a tu repositorio en GitHub
2. Settings → Pages
3. En "Branch" selecciona `gh-pages`
4. En "Folder" selecciona `/ (root)`
5. Click Save

En menos de un minuto tu app estará en:
```
https://TU_USUARIO.github.io/galton-board/
```

### Actualizar en el futuro

Cada vez que hagas cambios:
```bash
git add .
git commit -m "descripción del cambio"
git push origin main
npm run deploy
```

---

## 📊 Funcionalidades

### Simulación
- Física de partículas con colisión contra pines
- Cantidad de bolitas configurable (10 – 2000)
- Control de velocidad (0.5x – 5x)
- Pausar / reanudar / reiniciar

### Análisis estadístico
- **Estadísticas descriptivas:** media, mediana, moda, varianza, desviación estándar, rango
- **Forma de la distribución:** skewness y kurtosis con interpretación automática
- **Gráfico de frecuencias** con curva normal teórica superpuesta
- **CDF** (distribución acumulativa) observada vs teórica
- **Q-Q Plot** para diagnóstico visual de normalidad
- **Pruebas de normalidad:**
  - Shapiro-Wilk
  - D'Agostino-Pearson
  - Anderson-Darling (con tabla de niveles de significancia)
- **Tabla de frecuencias** con porcentajes y frecuencia acumulada
- **Exportación a CSV** con todos los datos y resultados

---

## 🛠️ Tech Stack

| Tecnología | Uso |
|---|---|
| **React 18** | Interfaz de usuario y manejo de estado |
| **Recharts** | Gráficos (barras, líneas, scatter) |
| **Canvas API** | Animación del tablero de Galton |
| **JS puro** | Todas las fórmulas estadísticas (sin scipy ni backend) |
| **Vite** | Bundler y servidor de desarrollo |
| **gh-pages** | Deploy automático a GitHub Pages |

---

## 📐 Matemáticas implementadas en JS

Todas las pruebas estadísticas se implementaron desde cero usando aproximaciones matemáticas clásicas:

- **CDF Normal:** Aproximación de Abramowitz & Stegun
- **PPF (inversa normal):** Aproximación de Beasley-Springer-Moro
- **Shapiro-Wilk:** Coeficientes por orden estadístico normal + p-value por aproximación de Royston (1992)
- **D'Agostino-Pearson:** Estadístico K² combinando Z-scores de skewness y kurtosis
- **Anderson-Darling:** Estadístico A² con corrección de sesgo + valores críticos tabulados

---

## 📜 Licencia

Este proyecto es de uso libre. Puedes modificarlo y distribuirlo sin restricciones.
