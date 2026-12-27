// 機甲庫：12 款原創機械人（自己設計，唔係任何動畫 / 電影 / 玩具入面嘅機體）
// 每個關節一個 group；同一關節嘅零件合併成一件（顏色放喺頂點），所以款式多都唔會窒
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';

const PI = Math.PI, V3 = THREE.Vector3;
// a 裝甲、m 主色、c 強調色、t 金屬邊、g 發光、f / f2 羽毛根 / 尖
export const MECHS = [
  { name: '天翼號', desc: '推進翼・長劍', a: '#eaf1f4', m: '#0d6b85', c: '#ff7a1a', t: '#b9c6cc', g: '#5ef2ff', head: 'wing', back: 'jet', sh: 'square', wp: 'sword' },
  { name: '烈焰號', desc: '重裝・反應爐鐵鎚', a: '#8d9ea7', m: '#3a4a52', c: '#ff6d00', t: '#ffab00', g: '#ff9100', head: 'heavy', back: 'stack', sh: 'round', wp: 'hammer', bulk: 1.22 },
  { name: '暗影號', desc: '忍者・雙短刀', a: '#2b373d', m: '#14181c', c: '#00bfa5', t: '#90a4ae', g: '#1de9b6', head: 'ninja', back: 'fins', sh: 'blade', wp: 'daggers', bulk: 0.86 },
  { name: '聖羽天使', desc: '四片白羽毛翼・光槍', a: '#fafafa', m: '#d9d4ee', c: '#8e7cc3', t: '#e8c15a', g: '#ffe57f', head: 'angel', back: 'feather', sh: 'round', wp: 'lance', f: '#ffffff', f2: '#dfe6ff' },
  { name: '黑羽鴉皇', desc: '黑羽毛翼・雙彎刀', a: '#2a2730', m: '#17151c', c: '#7b1fa2', t: '#a7a2b5', g: '#ff1744', head: 'raven', back: 'feather', sh: 'blade', wp: 'sabers', f: '#2b2735', f2: '#5b2a86', bulk: 0.95 },
  { name: '烈火鳳凰', desc: '火焰羽翼・鳳凰尾', a: '#b71c1c', m: '#7f1010', c: '#ff8f00', t: '#ffd54f', g: '#ffea00', head: 'phoenix', back: 'feather', sh: 'square', wp: 'fan', f: '#d32f2f', f2: '#ffca28', tail: 1 },
  { name: '翠龍騎士', desc: '龍頭・龍翼・長槍', a: '#2e7d4f', m: '#14492e', c: '#c9a227', t: '#ffd75e', g: '#76ff03', head: 'dragon', back: 'dragon', sh: 'spike', wp: 'lance' },
  { name: '赤鬼武士', desc: '武士盔甲・大太刀', a: '#8e1b1b', m: '#23262b', c: '#d8b04a', t: '#f0cf72', g: '#ff5252', head: 'samurai', back: 'flags', sh: 'samurai', wp: 'katana' },
  { name: '重砲王', desc: '雙肩巨砲・機關砲', a: '#7a8450', m: '#444b2c', c: '#c8b560', t: '#b9bfae', g: '#ff7043', head: 'scope', back: 'guns', sh: 'square', wp: 'gatling', bulk: 1.18 },
  { name: '冰晶騎士', desc: '冰晶背刺・大盾', a: '#dff3fb', m: '#3f7fae', c: '#7fd4f5', t: '#cfd8dc', g: '#40e0ff', head: 'ice', back: 'crystal', sh: 'spike', wp: 'shield' },
  { name: '雷霆金獅', desc: '獅子胸甲・雷鼓環', a: '#e0a92e', m: '#5d3a12', c: '#f5f0e1', t: '#fff0b8', g: '#40c4ff', head: 'lion', back: 'drums', sh: 'round', wp: 'claws', bulk: 1.12 },
  { name: '星河戰士', desc: '圓盔・六架浮游砲', a: '#e7e4f2', m: '#3d2c8d', c: '#ff4fa3', t: '#b7b3d9', g: '#ff80ff', head: 'star', back: 'orbit', sh: 'round', wp: 'rifle' },
];

// ---------- 幾何 ----------
// 切角裝甲塊：下面 w0×d0、上面 w1×d1、高 h；四邊切角 + 上下倒角；頂可以向前後移 oz
function plate(w0, d0, w1, d1, h, oz = 0, c = 0.2, b = 0.14) {
  const ring = (w, d, y, z) => { const x = w / 2, q = d / 2, k = Math.min(w, d) * c; return [[x - k, q], [x, q - k], [x, k - q], [x - k, -q], [k - x, -q], [-x, k - q], [-x, q - k], [k - x, q]].map(([u, v]) => [u, y, v + z]); };
  const e = Math.min(b, h * 0.3), in0 = Math.max(0.2, 1 - 2 * e / Math.min(w0, d0)), in1 = Math.max(0.2, 1 - 2 * e / Math.min(w1, d1));
  const R = [ring(w0 * in0, d0 * in0, -h / 2, 0), ring(w0, d0, -h / 2 + e, oz * e / h), ring(w1, d1, h / 2 - e, oz * (1 - e / h)), ring(w1 * in1, d1 * in1, h / 2, oz)], T = [];
  for (let i = 0; i < 3; i++) for (let k = 0; k < 8; k++) { const n = (k + 1) % 8; T.push([R[i][k], R[i][n], R[i + 1][k]], [R[i][n], R[i + 1][n], R[i + 1][k]]); }
  for (let k = 1; k < 7; k++) { T.push([R[0][0], R[0][k + 1], R[0][k]], [R[3][0], R[3][k], R[3][k + 1]]); }
  return facets(T);
}
function facets(T) {
  const C = [0, 0, 0]; let n = 0; T.forEach(t => t.forEach(p => { n++; for (let i = 0; i < 3; i++) C[i] += p[i]; })); for (let i = 0; i < 3; i++) C[i] /= n;
  const P = [], N = [], U = [], a = new V3(), b = new V3(), m = new V3();
  T.forEach(([p, q, r]) => {
    a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]); a.cross(b); if (a.lengthSq() < 1e-10) return; a.normalize();
    m.set((p[0] + q[0] + r[0]) / 3 - C[0], (p[1] + q[1] + r[1]) / 3 - C[1], (p[2] + q[2] + r[2]) / 3 - C[2]); if (a.dot(m) < 0) { a.negate(); [q, r] = [r, q]; }
    [p, q, r].forEach(v => { P.push(...v); N.push(a.x, a.y, a.z); U.push(...(Math.abs(a.x) > 0.7 ? [v[2], v[1]] : Math.abs(a.y) > 0.7 ? [v[0], v[2]] : [v[0], v[1]]).map(w => w / 6 + 0.5)); });
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return g;
}
// 沿 +y 伸出嘅刀鋒 / 羽毛 / 晶體：截面係菱形，prof = [[t, 闊度], ...]
function blade(L, W, th, prof, bend = 0) {
  const T = [], S = prof.map(([t, w]) => { const y = t * L, z = bend * t * t; return [[w * W / 2, y, z], [0, y, z + th / 2 * Math.min(1, w + 0.15)], [-w * W / 2, y, z], [0, y, z - th / 2 * Math.min(1, w + 0.15)]]; });
  for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; T.push([S[i][k], S[i][n], S[i + 1][k]], [S[i][n], S[i + 1][n], S[i + 1][k]]); }
  const g = facets(T); if (prof === FEATHER) g.attributes.uv.array.fill(0.031);   // 羽毛冇裝甲接縫
  return g;
}
const FEATHER = [[0, 0.16], [0.08, 0.62], [0.35, 1], [0.7, 0.95], [0.9, 0.62], [1, 0.06]], SWORD = [[0, 0.8], [0.06, 1], [0.86, 0.86], [1, 0.02]], SHARD = [[0, 0.7], [0.25, 1], [1, 0.02]];

