// 高像真飛機模型：747 客機、戰鬥機、直升機、超級戰鬥直升機（全部程式砌，跟真機比例；冇用真實航空公司 / 軍方標誌）
// 機身用「截面放樣」做成一體平滑曲面，機翼用真翼型；每款每色只砌一次，零件按材質合併（畫得快）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';

const V3 = THREE.Vector3, PI = Math.PI, TAU = PI * 2;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smax = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); };
const std = (color, metalness = 0.3, roughness = 0.5, x = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...x });

// 共用材質
const M = {
  black: std('#15171a', 0.2, 0.7), rubber: std('#1b1b1c', 0, 0.95), steel: std('#aab2b8', 0.85, 0.3), dark: std('#33383d', 0.6, 0.45), hot: std('#5b5048', 0.85, 0.42),
  wing: std('#c3c9ce', 0.45, 0.42), white: std('#f1f3f5', 0.15, 0.35), fan: std('#4a5056', 0.8, 0.35), hub: std('#d8dcdf', 0.5, 0.3), strut: std('#d5d9dc', 0.6, 0.35),
  glass: std('#0c1822', 0.75, 0.06, { envMapIntensity: 1.6 }),
  clear: std('#5d8296', 0.35, 0.05, { transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6 }),
  amber: std('#a9782c', 0.7, 0.08, { transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6 }),
  red: std('#d50000', 0.1, 0.4, { emissive: '#a00000', emissiveIntensity: 0.9 }), green: std('#00c853', 0.1, 0.4, { emissive: '#00902f', emissiveIntensity: 0.9 }), lamp: std('#ffffff', 0, 0.3, { emissive: '#fff4d0', emissiveIntensity: 1 }),
  missile: std('#e4e6e6', 0.25, 0.4), seat: std('#2c3036', 0.1, 0.9), flame: new THREE.MeshBasicMaterial({ color: '#ff9a2e', transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }),
};

// ---------- 幾何工具 ----------
class Kit {
  constructor() { this.m = new Map(); }
  add(g, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    if (x || y || z || rx || ry || rz || sx !== 1 || sy !== 1 || sz !== 1) g.applyMatrix4(new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz)));
    const h = g.index ? g.toNonIndexed() : g; if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(h); return this;
  }
  box(w, h, d, mat, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz); }
  cyl(r0, r1, h, mat, x, y, z, rx = 0, ry = 0, rz = 0, seg = 14) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), mat, x, y, z, rx, ry, rz); }
  rod(a, b, r, mat, seg = 7) { const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return this.add(g, mat); }
  done() { return [...this.m].map(([mat, l]) => { const g = mergeGeometries(l, false); g.computeBoundingSphere(); return [g, mat]; }); }
}
// 影：只有大件零件先投影（細零件嘅影睇唔到，慳返好多畫圖次數）
const inst = (parts, group) => { const big = Math.max(...parts.map(([g]) => g.boundingSphere.radius)); parts.forEach(([g, m]) => { const o = new THREE.Mesh(g, m); o.castShadow = !m.transparent && g.boundingSphere.radius > big * 0.45 && g.attributes.position.count > 240; o.receiveShadow = !m.transparent; if (m.transparent) o.renderOrder = 2; group.add(o); }); return group; };

// 放樣：stations = 由機頭到機尾嘅 z；shape(z, θ) → [x, y]（θ 由頂開始，轉向 +x）；pick(z, θ) → 材質
function loft(kit, stations, seg, shape, pick, thetas, warp) {
  const T = thetas || Array.from({ length: seg + 1 }, (_, i) => i / seg * TAU), n = T.length, P = [], U = [], I = new Map();
  const z0 = stations[stations.length - 1], L = stations[0] - z0;
  stations.forEach(z0_ => T.forEach(t => { const z = warp ? warp(z0_, t) : z0_, [x, y] = shape(z, t); P.push(x, y, z); U.push((z - z0) / L, t / TAU); }));
  for (let i = 0; i < stations.length - 1; i++) for (let k = 0; k < n - 1; k++) {
    const m = pick((stations[i] + stations[i + 1]) / 2, (T[k] + T[k + 1]) / 2), a = i * n + k, b = a + 1, c = a + n, d = c + 1;
    if (!m) continue; if (!I.has(m)) I.set(m, []); I.get(m).push(a, b, c, b, d, c);
  }
  const all = new THREE.BufferGeometry(); all.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); all.setIndex([].concat(...I.values())); all.computeVertexNormals();
  const N = all.attributes.normal, v = new V3();   // 接口（θ = 0 / 2π）法線要一樣，唔會見到一條線
  for (let i = 0; i < stations.length; i++) { const a = i * n, b = a + n - 1; v.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  for (const [m, idx] of I) { const g = new THREE.BufferGeometry(); g.setAttribute('position', all.attributes.position); g.setAttribute('normal', N); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(idx); kit.add(g, m); }
}
// 由關鍵截面插值：keys = [[z, 半闊, 頂 y, 底 y, 方正度], ...]；方正度 2 = 橢圓，愈大愈方
function keyed(keys) {
  const at = z => { let i = 0; while (i < keys.length - 2 && z < keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], p = keys[i - 1] || a, q = keys[i + 2] || b, t = clamp((z - a[0]) / (b[0] - a[0]));
    return [1, 2, 3, 4].map(j => { const h = b[0] - a[0], ma = (b[j] - p[j]) / ((b[0] - p[0]) || 1) * h, mb = (q[j] - a[j]) / ((q[0] - a[0]) || 1) * h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[j] + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b[j] + (t3 - t2) * mb; }); };
  const memo = new Map();
  return (z, th) => { let k = memo.get(z); if (!k) memo.set(z, k = at(z)); const [w, t, b, e] = k, s = Math.sin(th), c = Math.cos(th), p = 2 / Math.max(1.4, e); return [Math.max(0.01, w) * Math.sign(s) * Math.abs(s) ** p, (t + b) / 2 + Math.max(0.01, (t - b) / 2) * Math.sign(c) * Math.abs(c) ** p]; };
}
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
const zs = (...segs) => [...new Set(segs.flat().map(z => +z.toFixed(3)))].sort((a, b) => b - a);

