import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { MAX_BALLS, computeSettledPosition } from "../physics/galtonPhysics.js";
import { binomialPMF, theoreticalBinomialMoments } from "../math/statistics.js";
import { galtonAudio } from "../audio/galtonAudio.js";

export const CAMERA_PRESETS = {
  studio: { pos: [4.6, 1.3, 24.4], target: [0, 0.12, 0], label: "Estudio 3D" },
  front: { pos: [0, 0.15, 24.8], target: [0, 0.15, 0], label: "Frontal" },
  angle: { pos: [-9.0, -2.2, 21.8], target: [0, -0.25, 0], label: "Perspectiva" },
  pins: { pos: [1.1, 3.6, 12.2], target: [0, 2.75, 0], label: "Pines" },
};

function computeBallColor(ball, finish, rows, p, theme) {
  const color = new THREE.Color();
  if (finish === "spectrum") {
    const theo = theoreticalBinomialMoments(rows, p);
    const z = theo.sd > 0 ? Math.abs(ball.targetBin - theo.mean) / theo.sd : 0;
    if (z <= 1.0) {
      // Within 1 sigma: luminous Apple Sapphire
      color.setHSL(0.585 + (ball.colorT - 0.5) * 0.03, 0.88, theme === "dark" ? 0.58 : 0.50);
    } else if (z <= 2.0) {
      // 1..2 sigma: crisp Apple Mint / Teal
      color.setHSL(0.455 + (ball.colorT - 0.5) * 0.03, 0.78, theme === "dark" ? 0.52 : 0.44);
    } else {
      // > 2 sigma tail: warm Solar Amber / Coral
      color.setHSL(0.085 - Math.min(0.06, (z - 2) * 0.03), 0.94, theme === "dark" ? 0.58 : 0.52);
    }
    return color;
  }

  if (finish === "titanium") {
    // Brushed Champagne Gold, Natural Titanium & Rose-Bronze marbles
    const palette =
      theme === "dark"
        ? ["#e8c987", "#d8d4cc", "#e0a972", "#c8ccd4", "#f0d7a0"]
        : ["#c99b46", "#8c929e", "#c4804a", "#a8aeb8", "#d4ac5c"];
    const idx = Math.floor(ball.colorT * palette.length) % palette.length;
    color.set(palette[idx]);
    return color;
  }

  // Default: "sapphire" — Apple Liquid Sapphire, Glacial Cyan & Pearl Silver
  const palette =
    theme === "dark"
      ? ["#3898ff", "#5ac8fa", "#64d2ff", "#8ec5ff", "#a7d8ff"]
      : ["#0071e3", "#1b88f5", "#32a3f7", "#4895ef", "#0a66c2"];
  const idx = Math.floor(ball.colorT * palette.length) % palette.length;
  color.set(palette[idx]);
  return color;
}

