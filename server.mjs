import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer } from 'socket.io';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || 'hexquiz_mmo_secret_2026';
const BASE_ENERGY_COST = 10;
const ENERGY_REGEN_MS = 5000;
const WORLD_RADIUS = 14;
const VALID_TERRAINS = new Set(['grass', 'snow', 'desert', 'rock']);
const FLAG_PALETTE = ['#1e88e5', '#e53935', '#8e24aa', '#fb8c00', '#00897b', '#d81b60', '#3949ab', '#00acc1'];

const ITEM_CATALOG = [
  { id: 'green_potion',  cat: 'energy',  icon: '🧪', name: '綠色藥水',     price: 40,  target: 'self',  desc: '立即回復 30 點答題能量（不可交易）' },
  { id: 'rice_cake',     cat: 'energy',  icon: '🍡', name: '新春年糕',     price: 55,  target: 'self',  desc: '香甜點心，回復 45 點能量（不可交易）' },
  { id: 'purple_pill',   cat: 'energy',  icon: '💊', name: '紫色藥丸',     price: 75,  target: 'self',  desc: '濃縮藥丸，回復 60 點能量（不可交易）' },
  { id: 'banana_tower',  cat: 'energy',  icon: '🍌', name: '香蕉能量塔',   price: 110, target: 'self',  desc: '素養能量塔，回復 100 點能量（不可交易）' },
  { id: 'chicken_soup',  cat: 'energy',  icon: '🍲', name: '心靈雞湯',     price: 145, target: 'self',  desc: '暖胃補氣，直接補滿全部能量（不可交易）' },
  { id: 'water_gun',     cat: 'attack',  icon: '🔫', name: '強力水槍',     price: 60,  target: 'enemy', desc: '對相鄰敵地噴射造成 40 點傷害' },
  { id: 'bomb',          cat: 'attack',  icon: '💣', name: '重型炸彈',     price: 110, target: 'enemy', desc: '對相鄰敵地引爆造成 80 點重傷害' },
  { id: 'witch_wand',    cat: 'attack',  icon: '🪄', name: '女巫魔杖',     price: 180, target: 'enemy', desc: '無視並破除護盾，造成 120 點魔法傷害！' },
  { id: 'monster_van',   cat: 'attack',  icon: '🚐', name: '怪獸保育車',   price: 120, target: 'enemy', desc: '移除敵方土地上的建築／小夥伴並獲得 50 金幣' },
  { id: 'duck_breast',   cat: 'attack',  icon: '🦆', name: '迷幻鴨胸',     price: 150, target: 'enemy', desc: '誘惑奪取敵方建築／小夥伴，直接變現 90 金幣' },
  { id: 'soil_nutrient', cat: 'land',    icon: '🧴', name: '土地營養劑',   price: 50,  target: 'own',   desc: '立即為自己土地回復 60 滴血' },
  { id: 'train_card',    cat: 'land',    icon: '🃏', name: '訓練卡',       price: 90,  target: 'own',   desc: '免答題直接完成訓練（上限+100、回血+80）' },
  { id: 'essence_dew',   cat: 'land',    icon: '💧', name: '精華露',       price: 130, target: 'own',   desc: '土地血量上限 +100 並直接回滿血！' },
  { id: 'gold_shield',   cat: 'land',    icon: '🛡️', name: '黃金防護罩',   price: 100, target: 'own',   desc: '賦予土地 10 分鐘免戰防護罩' },
  { id: 'angel_shield',  cat: 'land',    icon: '👼', name: '天使防護罩',   price: 200, target: 'own',   desc: '賦予土地 30 分鐘神聖免戰防護罩' },
  { id: 'pet_ball',      cat: 'land',    icon: '🔴', name: '寵物球',       price: 70,  target: 'own',   desc: '在土地上安撫召喚可愛放牧小夥伴並回血 +30' },
  { id: 'driftwood',     cat: 'wild',    icon: '🪵', name: '漂流木',       price: 110, target: 'ocean', desc: '免答題直接將相鄰海洋填海造陸！' },
  { id: 'ocean_badge',   cat: 'wild',    icon: '🐳', name: '海洋保育徽章', price: 85,  target: 'ocean', desc: '保護指定海域 15 分鐘禁止任何人填海' },
  { id: 'land_ticket',   cat: 'wild',    icon: '🎫', name: '土地券',       price: 130, target: 'neutral', desc: '免答題直接佔領一塊相鄰中立野地' },
  { id: 'random_portal', cat: 'wild',    icon: '🌀', name: '隨機傳送門',   price: 140, target: 'self',  desc: '隨機傳送到地圖某處無主野地開闢前進基地！' },
  { id: 'gold_portal',   cat: 'wild',    icon: '✨', name: '黃金傳送門',   price: 220, target: 'any_neutral', desc: '無須相鄰！點擊地圖任意中立野地直接傳送佔領' },
  { id: 'terrain_chest', cat: 'special', icon: '🎁', name: '地形寶箱',     price: 100, target: 'self',  desc: '開啟隨機獲得 80~280 金幣＋1 個稀有道具！' },
  { id: 'red_envelope',  cat: 'special', icon: '🧧', name: '幸運紅包',     price: 120, target: 'self',  desc: '試試手氣！隨機開出 50~500 金幣或兌換券' },
  { id: 'voucher_1000',  cat: 'special', icon: '💵', name: '1,000元兌換券',price: 0,   target: 'self',  desc: '珍貴財富兌換券，使用直接獲得 1,000 金幣！', notForSale: true },
  { id: 'berserk_axe',   cat: 'special', icon: '🪓', name: '狂戰士飛斧',   price: 160, target: 'self',  desc: '30 分鐘內答題攻擊傷害提升 +50%！' },
  { id: 'sage_stone',    cat: 'special', icon: '💎', name: '賢者之石',     price: 150, target: 'self',  desc: '30 分鐘內答題獲得金幣 ×2 倍！' },
  { id: 'ancient_tome',  cat: 'special', icon: '📜', name: '上古魔書',     price: 160, target: 'self',  desc: '30 分鐘內答題能量消耗減半（只需 5 點）！' },
  { id: 'deco_castle',   cat: 'deco',    icon: '🏰', name: '奇幻城堡',     price: 80,  target: 'own',   decoId: 'castle', desc: '在自己領地上建造雄偉的雙塔城堡' },
  { id: 'deco_shrine',   cat: 'deco',    icon: '⛩️', name: '櫻花神社',     price: 60,  target: 'own',   decoId: 'shrine', desc: '建造朱紅鳥居與落櫻紛飛的粉色神社' },
  { id: 'deco_sheep',    cat: 'deco',    icon: '🐑', name: '放牧小羊',     price: 40,  target: 'own',   decoId: 'sheep',  desc: '圍起溫馨牧場，養兩隻活潑跳躍的小白羊' },
  { id: 'deco_tree',     cat: 'deco',    icon: '🎄', name: '節慶松樹',     price: 50,  target: 'own',   decoId: 'tree',   desc: '種植掛滿閃爍彩燈與金星的節慶松樹' }
];
const ITEM_MAP = Object.fromEntries(ITEM_CATALOG.map(it => [it.id, it]));

const MONSTER_TEMPLATES = [
  { id: 'dragon',    name: '烈焰魔龍', icon: '🐲', max_hp: 350, reward_gold: 260 },
  { id: 'yeti',      name: '冰霜雪怪', icon: '⛄', max_hp: 280, reward_gold: 220 },
  { id: 'scorpion',  name: '沙漠巨蠍', icon: '🦂', max_hp: 250, reward_gold: 200 },
  { id: 'void_lord', name: '虛空魔王', icon: '👾', max_hp: 400, reward_gold: 320 }
];

