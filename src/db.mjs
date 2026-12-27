import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  DATA_DIR, DEFAULT_ROOM_ID, DEFAULT_WORLD_RADIUS, DEFAULT_QUESTIONS,
  ENERGY_REGEN_MS, ITEM_MAP, MISSIONS, MONSTER_TEMPLATES, TEAMS
} from './config.mjs';
import { generateSimplexContinent, getNeighbors, hexDistance } from './hex.mjs';

export const DB_PATH = path.join(DATA_DIR, 'hexquiz.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',
    flag_color TEXT NOT NULL,
    gold INTEGER NOT NULL DEFAULT 300,
    energy INTEGER NOT NULL DEFAULT 120,
    max_energy INTEGER NOT NULL DEFAULT 120,
    energy_updated_at INTEGER NOT NULL,
    last_rest_at INTEGER NOT NULL DEFAULT 0,
    combo INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    host_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    mode TEXT NOT NULL DEFAULT 'endless',
    team_mode TEXT NOT NULL DEFAULT 'ffa',
    team_count INTEGER NOT NULL DEFAULT 4,
    radius INTEGER NOT NULL DEFAULT 14,
    seed INTEGER NOT NULL DEFAULT 20261225,
    category_filter TEXT NOT NULL DEFAULT 'ALL',
    duration_sec INTEGER NOT NULL DEFAULT 0,
    starts_at INTEGER NOT NULL DEFAULT 0,
    ends_at INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    winner_summary TEXT,
    is_public INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS room_members (
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id TEXT,
    home_q INTEGER,
    home_r INTEGER,
    joined_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (room_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS hex_tiles (
    room_id TEXT NOT NULL DEFAULT 'global' REFERENCES rooms(id) ON DELETE CASCADE,
    q INTEGER NOT NULL,
    r INTEGER NOT NULL,
    terrain TEXT NOT NULL DEFAULT 'grass',
    owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    is_home_base INTEGER NOT NULL DEFAULT 0,
    is_bridge INTEGER NOT NULL DEFAULT 0,
    is_reclaimed INTEGER NOT NULL DEFAULT 0,
    hp INTEGER NOT NULL DEFAULT 100,
    max_hp INTEGER NOT NULL DEFAULT 100,
    deco TEXT,
    shield_until INTEGER DEFAULT 0,
    PRIMARY KEY (room_id, q, r)
  );

  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    content TEXT NOT NULL,
    options TEXT NOT NULL,
    correct_idx INTEGER NOT NULL,
    explanation TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS quiz_sessions (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL DEFAULT 'global' REFERENCES rooms(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_q INTEGER NOT NULL,
    target_r INTEGER NOT NULL,
    src_q INTEGER NOT NULL,
    src_r INTEGER NOT NULL,
    action_type TEXT NOT NULL,
    reclaim_terrain TEXT,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'PENDING',
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_answer_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    selected_idx INTEGER NOT NULL,
    is_correct INTEGER NOT NULL,
    answered_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_inventory (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    qty INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, item_id)
  );

  CREATE TABLE IF NOT EXISTS user_buffs (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    buff_type TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, buff_type)
  );

  CREATE TABLE IF NOT EXISTS protected_ocean (
    room_id TEXT NOT NULL DEFAULT 'global' REFERENCES rooms(id) ON DELETE CASCADE,
    q INTEGER NOT NULL,
    r INTEGER NOT NULL,
    owner_name TEXT,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (room_id, q, r)
  );

  CREATE TABLE IF NOT EXISTS user_flags (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    starter_pack_given INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS world_monsters (
    room_id TEXT NOT NULL DEFAULT 'global' REFERENCES rooms(id) ON DELETE CASCADE,
    q INTEGER NOT NULL,
    r INTEGER NOT NULL,
    monster_id TEXT NOT NULL,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    hp INTEGER NOT NULL,
    max_hp INTEGER NOT NULL,
    reward_gold INTEGER NOT NULL,
    PRIMARY KEY (room_id, q, r)
  );

  CREATE TABLE IF NOT EXISTS user_stats (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    correct_answers INTEGER NOT NULL DEFAULT 0,
    reclaims INTEGER NOT NULL DEFAULT 0,
    trains INTEGER NOT NULL DEFAULT 0,
    boss_hits INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS user_claimed_missions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mission_id TEXT NOT NULL,
    claimed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, mission_id)
  );

  CREATE TABLE IF NOT EXISTS user_daily_checkin (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_date TEXT NOT NULL,
    streak INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS battle_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_color TEXT NOT NULL DEFAULT '#ffd452',
    message TEXT NOT NULL,
    target_q INTEGER,
    target_r INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiles_room_owner ON hex_tiles(room_id, owner_id);
  CREATE INDEX IF NOT EXISTS idx_logs_room_created ON battle_logs(room_id, id DESC);
`);

// Safe idempotent schema migrations for existing SQLite databases (e.g. Railway /data/hexquiz.db)
function ensureSchemaMigrations() {
  const userCols = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));
  if (!userCols.has('google_sub')) db.exec('ALTER TABLE users ADD COLUMN google_sub TEXT');
  if (!userCols.has('google_email')) db.exec('ALTER TABLE users ADD COLUMN google_email TEXT');
  if (!userCols.has('google_name')) db.exec('ALTER TABLE users ADD COLUMN google_name TEXT');
  if (!userCols.has('avatar_url')) db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT');
  if (!userCols.has('auth_provider')) db.exec("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local'");
  if (!userCols.has('role_selected')) db.exec('ALTER TABLE users ADD COLUMN role_selected INTEGER NOT NULL DEFAULT 1');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL');

  const tileCols = new Set(db.prepare('PRAGMA table_info(hex_tiles)').all().map(c => c.name));
  if (!tileCols.has('terrain_tier')) db.exec('ALTER TABLE hex_tiles ADD COLUMN terrain_tier INTEGER NOT NULL DEFAULT 0');
  if (!tileCols.has('terrain_stage')) db.exec('ALTER TABLE hex_tiles ADD COLUMN terrain_stage TEXT');

  const statCols = new Set(db.prepare('PRAGMA table_info(user_stats)').all().map(c => c.name));
  if (!statCols.has('evolves')) db.exec('ALTER TABLE user_stats ADD COLUMN evolves INTEGER NOT NULL DEFAULT 0');
}
ensureSchemaMigrations();

export function createUniqueUsername(rawBase) {
  let base = String(rawBase || '領主')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (base.length < 2) base = '領主';
  if (base.length > 12) base = base.slice(0, 12).trim();
  if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(base)) return base;
  for (let i = 0; i < 30; i++) {
    const suffix = String(Math.floor(100 + Math.random() * 900));
    const candidate = base.slice(0, 12) + '#' + suffix;
    if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(candidate)) return candidate;
  }
  return '領主#' + crypto.randomBytes(2).toString('hex').toUpperCase();
}

export function runTx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const res = fn();
    db.exec('COMMIT');
    return res;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
}

export function verifyPassword(pw, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), crypto.scryptSync(pw, salt, 32));
}

export function computeEnergy(u) {
  return Math.min(u.max_energy, u.energy + Math.max(0, Math.floor((Date.now() - u.energy_updated_at) / ENERGY_REGEN_MS)));
}

export function getTaiwanDateStr() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) code += chars[bytes[i] % chars.length];
    if (!db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(code)) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export function seedQuestionsIfEmpty() {
  if (db.prepare('SELECT COUNT(*) AS c FROM questions').get().c === 0) {
    const insQ = db.prepare('INSERT INTO questions (category, content, options, correct_idx, explanation) VALUES (?, ?, ?, ?, ?)');
    runTx(() => DEFAULT_QUESTIONS.forEach(q => insQ.run(q[0], q[1], JSON.stringify(q[2]), q[3], q[4])));
  }
}

export function populateRoomTerrain(roomId, seed, radius) {
  const tiles = generateSimplexContinent(seed, radius);
  const insT = db.prepare('INSERT INTO hex_tiles (room_id, q, r, terrain, is_bridge) VALUES (?, ?, ?, ?, ?)');
  tiles.forEach(t => insT.run(roomId, t.q, t.r, t.terrain, t.is_bridge));
}

export function ensureWorldMonsters(roomId) {
  const room = db.prepare('SELECT radius FROM rooms WHERE id = ?').get(roomId);
  if (!room) return;
  const targetCount = room.radius <= 9 ? 2 : (room.radius <= 11 ? 3 : 4);
  const need = Math.max(0, targetCount - db.prepare('SELECT COUNT(*) AS c FROM world_monsters WHERE room_id = ?').get(roomId).c);
  for (let i = 0; i < need; i++) {
    const spot = db.prepare(`
      SELECT q, r FROM hex_tiles
      WHERE room_id = ? AND owner_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM world_monsters m WHERE m.room_id = hex_tiles.room_id AND m.q = hex_tiles.q AND m.r = hex_tiles.r)
      ORDER BY RANDOM() LIMIT 1
    `).get(roomId);
    if (!spot) break;
    const tmpl = MONSTER_TEMPLATES[Math.floor(Math.random() * MONSTER_TEMPLATES.length)];
    db.prepare('INSERT INTO world_monsters (room_id, q, r, monster_id, name, icon, hp, max_hp, reward_gold) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(roomId, spot.q, spot.r, tmpl.id, tmpl.name, tmpl.icon, tmpl.max_hp, tmpl.max_hp, tmpl.reward_gold);
  }
}

export function ensureDefaultRoom() {
  const existing = db.prepare('SELECT id FROM rooms WHERE id = ?').get(DEFAULT_ROOM_ID);
  if (!existing) {
    runTx(() => {
      db.prepare(`
        INSERT INTO rooms (id, name, mode, team_mode, team_count, radius, seed, category_filter, duration_sec, status, is_public, created_at)
        VALUES (?, ?, 'endless', 'ffa', 4, ?, 20261225, 'ALL', 0, 'active', 1, ?)
      `).run(DEFAULT_ROOM_ID, '🌍 公共群島大廳', DEFAULT_WORLD_RADIUS, Date.now());
      populateRoomTerrain(DEFAULT_ROOM_ID, 20261225, DEFAULT_WORLD_RADIUS);
      ensureWorldMonsters(DEFAULT_ROOM_ID);
    });
  } else {
    ensureWorldMonsters(DEFAULT_ROOM_ID);
  }
}

export function addBattleLog(roomId, eventType, actorName, actorColor, message, targetQ = null, targetR = null) {
  const now = Date.now();
  const info = db.prepare(`
    INSERT INTO battle_logs (room_id, event_type, actor_name, actor_color, message, target_q, target_r, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(roomId, eventType, actorName, actorColor || '#ffd452', message, targetQ, targetR, now);

  // Keep latest 60 logs per room
  db.prepare(`
    DELETE FROM battle_logs
    WHERE room_id = ? AND id NOT IN (SELECT id FROM battle_logs WHERE room_id = ? ORDER BY id DESC LIMIT 60)
  `).run(roomId, roomId);

  return {
    id: Number(info.lastInsertRowid),
    room_id: roomId,
    event_type: eventType,
    actor_name: actorName,
    actor_color: actorColor || '#ffd452',
    message,
    target_q: targetQ,
    target_r: targetR,
    created_at: now
  };
}

export function getRecentBattleLogs(roomId, limit = 30) {
  return db.prepare('SELECT * FROM battle_logs WHERE room_id = ? ORDER BY id DESC LIMIT ?').all(roomId, limit).reverse();
}

export function getTileWithOwner(roomId, q, r) {
  const row = db.prepare(`
    SELECT t.*, u.username AS owner_name, u.flag_color AS user_flag_color, rm.team_id AS owner_team
    FROM hex_tiles t
    LEFT JOIN users u ON u.id = t.owner_id
    LEFT JOIN room_members rm ON rm.room_id = t.room_id AND rm.user_id = t.owner_id
    WHERE t.room_id = ? AND t.q = ? AND t.r = ?
  `).get(roomId, q, r);
  if (!row) return null;
  const team = row.owner_team ? TEAMS[row.owner_team] : null;
  return {
    ...row,
    owner_color: team ? team.color : (row.user_flag_color || '#37474f')
  };
}

export function getRoomTiles(roomId) {
  const rows = db.prepare(`
    SELECT t.*, u.username AS owner_name, u.flag_color AS user_flag_color, rm.team_id AS owner_team
    FROM hex_tiles t
    LEFT JOIN users u ON u.id = t.owner_id
    LEFT JOIN room_members rm ON rm.room_id = t.room_id AND rm.user_id = t.owner_id
    WHERE t.room_id = ?
  `).all(roomId);
  return rows.map(row => {
    const team = row.owner_team ? TEAMS[row.owner_team] : null;
    return {
      ...row,
      owner_color: team ? team.color : (row.user_flag_color || '#37474f')
    };
  });
}

export function getLeaderboard(roomId) {
  const room = db.prepare('SELECT team_mode FROM rooms WHERE id = ?').get(roomId);
  const players = db.prepare(`
    SELECT u.id, u.username, u.flag_color, rm.team_id, COUNT(t.q) AS land_count
    FROM hex_tiles t
    JOIN users u ON u.id = t.owner_id
    LEFT JOIN room_members rm ON rm.room_id = t.room_id AND rm.user_id = u.id
    WHERE t.room_id = ?
    GROUP BY u.id
    ORDER BY land_count DESC, u.id ASC
    LIMIT 20
  `).all(roomId).map(r => {
    const team = r.team_id ? TEAMS[r.team_id] : null;
    return {
      ...r,
      flag_color: team ? team.color : r.flag_color,
      team_name: team ? team.name : null,
      team_icon: team ? team.icon : null
    };
  });

  let teams = [];
  if (room && room.team_mode === 'teams') {
    const rawTeams = db.prepare(`
      SELECT rm.team_id, COUNT(t.q) AS land_count, COUNT(DISTINCT rm.user_id) AS member_count
      FROM room_members rm
      LEFT JOIN hex_tiles t ON t.room_id = rm.room_id AND t.owner_id = rm.user_id
      WHERE rm.room_id = ? AND rm.team_id IS NOT NULL
      GROUP BY rm.team_id
      ORDER BY land_count DESC
    `).all(roomId);
    teams = rawTeams
      .filter(rt => TEAMS[rt.team_id])
      .map(rt => ({
        team_id: rt.team_id,
        name: TEAMS[rt.team_id].name,
        icon: TEAMS[rt.team_id].icon,
        color: TEAMS[rt.team_id].color,
        land_count: rt.land_count,
        member_count: rt.member_count
      }));
  }

  return { players, teams };
}

export function getCategories() {
  return db.prepare('SELECT DISTINCT category FROM questions ORDER BY category').all().map(r => r.category);
}

export function addItemToInventory(userId, itemId, delta) {
  db.prepare('INSERT INTO user_inventory (user_id, item_id, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, item_id) DO UPDATE SET qty = qty + excluded.qty')
    .run(userId, itemId, delta);
}

export function getUserInventory(userId) {
  return Object.fromEntries(db.prepare('SELECT item_id, qty FROM user_inventory WHERE user_id = ? AND qty > 0').all(userId).map(r => [r.item_id, r.qty]));
}

export function getActiveBuffs(userId) {
  return Object.fromEntries(db.prepare('SELECT buff_type, expires_at FROM user_buffs WHERE user_id = ? AND expires_at > ?').all(userId, Date.now()).map(r => [r.buff_type, r.expires_at]));
}

export function incStat(userId, field, delta = 1) {
  db.prepare('INSERT OR IGNORE INTO user_stats (user_id) VALUES (?)').run(userId);
  db.prepare('UPDATE user_stats SET ' + field + ' = ' + field + ' + ? WHERE user_id = ?').run(delta, userId);
}

export function getMissionBundle(userId, roomId = DEFAULT_ROOM_ID) {
  db.prepare('INSERT OR IGNORE INTO user_stats (user_id) VALUES (?)').run(userId);
  const st = db.prepare('SELECT * FROM user_stats WHERE user_id = ?').get(userId);
  const landCount = db.prepare('SELECT COUNT(*) AS c FROM hex_tiles WHERE room_id = ? AND owner_id = ?').get(roomId, userId).c;
  const claimedSet = new Set(db.prepare('SELECT mission_id FROM user_claimed_missions WHERE user_id = ?').all(userId).map(r => r.mission_id));
  const statsMap = { ...st, land_count: landCount };
  const missions = MISSIONS.map(m => {
    const progress = Math.min(m.target, statsMap[m.stat] || 0);
    const claimed = claimedSet.has(m.id);
    const rItem = ITEM_MAP[m.rewardItem];
    return {
      ...m,
      progress,
      claimed,
      canClaim: !claimed && progress >= m.target,
      rewardItemName: rItem ? (rItem.icon + rItem.name + '×' + m.rewardQty) : ''
    };
  });
  const today = getTaiwanDateStr();
  const dc = db.prepare('SELECT * FROM user_daily_checkin WHERE user_id = ?').get(userId);
  return {
    missions,
    claimableCount: missions.filter(m => m.canClaim).length,
    daily: { checkedInToday: dc ? dc.last_date === today : false, streak: dc ? dc.streak : 0, today }
  };
}

export function ensureStarterPack(userId) {
  const flag = db.prepare('SELECT starter_pack_given FROM user_flags WHERE user_id = ?').get(userId);
  if (flag && flag.starter_pack_given) return;
  runTx(() => {
    [
      ['green_potion', 2], ['bomb', 2], ['water_gun', 2], ['soil_nutrient', 3],
      ['train_card', 1], ['gold_shield', 2], ['driftwood', 2], ['land_ticket', 1],
      ['terrain_chest', 2], ['red_envelope', 1], ['berserk_axe', 1],
      ['card_evolve_scroll', 1], ['card_sakura', 1]
    ].forEach(([id, q]) => addItemToInventory(userId, id, q));
    db.prepare('INSERT OR REPLACE INTO user_flags (user_id, starter_pack_given) VALUES (?, 1)').run(userId);
  });
}

export function pickBalancedTeam(roomId, teamCount = 4, preferredTeam = null) {
  const validIds = Object.keys(TEAMS).slice(0, Math.max(2, Math.min(4, teamCount)));
  if (preferredTeam && validIds.includes(preferredTeam)) return preferredTeam;
  const counts = Object.fromEntries(validIds.map(id => [id, 0]));
  const rows = db.prepare('SELECT team_id, COUNT(*) AS c FROM room_members WHERE room_id = ? AND team_id IS NOT NULL GROUP BY team_id').all(roomId);
  rows.forEach(r => { if (counts[r.team_id] !== undefined) counts[r.team_id] = r.c; });
  validIds.sort((a, b) => counts[a] - counts[b]);
  return validIds[0];
}

export function ensureMemberInRoom(roomId, userId, preferredTeam = null) {
  const existing = db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId);
  if (existing) {
    // Verify player still has at least 1 tile; if wiped out completely, respawn a small 3-hex camp!
    const tileCount = db.prepare('SELECT COUNT(*) AS c FROM hex_tiles WHERE room_id = ? AND owner_id = ?').get(roomId, userId).c;
    if (tileCount > 0) return { member: existing, spawnedTiles: null };
  }

  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!room) throw new Error('找不到該房間');

  const teamId = room.team_mode === 'teams'
    ? (existing?.team_id || pickBalancedTeam(roomId, room.team_count, preferredTeam))
    : null;

  const allNeutral = db.prepare(`
    SELECT q, r FROM hex_tiles
    WHERE room_id = ? AND owner_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM world_monsters m WHERE m.room_id = hex_tiles.room_id AND m.q = hex_tiles.q AND m.r = hex_tiles.r)
  `).all(roomId);
  const allOwned = db.prepare('SELECT q, r FROM hex_tiles WHERE room_id = ? AND owner_id IS NOT NULL').all(roomId);

  for (let i = allNeutral.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allNeutral[i], allNeutral[j]] = [allNeutral[j], allNeutral[i]];
  }

  let center = allNeutral.find(c => allOwned.every(o => hexDistance(c, o) >= 3))
    || allNeutral.find(c => allOwned.every(o => hexDistance(c, o) >= 2))
    || allNeutral[0];
  if (!center) throw new Error('此房間大陸已客滿，請建立新房間或加入其他戰場！');

  const shieldUntil = Date.now() + 3 * 60000;
  const seven = [{ q: center.q, r: center.r }, ...getNeighbors(center.q, center.r)];

  db.prepare(`
    INSERT INTO room_members (room_id, user_id, team_id, home_q, home_r, joined_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(room_id, user_id) DO UPDATE SET home_q = excluded.home_q, home_r = excluded.home_r, team_id = COALESCE(room_members.team_id, excluded.team_id)
  `).run(roomId, userId, teamId, center.q, center.r, Date.now());

  const upsert = db.prepare(`
    INSERT INTO hex_tiles (room_id, q, r, terrain, owner_id, is_home_base, hp, max_hp, deco, shield_until)
    VALUES (?, ?, ?, 'grass', ?, ?, ?, ?, ?, ?)
    ON CONFLICT(room_id, q, r) DO UPDATE SET
      owner_id = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.owner_id ELSE hex_tiles.owner_id END,
      is_home_base = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.is_home_base ELSE hex_tiles.is_home_base END,
      hp = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.hp ELSE hex_tiles.hp END,
      max_hp = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.max_hp ELSE hex_tiles.max_hp END,
      deco = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.deco ELSE hex_tiles.deco END,
      shield_until = CASE WHEN hex_tiles.owner_id IS NULL THEN excluded.shield_until ELSE hex_tiles.shield_until END
  `);

  seven.forEach((pos, idx) => {
    db.prepare('DELETE FROM world_monsters WHERE room_id = ? AND q = ? AND r = ?').run(roomId, pos.q, pos.r);
    upsert.run(
      roomId, pos.q, pos.r, userId,
      idx === 0 ? 1 : 0,
      idx === 0 ? 300 : 120,
      idx === 0 ? 300 : 120,
      idx === 0 ? 'castle' : (idx === 1 ? 'sheep' : null),
      shieldUntil
    );
  });

  const member = db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId);
  return { member, spawnedTiles: seven.map(p => getTileWithOwner(roomId, p.q, p.r)).filter(Boolean) };
}