// 機翼：st = [[前緣 x, y, z, 弦長, 厚度比], ...]，由翼根到翼尖；fin = true 就係垂直尾翼（厚度向 x）
const AF = [1, 0.85, 0.65, 0.45, 0.28, 0.14, 0.05, 0.012, 0].map(x => [x, 5 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)]);
const LOOP = [...AF.map(([x, t]) => [x, t]), ...AF.slice(0, -1).reverse().map(([x, t]) => [x, -t * 0.8])];
function foil(kit, mat, st, side = 1, dir = [0, 1]) {
  const n = LOOP.length, P = [], U = [], I = [];
  st.forEach(([x, y, z, c, t], i) => LOOP.forEach(([u, h], k) => { P.push((x + h * t * c * dir[0]) * side, y + h * t * c * dir[1], z - u * c); U.push(u, i / (st.length - 1)); void k; }));
  for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < n; k++) { const k2 = (k + 1) % n, a = i * n + k, b = i * n + k2, c = a + n, d = b + n; I.push(a, b, c, b, d, c); }
  const e = (st.length - 1) * n; for (let k = 1; k < n - 1; k++) I.push(e, e + k, e + k + 1);
  const vol = () => { let v = 0; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]].map(j => [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]]); const o = [st[0][0] * side, st[0][1], st[0][2] - st[0][3] / 2]; const [p, q, r] = [a, b, c].map(w => w.map((m, l) => m - o[l])); v += p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]); } return v; };
  if (vol() < 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); kit.add(g, mat);
}
const lathe = (pts, seg = 24) => { let v = 0; for (let i = 1; i < pts.length; i++) { const [a, y] = pts[i - 1], [b, z] = pts[i]; v += (a * a + a * b + b * b) * (z - y); } if (v < 0) pts = pts.slice().reverse();   // 面要向外
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.rotateX(PI / 2); return g; };   // 軸轉向 +z
const wheel = (k, x, y, z, r, w) => { k.cyl(r, r, w, M.rubber, x, y, z, 0, 0, PI / 2, 16); k.cyl(r * 0.52, r * 0.52, w * 1.06, M.steel, x, y, z, 0, 0, PI / 2, 10); };
const shade = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
const cache = new Map();
const once = (key, f) => { if (!cache.has(key)) cache.set(key, f()); return cache.get(key); };