const MISSIONS = [
  { id: 'm_ans_3',     title: '🎓 知識啟程', desc: '累計答對 3 題',           stat: 'correct_answers', target: 3,  rewardGold: 120, rewardItem: 'terrain_chest', rewardQty: 1 },
  { id: 'm_land_10',   title: '🚩 擴張帝國', desc: '擁有至少 10 塊領地',      stat: 'land_count',      target: 10, rewardGold: 200, rewardItem: 'bomb',          rewardQty: 2 },
  { id: 'm_reclaim_1', title: '🏝️ 精衛填海', desc: '完成 1 次填海造陸',       stat: 'reclaims',        target: 1,  rewardGold: 150, rewardItem: 'driftwood',     rewardQty: 1 },
  { id: 'm_boss_1',    title: '⚔️ 魔物獵人', desc: '對野生魔物發動 1 次討伐', stat: 'boss_hits',       target: 1,  rewardGold: 220, rewardItem: 'witch_wand',    rewardQty: 1 },
  { id: 'm_train_2',   title: '🔨 固若金湯', desc: '完成 2 次領地訓練',       stat: 'trains',          target: 2,  rewardGold: 140, rewardItem: 'gold_shield',   rewardQty: 1 }
];

const EDGE_TO_DIR = [{q:1,r:0},{q:0,r:1},{q:-1,r:1},{q:-1,r:0},{q:0,r:-1},{q:1,r:-1}];
const hexKey = (q, r) => q + ',' + r;
const getNeighbors = (q, r) => EDGE_TO_DIR.map(d => ({ q: q + d.q, r: r + d.r }));
const hexDistance = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;

function axialRound(fq, fr) {
  const fs = -fq - fr; let q = Math.round(fq), r = Math.round(fr), s = Math.round(fs);
  const qd = Math.abs(q - fq), rd = Math.abs(r - fr), sd = Math.abs(s - fs);
  if (qd > rd && qd > sd) q = -r - s; else if (rd > sd) r = -q - s;
  return { q, r };
}
function hexLineDraw(a, b) {
  const N = hexDistance(a, b), res = [];
  for (let i = 0; i <= N; i++) { const t = N === 0 ? 0 : i / N; res.push(axialRound(a.q + (b.q - a.q) * t + 1e-6, a.r + (b.r - a.r) * t + 1e-6)); }
  return res;
}
function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
class SimplexNoise2D {
  constructor(seed) {
    const rand = mulberry32(seed), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    this.perm = new Uint8Array(512); this.permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) { this.perm[i] = p[i & 255]; this.permMod12[i] = this.perm[i] % 12; }
    this.grad3 = [[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[1,0],[-1,0],[0,1],[0,-1],[0,1],[0,-1]];
    this.F2 = 0.5 * (Math.sqrt(3) - 1); this.G2 = (3 - Math.sqrt(3)) / 6;
  }
  noise2D(xin, yin) {
    const { perm, permMod12, grad3, F2, G2 } = this;
    const s = (xin + yin) * F2, i = Math.floor(xin + s), j = Math.floor(yin + s), t = (i + j) * G2;
    const x0 = xin - (i - t), y0 = yin - (j - t), i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2, ii = i & 255, jj = j & 255;
    let n0 = 0, n1 = 0, n2 = 0;
    let t0 = 0.5 - x0*x0 - y0*y0; if (t0 >= 0) { const g = grad3[permMod12[ii + perm[jj]]]; t0*=t0; n0 = t0*t0*(g[0]*x0 + g[1]*y0); }
    let t1 = 0.5 - x1*x1 - y1*y1; if (t1 >= 0) { const g = grad3[permMod12[ii+i1 + perm[jj+j1]]]; t1*=t1; n1 = t1*t1*(g[0]*x1 + g[1]*y1); }
    let t2 = 0.5 - x2*x2 - y2*y2; if (t2 >= 0) { const g = grad3[permMod12[ii+1 + perm[jj+1]]]; t2*=t2; n2 = t2*t2*(g[0]*x2 + g[1]*y2); }
    return 70.0 * (n0 + n1 + n2);
  }
  fbm(x, y, octaves = 4) {
    let total = 0, freq = 1, amp = 1, maxVal = 0;
    for (let o = 0; o < octaves; o++) { total += this.noise2D(x * freq, y * freq) * amp; maxVal += amp; amp *= 0.5; freq *= 2.0; }
    return (total / maxVal + 1) * 0.5;
  }
}

function generateSimplexContinent(seed = 20261225, radius = WORLD_RADIUS) {
  const elevN = new SimplexNoise2D(seed), tempN = new SimplexNoise2D(seed + 1013);
  const moistN = new SimplexNoise2D(seed + 2027), warpN = new SimplexNoise2D(seed + 3041);
  const SQRT3 = Math.sqrt(3), map = new Map();
  for (let q = -radius; q <= radius; q++) {
    for (let r = -radius; r <= radius; r++) {
      const dist = hexDistance({ q: 0, r: 0 }, { q, r });
      if (dist > radius) continue;
      const wx = 1.5 * q, wy = (SQRT3 / 2) * q + SQRT3 * r;
      const warpX = (warpN.fbm(wx * 0.055, wy * 0.055, 2) - 0.5) * 4.2;
      const warpY = (warpN.fbm(wx * 0.055 + 47, wy * 0.055 - 47, 2) - 0.5) * 4.2;
      const elev = elevN.fbm((wx + warpX) * 0.09, (wy + warpY) * 0.09, 4) - Math.pow(dist / radius, 2.35) * 0.65;
      if (dist > 2 && elev < 0.42) continue;
      const temp = tempN.fbm(wx * 0.085, wy * 0.085, 3), moist = moistN.fbm(wx * 0.085 + 31, wy * 0.085 - 27, 3);
      let terrain = 'grass';
      if (elev > 0.76) terrain = 'rock'; else if (temp < 0.37) terrain = 'snow'; else if (temp > 0.62 && moist < 0.54) terrain = 'desert';
      map.set(hexKey(q, r), { q, r, terrain, is_bridge: 0 });
    }
  }
  const visited = new Set(), comps = [];
  for (const [k, t] of map.entries()) {
    if (visited.has(k)) continue;
    const comp = [], qArr = [t]; visited.add(k);
    while (qArr.length) {
      const cur = qArr.shift(); comp.push(cur);
      for (const n of getNeighbors(cur.q, cur.r)) { const nk = hexKey(n.q, n.r); if (map.has(nk) && !visited.has(nk)) { visited.add(nk); qArr.push(map.get(nk)); } }
    }
    comps.push(comp);
  }
  if (comps.length > 1) {
    comps.sort((a, b) => b.length - a.length);
    const main = comps[0];
    for (let i = 1; i < comps.length; i++) {
      const isl = comps[i];
      if (isl.length < 3) { isl.forEach(t => map.delete(hexKey(t.q, t.r))); continue; }
      let bestA = null, bestB = null, minD = Infinity;
      for (const a of isl) for (const b of main) { const d = hexDistance(a, b); if (d < minD) { minD = d; bestA = a; bestB = b; } }
      for (const p of hexLineDraw(bestA, bestB)) {
        const pk = hexKey(p.q, p.r);
        if (!map.has(pk)) { const bt = { q: p.q, r: p.r, terrain: 'grass', is_bridge: 1 }; map.set(pk, bt); main.push(bt); }
      }
      main.push(...isl);
    }
  }
  return Array.from(map.values());
}

