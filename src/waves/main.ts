import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CFL_LIMIT, WaveSolver } from '../../lib/wave/solver.ts';
import '../shared/theme.css';
import './waves.css';

const N = 160;
const SIZE = 10;
const HEIGHT = 0.9;

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const canvas = $<HTMLCanvasElement>('#pool');
const courant = $<HTMLInputElement>('#courant');
const damping = $<HTMLInputElement>('#damping');
const absorb = $<HTMLInputElement>('#absorb');
const status = $<HTMLElement>('#stability');
const pauseButton = $<HTMLButtonElement>('#pause');

const sim = new WaveSolver(N);
let tool = 'drop';
let scene3 = 'pool';
let paused = false;
let exploded = false;
let time = 0;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0e1512');
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
camera.position.set(0, 9, 10.5);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 6;
controls.maxDistance = 25;
controls.maxPolarAngle = Math.PI * 0.45;

// Height in the red channel, wall flag in the green channel.
const data = new Float32Array(N * N * 4);
const texture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType);
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(SIZE, SIZE, N - 1, N - 1),
  new THREE.ShaderMaterial({
    uniforms: { field: { value: texture }, scale: { value: HEIGHT }, texel: { value: 1 / N } },
    vertexShader: /* glsl */ `
      uniform sampler2D field; uniform float scale; uniform float texel;
      varying vec3 vNormalW; varying vec3 vPos; varying float vH; varying float vWall;
      float h(vec2 p) { return clamp(texture2D(field, p).r, -3.0, 3.0) * scale; }
      void main() {
        vec2 st = uv * (1.0 - texel) + 0.5 * texel;
        vec4 cell = texture2D(field, st);
        vWall = cell.g;
        vH = h(st);
        vec3 p = vec3(position.xy, vWall > 0.5 ? 0.45 : vH);
        float step = ${SIZE.toFixed(1)} * texel;
        vec3 n = normalize(vec3(h(st - vec2(texel, 0.0)) - h(st + vec2(texel, 0.0)), h(st - vec2(0.0, texel)) - h(st + vec2(0.0, texel)), 2.0 * step));
        vNormalW = normalize(mat3(modelMatrix) * n);
        vec4 world = modelMatrix * vec4(p, 1.0);
        vPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW; varying vec3 vPos; varying float vH; varying float vWall;
      void main() {
        vec3 n = normalize(vNormalW);
        vec3 view = normalize(cameraPosition - vPos);
        vec3 sun = normalize(vec3(-0.4, 0.8, 0.3));
        float fresnel = pow(1.0 - max(dot(n, view), 0.0), 3.0);
        vec3 color = mix(vec3(0.05, 0.22, 0.20), vec3(0.36, 0.62, 0.52), clamp(vH * 1.6 + 0.35, 0.0, 1.0));
        color += vec3(0.86, 0.47, 0.37) * clamp(vH - 0.25, 0.0, 1.0);
        color = mix(color, vec3(0.80, 0.87, 0.80), fresnel * 0.7);
        color *= 0.55 + 0.45 * max(dot(n, sun), 0.0);
        color += vec3(1.0, 0.93, 0.8) * pow(max(dot(reflect(-sun, n), view), 0.0), 90.0) * 0.8;
        if (vWall > 0.01) color = mix(color, vec3(0.89, 0.74, 0.46), clamp(vWall * 2.0, 0.0, 1.0));
        gl_FragColor = vec4(color, 1.0);
      }`,
  }),
);
water.rotation.x = -Math.PI / 2;
water.frustumCulled = false;
scene.add(water);
const rim = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(SIZE, 0.5, SIZE)), new THREE.LineBasicMaterial({ color: '#2b3b33' }));
scene.add(rim);

function setTool(next: string) {
  tool = next;
  controls.enabled = next === 'orbit';
  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === next)));
}

function readControls() {
  sim.courant = Number(courant.value);
  sim.damping = Number(damping.value);
  sim.boundary = absorb.checked ? 'absorb' : 'reflect';
  $('#courantOut').textContent = sim.courant.toFixed(3);
  const unstable = sim.courant > CFL_LIMIT;
  status.classList.toggle('unstable', unstable || exploded);
  status.textContent = exploded
    ? 'Blown up: errors grew at every step until the numbers became useless. Lower the time step and reset.'
    : unstable
      ? 'Above the stability limit. Watch the checkerboard noise take over.'
      : 'Stable: the time step satisfies the CFL condition.';
}