// ======================================================================
// 747（長 70 米、翼展 64 米、駝峰上層、4 個引擎、18 個轆）
// ======================================================================
const J0 = -35, J1 = 35, JL = J1 - J0;
function jumboShape(z, th) {
  const u = clamp((z - 20) / 15), t = clamp((-9 - z) / 26);
  let rm = 3.25, cy = 5.5;
  if (u > 0) { rm = 3.25 * (1 - u ** 2.4) ** 0.54; cy = 5.5 - 0.62 * u * u; }
  if (t > 0) { rm = 3.25 * (1 - 0.9 * t ** 1.45); cy = 5.5 + (3.25 - rm) * 0.86; }
  let r = Math.max(rm, 0.02);
  const f = smooth(0, 13, z);
  if (f > 0) {   // 駝峰上層
    const u2 = clamp((z - 19.5) / 13.6), f2 = Math.max(0, 1 - u2 ** 2.5) ** 0.5, a = lerp(2.2, 2.35, f) * f2, b = lerp(2.9, 2.7, f) * f2, dy = lerp(5.5, 7.4, f) - 1.15 * u2 * u2 - cy;
    if (a > 0.05) { const s = Math.sin(th), c = Math.cos(th), A = (s / a) ** 2 + (c / b) ** 2, B = -2 * c * dy / b ** 2, C = dy * dy / b ** 2 - 1, D = B * B - 4 * A * C; if (D > 0) { const e = (-B + Math.sqrt(D)) / (2 * A); if (e > 0) r = smax(r, e, 0.35); } }
  }
  return [r * Math.sin(th), cy + r * Math.cos(th)];
}
function jumboSkin(color) {
  const t = TX.canvasTex(2048, 1024, (g, W, H) => {
    const px = W / JL, X = z => (z - J0) * px, Y = a => a / 360 * H;
    [-1, 1].forEach(s => {
      g.save(); if (s > 0) { g.translate(W, H); g.scale(-1, -1); }   // 兩邊機身嘅字都要向正
      const x = z => (s > 0 ? W - X(z) : X(z)), zx = (z0, z1) => [Math.min(x(z0), x(z1)), Math.abs(X(z1) - X(z0))];
      g.fillStyle = '#f7f8f9'; g.fillRect(0, 0, W, H / 2);
      const gr = g.createLinearGradient(0, Y(118), 0, Y(130)); gr.addColorStop(0, '#f7f8f9'); gr.addColorStop(1, '#b9c0c7'); g.fillStyle = gr; g.fillRect(0, Y(118), W, H / 2 - Y(118));
      // 腰線（兩條）+ 機尾塗裝
      g.fillStyle = color; g.fillRect(0, Y(94), W, Y(9)); g.fillStyle = '#d9b24a'; g.fillRect(0, Y(104.5), W, Y(1.8));
      g.fillStyle = color; g.beginPath(); g.moveTo(x(-17), 0); g.lineTo(x(-35), 0); g.lineTo(x(-35), Y(130)); g.lineTo(x(-29), Y(103)); g.closePath(); g.fill();
      // 蒙皮接縫
      g.strokeStyle = 'rgba(70,80,90,.16)'; g.lineWidth = 1; for (let z = -30; z < 30; z += 3.1) { g.beginPath(); g.moveTo(x(z), 0); g.lineTo(x(z), H / 2); g.stroke(); } [20, 52, 70, 112, 140].forEach(a => { g.beginPath(); g.moveTo(0, Y(a)); g.lineTo(W, Y(a)); g.stroke(); });
      const win = (z, a, w = 0.27, h = 5.2) => { const [l, ww] = zx(z, z + w); g.fillStyle = '#8b959e'; g.beginPath(); g.roundRect(l - 1.5, Y(a) - 1.5, ww + 3, Y(h) + 3, 4); g.fill(); g.fillStyle = '#10202c'; g.beginPath(); g.roundRect(l, Y(a), ww, Y(h), 3); g.fill(); };
      const doors = [27.4, 19.2, 6.3, -8.2, -22.6];
      for (let z = -24.4; z < 29; z += 0.52) if (!doors.some(d => Math.abs(z - d) < 1.05)) win(z, 76.5);
      for (let z = 9.4; z < 24.6; z += 0.52) if (Math.abs(z - 16) > 0.9) win(z, 33.4, 0.27, 3.6);
      const door = (z, a, h, w = 1.15) => { const [l, ww] = zx(z - w / 2, z + w / 2); g.strokeStyle = '#5f6a73'; g.lineWidth = 2.5; g.beginPath(); g.roundRect(l, Y(a), ww, Y(h), 7); g.stroke(); g.fillStyle = '#10202c'; g.beginPath(); g.roundRect(l + ww / 2 - 4, Y(a + h * 0.22), 8, Y(4), 3); g.fill(); };
      doors.forEach(z => door(z, 69, 33)); door(16, 29, 15, 0.9);
      // 航空公司名（原創）
      g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = s > 0 ? 'left' : 'right'; g.font = 'bold 66px "Noto Sans TC","Microsoft JhengHei",sans-serif'; g.fillText('柏熙航空  PAK HEI AIR', s > 0 ? x(7.2) : x(7.2), Y(56));
      g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#39434b'; g.fillText('B-PH747', x(-20.5), Y(66));
      g.restore();
    });
  });
  t.anisotropy = 8; return t;
}
function jumboParts(color) {
  const k = new Kit(), skin = new THREE.MeshStandardMaterial({ map: jumboSkin(color), metalness: 0.22, roughness: 0.32 }), tail = std(color, 0.25, 0.35), eng = std('#e9ecee', 0.35, 0.28);
  // 駕駛艙玻璃：直接喺機身曲面揀格，貼住曲面
  const D = PI / 180, nose = zs([35, 34.985, 34.95, 34.88], range(34.75, 34, 6), range(34, 31.4, 10), [31.3, 31.05, 30.8, 30.5, 30.25], range(30.1, 27, 8), range(27, 20, 9), range(20, 0, 14), range(0, -9, 3), range(-9, -35, 18));
  const th = [...new Set([...range(0, 180, 40), 2, 19, 21, 36, 38, 53].map(a => +a.toFixed(2)))].sort((a, b) => a - b), T = [...th.map(a => a * D), ...th.slice(0, -1).reverse().map(a => (360 - a) * D)];
  loft(k, nose, 0, jumboShape, (z, t) => {
    const a = Math.min(t, TAU - t) / D;
    return z < 31.3 && z > 30.25 && a > 2 && a < 53 && !(a > 19 && a < 21) && !(a > 36 && a < 38) ? M.glass : skin;
  }, T, (z, t) => z - Math.min(t, TAU - t, 60 * D) / D * 0.03 * smooth(27.5, 30, z) * (1 - smooth(31.6, 34.2, z)));
  k.cyl(0.24, 0.42, 1.0, M.hot, 0, 8.28, -35.1, -PI / 2);   // APU 排氣口
  // 機腹整流罩
  k.add(new THREE.SphereGeometry(1, 20, 12), std('#b9c0c7', 0.25, 0.45), 0, 3.35, 1.5, 0, 0, 0, 3.35, 1.5, 11.5);
  [-1, 1].forEach(s => {
    foil(k, M.wing, [[1.5, 3.35, 14.4, 17.2, 0.13], [3.3, 3.55, 12.9, 15.6, 0.13], [12, 4.75, 5.4, 9.6, 0.11], [21.5, 6.1, -2.4, 6.6, 0.1], [30.6, 7.35, -9.9, 4.1, 0.09]], s);
    foil(k, tail, [[30.6, 7.35, -9.9, 4.1, 0.09], [31.2, 7.7, -10.8, 3.2, 0.08], [31.9, 9.3, -12.7, 1.5, 0.07]], s);   // 翼尖小翼
    // 襟翼、副翼縫
    [[4.2, 3.72, -2.1, 7.2, 0.17], [13, 4.93, -4.9, 7.6, 0.52]].forEach(([x, y, z, w, sw]) => k.box(w, 0.05, 0.09, M.dark, s * (x + w / 2), y + 0.2 + w * 0.06, z + 0.9 - w * sw * 0.42, 0, s * sw * 0.85, s * 0.14));
    [5.4, 9.2, 14.6, 18.6].forEach(x => { const y = lerp(3.5, 7.2, (x - 3) / 27.5), z = x < 12 ? lerp(-2.7, -4.2, (x - 3.3) / 8.7) : lerp(-4.2, -9.0, (x - 12) / 9.5); k.add(new THREE.SphereGeometry(1, 10, 8), M.wing, s * x, y - 0.5, z + 0.9, 0.05, 0, 0, 0.26, 0.36, 2.3); });
    foil(k, M.wing, [[0.4, 7.7, -24.2, 8.6, 0.1], [11, 8.75, -32.0, 2.7, 0.09]], s);
    // 引擎：風扇、進氣唇、短艙、核心排氣
    [[11.8, 2.62, 11.2], [20.9, 3.75, 3.6]].forEach(([x, y, z]) => {
      const P = new Kit(), px = s * x;
      k.add(lathe([[1.13, 0.0], [1.19, 0.16], [1.3, 0.12], [1.41, -0.3], [1.5, -1.3], [1.46, -2.6], [1.24, -3.7], [1.12, -3.75], [1.12, -3.3]], 28), eng, px, y, z);
      k.add(lathe([[1.12, -0.95], [1.14, -0.3], [1.13, 0.02], [1.2, 0.15], [1.29, 0.1], [1.33, -0.05]], 28), M.steel, px, y, z + 0.005);
      k.add(lathe([[0.86, -3.4], [0.8, -4.3], [0.58, -5.1], [0.5, -5.0], [0.5, -4.6]], 20), M.hot, px, y, z); k.add(lathe([[0.02, -6.0], [0.34, -5.1], [0.42, -4.6]], 14), M.hot, px, y, z);
      k.add(new THREE.CircleGeometry(1.13, 28), M.black, px, y, z - 0.96); k.add(lathe([[0.4, -0.95], [0.3, -0.62], [0.03, -0.36]], 16), M.hub, px, y, z);
      for (let i = 0; i < 24; i++) { const g = new THREE.PlaneGeometry(0.17, 0.78); g.rotateY(0.65); g.translate(0, 0.74, 0); g.rotateZ(i / 24 * TAU); k.add(g, M.fan, px, y, z - 0.86); }
      k.add(lathe([[1.505, -1.55], [1.5, -1.95]], 28), tail, px, y, z); void P;
      const wy = lerp(3.55, 7.35, (x - 3.3) / 27.3);   // 吊架
      foil(k, eng, [[px, y + 1.2, z - 0.9, 7.2, 0.07], [px, wy - 0.05, z - 3.0, 7.0, 0.06]], 1, [1, 0]);
    });
    // 主起落架：機身 + 機翼各一組 4 轆
    [[1.9, -2.6], [5.4, 0.9]].forEach(([x, z]) => {
      k.rod([s * x, 0.75, z], [s * (x + 0.15), 3.4, z + 0.1], 0.2, M.strut); k.rod([s * x, 0.7, z - 0.85], [s * x, 0.7, z + 0.85], 0.13, M.strut); k.rod([s * x, 1.3, z], [s * (x - 0.3), 3.2, z + 1.8], 0.09, M.strut);
      [-0.8, 0.8].forEach(dz => [-0.52, 0.52].forEach(dx => wheel(k, s * x + dx, 0.62, z + dz, 0.62, 0.42)));
      k.box(0.08, 1.7, 1.9, M.wing, s * (x + 0.85), 2.2, z, 0, 0, s * -0.12);
    });
    k.add(new THREE.SphereGeometry(0.14, 8, 6), s > 0 ? M.red : M.green, s * 30.6, 7.45, -10.1);
    k.box(0.12, 0.42, 0.9, M.wing, s * 0.55, 2.0, 27.2);
    wheel(k, s * 0.36, 0.55, 26.6, 0.55, 0.34);
  });
  // 垂直尾翼 + 方向舵縫 + 機尾標誌
  foil(k, tail, [[0, 7.6, -18.2, 15.4, 0.075], [0, 9.0, -20.6, 12.4, 0.1], [0, 19.3, -30.6, 4.6, 0.09]], 1, [1, 0]);
  const logo = new THREE.MeshStandardMaterial({ map: TX.canvasTex(256, 256, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd97a'; g.beginPath(); g.arc(128, 128, 96, 0, TAU); g.fill(); g.fillStyle = color; g.font = 'bold 118px "Noto Sans TC","Microsoft JhengHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('熙', 128, 134); }), metalness: 0.2, roughness: 0.4 });
  [-1, 1].forEach(s => { const g = new THREE.CircleGeometry(1.75, 28); g.rotateY(s * PI / 2); k.add(g, logo, s * 0.5, 12.6, -28.4, 0, 0, s * 0.028); });
  k.box(0.72, 9.4, 0.06, M.dark, 0, 13.7, -32.3, -0.33);
  k.rod([0, 0.6, 26.6], [0, 3.4, 26.9], 0.16, M.strut); k.rod([0, 1.4, 26.6], [0, 3.0, 28.6], 0.08, M.strut); k.box(0.3, 0.2, 0.12, M.lamp, 0, 2.1, 26.85);
  k.add(new THREE.SphereGeometry(0.16, 8, 6), M.red, 0, 10.25, 14); k.add(new THREE.SphereGeometry(0.16, 8, 6), M.red, 0, 1.85, 3);
  k.box(0.05, 0.55, 0.5, M.white, 0, 10.35, 10); k.box(0.05, 0.5, 0.45, M.white, 0, 9.0, -4);
  return k.done();
}
export function buildJumbo(color = '#c62828') {
  const g = inst(once('jumbo' + color, () => jumboParts(color)), new THREE.Group());
  g.userData = { seat: new V3(0.8, 6.9, 27.5), kind: 'jumbo' }; return g;
}

// ======================================================================
// 戰鬥機（雙引擎、雙垂尾、棱形機頭、兩側進氣口；長 19 米、翼展 13.4 米）
// ======================================================================
function camoTex(base, seed0) {
  let seed = seed0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const t = TX.canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { g.fillStyle = shade(base, i % 2 ? 0.8 : 1.16); g.globalAlpha = 0.55; g.beginPath(); const x = rnd() * w, y = rnd() * h, r = 30 + rnd() * 80; for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, q = r * (0.6 + rnd() * 0.6); g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q * 1.6, y + Math.sin(a) * q); } g.closePath(); g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = 'rgba(15,20,25,.34)'; g.lineWidth = 1.4;   // 蒙皮接縫
    for (let x = 30; x < w; x += 46 + rnd() * 30) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rnd() - 0.5) * 20, h); g.stroke(); }
    for (let y = 20; y < h; y += 58) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = 'rgba(15,20,25,.3)'; for (let i = 0; i < 260; i++) g.fillRect(rnd() * w, Math.floor(rnd() * 9) * 58 + 24, 1.6, 1.6);
  }); return t;
}
function fighterParts(color) {
  const k = new Kit(), skin = new THREE.MeshStandardMaterial({ map: camoTex(color, 91), metalness: 0.4, roughness: 0.48 }), flat = std(color, 0.4, 0.46), edge = std(shade(color, 0.62), 0.45, 0.5);
  //            z     半闊  頂    底    方正
  const body = keyed([[10.2, 0.03, 1.86, 1.8, 2], [9.2, 0.26, 2.05, 1.6, 2], [7.6, 0.56, 2.32, 1.38, 2.1], [6, 0.8, 2.56, 1.24, 2.2], [4.2, 0.98, 2.7, 1.16, 2.4], [2.4, 1.22, 2.72, 1.06, 2.8], [0, 1.72, 2.76, 1.0, 3.2], [-3, 1.9, 2.72, 1.0, 3.4], [-5.6, 1.78, 2.6, 1.14, 3.2], [-7.4, 1.5, 2.44, 1.36, 3], [-8.4, 1.22, 2.24, 1.54, 2.6]]);
  loft(k, zs(range(10.2, 6, 14), range(6, -8.4, 34)), 40, body, z => (z > 8.75 ? edge : skin));
  k.rod([0, 1.83, 10.1], [0, 1.83, 11.1], 0.03, M.steel);   // 空速管
  // 座艙罩：金色鍍膜玻璃 + 框 + 座椅 + 抬頭顯示器
  const can = keyed([[6.35, 0.05, 2.56, 2.4, 2], [5.6, 0.44, 2.92, 2.3, 2], [4.6, 0.58, 3.3, 2.3, 2], [3.5, 0.6, 3.42, 2.3, 2], [2.3, 0.52, 3.26, 2.3, 2], [1.1, 0.34, 2.98, 2.3, 2], [0.2, 0.1, 2.74, 2.4, 2]]);
  loft(k, range(6.35, 0.2, 24), 28, can, (z, t) => (Math.min(t, TAU - t) > 1.62 ? null : Math.abs(z - 5.05) < 0.09 ? flat : M.amber));
  k.box(0.52, 0.85, 0.16, M.seat, 0, 2.62, 2.75, -0.2); k.box(0.5, 0.12, 0.5, M.seat, 0, 2.3, 3.05); k.box(0.3, 0.28, 0.12, M.seat, 0, 3.08, 2.62); k.box(0.8, 0.3, 0.3, M.black, 0, 2.62, 4.75);
  // 進氣口（兩側斜口方箱）
  [-1, 1].forEach(s => {
    const duct = keyed([[3.9, 0.5, 2.36, 1.12, 5], [2.4, 0.56, 2.42, 1.02, 5], [0, 0.5, 2.44, 1.0, 5], [-2.5, 0.3, 2.3, 1.1, 4]]);
    loft(k, range(3.9, -2.5, 12), 28, (z, t) => { const [x, y] = duct(z, t); return [s * 1.42 + x, y]; }, () => skin, null, (z, t) => z - (0.55 - Math.cos(t) * 0.55 + (Math.sin(t) * s > 0 ? 0.35 : 0)) * smooth(0.6, 3.9, z));
    const mouth = new THREE.PlaneGeometry(0.92, 1.5); k.add(mouth, M.black, s * 1.4, 1.72, 3.05, 0.72, s * 0.3);
    // 主翼、水平尾翼、外傾垂尾
    foil(k, skin, [[1.4, 2.1, 2.3, 8.6, 0.05], [6.7, 1.98, -4.1, 1.9, 0.04]], s); foil(k, skin, [[1.1, 1.92, -5.9, 3.9, 0.05], [4.3, 1.86, -8.3, 1.5, 0.04]], s);
    foil(k, skin, [[1.35, 2.45, -3.7, 3.9, 0.06], [2.55, 5.15, -6.6, 1.6, 0.05]], s, [0.92, -0.4]);
    foil(k, flat, [[1.0, 2.35, 5.2, 3.6, 0.03], [1.75, 2.3, 2.6, 1.2, 0.03]], s);   // 翼根延伸
    k.box(3.0, 0.035, 0.07, M.dark, s * 3.5, 2.15, -5.15, 0, s * -0.03, 0); k.box(1.8, 0.035, 0.07, M.dark, s * 5.6, 2.08, -5.3, 0, s * -0.03, 0);
    // 噴嘴（花瓣形）
    k.add(lathe([[0.74, 0], [0.76, -0.5], [0.68, -1.1], [0.56, -1.5], [0.5, -1.45], [0.6, -0.9], [0.62, -0.1]], 18), M.hot, s * 0.72, 1.88, -7.9);
    for (let i = 0; i < 18; i++) k.box(0.05, 0.05, 1.45, M.dark, s * 0.72 + Math.cos(i / 18 * TAU) * 0.65, 1.88 + Math.sin(i / 18 * TAU) * 0.65, -8.62, -Math.sin(i / 18 * TAU) * 0.14, Math.cos(i / 18 * TAU) * 0.14);
    k.add(new THREE.CircleGeometry(0.6, 18), M.black, s * 0.72, 1.88, -8.05, 0, PI);
    // 掛架 + 飛彈
    [[3.2, 1.45, -1.2, 3.1, 0.1], [4.7, 1.5, -2.7, 2.8, 0.09]].forEach(([x, y, z, L, r]) => {
      k.box(0.09, 0.42, 1.5, flat, s * x, y + 0.32, z - 0.1); k.cyl(r, r, L, M.missile, s * x, y, z, PI / 2); k.add(new THREE.ConeGeometry(r, 0.42, 10), M.dark, s * x, y, z + L / 2 + 0.21, PI / 2);
      [0, PI / 2].forEach(a => { k.box(0.52, 0.02, 0.34, M.missile, s * x, y, z - L / 2 + 0.22, 0, 0, a + PI / 4); k.box(0.42, 0.02, 0.24, M.missile, s * x, y, z + L * 0.2, 0, 0, a + PI / 4); });
    });
    k.cyl(0.075, 0.075, 2.7, M.missile, s * 6.78, 1.98, -4.4, PI / 2); k.add(new THREE.ConeGeometry(0.075, 0.3, 8), M.black, s * 6.78, 1.98, -2.9, PI / 2); [0, PI / 2].forEach(a => k.box(0.4, 0.02, 0.26, M.missile, s * 6.78, 1.98, -5.55, 0, 0, a + PI / 4));
    k.add(new THREE.SphereGeometry(0.06, 6, 5), s > 0 ? M.red : M.green, s * 6.72, 2.08, -4.0);
    k.rod([s * 1.55, 0.42, -2.0], [s * 1.25, 1.35, -1.8], 0.09, M.strut); k.rod([s * 1.5, 0.6, -2.0], [s * 1.2, 1.2, -1.0], 0.045, M.strut); wheel(k, s * 1.72, 0.42, -2.0, 0.42, 0.26); k.box(0.05, 0.6, 1.2, flat, s * 1.98, 1.0, -1.6, 0, 0, s * 0.3);
  });
  k.rod([0, 0.32, 5.2], [0, 1.4, 5.0], 0.07, M.strut); k.rod([0, 0.7, 5.2], [0, 1.3, 4.2], 0.04, M.strut); wheel(k, 0, 0.32, 5.25, 0.32, 0.2); k.box(0.2, 0.14, 0.08, M.lamp, 0, 0.9, 5.3);
  k.box(0.05, 0.5, 1.1, flat, 0.34, 0.95, 5.0); k.box(0.5, 0.05, 1.7, edge, 0, 2.8, -1.6, 0.06);
  return k.done();
}
export function buildFighter(color = '#607d8b') {
  const g = inst(once('fighter' + color, () => fighterParts(color)), new THREE.Group());
  const flame = new THREE.Group(); flame.position.set(0, 1.88, -9.3); flame.scale.setScalar(0.3); g.add(flame);
  const fg = once('flame', () => { const a = new THREE.ConeGeometry(0.44, 3.4, 14, 1, true); a.rotateX(-PI / 2); a.translate(0, 0, -1.6); return a; });
  [-0.72, 0.72].forEach(x => { const m = new THREE.Mesh(fg, M.flame); m.position.x = x; flame.add(m); });
  g.userData = { seat: new V3(0, 1.62, 3.1), kind: 'fighter', flame, gun: new V3(0, 1.85, 8.6) }; return g;
}

