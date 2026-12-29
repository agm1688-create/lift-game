// 會員系統：會員帳戶、登入紀錄（時間 / 遊戲時間 / IP）、遊戲時間幣、金幣
// 有 DATABASE_URL（例如 Neon / Supabase 免費 Postgres）就存落資料庫；冇就存喺 data/accounts.json（本機測試用）
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ADMIN_PW = process.env.ADMIN_PASSWORD || '8844';
const FILE = path.join(__dirname, 'data', 'accounts.json');
const MAX_SESSIONS = 3000;
// 28 遊樂場接駁：同一部機上面嘅大廳伺服器（例如 http://127.0.0.1:3000），帳戶同金幣共用
const PG_URL = (process.env.PLAYGROUND_URL || '').replace(/\/$/, '');
let PG_KEY = process.env.PLAYGROUND_KEY || '';
if (PG_URL && !PG_KEY && process.env.PLAYGROUND_KEY_FILE) { try { PG_KEY = fs.readFileSync(process.env.PLAYGROUND_KEY_FILE, 'utf8').trim(); } catch (e) { console.error('讀唔到 28 遊樂場鎖匙', e.message); } }
async function pgCall(p, body, base = PG_URL, key = PG_KEY) {
  if (!base) return { ok: false, error: '未接駁 28 遊樂場' };
  try {
    const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ext-Key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    return await r.json();
  } catch (e) { return { ok: false, error: '連唔到 28 遊樂場' }; }
}

// 後台「實時在線」：問同一部機嘅 28 遊樂場邊個玩緊邊隻遊戲。冇設定 PLAYGROUND_URL 都用得（用預設位置），唔會因此開咗帳戶共用
const LIVE_URL = PG_URL || 'http://127.0.0.1:3000';
let liveKey = '';
async function liveCall(p, body = {}) {
  if (!liveKey) liveKey = PG_KEY;
  if (!liveKey) { try { liveKey = fs.readFileSync(path.join(__dirname, '..', 'rumble-data', 'ext.key'), 'utf8').trim(); } catch { return { ok: false, error: '讀唔到 28 遊樂場鎖匙' }; } }
  return pgCall(p, body, LIVE_URL, liveKey);
}

// 每位會員嘅小測設定：程度 1–6、地區 HK / TW、每隔幾多分鐘、科目 en / math / mix、要連續答啱幾多條、有冇提示
const DEF_QUIZ = { level: 2, region: 'HK', every: 3, subject: 'en', need: 2, tips: 1 };
const quizOf = m => ({ ...DEF_QUIZ, ...(m.quiz || {}) });
const DEF = { minPerCoin: 10, goldPerQuiz: 1, goldPerTimeCoin: 10, applyCoins: 3, applyOpen: 1 };
let S = { settings: { ...DEF }, members: [], sessions: [], apps: [], nextId: 1, nextSid: 1, nextAid: 1 };
let pool = null, dirty = false, ready = false;
const storage = () => (pool ? 'database' : 'file');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 儲存 ----------
// 開機嗰陣網絡未準備好（例如伺服器重啟）會連唔到資料庫：每 5 秒再試，直到成功為止。
// 未載入成功之前：會員 API 會叫人等陣，亦唔會寫資料庫（費事用空白資料蓋咗所有會員）
async function load() {
  for (let n = 1; ; n++) {
    try { await loadOnce(); ready = true; return; }
    catch (e) { console.error(`會員系統載入失敗（第 ${n} 次），5 秒後再試：`, e.code || e.message); await sleep(5000); }
  }
}
async function loadOnce() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });
    await pool.query('CREATE TABLE IF NOT EXISTS lift_kv (k TEXT PRIMARY KEY, v JSONB NOT NULL)');
    const r = await pool.query("SELECT v FROM lift_kv WHERE k = 'accounts'");
    if (r.rows[0]) S = Object.assign(S, r.rows[0].v);
  } else if (fs.existsSync(FILE)) {
    try { S = Object.assign(S, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch (e) { console.error('accounts.json 讀唔到', e); }
  }
  S.settings = Object.assign({ ...DEF }, S.settings); S.apps = S.apps || []; S.nextAid = S.nextAid || 1; S.helps = S.helps || []; S.nextHid = S.nextHid || 1;
  if (S.apps.length) dirty = true;
  for (const a of S.apps.splice(0)) if (!byName(a.name)) S.members.push({ id: S.nextId++, name: a.name, pin: a.pin, timeCoins: Number(S.settings.applyCoins) || 0, creditSec: 0, gold: 0, totalSec: 0, created: Date.now(), lastIp: a.ip });
  await loadQlog();
  console.log(`會員系統：${S.members.length} 個會員，${QL.length} 條答題紀錄（儲存：${storage()}）`);
}
async function flush() {
  if (!ready) return;   // 未載入成功，絕對唔寫
  await flushQlog();
  if (!dirty) return; dirty = false;
  const json = JSON.stringify(S);
  try {
    if (pool) await pool.query("INSERT INTO lift_kv (k, v) VALUES ('accounts', $1) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v", [json]);
    else { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, json); }
  } catch (e) { dirty = true; console.error('儲存會員資料失敗', e.message); }
}
const touch = () => { dirty = true; };
setInterval(flush, 3000);

