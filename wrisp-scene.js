import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 0.9, 6.4);
camera.lookAt(0, 0, 0);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;

/* ── grayscale abstract background (so the glass refracts it) ── */
let bgTex = null, bgImg = null;
{
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d');
    x.filter = 'grayscale(1) contrast(1.3) brightness(0.92)';
    x.drawImage(img, 0, 0);
    bgImg = img;
    bgTex = new THREE.CanvasTexture(c);
    bgTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = bgTex;
    fitBg();
  };
  img.src = 'assets/bg.jpg';
}
scene.background = new THREE.Color(0x050505);
function fitBg() {
  if (!bgTex) return;
  const ca = innerWidth / innerHeight, ia = bgImg.width / bgImg.height;
  if (ca > ia) { bgTex.repeat.set(1, ia / ca); } else { bgTex.repeat.set(ca / ia, 1); }
  bgTex.repeat.multiplyScalar(0.92);
  bgTex.offset.set((1 - bgTex.repeat.x) / 2, (1 - bgTex.repeat.y) / 2);
  bgTex.userData.base = bgTex.offset.clone();
}

/* ── lights ── */
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); scene.add(key);
const rim = new THREE.DirectionalLight(0xffffff, 1.6); rim.position.set(-4, 2, -3); scene.add(rim);
scene.add(new THREE.AmbientLight(0xffffff, 0.15));

/* ── dimensions ── */
const L = 2.7;                // bottle length : wrist → just below elbow
const ARM_EXT = 0.55;         // arm continues past bottle
const rArm = x => {           // forearm taper: thin at wrist (−x), full near elbow (+x)
  const t = (x + L / 2) / L;
  return 0.29 + 0.13 * Math.pow(THREE.MathUtils.clamp(t, -0.3, 1.3), 0.9);
};

const root = new THREE.Group();
scene.add(root);
const model = new THREE.Group();
root.add(model);

/* ── forearm (smoked glass mannequin) ── */
{
  const pts = [];
  const x0 = -L / 2 - ARM_EXT, x1 = L / 2 + ARM_EXT, N = 60;
  const capR = 0.14;
  for (let i = 0; i <= N; i++) {
    const x = x0 + (x1 - x0) * (i / N);
    let r = rArm(x);
    const d0 = x - x0, d1 = x1 - x;
    const d = Math.min(d0, d1);
    if (d < capR) r *= Math.sqrt(1 - Math.pow(1 - d / capR, 2));
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), x));
  }
  const g = new THREE.LatheGeometry(pts, 96);
  g.rotateZ(-Math.PI / 2);
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x1a1a1a, roughness: 0.32, metalness: 0.0,
    clearcoat: 1, clearcoatRoughness: 0.2, sheen: 1, sheenColor: 0x777777, sheenRoughness: 0.5,
  });
  const arm = new THREE.Mesh(g, m);
  model.add(arm);
}

/* ── parametric soft-flask that hugs the forearm ── */
function flaskGeometry({ gap, A0, T0, p, shrink = 0, nu = 96, nv = 120 }) {
  const pos = [], idx = [];
  const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let j = 0; j <= nv; j++) {
    const t = j / nv;
    const v = 0.5 - 0.5 * Math.cos(Math.PI * t);            // cluster rings at ends
    const xr = (v - 0.5) * (L - shrink * 2);
    const e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * v - 1), 3.2)), 1 / 3.2);
    const A = A0 * (0.82 + 0.18 * Math.sin(Math.PI * v)) * e; // a bit wider mid-forearm
    const T = (T0 - shrink) * Math.pow(e, 0.6) * (0.78 + 0.22 * Math.sin(Math.PI * v));
    const r = rArm(xr) + gap + shrink * 0.5;
    for (let i = 0; i < nu; i++) {
      const s = (i / nu) * Math.PI * 2;
      const phi = (A - shrink) * sp(Math.cos(s), p);
      const rho = r + Math.max(T, 0.0005) * (0.5 + 0.5 * sp(Math.sin(s), p));
      pos.push(xr, rho * Math.cos(phi), rho * Math.sin(phi));
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * nu + i, b = j * nu + (i + 1) % nu, c = (j + 1) * nu + i, d = (j + 1) * nu + (i + 1) % nu;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const shellMat = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, transmission: 1, roughness: 0.28, thickness: 0.35, ior: 1.42,
  clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 1, envMapIntensity: 1.3,
  attenuationColor: 0xf2f2f2, attenuationDistance: 1.4, side: THREE.DoubleSide,
});
const waterMat = new THREE.MeshPhysicalMaterial({
  color: 0xe9e9e9, transmission: 1, roughness: 0.06, thickness: 0.6, ior: 1.33,
  attenuationColor: 0xbfbfbf, attenuationDistance: 0.9, envMapIntensity: 1.1,
});
const shell = new THREE.Mesh(flaskGeometry({ gap: 0.012, A0: 1.08, T0: 0.2, p: 0.42 }), shellMat);
const water = new THREE.Mesh(flaskGeometry({ gap: 0.012, A0: 1.08, T0: 0.2, p: 0.42, shrink: 0.03 }), waterMat);
model.add(water, shell);

