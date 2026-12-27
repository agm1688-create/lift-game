// 柏熙酒店外殼：參考澳門路氹金色宮殿式酒店嘅真實外形（相片只係用嚟睇，全部幾何同貼圖都係自己畫）
// 兩翼向湖彎入、深古銅紅玻璃 + 米白橫帶、中間一條金色直身、頂部金色簷口、下面白色拱廊裙樓 + 紅色圓頂
// 外殼全部只畫向外嗰面：喺房入面望出去唔會俾外殼遮住
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { goldMat } from './avatar.js';

const R = 180, Z0 = 17, ZC = Z0 + R;          // 正面圓弧：圓心喺湖嗰邊
const PHI = Math.asin(56 / R), DEEP = 24;     // 翼嘅末端角度、翼嘅厚度
const POD = 4, POD_H = 10.4;                  // 裙樓比主樓突出幾多、幾高
const at = (r, a) => [r * Math.sin(a), ZC - r * Math.cos(a)];   // 極座標 → 本地 x, z

// 一幅跟住路徑行嘅直牆；路徑由上面睇順時針行 → 向外。u 以米計，v 以米計
function ribbon(pts, y0, y1, us = 1, vs = 1, out = 0) {
  const n = pts.length, nor = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    nor.push([dz / l, -dx / l]);
  }
  const P = [], N = [], U = [], I = []; let s = 0;
  for (let i = 0; i < n; i++) {
    if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const x = pts[i][0] + nor[i][0] * out, z = pts[i][1] + nor[i][1] * out;
    P.push(x, y0, z, x, y1, z); N.push(nor[i][0], 0, nor[i][1], nor[i][0], 0, nor[i][1]); U.push(-s / us, y0 / vs, -s / us, y1 / vs);
    if (i) { const a = i * 2 - 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  return g;
}
const arc = (r, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => at(r, a0 + (a1 - a0) * i / n));
const boxG = (x0, y0, z0, x1, y1, z1) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g; };

// 攞走向酒店嗰面（-z）：喺房入面望出去唔會俾外牆背面遮住
function noBack(g0) {
  const g = g0.index ? g0.toNonIndexed() : g0, n = g.attributes.normal, keep = [];
  for (let i = 0; i < n.count; i += 3) if (n.getZ(i) > -0.7) keep.push(i, i + 1, i + 2);
  const o = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k], v = new Float32Array(keep.length * a.itemSize); keep.forEach((j, i) => { for (let c = 0; c < a.itemSize; c++) v[i * a.itemSize + c] = a.array[j * a.itemSize + c]; }); o.setAttribute(k, new THREE.BufferAttribute(v, a.itemSize)); }
  return o;
}

