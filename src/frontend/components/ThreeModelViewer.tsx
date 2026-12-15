import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { UnifiedCadToolbar } from './tool3d/UnifiedCadToolbar';
import { useModelViewerFullscreen } from './tool3d/useModelViewerFullscreen';
import { PROXY_CAPABILITIES, PROXY_DISABLED_REASONS, SLICE_PLANE_OFF, slicePlaneConstant } from './tool3d/viewerToolbarModel';
import type { ViewerCapabilities, ViewerDisabledReasons } from './tool3d/viewerToolbarModel';
import { slicerLabel, viewerHudText } from './tool3d/modelViewerHelpers';
import { Icon } from '@frontend/ui';
import { Viewer3DUnavailable } from '../ui/Viewer3DUnavailable';
import { createWebGLRenderer } from '../lib/webgl';
import { useInViewport } from '../hooks/useInViewport';
import { disposeHierarchy } from '../three/dispose';

/**
 * Nhãn VI cho loại geometry proxy — tránh render mã EN thô (`gear`/`box`/…) ở aria-label
 * (COPY-GLOSSARY D0). Không ảnh hưởng scene/geometry.
 */
const MODEL_TYPE_LABEL: Record<string, string> = {
  gear: 'Bánh răng',
  box: 'Vỏ hộp',
  drone: 'Drone',
  vase: 'Bình',
  arch: 'Vòm',
};

const REAL_DISABLED_REASONS: ViewerDisabledReasons = {
  measure: 'Khung xem này chưa đo kích thước.',
  boundingBox: 'Khung xem này chưa hiện khung bao.',
  plates: 'Khung xem này chỉ hiện một khối.',
  fit: 'Khung xem này chưa có kích thước bàn in.',
};

type ViewAngle = 'iso' | 'top' | 'front' | 'side';

const CAMERA_FOV = 45;

/** Frustum trực giao suy từ khoảng cách camera + khung chứa (không bịa số đo bàn in). */
const applyOrthoFrustum = (camera: THREE.OrthographicCamera, width: number, height: number) => {
  const aspect = width > 0 && height > 0 ? width / height : 1;
  const size = 2 * Math.max(camera.position.length(), 1) * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
  camera.left = (-size * aspect) / 2;
  camera.right = (size * aspect) / 2;
  camera.top = size / 2;
  camera.bottom = -size / 2;
  camera.updateProjectionMatrix();
};

/** Góc nhìn chuẩn CAD — áp cho cả camera phối cảnh và trực giao. */
const applyViewAngle = (camera: THREE.Camera, angle: ViewAngle) => {
  camera.up.set(0, 1, 0);
  if (angle === 'top') {
    camera.position.set(0, 65, 0.001);
    camera.lookAt(0, 0, 0);
  } else if (angle === 'front') {
    camera.position.set(0, 10, 60);
    camera.lookAt(0, 10, 0);
  } else if (angle === 'side') {
    camera.position.set(60, 10, 0);
    camera.lookAt(0, 10, 0);
  } else {
    camera.position.set(45, 35, 45);
    camera.lookAt(0, 5, 0);
  }
};

export interface ThreeModelViewerProps {
  modelType?: 'gear' | 'box' | 'drone' | 'arch' | 'vase' | string;
  color?: string;
  wireframe?: boolean;
  showGrid?: boolean;
  autoRotate?: boolean;
  /** `review` = khung duyệt có toolbar + HUD; `ambient` = trang trí, không chrome. */
  variant?: 'review' | 'ambient';
  displayName?: string;
  capabilities?: ViewerCapabilities;
  disabledReasons?: ViewerDisabledReasons;
  className?: string;
  onLayerChange?: (progress: number) => void;
  /** Khối dựng từ tệp THẬT của sản phẩm. Có nó thì không vẽ khối minh hoạ theo `modelType`. */
  object?: THREE.Object3D | null;
}

