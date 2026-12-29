// 搭 Lift 遊戲 — 多人伺服器
// 靜態檔案 + WebSocket（位置同步、電梯狀態、事件、語音信令）
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const ACC = require('./accounts');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml',
};

// ---------- 會員系統 API ----------
// 真 IP：只信本機 Nginx 填嘅 X-Real-IP（冇就用 X-Forwarded-For 最後一個）。
// X-Forwarded-For 第一個係對方自己填得到，用佢嘅話「試錯太多次」會俾人繞過
function ipOf(req) {
  const direct = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (direct !== '127.0.0.1' && direct !== '::1') return direct;
  const via = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',').pop();
  return String(via || direct).trim().replace(/^::ffff:/, '').slice(0, 64);
}
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
function body(req) { return new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => { let b = null; try { b = JSON.parse(d || '{}'); } catch { /* 壞 JSON */ } r(b && typeof b === 'object' ? b : {}); }); req.on('error', () => r({})); req.on('close', () => r({})); }); }
async function api(req, res, p) {
  const ip = ipOf(req);
  if (req.method !== 'POST') return json(res, 405, { err: 'POST only' });
  const b = await body(req);
  if (!ACC.ready()) return json(res, 200, { ok: false, err: '會員系統啟動緊，請等 1 分鐘再試' });
  if (p === '/api/login') return json(res, 200, ACC.login(b.name, b.pin, ip, b.dev));
  if (p === '/api/apply') return json(res, 200, ACC.apply(b.name, b.pin, ip, b.dev));
  if (p === '/api/resume') return json(res, 200, ACC.resume(b.token, ip, b.dev));
  if (p === '/api/reset') return json(res, 200, ACC.resetPin(b.name, b.dev, b.pin, ip));
  if (p === '/api/forgot') return json(res, 200, ACC.forgot(b.name, ip));
  if (p === '/api/sso') return json(res, 200, await ACC.ssoLogin(b.token, !!b.peek, ip, b.dev));
  if (p === '/api/admin/login') return json(res, 200, ACC.adminLogin(b.pw, ip));
  if (!ACC.isAdmin(req.headers['x-admin'])) return json(res, 401, { err: '請重新登入管理員' });
  if (p === '/api/admin/quizlog') return json(res, 200, ACC.quizReport(b));
  if (p === '/api/admin/state') { const on = new Set(); for (const [, pl] of players) if (pl.link) on.add(pl.link.m.id); return json(res, 200, ACC.adminState(on)); }
  // 🟢 實時在線：搭 Lift 自己嘅玩家 + 28 遊樂場所有遊戲嘅玩家
  if (p === '/api/admin/live') {
    const now = Date.now(), lift = [];
    for (const [, pl] of players) lift.push({ ...(ACC.liveInfo(pl.link) || { id: 0, name: pl.name, role: 'admin' }), ip: pl.ip, since: pl.since, away: now - pl.beat > 40000 });
    const pg = await ACC.liveCall('/api/ext/online');
    return json(res, 200, { ok: true, now, lift, games: pg.ok ? pg.players : [], rules: pg.ok ? pg.rules : [], pgErr: pg.ok ? '' : pg.error || '連唔到 28 遊樂場' });
  }
  if (p === '/api/admin/livequiz') { const r = await ACC.liveCall('/api/ext/quiz', { k: b.k, name: b.name, free: b.free === null ? null : !!b.free }); return json(res, 200, r.ok ? { ok: true } : { err: r.error || '設定失敗' }); }
  if (p === '/api/admin/action') {
    const r = await ACC.adminAction(b);
    // 即時通知喺線嘅會員（例如加咗時間幣）
    if (r.ok) for (const [, pl] of players) if (pl.link) { const a = ACC.acctOf(pl.link); if (a) send(pl.ws, { t: 'acct', acct: a, timeup: a.timeLeft <= 0 }); else { send(pl.ws, { t: 'kicked' }); pl.link = null; } }
    return json(res, 200, r);
  }
  json(res, 404, { err: 'not found' });
}