export function isFriendlyOwner(roomId, userId, tileOwnerId) {
  if (!tileOwnerId) return false;
  if (Number(tileOwnerId) === Number(userId)) return true;
  const room = db.prepare('SELECT team_mode FROM rooms WHERE id = ?').get(roomId);
  if (!room || room.team_mode !== 'teams') return false;
  const m1 = db.prepare('SELECT team_id FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId);
  const m2 = db.prepare('SELECT team_id FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, tileOwnerId);
  return Boolean(m1 && m2 && m1.team_id && m1.team_id === m2.team_id);
}

export function findFriendlyNeighbor(roomId, userId, q, r) {
  const room = db.prepare('SELECT team_mode FROM rooms WHERE id = ?').get(roomId);
  const myTeam = room?.team_mode === 'teams'
    ? db.prepare('SELECT team_id FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId)?.team_id
    : null;

  for (const n of getNeighbors(q, r)) {
    const nt = db.prepare(`
      SELECT t.owner_id, rm.team_id
      FROM hex_tiles t
      LEFT JOIN room_members rm ON rm.room_id = t.room_id AND rm.user_id = t.owner_id
      WHERE t.room_id = ? AND t.q = ? AND t.r = ?
    `).get(roomId, n.q, n.r);
    if (!nt || !nt.owner_id) continue;
    if (Number(nt.owner_id) === Number(userId)) return n;
    if (myTeam && nt.team_id === myTeam) return n;
  }
  return null;
}

export function parseCsvLine(line) {
  const res = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      res.push(cur.trim()); cur = '';
    } else cur += ch;
  }
  res.push(cur.trim());
  return res;
}

seedQuestionsIfEmpty();
ensureDefaultRoom();