// ======================================================================
// 直升機共用：旋翼
// ======================================================================
function rotorParts(R, n, chord, mat, tip) {
  const k = new Kit();
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, b = new Kit(), pos = new Matrix(a);
    const st = [[0.55, 0, chord * 0.18, chord * 0.42, 0.14], [1.1, 0.01, chord * 0.32, chord, 0.12], [R * 0.92, -0.02, chord * 0.32, chord, 0.1], [R, -0.03, chord * 0.05, chord * 0.6, 0.08]];
    foil(b, mat, st); if (tip) b.box(0.42, 0.075, chord * 1.02, tip, R * 0.86, 0, -chord * 0.2);
    b.rod([0.1, 0, 0], [0.75, 0, 0], 0.075, M.steel); b.rod([0.5, -0.32, 0.16], [0.6, 0, 0.16], 0.022, M.steel);   // 變距連桿
    b.done().forEach(([g, m]) => { g.applyMatrix4(pos.m); k.add(g, m); });
  }
  k.cyl(0.24, 0.28, 0.2, M.dark, 0, 0, 0); k.cyl(0.33, 0.33, 0.05, M.steel, 0, -0.33, 0); k.add(new THREE.SphereGeometry(0.2, 12, 6, 0, TAU, 0, PI / 2), M.dark, 0, 0.09, 0); k.cyl(0.09, 0.1, 0.75, M.steel, 0, -0.4, 0);
  return k.done();
}
class Matrix { constructor(a) { this.m = new THREE.Matrix4().makeRotationY(a); } }