// ---------- 答題報告：每位會員每條題目嘅紀錄（另外一份儲存，唔會拖慢會員資料）----------
const QFILE = path.join(__dirname, 'data', 'quizlog.json');
const MAX_QLOG = 50000;
let QL = [], qDirty = false;
async function loadQlog() {
  // 資料庫讀唔到就當載入失敗（會再試），唔好當冇紀錄然後蓋咗佢
  if (pool) { const r = await pool.query("SELECT v FROM lift_kv WHERE k = 'quizlog'"); if (r.rows[0] && Array.isArray(r.rows[0].v)) QL = r.rows[0].v; return; }
  try { if (fs.existsSync(QFILE)) QL = JSON.parse(fs.readFileSync(QFILE, 'utf8')) || []; } catch (e) { console.error('答題報告讀唔到', e.message); QL = []; }
}
async function flushQlog() {
  if (!ready || !qDirty) return; qDirty = false;
  const json = JSON.stringify(QL);
  try {
    if (pool) await pool.query("INSERT INTO lift_kv (k, v) VALUES ('quizlog', $1) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v", [json]);
    else { fs.mkdirSync(path.dirname(QFILE), { recursive: true }); fs.writeFileSync(QFILE, json); }
  } catch (e) { qDirty = true; console.error('儲存答題報告失敗', e.message); }
}
setInterval(flushQlog, 10000);
const memberCode = id => 'M' + String(id).padStart(4, '0');
const KINDS = ['en', 'math', 'vocab', 'school', 'jail'];
const EVS = ['q', 'pass', 'wait20', 'start'];
const cut = (v, n) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').slice(0, n);
// 遊戲傳嚟一條紀錄：{ kind, ev, q, ans, pick, tries, ok, n }
function quizLog(link, e) {
  if (!ready) return;
  const m = link && byId(link.m.id); if (!m || !e || typeof e !== 'object') return;
  const kind = KINDS.includes(e.kind) ? e.kind : 'en', ev = EVS.includes(e.ev) ? e.ev : 'q';
  QL.push({ at: Date.now(), mid: m.id, name: m.name, kind, ev, q: cut(e.q, 200), ans: cut(e.ans, 80), pick: cut(e.pick, 80), tries: Math.min(99, Math.max(0, Math.round(Number(e.tries) || 0))), ok: e.ok ? 1 : 0, n: Math.min(999, Math.max(0, Math.round(Number(e.n) || 0))) });
  if (QL.length > MAX_QLOG) QL.splice(0, QL.length - MAX_QLOG);
  qDirty = true;
}
function quizReport(f = {}) {
  const mid = Number(f.mid) || 0, from = Number(f.from) || 0, to = Number(f.to) || Date.now() + 1;
  const list = QL.filter(r => (!mid || r.mid === mid) && r.at >= from && r.at < to);
  return { rows: list.slice(-3000).reverse().map(r => ({ ...r, code: memberCode(r.mid) })), total: list.length };
}