const db = new DatabaseSync(path.join(__dirname, 'hexquiz.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, flag_color TEXT NOT NULL,
    gold INTEGER NOT NULL DEFAULT 300, energy INTEGER NOT NULL DEFAULT 120, max_energy INTEGER NOT NULL DEFAULT 120,
    energy_updated_at INTEGER NOT NULL, combo INTEGER NOT NULL DEFAULT 0, home_q INTEGER, home_r INTEGER
  );
  CREATE TABLE IF NOT EXISTS hex_tiles (
    q INTEGER NOT NULL, r INTEGER NOT NULL, terrain TEXT NOT NULL DEFAULT 'grass',
    owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    is_home_base INTEGER NOT NULL DEFAULT 0, is_bridge INTEGER NOT NULL DEFAULT 0, is_reclaimed INTEGER NOT NULL DEFAULT 0,
    hp INTEGER NOT NULL DEFAULT 100, max_hp INTEGER NOT NULL DEFAULT 100, deco TEXT, shield_until INTEGER DEFAULT 0, PRIMARY KEY (q, r)
  );
  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT NOT NULL, content TEXT NOT NULL,
    options TEXT NOT NULL, correct_idx INTEGER NOT NULL, explanation TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS quiz_sessions (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
    target_q INTEGER NOT NULL, target_r INTEGER NOT NULL, src_q INTEGER NOT NULL, src_r INTEGER NOT NULL,
    action_type TEXT NOT NULL, reclaim_terrain TEXT, question_id INTEGER NOT NULL REFERENCES questions(id),
    status TEXT NOT NULL DEFAULT 'PENDING', expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS user_answer_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
    question_id INTEGER NOT NULL REFERENCES questions(id), selected_idx INTEGER NOT NULL, is_correct INTEGER NOT NULL, answered_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS user_inventory (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, item_id TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, item_id)
  );
  CREATE TABLE IF NOT EXISTS user_buffs (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, buff_type TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (user_id, buff_type)
  );
  CREATE TABLE IF NOT EXISTS protected_ocean (
    q INTEGER NOT NULL, r INTEGER NOT NULL, owner_name TEXT, expires_at INTEGER NOT NULL, PRIMARY KEY (q, r)
  );
  CREATE TABLE IF NOT EXISTS user_flags (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, starter_pack_given INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS world_monsters (
    q INTEGER NOT NULL, r INTEGER NOT NULL, monster_id TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL,
    hp INTEGER NOT NULL, max_hp INTEGER NOT NULL, reward_gold INTEGER NOT NULL, PRIMARY KEY (q, r)
  );
  CREATE TABLE IF NOT EXISTS user_stats (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    correct_answers INTEGER NOT NULL DEFAULT 0, reclaims INTEGER NOT NULL DEFAULT 0, trains INTEGER NOT NULL DEFAULT 0, boss_hits INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS user_claimed_missions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, mission_id TEXT NOT NULL, claimed_at INTEGER NOT NULL, PRIMARY KEY (user_id, mission_id)
  );
  CREATE TABLE IF NOT EXISTS user_daily_checkin (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, last_date TEXT NOT NULL, streak INTEGER NOT NULL DEFAULT 0
  );
`);

function runTx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const res = fn(); db.exec('COMMIT'); return res; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

if (db.prepare('SELECT COUNT(*) AS c FROM questions').get().c === 0) {
  const qs = [
    ['數學', '12 × 15 等於多少？', ['160','180','190','210'], 1, '12 × 15 = 120 + 60 = 180。'],
    ['數學', '一個正六邊形的內角和是多少度？', ['540°','720°','900°','360°'], 1, '(6 - 2) × 180° = 720°。'],
    ['數學', '如果 3x + 7 = 22，請問 x 是多少？', ['3','4','5','6'], 2, '3x = 15，所以 x = 5。'],
    ['數學', '下列哪一個數字是「質數」？', ['21','27','29','33'], 2, '29 除了 1 與自身外沒有其他因數。'],
    ['英文', '「Territory」在佔地遊戲中最常代表什麼意思？', ['體力','領地','防禦','道具'], 1, 'Territory 意為領土、領地。'],
    ['英文', 'She _____ to the library every Sunday.', ['go','goes','going','went'], 1, '第三人稱單數現在簡單式動詞加 es -> goes。'],
    ['英文', '下列哪個英文單字代表「六邊形」？', ['Pentagon','Hexagon','Octagon','Triangle'], 1, 'Hexagon 即為六邊形。'],
    ['程式', '為了防止多人同時搶地造成覆蓋，資料庫必須使用什麼機制保護？', ['Transaction 交易鎖定','把網頁關掉','用隨機數決定','寫在前端變數'], 0, '使用資料庫交易與鎖定確保先搶先贏。'],
    ['程式', '在六角格立方座標 (q, r, s) 中，三軸恆滿足哪個公式？', ['q + r + s = 1','q + r + s = 0','q × r × s = 0','q + r = s'], 1, '恆滿足 q + r + s = 0。'],
    ['程式', '在地圖生成後，常用哪一種演算法偵測孤島並鋪設連通陸橋？', ['快速排序','BFS（廣度優先搜尋）','二分搜尋','雜湊表'], 1, 'BFS 可找出所有連通島嶼並架橋連通。']
  ];
  const insQ = db.prepare('INSERT INTO questions (category, content, options, correct_idx, explanation) VALUES (?, ?, ?, ?, ?)');
  runTx(() => qs.forEach(q => insQ.run(q[0], q[1], JSON.stringify(q[2]), q[3], q[4])));
}
if (db.prepare('SELECT COUNT(*) AS c FROM hex_tiles').get().c === 0) {
  const tiles = generateSimplexContinent(20261225, WORLD_RADIUS);
  const insT = db.prepare('INSERT INTO hex_tiles (q, r, terrain, is_bridge) VALUES (?, ?, ?, ?)');
  runTx(() => tiles.forEach(t => insT.run(t.q, t.r, t.terrain, t.is_bridge)));
}

function ensureWorldMonsters() {
  const need = Math.max(0, 4 - db.prepare('SELECT COUNT(*) AS c FROM world_monsters').get().c);
  for (let i = 0; i < need; i++) {
    const spot = db.prepare('SELECT q, r FROM hex_tiles WHERE owner_id IS NULL AND NOT EXISTS (SELECT 1 FROM world_monsters m WHERE m.q = hex_tiles.q AND m.r = hex_tiles.r) ORDER BY RANDOM() LIMIT 1').get();
    if (!spot) break;
    const tmpl = MONSTER_TEMPLATES[Math.floor(Math.random() * MONSTER_TEMPLATES.length)];
    db.prepare('INSERT INTO world_monsters (q, r, monster_id, name, icon, hp, max_hp, reward_gold) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(spot.q, spot.r, tmpl.id, tmpl.name, tmpl.icon, tmpl.max_hp, tmpl.max_hp, tmpl.reward_gold);
  }
}
ensureWorldMonsters();

function hashPassword(pw) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex'); }
function verifyPassword(pw, stored) { const [salt, key] = stored.split(':'); return crypto.timingSafeEqual(Buffer.from(key, 'hex'), crypto.scryptSync(pw, salt, 32)); }
function computeEnergy(u) { return Math.min(u.max_energy, u.energy + Math.max(0, Math.floor((Date.now() - u.energy_updated_at) / ENERGY_REGEN_MS))); }
function getTaiwanDateStr() { return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10); }
function getTileWithOwner(q, r) { return db.prepare('SELECT t.*, u.username AS owner_name, u.flag_color AS owner_color FROM hex_tiles t LEFT JOIN users u ON u.id = t.owner_id WHERE t.q = ? AND t.r = ?').get(q, r); }
function getLeaderboard() { return db.prepare('SELECT u.id, u.username, u.flag_color, COUNT(t.q) AS land_count FROM hex_tiles t JOIN users u ON u.id = t.owner_id GROUP BY u.id ORDER BY land_count DESC LIMIT 15').all(); }
function getCategories() { return db.prepare('SELECT DISTINCT category FROM questions ORDER BY category').all().map(r => r.category); }
function addItemToInventory(userId, itemId, delta) { db.prepare('INSERT INTO user_inventory (user_id, item_id, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, item_id) DO UPDATE SET qty = qty + excluded.qty').run(userId, itemId, delta); }
function getUserInventory(userId) { return Object.fromEntries(db.prepare('SELECT item_id, qty FROM user_inventory WHERE user_id = ? AND qty > 0').all(userId).map(r => [r.item_id, r.qty])); }
function getActiveBuffs(userId) { return Object.fromEntries(db.prepare('SELECT buff_type, expires_at FROM user_buffs WHERE user_id = ? AND expires_at > ?').all(userId, Date.now()).map(r => [r.buff_type, r.expires_at])); }
function incStat(userId, field, delta = 1) { db.prepare('INSERT OR IGNORE INTO user_stats (user_id) VALUES (?)').run(userId); db.prepare('UPDATE user_stats SET ' + field + ' = ' + field + ' + ? WHERE user_id = ?').run(delta, userId); }

function getMissionBundle(userId) {
  db.prepare('INSERT OR IGNORE INTO user_stats (user_id) VALUES (?)').run(userId);
  const st = db.prepare('SELECT * FROM user_stats WHERE user_id = ?').get(userId);
  const landCount = db.prepare('SELECT COUNT(*) AS c FROM hex_tiles WHERE owner_id = ?').get(userId).c;
  const claimedSet = new Set(db.prepare('SELECT mission_id FROM user_claimed_missions WHERE user_id = ?').all(userId).map(r => r.mission_id));
  const statsMap = { ...st, land_count: landCount };
  const missions = MISSIONS.map(m => {
    const progress = Math.min(m.target, statsMap[m.stat] || 0);
    const claimed = claimedSet.has(m.id);
    const rItem = ITEM_MAP[m.rewardItem];
    return { ...m, progress, claimed, canClaim: !claimed && progress >= m.target, rewardItemName: rItem ? (rItem.icon + rItem.name + '×' + m.rewardQty) : '' };
  });
  const today = getTaiwanDateStr();
  const dc = db.prepare('SELECT * FROM user_daily_checkin WHERE user_id = ?').get(userId);
  return { missions, claimableCount: missions.filter(m => m.canClaim).length, daily: { checkedInToday: dc ? dc.last_date === today : false, streak: dc ? dc.streak : 0, today } };
}

function ensureStarterPack(userId) {
  const flag = db.prepare('SELECT starter_pack_given FROM user_flags WHERE user_id = ?').get(userId);
  if (flag && flag.starter_pack_given) return;
  runTx(() => {
    [['green_potion',2],['bomb',2],['water_gun',2],['soil_nutrient',2],['train_card',1],['gold_shield',2],['driftwood',2],['land_ticket',1],['terrain_chest',2],['red_envelope',1],['berserk_axe',1]]
      .forEach(([id, q]) => addItemToInventory(userId, id, q));
    db.prepare('INSERT OR REPLACE INTO user_flags (user_id, starter_pack_given) VALUES (?, 1)').run(userId);
  });
}

function spawnPlayer7HexKingdom(userId) {
  const allNeutral = db.prepare('SELECT q, r FROM hex_tiles WHERE owner_id IS NULL AND NOT EXISTS (SELECT 1 FROM world_monsters m WHERE m.q=hex_tiles.q AND m.r=hex_tiles.r)').all();
  const allOwned = db.prepare('SELECT q, r FROM hex_tiles WHERE owner_id IS NOT NULL').all();
  for (let i = allNeutral.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [allNeutral[i], allNeutral[j]] = [allNeutral[j], allNeutral[i]]; }
  let center = allNeutral.find(c => allOwned.every(o => hexDistance(c, o) >= 3)) || allNeutral[0];
  if (!center) throw new Error('目前大陸已客滿');
  const shieldUntil = Date.now() + 5 * 60000;
  const seven = [{ q: center.q, r: center.r }, ...getNeighbors(center.q, center.r)];
  const upsert = db.prepare(`
    INSERT INTO hex_tiles (q, r, terrain, owner_id, is_home_base, hp, max_hp, deco, shield_until) VALUES (?, ?, 'grass', ?, ?, ?, ?, ?, ?)
    ON CONFLICT(q, r) DO UPDATE SET
      owner_id = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.owner_id ELSE hex_tiles.owner_id END,
      is_home_base = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.is_home_base ELSE hex_tiles.is_home_base END,
      hp = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.hp ELSE hex_tiles.hp END,
      max_hp = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.max_hp ELSE hex_tiles.max_hp END,
      deco = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.deco ELSE hex_tiles.deco END,
      shield_until = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.shield_until ELSE hex_tiles.shield_until END
  `);
  seven.forEach((pos, idx) => {
    db.prepare('DELETE FROM world_monsters WHERE q = ? AND r = ?').run(pos.q, pos.r);
    upsert.run(pos.q, pos.r, userId, idx === 0 ? 1 : 0, idx === 0 ? 300 : 120, idx === 0 ? 300 : 120, idx === 0 ? 'castle' : (idx === 1 ? 'sheep' : null), shieldUntil);
  });
  db.prepare('UPDATE users SET home_q = ?, home_r = ? WHERE id = ?').run(center.q, center.r, userId);
  return { home: center, tiles: seven.map(p => getTileWithOwner(p.q, p.r)) };
}

function parseCsvLine(line) {
  const res = []; let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (inQ && line[i+1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (ch === ',' && !inQ) { res.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  res.push(cur.trim());
  return res;
}

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));
const server = http.createServer(app);
const io = new SocketIOServer(server);
let onlineCount = 0;
io.on('connection', (socket) => {
  onlineCount++; io.emit('online:count', onlineCount);
  socket.on('disconnect', () => { onlineCount = Math.max(0, onlineCount - 1); io.emit('online:count', onlineCount); });
});

function auth(req, res, next) {
  const h = req.headers.authorization || '', token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: '請先登入' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); } catch { res.status(401).json({ error: '登入已過期' }); }
}

app.post('/api/auth/register', (req, res) => {
  try {
    const username = String(req.body.username || '').trim(), password = String(req.body.password || '');
    if (username.length < 2 || username.length > 16 || password.length < 3) return res.status(400).json({ error: '暱稱需 2~16 字，密碼至少 3 碼' });
    const flagColor = FLAG_PALETTE[db.prepare('SELECT COUNT(*) AS c FROM users').get().c % FLAG_PALETTE.length];
    const result = runTx(() => {
      const info = db.prepare('INSERT INTO users (username, password_hash, flag_color, energy_updated_at) VALUES (?, ?, ?, ?)').run(username, hashPassword(password), flagColor, Date.now());
      const userId = Number(info.lastInsertRowid);
      const spawn = spawnPlayer7HexKingdom(userId);
      const user = db.prepare('SELECT id, username, flag_color, gold, energy, max_energy, energy_updated_at, combo, home_q, home_r FROM users WHERE id = ?').get(userId);
      return { user, spawn };
    });
    ensureStarterPack(result.user.id);
    const token = jwt.sign({ id: result.user.id, username: result.user.username }, JWT_SECRET, { expiresIn: '7d' });
    io.emit('tiles:spawn', { username: result.user.username, tiles: result.spawn.tiles, leaderboard: getLeaderboard() });
    res.json({ token, user: { ...result.user, energy: computeEnergy(result.user) } });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: '此領主名稱已被註冊' });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.body.username || '').trim());
  if (!u || !verifyPassword(String(req.body.password || ''), u.password_hash)) return res.status(401).json({ error: '帳號或密碼錯誤' });
  ensureStarterPack(u.id);
  const token = jwt.sign({ id: u.id, username: u.username }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { id: u.id, username: u.username, flag_color: u.flag_color, gold: u.gold, energy: computeEnergy(u), max_energy: u.max_energy, combo: u.combo, home_q: u.home_q, home_r: u.home_r } });
});

app.get('/api/me', auth, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!u) return res.status(404).json({ error: '找不到使用者' });
  ensureStarterPack(u.id);
  const wrongs = db.prepare('SELECT q.content AS q, q.options, q.correct_idx, q.explanation AS exp FROM user_answer_logs l JOIN questions q ON q.id = l.question_id WHERE l.user_id = ? AND l.is_correct = 0 ORDER BY l.answered_at DESC LIMIT 30').all(u.id).map(r => ({ q: r.q, correctText: JSON.parse(r.options)[r.correct_idx], exp: r.exp }));
  res.json({
    user: { id: u.id, username: u.username, flag_color: u.flag_color, gold: u.gold, energy: computeEnergy(u), max_energy: u.max_energy, combo: u.combo, home_q: u.home_q, home_r: u.home_r },
    inventory: getUserInventory(u.id), buffs: getActiveBuffs(u.id), missionBundle: getMissionBundle(u.id), wrongLogs: wrongs
  });
});

app.get('/api/world', (req, res) => {
  ensureWorldMonsters();
  const tiles = db.prepare('SELECT t.*, u.username AS owner_name, u.flag_color AS owner_color FROM hex_tiles t LEFT JOIN users u ON u.id = t.owner_id').all();
  const protOceans = db.prepare('SELECT q, r, owner_name, expires_at FROM protected_ocean WHERE expires_at > ?').all(Date.now());
  const monsters = db.prepare('SELECT * FROM world_monsters').all();
  res.json({ radius: WORLD_RADIUS, tiles, protectedOceans: protOceans, monsters, categories: getCategories(), leaderboard: getLeaderboard(), onlineCount });
});

app.get('/api/shop', (req, res) => res.json({ items: ITEM_CATALOG }));

app.post('/api/shop/buy', auth, (req, res) => {
  try {
    const item = ITEM_MAP[req.body.itemId], qty = Math.max(1, Math.min(20, Number(req.body.qty || 1)));
    if (!item || item.notForSale) throw new Error('此道具無法購買');
    const totalCost = item.price * qty;
    const out = runTx(() => {
      const u = db.prepare('SELECT gold FROM users WHERE id = ?').get(req.user.id);
      if (u.gold < totalCost) throw new Error('金幣不足（需要 ' + totalCost + ' 金幣）');
      db.prepare('UPDATE users SET gold = gold - ? WHERE id = ?').run(totalCost, req.user.id);
      addItemToInventory(req.user.id, item.id, qty);
      return { gold: u.gold - totalCost, inventory: getUserInventory(req.user.id) };
    });
    res.json({ ...out, message: '已購買 ' + item.icon + ' ' + item.name + ' ×' + qty + '！' });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/missions/claim', auth, (req, res) => {
  try {
    const m = MISSIONS.find(x => x.id === req.body.missionId);
    if (!m) throw new Error('無效任務');
    const out = runTx(() => {
      const bundle = getMissionBundle(req.user.id);
      const target = bundle.missions.find(x => x.id === m.id);
      if (!target || !target.canClaim) throw new Error('尚未達成領取條件或已領取過！');
      db.prepare('INSERT INTO user_claimed_missions (user_id, mission_id, claimed_at) VALUES (?, ?, ?)').run(req.user.id, m.id, Date.now());
      db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(m.rewardGold, req.user.id);
      if (m.rewardItem) addItemToInventory(req.user.id, m.rewardItem, m.rewardQty);
      const u = db.prepare('SELECT gold FROM users WHERE id = ?').get(req.user.id);
      return { gold: u.gold, inventory: getUserInventory(req.user.id), missionBundle: getMissionBundle(req.user.id), message: '🎉 領取「' + m.title + '」獎勵：🪙 +' + m.rewardGold + ' 與 ' + target.rewardItemName + '！' };
    });
    res.json(out);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/daily/claim', auth, (req, res) => {
  try {
    const today = getTaiwanDateStr();
    const out = runTx(() => {
      const dc = db.prepare('SELECT * FROM user_daily_checkin WHERE user_id = ?').get(req.user.id);
      if (dc && dc.last_date === today) throw new Error('今天已經領過每日獎勵囉，明天再來！');
      const nextStreak = dc ? ((dc.streak % 7) + 1) : 1;
      db.prepare('INSERT OR REPLACE INTO user_daily_checkin (user_id, last_date, streak) VALUES (?, ?, ?)').run(req.user.id, today, nextStreak);
      const goldBonus = 80 + nextStreak * 30;
      db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(goldBonus, req.user.id);
      addItemToInventory(req.user.id, 'green_potion', 1);
      let extraMsg = '＋ 🧪綠色藥水×1';
      if (nextStreak === 3 || nextStreak === 7) { addItemToInventory(req.user.id, 'terrain_chest', 1); extraMsg += ' ＋ 🎁地形寶箱×1'; }
      const u = db.prepare('SELECT gold FROM users WHERE id = ?').get(req.user.id);
      return { gold: u.gold, inventory: getUserInventory(req.user.id), missionBundle: getMissionBundle(req.user.id), message: '🎁 第 ' + nextStreak + ' 天簽到成功！獲得 🪙 +' + goldBonus + ' 金幣 ' + extraMsg + '！' };
    });
    res.json(out);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.get('/api/admin/questions', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM questions ORDER BY id DESC').all().map(r => ({ ...r, options: JSON.parse(r.options) }));
  res.json({ questions: rows, categories: getCategories() });
});

app.post('/api/admin/questions/import', auth, (req, res) => {
  try {
    const raw = String(req.body.csvText || '').replace(/^\uFEFF/, '');
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) throw new Error('請貼上至少一列 CSV 題目！');
    const ansMap = { a: 0, b: 1, c: 2, d: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
    const parsed = [];
    for (let i = 0; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (cols.length < 7) continue;
      if (i === 0 && (cols[0] === '科目' || cols[0].toLowerCase() === 'category')) continue;
      const cat = cols[0] || '自訂題庫', content = cols[1], opts = [cols[2], cols[3], cols[4], cols[5]];
      const ansIdx = ansMap[String(cols[6] || '').trim().toLowerCase()];
      const exp = cols[7] || '請參考課堂講義解析。';
      if (!content || opts.some(o => !o) || ansIdx === undefined) continue;
      parsed.push([cat, content, JSON.stringify(opts), ansIdx, exp]);
    }
    if (parsed.length === 0) throw new Error('格式解析失敗！每列需 8 欄：科目,題目,A,B,C,D,答案(A/B/C/D),詳解');
    const ins = db.prepare('INSERT INTO questions (category, content, options, correct_idx, explanation) VALUES (?, ?, ?, ?, ?)');
    runTx(() => parsed.forEach(p => ins.run(...p)));
    const categories = getCategories();
    io.emit('categories:updated', categories);
    res.json({ importedCount: parsed.length, categories, message: '✅ 成功匯入 ' + parsed.length + ' 道題目！全服立即生效！' });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.delete('/api/admin/questions/:id', auth, (req, res) => {
  try {
    if (db.prepare('SELECT COUNT(*) AS c FROM questions').get().c <= 1) throw new Error('至少必須保留 1 道題目！');
    db.prepare('DELETE FROM user_answer_logs WHERE question_id = ?').run(Number(req.params.id));
    db.prepare('DELETE FROM quiz_sessions WHERE question_id = ?').run(Number(req.params.id));
    db.prepare('DELETE FROM questions WHERE id = ?').run(Number(req.params.id));
    const categories = getCategories();
    io.emit('categories:updated', categories);
    res.json({ ok: true, categories });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/items/use', auth, (req, res) => {
  try {
    const { itemId, targetQ, targetR, terrain = 'grass' } = req.body;
    const item = ITEM_MAP[itemId];
    if (!item) throw new Error('無效道具');
    const out = runTx(() => {
      const inv = db.prepare('SELECT qty FROM user_inventory WHERE user_id = ? AND item_id = ?').get(req.user.id, itemId);
      if (!inv || inv.qty <= 0) throw new Error('背包裡沒有「' + item.name + '」，請先去商店購買！');
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const tq = Number(targetQ), tr = Number(targetR), now = Date.now();
      let message = '', broadcast = null, focusCoord = null, updatedTile = null;

      const findOwnNeighbor = (q, r) => getNeighbors(q, r).find(n => {
        const nt = db.prepare('SELECT owner_id FROM hex_tiles WHERE q = ? AND r = ?').get(n.q, n.r);
        return nt && Number(nt.owner_id) === Number(u.id);
      });

      if (item.cat === 'energy') {
        const newE = Math.min(u.max_energy, computeEnergy(u) + ({ green_potion: 30, rice_cake: 45, purple_pill: 60, banana_tower: 100, chicken_soup: 999 }[item.id]));
        db.prepare('UPDATE users SET energy = ?, energy_updated_at = ? WHERE id = ?').run(newE, now, u.id);
        message = item.icon + ' 使用' + item.name + '，體力恢復至 ' + newE + '/' + u.max_energy + '！';
      } else if (item.cat === 'attack') {
        const tile = db.prepare('SELECT * FROM hex_tiles WHERE q = ? AND r = ?').get(tq, tr);
        if (!tile) throw new Error('目標必須是陸地！');
        if (Number(tile.owner_id) === Number(u.id)) throw new Error('不能對自己的土地使用攻擊道具！');
        const ownNb = findOwnNeighbor(tq, tr);
        if (!ownNb) throw new Error('攻擊道具只能對「相鄰」土地使用！');
        if (tile.is_home_base) throw new Error('敵方主堡受結界保護！');
        if (item.id === 'monster_van' || item.id === 'duck_breast') {
          if (!tile.deco) throw new Error('這塊土地上沒有建築或小夥伴！');
          const bonusGold = item.id === 'duck_breast' ? 90 : 50;
          db.prepare('UPDATE hex_tiles SET deco = NULL WHERE q = ? AND r = ?').run(tq, tr);
          db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(bonusGold, u.id);
          updatedTile = getTileWithOwner(tq, tr);
          message = item.icon + ' 移除建築並獲得 🪙 ' + bonusGold + ' 金幣！';
          broadcast = { attackerId: u.id, attackerName: u.username, srcQ: ownNb.q, srcR: ownNb.r, actionType: 'DECORATE', tile: updatedTile, leaderboard: getLeaderboard(), fromItem: item.icon };
        } else {
          if (item.id !== 'witch_wand' && tile.shield_until > now) throw new Error('目標處於防護罩中！（可用🪄女巫魔杖破盾）');
          const dmg = { water_gun: 40, bomb: 80, witch_wand: 120 }[item.id], nextHp = tile.hp - dmg;
          let captured = false;
          if (nextHp <= 0) { captured = true; db.prepare('UPDATE hex_tiles SET owner_id = ?, hp = 100, max_hp = 100, deco = NULL, shield_until = ? WHERE q = ? AND r = ?').run(u.id, now + 45000, tq, tr); }
          else db.prepare('UPDATE hex_tiles SET hp = ?, shield_until = ? WHERE q = ? AND r = ?').run(nextHp, item.id === 'witch_wand' ? 0 : tile.shield_until, tq, tr);
          updatedTile = getTileWithOwner(tq, tr);
          message = captured ? (item.icon + ' 造成 ' + dmg + ' 傷害並佔領！') : (item.icon + ' 造成 ' + dmg + ' 傷害（剩 ' + nextHp + ' HP）！');
          broadcast = { attackerId: u.id, attackerName: u.username, srcQ: ownNb.q, srcR: ownNb.r, actionType: 'ATTACK', damage: dmg, captured, combo: 1, tile: updatedTile, leaderboard: getLeaderboard(), fromItem: item.icon };
        }
      } else if (item.cat === 'land' || item.cat === 'deco') {
        const tile = db.prepare('SELECT * FROM hex_tiles WHERE q = ? AND r = ? AND owner_id = ?').get(tq, tr, u.id);
        if (!tile) throw new Error('只能對自己的領地使用此道具！');
        if (item.cat === 'deco') { db.prepare('UPDATE hex_tiles SET deco = ? WHERE q = ? AND r = ?').run(item.decoId, tq, tr); message = item.icon + ' 已建造「' + item.name + '」！'; }
        else if (item.id === 'soil_nutrient') { const nh = Math.min(tile.max_hp, tile.hp + 60); db.prepare('UPDATE hex_tiles SET hp = ? WHERE q = ? AND r = ?').run(nh, tq, tr); message = '🧴 回復 60 滴血（' + nh + '/' + tile.max_hp + '）！'; }
        else if (item.id === 'train_card') { const nm = Math.min(500, tile.max_hp + 100), nh = Math.min(nm, tile.hp + 80); db.prepare('UPDATE hex_tiles SET hp = ?, max_hp = ? WHERE q = ? AND r = ?').run(nh, nm, tq, tr); incStat(u.id, 'trains', 1); message = '🃏 訓練卡發動！升級至 ' + nh + '/' + nm + '！'; }
        else if (item.id === 'essence_dew') { const nm = Math.min(500, tile.max_hp + 100); db.prepare('UPDATE hex_tiles SET hp = ?, max_hp = ? WHERE q = ? AND r = ?').run(nm, nm, tq, tr); message = '💧 精華露發動！回滿至 ' + nm + '/' + nm + '！'; }
        else if (item.id === 'gold_shield' || item.id === 'angel_shield') { const m = item.id === 'angel_shield' ? 30 : 10; db.prepare('UPDATE hex_tiles SET shield_until = ? WHERE q = ? AND r = ?').run(now + m * 60000, tq, tr); message = item.icon + ' 已展開 ' + m + ' 分鐘護盾！'; }
        else if (item.id === 'pet_ball') { db.prepare('UPDATE hex_tiles SET deco = ?, hp = ? WHERE q = ? AND r = ?').run('sheep', Math.min(tile.max_hp, tile.hp + 30), tq, tr); message = '🔴 召喚小夥伴並回血 +30！'; }
        updatedTile = getTileWithOwner(tq, tr);
        broadcast = { attackerId: u.id, attackerName: u.username, srcQ: tq, srcR: tr, actionType: (item.cat === 'deco' || item.id === 'pet_ball') ? 'DECORATE' : 'TRAIN', tile: updatedTile, leaderboard: getLeaderboard(), fromItem: item.icon };
      } else if (item.cat === 'wild') {
        if (item.id === 'random_portal') {
          const spot = db.prepare('SELECT q, r FROM hex_tiles WHERE owner_id IS NULL ORDER BY RANDOM() LIMIT 1').get();
          if (!spot) throw new Error('已無無主野地！');
          db.prepare('UPDATE hex_tiles SET owner_id = ?, hp = 120, max_hp = 120, shield_until = ? WHERE q = ? AND r = ?').run(u.id, now + 120000, spot.q, spot.r);
          updatedTile = getTileWithOwner(spot.q, spot.r); focusCoord = spot;
          message = '🌀 隨機傳送門已在 (' + spot.q + ', ' + spot.r + ') 建立新據點！';
          broadcast = { attackerId: u.id, attackerName: u.username, srcQ: spot.q, srcR: spot.r, actionType: 'TRAIN', tile: updatedTile, leaderboard: getLeaderboard(), fromItem: '🌀' };
        } else if (item.id === 'gold_portal' || item.id === 'land_ticket') {
          const tile = db.prepare('SELECT * FROM hex_tiles WHERE q = ? AND r = ?').get(tq, tr);
          if (!tile || tile.owner_id !== null) throw new Error('只能對無主中立野地使用！');
          if (item.id === 'land_ticket' && !findOwnNeighbor(tq, tr)) throw new Error('土地券必須對相鄰無主野地使用！');
          db.prepare('UPDATE hex_tiles SET owner_id = ?, hp = 100, max_hp = 100, shield_until = ? WHERE q = ? AND r = ?').run(u.id, now + 60000, tq, tr);
          updatedTile = getTileWithOwner(tq, tr); focusCoord = { q: tq, r: tr };
          message = item.icon + ' 直接免答題佔領 (' + tq + ', ' + tr + ')！';
          broadcast = { attackerId: u.id, attackerName: u.username, srcQ: tq, srcR: tr, actionType: 'TRAIN', tile: updatedTile, leaderboard: getLeaderboard(), fromItem: item.icon };
        } else if (item.id === 'driftwood') {
          if (db.prepare('SELECT 1 FROM hex_tiles WHERE q = ? AND r = ?').get(tq, tr)) throw new Error('這裡已經是陸地！');
          const ownNb = findOwnNeighbor(tq, tr);
          if (!ownNb) throw new Error('漂流木只能用在相鄰海域！');
          if (db.prepare('SELECT 1 FROM protected_ocean WHERE q = ? AND r = ? AND expires_at > ?').get(tq, tr, now)) throw new Error('此海域受保育保護！');
          db.prepare('INSERT INTO hex_tiles (q, r, terrain, owner_id, is_reclaimed, hp, max_hp, shield_until) VALUES (?, ?, ?, ?, 1, 100, 100, ?)').run(tq, tr, VALID_TERRAINS.has(terrain) ? terrain : 'grass', u.id, now + 60000);
          incStat(u.id, 'reclaims', 1);
          updatedTile = getTileWithOwner(tq, tr);
          message = '🪵 漂流木填海造陸成功！';
          broadcast = { attackerId: u.id, attackerName: u.username, srcQ: ownNb.q, srcR: ownNb.r, actionType: 'RECLAIM', tile: updatedTile, leaderboard: getLeaderboard(), fromItem: '🪵' };
        } else if (item.id === 'ocean_badge') {
          if (db.prepare('SELECT 1 FROM hex_tiles WHERE q = ? AND r = ?').get(tq, tr)) throw new Error('只能對海洋使用！');
          const exp = now + 15 * 60000;
          db.prepare('INSERT OR REPLACE INTO protected_ocean (q, r, owner_name, expires_at) VALUES (?, ?, ?, ?)').run(tq, tr, u.username, exp);
          message = '🐳 已保護海域 (' + tq + ', ' + tr + ') 15 分鐘！';
          io.emit('ocean:protected', { q: tq, r: tr, owner_name: u.username, expires_at: exp });
        }
      } else if (item.cat === 'special') {
        if (item.id === 'terrain_chest') {
          const g = 80 + Math.floor(Math.random() * 201), pool = ['bomb','witch_wand','essence_dew','gold_portal','angel_shield','berserk_axe','voucher_1000'];
          const d = pool[Math.floor(Math.random() * pool.length)];
          db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(g, u.id); addItemToInventory(u.id, d, 1);
          message = '🎁 寶箱開出 🪙 ' + g + ' ＋ ' + ITEM_MAP[d].icon + ITEM_MAP[d].name + '×1！';
        } else if (item.id === 'red_envelope') {
          if (Math.random() < 0.16) { addItemToInventory(u.id, 'voucher_1000', 1); message = '🧧 抽中「💵 1,000元兌換券」×1！'; }
          else { const g = 50 + Math.floor(Math.random() * 451); db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(g, u.id); message = '🧧 紅包開出 🪙 ' + g + ' 金幣！'; }
        } else if (item.id === 'voucher_1000') {
          db.prepare('UPDATE users SET gold = gold + 1000 WHERE id = ?').run(u.id); message = '💵 兌換成功 +1,000 金幣！';
        } else {
          const bType = { berserk_axe: 'damage_up', sage_stone: 'gold_2x', ancient_tome: 'half_energy' }[item.id];
          db.prepare('INSERT OR REPLACE INTO user_buffs (user_id, buff_type, expires_at) VALUES (?, ?, ?)').run(u.id, bType, now + 30 * 60000);
          message = item.icon + ' 已啟動 30 分鐘增益！';
        }
      }
      db.prepare('UPDATE user_inventory SET qty = qty - 1 WHERE user_id = ? AND item_id = ?').run(u.id, itemId);
      const freshU = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
      return {
        message, broadcast, focusCoord, tile: updatedTile,
        user: { id: freshU.id, username: freshU.username, flag_color: freshU.flag_color, gold: freshU.gold, energy: computeEnergy(freshU), max_energy: freshU.max_energy, combo: freshU.combo, home_q: freshU.home_q, home_r: freshU.home_r },
        inventory: getUserInventory(u.id), buffs: getActiveBuffs(u.id), missionBundle: getMissionBundle(u.id)
      };
    });
    if (out.broadcast) io.emit('tile:event', out.broadcast);
    res.json(out);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/energy/refill', auth, (req, res) => {
  db.prepare('UPDATE users SET energy = max_energy, energy_updated_at = ? WHERE id = ?').run(Date.now(), req.user.id);
  res.json(db.prepare('SELECT energy, max_energy FROM users WHERE id = ?').get(req.user.id));
});

app.post('/api/action/start', auth, (req, res) => {
  try {
    const { targetQ, targetR, actionType, category = 'ALL', reclaimTerrain = 'grass' } = req.body;
    const tq = Number(targetQ), tr = Number(targetR);
    const data = runTx(() => {
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const cost = getActiveBuffs(u.id).half_energy ? Math.ceil(BASE_ENERGY_COST / 2) : BASE_ENERGY_COST;
      const curEnergy = computeEnergy(u);
      if (curEnergy < cost) throw new Error('體力不足（目前 ' + curEnergy + '/' + u.max_energy + '，需要 ' + cost + '）');
      const tile = db.prepare('SELECT * FROM hex_tiles WHERE q = ? AND r = ?').get(tq, tr);
      const ownNb = getNeighbors(tq, tr).find(n => { const nt = db.prepare('SELECT owner_id FROM hex_tiles WHERE q = ? AND r = ?').get(n.q, n.r); return nt && Number(nt.owner_id) === Number(u.id); });

      if (actionType === 'BOSS') {
        if (!db.prepare('SELECT 1 FROM world_monsters WHERE q = ? AND r = ?').get(tq, tr)) throw new Error('這隻魔物已被討伐！');
      } else if (actionType === 'TRAIN') {
        if (!tile || Number(tile.owner_id) !== Number(u.id)) throw new Error('只能訓練自己的領地');
      } else if (actionType === 'ATTACK') {
        if (!tile) throw new Error('此格是海域，請使用填海造陸');
        if (Number(tile.owner_id) === Number(u.id)) throw new Error('不能攻擊自己的領地');
        if (!ownNb) throw new Error('只能攻打相鄰地塊');
        if (tile.is_home_base) throw new Error('敵方主堡受結界保護');
        if (tile.shield_until > Date.now()) throw new Error('免戰防護罩中（剩 ' + Math.ceil((tile.shield_until - Date.now())/1000) + ' 秒）');
      } else if (actionType === 'RECLAIM') {
        if (tile) throw new Error('該處已經是陸地');
        if (!ownNb) throw new Error('只能填海開拓相鄰海域');
        const prot = db.prepare('SELECT * FROM protected_ocean WHERE q = ? AND r = ? AND expires_at > ?').get(tq, tr, Date.now());
        if (prot) throw new Error('此海域正受「' + prot.owner_name + '」保育保護！');
        if (hexDistance({ q: 0, r: 0 }, { q: tq, r: tr }) > WORLD_RADIUS + 3) throw new Error('已超出世界海域邊界');
      } else throw new Error('無效行動');

      const newEnergy = curEnergy - cost;
      db.prepare('UPDATE users SET energy = ?, energy_updated_at = ? WHERE id = ?').run(newEnergy, Date.now(), u.id);
      let qRow = category === 'ALL'
        ? db.prepare('SELECT id, category, content, options FROM questions ORDER BY RANDOM() LIMIT 1').get()
        : db.prepare('SELECT id, category, content, options FROM questions WHERE category = ? ORDER BY RANDOM() LIMIT 1').get(category);
      if (!qRow) qRow = db.prepare('SELECT id, category, content, options FROM questions ORDER BY RANDOM() LIMIT 1').get();

      const sid = crypto.randomUUID(), src = ownNb || { q: u.home_q ?? tq, r: u.home_r ?? tr };
      db.prepare('INSERT INTO quiz_sessions (id, user_id, target_q, target_r, src_q, src_r, action_type, reclaim_terrain, question_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(sid, u.id, tq, tr, src.q, src.r, actionType, VALID_TERRAINS.has(reclaimTerrain) ? reclaimTerrain : 'grass', qRow.id, Date.now() + 30000);
      return { sessionId: sid, energy: newEnergy, maxEnergy: u.max_energy, srcHex: src, question: { id: qRow.id, cat: qRow.category, q: qRow.content, opts: JSON.parse(qRow.options) } };
    });
    res.json(data);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/action/submit', auth, (req, res) => {
  try {
    const { sessionId, selectedIdx } = req.body;
    const out = runTx(() => {
      const sess = db.prepare('SELECT * FROM quiz_sessions WHERE id = ? AND user_id = ?').get(sessionId, req.user.id);
      if (!sess || sess.status !== 'PENDING') throw new Error('此場次無效或已結算');
      const expired = Date.now() > sess.expires_at;
      const qRow = db.prepare('SELECT * FROM questions WHERE id = ?').get(sess.question_id);
      const isCorrect = !expired && Number(selectedIdx) === Number(qRow.correct_idx);
      db.prepare('UPDATE quiz_sessions SET status = ? WHERE id = ?').run(expired ? 'EXPIRED' : 'COMPLETED', sessionId);
      db.prepare('INSERT INTO user_answer_logs (user_id, question_id, selected_idx, is_correct, answered_at) VALUES (?, ?, ?, ?, ?)').run(req.user.id, qRow.id, Number(selectedIdx), isCorrect ? 1 : 0, Date.now());

      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      if (!isCorrect) {
        db.prepare('UPDATE users SET combo = 0 WHERE id = ?').run(u.id);
        return { isCorrect: false, isExpired: expired, correctIdx: qRow.correct_idx, explanation: qRow.explanation, combo: 0, gold: u.gold, missionBundle: getMissionBundle(u.id), broadcast: null };
      }

      incStat(u.id, 'correct_answers', 1);
      const buffs = getActiveBuffs(u.id), newCombo = u.combo + 1;
      let goldReward = Math.round(35 * (1 + Math.min(newCombo - 1, 4) * 0.25) * (buffs.gold_2x ? 2 : 1));
      const damage = Math.round(100 * (newCombo >= 3 ? 1.5 : 1) * (buffs.damage_up ? 1.5 : 1));

      if (sess.action_type === 'BOSS') {
        incStat(u.id, 'boss_hits', 1);
        const mon = db.prepare('SELECT * FROM world_monsters WHERE q = ? AND r = ?').get(sess.target_q, sess.target_r);
        if (!mon) throw new Error('這隻魔物剛被別人搶先擊殺了！');
        let bossDefeated = false, bossLootMsg = '';
        if (mon.hp - damage <= 0) {
          bossDefeated = true; goldReward += mon.reward_gold;
          const pool = ['witch_wand','gold_portal','terrain_chest','angel_shield','voucher_1000'];
          const d = pool[Math.floor(Math.random() * pool.length)];
          addItemToInventory(u.id, d, 1);
          bossLootMsg = '🏆 擊殺 ' + mon.icon + mon.name + '！額外獲得 🪙' + mon.reward_gold + ' ＋ ' + ITEM_MAP[d].icon + ITEM_MAP[d].name + '×1！';
          db.prepare('DELETE FROM world_monsters WHERE q = ? AND r = ?').run(sess.target_q, sess.target_r);
          ensureWorldMonsters();
        } else {
          db.prepare('UPDATE world_monsters SET hp = ? WHERE q = ? AND r = ?').run(mon.hp - damage, sess.target_q, sess.target_r);
        }
        const newGold = u.gold + goldReward;
        db.prepare('UPDATE users SET combo = ?, gold = ? WHERE id = ?').run(newCombo, newGold, u.id);
        const allMonsters = db.prepare('SELECT * FROM world_monsters').all();
        return {
          isCorrect: true, correctIdx: qRow.correct_idx, explanation: qRow.explanation, combo: newCombo, gold: newGold, goldReward, damage,
          captured: bossDefeated, bossLootMsg, actionType: 'BOSS', monsters: allMonsters, inventory: getUserInventory(u.id), missionBundle: getMissionBundle(u.id),
          monsterBroadcast: { attackerId: u.id, attackerName: u.username, srcQ: sess.src_q, srcR: sess.src_r, targetQ: sess.target_q, targetR: sess.target_r, monsterName: mon.icon + mon.name, damage, defeated: bossDefeated, monsters: allMonsters }
        };
      }

      const newGold = u.gold + goldReward;
      db.prepare('UPDATE users SET combo = ?, gold = ? WHERE id = ?').run(newCombo, newGold, u.id);
      let captured = false;
      if (sess.action_type === 'ATTACK') {
        const tile = db.prepare('SELECT * FROM hex_tiles WHERE q = ? AND r = ?').get(sess.target_q, sess.target_r);
        if (!tile) throw new Error('目標已不存在');
        if (tile.hp - damage <= 0) { captured = true; db.prepare('UPDATE hex_tiles SET owner_id = ?, hp = 100, max_hp = 100, deco = NULL, shield_until = ? WHERE q = ? AND r = ?').run(u.id, Date.now() + 45000, sess.target_q, sess.target_r); }
        else db.prepare('UPDATE hex_tiles SET hp = ? WHERE q = ? AND r = ?').run(tile.hp - damage, sess.target_q, sess.target_r);
      } else if (sess.action_type === 'RECLAIM') {
        captured = true; incStat(u.id, 'reclaims', 1);
        if (db.prepare('SELECT 1 FROM hex_tiles WHERE q = ? AND r = ?').get(sess.target_q, sess.target_r)) throw new Error('此海域已被搶先填海！');
        db.prepare('INSERT INTO hex_tiles (q, r, terrain, owner_id, is_reclaimed, hp, max_hp, shield_until) VALUES (?, ?, ?, ?, 1, 100, 100, ?)').run(sess.target_q, sess.target_r, sess.reclaim_terrain || 'grass', u.id, Date.now() + 45000);
      } else if (sess.action_type === 'TRAIN') {
        incStat(u.id, 'trains', 1);
        const tile = db.prepare('SELECT hp, max_hp FROM hex_tiles WHERE q = ? AND r = ? AND owner_id = ?').get(sess.target_q, sess.target_r, u.id);
        if (tile) { const nm = Math.min(500, tile.max_hp + 60); db.prepare('UPDATE hex_tiles SET hp = ?, max_hp = ? WHERE q = ? AND r = ?').run(Math.min(nm, tile.hp + 60), nm, sess.target_q, sess.target_r); }
      }

      const updatedTile = getTileWithOwner(sess.target_q, sess.target_r);
      return {
        isCorrect: true, correctIdx: qRow.correct_idx, explanation: qRow.explanation, combo: newCombo, gold: newGold, goldReward, damage, captured,
        actionType: sess.action_type, tile: updatedTile, missionBundle: getMissionBundle(u.id),
        broadcast: { attackerId: u.id, attackerName: u.username, srcQ: sess.src_q, srcR: sess.src_r, actionType: sess.action_type, damage, captured, combo: newCombo, tile: updatedTile, leaderboard: getLeaderboard() }
      };
    });
    if (out.broadcast) io.emit('tile:event', out.broadcast);
    if (out.monsterBroadcast) io.emit('monster:event', out.monsterBroadcast);
    res.json(out);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n🚀 HexQuiz MMO v6（任務簽到＋野生魔物BOSS＋老師題庫CSV後台）已啟動！');
  console.log('👉 請用瀏覽器打開：http://localhost:' + PORT + '\n');
});