/** Generate high-DPI etched bin index strip texture ("0  1  2 ... R"). */
function createBinLabelTexture(layout, theme) {
  const { numCols, colSpacing, boardInnerWidth } = layout;
  const pxPerUnit = 160;
  const width = Math.max(512, Math.round(boardInnerWidth * pxPerUnit));
  const height = 112;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, width, height);

  const textColor = theme === "dark" ? "rgba(235, 242, 255, 0.82)" : "rgba(28, 34, 48, 0.78)";
  const tickColor = theme === "dark" ? "rgba(180, 205, 255, 0.25)" : "rgba(30, 40, 60, 0.22)";

  const fontSize = Math.round(Math.min(44, Math.max(24, colSpacing * pxPerUnit * 0.42)));
  ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let k = 0; k < numCols; k++) {
    const worldX = layout.bins[k].x;
    const u = (worldX + boardInnerWidth * 0.5) / boardInnerWidth;
    const px = u * width;

    ctx.fillStyle = tickColor;
    ctx.fillRect(px - 1, 8, 2, 14);

    ctx.fillStyle = textColor;
    ctx.fillText(String(k), px, height * 0.58);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Generate subtle precision frosted-glass grid backplate texture. */
function createBackplateTexture(theme) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  if (theme === "dark") {
    grad.addColorStop(0, "#101521");
    grad.addColorStop(0.5, "#0c101a");
    grad.addColorStop(1, "#090c14");
  } else {
    grad.addColorStop(0, "#eef2f8");
    grad.addColorStop(0.5, "#e6ecf5");
    grad.addColorStop(1, "#dde5f1");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural precision micro-dot matrix
  ctx.fillStyle = theme === "dark" ? "rgba(180, 210, 255, 0.06)" : "rgba(25, 45, 85, 0.065)";
  const step = 24;
  for (let y = step / 2; y < size; y += step) {
    for (let x = step / 2; x < size; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 3);
  return texture;
}

export default function GaltonBoard3D({
  engineRef,
  rows,
  p,
  totalBalls = 400,
  theme = "dark",
  sphereFinish = "sapphire",
  showTheoryCurve = true,
  cameraPreset = "studio",
  cameraTrigger = 0,
  onTelemetryTick,
  onFinished,
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({
    theme,
    sphereFinish,
    showTheoryCurve,
    rows,
    p,
    totalBalls,
    onTelemetryTick,
    onFinished,
  });

  // Keep latest callbacks & reactive settings accessible to RAF loop without recreating WebGL context
  useEffect(() => {
    stateRef.current = {
      theme,
      sphereFinish,
      showTheoryCurve,
      rows,
      p,
      totalBalls,
      onTelemetryTick,
      onFinished,
    };
  }, [theme, sphereFinish, showTheoryCurve, rows, p, totalBalls, onTelemetryTick, onFinished]);

  // Ref holding live Three.js handles so structural rebuilds (rows / theme / curve) stay instant
  const sceneHandlesRef = useRef(null);

  // Trigger smooth Apple-spring camera glide when preset changes
  useEffect(() => {
    const handles = sceneHandlesRef.current;
    if (!handles) return;
    const preset = CAMERA_PRESETS[cameraPreset] || CAMERA_PRESETS.studio;
    handles.camAnim.targetPos.set(...preset.pos);
    handles.camAnim.targetLook.set(...preset.target);
    handles.camAnim.active = true;
  }, [cameraPreset, cameraTrigger]);

  // Rebuild board structure cleanly whenever rows, theme, p, totalBalls, or theory-curve visibility changes
  useEffect(() => {
    const handles = sceneHandlesRef.current;
    if (!handles) return;
    handles.rebuildBoard(rows, p, totalBalls, theme, sphereFinish, showTheoryCurve);
  }, [rows, p, totalBalls, theme, sphereFinish, showTheoryCurve]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // ── Renderer ──
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 680);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = theme === "dark" ? 1.15 : 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // ── Scene & Studio HDRI Environment ──
    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = theme === "dark" ? 0.95 : 1.1;

    // ── Camera & Controls ──
    const aspect = (container.clientWidth || 640) / Math.max(1, container.clientHeight || 680);
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 100);
    const initialPreset = CAMERA_PRESETS[cameraPreset] || CAMERA_PRESETS.studio;
    camera.position.set(...initialPreset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 7.5;
    controls.maxDistance = 38;
    controls.minPolarAngle = Math.PI * 0.22;
    controls.maxPolarAngle = Math.PI * 0.78;
    controls.minAzimuthAngle = -Math.PI * 0.42;
    controls.maxAzimuthAngle = Math.PI * 0.42;
    controls.update();

    const camAnim = {
      active: false,
      targetPos: new THREE.Vector3(...initialPreset.pos),
      targetLook: new THREE.Vector3(...initialPreset.target),
    };

    // Stop camera glide immediately if user manually grabs OrbitControls
    const onControlStart = () => {
      camAnim.active = false;
    };
    controls.addEventListener("start", onControlStart);

    // Double-click smoothly returns to Studio 3D hero view
    const onDoubleClick = () => {
      camAnim.targetPos.set(...CAMERA_PRESETS.studio.pos);
      camAnim.targetLook.set(...CAMERA_PRESETS.studio.target);
      camAnim.active = true;
    };
    renderer.domElement.addEventListener("dblclick", onDoubleClick);

    // ── Studio Lights ──
    const ambientLight = new THREE.AmbientLight(0xffffff, theme === "dark" ? 0.42 : 0.72);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, theme === "dark" ? 2.2 : 1.9);
    keyLight.position.set(-7.5, 11.5, 13.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.radius = 3;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6eb8ff, theme === "dark" ? 1.45 : 0.75);
    rimLight.position.set(10, 6, -8);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x88c0ff, theme === "dark" ? 0.85 : 0.45, 35);
    fillLight.position.set(6, -5, 10);
    scene.add(fillLight);

    // Root pivoting group (tilts subtly when bias p != 0.5!)
    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    // Dynamic objects disposed & recreated when board parameters change
    const disposable = [];
    let pinMesh = null;
    let haloMesh = null;
    let pinWasActive = null;
    let ballMesh = null;
    let theoryCurveMesh = null;
    let currentLayout = null;
    let ballColorCacheFinish = "";
    let ballColorCacheTheme = "";
    let ballColorCacheP = 0.5;
    let coloredBallCount = 0;

    function clearBoardGroup() {
      while (boardGroup.children.length > 0) {
        boardGroup.remove(boardGroup.children[0]);
      }
      for (const item of disposable) {
        if (item && typeof item.dispose === "function") item.dispose();
      }
      disposable.length = 0;
      pinMesh = null;
      haloMesh = null;
      ballMesh = null;
      theoryCurveMesh = null;
      coloredBallCount = 0;
    }

    function track(obj) {
      disposable.push(obj);
      return obj;
    }

    function buildTheoryCurve(layout, rowsCount, probP, nBalls, activeTheme) {
      if (theoryCurveMesh) {
        boardGroup.remove(theoryCurveMesh);
        theoryCurveMesh.geometry.dispose();
        theoryCurveMesh.material.dispose();
        theoryCurveMesh = null;
      }

      const expectedCounts = Array.from(
        { length: rowsCount + 1 },
        (_, k) => nBalls * binomialPMF(k, rowsCount, probP)
      );
      const maxExpected = Math.max(1, Math.ceil(Math.max(...expectedCounts)));
      const pts = [];
      for (let k = 0; k <= rowsCount; k++) {
        const expC = expectedCounts[k];
        const x = layout.bins[k].x;
        let y;
        if (expC < 0.5) {
          y = layout.binFloorY + layout.ballRadius * 0.6;
        } else {
          const topPos = computeSettledPosition(
            layout,
            k,
            Math.max(0, Math.round(expC) - 1),
            maxExpected
          );
          y = topPos.y + layout.ballRadius * topPos.scale * 1.1;
        }
        pts.push(new THREE.Vector3(x, y, -layout.chamberDepth * 0.44));
      }

      const spline = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.45);
      const tubeGeo = new THREE.TubeGeometry(spline, 96, 0.052, 10, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: activeTheme === "dark" ? 0x5ac8fa : 0x0071e3,
        emissive: activeTheme === "dark" ? 0x0a84ff : 0x0071e3,
        emissiveIntensity: activeTheme === "dark" ? 1.15 : 0.45,
        roughness: 0.2,
        metalness: 0.3,
        transparent: true,
        opacity: 0.88,
      });

      theoryCurveMesh = new THREE.Mesh(tubeGeo, tubeMat);
      boardGroup.add(theoryCurveMesh);
    }

    function rebuildBoard(rowsCount, probP, nBalls, activeTheme, finish, showCurve) {
      clearBoardGroup();

      // Update studio lighting for light/dark transition
      renderer.toneMappingExposure = activeTheme === "dark" ? 1.15 : 1.04;
      scene.environmentIntensity = activeTheme === "dark" ? 0.95 : 1.12;
      ambientLight.intensity = activeTheme === "dark" ? 0.42 : 0.72;
      keyLight.intensity = activeTheme === "dark" ? 2.2 : 1.9;
      rimLight.intensity = activeTheme === "dark" ? 1.45 : 0.72;

      const engine = engineRef.current;
      const L = engine.layout;
      currentLayout = L;

      const isDark = activeTheme === "dark";

      // ── Materials ──
      const chassisMat = track(
        new THREE.MeshPhysicalMaterial({
          color: isDark ? 0x1c2028 : 0xd5dce6,
          metalness: isDark ? 0.86 : 0.76,
          roughness: isDark ? 0.24 : 0.26,
          clearcoat: 0.45,
          clearcoatRoughness: 0.18,
        })
      );

      const accentTrimMat = track(
        new THREE.MeshPhysicalMaterial({
          color: isDark ? 0x3b4457 : 0xb2bccb,
          metalness: 0.92,
          roughness: 0.16,
          clearcoat: 0.6,
        })
      );

      const backplateTex = track(createBackplateTexture(activeTheme));
      const backplateMat = track(
        new THREE.MeshPhysicalMaterial({
          map: backplateTex,
          roughness: isDark ? 0.42 : 0.34,
          metalness: isDark ? 0.15 : 0.08,
          clearcoat: 0.35,
          clearcoatRoughness: 0.22,
        })
      );

      const glassDividerMat = track(
        new THREE.MeshPhysicalMaterial({
          color: isDark ? 0x8eb8ff : 0x5c7aa8,
          transparent: true,
          opacity: isDark ? 0.22 : 0.26,
          roughness: 0.06,
          metalness: 0.05,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          depthWrite: false,
        })
      );

      const frontGlassMat = track(
        new THREE.MeshPhysicalMaterial({
          color: isDark ? 0xdbeafe : 0xffffff,
          transparent: true,
          opacity: isDark ? 0.075 : 0.11,
          roughness: 0.03,
          metalness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          reflectivity: 0.95,
          depthWrite: false,
        })
      );

      // ── 1. Backplate ──
      const backThick = 0.24;
      const backGeo = track(
        new RoundedBoxGeometry(L.boardInnerWidth + 0.22, L.boardHeight - 0.18, backThick, 4, 0.08)
      );
      const backMesh = new THREE.Mesh(backGeo, backplateMat);
      backMesh.position.set(0, L.boardCenterY, -L.chamberDepth * 0.5 - backThick * 0.5);
      backMesh.receiveShadow = true;
      boardGroup.add(backMesh);

      // ── 2. Precision Machined Aerospace Frame (Left, Right, Top, Sculpted Base) ──
      const frameDepth = L.chamberDepth + backThick + 0.24;
      const railW = 0.34;
      const railGeo = track(new RoundedBoxGeometry(railW, L.boardHeight, frameDepth, 5, 0.1));

      const leftRail = new THREE.Mesh(railGeo, chassisMat);
      leftRail.position.set(-L.boardInnerWidth * 0.5 - railW * 0.5, L.boardCenterY, -0.05);
      leftRail.castShadow = true;
      leftRail.receiveShadow = true;
      boardGroup.add(leftRail);

      const rightRail = new THREE.Mesh(railGeo, chassisMat);
      rightRail.position.set(L.boardInnerWidth * 0.5 + railW * 0.5, L.boardCenterY, -0.05);
      rightRail.castShadow = true;
      rightRail.receiveShadow = true;
      boardGroup.add(rightRail);

      const topCapGeo = track(
        new RoundedBoxGeometry(L.boardOuterWidth + 0.06, 0.36, frameDepth + 0.04, 5, 0.1)
      );
      const topCap = new THREE.Mesh(topCapGeo, chassisMat);
      topCap.position.set(0, L.boardTopY + 0.12, -0.05);
      topCap.castShadow = true;
      boardGroup.add(topCap);

      // Weighted Apple-pedestal bottom housing
      const baseHeight = 0.68;
      const baseGeo = track(
        new RoundedBoxGeometry(L.boardOuterWidth + 0.28, baseHeight, frameDepth + 0.36, 6, 0.14)
      );
      const baseMesh = new THREE.Mesh(baseGeo, chassisMat);
      baseMesh.position.set(0, L.binFloorY - baseHeight * 0.5, -0.02);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      boardGroup.add(baseMesh);

      // Subtle machined chrome trim strip along the pedestal
      const trimGeo = track(new RoundedBoxGeometry(L.boardOuterWidth + 0.3, 0.045, frameDepth + 0.38, 3, 0.015));
      const trimMesh = new THREE.Mesh(trimGeo, accentTrimMat);
      trimMesh.position.set(0, L.binFloorY - 0.01, -0.02);
      boardGroup.add(trimMesh);

      // ── 3. Etched Bin Numbers Along Front Pedestal Face ──
      const labelTex = track(createBinLabelTexture(L, activeTheme));
      const labelGeo = track(new THREE.PlaneGeometry(L.boardInnerWidth, 0.54));
      const labelMat = track(
        new THREE.MeshBasicMaterial({
          map: labelTex,
          transparent: true,
          depthWrite: false,
        })
      );
      const labelPlane = new THREE.Mesh(labelGeo, labelMat);
      labelPlane.position.set(0, L.binFloorY - baseHeight * 0.52, (frameDepth + 0.36) * 0.5 + 0.008);
      boardGroup.add(labelPlane);

      // ── 4. Machined Precision Funnel & Guide Chutes ──
      const funnelH = L.funnelTopY - L.funnelTipY;
      const nozzleHalfGap = L.ballRadius * 1.42;
      const shoulderX = L.boardInnerWidth * 0.42;
      const slopeLen = Math.hypot(shoulderX - nozzleHalfGap, funnelH);
      const slopeAngle = Math.atan2(funnelH, shoulderX - nozzleHalfGap);

      const chuteGeo = track(new RoundedBoxGeometry(slopeLen, 0.14, L.chamberDepth * 0.88, 3, 0.04));
      const leftChute = new THREE.Mesh(chuteGeo, accentTrimMat);
      leftChute.position.set(-(shoulderX + nozzleHalfGap) * 0.5, (L.funnelTopY + L.funnelTipY) * 0.5, 0);
      leftChute.rotation.z = -slopeAngle;
      leftChute.castShadow = true;
      boardGroup.add(leftChute);

      const rightChute = new THREE.Mesh(chuteGeo, accentTrimMat);
      rightChute.position.set((shoulderX + nozzleHalfGap) * 0.5, (L.funnelTopY + L.funnelTipY) * 0.5, 0);
      rightChute.rotation.z = slopeAngle;
      rightChute.castShadow = true;
      boardGroup.add(rightChute);

      // Delicate optical glow ring right at the nozzle tip
      const nozzleRingGeo = track(new THREE.TorusGeometry(nozzleHalfGap * 1.05, 0.028, 12, 28));
      const nozzleRingMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? 0x5ac8fa : 0x0071e3,
          emissive: isDark ? 0x0a84ff : 0x0071e3,
          emissiveIntensity: isDark ? 0.9 : 0.35,
          roughness: 0.2,
          metalness: 0.5,
        })
      );
      const nozzleRing = new THREE.Mesh(nozzleRingGeo, nozzleRingMat);
      nozzleRing.rotation.x = Math.PI * 0.5;
      nozzleRing.position.set(0, L.funnelTipY - 0.02, 0);
      boardGroup.add(nozzleRing);

      // ── 5. Crystal Glass Bin Dividers ──
      const dividerW = Math.max(0.032, L.colSpacing * 0.052);
      const dividerGeo = track(
        new RoundedBoxGeometry(dividerW, L.binHeight, L.chamberDepth * 0.92, 2, 0.012)
      );
      const dividerTipGeo = track(
        new THREE.CylinderGeometry(dividerW * 0.55, dividerW * 0.55, L.chamberDepth * 0.92, 12)
      );
      dividerTipGeo.rotateX(Math.PI * 0.5);

      for (let i = 0; i <= L.numCols; i++) {
        const x = (i - L.numCols * 0.5) * L.colSpacing;
        const divMesh = new THREE.Mesh(dividerGeo, glassDividerMat);
        divMesh.position.set(x, L.binFloorY + L.binHeight * 0.5, 0);
        boardGroup.add(divMesh);

        const capMesh = new THREE.Mesh(dividerTipGeo, accentTrimMat);
        capMesh.position.set(x, L.binTopY, 0);
        boardGroup.add(capMesh);
      }

      // ── 6. Front Optical Sapphire Glass Pane ──
      const frontGlassGeo = track(
        new THREE.PlaneGeometry(L.boardInnerWidth, L.boardHeight - 0.5)
      );
      const frontGlass = new THREE.Mesh(frontGlassGeo, frontGlassMat);
      frontGlass.position.set(0, L.boardCenterY + 0.08, L.chamberDepth * 0.5 + 0.06);
      frontGlass.renderOrder = 10;
      boardGroup.add(frontGlass);

      // Delicate luminous glass edge bezel lines (Liquid Glass specular rim!)
      const edgeMat = track(
        new THREE.MeshBasicMaterial({
          color: isDark ? 0xa5d4ff : 0xffffff,
          transparent: true,
          opacity: isDark ? 0.24 : 0.65,
        })
      );
      const edgeVGeo = track(new THREE.BoxGeometry(0.022, L.boardHeight - 0.5, 0.022));
      const leftEdge = new THREE.Mesh(edgeVGeo, edgeMat);
      leftEdge.position.set(-L.boardInnerWidth * 0.5 + 0.02, L.boardCenterY + 0.08, L.chamberDepth * 0.5 + 0.07);
      boardGroup.add(leftEdge);
      const rightEdge = new THREE.Mesh(edgeVGeo, edgeMat);
      rightEdge.position.set(L.boardInnerWidth * 0.5 - 0.02, L.boardCenterY + 0.08, L.chamberDepth * 0.5 + 0.07);
      boardGroup.add(rightEdge);

      // ── 7. Machined Chrome Pins (InstancedMesh) + Impact Halo Rings ──
      const pinGeo = track(
        new THREE.CylinderGeometry(L.pinRadius, L.pinRadius * 1.05, L.chamberDepth * 0.94, 20)
      );
      pinGeo.rotateX(Math.PI * 0.5);

      const pinMat = track(
        new THREE.MeshPhysicalMaterial({
          color: isDark ? 0xdbe3f0 : 0x5c6678,
          metalness: 0.94,
          roughness: 0.14,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
        })
      );

      pinMesh = new THREE.InstancedMesh(pinGeo, pinMat, L.pins.length);
      pinMesh.castShadow = true;
      pinMesh.receiveShadow = true;

      const haloGeo = track(
        new THREE.RingGeometry(L.pinRadius * 1.08, L.pinRadius * 1.95, 24)
      );
      const haloMat = track(
        new THREE.MeshBasicMaterial({
          color: isDark ? 0x64d2ff : 0x0071e3,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, L.pins.length);
      haloMesh.renderOrder = 5;

      const dummy = new THREE.Object3D();
      const basePinColor = new THREE.Color(isDark ? 0xdbe3f0 : 0x667085);
      for (let i = 0; i < L.pins.length; i++) {
        const pin = L.pins[i];
        dummy.position.set(pin.x, pin.y, 0);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        pinMesh.setMatrixAt(i, dummy.matrix);
        pinMesh.setColorAt(i, basePinColor);

        dummy.position.set(pin.x, pin.y, L.chamberDepth * 0.48);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        haloMesh.setMatrixAt(i, dummy.matrix);
      }
      pinMesh.instanceMatrix.needsUpdate = true;
      if (pinMesh.instanceColor) pinMesh.instanceColor.needsUpdate = true;
      haloMesh.instanceMatrix.needsUpdate = true;
      pinWasActive = new Uint8Array(L.pins.length);
      boardGroup.add(pinMesh);
      boardGroup.add(haloMesh);

      // ── 8. Glossy PBR Marbles (Single High-Speed InstancedMesh for up to 5,000 balls!) ──
      const ballGeo = track(new THREE.SphereGeometry(L.ballRadius, 20, 16));
      const ballMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          metalness: finish === "titanium" ? 0.88 : 0.35,
          roughness: finish === "titanium" ? 0.16 : 0.08,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          reflectivity: 1.0,
        })
      );

      ballMesh = new THREE.InstancedMesh(ballGeo, ballMat, MAX_BALLS);
      ballMesh.count = 0;
      ballMesh.castShadow = true;
      ballMesh.receiveShadow = true;
      ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Pre-allocate instanceColor buffer
      const initColor = new THREE.Color(0x0a84ff);
      for (let i = 0; i < MAX_BALLS; i++) {
        ballMesh.setColorAt(i, initColor);
      }
      if (ballMesh.instanceColor) ballMesh.instanceColor.needsUpdate = true;
      boardGroup.add(ballMesh);

      ballColorCacheFinish = finish;
      ballColorCacheTheme = activeTheme;
      ballColorCacheP = probP;
      coloredBallCount = 0;

      // ── 9. Optional 3D Theoretical Bell Curve Spline ──
      if (showCurve) {
        buildTheoryCurve(L, rowsCount, probP, nBalls, activeTheme);
      }
    }

    // Build initial board
    rebuildBoard(
      stateRef.current.rows,
      stateRef.current.p,
      stateRef.current.totalBalls,
      stateRef.current.theme,
      stateRef.current.sphereFinish,
      stateRef.current.showTheoryCurve
    );

    sceneHandlesRef.current = {
      rebuildBoard,
      camAnim,
    };

    // ── Responsive ResizeObserver ──
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, Math.floor(entry.contentRect.width));
        const h = Math.max(100, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    // ── High-Frequency 60/120fps Render & Physics Loop ──
    let rafId = 0;
    let lastTime = performance.now();
    let lastTelemetryPush = 0;
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const basePinColDark = new THREE.Color(0xdbe3f0);
    const basePinColLight = new THREE.Color(0x667085);
    const hitPinColDark = new THREE.Color(0x64d2ff);
    const hitPinColLight = new THREE.Color(0x0071e3);

    function animate(now) {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const engine = engineRef.current;
      const cfg = stateRef.current;

      // 1. Step physics engine
      const events = engine.step(dt);

      // Subtle crystalline audio on pin impacts (throttled inside audio engine)
      if (events.pinHits.length > 0) {
        galtonAudio.playPinClick(events.pinHits[0].normX);
      }

      // 2. Smooth spring board tilt proportional to bias (p - 0.5)
      // Positive p > 0.5 tilts board subtly clockwise (-Z) so right side feels lower!
      const targetTiltZ = -(cfg.p - 0.5) * 0.24;
      boardGroup.rotation.z += (targetTiltZ - boardGroup.rotation.z) * Math.min(1, dt * 7);

      // 3. Smooth Apple-spring camera preset glide
      if (camAnim.active) {
        const alpha = 1 - Math.exp(-dt * 6.8);
        camera.position.lerp(camAnim.targetPos, alpha);
        controls.target.lerp(camAnim.targetLook, alpha);
        if (
          camera.position.distanceTo(camAnim.targetPos) < 0.025 &&
          controls.target.distanceTo(camAnim.targetLook) < 0.025
        ) {
          camera.position.copy(camAnim.targetPos);
          controls.target.copy(camAnim.targetLook);
          camAnim.active = false;
        }
      }
      controls.update();

      // 4. Update pin impact pulse & optical halo rings (only upload active/settling pins)
      if (pinMesh && haloMesh && currentLayout && pinWasActive) {
        const pins = currentLayout.pins;
        const baseCol = cfg.theme === "dark" ? basePinColDark : basePinColLight;
        const hitCol = cfg.theme === "dark" ? hitPinColDark : hitPinColLight;
        let pinDirty = false;
        let haloDirty = false;

        for (let i = 0; i < pins.length; i++) {
          const imp = engine.pinImpacts[i];
          if (imp > 0.004) {
            const pin = pins[i];
            const scaleBoost = 1 + imp * 0.22;
            dummy.position.set(pin.x, pin.y, 0);
            dummy.scale.set(scaleBoost, scaleBoost, 1);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            pinMesh.setMatrixAt(i, dummy.matrix);

            tmpColor.copy(baseCol).lerp(hitCol, imp);
            pinMesh.setColorAt(i, tmpColor);
            pinDirty = true;

            const haloScale = 0.65 + (1 - imp) * 0.95;
            dummy.position.set(pin.x, pin.y, currentLayout.chamberDepth * 0.48);
            dummy.scale.set(haloScale * imp, haloScale * imp, 1);
            dummy.updateMatrix();
            haloMesh.setMatrixAt(i, dummy.matrix);
            haloDirty = true;
            pinWasActive[i] = 1;
          } else if (pinWasActive[i]) {
            const pin = pins[i];
            dummy.position.set(pin.x, pin.y, 0);
            dummy.scale.set(1, 1, 1);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            pinMesh.setMatrixAt(i, dummy.matrix);
            pinMesh.setColorAt(i, baseCol);
            pinDirty = true;

            dummy.position.set(pin.x, pin.y, currentLayout.chamberDepth * 0.48);
            dummy.scale.set(0.0001, 0.0001, 0.0001);
            dummy.updateMatrix();
            haloMesh.setMatrixAt(i, dummy.matrix);
            haloDirty = true;
            pinWasActive[i] = 0;
          }
        }
        if (pinDirty) {
          pinMesh.instanceMatrix.needsUpdate = true;
          if (pinMesh.instanceColor) pinMesh.instanceColor.needsUpdate = true;
        }
        if (haloDirty) {
          haloMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // 5. Update InstancedMesh ball transforms & colors (1 single draw call for all 5,000!)
      if (ballMesh) {
        const balls = engine.balls;
        const count = Math.min(balls.length, MAX_BALLS);
        ballMesh.count = count;

        const needFullRecolor =
          ballColorCacheFinish !== cfg.sphereFinish ||
          ballColorCacheTheme !== cfg.theme ||
          (cfg.sphereFinish === "spectrum" && ballColorCacheP !== cfg.p) ||
          coloredBallCount > count;

        if (needFullRecolor) {
          coloredBallCount = 0;
          ballColorCacheFinish = cfg.sphereFinish;
          ballColorCacheTheme = cfg.theme;
          ballColorCacheP = cfg.p;
        }

        let colorsUpdated = false;
        for (let i = 0; i < count; i++) {
          const b = balls[i];
          dummy.position.set(b.x, b.y, b.z);
          dummy.scale.set(b.scale, b.scale, b.scale);
          dummy.rotation.set(0, 0, b.rotZ);
          dummy.updateMatrix();
          ballMesh.setMatrixAt(i, dummy.matrix);

          if (i >= coloredBallCount) {
            const col = computeBallColor(b, cfg.sphereFinish, cfg.rows, cfg.p, cfg.theme);
            ballMesh.setColorAt(i, col);
            colorsUpdated = true;
          }
        }
        coloredBallCount = count;
        if (count > 0) {
          ballMesh.instanceMatrix.needsUpdate = true;
          if (colorsUpdated && ballMesh.instanceColor) {
            ballMesh.instanceColor.needsUpdate = true;
          }
        }
      }

      renderer.render(scene, camera);

      // 6. Throttled telemetry push to React UI (~12Hz instead of 60Hz+ per ball -> silky smooth!)
      if (events.justFinished || now - lastTelemetryPush > 85) {
        lastTelemetryPush = now;
        if (cfg.onTelemetryTick) {
          cfg.onTelemetryTick({
            dropped: engine.droppedCount,
            settled: engine.settledCount,
            total: engine.totalBalls,
            buckets: [...engine.buckets],
            isRunning: engine.isRunning,
            isPaused: engine.isPaused,
            isFinished: engine.isFinished,
          });
        }
        if (events.justFinished && cfg.onFinished) {
          cfg.onFinished([...engine.buckets]);
        }
      }
    }

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener("start", onControlStart);
      renderer.domElement.removeEventListener("dblclick", onDoubleClick);
      controls.dispose();
      clearBoardGroup();
      envRT.dispose();
      roomEnv.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      sceneHandlesRef.current = null;
    };
  }, [engineRef]);

  return (
    <div
      ref={mountRef}
      className="galton-canvas-stage"
      aria-label="Simulación 3D interactiva del Tablero de Galton"
    />
  );
}