// ---------- 工具 ----------
const hashPin = (pin, salt = crypto.randomBytes(8).toString('hex')) => salt + ':' + crypto.scryptSync(String(pin), salt, 24).toString('hex');
const pinOK = (pin, h) => { if (!h) return false; const [salt] = h.split(':'); return crypto.timingSafeEqual(Buffer.from(hashPin(pin, salt)), Buffer.from(h)); };
const coinSec = () => Math.max(1, Number(S.settings.minPerCoin) || 10) * 60;
const timeLeft = m => Math.max(0, Math.round((m.creditSec || 0) + (m.timeCoins || 0) * coinSec()));
const byId = id => S.members.find(m => m.id === id);
const byName = name => S.members.find(m => m.name.toLowerCase() === String(name).trim().toLowerCase());
// 會員角色：player = 普通玩家；noquiz = 免小測；admin = 管理員（免小測 + 唔扣時間幣）
const ROLES = ['player', 'noquiz', 'admin'];
const roleOf = m => ROLES.includes(m.role) ? m.role : 'player';
// 無限時間：管理員角色，或者管理頁手動設咗「♾ 無限」
const unlimited = m => roleOf(m) === 'admin' || !!m.unlim;
const acct = m => ({ name: m.name, role: roleOf(m), unlimited: unlimited(m), timeCoins: m.timeCoins, gold: m.gold, timeLeft: unlimited(m) ? 999999 : timeLeft(m), minPerCoin: S.settings.minPerCoin, goldPerTimeCoin: S.settings.goldPerTimeCoin, quiz: quizOf(m) });

// 登入失敗太多次就暫停（每個 IP）
const fails = new Map();
const blocked = ip => { const f = fails.get(ip); return f && f.n >= 6 && Date.now() - f.t < 60000; };
const fail = ip => { const f = fails.get(ip) || { n: 0, t: 0 }; if (Date.now() - f.t > 60000) f.n = 0; f.n++; f.t = Date.now(); fails.set(ip, f); };

// 同一個會員俾人試錯太多次（就算次次用唔同 IP）都要暫停。本身用開嘅機唔受影響，費事俾人玩到登入唔到
const NAME_FAILS = 10, NAME_MS = 15 * 60000, nameFails = new Map();
const nameBlocked = (m, dev) => { const f = m && nameFails.get(m.id); return !!f && f.n >= NAME_FAILS && Date.now() - f.t < NAME_MS && !knownDev(m, dev); };
const nameFail = m => { if (!m) return; const now = Date.now(); let f = nameFails.get(m.id); if (!f || now - f.t > NAME_MS) f = { n: 0, t: now }; f.n++; f.t = now; nameFails.set(m.id, f); };
setInterval(() => { const now = Date.now(); for (const [k, f] of fails) if (now - f.t > 60000) fails.delete(k); for (const [k, f] of nameFails) if (now - f.t > NAME_MS) nameFails.delete(k); }, 60000).unref();

// 會員名：中文、英文字母、數字，最多 10 個字
const NAME_RE = /^[㐀-鿿A-Za-z0-9]{1,10}$/;
const nameOK = n => NAME_RE.test(n);
const NAME_ERR = '會員名只可以用中文、英文字母同數字，最多 10 個字';

// ---------- 記住邊部機登入過（忘記密碼：同一部機可以直接重設）----------
const DEV_RE = /^[0-9a-f]{32}$/;
const devHash = d => crypto.createHash('sha256').update('lift-dev:' + d).digest('hex').slice(0, 32);
const knownDev = (m, dev) => DEV_RE.test(String(dev || '')) && (m.devs || []).includes(devHash(dev));
function seenDev(m, dev) {
  if (!m || !DEV_RE.test(String(dev || ''))) return;
  const h = devHash(dev); m.devs = (m.devs || []).filter(x => x !== h); m.devs.push(h);
  if (m.devs.length > 10) m.devs.splice(0, m.devs.length - 10);
  touch();
}

