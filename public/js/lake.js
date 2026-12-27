// 酒店前面嘅表演湖：會郁嘅水面、扇形音樂噴泉（喺顯示卡計，唔使手機 CPU 逐粒計）、紅金色圓形纜車廂
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { goldMat } from './avatar.js';

// 水波法線圖（可以無縫重複）
function waveNormal() {
  const N = 128, h = new Float32Array(N * N), W = [[1, 2, 1], [3, -1, 0.6], [-2, 5, 0.4], [6, 3, 0.25], [-5, -7, 0.18], [9, -4, 0.12]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = W.reduce((s, [a, b, k], i) => s + k * Math.sin((a * x + b * y) / N * Math.PI * 2 + i * 1.7), 0);
  const t = TX.canvasTex(N, N, g => {
    const im = g.createImageData(N, N), H = (x, y) => h[((y + N) % N) * N + (x + N) % N];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; im.data[i] = 128 + (H(x - 1, y) - H(x + 1, y)) * 95; im.data[i + 1] = 128 + (H(x, y + 1) - H(x, y - 1)) * 95; im.data[i + 2] = 255; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0);
  });
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function buildLake(scene, L) {
  const nm = waveNormal(); nm.repeat.set(L.w / 9, L.d / 9);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.d), new THREE.MeshStandardMaterial({ color: '#14506a', metalness: 0.35, roughness: 0.12, normalMap: nm, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.3 }));
  water.rotation.x = -Math.PI / 2; water.position.set(L.cx, 0.05, L.cz); water.receiveShadow = true; scene.add(water);

  // 噴泉：[x, z, 高度, 側斜, 分組, 粒數]
  const jets = [];
  for (let i = 0; i < 25; i++) { const a = (i / 24 - 0.5) * 2; jets.push([a * 50, -4 - a * a * 8, 15, 0, i, 120]); }        // 後排弧形
  for (let i = 0; i < 17; i++) { const a = (i / 16 - 0.5) * 2; jets.push([a * 20, 3 - a * a * 6, 10, a * 9, 40 + i, 95]); } // 前面扇形（向兩邊散開）
  jets.push([0, -3, 27, 0, 99, 300]); [-1, 1].forEach(s => jets.push([s * 27, -2, 19, 0, 80 + s, 180]));                    // 三條主噴柱
  const A = [], B = [], C = [];
  jets.forEach(([x, z, h, sl, g, n]) => { for (let k = 0; k < n; k++) { A.push(L.cx + x, 0.1, L.cz + z); B.push(h, sl, g, k / n); C.push(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()); } });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); geo.setAttribute('jet', new THREE.Float32BufferAttribute(B, 4)); geo.setAttribute('rnd', new THREE.Float32BufferAttribute(C, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, px: { value: innerHeight * Math.min(devicePixelRatio, 1.5) } },
    vertexShader: `attribute vec4 jet; attribute vec3 rnd; uniform float t, px; varying float a;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        float beat = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(t * 0.8 + jet.z * 0.28), 1.5), h = jet.x * beat, T = sqrt(max(h, 0.5) / 4.9) * 1.35;
        float u = fract(t / T + jet.w + rnd.z * 0.02);
        vec3 p = position; p.y += 4.0 * h * u * (1.0 - u);
        p.x += (jet.y * beat + sin(t * 0.7 + jet.z) * 0.8) * u + rnd.x * (0.12 + u * 0.9); p.z += rnd.y * (0.12 + u * 0.9);
        a = 0.7 * (1.0 - u * 0.7);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp((0.32 + u * 0.95) * px / -mvPosition.z, 1.0, 60.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `varying float a;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
        gl_FragColor = vec4(0.93, 0.98, 1.0, a * (1.0 - d * d));
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 4; scene.add(pts);
  return (dt, t) => { mat.uniforms.t.value = t % 10000; nm.offset.set(t * 0.012 % 1, t * 0.02 % 1); };
}

// ---------- 纜車廂：黑玻璃圓球、紅色框、金色腰帶同吊臂（零件合併，12 個車廂共用）----------
let CAB = null;
export function buildCabin(group) {
  if (!CAB) {
    const glass = new THREE.MeshStandardMaterial({ color: '#1b2026', metalness: 0.5, roughness: 0.08, transparent: true, opacity: 0.62 });
    const red = new THREE.MeshStandardMaterial({ color: '#b5141c', metalness: 0.35, roughness: 0.3 });
    const y = -3, sc = [1.45, 1.4, 1.45], N = g => (g.index ? g.toNonIndexed() : g);
    const ball = new THREE.SphereGeometry(1, 24, 16); ball.scale(...sc); ball.translate(0, y, 0);
    const reds = [], golds = [];
    const bowl = new THREE.SphereGeometry(1.02, 24, 6, 0, Math.PI * 2, Math.PI * 0.68, Math.PI * 0.32); bowl.scale(...sc); bowl.translate(0, y, 0); reds.push(bowl);
    const cap = new THREE.SphereGeometry(1.02, 24, 5, 0, Math.PI * 2, 0, Math.PI * 0.2); cap.scale(...sc); cap.translate(0, y, 0); reds.push(cap);
    for (let i = 0; i < 4; i++) { const r = new THREE.TorusGeometry(1.03, 0.055, 6, 28); r.rotateY(i * Math.PI / 4 + Math.PI / 8); r.scale(...sc); r.translate(0, y, 0); reds.push(r); }
    [0.68, 0.2].forEach(f => { const a = Math.PI * f, r = new THREE.TorusGeometry(Math.sin(a) * 1.05, 0.05, 6, 28); r.rotateX(Math.PI / 2); r.scale(sc[0], 1, sc[2]); r.translate(0, y + Math.cos(a) * sc[1], 0); golds.push(r); });
    const arm = new THREE.CylinderGeometry(0.07, 0.07, 1.7, 8); arm.translate(0, -0.75, 0); golds.push(arm);
    const knob = new THREE.SphereGeometry(0.2, 10, 8); knob.translate(0, -1.5, 0); golds.push(knob);
    const grip = new THREE.BoxGeometry(0.3, 0.28, 0.9); grip.translate(0, 0.05, 0); golds.push(grip);
    [-1, 1].forEach(s => { const c = new THREE.TorusGeometry(0.34, 0.05, 5, 12, Math.PI * 1.3); c.translate(s * 0.36, -1.05, 0); golds.push(c); });   // 吊臂花飾
    CAB = [[N(ball), glass], [mergeGeometries(reds.map(N), false), red], [mergeGeometries(golds.map(N), false), goldMat]];
  }
  CAB.forEach(([g, m]) => group.add(new THREE.Mesh(g, m)));
}