class Part {   // 一個關節
  constructor(pal) { this.pal = pal; this.solid = []; this.glow = []; }
  add(g, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, col2 = null) {
    if (g.index) g = g.toNonIndexed(); g = g.clone();
    if (col === 'g') { place(g, x, y, z, rx, ry, rz); this.glow.push(g); return this; }
    const A = new THREE.Color(this.pal[col] || col), B = col2 ? new THREE.Color(this.pal[col2] || col2) : A, p = g.attributes.position, C = new Float32Array(p.count * 3); g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = (g.boundingBox.max.y - y0) || 1;
    for (let i = 0; i < p.count; i++) { const t = col2 ? (p.getY(i) - y0) / h : 0; C[i * 3] = A.r + (B.r - A.r) * t; C[i * 3 + 1] = A.g + (B.g - A.g) * t; C[i * 3 + 2] = A.b + (B.b - A.b) * t; }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); place(g, x, y, z, rx, ry, rz); this.solid.push(g); return this;
  }
  p(w0, d0, w1, d1, h, col, x, y, z, o = {}) { return this.add(plate(w0, d0, w1, d1, h, o.oz, o.c, o.b), col, x, y, z, o.rx, o.ry, o.rz); }
  cyl(r0, r1, h, col, x, y, z, rx = 0, ry = 0, rz = 0, seg = 14) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), col, x, y, z, rx, ry, rz); }
  sph(r, col, x, y, z, sx = 1, sy = 1, sz = 1) { const g = new THREE.SphereGeometry(r, 14, 10); g.scale(sx, sy, sz); return this.add(g, col, x, y, z); }
  ring(r, t, col, x, y, z, rx = 0, ry = 0, rz = 0, arc = PI * 2) { return this.add(new THREE.TorusGeometry(r, t, 8, 30, arc), col, x, y, z, rx, ry, rz); }
  noz(r, x, y, z, rx = 0) { const m = new THREE.Matrix4().makeRotationX(rx); [['cyl', r * 0.62, r, r * 1.1, 'd', 0], ['cyl', r * 0.8, r * 0.8, r * 0.12, 'g', -r * 0.53]].forEach(([, a, b, h, c, dy]) => { const v = new V3(0, dy, 0).applyMatrix4(m); this.cyl(a, b, h, c, x + v.x, y + v.y, z + v.z, rx); }); return this; }
  out(group, solidM, glowM) {
    [[this.solid, solidM], [this.glow, glowM]].forEach(([l, m]) => { if (!l.length) return; if (m === glowM) l = l.map(g => { const h = new THREE.BufferGeometry(); h.setAttribute('position', g.attributes.position); h.setAttribute('normal', g.attributes.normal); return h; }); const o = new THREE.Mesh(mergeGeometries(l, false), m); o.castShadow = m === solidM; group.add(o); }); return group;
  }
}
function place(g, x, y, z, rx = 0, ry = 0, rz = 0) { g.applyMatrix4(new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(1, 1, 1))); }