// ---------- 申請做會員 ----------
function apply(name, pin, ip, dev) {
  name = String(name || '').trim(); pin = String(pin || '');
  if (!Number(S.settings.applyOpen)) return { ok: false, err: '暫時唔接受申請，請直接搵管理員' };
  if (!nameOK(name)) return { ok: false, err: NAME_ERR };
  if (!/^\d{4}$/.test(pin)) return { ok: false, err: '密碼要啱啱好 4 個數字' };
  if (pin === ADMIN_PW) return { ok: false, err: '呢個密碼唔用得，請揀過第二個' };
  if (byName(name)) return { ok: false, err: '呢個會員名已經有人用咗' };
  if (S.apps.some(a => a.name.toLowerCase() === name.toLowerCase())) return { ok: false, err: '呢個會員名已經有人用咗' };
  // 防亂開：同一個 IP 24 小時內最多開 5 個帳戶
  const day = Date.now() - 864e5;
  if (S.members.filter(m => m.createdIp === ip && m.created > day).length >= 5) return { ok: false, err: '今日呢度開咗好多個帳戶，聽日再試或者搵管理員' };
  // 唔使批：即刻開帳戶，送時間幣，可以即刻玩
  const m = { id: S.nextId++, name, pin: hashPin(pin), timeCoins: Number(S.settings.applyCoins) || 0, creditSec: 0, gold: 0, totalSec: 0, created: Date.now(), createdIp: ip, token: crypto.randomBytes(16).toString('hex') };
  S.members.push(m); seenDev(m, dev); touch();
  return { ok: true, role: 'member', name: m.name, token: m.token, acct: acct(m) };
}

// ---------- 遊戲登入 ----------
function login(name, pin, ip, dev) {
  if (blocked(ip)) return { ok: false, err: '試錯太多次，請等 1 分鐘再試' };
  pin = String(pin || '');
  if (pin === ADMIN_PW) return { ok: true, role: 'admin' };
  const m = byName(name || '');
  if (!m) { const a = S.apps.find(x => x.name.toLowerCase() === String(name || '').trim().toLowerCase()); if (a) return { ok: false, err: '你嘅申請仲未批准，請等管理員' }; }
  if (nameBlocked(m, dev)) return { ok: false, err: '呢個會員試錯密碼太多次，請等 15 分鐘再試，或者用平時嗰部機登入' };
  if (!m || !pinOK(pin, m.pin)) { fail(ip); nameFail(m); return { ok: false, err: '冇呢個會員，或者密碼唔啱' }; }
  nameFails.delete(m.id);
  if (!m.token) { m.token = crypto.randomBytes(16).toString('hex'); touch(); }
  seenDev(m, dev);
  return { ok: true, role: 'member', token: m.token, acct: acct(m) };
}
// 忘記密碼：呢部機之前用呢個會員登入過，就可以直接設新密碼（其他機要重新登入）
function resetPin(name, dev, pin, ip) {
  if (blocked(ip)) return { ok: false, err: '試錯太多次，請等 1 分鐘再試' };
  pin = String(pin || '');
  if (!/^\d{4,8}$/.test(pin) || pin === ADMIN_PW) return { ok: false, err: '新密碼要 4–8 個數字' };
  const m = byName(name || '');
  const ok = m && DEV_RE.test(String(dev || '')) && (m.devs || []).includes(devHash(dev));
  if (!ok) { fail(ip); return { ok: false, notDevice: true, err: '呢部機未用過呢個會員登入，唔可以直接重設密碼' }; }
  m.pin = hashPin(pin); m.token = crypto.randomBytes(16).toString('hex');
  S.helps = (S.helps || []).filter(h => h.mid !== m.id);
  touch();
  return { ok: true, role: 'member', name: m.name, token: m.token, acct: acct(m) };
}
const byToken = t => t && S.members.find(m => m.token === t);
// 記住呢部機：用通行證直接登入
function resume(token, ip, dev) {
  if (blocked(ip)) return { ok: false, err: '試錯太多次，請等 1 分鐘再試' };
  const m = byToken(String(token || ''));
  if (!m) { fail(ip); return { ok: false, err: '要再輸入一次密碼' }; }
  seenDev(m, dev);
  return { ok: true, role: 'member', name: m.name, token: m.token, acct: acct(m) };
}
// 忘記密碼：通知管理員
function forgot(name, ip) {
  name = String(name || '').trim().slice(0, 16);
  if (!name) return { ok: false, err: '先填會員名' };
  S.helps = S.helps || [];
  if (S.helps.filter(h => h.ip === ip).length >= 5 || S.helps.length >= 100) return { ok: false, err: '求助太多，請直接搵管理員' };
  const m = byName(name);
  if (!S.helps.some(h => h.name.toLowerCase() === name.toLowerCase())) { S.helps.push({ id: S.nextHid++, name, mid: m ? m.id : 0, ip, at: Date.now() }); touch(); }
  return { ok: true };
}