const server = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch { p = '\0'; }
  if (p.includes('\0')) { res.writeHead(400); return res.end(); }
  if (p.startsWith('/api/')) return api(req, res, p).catch(e => { console.error(e); json(res, 500, { err: '伺服器出錯' }); });
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': file.includes(path.sep + 'vendor' + path.sep) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });
// 一個壞訊息唔可以整冧成個伺服器。錯誤最多每秒記一次
let lastErrAt = 0;
function guard(where, fn) {
  try { return fn(); } catch (e) { const now = Date.now(); if (now - lastErrAt > 1000) { lastErrAt = now; console.error(where, e); } }
}
// 玩家傳嚟嘅文字會廣播俾其他人：將 < > " 換做全形，防止注入程式
const FULL = { '<': '＜', '>': '＞', '"': '＂' };
function deepClean(v, depth = 0) {
  if (typeof v === 'string') return v.replace(/[<>"]/g, ch => FULL[ch]);
  if (!v || typeof v !== 'object') return v;
  if (depth > 8) return null;
  if (Array.isArray(v)) return v.map(x => deepClean(x, depth + 1));
  const o = {}; for (const k of Object.keys(v)) if (k !== '__proto__') o[deepClean(k)] = deepClean(v[k], depth + 1);
  return o;
}
const okState = s => s && typeof s === 'object' && Array.isArray(s.p) && s.p.length >= 3 && s.p.slice(0, 3).every(Number.isFinite);

// ---------- 世界狀態 ----------
const MAX_FLOOR = 10000;
// 0、1 = 大廈 Lift（1–10000 樓）；2、3 = 柏熙酒店 Lift（1–20 樓）
const lifts = [0, 1, 2, 3].map(id => ({ id, from: 1, to: 1, t0: 0, dur: 0, doorStart: 0, doorEnd: 0, emerg: false, hotel: id >= 2 }));
const world = { toiletLight: false };
const players = new Map(); // id -> {ws, name, look, st}
let nextId = 1;

function travelTime(a, b, hotel) { return hotel ? (2 + 0.9 * Math.abs(a - b)) * 1000 : (3 + 7 * Math.log10(Math.abs(a - b) + 1)) * 1000; }
function arrival(L) { return L.t0 + L.dur; }
function moving(L, now) { return now < arrival(L); }

// 同 client lifts.js floorAt 一樣（對數插值），用嚟計 Lift 而家喺幾樓
function floorNow(L, T) {
  if (T <= L.t0) return L.from;
  if (T >= L.t0 + L.dur) return L.to;
  const u = (T - L.t0) / L.dur, e = (1 - Math.cos(Math.PI * u)) / 2;
  return Math.exp(Math.log(L.from + 1) + (Math.log(L.to + 1) - Math.log(L.from + 1)) * e) - 1;
}
function liftCmd(L, m, now) {
  const busy = moving(L, now);
  switch (m.cmd) {
    case 'open': {
      if (busy) { L.pendingOpen = true; break; }
      const start = Math.max(now, arrival(L));
      if (now < L.doorEnd && now >= L.doorStart) L.doorEnd = Math.max(L.doorEnd, now + 7000);
      else { L.doorStart = start; L.doorEnd = start + 8000; }
      break;
    }
    case 'close':
      if (now < L.doorEnd && now >= L.doorStart) L.doorEnd = Math.max(now + 1000, L.doorStart + 1000);
      break;
    case 'goto':
    case 'call': {
      let f = m.cmd === 'call' && !L.hotel ? 1 : Math.round(Number(m.floor));
      if (busy && m.cmd === 'call' && !L.hotel) { L.pendingCall = true; break; }
      if (!(L.hotel ? f >= 1 && f <= 20 : f >= 0 && f <= MAX_FLOOR) || busy) break;
      let depart = now;
      if (now < L.doorEnd) { L.doorEnd = Math.max(now + 1000, L.doorStart + 1000); depart = L.doorEnd; }
      if (f === L.to) { if (m.cmd === 'call') liftCmd(L, { cmd: 'open' }, now); break; }
      L.from = L.to; L.to = f; L.t0 = depart; L.dur = travelTime(L.from, f, L.hotel);
      if (m.cmd === 'call' || L.hotel) { L.doorStart = arrival(L) + 300; L.doorEnd = L.doorStart + 8000; }
      break;
    }
    case 'emerg': L.emerg = !L.emerg; break;
    // 外面等 Lift 嘅人行使權利：無論 Lift 喺邊、行緊都好，即刻停低再落返地面（大廈 Lift = 1 樓）
    case 'force': {
      const cur = floorNow(L, now), f = 1;
      L.pendingOpen = false; L.pendingCall = false;
      if (Math.abs(cur - f) < 0.01 && !busy) { liftCmd(L, { cmd: 'open' }, now); break; }
      L.from = cur; L.to = f; L.t0 = now + 600; L.dur = travelTime(cur, f, L.hotel);
      L.doorStart = arrival(L) + 300; L.doorEnd = L.doorStart + 8000;
      break;
    }
  }
}

// ---------- 怪獸（打怪獸場，所有玩家打同一隻）----------
const STAGE = { x0: -2050, x1: -1400, z0: -450, z1: 250 };
const KAIJU = [{ hp: 1200, sp: 7 }, { hp: 1500, sp: 6 }, { hp: 1800, sp: 8 }];
const mon = { ty: 0, hp: 1200, mx: 1200, x: -1725, z: -100, r: 0, s: 'idle', t0: Date.now(), cdS: 0, cdB: 0, tgt: 0, respawn: 0, wx: -1725, wz: -100 };
const inStage = p => p && p[0] > STAGE.x0 && p[0] < STAGE.x1 && p[2] > STAGE.z0 && p[2] < STAGE.z1;
function monTick(now, dt) {
  const set = (s) => { mon.s = s; mon.t0 = now; };
  if (mon.s === 'dead') { if (now > mon.respawn) { mon.ty = (mon.ty + 1) % 3; mon.mx = mon.hp = KAIJU[mon.ty].hp; mon.x = -1725; mon.z = -100; set('roar'); broadcast({ t: 'ev', kind: 'kSpawn', ty: mon.ty }); } return; }
  if ((mon.s === 'roar' && now - mon.t0 < 3000) || (mon.s === 'swipe' && now - mon.t0 < 1600) || (mon.s === 'beam' && now - mon.t0 < 2600)) return;
  // 搵最近嘅機甲
  let best = null, bd = 1e9;
  for (const [id, p] of players) { const st = p.st; if (!st || !st.mk || !inStage(st.p)) continue; const d = Math.hypot(st.p[0] - mon.x, st.p[2] - mon.z); if (d < bd) { bd = d; best = { id, st }; } }
  let tx, tz;
  if (best) { tx = best.st.p[0]; tz = best.st.p[2]; mon.tgt = best.id; }
  else { if (Math.hypot(mon.wx - mon.x, mon.wz - mon.z) < 10) { mon.wx = STAGE.x0 + 120 + Math.random() * 420; mon.wz = STAGE.z0 + 120 + Math.random() * 460; } tx = mon.wx; tz = mon.wz; mon.tgt = 0; }
  const dx = tx - mon.x, dz = tz - mon.z, d = Math.hypot(dx, dz);
  mon.r = Math.atan2(dx, dz);
  if (best && d < 48 && now > mon.cdS) { set('swipe'); mon.cdS = now + 3500; broadcast({ t: 'ev', kind: 'kAtk', a: 'swipe', to: best.id, dmg: 18 }); return; }
  if (best && d > 60 && d < 170 && now > mon.cdB) { set('beam'); mon.cdB = now + 8000; broadcast({ t: 'ev', kind: 'kAtk', a: 'beam', to: best.id, dmg: 30 }); return; }
  const stop = best ? 40 : 2;
  if (d > stop) { const sp = (best ? KAIJU[mon.ty].sp : 3) * dt; mon.x += dx / d * Math.min(sp, d - stop); mon.z += dz / d * Math.min(sp, d - stop); if (mon.s !== 'walk') set('walk'); }
  else if (mon.s !== 'idle') set('idle');
}

function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(obj, except) {
  const s = JSON.stringify(obj);
  for (const [id, p] of players) if (id !== except && p.ws.readyState === 1) p.ws.send(s);
}
function broadcastLifts() { broadcast({ t: 'lifts', lifts, now: Date.now() }); }

wss.on('connection', (ws, req) => {
  const id = nextId++, ip = ipOf(req);
  ws.on('error', () => {});
  ws.on('message', raw => guard('ws message', () => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t !== 'rtc') m = deepClean(m); // 語音信令原封不動
    const now = Date.now();
    const me = players.get(id);
    switch (m.t) {
      case 'hello': {
        const name = String(m.name || '玩家').slice(0, 16);
        const look = m.look || {};
        const link = m.token ? ACC.startSession(m.token, ip) : null;
        players.set(id, { ws, name, look, st: null, link, beat: now, since: now, ip });
        if (link) { const a = ACC.acctOf(link); send(ws, { t: 'acct', acct: a, timeup: a.timeLeft <= 0 }); }
        send(ws, {
          t: 'welcome', id, now, lifts, world,
          players: [...players].filter(([pid]) => pid !== id).map(([pid, p]) => ({ id: pid, name: p.name, look: p.look })),
        });
        broadcast({ t: 'join', id, name, look }, id);
        break;
      }
      case 'st': if (me && okState(m.s)) me.st = m.s; break;
      case 'ping': send(ws, { t: 'pong', c: m.c, now }); break;
      case 'beat': if (me) me.beat = now; break;
      case 'quizOK': if (me && me.link) ACC.quizOK(me.link).then(a => { if (a) send(ws, { t: 'acct', acct: a }); }); break;
      case 'qlog': if (me && me.link) ACC.quizLog(me.link, m.e); break;
      case 'exchange': if (me && me.link) ACC.exchange(me.link).then(r => send(ws, r.err ? { t: 'acctErr', err: r.err } : { t: 'acct', acct: r.acct, timeup: r.acct.timeLeft <= 0 })); break;
      case 'lift': {
        const L = lifts[m.id]; if (!L || !me) break;
        liftCmd(L, m, now); broadcastLifts(); break;
      }
      case 'ev': if (me) broadcast({ t: 'ev', from: id, kind: String(m.kind), lift: m.lift, pos: m.pos }); break;
      case 'world': if (me && typeof m.toiletLight === 'boolean') { world.toiletLight = m.toiletLight; broadcast({ t: 'world', world }); } break;
      case 'khit': {
        const st = me && me.st, dmg = Math.min(150, Math.max(0, Number(m.dmg) || 0));
        if (!st || !st.mk || mon.s === 'dead' || Math.hypot(st.p[0] - mon.x, st.p[2] - mon.z) > 320) break;
        mon.hp = Math.max(0, mon.hp - dmg);
        if (mon.hp <= 0) { mon.s = 'dead'; mon.t0 = now; mon.respawn = now + 12000; broadcast({ t: 'ev', kind: 'kDead', by: me.name, ty: mon.ty }); }
        break;
      }
      case 'rtc': { const to = players.get(m.to); if (to && me) send(to.ws, { t: 'rtc', from: id, data: m.data }); break; }
    }
  }));
  ws.on('close', () => { const me = players.get(id); if (me && me.link) ACC.endSession(me.link); if (players.delete(id)) broadcast({ t: 'leave', id }); });
});