let SKIN = null;
const glowCache = new Map();
function mats(P) {
  if (!SKIN) {
    const t = TX.canvasTex(512, 512, (g, w, h) => {   // 裝甲接縫、螺絲、磨損
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
      g.strokeStyle = 'rgba(20,26,32,.42)'; g.lineWidth = 2.5;
      for (let i = 0; i < 15; i++) { const x = Math.floor(r() * 16) * 32, y = Math.floor(r() * 16) * 32, a = 64 + Math.floor(r() * 4) * 32, b = 48 + Math.floor(r() * 3) * 32; g.beginPath(); g.moveTo(x, y); g.lineTo(x + a, y); g.lineTo(x + a + 18, y + 18); g.lineTo(x + a + 18, y + b); g.stroke(); }
      g.fillStyle = 'rgba(20,26,32,.4)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(r() * w, r() * h, 2.6, 0, 7); g.fill(); }
      for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(40,45,50,${r() * 0.1})`; g.fillRect(r() * w, r() * h, 4 + r() * 60, 2 + r() * 10); }
    });
    SKIN = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, metalness: 0.42, roughness: 0.38, envMapIntensity: 1.1 });
  }
  if (!glowCache.has(P.g)) glowCache.set(P.g, new THREE.MeshStandardMaterial({ color: P.g, emissive: P.g, emissiveIntensity: 1.6, roughness: 0.4 }));
  return [SKIN, glowCache.get(P.g)];
}

// ---------- 頭（12 款）----------
const HEADS = {
  base(k, P, v = 1) { k.p(2.1, 2.3, 1.7, 1.9, 2, 'a', 0, 0.7, 0); k.p(1.3, 0.7, 1.5, 0.8, 0.9, 't', 0, 0.05, 0.95); if (v) k.p(1.75, 0.35, 1.75, 0.35, 0.36, 'g', 0, 0.82, 1.05); k.p(2.3, 0.5, 2.2, 0.5, 0.34, 'm', 0, 1.2, 1.0, { rx: -0.25 }); },
  wing(k, P) { this.base(k, P); [-1, 1].forEach(s => { k.add(blade(2.7, 0.75, 0.2, SWORD), 'm', s * 1.05, 0.8, 0, -0.75, 0, s * -0.42); k.cyl(0.5, 0.5, 0.35, 't', s * 1.1, 0.7, 0, 0, 0, PI / 2); }); k.add(blade(1.9, 1.3, 0.25, SHARD), 'c', 0, 1.3, 0.2, -0.65, PI / 2, 0); },
  heavy(k) { k.sph(1.45, 'a', 0, 0.55, 0, 1.15, 0.92, 1.1); k.ring(1.5, 0.22, 'm', 0, 0.55, 0.05, PI / 2); k.p(2.2, 0.5, 2.0, 0.5, 0.42, 'g', 0, 0.72, 1.42); k.p(2.7, 1.5, 2.3, 1.2, 0.8, 'm', 0, -0.35, 0.65); [-1, 1].forEach(s => { k.cyl(0.42, 0.42, 1.3, 't', s * 1.6, 0.4, 0.5, PI / 2); k.cyl(0.05, 0.08, 1.9, 'd', s * 1.35, 1.8, -0.4, 0, 0, s * -0.15); }); },
  ninja(k) { k.p(1.9, 2.2, 1.4, 1.9, 2.1, 'm', 0, 0.7, 0); k.p(1.5, 0.3, 1.6, 0.3, 0.2, 'g', 0, 0.85, 1.12); k.p(1.8, 0.4, 1.4, 0.4, 0.8, 'a', 0, 1.35, 0.98, { rx: -0.2 }); k.p(1.6, 0.6, 1.2, 0.5, 1.0, 'a', 0, 0.1, 0.9); [-1, 1].forEach(s => { k.add(blade(2.6, 0.45, 0.16, SWORD), 't', s * 0.5, 1.6, 0.7, -0.15, 0, s * -0.75); k.add(blade(5, 0.95, 0.1, FEATHER, -1), 'c', s * 0.5, 0.5, -1.1, -2.2, 0, s * -0.2); }); },
  angel(k, P) { this.base(k, P); k.ring(2.5, 0.16, 't', 0, 1.5, -1.3); k.ring(2.15, 0.07, 'g', 0, 1.5, -1.3); for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; k.add(blade(i % 3 ? 0.6 : 1.1, 0.24, 0.1, SHARD), 't', Math.sin(a) * 2.55, 1.5 + Math.cos(a) * 2.55, -1.3, 0, 0, -a); } [-1, 1].forEach(s => [0, 1, 2].forEach(i => k.add(blade(1.9 - i * 0.35, 0.55, 0.12, FEATHER), 'f', s * 1.05, 0.8 - i * 0.32, -0.1, -0.7, 0, s * (-0.55 - i * 0.3), 'f2'))); k.sph(0.24, 'c', 0, 1.75, 0.92); },
  raven(k, P) { this.base(k, P, 0); k.add(blade(2.4, 1.5, 1.0, SHARD), 'm', 0, 0.75, 0.75, 1.75, 0, 0); [-1, 1].forEach(s => { k.p(0.75, 0.2, 0.55, 0.2, 0.24, 'g', s * 0.55, 0.95, 1.2, { rz: s * 0.4, ry: s * 0.45 }); }); for (let i = -2; i <= 2; i++) k.add(blade(2.9 - Math.abs(i) * 0.45, 0.6, 0.14, FEATHER, -0.5), 'f', i * 0.32, 1.5, -0.2, -0.95, 0, -i * 0.24, 'f2'); },
  phoenix(k, P) { this.base(k, P); k.add(blade(1.5, 0.95, 0.7, SHARD), 't', 0, 0.55, 1.0, 1.9, 0, 0); for (let i = -3; i <= 3; i++) k.add(blade(3.6 - Math.abs(i) * 0.5, 0.62, 0.16, FEATHER, -0.9), 'f', i * 0.24, 1.5, 0.3 - Math.abs(i) * 0.15, -0.5, 0, -i * 0.26, 'f2'); },
  dragon(k) { k.p(2.2, 2.6, 1.7, 2.2, 1.7, 'a', 0, 0.9, -0.1); k.p(1.7, 2.6, 1.3, 2.3, 0.85, 'a', 0, 0.9, 1.6, { rx: 0.12 }); k.p(1.4, 2.2, 1.6, 2.2, 0.45, 'm', 0, 0.12, 1.35, { rx: 0.3 }); [-1, 1].forEach(s => { k.p(0.2, 0.7, 0.2, 0.5, 0.32, 'g', s * 0.86, 1.35, 0.9, { rx: 0.2 }); k.add(blade(3.6, 0.62, 0.62, [[0, 1], [0.5, 0.65], [1, 0.03]], -1.1), 't', s * 0.7, 1.6, -0.5, -1.0, 0, s * -0.32); [0, 1, 2].forEach(i => k.add(blade(0.42, 0.2, 0.2, SHARD), 'c', s * 0.55, 0.5, 1.2 + i * 0.5, PI, 0, 0)); k.add(blade(2.6, 0.12, 0.1, SWORD, 0.9), 'c', s * 0.6, 0.9, 2.6, -0.4, 0, s * -1.2); }); for (let i = 0; i < 4; i++) k.add(blade(1.2 - i * 0.15, 0.7, 0.16, SHARD), 'c', 0, 1.6, 0.4 - i * 0.6, -0.7, PI / 2, 0); },
  samurai(k, P) { this.base(k, P); k.sph(1.42, 'm', 0, 1.25, -0.1, 1.05, 0.78, 1.12); k.ring(1.62, 0.3, 'a', 0, 1.0, -0.15, PI / 2); [0, 1, 2].forEach(i => { const g = new THREE.CylinderGeometry(1.7 + i * 0.32, 2.0 + i * 0.32, 0.45, 18, 1, true, PI * 0.42, PI * 1.16); k.add(g, i % 2 ? 'm' : 'a', 0, 0.75 - i * 0.42, -0.15); }); [-1, 1].forEach(s => k.add(blade(3.9, 0.7, 0.18, [[0, 0.7], [0.4, 1], [1, 0.03]], 0.2), 't', s * 0.25, 1.4, 1.15, 0.05, 0, s * -0.72)); k.sph(0.36, 'g', 0, 1.55, 1.25); k.p(1.2, 0.5, 1.5, 0.6, 0.6, 'c', 0, -0.05, 1.15); },
  scope(k) { k.p(2.7, 2.5, 2.4, 2.2, 1.7, 'a', 0, 0.6, 0); k.cyl(0.72, 0.78, 0.8, 'd', 0.35, 0.75, 1.3, PI / 2); k.cyl(0.52, 0.52, 0.12, 'g', 0.35, 0.75, 1.72, PI / 2); k.p(0.7, 0.4, 0.7, 0.4, 0.3, 'g', -0.8, 0.85, 1.2); k.p(2.9, 0.8, 2.6, 0.7, 0.35, 'm', 0, 1.45, 0.75); k.cyl(0.06, 0.06, 2.6, 'd', -1.25, 2.4, -0.6); k.cyl(0.4, 0.4, 0.9, 'm', 1.5, 0.7, -0.1, 0, 0, PI / 2); },
  ice(k, P) { this.base(k, P); [-2, -1, 0, 1, 2].forEach(i => k.add(blade(i ? 2.4 - Math.abs(i) * 0.4 : 3.2, 0.62, 0.5, SHARD), i % 2 ? 'c' : 'g', i * 0.42, 1.4, 0.35 - Math.abs(i) * 0.2, -0.15, 0, -i * 0.24)); [-1, 1].forEach(s => k.add(blade(1.8, 0.6, 0.5, SHARD), 'c', s * 1.0, 0.7, -0.2, -0.9, 0, s * -0.7)); },
  lion(k, P) { this.base(k, P, 0); for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; k.add(blade(i % 2 ? 1.7 : 2.3, 0.95, 0.35, SHARD), i % 2 ? 'm' : 'a', Math.sin(a) * 1.1, 0.75 + Math.cos(a) * 1.1, -0.35, -0.28, 0, -a); } k.p(1.3, 1.1, 1.0, 0.9, 0.8, 'c', 0, 0.35, 1.35); k.p(0.6, 0.3, 0.7, 0.3, 0.26, 'd', 0, 0.72, 1.86); [-1, 1].forEach(s => { k.p(0.62, 0.25, 0.5, 0.25, 0.26, 'g', s * 0.52, 1.05, 1.18, { rz: s * 0.3 }); k.add(blade(0.55, 0.2, 0.2, SHARD), 't', s * 0.35, 0.15, 1.75, PI, 0, 0); k.sph(0.45, 'a', s * 0.95, 1.95, 0.2, 1, 1, 0.5); }); },
  star(k) { k.sph(1.45, 'a', 0, 0.75, 0, 0.98, 1, 1.05); const g = new THREE.SphereGeometry(1.5, 18, 10, -0.95 + PI / 2 - PI, 1.9, 1.05, 0.72); g.rotateY(PI); k.add(g, 'g', 0, 0.75, 0.06); k.p(1.5, 0.7, 1.2, 0.6, 0.6, 't', 0, -0.35, 0.95); [-1, 1].forEach(s => { k.cyl(0.55, 0.65, 0.4, 'm', s * 1.45, 0.75, 0, 0, 0, s * PI / 2); k.add(blade(2.6, 0.32, 0.3, SWORD), 'c', s * 1.55, 0.8, -0.1, -0.35, 0, s * -0.22); }); },
};

// ---------- 羽毛翼：翼骨 + 三層羽毛 ----------
function featherWing(k, s, sc, lift, n) {
  const bone = t => (t < 0.45 ? [t / 0.45 * 4.4, t / 0.45 * 3.9] : [4.4 + (t - 0.45) / 0.55 * 5.4, 3.9 + Math.sin((t - 0.45) / 0.55 * PI * 0.62) * 1.5]).map(v => v * sc);
  const lay = (cnt, l0, l1, w, z, a0, a1, t0, t1, c1, c2) => { for (let i = 0; i < cnt; i++) { const u = i / (cnt - 1), t = t0 + (t1 - t0) * u, [x, y] = bone(t), L = (l0 + (l1 - l0) * Math.sin(u * PI * 0.55)) * sc, a = a0 + (a1 - a0) * u ** 1.15 + lift * u; k.add(blade(L, w * sc, 0.2, FEATHER, -0.5 * sc), c1, s * x, y, z - u * 0.25 + (i % 2) * 0.09, 0, 0, s * -(PI - a), c2); } };
  lay(n, 6.2, 12.2, 1.9, 0, 0.02, 2.15, 0.1, 1, 'f', 'f2');              // 主羽
  lay(n - 1, 4.2, 7.0, 1.7, 0.28, 0.0, 1.95, 0.05, 0.96, 'f', 'f2');     // 副羽
  lay(n, 2.1, 3.5, 1.45, 0.55, -0.05, 1.8, 0.02, 0.98, 'f', 'f');         // 覆羽
  for (let i = 0; i < 6; i++) { const [x0, y0] = bone(i / 6), [x1, y1] = bone((i + 1) / 6), l = Math.hypot(x1 - x0, y1 - y0); k.add(plate((1.15 - i * 0.13) * sc, 1.0 * sc, (1.05 - i * 0.13) * sc, 0.9 * sc, l + 0.25), i % 2 ? 't' : 'a', s * (x0 + x1) / 2, (y0 + y1) / 2, 0.6, 0, 0, s * -Math.atan2(x1 - x0, y1 - y0)); }
  const [jx, jy] = bone(0.45); k.sph(0.55 * sc, 'g', s * jx, jy, 0.95);
}
// ---------- 武器（握喺右手，向前）----------
const WEAPONS = {
  sword(k) { k.cyl(0.24, 0.24, 2.4, 'd', 0, 0, 0, PI / 2); k.p(2.3, 0.6, 2.3, 0.6, 0.5, 't', 0, 0, 1.3, { rx: PI / 2 }); k.add(blade(12, 1.25, 0.34, SWORD), 'a', 0, 0, 1.4, PI / 2, 0, 0); k.add(blade(10.6, 0.34, 0.42, SWORD), 'g', 0, 0, 1.6, PI / 2, 0, 0); },
  hammer(k) { k.cyl(0.28, 0.28, 11, 'd', 0, 0, 2.6, PI / 2); k.p(3.4, 3.4, 3.4, 3.4, 5.4, 'm', 0, 0, 7.6); [-1, 1].forEach(s => { k.p(3.8, 3.8, 3.8, 3.8, 0.8, 'c', 0, s * 2.7, 7.6); k.noz(0.9, 0, s * 1, 5.7, -PI / 2); }); k.ring(1.75, 0.2, 'g', 0, 0, 7.6, PI / 2); },
  daggers(k) { k.cyl(0.2, 0.2, 1.8, 'd', 0, 0, 0, PI / 2); k.add(blade(5.6, 0.85, 0.24, SWORD, -0.5), 't', 0, 0, 0.8, PI / 2, 0, 0); k.add(blade(5, 0.2, 0.3, SWORD, -0.5), 'g', 0, 0.02, 0.85, PI / 2, 0, 0); },
  lance(k) { k.cyl(0.22, 0.22, 15, 't', 0, 0, 1.5, PI / 2); k.cyl(1.1, 0.45, 1.4, 'a', 0, 0, 7.4, PI / 2); k.add(blade(6.4, 1.6, 0.6, [[0, 0.5], [0.22, 1], [1, 0.02]]), 't', 0, 0, 8, PI / 2, 0, 0); k.add(blade(5.2, 0.5, 0.75, SHARD), 'g', 0, 0, 8.2, PI / 2, 0, 0); [-1, 1].forEach(s => k.add(blade(2.6, 0.8, 0.3, SHARD, 0.4), 'c', s * 0.4, 0, 8, PI / 2, 0, s * -0.8)); k.sph(0.42, 'g', 0, 0, -6); },
  sabers(k) { k.cyl(0.2, 0.2, 1.9, 'd', 0, 0, 0, PI / 2); k.ring(0.75, 0.13, 't', 0, 0, 0.9); k.add(blade(8.4, 1.0, 0.22, [[0, 0.6], [0.5, 1], [0.85, 0.75], [1, 0.03]], -2.4), 't', 0, 0, 0.9, PI / 2, 0, 0); k.add(blade(7.6, 0.24, 0.3, SWORD, -2), 'g', 0, 0.12, 1, PI / 2, 0, 0); },
  fan(k) { k.cyl(0.2, 0.26, 2, 'd', 0, 0, 0, PI / 2); for (let i = -4; i <= 4; i++) k.add(blade(6.6, 1.35, 0.14, FEATHER), 'f', 0, i * 0.03, 0.8, PI / 2, 0, 0).solid[k.solid.length - 1].applyMatrix4(new THREE.Matrix4().makeRotationY(i * 0.2)); k.sph(0.5, 'g', 0, 0, 1); },
  katana(k) { k.cyl(0.22, 0.22, 3.2, 'm', 0, 0, -0.4, PI / 2); k.cyl(0.85, 0.85, 0.2, 't', 0, 0, 1.3, PI / 2); k.add(blade(14, 0.85, 0.26, [[0, 0.9], [0.9, 0.85], [1, 0.03]], -1.5), 's', 0, 0, 1.4, PI / 2, 0, 0); k.add(blade(13, 0.16, 0.3, SWORD, -1.4), 'g', 0, -0.32, 1.5, PI / 2, 0, 0); },
  gatling(k) { k.p(1.9, 1.9, 1.9, 1.9, 3.4, 'm', 0, 0, 1, { rx: PI / 2 }); for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; k.cyl(0.2, 0.2, 6, 'd', Math.cos(a) * 0.58, Math.sin(a) * 0.58, 5.4, PI / 2, 0, 0, 8); } [3.6, 6, 8.2].forEach(z => k.ring(0.78, 0.14, 't', 0, 0, z)); k.cyl(0.95, 0.95, 1.9, 'c', 0, -1.7, 0.6, 0, 0, PI / 2); },
  shield(k) { k.cyl(0.24, 0.24, 2.2, 'd', 0, 0, 0, PI / 2); k.p(1.9, 0.6, 1.9, 0.6, 0.45, 't', 0, 0, 1.2, { rx: PI / 2 }); k.add(blade(10, 1.7, 0.8, [[0, 0.7], [0.3, 1], [1, 0.02]]), 'c', 0, 0, 1.3, PI / 2, 0, 0); k.add(blade(8.4, 0.6, 1.0, SHARD), 'g', 0, 0, 1.5, PI / 2, 0, 0); },
  claws(k) { [-0.7, 0, 0.7].forEach(x => { k.add(blade(4.6, 0.65, 0.4, SHARD, -0.8), 't', x, 0.6, 1.0, PI / 2, 0, 0); k.add(blade(3.8, 0.18, 0.46, SHARD, -0.7), 'g', x, 0.62, 1.1, PI / 2, 0, 0); }); k.p(2.6, 1.1, 2.6, 1.1, 1.3, 'm', 0, 0.6, 0.6); },
  rifle(k) { k.p(1.2, 1.9, 1.2, 1.7, 5.2, 'a', 0, 0.2, 1.4, { rx: PI / 2 }); k.p(1.35, 1.0, 1.35, 1.0, 3, 'm', 0, 0.9, 1.6, { rx: PI / 2 }); k.cyl(0.34, 0.42, 5, 't', 0, 0.35, 6.2, PI / 2); k.cyl(0.5, 0.5, 0.7, 'g', 0, 0.35, 8.8, PI / 2); k.cyl(0.32, 0.32, 1.6, 'd', 0, 1.65, 1.2, PI / 2); k.p(0.9, 0.7, 0.9, 0.7, 1.8, 'd', 0, -1.1, 2.4); },
};

const TPL = new Map();   // 每款只砌一次；之後只係複製關節
function template(style) {
  if (TPL.has(style)) return TPL.get(style);
  const P = { d: '#23292e', s: '#dfe5e9', f: '#fff', f2: '#ddd', ...MECHS[style] }, B = P.bulk || 1, N = {}, part = n => (N[n] = N[n] || new Part(P));
  const b = part('body'), h = part('head');
  // ---- 盆骨、裙甲 ----
  b.p(3.4, 2.6, 3.8, 2.9, 1.8, 'd', 0, 13.7, 0); b.p(1.5, 0.9, 1.9, 1.1, 2.0, 'c', 0, 13.5, 1.45, { rx: 0.12 });
  [-1, 1].forEach(s => { b.p(2.3, 0.55, 1.9, 0.5, 3.4, 'a', s * 1.75 * B, 12.9, 1.95, { rx: 0.16, rz: s * 0.05 }); b.p(1.5, 0.3, 1.2, 0.3, 1.1, 't', s * 1.75 * B, 12.5, 2.32, { rx: 0.16 }); b.p(0.55, 2.7, 0.5, 2.3, 3.8, 'm', s * 3.05 * B, 12.9, 0, { rz: s * 0.2 }); b.p(2.2, 0.55, 1.8, 0.5, 3.3, 'a', s * 1.5 * B, 12.9, -1.75, { rx: -0.2 }); });
  // ---- 腰、駕駛艙、胸 ----
  b.p(3.2 * B, 2.6, 3.6 * B, 2.8, 1.5, 'd', 0, 15.2, 0); b.p(2.3, 0.9, 3.0, 1.2, 2.2, 'c', 0, 16.2, 1.6, { oz: 0.35 }); [-1, 1].forEach(s => b.p(1.2, 2.6, 1.6, 3.0, 2.2, 'm', s * 1.75 * B, 16.2, 0, { rz: s * -0.14 }));
  b.p(5.2 * B, 3.5, 7.4 * B, 4.3, 4.4, 'm', 0, 19.3, 0, { c: 0.24 }); b.p(4.0 * B, 0.8, 5.6 * B, 1.1, 2.6, 'a', 0, 20.0, 2.2, { oz: -0.35 }); b.p(5.8 * B, 3.0, 4.2, 2.4, 1.1, 'a', 0, 22.0, 0);
  if (P.back === 'drums') { // 獅子胸
    for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; b.add(blade(1.5, 0.85, 0.4, SHARD), i % 2 ? 'm' : 't', Math.sin(a) * 1.5, 19.7 + Math.cos(a) * 1.5, 2.75, 0.25, 0, -a); } b.p(2.5, 1.0, 2.7, 1.1, 2.4, 'a', 0, 19.7, 3.0); b.p(1.4, 0.9, 1.1, 0.8, 0.9, 'c', 0, 19.2, 3.75); [-1, 1].forEach(s => { b.p(0.55, 0.2, 0.45, 0.2, 0.3, 'g', s * 0.62, 20.2, 3.6, { rz: s * 0.3 }); b.add(blade(0.8, 0.28, 0.25, SHARD), 'c', s * 0.42, 18.9, 3.8, PI, 0, 0); });
  } else if (B > 1.1) { b.cyl(1.55, 1.55, 0.7, 'd', 0, 19.6, 2.7, PI / 2); b.cyl(1.15, 1.15, 0.4, 'g', 0, 19.6, 3.0, PI / 2); b.ring(1.5, 0.26, 't', 0, 19.6, 3.05); }
  else { b.add(blade(1.6, 1.4, 0.9, [[0, 0.05], [0.5, 1], [1, 0.05]]), 'g', 0, 18.9, 2.85); }
  [-1, 1].forEach(s => { for (let i = 0; i < 3; i++) b.p(1.35 * B, 0.35, 1.35 * B, 0.35, 0.2, i === 1 ? 'g' : 't', s * 2.25 * B, 20.7 - i * 0.42, 2.62 + i * 0.02, { rz: s * 0.12 }); b.add(blade(2.4, 0.9, 0.5, SHARD), 't', s * 1.5, 21.9, 1.7, 0.15, 0, s * -1.05); });
  b.cyl(0.95, 1.2, 1.2, 'd', 0, 22.6, 0);
  // ---- 頭 ----
  HEADS[P.head](h, P);
  // ---- 背包 ----
  b.p(3.6, 1.6, 3.2, 1.4, 4.6, 'd', 0, 19.4, -2.7); b.p(2.2, 0.8, 1.9, 0.7, 3.2, 'a', 0, 19.9, -3.5);
  [-1, 1].forEach(s => b.noz(0.75, s * 1.05, 16.8, -3.2, 0.35));
  const wing = s => part(s < 0 ? 'wingL' : 'wingR');   // 本地原點 = 背脊接位
  if (P.back === 'jet') [-1, 1].forEach(s => { const w = wing(s); w.add(blade(11.5, 3.1, 0.6, [[0, 0.7], [0.2, 1], [1, 0.3]]), 'm', 0, 0, 0, -0.25, 0, s * -1.0); w.add(blade(10.6, 0.9, 0.75, SWORD), 'a', s * 0.3, 0.9, 0.1, -0.25, 0, s * -1.0); w.add(blade(7.5, 2.1, 0.45, [[0, 0.7], [0.2, 1], [1, 0.25]]), 'c', 0, -0.8, -0.3, -0.35, 0, s * -1.75); w.p(1.7, 1.7, 1.4, 1.4, 3.6, 'a', s * 1.3, 0, -0.6); w.noz(0.9, s * 1.3, -2.2, -0.7, 0.15); });
  if (P.back === 'stack') [-1, 1].forEach(s => { b.cyl(0.95, 1.15, 6.6, 'd', s * 1.9, 21.6, -3.6); [19.8, 21.8, 23.6].forEach(y => b.ring(1.12, 0.16, 't', s * 1.9, y, -3.6, PI / 2)); b.cyl(0.8, 0.8, 0.3, 'g', s * 1.9, 24.95, -3.6); });
  if (P.back === 'fins') { for (let i = 0; i < 5; i++) b.add(blade(3.6 - i * 0.4, 1.3, 0.25, SHARD), 'c', 0, 23 - i * 1.6, -3.3, -1.0, PI / 2, 0); [-1, 1].forEach(s => { b.cyl(0.3, 0.3, 6.4, 'm', s * 1.3, 21.4, -4.0, 0, 0, s * 0.65); b.cyl(0.14, 0.2, 1.7, 'g', s * 3.6, 24.3, -4.0, 0, 0, s * -0.65); }); }
  if (P.back === 'feather') [-1, 1].forEach(s => { const w = wing(s); featherWing(w, s, 1.18, 0.35, 11); const w2 = part(s < 0 ? 'wing2L' : 'wing2R'); featherWing(w2, s, 0.72, -0.35, 9); });
  if (P.tail) for (let i = -2; i <= 2; i++) { const t = part('tail'); t.add(blade(13 - Math.abs(i) * 2, 1.5, 0.2, [[0, 0.3], [0.5, 0.6], [0.82, 1], [1, 0.05]], -3), 'f', i * 0.6, 0, 0, PI - 0.5, 0, i * 0.16, 'f2'); }
  if (P.back === 'dragon') [-1, 1].forEach(s => { const w = wing(s), tip = [[3.4, 6.6], [11.6, 7.2], [13.4, 1.2], [10.6, -3.8], [5.6, -5.2]], q = [s * tip[0][0], tip[0][1], 0]; const bone = (a, c, r) => { const d = [c[0] - a[0], c[1] - a[1]], L = Math.hypot(...d); w.add(blade(L, r, r, [[0, 1], [1, 0.45]]), 't', s * a[0], a[1], 0.12, 0, 0, s * -Math.atan2(d[0], d[1])); }; bone([0, 0], tip[0], 1.1); for (let i = 1; i < 5; i++) bone(tip[0], tip[i], 0.7); w.add(blade(1.8, 0.7, 0.5, SHARD), 'c', q[0], q[1], 0, 0, 0, s * -0.3); const T = []; const pts = [...tip.slice(1), [0.4, -2.6]]; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], c = pts[i + 1], m = [(a[0] + c[0]) / 2 * 0.86 + tip[0][0] * 0.14, (a[1] + c[1]) / 2 * 0.86 + tip[0][1] * 0.14]; [[a, m], [m, c]].forEach(([u, v]) => { [0.05, -0.05].forEach(z => T.push([[q[0], q[1], z], [s * u[0], u[1], z], [s * v[0], v[1], z]])); }); } [[tip[0], [0.4, -2.6], [0, 0]]].forEach(t => [0.05, -0.05].forEach(z => T.push(t.map(p => [s * p[0], p[1], z])))); w.add(facets(T), 'm'); });
  if (P.back === 'flags') { [-1, 1].forEach(s => { b.cyl(0.12, 0.12, 13, 'd', s * 1.7, 25, -3.8, 0, 0, s * -0.12); b.p(2.8, 0.12, 2.8, 0.12, 6.6, 'c', s * 3.9, 27.6, -3.8, { rz: s * -0.12, c: 0.02 }); b.cyl(0.95, 0.95, 0.2, 'a', s * 3.95, 28.3, -3.72, PI / 2); }); b.cyl(0.3, 0.3, 13, 'm', 0, 19, -4.4, 0, 0, 0.95); }
  if (P.back === 'guns') [-1, 1].forEach(s => { b.p(2.2, 4.2, 2.0, 4.0, 2.2, 'm', s * 3.0 * B, 24.0, -1.4); b.cyl(0.72, 0.82, 8.4, 'd', s * 3.0 * B, 24.2, 4, PI / 2); b.cyl(1.05, 1.05, 1.3, 't', s * 3.0 * B, 24.2, 8, PI / 2); b.cyl(0.5, 0.5, 0.2, 'g', s * 3.0 * B, 24.2, 8.7, PI / 2); b.p(2.6, 2.2, 2.4, 2.0, 2.4, 'c', s * 2.4, 20.5, -4.2); });
  if (P.back === 'crystal') [[-1, 6.8, 1.0], [1, 6.8, 1.0], [-1, 8.6, 0.55], [1, 8.6, 0.55], [-1, 5, 1.6], [1, 5, 1.6]].forEach(([s, L, a], i) => b.add(blade(L, 1.7, 1.3, SHARD), i < 2 ? 'g' : 'c', s * 1.2, 20.4, -3.4, -0.35, 0, s * -a, i < 2 ? null : 'a'));
  if (P.back === 'drums') { b.ring(6.2, 0.28, 't', 0, 22, -4); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; b.cyl(1.15, 1.15, 0.9, 'm', Math.sin(a) * 6.2, 22 + Math.cos(a) * 6.2, -4, PI / 2); b.cyl(0.85, 0.85, 0.2, 'g', Math.sin(a) * 6.2, 22 + Math.cos(a) * 6.2, -3.5, PI / 2); } }
  if (P.back === 'orbit') { const o = part('orbit'); o.ring(7.2, 0.12, 'g', 0, 0, 0); for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + 0.26, x = Math.sin(a) * 7.2, y = Math.cos(a) * 7.2; o.p(1.1, 1.0, 0.7, 0.8, 3.2, 'a', x, y, 0, { rz: -a }); o.p(1.4, 0.6, 1.0, 0.6, 1.6, 'm', x, y, -0.3, { rz: -a }); o.cyl(0.26, 0.26, 1, 'c', x * 1.27, y * 1.27, 0, 0, 0, -a); } }

  // ---- 手、腳 ----
  [-1, 1].forEach(s => {
    const S = s < 0 ? 'L' : 'R', a = part('arm' + S), f = part('fore' + S), l = part('leg' + S), n = part('shin' + S);
    a.sph(1.15 * B, 'd', 0, 0, 0);
    if (P.sh === 'square') { a.p(3.4 * B, 3.6 * B, 3.0 * B, 3.2 * B, 3.0 * B, 'a', s * 0.7, 0.7, 0, { rz: s * 0.08 }); a.p(3.7 * B, 3.9 * B, 3.4 * B, 3.6 * B, 0.7, 'm', s * 0.7, 2.2 * B, 0, { rz: s * 0.08 }); a.p(0.4, 2.0, 0.4, 1.8, 1.2, 'c', s * 2.45 * B, 0.7, 0); a.p(1.6, 0.3, 1.6, 0.3, 0.5, 'g', s * 0.8, 0.9, 1.88 * B); }
    if (P.sh === 'round') { const g = new THREE.SphereGeometry(2.35 * B, 18, 10, 0, PI * 2, 0, PI * 0.56); a.add(g, 'a', s * 0.6, 0.1, 0); a.ring(2.3 * B, 0.24, 't', s * 0.6, 0, 0, PI / 2); a.cyl(0.8, 0.8, 0.4, 'm', s * 2.75 * B, 0.9, 0, 0, 0, s * -PI / 2 + s * 0.3); a.cyl(0.5, 0.5, 0.45, 'g', s * 2.8 * B, 0.92, 0, 0, 0, s * -PI / 2 + s * 0.3); }
    if (P.sh === 'blade') { a.p(2.8 * B, 3.0, 2.2 * B, 2.6, 2.2, 'm', s * 0.4, 0.5, 0); [0, 1, 2].forEach(i => a.add(blade(4.6 - i * 0.9, 1.7 - i * 0.2, 0.4, SHARD, 0), i ? 'c' : 'a', s * (0.8 + i * 0.3), 1.3 - i * 0.8, 0, 0, 0, s * (-0.95 - i * 0.28))); }
    if (P.sh === 'spike') { a.p(3.2 * B, 3.4, 2.6, 2.8, 2.6, 'a', s * 0.6, 0.6, 0, { rz: s * 0.1 }); a.ring(1.9, 0.22, 't', s * 0.6, -0.5, 0, PI / 2); [-1, 0, 1].forEach(z => a.add(blade(z ? 2.6 : 3.8, 1.0, 0.9, SHARD), P.back === 'crystal' ? 'g' : 'c', s * 1.0, 1.4, z * 1.0, z * 0.25, 0, s * -0.55)); }
    if (P.sh === 'samurai') { for (let i = 0; i < 4; i++) a.p(3.9 - i * 0.1, 0.4, 3.9 - i * 0.1, 0.4, 1.35, i % 2 ? 'm' : 'a', s * (1.5 + i * 0.34), 1.3 - i * 1.25, 0, { ry: PI / 2, rx: 0, rz: 0 }).p(4.0, 0.46, 4.0, 0.46, 0.2, 'c', s * (1.52 + i * 0.34), 0.72 - i * 1.25, 0, { ry: PI / 2 }); a.p(2.6, 3.4, 2.2, 3.0, 1.4, 'a', s * 0.2, 1.2, 0); }
      a.p(1.5 * B, 1.6 * B, 1.7 * B, 1.8 * B, 3.6, 'd', 0, -2.4, 0); a.p(1.9 * B, 1.9 * B, 1.9 * B, 1.9 * B, 1.5, 'a', 0, -2.3, 0);
    f.cyl(0.85 * B, 0.85 * B, 2.1 * B, 'd', 0, 0, 0, 0, 0, PI / 2); f.p(2.0 * B, 2.0 * B, 2.5 * B, 2.6 * B, 4.6, 'a', 0, -2.7, 0); f.p(0.5, 1.6 * B, 0.6, 2.0 * B, 3.4, 'm', s * 1.25 * B, -2.6, 0); f.p(1.4 * B, 0.4, 1.7 * B, 0.4, 2.4, 'c', 0, -2.4, 1.3 * B); f.ring(1.25 * B, 0.18, 't', 0, -4.9, 0, PI / 2);
    f.p(1.7 * B, 1.7 * B, 1.8 * B, 1.8 * B, 1.3, 'd', 0, -5.7, 0); for (let i = 0; i < 4; i++) f.p(0.42 * B, 0.55, 0.42 * B, 0.55, 1.3, 'd', (i - 1.5) * 0.45 * B, -6.7, 0.5, { rx: -0.5 }); f.p(0.45, 0.5, 0.45, 0.5, 1.1, 'd', -s * 1.0 * B, -6.0, 0.6, { rx: -0.6 });
    // 腳
    l.sph(1.25 * B, 'd', 0, 0, 0); l.p(2.2 * B, 2.3 * B, 2.8 * B, 2.9 * B, 5.0, 'a', 0, -2.9, 0); l.p(0.45, 1.5, 0.55, 1.9, 3.4, 'm', s * 1.4 * B, -2.9, 0); l.p(1.5 * B, 0.4, 1.9 * B, 0.4, 2.6, 't', 0, -2.6, 1.4 * B);
    n.cyl(1.1 * B, 1.1 * B, 2.5 * B, 'd', 0, 0, 0, 0, 0, PI / 2); n.p(1.8 * B, 1.0, 2.1 * B, 1.3, 2.4, 'c', 0, 0.35, 1.25 * B, { oz: -0.2 });
    if (P.sh === 'spike' || P.head === 'lion') n.add(blade(1.9, 1.0, 0.8, SHARD), 't', 0, 0.8, 1.7 * B, 0.35, 0, 0);
    n.p(2.9 * B, 3.2 * B, 2.5 * B, 2.8 * B, 5.4, 'm', 0, -3.3, 0); n.p(1.9 * B, 0.7, 1.6 * B, 0.8, 4.6, 'a', 0, -3.3, 1.55 * B); n.p(0.5, 0.25, 0.4, 0.25, 2.2, 'g', 0, -3.1, 1.95 * B); [-1, 1].forEach(q => n.p(0.4, 2.0 * B, 0.4, 1.7 * B, 3.6, 'a', q * 1.5 * B, -3.6, -0.1)); n.noz(0.6 * B, 0, -4.2, -1.85 * B, 0.9);
    n.cyl(0.8 * B, 0.9 * B, 1.2, 'd', 0, -6.3, 0); n.p(3.0 * B, 3.4, 2.2 * B, 2.2, 1.2, 'a', 0, -6.9, 1.4, { oz: -0.7 }); n.p(2.6 * B, 2.2, 2.0 * B, 1.8, 1.3, 'm', 0, -6.85, -1.0); n.p(3.1 * B, 1.0, 2.4 * B, 0.9, 0.7, 'c', 0, -7.12, 2.9);
  });
  // ---- 武器 ----
  const hold = (k, fn) => { const w = new Part(P); fn(w); const m = new THREE.Matrix4().makeTranslation(0, -6.3, 0.3).multiply(new THREE.Matrix4().makeRotationX(0.32)); w.solid.forEach(g => { g.applyMatrix4(m); k.solid.push(g); }); w.glow.forEach(g => { g.applyMatrix4(m); k.glow.push(g); }); };
  hold(N.foreR, w => WEAPONS[P.wp](w)); if (/daggers|sabers|claws/.test(P.wp)) hold(N.foreL, w => WEAPONS[P.wp](w));
  if (P.wp === 'shield') { const f = N.foreL; f.p(5.4, 0.7, 6.4, 0.8, 9.6, 'a', -1.9, -4, 0.6, { ry: -PI / 2, c: 0.3 }); f.p(3.8, 0.4, 4.6, 0.4, 7.4, 'm', -2.35, -4, 0.6, { ry: -PI / 2, c: 0.3 }); f.add(blade(5.6, 2.2, 0.8, [[0, 0.05], [0.5, 1], [1, 0.05]]), 'g', -2.6, -6.8, 0.6, 0, PI / 2, 0); }
  if (P.wp === 'sword') { const f = N.foreL; f.p(3.4, 0.5, 4.4, 0.6, 7.4, 'a', -1.7, -3.6, 0.3, { ry: -PI / 2, c: 0.32 }); f.p(1.2, 0.4, 1.6, 0.4, 5.6, 'c', -2.05, -3.6, 0.3, { ry: -PI / 2 }); f.p(3.0, 0.3, 3.4, 0.3, 0.9, 't', -2.1, -2.2, 0.3, { ry: -PI / 2 }); }
  const [sm, gm] = mats(P), out = {};
  for (const k in N) out[k] = N[k].out(new THREE.Group(), sm, gm);
  TPL.set(style, out); return out;
}

export function buildMech(style = 0) {
  if (!MECHS[style]) style = 0;
  const T = template(style), P = MECHS[style], B = P.bulk || 1, g = new THREE.Group(), u = { phase: 0, height: 26, style, t: Math.random() * 6 };
  const node = (n, parent, x, y, z) => { if (!T[n]) return null; const o = new THREE.Group(); T[n].children.forEach(m => { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = m.castShadow; o.add(c); }); o.position.set(x, y, z); parent.add(o); u[n] = o; return o; };
  const body = node('body', g, 0, 0, 0); const hd = node('head', body, 0, 23.3, 0.25); hd.scale.setScalar(1.22);
  const aw = 4.75 * B;
  [['L', -1], ['R', 1]].forEach(([S, s]) => {
    const a = node('arm' + S, body, s * aw, 20.9, 0); node('fore' + S, a, 0, -4.5, 0);
    const l = node('leg' + S, g, s * 2.15 * B, 13.5, 0); l.rotation.z = s * 0.045; node('shin' + S, l, 0, -6.0, 0);
    node('wing' + S, body, s * 1.3, P.back === 'jet' ? 20.6 : 20.8, -3.9); node('wing2' + S, body, s * 1.2, 17.6, -4.3);
  });
  node('tail', body, 0, 15.6, -3.4); node('orbit', body, 0, 21, -4.6);
  g.userData = u; return g;
}

// moving：行緊；air：喺半空（翼張開啲、拍得快啲）
export function animateMech(m, moving, dt, punchT, beamT, air = false) {
  const u = m.userData; u.t += dt;
  u.phase = moving ? u.phase + dt * 9 : u.phase * 0.88;
  const s = Math.sin(u.phase), c = Math.cos(u.phase), k = moving ? 1 : Math.min(1, Math.abs(u.phase));
  if (air) { u.legL.rotation.x = 0.25; u.legR.rotation.x = 0.45; u.shinL.rotation.x = 0.35; u.shinR.rotation.x = 0.6; }
  else { u.legL.rotation.x = -s * 0.62; u.legR.rotation.x = s * 0.62; u.shinL.rotation.x = moving ? Math.max(0, c) * 0.85 : 0; u.shinR.rotation.x = moving ? Math.max(0, -c) * 0.85 : 0; }
  u.armL.rotation.set(s * 0.4 * k, 0, -0.1); u.armR.rotation.set(-s * 0.4 * k, 0, 0.1);
  u.foreL.rotation.x = u.foreR.rotation.x = moving ? -0.6 : -0.28;
  u.body.position.y = moving && !air ? Math.abs(c) * 0.45 : 0; u.body.rotation.set(moving ? 0.13 : 0, 0, 0);
  if (punchT > 0) { const q = Math.sin(Math.min(1, punchT / 0.5) * PI); u.armR.rotation.x = -1.75 * q; u.foreR.rotation.x *= 1 - q; u.body.rotation.y = -0.35 * q; }
  if (beamT > 0) { u.armL.rotation.x = u.armR.rotation.x = -1.35; u.foreL.rotation.x = u.foreR.rotation.x = 0; }
  const fl = Math.sin(u.t * (air ? 7 : 1.6)) * (air ? 0.34 : 0.07), sweep = MECHS[u.style].back === 'jet' ? 0.25 : air ? 0.12 : 0.5;
  [['L', -1], ['R', 1]].forEach(([S, d]) => { if (u['wing' + S]) u['wing' + S].rotation.set(0, d * (sweep + fl), d * (air ? 0.12 : -0.1) + d * fl * 0.5); if (u['wing2' + S]) u['wing2' + S].rotation.set(0, d * (sweep + 0.15 + fl), d * (-0.75 - fl * 0.4)); });
  if (u.tail) u.tail.rotation.set(moving || air ? 0.5 : 0.1, Math.sin(u.t * 1.3) * 0.08, 0);
  if (u.orbit) u.orbit.rotation.z += dt * (beamT > 0 ? 5 : 0.5);
}

// 揀機甲畫面嘅預覽圖：用一個臨時畫布逐款影相，影完即刻釋放
let SHOTS = null;
export function mechShots() {
  if (SHOTS) return SHOTS;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(260, 260, false);
  const s = new THREE.Scene(); s.add(new THREE.HemisphereLight('#ffffff', '#5a6170', 2.6)); const d = new THREE.DirectionalLight('#fff', 3.4); d.position.set(12, 30, 26); s.add(d); const d2 = new THREE.DirectionalLight('#9ec5ff', 1.6); d2.position.set(-20, 14, -10); s.add(d2);
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 300); cam.position.set(19, 21, 62); cam.lookAt(0, 14.8, 0);
  SHOTS = MECHS.map((_, i) => { const m = buildMech(i); animateMech(m, false, 0.01, 0, 0); s.add(m); r.render(s, cam); s.remove(m); return r.domElement.toDataURL('image/png'); });
  r.dispose(); r.forceContextLoss(); return SHOTS;
}