// ---------- 遊戲中：開始 / 心跳 / 結束 ----------
function startSession(token, ip) {
  const m = byToken(token); if (!m) return null;
  const now = Date.now();
  const s = { id: S.nextSid++, mid: m.id, name: m.name, ip, start: now, end: now, sec: 0 };
  S.sessions.push(s); if (S.sessions.length > MAX_SESSIONS) S.sessions.splice(0, S.sessions.length - MAX_SESSIONS);
  m.lastLogin = now; m.lastIp = ip; touch();
  return { m, s };
}
// 玩咗 sec 秒：扣時間（用完一個時間幣就開下一個），返回 acct；冇時間就 timeup
function tick(link, sec) {
  const { m, s } = link; if (!byId(m.id)) return { gone: true };
  if (unlimited(m)) { m.totalSec = (m.totalSec || 0) + sec; s.sec += sec; s.end = Date.now(); touch(); return { acct: acct(m), timeup: false }; }
  if (timeLeft(m) <= 0) return { acct: acct(m), timeup: true };
  m.creditSec = (m.creditSec || 0) - sec;
  while (m.creditSec <= 0 && (m.timeCoins || 0) > 0) { m.timeCoins--; m.creditSec += coinSec(); }
  if (m.creditSec < 0) m.creditSec = 0;
  m.totalSec = (m.totalSec || 0) + sec; s.sec += sec; s.end = Date.now(); touch();
  return { acct: acct(m), timeup: timeLeft(m) <= 0 };
}
function endSession(link) { if (!link) return; link.s.end = Date.now(); touch(); }
// 金幣：28 遊樂場帳戶就加減大廳嘅金幣，否則用自己嘅
async function goldAdd(m, d) {
  if (m.pg) {
    const r = await pgCall('/api/ext/coins', { id: m.pg, delta: d });
    if (typeof r.coins === 'number') { m.gold = r.coins; touch(); }
    return r.ok ? { ok: true } : { ok: false, err: r.error || '金幣唔夠' };
  }
  if (d < 0 && (m.gold || 0) + d < 0) return { ok: false, err: '金幣唔夠' };
  m.gold = Math.max(0, (m.gold || 0) + d); touch(); return { ok: true };
}
async function syncGold(m) { if (m && m.pg) await goldAdd(m, 0); }
async function quizOK(link) { const m = link && byId(link.m.id); if (!m) return null; const n = Number(S.settings.goldPerQuiz) || 0; if (n) await goldAdd(m, n); return acct(m); }
async function exchange(link) {
  const m = link && byId(link.m.id); if (!m) return { err: '冇帳戶' };
  const cost = Number(S.settings.goldPerTimeCoin) || 0;
  if (cost <= 0) return { err: '管理員未開放金幣換時間幣' };
  await syncGold(m);
  if ((m.gold || 0) < cost) return { err: `唔夠金幣（要 ${cost} 個）` };
  const r = await goldAdd(m, -cost); if (!r.ok) return { err: r.err };
  m.timeCoins = (m.timeCoins || 0) + 1; touch();
  return { acct: acct(m) };
}
// ---------- 28 遊樂場帳戶登入 ----------
async function ssoLogin(token, peek, ip, dev) {
  if (!PG_URL) return { ok: false, err: '未接駁 28 遊樂場' };
  if (blocked(ip)) return { ok: false, err: '試錯太多次，請等 1 分鐘再試' };
  const u = await pgCall('/api/ext/verify', { token: String(token || '') });
  if (!u.ok) { fail(ip); return { ok: false, err: '28 遊樂場登入已過期，請返大廳再登入' }; }
  let m = S.members.find(x => x.pg === u.id);
  if (peek) return { ok: true, name: m ? m.name : u.username };
  if (!m) {
    // 第一次：自動開一個搭 Lift 帳戶連住 28 遊樂場帳戶（同名有人用就加 _28）
    let name = u.username; for (let k = 2; byName(name); k++) name = `${u.username}_${k === 2 ? '28' : k}`;
    m = { id: S.nextId++, name, pg: u.id, pin: null, role: 'player', timeCoins: Number(S.settings.applyCoins) || 0, creditSec: 0, gold: u.coins, totalSec: 0, created: Date.now(), createdIp: ip };
    S.members.push(m);
  }
  m.gold = u.coins; if (!m.token) m.token = crypto.randomBytes(16).toString('hex');
  seenDev(m, dev); touch();
  return { ok: true, role: 'member', name: m.name, token: m.token, acct: acct(m) };
}
const acctOf = link => { const m = link && byId(link.m.id); return m ? acct(m) : null; };