export const ThreeModelViewer: React.FC<ThreeModelViewerProps> = ({
  modelType = 'gear',
  color = '#00687a',
  wireframe: initialWireframe = false,
  showGrid = true,
  autoRotate: initialAutoRotate = true,
  variant = 'review',
  displayName,
  capabilities = PROXY_CAPABILITIES,
  disabledReasons: reasons,
  className = 'h-96 w-full',
  onLayerChange,
  object
}) => {
  const disabledReasons = reasons ?? (object ? REAL_DISABLED_REASONS : PROXY_DISABLED_REASONS);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const isInViewport = useInViewport(wrapperRef, { rootMargin: '100px', threshold: 0 });

  const [wireframe, setWireframe] = useState(initialWireframe);
  const [isRotating, setIsRotating] = useState(initialAutoRotate);
  const isRotatingRef = useRef(initialAutoRotate);
  const [currentSlice, setCurrentSlice] = useState(100);
  const [slicerActive, setSlicerActive] = useState(false);
  const [activeAngle, setActiveAngle] = useState<ViewAngle>('iso');
  const [cameraMode, setCameraMode] = useState<'perspective' | 'orthographic'>('perspective');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  const clipPlaneRef = useRef<THREE.Plane | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const activeCameraRef = useRef<THREE.Camera | null>(null);
  const modelBoundsRef = useRef<{ minY: number; maxY: number } | null>(null);
  const materialRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const handleToggleFullscreen = useModelViewerFullscreen({
    isFullscreen,
    setIsFullscreen,
    rootWrapperRef: wrapperRef
  });

  // Sync isRotating state with ref for animation loop
  useEffect(() => {
    isRotatingRef.current = isRotating;
  }, [isRotating]);

  // Sync wireframe prop changes
  useEffect(() => {
    setWireframe(initialWireframe);
  }, [initialWireframe]);

  // Update material wireframe in-place without destroying canvas
  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.wireframe = wireframe;
      materialRef.current.needsUpdate = true;
    }
  }, [wireframe]);

  // Update material color in-place without destroying canvas
  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.color.set(color);
      materialRef.current.needsUpdate = true;
    }
  }, [color]);

  // Bề rộng khung chứa — HUD/presets bám theo bề rộng NÀY (không phải viewport), vì cùng một
  // viewport có khung 320px (hero) lẫn 700px (PDP).
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    setContainerWidth(Math.round(el.clientWidth));
    const observer = new ResizeObserver(([entry]) => {
      setContainerWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Set camera angle preset (áp cho cả hai camera để chuyển chế độ không nhảy góc)
  const setCameraAngle = useCallback((angle: ViewAngle) => {
    setActiveAngle(angle);
    setIsRotating(false);
    if (meshGroupRef.current) meshGroupRef.current.rotation.set(0, 0, 0);
    if (cameraRef.current) applyViewAngle(cameraRef.current, angle);
    const ortho = orthoCameraRef.current;
    if (ortho) {
      applyViewAngle(ortho, angle);
      // Reset view cũng đưa zoom trực giao về 1 để góc chuẩn không bị phóng to từ lần trước.
      ortho.zoom = 1;
      const container = canvasContainerRef.current;
      applyOrthoFrustum(ortho, container?.clientWidth ?? 600, container?.clientHeight ?? 400);
    }
  }, []);

  const resetView = useCallback(() => {
    setCameraAngle('iso');
  }, [setCameraAngle]);

  // -------------------------------------------------------------------------
  // Main Three.js Scene Setup (Lazy loaded: only runs when in viewport ±100px)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!isInViewport || !canvasContainerRef.current) return;
    const container = canvasContainerRef.current;
    const width = container.clientWidth || 600;
    const height = container.clientHeight || 400;

    // 1. Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x091426);
    sceneRef.current = scene;

    // 2. Clipping plane for layer slicing (mặc định tắt ⇒ constant xa, xem slicePlaneConstant)
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
    clipPlaneRef.current = clipPlane;

    // 3. Cameras: phối cảnh + trực giao dựng song song, render loop dùng camera đang active
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, width / height, 0.1, 1000);
    const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
    applyViewAngle(camera, activeAngle);
    applyViewAngle(orthoCamera, activeAngle);
    applyOrthoFrustum(orthoCamera, width, height);
    cameraRef.current = camera;
    orthoCameraRef.current = orthoCamera;
    activeCameraRef.current = cameraModeRef.current === 'orthographic' ? orthoCamera : camera;

    // 4. Renderer with pixelRatio clamped to 2
    const renderer = createWebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    if (!renderer) return setWebglUnavailable(true);
    renderer.setSize(width, height, true);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.localClippingEnabled = true;
    rendererRef.current = renderer;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 5. Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight1.position.set(30, 50, 30);
    dirLight1.castShadow = true;
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x57dffe, 0.6);
    dirLight2.position.set(-30, 20, -30);
    scene.add(dirLight2);

    // 6. Build Plate Grid
    if (showGrid) {
      const gridHelper = new THREE.GridHelper(60, 30, 0x00687a, 0x1e293b);
      gridHelper.position.y = 0;
      scene.add(gridHelper);

      const axesHelper = new THREE.AxesHelper(15);
      axesHelper.position.set(-28, 0.1, -28);
      scene.add(axesHelper);
    }

    // 7. Material
    const material = new THREE.MeshStandardMaterial({
      color: color,
      roughness: 0.25,
      metalness: 0.25,
      wireframe: wireframe,
      clippingPlanes: [clipPlane],
      clipShadows: true,
      side: THREE.DoubleSide
    });
    materialRef.current = material;

    // 8. Geometry creation by modelType
    const meshGroup = new THREE.Group();
    scene.add(meshGroup);
    meshGroupRef.current = meshGroup;

    if (object) {
      // Tệp thật: dùng vật liệu của khung (màu/khung dây/cắt lớp), thu về ~30 đơn vị, đặt lên bàn.
      const model = object.clone(true);
      model.traverse((child) => {
        if (child instanceof THREE.Mesh) child.material = material;
      });
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      // Giới hạn riêng chiều cao (20) để mô hình cao không chạm mép trên khung.
      const scale = Math.min(30 / Math.max(size.x, size.z, 1e-6), 20 / Math.max(size.y, 1e-6));
      model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
      const fitted = new THREE.Group();
      fitted.add(model);
      fitted.scale.setScalar(scale);
      meshGroup.add(fitted);
    } else if (modelType === 'drone') {
      const arm1Geo = new THREE.BoxGeometry(32, 2.5, 4);
      const arm1 = new THREE.Mesh(arm1Geo, material);
      arm1.rotation.y = Math.PI / 4;
      meshGroup.add(arm1);

      const arm2 = new THREE.Mesh(arm1Geo, material);
      arm2.rotation.y = -Math.PI / 4;
      meshGroup.add(arm2);

      const centerGeo = new THREE.CylinderGeometry(6, 6, 4, 24);
      const center = new THREE.Mesh(centerGeo, material);
      meshGroup.add(center);

      [-11, 11].forEach((x) => {
        [-11, 11].forEach((z) => {
          const motorGeo = new THREE.CylinderGeometry(3.5, 3.5, 5, 16);
          const motor = new THREE.Mesh(motorGeo, material);
          motor.position.set(x, 3, z);
          meshGroup.add(motor);
        });
      });
      meshGroup.position.y = 5;
    } else if (modelType === 'box') {
      const boxGeo = new THREE.BoxGeometry(22, 14, 18);
      const box = new THREE.Mesh(boxGeo, material);
      box.position.y = 7;
      meshGroup.add(box);

      const lidGeo = new THREE.BoxGeometry(23, 2.5, 19);
      const lid = new THREE.Mesh(lidGeo, material);
      lid.position.y = 15;
      meshGroup.add(lid);
    } else if (modelType === 'arch') {
      // Topological Arch / Cấu trúc vòm chịu lực FEM
      const archGroup = new THREE.Group();
      const torusGeo = new THREE.TorusGeometry(13, 2.4, 16, 48, Math.PI);
      const torus = new THREE.Mesh(torusGeo, material);
      torus.rotation.x = Math.PI / 2;
      torus.rotation.z = Math.PI;
      torus.position.y = 3;
      archGroup.add(torus);

      const baseGeo = new THREE.BoxGeometry(6, 3, 6);
      const base1 = new THREE.Mesh(baseGeo, material);
      base1.position.set(-13, 1.5, 0);
      archGroup.add(base1);

      const base2 = new THREE.Mesh(baseGeo, material);
      base2.position.set(13, 1.5, 0);
      archGroup.add(base2);

      const nodeGeo = new THREE.CylinderGeometry(4, 4, 3.5, 24);
      const node = new THREE.Mesh(nodeGeo, material);
      node.position.set(0, 16, 0);
      archGroup.add(node);

      meshGroup.add(archGroup);
    } else {
      // Default: Precision Industrial Gear
      const gearGroup = new THREE.Group();
      const coreGeo = new THREE.CylinderGeometry(14, 14, 6, 32);
      const core = new THREE.Mesh(coreGeo, material);
      core.castShadow = true;
      gearGroup.add(core);

      const hubGeo = new THREE.CylinderGeometry(6, 6, 10, 32);
      const hub = new THREE.Mesh(hubGeo, material);
      gearGroup.add(hub);

      const teethCount = 18;
      for (let i = 0; i < teethCount; i++) {
        const toothAngle = (i / teethCount) * Math.PI * 2;
        const toothGeo = new THREE.BoxGeometry(3, 6, 5);
        const tooth = new THREE.Mesh(toothGeo, material);
        tooth.position.x = Math.cos(toothAngle) * 15.5;
        tooth.position.z = Math.sin(toothAngle) * 15.5;
        tooth.rotation.y = -toothAngle;
        gearGroup.add(tooth);
      }
      gearGroup.position.y = 4;
      meshGroup.add(gearGroup);
    }

    // Chiều cao thật của khối proxy — mốc cho mặt phẳng cắt lớp (không hardcode 30)
    meshGroup.updateMatrixWorld(true);
    const modelBounds = new THREE.Box3().setFromObject(meshGroup);
    modelBoundsRef.current = { minY: modelBounds.min.y, maxY: modelBounds.max.y };
    // Mặc định slicer tắt ⇒ constant xa: bbox world đổi khi group bị xoay (drag), nên
    // `maxY` đo lúc dựng cảnh sẽ cắt mất đỉnh mô hình nghiêng.
    clipPlane.constant = SLICE_PLANE_OFF;

    // 9. Interactive Pointer Drag for Rotation
    let isDragging = false;
    let previousMousePosition = { x: 0, y: 0 };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) {
        isDragging = true;
        previousMousePosition = { x: e.clientX, y: e.clientY };
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (isDragging && meshGroupRef.current) {
        const deltaX = e.clientX - previousMousePosition.x;
        const deltaY = e.clientY - previousMousePosition.y;
        meshGroupRef.current.rotation.y += deltaX * 0.01;
        meshGroupRef.current.rotation.x = Math.max(
          -Math.PI / 4,
          Math.min(Math.PI / 4, meshGroupRef.current.rotation.x + deltaY * 0.008)
        );
        previousMousePosition = { x: e.clientX, y: e.clientY };
      }
    };

    const onMouseUp = () => {
      isDragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const active = activeCameraRef.current ?? cameraRef.current;
      if (!active) return;
      if (active instanceof THREE.OrthographicCamera) {
        active.zoom = THREE.MathUtils.clamp(active.zoom * (1 - e.deltaY * 0.001), 0.4, 3);
        active.updateProjectionMatrix();
        return;
      }
      const target = new THREE.Vector3(0, 5, 0);
      const offset = active.position.clone().sub(target);
      const dist = offset.length();
      const zoomDelta = e.deltaY * 0.05;
      const newDist = Math.max(20, Math.min(150, dist + zoomDelta));
      offset.normalize().multiplyScalar(newDist);
      active.position.copy(target.clone().add(offset));
    };

    const domEl = renderer.domElement;
    domEl.style.touchAction = 'none';
    domEl.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });

    // 10. Animation Loop — tôn trọng prefers-reduced-motion + tab ẩn.
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (document.hidden) return;
      if (isRotatingRef.current && meshGroupRef.current && !prefersReducedMotion) {
        meshGroupRef.current.rotation.y += 0.008;
      }
      renderer.render(scene, activeCameraRef.current ?? camera);
    };
    animate();

    // 11. Resize Observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        const h = Math.floor(entry.contentRect.height);
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          applyOrthoFrustum(orthoCamera, w, h);
          renderer.setSize(w, h, true);
          renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      domEl.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      domEl.removeEventListener('wheel', onWheel);

      if (container.contains(domEl)) {
        container.removeChild(domEl);
      }

      // Safe GPU VRAM release & WebGL context destruction
      disposeHierarchy(scene);
      renderer.dispose();
      renderer.getContext().getExtension('WEBGL_lose_context')?.loseContext();

      sceneRef.current = null;
      rendererRef.current = null;
      meshGroupRef.current = null;
      clipPlaneRef.current = null;
      cameraRef.current = null;
      orthoCameraRef.current = null;
      activeCameraRef.current = null;
      modelBoundsRef.current = null;
      materialRef.current = null;
    };
  }, [isInViewport, modelType, showGrid, object]);

  // Chuyển camera phối cảnh ⇄ trực giao: đồng bộ vị trí/hướng, KHÔNG dựng lại WebGL context
  useEffect(() => {
    const persp = cameraRef.current;
    const ortho = orthoCameraRef.current;
    if (!persp || !ortho) return;
    const next = cameraMode === 'orthographic' ? ortho : persp;
    const prev = activeCameraRef.current;
    if (prev && prev !== next) {
      next.position.copy(prev.position);
      next.quaternion.copy(prev.quaternion);
      next.up.copy(prev.up);
      if (next === ortho) {
        const container = canvasContainerRef.current;
        applyOrthoFrustum(ortho, container?.clientWidth ?? 600, container?.clientHeight ?? 400);
      } else {
        persp.updateProjectionMatrix();
      }
    }
    activeCameraRef.current = next;
  }, [cameraMode]);

  // Mặt phẳng cắt lớp: TẮT ⇒ constant rất xa (không cắt ở mọi góc xoay — bbox world đo lúc
  // dựng cảnh không còn đúng sau khi kéo xoay); BẬT ⇒ % chiều cao bbox.
  useEffect(() => {
    const plane = clipPlaneRef.current;
    const bounds = modelBoundsRef.current;
    if (!plane || !bounds) return;
    plane.constant = slicePlaneConstant({
      active: slicerActive,
      percent: currentSlice,
      minY: bounds.minY,
      maxY: bounds.maxY
    });
  }, [slicerActive, currentSlice, isInViewport, modelType, showGrid, object]);

  // Slicer change handler
  const handleSliceChange = (val: number) => {
    setCurrentSlice(val);
    onLayerChange?.(val);
  };

  // Capture: render đúng frame hiện tại rồi xuất PNG
  const handleCapture = useCallback(() => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const cam = activeCameraRef.current ?? cameraRef.current;
    if (!renderer || !scene || !cam) return;
    renderer.render(scene, cam);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const name = (displayName ?? '').trim().replace(/[^\p{L}\p{N}._-]+/gu, '_') || 'mo-hinh-3d';
    const link = document.createElement('a');
    link.download = `Laytr1x_3D_${name}.png`;
    link.href = dataUrl;
    link.click();
  }, [displayName]);

  const hud = viewerHudText({ variant, displayName, isCad: Boolean(object) });
  // Responsive rule: toolbar must stay ONE row over the canvas.
  //   ≥540px: HUD chip (220px) + bare toolbar (282px) + 24px gutters fit.
  //   ≥760px: HUD + angle presets + 6 buttons (~500px) fit.
  // Below those thresholds the HUD/presets step aside instead of wrapping the toolbar onto a
  // second row; the proxy disclosure still lives in page copy at the call site.
  const showHud = Boolean(hud) && containerWidth >= 540;
  const showAnglePresets = containerWidth >= 760;
  // Fullscreen (native HOẶC fallback CSS) luôn dùng khung fixed: với native, `document.fullscreenElement`
  // có giá trị nên nếu gate theo nó thì wrapper vẫn giữ `relative h-96` của call site. Class tách hẳn
  // khỏi khung thường vì Tailwind phân xử theo thứ tự CSS (`relative`/`bg-surface-inverse` đè `fixed`/`bg-surface`).
  const wrapperClass = isFullscreen
    ? 'fixed inset-0 z-modal bg-surface flex flex-col font-sans select-none'
    : 'relative bg-surface-inverse select-none rounded-lg overflow-hidden border border-line flex flex-col font-sans';

  if (webglUnavailable) return <Viewer3DUnavailable className={className} />;

  // Khi fullscreen, bỏ className của call site (vd `h-96`) vì chiều cao cố định sẽ đè `inset-0`.
  return (
    <div
      ref={wrapperRef}
      className={isFullscreen ? wrapperClass : `${wrapperClass} ${className}`}
    >
      {/* Standby placeholder when scrolled out of viewport */}
      {!isInViewport && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-surface-inverse text-on-inverse font-mono text-xs z-10 select-none">
          <Icon name="view_in_ar" size={28} className="mb-2 text-accent animate-pulse motion-reduce:animate-none" />
          <span className="font-bold tracking-wider uppercase text-on-inverse">
            Chế độ chờ WebGL
          </span>
          <span className="text-xs text-on-inverse/75 mt-1">
            Cuộn vào khung nhìn để hiển thị mô hình 3D
          </span>
        </div>
      )}

      {/* 3D Canvas container.
          A11Y-04: canvas WebGL không có nội dung DOM nên AT không đọc được gì. `role="img"` +
          aria-label VI đặt trên CHÍNH container canvas (không đặt lên wrapper — wrapper còn
          toolbar/slider, `role="img"` ở đó sẽ ẩn toàn bộ control khỏi accessibility tree). */}
      <div
        ref={canvasContainerRef}
        role="img"
        aria-label={object
          ? `Mô hình 3D dựng từ tệp của ${displayName || 'sản phẩm'}`
          : `Mô hình 3D minh họa ${MODEL_TYPE_LABEL[modelType] ?? 'sản phẩm'} — mô hình theo danh mục, không phải tệp CAD gốc của sản phẩm.`}
        className="w-full flex-1 cursor-grab active:cursor-grabbing"
      />

      {/* Hàng trên: HUD trái (khi đủ chỗ) + toolbar phải. Toolbar luôn MỘT hàng: HUD/presets
          tự ẩn theo bề rộng khung (xem `showHud`/`showAnglePresets`), `flex-wrap` chỉ là lưới an toàn. */}
      {isInViewport && variant === 'review' && (
        <div className="pointer-events-none absolute top-3 left-2 right-2 z-panel flex flex-wrap items-start justify-between gap-2 md:left-3 md:right-3">
          {showHud && hud && (
            <div className="flex min-w-0 items-center gap-2 rounded-md border border-line bg-surface/90 px-2.5 py-1 shadow-soft backdrop-blur-sm">
              <span className="shrink-0 font-mono text-xs font-semibold uppercase tracking-wider text-fg-muted">
                {hud.badge}
              </span>
              <span className="min-w-0 truncate text-xs font-medium text-fg">
                {hud.name}
              </span>
            </div>
          )}

          <div className="pointer-events-auto ml-auto">
            <UnifiedCadToolbar
              isRotating={isRotating}
              onToggleRotate={() => setIsRotating((v) => !v)}
              wireframe={wireframe}
              onToggleWireframe={() => setWireframe((v) => !v)}
              onResetView={resetView}
              isFullscreen={isFullscreen}
              onToggleFullscreen={handleToggleFullscreen}
              showAnglePresets={showAnglePresets}
              activeAngle={activeAngle}
              onSelectAngle={setCameraAngle}
              cameraMode={cameraMode}
              onToggleCameraMode={() =>
                setCameraMode((m) => (m === 'perspective' ? 'orthographic' : 'perspective'))
              }
              capabilities={capabilities}
              disabledReasons={disabledReasons}
              className="max-w-full flex-wrap justify-end"
              cadTools={{
                capture: { onRun: handleCapture },
                slicer: { active: slicerActive, onToggle: () => setSlicerActive((v) => !v) }
              }}
            />
          </div>
        </div>
      )}

      {/* Thanh cắt lớp mô phỏng — chỉ hiện khi bật từ popover công cụ CAD */}
      {isInViewport && variant === 'review' && slicerActive && (
        <div className="absolute bottom-3 left-3 right-3 rounded-lg border border-line bg-surface/95 px-3.5 py-2 flex items-center justify-between gap-4 text-fg shadow-e2 backdrop-blur-md z-panel">
          <div className="flex items-center gap-2 shrink-0">
            <Icon name="layers" size={16} className="text-fg-subtle" />
            <span className="font-mono text-xs font-semibold text-fg tabular-nums">
              {slicerLabel({ isCad: false, percent: currentSlice })}
            </span>
          </div>
          <input
            type="range"
            min="1"
            max="100"
            value={currentSlice}
            aria-label="Tỉ lệ cắt lớp mô phỏng (%)"
            onChange={(e) => handleSliceChange(Number(e.target.value))}
            className="w-full h-1.5 bg-surface-muted rounded-full appearance-none cursor-pointer accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
        </div>
      )}
    </div>
  );
};

export default ThreeModelViewer;
