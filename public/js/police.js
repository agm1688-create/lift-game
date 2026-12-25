// 機甲飛出怪獸決戰場之後：好多警察包圍住機甲開槍（純屬遊戲）
// 子彈打中機甲只會彈開，機甲冇事；警察同警車數量有上限，費事手機卡
import * as THREE from 'three';
import { buildAvatar, animateAvatar } from './avatar.js';
import { buildPoliceCar } from './events.js';

const V3 = THREE.Vector3;
const R = (a, b) => a + Math.random() * (b - a);

export function buildPolice(scene, api) {
  const N_COP = 10, N_CAR = 3;
  // ---------- 警察（深藍制服 + 鴨舌帽 + 手槍）----------
  const gunM = new THREE.MeshStandardMaterial({ color: '#1b1b1b', metalness: 0.6, roughness: 0.4 });
  const cops = [];
  for (let i = 0; i < N_COP; i++) {
    const av = buildAvatar({ gender: i % 4 === 3 ? 'f' : 'm', skin: ['#e0ac69', '#c68642', '#f1c27d'][i % 3], hat: 'cap', shirt: '#1a2a6c', pants: '#0d1638', hair: '#1b1b1b' });
    const gun = new THREE.Group();
    const g1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.24), gunM); g1.position.set(0, -0.02, 0.1); gun.add(g1);
    const g2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.06), gunM); g2.position.set(0, -0.1, 0.02); gun.add(g2);
    av.userData.hand.add(gun);
    av.visible = false; scene.add(av);
    cops.push({ av, on: false, fireT: R(0.5, 1.5), side: i % 2 ? 1 : -1 });
  }
  const cars = [];
  for (let i = 0; i < N_CAR; i++) { const c = buildPoliceCar(); c.visible = false; scene.add(c); cars.push(c); }
  // ---------- 子彈（曳光）+ 火花 ----------
  const NB = 40, bullets = [];
  const bGeo = new THREE.BoxGeometry(0.35, 0.35, 5), bMat = new THREE.MeshBasicMaterial({ color: '#fff176' });
  for (let i = 0; i < NB; i++) { const m = new THREE.Mesh(bGeo, bMat); m.visible = false; m.frustumCulled = false; scene.add(m); bullets.push({ m, vel: new V3(), life: 0 }); }
  const NS = 160, sGeo = new THREE.BufferGeometry(), sPos = new Float32Array(NS * 3).fill(-1e5), sVel = new Float32Array(NS * 3), sLife = new Float32Array(NS);
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sparks = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: '#ffd180', size: 0.9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparks.frustumCulled = false; scene.add(sparks);
  let sI = 0;
  const spark = (p, n) => { for (let k = 0; k < n; k++) { const i = sI++ % NS; sPos[i * 3] = p.x; sPos[i * 3 + 1] = p.y; sPos[i * 3 + 2] = p.z; sVel[i * 3] = R(-6, 6); sVel[i * 3 + 1] = R(1, 8); sVel[i * 3 + 2] = R(-6, 6); sLife[i] = R(0.2, 0.45); } };
  let bI = 0, active = false, msgT = 0, sirenT = 0, gunSndT = 0, flashT = 0;
  const tmp = new V3(), aim = new V3();

  // 喺機甲周圍搵個空位（唔喺大廈入面）
  function spot(t, rMin, rMax) {
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2, r = R(rMin, rMax), x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r;
      if (api.free(x, z)) return { x, z };
    }
    return { x: t.x + R(-rMax, rMax), z: t.z + R(-rMax, rMax) };
  }
  function placeCop(c, t) { const s = spot(t, 22, 42); c.av.position.set(s.x, 0, s.z); c.on = true; c.av.visible = true; c.fireT = R(0.4, 1.6); }
  function start(t) {
    active = true; msgT = 0;
    cops.forEach(c => placeCop(c, t));
    cars.forEach(car => { const s = spot(t, 30, 50); car.position.set(s.x, 0, s.z); car.rotation.y = Math.atan2(t.x - s.x, t.z - s.z) + R(-0.6, 0.6); car.visible = true; });
    api.sfx.siren(); api.toast('🚨 警察嚟咗！佢哋包圍住機甲開槍！\n不過子彈打唔穿機甲，你冇事（純屬遊戲）', 5000);
    api.say('Police! They are shooting at the robot, but the bullets cannot hurt it.', '警察嚟咗！佢哋向機甲開槍，不過子彈打唔穿機甲。', { force: true });
  }
  function stop() {
    active = false;
    cops.forEach(c => { c.on = false; c.av.visible = false; });
    cars.forEach(c => c.visible = false);
    bullets.forEach(b => { b.life = 0; b.m.visible = false; });
  }
  function shoot(c, target) {
    const u = c.av.userData;
    c.av.updateMatrixWorld(true); u.hand.getWorldPosition(tmp);
    aim.set(target.x + R(-4, 4), target.y + R(8, 22), target.z + R(-4, 4));
    const b = bullets[bI++ % NB], d = aim.distanceTo(tmp) || 1;
    b.m.position.copy(tmp); b.vel.copy(aim).sub(tmp).multiplyScalar(320 / d); b.life = d / 320;
    b.m.lookAt(aim); b.m.visible = true;
    spark(tmp, 4);   // 槍口火光
    if (gunSndT <= 0) { api.sfx.gun?.(); gunSndT = 0.12; }
  }
  // on：機甲喺決戰場外面；paused：小測緊（警察停低唔郁）
  function update(dt, on, target, paused) {
    if (!on) { if (active) stop(); return; }
    if (!active) start(target);
    if (paused) return;
    gunSndT -= dt; sirenT -= dt; flashT += dt;
    if (sirenT <= 0) { sirenT = 4; api.sfx.siren(); }
    const fl = Math.floor(flashT * 6) % 2;
    cars.forEach(car => { const L = car.userData.lights; if (L) { L[0].emissiveIntensity = fl ? 3 : 0.2; L[1].emissiveIntensity = fl ? 0.2 : 3; } });
    // 警車：落後太遠就喺前面再出現（增援）
    cars.forEach(car => { if (Math.hypot(car.position.x - target.x, car.position.z - target.z) > 220) { const s = spot(target, 30, 50); car.position.set(s.x, 0, s.z); car.rotation.y = Math.atan2(target.x - s.x, target.z - s.z); } });
    for (const c of cops) {
      const p = c.av.position, dx = target.x - p.x, dz = target.z - p.z, d = Math.hypot(dx, dz);
      if (d > 200) { placeCop(c, target); continue; }   // 機甲飛走咗：增援喺附近再出現
      c.av.rotation.y = Math.atan2(dx, dz);
      let moving = 0;
      if (d > 45) { const s = Math.min(d - 35, 11 * dt); p.x += dx / d * s; p.z += dz / d * s; moving = 1; }
      else if (d < 18) { const s = 8 * dt; p.x -= dx / d * s; p.z -= dz / d * s; moving = 1; }
      else { p.x += -dz / d * c.side * 2 * dt; p.z += dx / d * c.side * 2 * dt; }   // 慢慢圍住行
      animateAvatar(c.av, moving, dt, 1.3);
      const u = c.av.userData;
      if (!moving) { u.armR.rotation.x = -1.45 - Math.min(0.5, Math.max(0, (target.y + 14) / Math.max(10, d)) * 0.6); u.armL.rotation.x = -1.3; }
      c.fireT -= dt;
      if (c.fireT <= 0 && d < 120) { c.fireT = R(0.5, 1.3); shoot(c, target); }
    }
    let hits = 0;
    for (const b of bullets) {
      if (b.life <= 0) continue;
      b.life -= dt; b.m.position.addScaledVector(b.vel, dt);
      if (b.life <= 0) { b.m.visible = false; spark(b.m.position, 6); hits++; }
    }
    for (let i = 0; i < NS; i++) {
      if (sLife[i] <= 0) { sPos[i * 3 + 1] = -1e5; continue; }
      sLife[i] -= dt; sVel[i * 3 + 1] -= 9.8 * dt;
      sPos[i * 3] += sVel[i * 3] * dt; sPos[i * 3 + 1] += sVel[i * 3 + 1] * dt; sPos[i * 3 + 2] += sVel[i * 3 + 2] * dt;
    }
    sGeo.attributes.position.needsUpdate = true;
    msgT -= dt;
    if (hits && msgT <= 0) { msgT = 9; api.toast('💥 子彈打中機甲彈開咗，機甲一啲事都冇！', 2000); }
  }
  return { update, active: () => active, stop };
}