// ---------- 管理員 ----------
const adminTokens = new Map();   // token -> 到期時間
function adminLogin(pw, ip) {
  if (blocked(ip)) return { ok: false, err: '試錯太多次，請等 1 分鐘再試' };
  if (String(pw) !== ADMIN_PW) { fail(ip); return { ok: false, err: '管理員密碼唔啱' }; }
  const t = crypto.randomBytes(18).toString('hex'); adminTokens.set(t, Date.now() + 12 * 3600e3);
  return { ok: true, token: t };
}
const isAdmin = t => { const e = adminTokens.get(t); return !!e && e > Date.now(); };
function adminState(onlineIds) {
  return {
    storage: storage(), settings: S.settings, now: Date.now(),
    members: S.members.map(m => ({ id: m.id, code: memberCode(m.id), name: m.name, timeCoins: m.timeCoins || 0, gold: m.gold || 0, timeLeft: timeLeft(m), totalSec: m.totalSec || 0, lastLogin: m.lastLogin || 0, lastIp: m.lastIp || '', created: m.created, online: onlineIds.has(m.id), quiz: quizOf(m), role: roleOf(m), pg: !!m.pg, unlim: unlimited(m), unlimSet: !!m.unlim })),
    sessions: S.sessions.slice(-400).reverse(),
    apps: S.apps.map(a => ({ id: a.id, name: a.name, ip: a.ip, at: a.at })),
    helps: S.helps.map(h => ({ id: h.id, name: h.name, mid: byId(h.mid) ? h.mid : 0, ip: h.ip, at: h.at })),
  };
}
function adminAction(a) {
  const num = v => Math.round(Number(v) || 0);
  const pinRule = p => /^\d{4,8}$/.test(String(p)) && String(p) !== ADMIN_PW;
  if (a.op === 'create') {
    const name = String(a.name || '').trim();
    if (!nameOK(name)) return { err: NAME_ERR };
    if (byName(name)) return { err: '已經有同名會員' };
    if (!pinRule(a.pin)) return { err: '密碼要 4–8 個數字（唔可以同管理員密碼一樣）' };
    S.members.push({ id: S.nextId++, name, pin: hashPin(a.pin), timeCoins: Math.max(0, num(a.timeCoins)), creditSec: 0, gold: Math.max(0, num(a.gold)), totalSec: 0, created: Date.now() });
    touch(); return { ok: true };
  }
  if (a.op === 'settings') {
    const s = S.settings;
    s.minPerCoin = Math.min(600, Math.max(1, num(a.minPerCoin) || s.minPerCoin));
    s.goldPerQuiz = Math.min(1000, Math.max(0, num(a.goldPerQuiz)));
    s.goldPerTimeCoin = Math.min(100000, Math.max(0, num(a.goldPerTimeCoin)));
    if (a.applyCoins != null) s.applyCoins = Math.min(1000, Math.max(0, num(a.applyCoins)));
    if (a.applyOpen != null) s.applyOpen = a.applyOpen ? 1 : 0;
    touch(); return { ok: true };
  }
  if (a.op === 'helpDone') { S.helps = S.helps.filter(h => h.id !== Number(a.id)); touch(); return { ok: true }; }
  if (a.op === 'approve' || a.op === 'reject') {
    const ap = S.apps.find(x => x.id === Number(a.id)); if (!ap) return { err: '搵唔到呢個申請' };
    S.apps = S.apps.filter(x => x !== ap);
    if (a.op === 'approve') {
      if (byName(ap.name)) { touch(); return { err: '已經有同名會員，申請已刪除' }; }
      S.members.push({ id: S.nextId++, name: ap.name, pin: ap.pin, timeCoins: Number(S.settings.applyCoins) || 0, creditSec: 0, gold: 0, totalSec: 0, created: Date.now(), lastIp: ap.ip });
    }
    touch(); return { ok: true };
  }
  // 同步到伺服器：即刻寫入資料庫，喺線會員即刻收到最新時間 / 角色
  if (a.op === 'sync') { touch(); return flush().then(() => dirty ? { err: '寫入資料庫失敗，請再試' } : { ok: true, synced: true, storage: storage() }); }
  const m = byId(Number(a.id)); if (!m) return { err: '搵唔到會員' };
  if (a.op === 'unlim') { m.unlim = !!Number(a.on); }
  else if (a.op === 'coins') { m.timeCoins = Math.max(0, (m.timeCoins || 0) + num(a.n)); }
  else if (a.op === 'gold') return goldAdd(m, num(a.n)).then(r => r.ok ? { ok: true, changed: m.id } : { err: r.err });
  else if (a.op === 'pin') { if (!pinRule(a.pin)) return { err: '密碼要 4–8 個數字（唔可以同管理員密碼一樣）' }; m.pin = hashPin(a.pin); m.token = null; S.helps = S.helps.filter(h => h.mid !== m.id); }
  else if (a.op === 'logoutAll') { m.token = null; m.devs = []; }
  else if (a.op === 'role') { if (!ROLES.includes(a.role)) return { err: '唔識呢個角色' }; m.role = a.role; }
  else if (a.op === 'quiz') {
    const q = a.quiz || {};
    m.quiz = {
      level: Math.min(6, Math.max(1, num(q.level) || 2)),
      region: q.region === 'TW' ? 'TW' : 'HK',
      every: Math.min(120, Math.max(1, num(q.every) || 3)),
      subject: ['en', 'math', 'mix'].includes(q.subject) ? q.subject : 'en',
      need: num(q.need) === 1 ? 1 : 2,
      tips: q.tips ? 1 : 0,
    };
  }
  else if (a.op === 'delete') S.members = S.members.filter(x => x !== m);
  else return { err: '唔識呢個動作' };
  touch(); return { ok: true, changed: m.id };
}

const liveInfo = link => { const m = link && byId(link.m.id); return m ? { id: m.id, code: memberCode(m.id), name: m.name, role: roleOf(m) } : null; };

module.exports = { liveCall, liveInfo, ready: () => ready, resetPin, quizLog, quizReport, load, flush, apply, login, resume, forgot, ssoLogin, syncGold, pgEnabled: () => !!PG_URL, byToken, startSession, tick, endSession, quizOK, exchange, acctOf, adminLogin, isAdmin, adminState, adminAction };