// ---------- 貼圖 ----------
// 32 米闊 × 16 米高（4 層）：古銅紅反光玻璃，每 2 層一條米白橫帶
function glassTex(kind) {
  const W = 1024, H = 512;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const t = TX.canvasTex(W, H, (g) => {
    const metal = kind === 'rm';   // 粗糙度（綠）/ 金屬度（藍）圖
    g.fillStyle = metal ? 'rgb(0,64,135)' : '#4b2126'; g.fillRect(0, 0, W, H);
    for (let f = 0; f < 4; f++) for (let i = 0; i < 16; i++) {
      const x = i * 64, y = f * 128, k = rnd();
      if (!metal) {
        const gr = g.createLinearGradient(0, y, 0, y + 128);
        const b = 0.85 + k * 0.4;
        gr.addColorStop(0, `rgb(${112 * b | 0},${58 * b | 0},${58 * b | 0})`); gr.addColorStop(0.62, `rgb(${86 * b | 0},${40 * b | 0},${44 * b | 0})`); gr.addColorStop(1, `rgb(${56 * b | 0},${25 * b | 0},${30 * b | 0})`);
        g.fillStyle = gr; g.fillRect(x, y, 64, 128);
        if (rnd() < 0.16) { g.fillStyle = 'rgba(255,205,130,.35)'; g.fillRect(x + 6, y + 40, 52, 66); }        // 有人開燈
        else if (rnd() < 0.3) { g.fillStyle = 'rgba(240,220,200,.12)'; g.fillRect(x + 6, y + 34, 22, 78); }     // 拉咗窗簾
        g.fillStyle = 'rgba(35,14,16,.55)'; g.fillRect(x, y + 116, 64, 12);                                     // 樓板位
      }
      g.fillStyle = metal ? 'rgb(0,110,120)' : '#2c1214'; g.fillRect(x, y, 3, 128); g.fillRect(x + 31, y, 2, 128);
    }
    [0, 256].forEach(y => {
      g.fillStyle = metal ? 'rgb(0,170,10)' : '#efe2c8'; g.fillRect(0, y, W, 20);
      if (!metal) { g.fillStyle = 'rgba(120,85,50,.55)'; g.fillRect(0, y + 20, W, 3); g.fillStyle = '#d0a552'; g.fillRect(0, y + 8, W, 3); }
    });
  });
  if (kind === 'rm') t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
// 中間金色直身：8 米 × 8 米
const goldTex = () => { const t = TX.canvasTex(256, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#b98a34'); gr.addColorStop(0.5, '#f0cf7a'); gr.addColorStop(1, '#b98a34');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? 'rgba(110,70,15,.34)' : 'rgba(110,70,15,.2)'; g.fillRect(x * 64 + 7, y * 64 + 9, 50, 46); }
  g.fillStyle = '#fff0c4'; for (let x = 0; x <= 4; x++) g.fillRect(x * 64 - 2, 0, 4, h); g.fillStyle = '#8a6322'; for (let y = 0; y < 4; y++) g.fillRect(0, y * 64, w, 4);
}); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
// 裙樓拱門後面嘅玻璃：暖燈 + 窗格
const shopTex = () => { const t = TX.canvasTex(256, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5a3d22'); gr.addColorStop(0.45, '#8a6436'); gr.addColorStop(1, '#2a1d14');
  g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#e9dcc0';
  for (let x = 0; x < 8; x++) g.fillRect(x * 32, 0, 3, h); for (let y = 0; y < 6; y++) g.fillRect(0, y * 44, w, 3);
}); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

export function buildPalace(root, colliders, HX, HZ, roofY) {
  const cream = new THREE.MeshStandardMaterial({ color: '#f3e9d6', roughness: 0.75 });
  const red = new THREE.MeshStandardMaterial({ color: '#b3202a', roughness: 0.55 });
  const glass = new THREE.MeshStandardMaterial({ map: glassTex('c'), roughnessMap: glassTex('rm'), metalness: 1, roughness: 1, envMapIntensity: 1.3 });
  glass.emissive = new THREE.Color('#ffffff'); glass.emissiveMap = glass.map; glass.emissiveIntensity = 0.16;
  glass.metalnessMap = glass.roughnessMap;
  const goldGlass = new THREE.MeshStandardMaterial({ map: goldTex(), metalness: 0.65, roughness: 0.28, emissive: '#5a3a08', emissiveIntensity: 0.35 });
  const shop = new THREE.MeshStandardMaterial({ map: shopTex(), roughness: 0.2, metalness: 0.3, emissive: '#6b4a1e', emissiveIntensity: 0.35 });
  const gold2 = new THREE.MeshStandardMaterial({ color: '#a47c34', metalness: 0.35, roughness: 0.5, emissive: '#4a3008', emissiveIntensity: 0.2, side: THREE.DoubleSide });
  const goldS = gold2.clone(); goldS.side = THREE.FrontSide;
  const roofM = new THREE.MeshStandardMaterial({ color: '#b9aa92', roughness: 0.95 });
  const parts = new Map();
  const add = (g, m) => { const h = g.index ? g.toNonIndexed() : g; if (!parts.has(m)) parts.set(m, []); parts.get(m).push(h); };

  // ---------- 主樓：前弧、兩端、後弧、中間後身 ----------
  const top = roofY, bot = POD_H - 0.4, mx = 32.75, mz = -16.75;
  const aIn = Math.asin(mx / (R + DEEP)), zIn = at(R + DEEP, aIn)[1];
  const loop = {
    front: arc(R, PHI, -PHI, 48),
    endL: [at(R, -PHI), at(R + DEEP, -PHI)], backL: arc(R + DEEP, -PHI, -aIn, 10),
    endR: [at(R + DEEP, PHI), at(R, PHI)], backR: arc(R + DEEP, aIn, PHI, 10),
    sideL: [[-mx, zIn], [-mx, mz]], rear: [[-mx, mz], [mx, mz]], sideR: [[mx, mz], [mx, zIn]],
  };
  for (const [k, p] of Object.entries(loop)) {
    const main = /side|rear/.test(k);
    add(ribbon(p, main ? 0 : bot, top, 32, 16), glass);
    // 簷口：米白帶 + 三級金邊
    add(ribbon(p, top - 2.4, top - 0.6, 1, 1, 0.25), cream);
    add(ribbon(p, top - 0.6, top + 0.5, 1, 1, 0.7), gold2); add(ribbon(p, top + 0.5, top + 3.6, 1, 1, 0.35), gold2); add(ribbon(p, top + 3.6, top + 4.4, 1, 1, 0.9), gold2);
  }
  // 簷口上面嘅金邊頂面 + 兩翼天台
  const sector = (r0, r1, a0, a1, y, n) => {
    const P = [], I = [], U = [], N = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; [r0, r1].forEach(r => { const [x, z] = at(r, a); P.push(x, y, z); N.push(0, 1, 0); U.push(x / 4, z / 4); }); if (i) { const k = i * 2 - 2; I.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
  };
  add(sector(R, R + DEEP, -PHI, PHI, top - 0.1, 32), roofM);
  add(sector(R - POD, R, -PHI - 0.02, -9 / R, POD_H, 16), roofM); add(sector(R - POD, R, 9 / R, PHI + 0.02, POD_H, 16), roofM);
  // 翼端同中間轉角：米白直柱（好似真樓咁收邊）
  const pier = (x, z, w, y0, y1, m = cream, ry = 0) => { const g = new THREE.BoxGeometry(w, y1 - y0, w); g.rotateY(ry); g.translate(x, (y0 + y1) / 2, z); add(g, m); };
  [-1, 1].forEach(s => {
    [[R, PHI], [R + DEEP, PHI]].forEach(([r, a]) => { const [x, z] = at(r, a * s); pier(x, z, 1.8, bot, top + 0.4, cream, -a * s); });
    // 靠近中間嘅直身分界（窄金條）
    [0.42, 0.72].forEach(f => { const [x, z] = at(R - 0.1, PHI * f * s); pier(x, z, 0.5, bot, top, goldS, -PHI * f * s); });
  });

  // ---------- 中間金色直身 + 招牌 ----------
  const bz = 20.2, by1 = top + 6;
  add(ribbon([[5.4, bz - 0.9], [2.8, bz - 0.15], [0, bz], [-2.8, bz - 0.15], [-5.4, bz - 0.9]], bot, by1, 8, 8), goldGlass);
  [-1, 1].forEach(s => {
    add(noBack(boxG(s * 6.5 - 1.1, bot, 16.9, s * 6.5 + 1.1, by1 + 0.8, bz + 0.1)), cream);
    add(noBack(boxG(s * 6.5 - 0.35, bot, bz + 0.1, s * 6.5 + 0.35, by1, bz + 0.45)), goldS);
    add(noBack(boxG(s * 8.0 - 0.3, bot, 16.9, s * 8.0 + 0.3, top + 3, bz - 1)), goldS);
  });
  add(boxG(-8.6, by1 + 0.8, 16.9, 8.6, by1 + 1.8, bz + 0.9), gold2);
  { // 弧形山花
    const sh = new THREE.Shape(); sh.moveTo(-10, 0); sh.lineTo(10, 0); sh.lineTo(10, 4.2); sh.quadraticCurveTo(0, 8.2, -10, 4.2); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 2.4, bevelEnabled: false, curveSegments: 16 }); g.translate(0, top - 0.4, bz + 0.2 - 1.2); add(g, cream);
    const s2 = new THREE.Shape(); s2.moveTo(-10.5, 4.2); s2.quadraticCurveTo(0, 8.4, 10.5, 4.2); s2.lineTo(10.5, 5); s2.quadraticCurveTo(0, 9.3, -10.5, 5); s2.closePath();
    const g2 = new THREE.ExtrudeGeometry(s2, { depth: 3, bevelEnabled: false, curveSegments: 16 }); g2.translate(0, top - 0.4, bz - 1.2); add(g2, gold2);
    const mk = (z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(17, 3.4), new THREE.MeshBasicMaterial({ map: TX.signTex('柏 熙 酒 店', '#f3e9d6', '#8a5a12', 1024, 205, 'bold 170px serif') })); m.position.set(0, top + 2.2, z); m.rotation.y = ry; root.add(m); };
    mk(bz + 1.45, 0);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(26, 5), new THREE.MeshBasicMaterial({ map: TX.signTex('柏 熙 酒 店', '#5a1a0e', '#ffd77a', 1024, 196, 'bold 150px serif') })); back.position.set(0, top - 6, mz - 0.3); back.rotation.y = Math.PI; root.add(back);
  }

  // ---------- 白色拱廊裙樓：一格一格 instance ----------
  const BW = 7.7;
  const archHole = (cx, w, y0, y1) => { const p = new THREE.Path(), r = w / 2; p.moveTo(cx - r, y0); p.lineTo(cx - r, y1 - r); p.absarc(cx, y1 - r, r, Math.PI, 0, true); p.lineTo(cx + r, y0); p.closePath(); return p; };
  const bayShape = new THREE.Shape(); bayShape.moveTo(-BW / 2, 0); bayShape.lineTo(BW / 2, 0); bayShape.lineTo(BW / 2, POD_H); bayShape.lineTo(-BW / 2, POD_H); bayShape.closePath();
  bayShape.holes.push(archHole(0, 4.6, 0.15, 5.6)); [-2, 0, 2].forEach(x => bayShape.holes.push(archHole(x, 1.35, 7.0, 9.5)));
  const wall = new THREE.ExtrudeGeometry(bayShape, { depth: 0.8, bevelEnabled: false, curveSegments: 7 }); wall.translate(0, 0, -0.8);
  const cr = [wall, boxG(-BW / 2, 6.0, 0, BW / 2, 6.35, 0.55), boxG(-BW / 2, POD_H - 0.35, -0.3, BW / 2, POD_H, 0.7), boxG(-BW / 2, 9.75, 0, BW / 2, 9.9, 0.35), boxG(-BW / 2, POD_H + 0.85, 0.1, BW / 2, POD_H + 1.02, 0.45)];
  [-1, 1].forEach(s => { cr.push(boxG(s * 3.35 - 0.42, 0, 0, s * 3.35 + 0.42, 6.0, 0.4), boxG(s * 3.35 - 0.58, 0, 0, s * 3.35 + 0.58, 0.7, 0.55), boxG(s * 3.35 - 0.55, 5.5, 0, s * 3.35 + 0.55, 6.0, 0.52), boxG(s * 3.35 - 0.3, 6.35, 0, s * 3.35 + 0.3, 9.75, 0.3)); });
  for (let i = 0; i < 11; i++) { const x = -BW / 2 + 0.35 + i * 0.7; cr.push(boxG(x - 0.09, POD_H, 0.18, x + 0.09, POD_H + 0.86, 0.38)); }   // 欄杆
  [-2, 0, 2].forEach(x => cr.push(boxG(x - 0.85, 6.75, 0, x + 0.85, 6.95, 0.6)));                                                          // 小露台
  const bayCream = mergeGeometries(cr.map(noBack), false);
  // 紅色扇形帳篷 + 金色滾邊
  const aw = new THREE.SphereGeometry(2.55, 12, 5, 0, Math.PI, 0, Math.PI / 2); aw.scale(1, 0.72, 0.62); aw.translate(0, 3.75, 0.05);
  const awS = [-2, 0, 2].map(x => { const g = new THREE.SphereGeometry(0.82, 8, 4, 0, Math.PI, 0, Math.PI / 2); g.scale(1, 0.7, 0.75); g.translate(x, 9.0, 0.05); return g; });
  const bayRed = mergeGeometries([aw, ...awS].map(g => g.toNonIndexed()), false);
  const trimG = new THREE.TorusGeometry(2.55, 0.09, 5, 18, Math.PI); trimG.rotateX(Math.PI / 2); trimG.scale(1, 1, 0.62); trimG.translate(0, 3.72, 0.05);

  const bays = [];   // [x, z, 向外角度, 闊度比例]
  const run = (pts, n) => {   // 沿住一條線平均放 n 格
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = cum[cum.length - 1], pos = s => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
    for (let k = 0; k < n; k++) { const a = pos(L * k / n), b = pos(L * (k + 1) / n), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); bays.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(dz, -dx), l / BW]); }
    add(ribbon(pts, 0, POD_H, 4, 5.2, -0.55), shop);
  };
  const RF = R - POD, RB = R + DEEP + 1.2, aS = 9.4 / RF, ex = 3.2 / R, aE = PHI + ex, aB = Math.asin((mx + 0.4) / RB);
  run(arc(RF, aE, aS, 14), 6); run(arc(RF, -aS, -aE, 14), 6);
  run([at(RF, -aE), at(RB, -aE)], 4); run([at(RB, aE), at(RF, aE)], 4);
  run(arc(RB, -aE, -aB, 8), 4); run(arc(RB, aB, aE, 8), 4);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  [[bayCream, cream], [bayRed, red], [trimG, gold2]].forEach(([g, m]) => {
    const im = new THREE.InstancedMesh(g, m, bays.length);
    bays.forEach(([x, z, ry, k], i) => { q.setFromAxisAngle(up, ry); im.setMatrixAt(i, mtx.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(k * 1.004, 1, 1))); });
    im.frustumCulled = false; im.castShadow = m === cream; im.receiveShadow = true; root.add(im);
  });

  // ---------- 正門門樓（雨篷上面）：拱窗 + 紅色大圓頂 ----------
  add(noBack(boxG(-9.3, 4.7, 17, 9.3, 11.6, 22)), cream); add(noBack(boxG(-9.8, 11.6, 16.9, 9.8, 12.3, 22.6)), goldS); add(noBack(boxG(-9.6, 4.7, 17, 9.6, 5.1, 22.35)), goldS);
  [-6.6, -2.2, 2.2, 6.6].forEach(x => {
    const sh = new THREE.Shape(); sh.moveTo(x - 1.35, 6.2); sh.lineTo(x - 1.35, 9.2); sh.absarc(x, 9.2, 1.35, Math.PI, 0, true); sh.lineTo(x + 1.35, 6.2); sh.closePath();
    const g = new THREE.ShapeGeometry(sh, 8); g.translate(0, 0, 22.04); add(g, shop);
    const a = new THREE.SphereGeometry(1.6, 10, 4, 0, Math.PI, 0, Math.PI / 2); a.scale(1, 0.75, 0.6); a.translate(x, 9.3, 22.05); add(a, red);
  });
  // 門口兩邊封口牆（唔可以行入拱廊牆後面）
  [-1, 1].forEach(s => { const x0 = Math.min(s * 9.2, s * 9.9), x1 = Math.max(s * 9.2, s * 9.9); add(boxG(x0, 0, 16.4, x1, 4.8, 21.4), cream); colliders.push({ min: [x0 + HX, 0, 16.4 + HZ], max: [x1 + HX, 4.8, 21.4 + HZ] }); });
  // 紅色圓頂亭：白鼓 + 有瓣嘅紅頂 + 金頂珠
  const dome = (x, z, r, y, seg = 16) => {
    const d = new THREE.CylinderGeometry(r * 0.86, r * 0.9, r * 0.75, seg); d.translate(x, y + r * 0.375, z); add(d, cream);
    const e = new THREE.CylinderGeometry(r * 1.05, r * 0.95, r * 0.14, seg); e.translate(x, y + r * 0.8, z); add(e, gold2);
    const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(r * 1.02 * Math.cos(t * Math.PI / 2) ** 0.85 + 0.001, r * 0.62 * Math.sin(t * Math.PI / 2))); }
    const l = new THREE.LatheGeometry(pts, seg); l.translate(x, y + r * 0.86, z); add(l, red);
    for (let i = 0; i < 8; i++) { const c = new THREE.TorusGeometry(r * 1.02, r * 0.022, 4, 10, Math.PI / 2); c.scale(1, 0.62, 1); c.rotateY(i / 8 * Math.PI * 2); c.translate(x, y + r * 0.87, z); add(c, gold2); }
    const f = new THREE.ConeGeometry(r * 0.09, r * 0.55, 8); f.translate(x, y + r * 1.7, z); add(f, gold2);
  };
  dome(0, 19.4, 4.3, 12.3, 20);
  [-1, 1].forEach(s => { [0.36, 0.68].forEach(f => { const [x, z] = at(RF + 2.4, PHI * f * s); dome(x, z, 2.3, POD_H); }); const [ax, az] = at(RF + 3.2, (aE - 0.018) * s); dome(ax, az, 3.6, POD_H, 18); });
  for (const [m, list] of parts) { const o = new THREE.Mesh(mergeGeometries(list, false), m); list.forEach(g => g.dispose()); o.castShadow = m === cream || m === glass; o.receiveShadow = true; root.add(o); }

  // ---------- 湖邊步道：米色石地磚 ----------
  const pave = new THREE.MeshStandardMaterial({ map: TX.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8c7a6'; g.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x * 3 + y * 5) % 4 ? 'rgba(255,248,230,.22)' : 'rgba(150,110,70,.2)'; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); }
    g.strokeStyle = '#a98f68'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
  }, 35, 4.6), roughness: 0.85 });
  const pv = new THREE.Mesh(new THREE.PlaneGeometry(140, 18.4), pave); pv.rotation.x = -Math.PI / 2; pv.position.set(0, 0.022, 27.2); pv.receiveShadow = true; root.add(pv);

  // ---------- 裙樓天台嘅棕櫚樹 ----------
  const palms = []; [-1, 1].forEach(s => { for (let i = 0; i < 7; i++) palms.push(at(R - 1.6 + (i % 2) * 0.8, (0.075 + i * 0.037) * s)); });
  const trunk = new THREE.CylinderGeometry(0.1, 0.17, 3.2, 6); trunk.translate(0, 1.6, 0);
  const leaves = []; for (let i = 0; i < 9; i++) { const g = new THREE.PlaneGeometry(0.55, 2.3, 1, 4), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const t = (p.getY(k) + 1.15) / 2.3, w = p.getX(k) * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12)); p.setXYZ(k, w, 0.75 * Math.sin(t * 2.6) - t * 0.35, t * 2.1); } g.rotateY(i / 9 * Math.PI * 2 + (i % 2) * 0.2); g.translate(0, 3.1, 0); g.computeVertexNormals(); leaves.push(g); }
  [[trunk, new THREE.MeshStandardMaterial({ color: '#8a6b48', roughness: 1 })], [mergeGeometries(leaves, false), new THREE.MeshStandardMaterial({ color: '#3f7d36', roughness: 0.9, side: THREE.DoubleSide })]].forEach(([g, m]) => {
    const im = new THREE.InstancedMesh(g, m, palms.length); palms.forEach(([x, z], i) => { q.setFromAxisAngle(up, i * 1.3); const k = 0.9 + (i * 37 % 10) / 28; im.setMatrixAt(i, mtx.compose(new THREE.Vector3(x, POD_H, z), q, new THREE.Vector3(k, k, k))); }); im.frustumCulled = false; root.add(im);
  });

  // ---------- 碰撞：沿弧分細格，每格一個方盒 ----------
  const col = (r0, r1, a0, a1, h) => {
    const pts = [at(r0, a0), at(r0, a1), at(r1, a0), at(r1, a1)], X = pts.map(p => p[0]), Z = pts.map(p => p[1]);
    let x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z);
    if (x0 < 32.4 && x1 > -32.4 && z0 < 16.7) { if (r0 >= R) { if (x0 > 0) x0 = Math.max(x0, 32.4); else x1 = Math.min(x1, -32.4); } else z0 = 16.7; }   // 唔可以入到主樓室內
    if (x1 - x0 < 0.05 || z1 - z0 < 0.05) return;
    colliders.push({ min: [x0 + HX, 0, z0 + HZ], max: [x1 + HX, h, z1 + HZ] });
  };
  [-1, 1].forEach(s => {
    const N = 14; for (let i = 0; i < N; i++) { const a0 = aS + (aE - aS) * i / N, a1 = aS + (aE - aS) * (i + 1) / N; col(RF, R, s > 0 ? a0 : -a1, s > 0 ? a1 : -a0, POD_H); }
    const M = 8, b0 = Math.asin(32.4 / (R + DEEP)); for (let i = 0; i < M; i++) { const a0 = b0 + (aE - b0) * i / M, a1 = b0 + (aE - b0) * (i + 1) / M; for (let j = 0; j < 4; j++) col(R + DEEP * j / 4, R + DEEP * (j + 1) / 4 + (j === 3 ? 1.2 : 0), s > 0 ? a0 : -a1, s > 0 ? a1 : -a0, i === M - 1 ? POD_H : top); }
  });
}