// ---------- 民用雙引擎直升機（大玻璃機頭、包圍式尾槳、滑橇）----------
function heliParts(color) {
  const k = new Kit(), paint = std(color, 0.35, 0.3), wt = std('#f2f4f5', 0.3, 0.32);
  const body = keyed([[2.75, 0.04, 1.32, 1.22, 2], [2.45, 0.5, 1.72, 0.86, 2.1], [1.9, 0.8, 2.16, 0.66, 2.3], [1.1, 0.97, 2.52, 0.58, 2.6], [0.1, 1.02, 2.64, 0.56, 2.9], [-1.0, 1.0, 2.62, 0.58, 2.8], [-1.9, 0.8, 2.5, 0.86, 2.5], [-2.7, 0.42, 2.34, 1.42, 2.1], [-3.4, 0.25, 2.24, 1.72, 2], [-5.0, 0.18, 2.24, 1.86, 2]]);
  const D = PI / 180;
  loft(k, zs(range(2.75, 1.35, 12), [1.24, 1.12], range(1.12, 0.12, 6), [0.02, -0.08], range(-0.08, -1.2, 6), [-1.3], range(-1.3, -5, 14)), 0, body, (z, t) => {
    const a = Math.min(t, TAU - t) / D;
    if (z > 1.24) return a < 2 && z < 2.6 ? wt : a < 118 && z < 2.6 && !(a > 62 && a < 65) ? M.clear : z > 2.6 || a > 118 ? paint : wt;          // 機頭玻璃 + 中柱
    if (z < 1.12 && z > 0.02 && a > 50 && a < 96) return M.clear; if (z < -0.08 && z > -1.2 && a > 50 && a < 92) return M.clear;           // 前門、後門窗
    return a > 100 || z < -2.2 ? paint : wt;
  }, [0, 2, 14, 26, 38, 50, 56, 62, 65, 74, 82, 90, 92, 96, 100, 108, 118, 130, 142, 154, 168, 180].reduce((l, a, i, A) => { l[i] = a * D; l[A.length * 2 - 2 - i] = (360 - a) * D; return l; }, []));
  // 儀錶板、兩張座椅
  k.box(1.1, 0.42, 0.3, M.black, 0, 1.12, 1.85, -0.3); [-0.42, 0.42].forEach(x => { k.box(0.46, 0.12, 0.46, M.seat, x, 0.92, 0.75); k.box(0.46, 0.72, 0.12, M.seat, x, 1.28, 0.5, -0.12); });
  // 引擎整流罩、排氣管
  const cowl = keyed([[1.02, 0.02, 2.62, 2.58, 2], [0.95, 0.2, 2.74, 2.48, 2.2], [0.5, 0.52, 2.95, 2.45, 2.6], [-0.4, 0.62, 3.08, 2.4, 3], [-1.4, 0.56, 3.0, 2.3, 2.8], [-2.3, 0.3, 2.62, 2.2, 2.2]]); loft(k, zs(range(1.02, 0.5, 6), range(0.5, -2.3, 12)), 24, cowl, () => paint);
  [-1, 1].forEach(s => {
    k.cyl(0.14, 0.12, 0.6, M.hot, s * 0.42, 2.72, -1.95, PI / 2 + 0.25, s * -0.35); k.box(0.02, 0.2, 0.5, M.black, s * 0.6, 2.74, 0.0);
    // 門柄
    [0.12, -1.05].forEach(z => k.box(0.04, 0.04, 0.16, M.dark, s * 1.03, 1.32, z));
    // 滑橇（前端翹起）
    const cv = new THREE.CatmullRomCurve3([[1.12, 0.34, 2.15], [1.12, 0.1, 1.85], [1.12, 0.05, 1.4], [1.12, 0.05, -1.5], [1.12, 0.07, -1.75]].map(([x, y, z]) => new V3(x * s, y, z))); k.add(new THREE.TubeGeometry(cv, 24, 0.05, 7), M.dark);
    [0.95, -0.95].forEach(z => { const c = new THREE.CatmullRomCurve3([[0, 0.6, z], [0.55, 0.56, z], [0.95, 0.34, z], [1.12, 0.07, z]].map(([x, y, q]) => new V3(x * s, y, q))); k.add(new THREE.TubeGeometry(c, 10, 0.042, 6), M.dark); });
    k.box(0.16, 0.03, 1.1, M.dark, s * 1.2, 0.3, 0.55);
    foil(k, wt, [[0.1, 2.12, -4.0, 0.62, 0.12], [1.25, 2.12, -4.05, 0.52, 0.1]], s); foil(k, paint, [[1.27, 1.78, -3.95, 0.7, 0.1], [1.27, 2.5, -4.2, 0.6, 0.1]], s, [1, 0]);
  });
  // 涵道尾槳
  const ring = new THREE.TorusGeometry(0.56, 0.1, 10, 28); ring.scale(1, 1, 1.5); k.add(ring, paint, 0, 2.12, -5.55, 0, PI / 2);
  foil(k, paint, [[0, 2.62, -5.15, 1.15, 0.13], [0, 3.55, -5.75, 0.62, 0.12]], 1, [1, 0]); foil(k, paint, [[0, 1.6, -5.2, 0.95, 0.13], [0, 1.15, -5.5, 0.6, 0.12]], 1, [1, 0]);
  [0, 1, 2].forEach(i => k.box(0.05, 1.05, 0.05, M.dark, 0.06, 2.12, -5.55, i * PI / 3 + 0.3));
  k.add(new THREE.SphereGeometry(0.07, 8, 6), M.red, 0, 3.6, -6.1); k.add(new THREE.SphereGeometry(0.06, 8, 6), M.red, 0, 0.55, -0.4); k.add(new THREE.SphereGeometry(0.1, 8, 6), M.lamp, 0, 0.72, 1.95); k.rod([0, 0.6, -1.2], [0, 0.35, -1.7], 0.015, M.dark);
  const num = new THREE.MeshStandardMaterial({ map: TX.signTex('B-PH28', color, '#ffffff', 256, 64, 'bold 46px sans-serif'), metalness: 0.2, roughness: 0.4 }); [-1, 1].forEach(s => k.add(new THREE.PlaneGeometry(0.9, 0.22), num, s * 0.262, 2.0, -3.6, 0, s * PI / 2 + s * 0.05));
  return k.done();
}
export function buildHeli(color = '#1565c0') {
  const g = inst(once('heli' + color, () => heliParts(color)), new THREE.Group());
  const rotor = inst(once('rot4', () => rotorParts(5.0, 4, 0.3, M.dark, std('#f5c518', 0.1, 0.5))), new THREE.Group()); rotor.position.set(0, 3.5, 0); g.add(rotor);
  const tail = inst(once('fen', () => { const k = new Kit(); for (let i = 0; i < 8; i++) { const b = new THREE.BoxGeometry(0.02, 0.4, 0.1); b.rotateY(0.5); b.translate(0, 0.3, 0); b.rotateX(i / 8 * TAU); k.add(b, M.steel); } k.cyl(0.12, 0.12, 0.16, M.dark, 0, 0, 0, 0, 0, PI / 2); return k.done(); }), new THREE.Group()); tail.position.set(0, 2.12, -5.55); g.add(tail);
  g.userData = { rotor, tail, seat: new V3(0.42, 0.95, 0.55), kind: 'heli' }; return g;
}