/* ── elastic straps (matte black, wrap under the arm) ── */
const strapMat = new THREE.MeshPhysicalMaterial({ color: 0x0c0c0c, roughness: 0.55, sheen: 1, sheenColor: 0x555555, sheenRoughness: 0.6 });
function strap(xc, width) {
  const r0 = rArm(xc) + 0.004, th = 0.028, A = 0.95;
  const pos = [], idx = [], nu = 40, nphi = 90;
  for (let j = 0; j <= nphi; j++) {
    const phi = A + (Math.PI * 2 - 2 * A) * (j / nphi);
    for (let i = 0; i < nu; i++) {
      const s = (i / nu) * Math.PI * 2;
      const c = Math.cos(s), sn = Math.sin(s);
      const x = xc + (width / 2) * Math.sign(c) * Math.pow(Math.abs(c), 0.3);
      const rho = r0 + th * (0.5 + 0.5 * Math.sign(sn) * Math.pow(Math.abs(sn), 0.3));
      pos.push(x, rho * Math.cos(phi), rho * Math.sin(phi));
    }
  }
  for (let j = 0; j < nphi; j++) for (let i = 0; i < nu; i++) {
    const a = j * nu + i, b = j * nu + (i + 1) % nu, c = (j + 1) * nu + i, d = (j + 1) * nu + (i + 1) % nu;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, strapMat);
}
model.add(strap(-L / 2 + 0.38, 0.2), strap(0.05, 0.16), strap(L / 2 - 0.38, 0.2));

/* ── cap + bite valve near the wrist ── */
{
  const cap = new THREE.Group();
  const xc = -L / 2 + 0.42;
  const top = rArm(xc) + 0.012 + 0.2 * 0.9;
  const grey = new THREE.MeshPhysicalMaterial({ color: 0x5a5a5a, roughness: 0.35, metalness: 0.2, clearcoat: 0.6 });
  const dark = new THREE.MeshPhysicalMaterial({ color: 0x222222, roughness: 0.4, metalness: 0.3 });
  const rubber = new THREE.MeshPhysicalMaterial({
    color: 0xf4f4f4, roughness: 0.38, transmission: 0.35, thickness: 0.2, sheen: 1, sheenColor: 0xffffff,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.05, 64), grey);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 24, 64), dark);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.03;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.08, 48), grey);
  collar.position.y = 0.07;
  const vp = [
    [0.0001, 0], [0.065, 0], [0.068, 0.06], [0.052, 0.09], [0.05, 0.17], [0.062, 0.2], [0.06, 0.24],
    [0.04, 0.27], [0.0001, 0.275],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const valve = new THREE.Mesh(new THREE.LatheGeometry(vp, 48), rubber);
  valve.position.y = 0.1;
  cap.add(base, ring, collar, valve);
  cap.position.set(xc, top - 0.01, 0);
  cap.rotation.z = 0.38;  // tilt toward the wrist
  cap.rotation.x = -0.18;
  model.add(cap);
}

model.rotation.set(0.08, 0, 0);

/* ── scroll choreography ── */
const K = [ // per section: x, y, scale, rotY, rotX, rotZ
  { x: 0.0, y: 0.55, s: 1.0, ry: -0.55, rx: 0.32, rz: 0.0 },
  { x: 1.05, y: 0.0, s: 0.95, ry: -0.12, rx: 0.42, rz: 0.18 },
  { x: -1.1, y: -0.05, s: 1.15, ry: 0.85, rx: 0.5, rz: -0.12 },
  { x: 0.0, y: 0.55, s: 1.05, ry: -1.6, rx: 0.25, rz: 0.0 },
  { x: 0.0, y: 0.05, s: 1.15, ry: -2.9, rx: 0.55, rz: 0.08 },
  { x: 0.0, y: 0.75, s: 0.8, ry: -3.9, rx: 0.3, rz: 0.0 },
];
const secs = [...document.querySelectorAll('section')];
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function scrollPose() {
  const vh = innerHeight;
  let f = 0;
  secs.forEach((s, i) => { const top = s.offsetTop; if (scrollY + vh * 0.5 >= top) f = i + Math.min(1, Math.max(0, (scrollY + vh * 0.5 - top) / s.offsetHeight)); });
  f = Math.max(0, f - 0.5);
  if (!isFinite(f)) f = 0;
  const i = Math.max(0, Math.min(K.length - 1, Math.floor(f) || 0)), j = Math.min(K.length - 1, i + 1), t = ease(f - i);
  const o = {};
  for (const k in K[0]) o[k] = K[i][k] + (K[j][k] - K[i][k]) * t;
  return o;
}

/* ── drag to spin ── */
let drag = null, spin = 0, spinV = 0, tilt = 0;
canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  spinV = (e.clientX - drag.x) * 0.008; spin += spinV;
  tilt = THREE.MathUtils.clamp(tilt + (e.clientY - drag.y) * 0.004, -0.6, 0.6);
  drag = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => drag = null);
addEventListener('wheel', e => { window.scrollBy(0, 0); }, { passive: true });

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 48 : 32;
  camera.updateProjectionMatrix();
  fitBg();
}
addEventListener('resize', resize); resize();

const cur = { ...K[0] };
const clock = new THREE.Clock();
function frame() {
  const t = clock.getElapsedTime();
  const tgt = scrollPose();
  const narrow = innerWidth / innerHeight < 1 ? 0.35 : 1;
  for (const k in cur) cur[k] += (tgt[k] - cur[k]) * 0.07;
  if (!drag) { spinV *= 0.94; spin += spinV; tilt *= 0.95; }
  const m = window.__mouse || { x: 0, y: 0 };
  root.position.set(cur.x * narrow, cur.y + Math.sin(t * 0.9) * 0.04, 0);
  root.scale.setScalar(cur.s * (narrow < 1 ? 0.7 : 1));
  root.rotation.set(cur.rx + tilt + m.y * 0.12, cur.ry + spin + m.x * 0.25 + Math.sin(t * 0.35) * 0.06, cur.rz);
  if (bgTex && bgTex.userData.base) {
    bgTex.offset.set(bgTex.userData.base.x - m.x * 0.02, bgTex.userData.base.y + m.y * 0.02 + Math.min(scrollY / document.body.scrollHeight, 1) * 0.03);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
