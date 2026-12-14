import {
  AmbientLight, Clock, Color, DirectionalLight, IcosahedronGeometry, Mesh, MeshPhysicalMaterial,
  PerspectiveCamera, Scene, TorusKnotGeometry, WebGLRenderer,
} from "three";

// Lichte 3D-scène voor de hero: pauzeert buiten beeld en bij een verborgen tabblad.
export function initHero3D(canvas: HTMLCanvasElement): void {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 9);

  scene.add(new AmbientLight(0xffffff, 0.5));
  const key = new DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new DirectionalLight(new Color("#4d7dff"), 2.5);
  rim.position.set(-5, -2, -3);
  scene.add(rim);

  const knot = new Mesh(new TorusKnotGeometry(1.4, 0.42, 220, 32),
    new MeshPhysicalMaterial({ color: "#f2c14e", metalness: 0.35, roughness: 0.25, clearcoat: 1 }));
  knot.position.set(2.8, 0.2, 0);
  const gem = new Mesh(new IcosahedronGeometry(0.7, 0),
    new MeshPhysicalMaterial({ color: "#4d7dff", metalness: 0.1, roughness: 0.1, transmission: 0.6, thickness: 1 }));
  gem.position.set(-0.6, -1.8, 1);
  scene.add(knot, gem);

  const pointer = { x: 0, y: 0 };
  window.addEventListener("pointermove", (e) => {
    pointer.x = e.clientX / window.innerWidth - 0.5;
    pointer.y = e.clientY / window.innerHeight - 0.5;
  }, { passive: true });

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    knot.position.x = camera.aspect < 1 ? 0.6 : 2.8; // mobiel: object meer centraal
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  const clock = new Clock();
  renderer.setAnimationLoop(() => {
    if (!visible || document.hidden) return;
    const t = clock.getElapsedTime();
    knot.rotation.set(t * 0.25 + pointer.y * 0.6, t * 0.35 + pointer.x * 0.8, 0);
    gem.rotation.set(t * 0.6, t * 0.4, 0);
    gem.position.y = -1.8 + Math.sin(t * 1.2) * 0.25;
    renderer.render(scene, camera);
  });
}