function loadScene(name: string) {
  scene3 = name;
  sim.reset();
  exploded = false;
  time = 0;
  history.length = 0;
  courant.value = name === 'blowup' ? '0.72' : '0.5';
  damping.value = name === 'pool' || name === 'blowup' ? '0.001' : '0.003';
  absorb.checked = name === 'slits';
  if (name === 'slits') {
    const row = Math.round(N * 0.38);
    for (let x = 0; x < N; x++) {
      const gap = Math.abs(x - N * 0.38) < 4 || Math.abs(x - N * 0.62) < 4;
      if (!gap) sim.setWall(x, row, true, 1);
    }
  }
  if (name === 'pool' || name === 'blowup') sim.drop(Math.round(N * 0.4), Math.round(N * 0.55), 1.2, 9);
  readControls();
}

function simulate() {
  if (scene3 === 'rain' && Math.random() < 0.09) sim.drop(Math.floor(Math.random() * N), Math.floor(Math.random() * N), 0.7, 4);
  for (let s = 0; s < 3; s++) {
    if (scene3 === 'slits') {
      // The source runs on simulation time, so its wavelength follows the Courant number.
      time += sim.courant;
      for (let x = 0; x < N; x++) sim.drive(x, 6, 0.35 * Math.sin((2 * Math.PI * time) / 14));
    }
    sim.step();
  }
}

const history: number[] = [];
const line = $<SVGPolylineElement>('#energy polyline');
function plotEnergy() {
  history.push(Math.max(0, sim.energy()));
  if (history.length > 200) history.shift();
  const max = Math.max(...history, 1e-9);
  line.setAttribute('points', history.map((e, i) => `${i},${39 - (e / max) * 37}`).join(' '));
}

const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
let dragging = false;
let lastDrop = 0;

function touch(event: PointerEvent) {
  const box = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), camera);
  if (!ray.ray.intersectPlane(plane, hit)) return;
  // The plane is rotated, so grid row 0 is at +z.
  const x = Math.floor((hit.x / SIZE + 0.5) * N);
  const y = Math.floor((0.5 - hit.z / SIZE) * N);
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  if (tool === 'drop') {
    if (event.timeStamp - lastDrop < 90) return;
    lastDrop = event.timeStamp;
    sim.drop(x, y, 0.9, 6);
  } else sim.setWall(x, y, tool === 'wall', tool === 'wall' ? 1 : 3);
}

canvas.addEventListener('pointerdown', (e) => {
  if (tool === 'orbit' || e.button !== 0) return;
  dragging = true;
  canvas.setPointerCapture(e.pointerId);
  lastDrop = -Infinity;
  touch(e);
});
canvas.addEventListener('pointermove', (e) => dragging && touch(e));
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => (dragging = false));

document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool!)));
document.querySelectorAll<HTMLButtonElement>('[data-scene]').forEach((b) => b.addEventListener('click', () => loadScene(b.dataset.scene!)));
for (const input of [courant, damping, absorb]) input.addEventListener('input', readControls);
pauseButton.addEventListener('click', () => {
  paused = !paused;
  pauseButton.textContent = paused ? 'Play' : 'Pause';
});
$('#reset').addEventListener('click', () => loadScene(scene3));

new ResizeObserver(() => {
  const { clientWidth: w, clientHeight: h } = canvas;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Keep the whole pool in view on narrow screens.
  camera.zoom = Math.min(1, camera.aspect / 1.4);
  camera.updateProjectionMatrix();
}).observe(canvas);

setTool('drop');
loadScene('pool');

renderer.setAnimationLoop(() => {
  if (!paused && !exploded) {
    simulate();
    plotEnergy();
    if (sim.maxAbs() > 30) {
      exploded = true;
      readControls();
    }
  }
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Number.isFinite(sim.u[i]) ? sim.u[i] : 0;
    data[i * 4 + 1] = sim.walls[i];
  }
  texture.needsUpdate = true;
  controls.update();
  renderer.render(scene, camera);
});