// 位置快照 10Hz；電梯 pendingOpen 處理
setInterval(() => guard('snap', () => {
  const now = Date.now();
  for (const L of lifts) {
    if (L.pendingCall && !moving(L, now)) { L.pendingCall = false; L.pendingOpen = false; liftCmd(L, { cmd: 'call' }, now); broadcastLifts(); }
    else if (L.pendingOpen && !moving(L, now)) { L.pendingOpen = false; liftCmd(L, { cmd: 'open' }, now); broadcastLifts(); }
  }
  if (!players.size) return;
  monTick(now, 0.1);
  const snap = {};
  for (const [id, p] of players) if (p.st) snap[id] = p.st;
  broadcast({ t: 'snap', p: snap, m: { ty: mon.ty, hp: mon.hp, mx: mon.mx, x: +mon.x.toFixed(1), z: +mon.z.toFixed(1), r: +mon.r.toFixed(2), s: mon.s, t0: mon.t0, tg: mon.tgt } });
}), 100);

// 會員遊戲時間：每 15 秒計一次（個 App 要喺前面、15 秒內有心跳先計）
const TICK = 15; let tickN = 0;
setInterval(() => guard('time', () => {
  const now = Date.now(); tickN++;
  for (const [, p] of players) {
    if (!p.link || now - p.beat > 40000) continue;
    if (tickN % 4 === 0) ACC.syncGold(p.link.m);   // 28 遊樂場金幣（大廳買嘢會變）每分鐘對一次
    const r = ACC.tick(p.link, TICK);
    if (r.gone) { send(p.ws, { t: 'kicked' }); p.link = null; continue; }
    send(p.ws, { t: 'acct', acct: r.acct, timeup: r.timeup });
  }
}), TICK * 1000);
const bye = () => ACC.flush().finally(() => process.exit(0));
process.on('SIGTERM', bye); process.on('SIGINT', bye);

server.listen(PORT, '127.0.0.1', () => console.log(`搭Lift遊戲 running: http://localhost:${PORT}`));
ACC.load();