// ---------- 超級戰鬥直升機（前後座、平面玻璃艙、短翼火箭巢、機頭轉塔機炮）----------
function apacheParts(color) {
  const k = new Kit(), skin = new THREE.MeshStandardMaterial({ map: camoTex(color, 37), metalness: 0.2, roughness: 0.72 }), flat = std(color, 0.2, 0.7), dk = std(shade(color, 0.55), 0.3, 0.65);
  const body = keyed([[4.5, 0.2, 1.72, 1.32, 3], [4.05, 0.42, 1.92, 1.1, 3.6], [3.3, 0.52, 2.08, 1.02, 4], [2.2, 0.6, 2.3, 1.0, 4.4], [0.8, 0.68, 2.66, 1.0, 4.6], [-0.8, 0.72, 2.86, 1.04, 4.6], [-2.2, 0.58, 2.66, 1.24, 4], [-3.6, 0.38, 2.44, 1.52, 3.2], [-6.0, 0.24, 2.36, 1.78, 2.8], [-8.0, 0.17, 2.4, 1.92, 2.6]]);
  loft(k, zs(range(4.5, 2.2, 10), range(2.2, -8, 26)), 32, body, () => skin);
  // 兩級平面玻璃艙：玻璃面 + 粗框
  const pane = (a, b, c, d) => { const g = new THREE.BufferGeometry(), v = [a, b, c, a, c, d]; g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2)); g.computeVertexNormals(); k.add(g, M.clear); [[a, b], [b, c], [c, d], [d, a]].forEach(([p, q]) => k.rod(p, q, 0.035, flat, 5)); };
  const cab = (z0, z1, z2, yb0, yb1, yt, wb, wt, zb) => {   // 前底、前頂、後頂
    pane([-wb, yb0, z0], [wb, yb0, z0], [wt, yt, z1], [-wt, yt, z1]); pane([-wt, yt, z1], [wt, yt, z1], [wt, yt + 0.04, z2], [-wt, yt + 0.04, z2]);
    [-1, 1].forEach(s => pane([s * wb, yb0, z0], [s * wb, yb1, zb], [s * wt, yt + 0.04, z2], [s * wt, yt, z1]));
  };
  cab(3.5, 2.75, 1.75, 2.02, 2.3, 2.98, 0.5, 0.38, 1.7); cab(1.95, 1.3, 0.1, 2.5, 2.72, 3.5, 0.52, 0.4, 0.0);
  [[2.35, 1.72], [0.75, 2.15]].forEach(([z, y]) => { k.box(0.5, 0.1, 0.45, M.seat, 0, y, z); k.box(0.5, 0.95, 0.12, M.seat, 0, y + 0.45, z - 0.28, -0.12); k.box(0.7, 0.3, 0.16, M.black, 0, y + 0.42, z + 0.75); });
  k.box(0.9, 0.75, 0.12, flat, 0, 3.12, -0.06);
  // 主旋翼座、兩邊引擎艙
  const hump = keyed([[0.1, 0.42, 3.42, 2.6, 4], [-0.8, 0.5, 3.3, 2.6, 4], [-2.0, 0.4, 3.0, 2.4, 3.4], [-3.2, 0.2, 2.6, 2.2, 3]]); loft(k, range(0.1, -3.2, 12), 22, hump, () => skin);
  const pods = [];
  [-1, 1].forEach(s => {
    const eng = keyed([[0.62, 0.3, 2.92, 2.34, 3], [0.2, 0.4, 3.04, 2.24, 3.2], [-1.4, 0.42, 3.04, 2.22, 3.2], [-2.3, 0.32, 2.9, 2.34, 3]]); loft(k, range(0.62, -2.3, 12), 22, (z, t) => { const [x, y] = eng(z, t); return [x + s * 1.02, y]; }, () => skin);
    k.add(new THREE.CircleGeometry(0.27, 16), M.black, s * 1.02, 2.63, 0.63); k.add(new THREE.ConeGeometry(0.13, 0.3, 12), M.dark, s * 1.02, 2.63, 0.75, PI / 2);
    k.box(0.46, 0.46, 0.75, M.hot, s * 1.14, 2.68, -2.55, 0, s * -0.3); k.box(0.36, 0.34, 0.1, M.black, s * 1.27, 2.68, -2.93, 0, s * -0.3);
    k.box(0.32, 0.62, 3.2, flat, s * 0.78, 1.42, 1.3); k.box(0.3, 0.06, 2.9, dk, s * 0.8, 1.75, 1.3);   // 側邊電子艙
    // 短翼、掛架
    foil(k, skin, [[0.6, 1.98, 0.75, 1.25, 0.16], [2.75, 1.86, 0.55, 0.95, 0.13]], s);
    [1.55, 2.4].forEach(x => k.box(0.12, 0.34, 0.8, dk, s * x, 1.66, 0.2));
    // 19 管火箭巢
    k.add(lathe([[0.3, -0.95], [0.34, -0.8], [0.34, 0.85], [0.31, 0.92]], 18), flat, s * 1.55, 1.24, 0.35); k.add(new THREE.CircleGeometry(0.31, 18), dk, s * 1.55, 1.24, 1.26); k.add(new THREE.CircleGeometry(0.3, 18), M.black, s * 1.55, 1.24, -0.59, 0, PI);
    [[0, 1], [0.12, 6], [0.235, 12]].forEach(([r, n]) => { for (let i = 0; i < n; i++) k.add(new THREE.CircleGeometry(0.043, 8), M.black, s * 1.55 + Math.cos(i / n * TAU) * r, 1.24 + Math.sin(i / n * TAU) * r, 1.268); });
    // 四聯裝飛彈
    k.box(0.62, 0.1, 1.0, dk, s * 2.4, 1.42, 0.2); [[-0.2, 1.24], [0.2, 1.24], [-0.2, 0.92], [0.2, 0.92]].forEach(([dx, y]) => { k.cyl(0.09, 0.09, 1.45, M.dark, s * 2.4 + dx, y, 0.2, PI / 2, 0, 0, 10); k.add(new THREE.SphereGeometry(0.09, 10, 6), M.glass, s * 2.4 + dx, y, 0.93); [0, PI / 2].forEach(a => k.box(0.34, 0.015, 0.18, M.dark, s * 2.4 + dx, y, -0.42, 0, 0, a + PI / 4)); });
    pods.push(new V3(s * 1.55, 1.24, 1.3));
    // 固定主輪
    k.rod([s * 0.62, 1.2, 1.7], [s * 1.08, 0.42, 1.15], 0.085, flat); k.rod([s * 0.66, 1.55, 0.9], [s * 1.05, 0.5, 1.12], 0.055, M.steel); wheel(k, s * 1.2, 0.38, 1.1, 0.38, 0.24);
    k.add(new THREE.SphereGeometry(0.06, 6, 5), s > 0 ? M.red : M.green, s * 2.8, 1.88, 0.1); foil(k, skin, [[0.08, 1.98, -7.55, 0.95, 0.12], [1.55, 1.98, -7.6, 0.8, 0.1]], s);
    const num = once('phnum' + color, () => new THREE.MeshStandardMaterial({ map: TX.signTex('PH-28', color, '#d9dccb', 256, 64, 'bold 46px sans-serif'), roughness: 0.75 })); k.add(new THREE.PlaneGeometry(1.1, 0.27), num, s * 0.42, 2.0, -3.7, 0, s * (PI / 2 + 0.07));
  });
  // 機頭感應轉塔、機炮
  k.cyl(0.3, 0.32, 0.5, dk, 0, 1.55, 4.55); k.add(new THREE.SphereGeometry(0.3, 14, 10), dk, 0, 1.82, 4.55); k.box(0.24, 0.24, 0.1, M.glass, -0.05, 1.6, 4.85); k.cyl(0.13, 0.13, 0.34, dk, 0.32, 2.02, 4.4, PI / 2); k.add(new THREE.CircleGeometry(0.1, 12), M.glass, 0.32, 2.02, 4.575);
  k.cyl(0.26, 0.2, 0.3, dk, 0, 0.92, 2.9); k.box(0.24, 0.24, 0.8, M.dark, 0, 0.72, 2.85); k.cyl(0.045, 0.05, 1.75, M.black, 0, 0.72, 4.0, PI / 2); k.cyl(0.075, 0.075, 0.24, M.black, 0, 0.72, 4.8, PI / 2);
  // 垂尾、尾輪、天線
  foil(k, skin, [[0, 2.1, -7.0, 1.75, 0.13], [0, 4.0, -8.15, 0.95, 0.12]], 1, [1, 0]); k.rod([0, 1.9, -7.6], [0, 0.55, -8.1], 0.07, flat); k.rod([0, 1.9, -7.0], [0, 0.6, -8.05], 0.045, M.steel); wheel(k, 0, 0.25, -8.15, 0.25, 0.16);
  k.box(0.04, 0.3, 0.22, dk, 0, 2.5, -4.4); k.add(new THREE.SphereGeometry(0.07, 8, 6), M.red, 0, 4.05, -8.6); k.box(0.4, 0.2, 0.28, dk, 0, 2.4, -5.4);
  return { parts: k.done(), pods };
}
export function buildApache(color = '#4b5320') {
  const { parts, pods } = once('apache' + color, () => apacheParts(color)), g = inst(parts, new THREE.Group());
  const rotor = inst(once('rotA', () => { const k = new Kit(); rotorParts(6.6, 4, 0.46, M.black, null).forEach(([q, m]) => k.add(q.clone(), m)); k.cyl(0.09, 0.09, 0.8, M.dark, 0, 0.4, 0); k.add(new THREE.SphereGeometry(0.5, 20, 12), std('#4a4f3a', 0.2, 0.6), 0, 0.95, 0, 0, 0, 0, 1, 0.56, 1); return k.done(); }), new THREE.Group()); rotor.position.set(0, 3.95, -0.6); g.add(rotor);
  const tail = inst(once('tailA', () => { const k = new Kit(); [0.45, -0.45, PI + 0.45, PI - 0.45].forEach((a, i) => { const b = new THREE.BoxGeometry(0.03, 1.2, 0.2); b.rotateY(0.2); b.translate(i % 2 ? 0.06 : -0.06, 0.72, 0); b.rotateX(a); k.add(b, M.black); }); k.cyl(0.12, 0.12, 0.3, M.steel, 0, 0, 0, 0, 0, PI / 2); return k.done(); }), new THREE.Group()); tail.position.set(-0.36, 3.55, -8.35); g.add(tail);
  g.userData = { rotor, tail, seat: new V3(0, 2.15, 0.72), kind: 'apache', gun: new V3(0, 0.72, 5.0), pods }; return g;
}
