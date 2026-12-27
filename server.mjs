import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer } from 'socket.io';
import { OAuth2Client } from 'google-auth-library';
import {
  PORT, JWT_SECRET, TEACHER_CODE, STRICT_TEACHER_CODE, SUPABASE_URL, SUPABASE_ANON_KEY, GOOGLE_CLIENT_ID, BASE_ENERGY_COST,
  REST_COOLDOWN_MS, REST_ENERGY_GAIN, DEFAULT_ROOM_ID,
  VALID_TERRAINS, FLAG_PALETTE, TEAMS, ITEM_CATALOG, ITEM_MAP, MISSIONS,
  TERRAIN_EVOLUTIONS, getTerrainStageInfo
} from './src/config.mjs';
import { hexDistance } from './src/hex.mjs';
import {
  db, DB_PATH, runTx, hashPassword, verifyPassword, computeEnergy, getTaiwanDateStr,
  generateRoomCode, populateRoomTerrain, ensureWorldMonsters, addBattleLog,
  getRecentBattleLogs, getTileWithOwner, getRoomTiles, getLeaderboard,
  getCategories, addItemToInventory, getUserInventory, getActiveBuffs,
  incStat, getMissionBundle, ensureStarterPack, ensureMemberInRoom,
  isFriendlyOwner, findFriendlyNeighbor, parseCsvLine, createUniqueUsername
} from './src/db.mjs';

const googleOAuthClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

async function verifyExternalGoogleAuth({ accessToken, idToken }) {
  // Primary path (identical to 魚堡 / goldeeeefish): verify Supabase Auth access_token
  const sbToken = String(accessToken || '').trim();
  if (sbToken && SUPABASE_URL && SUPABASE_ANON_KEY) {
    const resp = await fetch(SUPABASE_URL + '/auth/v1/user', {
      headers: {
        Authorization: 'Bearer ' + sbToken,
        apikey: SUPABASE_ANON_KEY
      }
    });
    if (!resp.ok) {
      throw new Error('Google 登入憑證無效或已過期，請重新登入');
    }
    const data = await resp.json();
    if (!data || !data.id) throw new Error('無法取得 Google 帳號資料');
    const meta = data.user_metadata || {};
    const googleIdentity = Array.isArray(data.identities)
      ? data.identities.find(i => i.provider === 'google')
      : null;
    const sub = googleIdentity?.id
      ? ('sb:' + data.id)
      : ('sb:' + data.id);
    return {
      sub,
      email: data.email ? String(data.email) : (meta.email ? String(meta.email) : null),
      name: String(meta.full_name || meta.name || (data.email ? data.email.split('@')[0] : 'Google領主')),
      picture: meta.avatar_url ? String(meta.avatar_url) : (meta.picture ? String(meta.picture) : null)
    };
  }

  // Optional fallback: direct Google Identity Services ID token
  const tokenStr = String(idToken || '').trim();
  if (tokenStr && GOOGLE_CLIENT_ID && googleOAuthClient) {
    const ticket = await googleOAuthClient.verifyIdToken({
      idToken: tokenStr,
      audience: GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub) throw new Error('Google 憑證驗證失敗');
    return {
      sub: String(payload.sub),
      email: payload.email ? String(payload.email) : null,
      name: payload.name ? String(payload.name) : (payload.given_name ? String(payload.given_name) : 'Google領主'),
      picture: payload.picture ? String(payload.picture) : null
    };
  }

  throw new Error('缺少 Google 登入憑證');
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  pingInterval: 20000,
  pingTimeout: 25000
});

// Track per-room socket counts
const socketRoomMap = new Map();
function getRoomOnlineCount(roomId) {
  const roomSet = io.sockets.adapter.rooms.get('room:' + roomId);
  return roomSet ? roomSet.size : 0;
}
function broadcastRoomOnline(roomId) {
  io.to('room:' + roomId).emit('online:count', {
    roomId,
    roomOnline: getRoomOnlineCount(roomId),
    totalOnline: io.engine.clientsCount
  });
}

io.on('connection', (socket) => {
  const initialRoom = DEFAULT_ROOM_ID;
  socket.join('room:' + initialRoom);
  socketRoomMap.set(socket.id, initialRoom);
  broadcastRoomOnline(initialRoom);

  socket.on('room:subscribe', (rawRoomId) => {
    const nextRoom = normalizeRoomId(rawRoomId);
    const exists = db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(nextRoom);
    if (!exists) return;
    const prevRoom = socketRoomMap.get(socket.id);
    if (prevRoom && prevRoom !== nextRoom) {
      socket.leave('room:' + prevRoom);
      socketRoomMap.set(socket.id, nextRoom);
      broadcastRoomOnline(prevRoom);
    }
    socket.join('room:' + nextRoom);
    socketRoomMap.set(socket.id, nextRoom);
    broadcastRoomOnline(nextRoom);
  });

  socket.on('disconnect', () => {
    const prevRoom = socketRoomMap.get(socket.id);
    socketRoomMap.delete(socket.id);
    if (prevRoom) {
      setImmediate(() => broadcastRoomOnline(prevRoom));
    }
  });
});

function normalizeRoomId(raw) {
  const s = String(raw || DEFAULT_ROOM_ID).trim();
  if (!s || s.toLowerCase() === 'global') return DEFAULT_ROOM_ID;
  return s.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || DEFAULT_ROOM_ID;
}

function getRoomOrThrow(rawRoomId) {
  const roomId = normalizeRoomId(rawRoomId);
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!room) throw new Error('找不到房間代碼「' + roomId + '」');
  return room;
}

function getUserPayload(u, roomId = DEFAULT_ROOM_ID) {
  const member = db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, u.id);
  const team = member?.team_id ? TEAMS[member.team_id] : null;
  const restLeft = Math.max(0, (u.last_rest_at || 0) + REST_COOLDOWN_MS - Date.now());
  return {
    id: u.id,
    username: u.username,
    role: u.role || 'student',
    flag_color: team ? team.color : u.flag_color,
    personal_color: u.flag_color,
    team_id: member?.team_id || null,
    team_name: team ? team.name : null,
    team_icon: team ? team.icon : null,
    gold: u.gold,
    energy: computeEnergy(u),
    max_energy: u.max_energy,
    restCooldownLeftMs: restLeft,
    combo: u.combo,
    home_q: member?.home_q ?? 0,
    home_r: member?.home_r ?? 0,
    google_bound: Boolean(u.google_sub),
    google_email: u.google_email || null,
    google_name: u.google_name || null,
    avatar_url: u.avatar_url || null,
    auth_provider: u.auth_provider || 'local',
    has_password: Boolean(u.password_hash && u.password_hash.includes(':')),
    role_selected: u.role_selected === 0 ? false : true
  };
}

function formatRoomDTO(room) {
  const memberCount = db.prepare('SELECT COUNT(*) AS c FROM room_members WHERE room_id = ?').get(room.id).c;
  const host = room.host_user_id
    ? db.prepare('SELECT username FROM users WHERE id = ?').get(room.host_user_id)?.username || null
    : null;
  return {
    id: room.id,
    name: room.name,
    host_user_id: room.host_user_id,
    host_name: host,
    mode: room.mode,
    team_mode: room.team_mode,
    team_count: room.team_count,
    radius: room.radius,
    category_filter: room.category_filter,
    duration_sec: room.duration_sec,
    starts_at: room.starts_at,
    ends_at: room.ends_at,
    status: room.status,
    winner_summary: room.winner_summary ? JSON.parse(room.winner_summary) : null,
    is_public: !!room.is_public,
    member_count: memberCount,
    online_count: getRoomOnlineCount(room.id)
  };
}

function finalizeTimedRoom(room) {
  const lb = getLeaderboard(room.id);
  const winnerSummary = {
    endedAt: Date.now(),
    teamMode: room.team_mode,
    topTeams: lb.teams.slice(0, 4),
    topPlayers: lb.players.slice(0, 10),
    championName: room.team_mode === 'teams'
      ? (lb.teams[0] ? (lb.teams[0].icon + ' ' + lb.teams[0].name) : '無')
      : (lb.players[0] ? lb.players[0].username : '無'),
    championColor: room.team_mode === 'teams'
      ? (lb.teams[0]?.color || '#ffd452')
      : (lb.players[0]?.flag_color || '#ffd452'),
    championLands: room.team_mode === 'teams'
      ? (lb.teams[0]?.land_count || 0)
      : (lb.players[0]?.land_count || 0)
  };
  db.prepare('UPDATE rooms SET status = ?, winner_summary = ? WHERE id = ?')
    .run('ended', JSON.stringify(winnerSummary), room.id);
  const log = addBattleLog(
    room.id, 'system', '系統裁判', '#ffd452',
    '🏁 比賽結束！冠軍為「' + winnerSummary.championName + '」（' + winnerSummary.championLands + ' 格領地）！'
  );
  io.to('room:' + room.id).emit('battle:log', log);
  io.to('room:' + room.id).emit('room:ended', { roomId: room.id, winnerSummary });
  return winnerSummary;
}

// Check timed rooms every second
setInterval(() => {
  try {
    const expired = db.prepare(`
      SELECT * FROM rooms
      WHERE mode = 'timed' AND status = 'active' AND ends_at > 0 AND ends_at <= ?
    `).all(Date.now());
    for (const room of expired) {
      runTx(() => finalizeTimedRoom(room));
    }
  } catch (err) {
    console.error('[TimerTick]', err.message);
  }
}, 1000);

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: '請先登入' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const u = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(decoded.id);
    if (!u) return res.status(401).json({ error: '帳號不存在，請重新登入' });
    req.user = u;
    next();
  } catch {
    res.status(401).json({ error: '登入已過期，請重新登入' });
  }
}

function requireTeacher(req, res, next) {
  if (!req.user || req.user.role !== 'teacher') {
    return res.status(403).json({ error: '此功能僅限「教師帳號」操作，請先驗證教師代碼！' });
  }
  next();
}

// Simple chat cooldown map (userId -> timestamp)
const chatCooldownMap = new Map();

// --- Health Check ---
app.get('/health', (req, res) => {
  const roomCount = db.prepare('SELECT COUNT(*) AS c FROM rooms').get().c;
  res.json({
    status: 'ok',
    uptimeSec: Math.round(process.uptime()),
    rooms: roomCount,
    onlineCount: io.engine.clientsCount
  });
});

// --- Auth ---
app.get('/api/auth/config', (req, res) => {
  const googleMode = GOOGLE_CLIENT_ID ? 'gsi' : (SUPABASE_URL && SUPABASE_ANON_KEY ? 'supabase' : 'none');
  res.json({
    googleEnabled: googleMode !== 'none',
    googleMode,
    googleClientId: GOOGLE_CLIENT_ID || null,
    supabaseUrl: SUPABASE_URL || null,
    supabaseAnonKey: SUPABASE_ANON_KEY || null,
    strictTeacherCode: STRICT_TEACHER_CODE
  });
});

app.post('/api/auth/register', (req, res) => {
  try {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const teacherCode = String(req.body.teacherCode || '').trim();
    const requestedRole = req.body.role === 'teacher' ? 'teacher' : 'student';
    const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);

    if (username.length < 2 || username.length > 16 || password.length < 3) {
      return res.status(400).json({ error: '暱稱需 2~16 字，密碼至少 3 碼' });
    }
    if (/[<>]/.test(username)) {
      return res.status(400).json({ error: '暱稱不可包含 < 或 > 符號' });
    }
    let role = 'student';
    if (requestedRole === 'teacher' || teacherCode) {
      if (STRICT_TEACHER_CODE && teacherCode !== TEACHER_CODE) {
        return res.status(403).json({ error: '教師驗證碼不正確！' });
      }
      if (teacherCode && teacherCode !== TEACHER_CODE) {
        return res.status(403).json({ error: '教師驗證碼不正確！' });
      }
      role = 'teacher';
    }

    const targetRoom = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomId) ? roomId : DEFAULT_ROOM_ID;
    const flagColor = FLAG_PALETTE[db.prepare('SELECT COUNT(*) AS c FROM users').get().c % FLAG_PALETTE.length];

    const result = runTx(() => {
      const info = db.prepare(`
        INSERT INTO users (username, password_hash, role, role_selected, flag_color, energy_updated_at, created_at)
        VALUES (?, ?, ?, 1, ?, ?, ?)
      `).run(username, hashPassword(password), role, flagColor, Date.now(), Date.now());
      const userId = Number(info.lastInsertRowid);
      const { member, spawnedTiles } = ensureMemberInRoom(targetRoom, userId);
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      const log = addBattleLog(
        targetRoom, 'spawn', user.username,
        member.team_id ? TEAMS[member.team_id].color : user.flag_color,
        (role === 'teacher' ? '👩‍🏫 教師領主「' : '🏰 新領主「') + user.username + '」建立了 7 格王國！',
        member.home_q, member.home_r
      );
      return { user, member, spawnedTiles, log };
    });

    ensureStarterPack(result.user.id);
    const token = jwt.sign({ id: result.user.id, username: result.user.username }, JWT_SECRET, { expiresIn: '7d' });
    if (result.spawnedTiles) {
      io.to('room:' + targetRoom).emit('tiles:spawn', {
        roomId: targetRoom,
        username: result.user.username,
        tiles: result.spawnedTiles,
        leaderboard: getLeaderboard(targetRoom)
      });
    }
    io.to('room:' + targetRoom).emit('battle:log', result.log);
    res.json({ token, roomId: targetRoom, user: getUserPayload(result.user, targetRoom) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: '此領主名稱已被註冊' });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
  const targetRoom = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomId) ? roomId : DEFAULT_ROOM_ID;
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.body.username || '').trim());
  if (!u) return res.status(401).json({ error: '帳號或密碼錯誤' });
  if (!u.password_hash || !u.password_hash.includes(':')) {
    return res.status(401).json({ error: '此帳號目前僅使用 Google 登入，請點選下方「使用 Google 帳號登入」按鈕！' });
  }
  if (!verifyPassword(String(req.body.password || ''), u.password_hash)) {
    return res.status(401).json({ error: '帳號或密碼錯誤' });
  }
  ensureStarterPack(u.id);
  const spawnOut = runTx(() => ensureMemberInRoom(targetRoom, u.id));
  if (spawnOut.spawnedTiles) {
    io.to('room:' + targetRoom).emit('tiles:spawn', {
      roomId: targetRoom,
      username: u.username,
      tiles: spawnOut.spawnedTiles,
      leaderboard: getLeaderboard(targetRoom)
    });
  }
  const token = jwt.sign({ id: u.id, username: u.username }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, roomId: targetRoom, user: getUserPayload(u, targetRoom) });
});

app.post('/api/auth/google', async (req, res) => {
  try {
    const profile = await verifyExternalGoogleAuth({ accessToken: req.body.accessToken, idToken: req.body.idToken });
    const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
    const targetRoom = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomId) ? roomId : DEFAULT_ROOM_ID;
    const teacherCode = String(req.body.teacherCode || '').trim();

    let existing = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(profile.sub);
    if (existing) {
      db.prepare('UPDATE users SET google_email = ?, google_name = ?, avatar_url = ? WHERE id = ?')
        .run(profile.email, profile.name, profile.picture, existing.id);
      if (teacherCode && teacherCode === TEACHER_CODE && existing.role !== 'teacher') {
        db.prepare('UPDATE users SET role = ? WHERE id = ?').run('teacher', existing.id);
      }
      existing = db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id);
      ensureStarterPack(existing.id);
      const spawnOut = runTx(() => ensureMemberInRoom(targetRoom, existing.id));
      if (spawnOut.spawnedTiles) {
        io.to('room:' + targetRoom).emit('tiles:spawn', {
          roomId: targetRoom,
          username: existing.username,
          tiles: spawnOut.spawnedTiles,
          leaderboard: getLeaderboard(targetRoom)
        });
      }
      const token = jwt.sign({ id: existing.id, username: existing.username }, JWT_SECRET, { expiresIn: '7d' });
      return res.json({ token, roomId: targetRoom, isNew: false, user: getUserPayload(existing, targetRoom) });
    }

    let role = 'student';
    if (teacherCode) {
      if (teacherCode !== TEACHER_CODE) return res.status(403).json({ error: '教師驗證碼不正確！' });
      role = 'teacher';
    }
    const desiredName = String(req.body.username || '').trim() || profile.name || (profile.email ? profile.email.split('@')[0] : '領主');
    const flagColor = FLAG_PALETTE[db.prepare('SELECT COUNT(*) AS c FROM users').get().c % FLAG_PALETTE.length];

    const result = runTx(() => {
      const uniqueUsername = createUniqueUsername(desiredName);
      const info = db.prepare(`
        INSERT INTO users (username, password_hash, role, role_selected, flag_color, energy_updated_at, created_at, google_sub, google_email, google_name, avatar_url, auth_provider)
        VALUES (?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'google')
      `).run(uniqueUsername, role, teacherCode ? 1 : 0, flagColor, Date.now(), Date.now(), profile.sub, profile.email, profile.name, profile.picture);
      const userId = Number(info.lastInsertRowid);
      const { member, spawnedTiles } = ensureMemberInRoom(targetRoom, userId);
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      const log = addBattleLog(
        targetRoom, 'spawn', user.username,
        member.team_id ? TEAMS[member.team_id].color : user.flag_color,
        (role === 'teacher' ? '👩‍🏫 教師領主「' : '🏰 新領主「') + user.username + '」透過 Google 帳號建立了 7 格王國！',
        member.home_q, member.home_r
      );
      return { user, spawnedTiles, log };
    });

    ensureStarterPack(result.user.id);
    const token = jwt.sign({ id: result.user.id, username: result.user.username }, JWT_SECRET, { expiresIn: '7d' });
    if (result.spawnedTiles) {
      io.to('room:' + targetRoom).emit('tiles:spawn', {
        roomId: targetRoom,
        username: result.user.username,
        tiles: result.spawnedTiles,
        leaderboard: getLeaderboard(targetRoom)
      });
    }
    io.to('room:' + targetRoom).emit('battle:log', result.log);
    res.json({ token, roomId: targetRoom, isNew: true, user: getUserPayload(result.user, targetRoom) });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Google 登入驗證失敗' });
  }
});

app.post('/api/auth/bind-google', auth, async (req, res) => {
  try {
    const profile = await verifyExternalGoogleAuth({ accessToken: req.body.accessToken, idToken: req.body.idToken });
    const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
    const owner = db.prepare('SELECT id, username FROM users WHERE google_sub = ?').get(profile.sub);
    if (owner && Number(owner.id) !== Number(req.user.id)) {
      return res.status(409).json({ error: '此 Google 帳號已綁定至其他領主（「' + owner.username + '」），無法重複綁定！' });
    }
    const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const nextProvider = (cur.password_hash && cur.password_hash.includes(':')) ? 'both' : 'google';
    db.prepare(`
      UPDATE users
      SET google_sub = ?, google_email = ?, google_name = ?, avatar_url = ?, auth_provider = ?
      WHERE id = ?
    `).run(profile.sub, profile.email, profile.name, profile.picture, nextProvider, req.user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({
      ok: true,
      user: getUserPayload(updated, roomId),
      message: '✅ 已成功綁定 Google 帳號（' + (profile.email || profile.name) + '）！下次可直接一鍵登入！'
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Google 綁定失敗' });
  }
});

app.post('/api/auth/unbind-google', auth, (req, res) => {
  try {
    const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
    const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!cur.google_sub) return res.status(400).json({ error: '目前尚未綁定 Google 帳號' });
    if (!cur.password_hash || !cur.password_hash.includes(':')) {
      return res.status(400).json({ error: '為避免帳號遺失，請先設定一組本地密碼後再解除 Google 綁定！' });
    }
    db.prepare(`
      UPDATE users
      SET google_sub = NULL, google_email = NULL, google_name = NULL, avatar_url = NULL, auth_provider = 'local'
      WHERE id = ?
    `).run(req.user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ ok: true, user: getUserPayload(updated, roomId), message: '已解除 Google 帳號綁定。' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/set-password', auth, (req, res) => {
  try {
    const newPassword = String(req.body.password || '');
    const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
    if (newPassword.length < 3) return res.status(400).json({ error: '密碼長度至少需要 3 碼' });
    const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const nextProvider = cur.google_sub ? 'both' : 'local';
    db.prepare('UPDATE users SET password_hash = ?, auth_provider = ? WHERE id = ?')
      .run(hashPassword(newPassword), nextProvider, req.user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ ok: true, user: getUserPayload(updated, roomId), message: '🔐 本地密碼已設定完成！' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/complete-onboarding', auth, (req, res) => {
  try {
    const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
    const chosenRole = req.body.role === 'teacher' ? 'teacher' : 'student';
    const teacherCode = String(req.body.teacherCode || '').trim();
    const desiredName = String(req.body.username || '').trim();

    if (chosenRole === 'teacher') {
      if (STRICT_TEACHER_CODE && teacherCode !== TEACHER_CODE) {
        return res.status(403).json({ error: '此伺服器需輸入正確的教師驗證碼！' });
      }
      if (teacherCode && teacherCode !== TEACHER_CODE) {
        return res.status(403).json({ error: '教師驗證碼不正確！' });
      }
    }

    const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    let nextName = cur.username;
    if (desiredName && desiredName !== cur.username) {
      if (desiredName.length < 2 || desiredName.length > 16 || /[<>]/.test(desiredName)) {
        return res.status(400).json({ error: '暱稱需 2~16 字，且不可含 < 或 >' });
      }
      const dup = db.prepare('SELECT id FROM users WHERE username = ? AND id != ?').get(desiredName, req.user.id);
      if (dup) return res.status(409).json({ error: '此領主暱稱已被其他人使用，請換一個！' });
      nextName = desiredName;
    }

    db.prepare('UPDATE users SET role = ?, role_selected = 1, username = ? WHERE id = ?')
      .run(chosenRole, nextName, req.user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const token = jwt.sign({ id: updated.id, username: updated.username }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      ok: true,
      token,
      user: getUserPayload(updated, roomId),
      message: chosenRole === 'teacher'
        ? '👩‍🏫 歡迎老師！已解鎖題庫後台與班級房控功能！'
        : '🎓 歡迎領主「' + updated.username + '」！開始答題擴張王國吧！'
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/elevate-teacher', auth, (req, res) => {
  const code = String(req.body.teacherCode || '').trim();
  if (!code || code !== TEACHER_CODE) return res.status(403).json({ error: '教師驗證碼不正確！' });
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run('teacher', req.user.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
  res.json({ ok: true, user: getUserPayload(u, roomId), message: '👩‍🏫 已成功驗證為教師身分，解鎖題庫後台與課堂房控權限！' });
});

app.get('/api/me', auth, (req, res) => {
  const roomId = normalizeRoomId(req.query.roomId || DEFAULT_ROOM_ID);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!u) return res.status(404).json({ error: '找不到使用者' });
  ensureStarterPack(u.id);
  const wrongs = db.prepare(`
    SELECT q.content AS q, q.options, q.correct_idx, q.explanation AS exp
    FROM user_answer_logs l JOIN questions q ON q.id = l.question_id
    WHERE l.user_id = ? AND l.is_correct = 0
    ORDER BY l.answered_at DESC LIMIT 30
  `).all(u.id).map(r => ({ q: r.q, correctText: JSON.parse(r.options)[r.correct_idx], exp: r.exp }));

  res.json({
    user: getUserPayload(u, roomId),
    inventory: getUserInventory(u.id),
    buffs: getActiveBuffs(u.id),
    missionBundle: getMissionBundle(u.id, roomId),
    wrongLogs: wrongs
  });
});

// --- Rooms & Lobby ---
app.get('/api/rooms', (req, res) => {
  const rows = db.prepare(`
    SELECT * FROM rooms
    WHERE is_public = 1 OR id = ?
    ORDER BY CASE WHEN id = 'global' THEN 0 ELSE 1 END, created_at DESC
    LIMIT 30
  `).all(DEFAULT_ROOM_ID);
  res.json({ rooms: rows.map(formatRoomDTO), teams: TEAMS });
});

app.post('/api/rooms', auth, (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 28) || (req.user.username + ' 的戰場');
    const mode = req.body.mode === 'timed' ? 'timed' : 'endless';
    const teamMode = req.body.teamMode === 'teams' ? 'teams' : 'ffa';
    const teamCount = Math.max(2, Math.min(4, Number(req.body.teamCount || 2)));
    const sizeMap = { small: 9, medium: 11, large: 14 };
    const radius = sizeMap[req.body.mapSize] || 11;
    const durationMin = Math.max(3, Math.min(60, Number(req.body.durationMin || 10)));
    const durationSec = mode === 'timed' ? durationMin * 60 : 0;
    const categoryFilter = String(req.body.categoryFilter || 'ALL').trim() || 'ALL';
    const isPublic = req.body.isPublic === false ? 0 : 1;
    const preferredTeam = req.body.preferredTeam || null;

    const now = Date.now();
    const startsAt = now;
    const endsAt = mode === 'timed' ? now + durationSec * 1000 : 0;
    const seed = Math.floor(Math.random() * 900000000) + 100000;

    const out = runTx(() => {
      const code = generateRoomCode();
      db.prepare(`
        INSERT INTO rooms (id, name, host_user_id, mode, team_mode, team_count, radius, seed, category_filter, duration_sec, starts_at, ends_at, status, is_public, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
      `).run(code, name, req.user.id, mode, teamMode, teamCount, radius, seed, categoryFilter, durationSec, startsAt, endsAt, isPublic, now);

      populateRoomTerrain(code, seed, radius);
      ensureWorldMonsters(code);
      const { member } = ensureMemberInRoom(code, req.user.id, preferredTeam);
      addBattleLog(
        code, 'system', req.user.username, '#ffd452',
        '🚩 房主「' + req.user.username + '」建立了「' + name + '」（代碼：' + code + '）！',
        member.home_q, member.home_r
      );
      return db.prepare('SELECT * FROM rooms WHERE id = ?').get(code);
    });

    res.json({ room: formatRoomDTO(out) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/:roomId/join', auth, (req, res) => {
  try {
    const room = getRoomOrThrow(req.params.roomId);
    const preferredTeam = req.body.preferredTeam || null;
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

    const out = runTx(() => {
      const { member, spawnedTiles } = ensureMemberInRoom(room.id, u.id, preferredTeam);
      let log = null;
      if (spawnedTiles) {
        const team = member.team_id ? TEAMS[member.team_id] : null;
        log = addBattleLog(
          room.id, 'spawn', u.username, team ? team.color : u.flag_color,
          '⚔️ 「' + u.username + '」加入戰場' + (team ? '（' + team.icon + team.name + '）' : '') + '！',
          member.home_q, member.home_r
        );
      }
      return { member, spawnedTiles, log };
    });

    if (out.spawnedTiles) {
      io.to('room:' + room.id).emit('tiles:spawn', {
        roomId: room.id,
        username: u.username,
        tiles: out.spawnedTiles,
        leaderboard: getLeaderboard(room.id)
      });
    }
    if (out.log) io.to('room:' + room.id).emit('battle:log', out.log);
    res.json({ room: formatRoomDTO(room), user: getUserPayload(u, room.id) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/:roomId/restart', auth, (req, res) => {
  try {
    const room = getRoomOrThrow(req.params.roomId);
    if (room.id === DEFAULT_ROOM_ID && req.user.role !== 'teacher') {
      return res.status(403).json({ error: '只有教師可以重置公共大廳' });
    }
    if (room.host_user_id !== req.user.id && req.user.role !== 'teacher') {
      return res.status(403).json({ error: '僅限房主或教師可重新開局！' });
    }

    const now = Date.now();
    const newSeed = Math.floor(Math.random() * 900000000) + 100000;
    const endsAt = room.mode === 'timed' ? now + (room.duration_sec || 600) * 1000 : 0;

    runTx(() => {
      const members = db.prepare('SELECT user_id, team_id FROM room_members WHERE room_id = ?').all(room.id);
      db.prepare('DELETE FROM quiz_sessions WHERE room_id = ?').run(room.id);
      db.prepare('DELETE FROM protected_ocean WHERE room_id = ?').run(room.id);
      db.prepare('DELETE FROM world_monsters WHERE room_id = ?').run(room.id);
      db.prepare('DELETE FROM hex_tiles WHERE room_id = ?').run(room.id);
      db.prepare('DELETE FROM room_members WHERE room_id = ?').run(room.id);

      db.prepare(`
        UPDATE rooms SET seed = ?, starts_at = ?, ends_at = ?, status = 'active', winner_summary = NULL
        WHERE id = ?
      `).run(newSeed, now, endsAt, room.id);

      populateRoomTerrain(room.id, newSeed, room.radius);
      ensureWorldMonsters(room.id);
      for (const m of members) {
        try { ensureMemberInRoom(room.id, m.user_id, m.team_id); } catch {}
      }
      addBattleLog(room.id, 'system', req.user.username, '#ffd452', '🔄 房主開啟了全新一局！地圖已重新生成！');
    });

    io.to('room:' + room.id).emit('room:restarted', { roomId: room.id });
    res.json({ ok: true, room: formatRoomDTO(db.prepare('SELECT * FROM rooms WHERE id = ?').get(room.id)) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/:roomId/end', auth, (req, res) => {
  try {
    const room = getRoomOrThrow(req.params.roomId);
    if (room.id === DEFAULT_ROOM_ID) return res.status(400).json({ error: '公共大廳不可結算關閉' });
    if (room.host_user_id !== req.user.id && req.user.role !== 'teacher') {
      return res.status(403).json({ error: '僅限房主或教師可提前結算！' });
    }
    const winnerSummary = runTx(() => finalizeTimedRoom(room));
    res.json({ ok: true, winnerSummary });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/:roomId/boost', auth, (req, res) => {
  try {
    const room = getRoomOrThrow(req.params.roomId);
    if (room.host_user_id !== req.user.id && req.user.role !== 'teacher') {
      return res.status(403).json({ error: '僅限房主或教師可發放全房體力補給！' });
    }
    const log = runTx(() => {
      const members = db.prepare('SELECT user_id FROM room_members WHERE room_id = ?').all(room.id);
      const now = Date.now();
      for (const m of members) {
        const u = db.prepare('SELECT * FROM users WHERE id = ?').get(m.user_id);
        if (!u) continue;
        const nextE = Math.min(u.max_energy, computeEnergy(u) + 50);
        db.prepare('UPDATE users SET energy = ?, energy_updated_at = ? WHERE id = ?').run(nextE, now, u.id);
      }
      return addBattleLog(room.id, 'system', req.user.username, '#34d399', '⚡ 老師／房主發放全房補給！全體玩家回復 +50 體力！');
    });
    io.to('room:' + room.id).emit('battle:log', log);
    io.to('room:' + room.id).emit('room:boost', { roomId: room.id, gain: 50, by: req.user.username });
    res.json({ ok: true, message: '⚡ 已為房內所有玩家回復 +50 體力！' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/:roomId/chat', auth, (req, res) => {
  try {
    const room = getRoomOrThrow(req.params.roomId);
    const now = Date.now();
    const last = chatCooldownMap.get(req.user.id) || 0;
    if (now - last < 1500) return res.status(429).json({ error: '發言太快囉，請稍等 1 秒！' });
    const text = String(req.body.text || '').trim().slice(0, 120);
    if (!text) return res.status(400).json({ error: '請輸入訊息內容' });
    chatCooldownMap.set(req.user.id, now);

    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const member = db.prepare('SELECT team_id FROM room_members WHERE room_id = ? AND user_id = ?').get(room.id, u.id);
    const color = member?.team_id ? TEAMS[member.team_id].color : u.flag_color;
    const log = addBattleLog(room.id, 'chat', u.username, color, text);
    io.to('room:' + room.id).emit('battle:log', log);
    res.json({ ok: true, log });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- World State ---
app.get('/api/world', (req, res) => {
  try {
    const room = getRoomOrThrow(req.query.roomId || DEFAULT_ROOM_ID);
    ensureWorldMonsters(room.id);
    const tiles = getRoomTiles(room.id);
    const protOceans = db.prepare('SELECT q, r, owner_name, expires_at FROM protected_ocean WHERE room_id = ? AND expires_at > ?').all(room.id, Date.now());
    const monsters = db.prepare('SELECT * FROM world_monsters WHERE room_id = ?').all(room.id);
    const battleLogs = getRecentBattleLogs(room.id, 30);
    res.json({
      room: formatRoomDTO(room),
      radius: room.radius,
      tiles,
      protectedOceans: protOceans,
      monsters,
      categories: getCategories(),
      leaderboard: getLeaderboard(room.id),
      battleLogs,
      onlineCount: getRoomOnlineCount(room.id),
      totalOnline: io.engine.clientsCount,
      serverTime: Date.now(),
      teams: TEAMS
    });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

// --- Shop, Missions, Daily ---
app.get('/api/shop', (req, res) => res.json({ items: ITEM_CATALOG, evolutions: TERRAIN_EVOLUTIONS }));

app.post('/api/shop/buy', auth, (req, res) => {
  try {
    const item = ITEM_MAP[req.body.itemId];
    const qty = Math.max(1, Math.min(20, Number(req.body.qty || 1)));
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
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/missions/claim', auth, (req, res) => {
  try {
    const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
    const m = MISSIONS.find(x => x.id === req.body.missionId);
    if (!m) throw new Error('無效任務');
    const out = runTx(() => {
      const bundle = getMissionBundle(req.user.id, roomId);
      const target = bundle.missions.find(x => x.id === m.id);
      if (!target || !target.canClaim) throw new Error('尚未達成領取條件或已領取過！');
      db.prepare('INSERT INTO user_claimed_missions (user_id, mission_id, claimed_at) VALUES (?, ?, ?)').run(req.user.id, m.id, Date.now());
      db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(m.rewardGold, req.user.id);
      if (m.rewardItem) addItemToInventory(req.user.id, m.rewardItem, m.rewardQty);
      const u = db.prepare('SELECT gold FROM users WHERE id = ?').get(req.user.id);
      return {
        gold: u.gold,
        inventory: getUserInventory(req.user.id),
        missionBundle: getMissionBundle(req.user.id, roomId),
        message: '🎉 領取「' + m.title + '」獎勵：🪙 +' + m.rewardGold + ' 與 ' + target.rewardItemName + '！'
      };
    });
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/daily/claim', auth, (req, res) => {
  try {
    const roomId = normalizeRoomId(req.body.roomId || DEFAULT_ROOM_ID);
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
      if (nextStreak === 3 || nextStreak === 7) {
        addItemToInventory(req.user.id, 'terrain_chest', 1);
        extraMsg += ' ＋ 🎁地形寶箱×1';
      }
      const u = db.prepare('SELECT gold FROM users WHERE id = ?').get(req.user.id);
      return {
        gold: u.gold,
        inventory: getUserInventory(req.user.id),
        missionBundle: getMissionBundle(req.user.id, roomId),
        message: '🎁 第 ' + nextStreak + ' 天簽到成功！獲得 🪙 +' + goldBonus + ' 金幣 ' + extraMsg + '！'
      };
    });
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Teacher-Only Question Bank Admin ---
app.get('/api/admin/questions', auth, requireTeacher, (req, res) => {
  const rows = db.prepare('SELECT * FROM questions ORDER BY id DESC').all().map(r => ({ ...r, options: JSON.parse(r.options) }));
  res.json({ questions: rows, categories: getCategories() });
});

app.post('/api/admin/questions/import', auth, requireTeacher, (req, res) => {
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
      const cat = cols[0] || '自訂題庫';
      const content = cols[1];
      const opts = [cols[2], cols[3], cols[4], cols[5]];
      const ansIdx = ansMap[String(cols[6] || '').trim().toLowerCase()];
      const exp = cols[7] || '請參考課堂講義解析。';
      if (!content || opts.some(o => !o) || ansIdx === undefined) continue;
      parsed.push([cat, content, JSON.stringify(opts), ansIdx, exp, req.user.id]);
    }
    if (parsed.length === 0) throw new Error('格式解析失敗！每列需 8 欄：科目,題目,A,B,C,D,答案(A/B/C/D),詳解');
    const ins = db.prepare('INSERT INTO questions (category, content, options, correct_idx, explanation, created_by) VALUES (?, ?, ?, ?, ?, ?)');
    runTx(() => parsed.forEach(p => ins.run(...p)));
    const categories = getCategories();
    io.emit('categories:updated', categories);
    res.json({ importedCount: parsed.length, categories, message: '✅ 成功匯入 ' + parsed.length + ' 道題目！全服立即生效！' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/questions/:id', auth, requireTeacher, (req, res) => {
  try {
    if (db.prepare('SELECT COUNT(*) AS c FROM questions').get().c <= 1) throw new Error('至少必須保留 1 道題目！');
    db.prepare('DELETE FROM user_answer_logs WHERE question_id = ?').run(Number(req.params.id));
    db.prepare('DELETE FROM quiz_sessions WHERE question_id = ?').run(Number(req.params.id));
    db.prepare('DELETE FROM questions WHERE id = ?').run(Number(req.params.id));
    const categories = getCategories();
    io.emit('categories:updated', categories);
    res.json({ ok: true, categories });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Balanced Energy Rest (replaces infinite free refill) ---
app.post('/api/energy/rest', auth, (req, res) => {
  try {
    const out = runTx(() => {
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const now = Date.now();
      const elapsed = now - (u.last_rest_at || 0);
      if (elapsed < REST_COOLDOWN_MS) {
        const waitSec = Math.ceil((REST_COOLDOWN_MS - elapsed) / 1000);
        throw new Error('休息補給冷卻中，還需等待 ' + waitSec + ' 秒！（或使用背包藥水）');
      }
      const nextEnergy = Math.min(u.max_energy, computeEnergy(u) + REST_ENERGY_GAIN);
      db.prepare('UPDATE users SET energy = ?, energy_updated_at = ?, last_rest_at = ? WHERE id = ?')
        .run(nextEnergy, now, now, u.id);
      return { energy: nextEnergy, max_energy: u.max_energy, restCooldownLeftMs: REST_COOLDOWN_MS };
    });
    res.json({ ...out, message: '☕ 課間休息補給成功！體力 +' + REST_ENERGY_GAIN + '！' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Use Item ---
app.post('/api/items/use', auth, (req, res) => {
  try {
    const room = getRoomOrThrow(req.body.roomId || DEFAULT_ROOM_ID);
    const { itemId, targetQ, targetR, terrain = 'grass' } = req.body;
    const item = ITEM_MAP[itemId];
    if (!item) throw new Error('無效道具');
    if (item.cat !== 'energy' && item.cat !== 'special' && room.status !== 'active') {
      throw new Error('本場比賽已結束，無法再操作地圖！');
    }

    const out = runTx(() => {
      const inv = db.prepare('SELECT qty FROM user_inventory WHERE user_id = ? AND item_id = ?').get(req.user.id, itemId);
      if (!inv || inv.qty <= 0) throw new Error('背包裡沒有「' + item.name + '」，請先去商店購買！');
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const member = db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?').get(room.id, u.id);
      const actorColor = member?.team_id ? TEAMS[member.team_id].color : u.flag_color;
      const tq = Number(targetQ), tr = Number(targetR), now = Date.now();
      let message = '', broadcast = null, focusCoord = null, updatedTile = null, log = null, oceanProt = null;

      if (item.cat === 'energy') {
        const gain = { green_potion: 30, rice_cake: 45, purple_pill: 60, banana_tower: 100, chicken_soup: 999 }[item.id];
        const newE = Math.min(u.max_energy, computeEnergy(u) + gain);
        db.prepare('UPDATE users SET energy = ?, energy_updated_at = ? WHERE id = ?').run(newE, now, u.id);
        message = item.icon + ' 使用' + item.name + '，體力恢復至 ' + newE + '/' + u.max_energy + '！';
      } else if (item.cat === 'attack') {
        const tile = db.prepare('SELECT * FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(room.id, tq, tr);
        if (!tile) throw new Error('目標必須是陸地！');
        if (isFriendlyOwner(room.id, u.id, tile.owner_id)) throw new Error('不能對自己或同盟隊友的土地使用攻擊道具！');
        const ownNb = findFriendlyNeighbor(room.id, u.id, tq, tr);
        if (!ownNb) throw new Error('攻擊道具只能對「相鄰」土地使用！');
        if (tile.is_home_base) throw new Error('敵方主堡受結界保護！');

        if (item.id === 'monster_van' || item.id === 'duck_breast') {
          if (!tile.deco) throw new Error('這塊土地上沒有建築或小夥伴！');
          const bonusGold = item.id === 'duck_breast' ? 90 : 50;
          db.prepare('UPDATE hex_tiles SET deco = NULL WHERE room_id = ? AND q = ? AND r = ?').run(room.id, tq, tr);
          db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(bonusGold, u.id);
          updatedTile = getTileWithOwner(room.id, tq, tr);
          message = item.icon + ' 移除建築並獲得 🪙 ' + bonusGold + ' 金幣！';
          broadcast = { roomId: room.id, attackerId: u.id, attackerName: u.username, srcQ: ownNb.q, srcR: ownNb.r, actionType: 'DECORATE', tile: updatedTile, leaderboard: getLeaderboard(room.id), fromItem: item.icon };
        } else {
          if (item.id !== 'witch_wand' && tile.shield_until > now) throw new Error('目標處於防護罩中！（可用🪄女巫魔杖破盾）');
          const dmg = { water_gun: 40, bomb: 80, witch_wand: 120 }[item.id];
          const nextHp = tile.hp - dmg;
          let captured = false;
          if (nextHp <= 0) {
            captured = true;
            db.prepare('UPDATE hex_tiles SET owner_id = ?, hp = 100, max_hp = 100, deco = NULL, terrain_tier = 0, terrain_stage = NULL, shield_until = ? WHERE room_id = ? AND q = ? AND r = ?')
              .run(u.id, now + 45000, room.id, tq, tr);
            log = addBattleLog(room.id, 'capture', u.username, actorColor, item.icon + ' 使用' + item.name + '攻佔了 (' + tq + ',' + tr + ')！', tq, tr);
          } else {
            db.prepare('UPDATE hex_tiles SET hp = ?, shield_until = ? WHERE room_id = ? AND q = ? AND r = ?')
              .run(nextHp, item.id === 'witch_wand' ? 0 : tile.shield_until, room.id, tq, tr);
          }
          updatedTile = getTileWithOwner(room.id, tq, tr);
          message = captured ? (item.icon + ' 造成 ' + dmg + ' 傷害並佔領！') : (item.icon + ' 造成 ' + dmg + ' 傷害（剩 ' + nextHp + ' HP）！');
          broadcast = { roomId: room.id, attackerId: u.id, attackerName: u.username, srcQ: ownNb.q, srcR: ownNb.r, actionType: 'ATTACK', damage: dmg, captured, combo: 1, tile: updatedTile, leaderboard: getLeaderboard(room.id), fromItem: item.icon };
        }
      } else if (item.cat === 'land' || item.cat === 'deco' || item.cat === 'terrain') {
        const tile = db.prepare('SELECT * FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(room.id, tq, tr);
        if (!tile || !isFriendlyOwner(room.id, u.id, tile.owner_id)) throw new Error('只能對自己或隊友的領地使用此道具！');
        if ((item.cat === 'deco' || item.cat === 'terrain') && Number(tile.owner_id) !== Number(u.id)) {
          throw new Error('地形卡與建築裝飾只能用在自己的領地上！');
        }

        let bAction = 'TRAIN';
        let healAmount = 0;
        let extraMeta = {};

        if (item.cat === 'terrain') {
          if (item.cardType === 'evolve') {
            const curTier = Number(tile.terrain_tier || 0);
            if (curTier >= 3) throw new Error('這塊領土已達最高 ★★★3 奇觀階級！');
            const nextTier = tile.terrain === 'golden' ? 3 : curTier + 1;
            const curStage = getTerrainStageInfo(tile.terrain, curTier);
            const nextStage = getTerrainStageInfo(tile.terrain, nextTier);
            const hpDelta = Math.max(40, nextStage.hpBonus - curStage.hpBonus);
            const nextMax = Math.min(700, tile.max_hp + hpDelta);
            const nextHp = Math.min(nextMax, tile.hp + hpDelta + 40);
            db.prepare('UPDATE hex_tiles SET terrain_tier = ?, terrain_stage = ?, deco = ?, max_hp = ?, hp = ? WHERE room_id = ? AND q = ? AND r = ?')
              .run(nextTier, nextStage.id, nextStage.id, nextMax, nextHp, room.id, tq, tr);
            incStat(u.id, 'evolves', 1);
            bAction = 'EVOLVE';
            extraMeta = { tier: nextTier, stageName: nextStage.name, stageIcon: nextStage.icon };
            message = '🌟 進化成功！升級為 ' + '★'.repeat(nextTier) + '「' + nextStage.icon + nextStage.name + '」（上限 +' + hpDelta + '）！';
            if (nextTier >= 2) {
              log = addBattleLog(room.id, 'capture', u.username, actorColor, '🌟 在 (' + tq + ',' + tr + ') 進化出 ' + '★'.repeat(nextTier) + nextStage.icon + nextStage.name + '！', tq, tr);
            }
          } else if (item.cardType === 'transform') {
            const nextTerrain = item.terrainTo;
            const nextTier = Number(item.startTier || 0);
            const nextStage = getTerrainStageInfo(nextTerrain, nextTier);
            const bonus = nextStage.hpBonus || 0;
            const nextMax = Math.min(700, Math.max(tile.max_hp, 120 + bonus));
            const nextHp = nextTerrain === 'golden' ? nextMax : Math.min(nextMax, tile.hp + Math.max(30, bonus));
            const nextShield = nextTerrain === 'golden' ? Math.max(tile.shield_until || 0, now + 15 * 60000) : (tile.shield_until || 0);
            db.prepare('UPDATE hex_tiles SET terrain = ?, terrain_tier = ?, terrain_stage = ?, deco = ?, max_hp = ?, hp = ?, shield_until = ? WHERE room_id = ? AND q = ? AND r = ?')
              .run(nextTerrain, nextTier, nextStage.id, nextStage.id, nextMax, nextHp, nextShield, room.id, tq, tr);
            if (nextTier >= 1) incStat(u.id, 'evolves', 1);
            bAction = nextTier >= 3 ? 'EVOLVE' : 'TRANSFORM';
            extraMeta = { tier: nextTier, stageName: nextStage.name, stageIcon: nextStage.icon, terrain: nextTerrain };
            message = item.icon + ' 地形轉換完成！成為「' + nextStage.icon + nextStage.name + '」' + (nextTerrain === 'golden' ? '（附帶 15 分鐘金盾！）' : '！');
            if (nextTerrain === 'golden') {
              log = addBattleLog(room.id, 'capture', u.username, actorColor, '☀️ 使用太陽的恩賜在 (' + tq + ',' + tr + ') 降臨傳說 ★★★ 黃金聖殿！', tq, tr);
            }
          }
        } else if (item.cat === 'deco') {
          db.prepare('UPDATE hex_tiles SET deco = ? WHERE room_id = ? AND q = ? AND r = ?').run(item.decoId, room.id, tq, tr);
          bAction = 'DECORATE';
          message = item.icon + ' 已建造「' + item.name + '」！';
        } else if (item.id === 'soil_nutrient') {
          const nh = Math.min(tile.max_hp, tile.hp + 80);
          healAmount = Math.max(10, nh - tile.hp);
          db.prepare('UPDATE hex_tiles SET hp = ? WHERE room_id = ? AND q = ? AND r = ?').run(nh, room.id, tq, tr);
          bAction = 'REPAIR';
          message = '💚 土地修復成功！回復 +' + (nh - tile.hp) + ' 滴血（' + nh + '/' + tile.max_hp + '）！';
        } else if (item.id === 'train_card') {
          const nm = Math.min(700, tile.max_hp + 100), nh = Math.min(nm, tile.hp + 80);
          healAmount = Math.max(10, nh - tile.hp);
          db.prepare('UPDATE hex_tiles SET hp = ?, max_hp = ? WHERE room_id = ? AND q = ? AND r = ?').run(nh, nm, room.id, tq, tr);
          incStat(u.id, 'trains', 1);
          bAction = 'TRAIN';
          message = '🃏 訓練卡發動！升級至 ' + nh + '/' + nm + '！';
        } else if (item.id === 'essence_dew') {
          const nm = Math.min(700, tile.max_hp + 100);
          healAmount = nm - tile.hp;
          db.prepare('UPDATE hex_tiles SET hp = ?, max_hp = ? WHERE room_id = ? AND q = ? AND r = ?').run(nm, nm, room.id, tq, tr);
          bAction = 'REPAIR';
          message = '💧 精華露發動！完全修復並提升至 ' + nm + '/' + nm + '！';
        } else if (item.id === 'gold_shield' || item.id === 'angel_shield') {
          const m = item.id === 'angel_shield' ? 30 : 10;
          db.prepare('UPDATE hex_tiles SET shield_until = ? WHERE room_id = ? AND q = ? AND r = ?').run(now + m * 60000, room.id, tq, tr);
          bAction = 'SHIELD';
          message = item.icon + ' 已展開 ' + m + ' 分鐘免戰防護罩！';
        } else if (item.id === 'pet_ball') {
          const nh = Math.min(tile.max_hp, tile.hp + 40);
          healAmount = Math.max(10, nh - tile.hp);
          db.prepare('UPDATE hex_tiles SET deco = ?, hp = ? WHERE room_id = ? AND q = ? AND r = ?').run('sheep', nh, room.id, tq, tr);
          bAction = 'REPAIR';
          message = '🔴 召喚小夥伴並修復土地 +40 血！';
        }
        updatedTile = getTileWithOwner(room.id, tq, tr);
        broadcast = {
          roomId: room.id, attackerId: u.id, attackerName: u.username, srcQ: tq, srcR: tr,
          actionType: bAction, healAmount, ...extraMeta,
          tile: updatedTile, leaderboard: getLeaderboard(room.id), fromItem: item.icon
        };
      } else if (item.cat === 'wild') {
        if (item.id === 'random_portal') {
          const spot = db.prepare('SELECT q, r FROM hex_tiles WHERE room_id = ? AND owner_id IS NULL ORDER BY RANDOM() LIMIT 1').get(room.id);
          if (!spot) throw new Error('已無無主野地！');
          db.prepare('UPDATE hex_tiles SET owner_id = ?, hp = 120, max_hp = 120, shield_until = ? WHERE room_id = ? AND q = ? AND r = ?')
            .run(u.id, now + 120000, room.id, spot.q, spot.r);
          updatedTile = getTileWithOwner(room.id, spot.q, spot.r);
          focusCoord = spot;
          message = '🌀 隨機傳送門已在 (' + spot.q + ', ' + spot.r + ') 建立新據點！';
          log = addBattleLog(room.id, 'capture', u.username, actorColor, '🌀 透過隨機傳送門空降 (' + spot.q + ',' + spot.r + ')！', spot.q, spot.r);
          broadcast = { roomId: room.id, attackerId: u.id, attackerName: u.username, srcQ: spot.q, srcR: spot.r, actionType: 'TRAIN', tile: updatedTile, leaderboard: getLeaderboard(room.id), fromItem: '🌀' };
        } else if (item.id === 'gold_portal' || item.id === 'land_ticket') {
          const tile = db.prepare('SELECT * FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(room.id, tq, tr);
          if (!tile || tile.owner_id !== null) throw new Error('只能對無主中立野地使用！');
          if (item.id === 'land_ticket' && !findFriendlyNeighbor(room.id, u.id, tq, tr)) throw new Error('土地券必須對相鄰無主野地使用！');
          db.prepare('UPDATE hex_tiles SET owner_id = ?, hp = 100, max_hp = 100, shield_until = ? WHERE room_id = ? AND q = ? AND r = ?')
            .run(u.id, now + 60000, room.id, tq, tr);
          updatedTile = getTileWithOwner(room.id, tq, tr);
          focusCoord = { q: tq, r: tr };
          message = item.icon + ' 直接免答題佔領 (' + tq + ', ' + tr + ')！';
          log = addBattleLog(room.id, 'capture', u.username, actorColor, item.icon + ' 使用' + item.name + '佔領了 (' + tq + ',' + tr + ')！', tq, tr);
          broadcast = { roomId: room.id, attackerId: u.id, attackerName: u.username, srcQ: tq, srcR: tr, actionType: 'TRAIN', tile: updatedTile, leaderboard: getLeaderboard(room.id), fromItem: item.icon };
        } else if (item.id === 'driftwood') {
          if (db.prepare('SELECT 1 FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(room.id, tq, tr)) throw new Error('這裡已經是陸地！');
          const ownNb = findFriendlyNeighbor(room.id, u.id, tq, tr);
          if (!ownNb) throw new Error('漂流木只能用在相鄰海域！');
          if (db.prepare('SELECT 1 FROM protected_ocean WHERE room_id = ? AND q = ? AND r = ? AND expires_at > ?').get(room.id, tq, tr, now)) throw new Error('此海域受保育保護！');
          if (hexDistance({ q: 0, r: 0 }, { q: tq, r: tr }) > room.radius + 3) throw new Error('已超出世界海域邊界');
          db.prepare('INSERT INTO hex_tiles (room_id, q, r, terrain, owner_id, is_reclaimed, hp, max_hp, shield_until) VALUES (?, ?, ?, ?, ?, 1, 100, 100, ?)')
            .run(room.id, tq, tr, VALID_TERRAINS.has(terrain) ? terrain : 'grass', u.id, now + 60000);
          incStat(u.id, 'reclaims', 1);
          updatedTile = getTileWithOwner(room.id, tq, tr);
          message = '🪵 漂流木填海造陸成功！';
          log = addBattleLog(room.id, 'reclaim', u.username, actorColor, '🪵 用漂流木填海開拓了 (' + tq + ',' + tr + ')！', tq, tr);
          broadcast = { roomId: room.id, attackerId: u.id, attackerName: u.username, srcQ: ownNb.q, srcR: ownNb.r, actionType: 'RECLAIM', tile: updatedTile, leaderboard: getLeaderboard(room.id), fromItem: '🪵' };
        } else if (item.id === 'ocean_badge') {
          if (db.prepare('SELECT 1 FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(room.id, tq, tr)) throw new Error('只能對海洋使用！');
          const exp = now + 15 * 60000;
          db.prepare('INSERT OR REPLACE INTO protected_ocean (room_id, q, r, owner_name, expires_at) VALUES (?, ?, ?, ?, ?)').run(room.id, tq, tr, u.username, exp);
          message = '🐳 已保護海域 (' + tq + ', ' + tr + ') 15 分鐘！';
          oceanProt = { roomId: room.id, q: tq, r: tr, owner_name: u.username, expires_at: exp };
        }
      } else if (item.cat === 'special') {
        if (item.id === 'terrain_chest') {
          const g = 80 + Math.floor(Math.random() * 201);
          const pool = ['card_evolve_scroll', 'card_sakura', 'card_evolve_scroll', 'card_snow', 'card_desert', 'bomb', 'witch_wand', 'essence_dew', 'gold_portal', 'angel_shield', 'card_golden_sun', 'voucher_1000'];
          const d = pool[Math.floor(Math.random() * pool.length)];
          db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(g, u.id);
          addItemToInventory(u.id, d, 1);
          message = '🎁 寶箱開出 🪙 ' + g + ' ＋ ' + ITEM_MAP[d].icon + ITEM_MAP[d].name + '×1！';
        } else if (item.id === 'red_envelope') {
          if (Math.random() < 0.16) {
            addItemToInventory(u.id, 'voucher_1000', 1);
            message = '🧧 抽中「💵 1,000元兌換券」×1！';
          } else {
            const g = 50 + Math.floor(Math.random() * 451);
            db.prepare('UPDATE users SET gold = gold + ? WHERE id = ?').run(g, u.id);
            message = '🧧 紅包開出 🪙 ' + g + ' 金幣！';
          }
        } else if (item.id === 'voucher_1000') {
          db.prepare('UPDATE users SET gold = gold + 1000 WHERE id = ?').run(u.id);
          message = '💵 兌換成功 +1,000 金幣！';
        } else {
          const bType = { berserk_axe: 'damage_up', sage_stone: 'gold_2x', ancient_tome: 'half_energy' }[item.id];
          db.prepare('INSERT OR REPLACE INTO user_buffs (user_id, buff_type, expires_at) VALUES (?, ?, ?)').run(u.id, bType, now + 30 * 60000);
          message = item.icon + ' 已啟動 30 分鐘增益！';
        }
      }

      db.prepare('UPDATE user_inventory SET qty = qty - 1 WHERE user_id = ? AND item_id = ?').run(u.id, itemId);
      const freshU = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
      return {
        message, broadcast, oceanProt, log, focusCoord, tile: updatedTile,
        user: getUserPayload(freshU, room.id),
        inventory: getUserInventory(u.id),
        buffs: getActiveBuffs(u.id),
        missionBundle: getMissionBundle(u.id, room.id)
      };
    });

    if (out.broadcast) io.to('room:' + room.id).emit('tile:event', out.broadcast);
    if (out.oceanProt) io.to('room:' + room.id).emit('ocean:protected', out.oceanProt);
    if (out.log) io.to('room:' + room.id).emit('battle:log', out.log);
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Quiz Combat Actions ---
app.post('/api/action/start', auth, (req, res) => {
  try {
    const room = getRoomOrThrow(req.body.roomId || DEFAULT_ROOM_ID);
    if (room.status !== 'active') throw new Error('本場比賽已結束，請等待房主再開一局或切換房間！');

    const { targetQ, targetR, actionType, category = 'ALL', reclaimTerrain = 'grass' } = req.body;
    const tq = Number(targetQ), tr = Number(targetR);
    const effectiveCategory = (room.category_filter && room.category_filter !== 'ALL')
      ? room.category_filter
      : category;

    const data = runTx(() => {
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const member = db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?').get(room.id, u.id);
      if (!member) throw new Error('你尚未加入此房間！');

      const cost = getActiveBuffs(u.id).half_energy ? Math.ceil(BASE_ENERGY_COST / 2) : BASE_ENERGY_COST;
      const curEnergy = computeEnergy(u);
      if (curEnergy < cost) throw new Error('體力不足（目前 ' + curEnergy + '/' + u.max_energy + '，需要 ' + cost + '）');

      const tile = db.prepare('SELECT * FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(room.id, tq, tr);
      const ownNb = findFriendlyNeighbor(room.id, u.id, tq, tr);

      if (actionType === 'BOSS') {
        if (!db.prepare('SELECT 1 FROM world_monsters WHERE room_id = ? AND q = ? AND r = ?').get(room.id, tq, tr)) {
          throw new Error('這隻魔物已被討伐！');
        }
      } else if (actionType === 'TRAIN') {
        if (!tile || !isFriendlyOwner(room.id, u.id, tile.owner_id)) throw new Error('只能訓練自己或同盟隊友的領地');
      } else if (actionType === 'REPAIR') {
        if (!tile || !isFriendlyOwner(room.id, u.id, tile.owner_id)) throw new Error('只能修復自己或同盟隊友的領地');
        if (tile.hp >= tile.max_hp) throw new Error('這塊土地已是滿血狀態，可直接進行訓練或地形進化！');
      } else if (actionType === 'EVOLVE') {
        if (!tile || Number(tile.owner_id) !== Number(u.id)) throw new Error('只能進化自己的領地！');
        if (Number(tile.terrain_tier || 0) >= 3) throw new Error('這塊領土已進化至最高 ★★★3 奇觀階級！');
      } else if (actionType === 'ATTACK') {
        if (!tile) throw new Error('此格是海域，請使用填海造陸');
        if (isFriendlyOwner(room.id, u.id, tile.owner_id)) throw new Error('不能攻擊自己或同盟隊友的領地');
        if (!ownNb) throw new Error('只能攻打相鄰地塊');
        if (tile.is_home_base) throw new Error('敵方主堡受結界保護');
        if (tile.shield_until > Date.now()) {
          throw new Error('免戰防護罩中（剩 ' + Math.ceil((tile.shield_until - Date.now()) / 1000) + ' 秒）');
        }
      } else if (actionType === 'RECLAIM') {
        if (tile) throw new Error('該處已經是陸地');
        if (!ownNb) throw new Error('只能填海開拓相鄰海域');
        const prot = db.prepare('SELECT * FROM protected_ocean WHERE room_id = ? AND q = ? AND r = ? AND expires_at > ?').get(room.id, tq, tr, Date.now());
        if (prot) throw new Error('此海域正受「' + prot.owner_name + '」保育保護！');
        if (hexDistance({ q: 0, r: 0 }, { q: tq, r: tr }) > room.radius + 3) throw new Error('已超出世界海域邊界');
      } else {
        throw new Error('無效行動');
      }

      const newEnergy = curEnergy - cost;
      db.prepare('UPDATE users SET energy = ?, energy_updated_at = ? WHERE id = ?').run(newEnergy, Date.now(), u.id);

      let qRow = effectiveCategory === 'ALL'
        ? db.prepare('SELECT id, category, content, options FROM questions ORDER BY RANDOM() LIMIT 1').get()
        : db.prepare('SELECT id, category, content, options FROM questions WHERE category = ? ORDER BY RANDOM() LIMIT 1').get(effectiveCategory);
      if (!qRow) qRow = db.prepare('SELECT id, category, content, options FROM questions ORDER BY RANDOM() LIMIT 1').get();

      const sid = crypto.randomUUID();
      const src = ownNb || { q: member.home_q ?? tq, r: member.home_r ?? tr };
      db.prepare(`
        INSERT INTO quiz_sessions (id, room_id, user_id, target_q, target_r, src_q, src_r, action_type, reclaim_terrain, question_id, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(sid, room.id, u.id, tq, tr, src.q, src.r, actionType, VALID_TERRAINS.has(reclaimTerrain) ? reclaimTerrain : 'grass', qRow.id, Date.now() + 30000);

      return {
        sessionId: sid,
        energy: newEnergy,
        maxEnergy: u.max_energy,
        srcHex: src,
        question: { id: qRow.id, cat: qRow.category, q: qRow.content, opts: JSON.parse(qRow.options) }
      };
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/action/submit', auth, (req, res) => {
  try {
    const { sessionId, selectedIdx } = req.body;
    const out = runTx(() => {
      const sess = db.prepare('SELECT * FROM quiz_sessions WHERE id = ? AND user_id = ?').get(sessionId, req.user.id);
      if (!sess || sess.status !== 'PENDING') throw new Error('此場次無效或已結算');
      const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(sess.room_id);
      const expired = Date.now() > sess.expires_at;
      const qRow = db.prepare('SELECT * FROM questions WHERE id = ?').get(sess.question_id);
      const isCorrect = !expired && Number(selectedIdx) === Number(qRow.correct_idx);

      db.prepare('UPDATE quiz_sessions SET status = ? WHERE id = ?').run(expired ? 'EXPIRED' : 'COMPLETED', sessionId);
      db.prepare('INSERT INTO user_answer_logs (user_id, question_id, selected_idx, is_correct, answered_at) VALUES (?, ?, ?, ?, ?)')
        .run(req.user.id, qRow.id, Number(selectedIdx), isCorrect ? 1 : 0, Date.now());

      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const member = db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?').get(sess.room_id, u.id);
      const actorColor = member?.team_id ? TEAMS[member.team_id].color : u.flag_color;

      if (!isCorrect) {
        db.prepare('UPDATE users SET combo = 0 WHERE id = ?').run(u.id);
        return {
          roomId: sess.room_id, isCorrect: false, isExpired: expired,
          correctIdx: qRow.correct_idx, explanation: qRow.explanation,
          combo: 0, gold: u.gold, missionBundle: getMissionBundle(u.id, sess.room_id), broadcast: null
        };
      }

      if (!room || room.status !== 'active') {
        throw new Error('答題期間本場比賽已結束！');
      }

      incStat(u.id, 'correct_answers', 1);
      const buffs = getActiveBuffs(u.id), newCombo = u.combo + 1;
      let goldReward = Math.round(35 * (1 + Math.min(newCombo - 1, 4) * 0.25) * (buffs.gold_2x ? 2 : 1));
      const damage = Math.round(100 * (newCombo >= 3 ? 1.5 : 1) * (buffs.damage_up ? 1.5 : 1));

      if (sess.action_type === 'BOSS') {
        incStat(u.id, 'boss_hits', 1);
        const mon = db.prepare('SELECT * FROM world_monsters WHERE room_id = ? AND q = ? AND r = ?').get(sess.room_id, sess.target_q, sess.target_r);
        if (!mon) throw new Error('這隻魔物剛被別人搶先擊殺了！');
        let bossDefeated = false, bossLootMsg = '', log = null;
        if (mon.hp - damage <= 0) {
          bossDefeated = true;
          goldReward += mon.reward_gold;
          const pool = ['witch_wand', 'gold_portal', 'terrain_chest', 'angel_shield', 'voucher_1000'];
          const d = pool[Math.floor(Math.random() * pool.length)];
          addItemToInventory(u.id, d, 1);
          bossLootMsg = '🏆 擊殺 ' + mon.icon + mon.name + '！額外獲得 🪙' + mon.reward_gold + ' ＋ ' + ITEM_MAP[d].icon + ITEM_MAP[d].name + '×1！';
          db.prepare('DELETE FROM world_monsters WHERE room_id = ? AND q = ? AND r = ?').run(sess.room_id, sess.target_q, sess.target_r);
          ensureWorldMonsters(sess.room_id);
          log = addBattleLog(sess.room_id, 'boss', u.username, actorColor, '🏆 討伐擊殺了野生魔物 ' + mon.icon + mon.name + '！', sess.target_q, sess.target_r);
        } else {
          db.prepare('UPDATE world_monsters SET hp = ? WHERE room_id = ? AND q = ? AND r = ?').run(mon.hp - damage, sess.room_id, sess.target_q, sess.target_r);
        }
        const newGold = u.gold + goldReward;
        db.prepare('UPDATE users SET combo = ?, gold = ? WHERE id = ?').run(newCombo, newGold, u.id);
        const allMonsters = db.prepare('SELECT * FROM world_monsters WHERE room_id = ?').all(sess.room_id);
        return {
          roomId: sess.room_id, isCorrect: true, correctIdx: qRow.correct_idx, explanation: qRow.explanation,
          combo: newCombo, gold: newGold, goldReward, damage, captured: bossDefeated, bossLootMsg,
          actionType: 'BOSS', monsters: allMonsters, inventory: getUserInventory(u.id),
          missionBundle: getMissionBundle(u.id, sess.room_id), log,
          monsterBroadcast: {
            roomId: sess.room_id, attackerId: u.id, attackerName: u.username,
            srcQ: sess.src_q, srcR: sess.src_r, targetQ: sess.target_q, targetR: sess.target_r,
            monsterName: mon.icon + mon.name, damage, defeated: bossDefeated, monsters: allMonsters
          }
        };
      }

      const newGold = u.gold + goldReward;
      db.prepare('UPDATE users SET combo = ?, gold = ? WHERE id = ?').run(newCombo, newGold, u.id);
      let captured = false, log = null, healAmount = 0, evolveMeta = {};

      if (sess.action_type === 'ATTACK') {
        const tile = db.prepare('SELECT * FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(sess.room_id, sess.target_q, sess.target_r);
        if (!tile) throw new Error('目標已不存在');
        const prevOwner = tile.owner_id ? db.prepare('SELECT username FROM users WHERE id = ?').get(tile.owner_id)?.username : null;
        if (tile.hp - damage <= 0) {
          captured = true;
          db.prepare('UPDATE hex_tiles SET owner_id = ?, hp = 100, max_hp = 100, deco = NULL, terrain_tier = 0, terrain_stage = NULL, shield_until = ? WHERE room_id = ? AND q = ? AND r = ?')
            .run(u.id, Date.now() + 45000, sess.room_id, sess.target_q, sess.target_r);
          log = addBattleLog(
            sess.room_id, 'capture', u.username, actorColor,
            prevOwner
              ? ('⚔️ 攻陷了「' + prevOwner + '」在 (' + sess.target_q + ',' + sess.target_r + ') 的領地！')
              : ('🚩 佔領了無主領地 (' + sess.target_q + ',' + sess.target_r + ')！'),
            sess.target_q, sess.target_r
          );
        } else {
          db.prepare('UPDATE hex_tiles SET hp = ? WHERE room_id = ? AND q = ? AND r = ?').run(tile.hp - damage, sess.room_id, sess.target_q, sess.target_r);
        }
      } else if (sess.action_type === 'RECLAIM') {
        captured = true;
        incStat(u.id, 'reclaims', 1);
        if (db.prepare('SELECT 1 FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(sess.room_id, sess.target_q, sess.target_r)) {
          throw new Error('此海域已被搶先填海！');
        }
        db.prepare('INSERT INTO hex_tiles (room_id, q, r, terrain, owner_id, is_reclaimed, hp, max_hp, shield_until) VALUES (?, ?, ?, ?, ?, 1, 100, 100, ?)')
          .run(sess.room_id, sess.target_q, sess.target_r, sess.reclaim_terrain || 'grass', u.id, Date.now() + 45000);
        log = addBattleLog(sess.room_id, 'reclaim', u.username, actorColor, '🏝️ 填海造陸開拓了 (' + sess.target_q + ',' + sess.target_r + ')！', sess.target_q, sess.target_r);
      } else if (sess.action_type === 'TRAIN') {
        incStat(u.id, 'trains', 1);
        const tile = db.prepare('SELECT owner_id, hp, max_hp FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(sess.room_id, sess.target_q, sess.target_r);
        if (tile && isFriendlyOwner(sess.room_id, u.id, tile.owner_id)) {
          const nm = Math.min(700, tile.max_hp + 60);
          const nh = Math.min(nm, tile.hp + 60);
          healAmount = nh - tile.hp;
          db.prepare('UPDATE hex_tiles SET hp = ?, max_hp = ? WHERE room_id = ? AND q = ? AND r = ?')
            .run(nh, nm, sess.room_id, sess.target_q, sess.target_r);
        }
      } else if (sess.action_type === 'REPAIR') {
        incStat(u.id, 'trains', 1);
        const tile = db.prepare('SELECT owner_id, hp, max_hp FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ?').get(sess.room_id, sess.target_q, sess.target_r);
        if (tile && isFriendlyOwner(sess.room_id, u.id, tile.owner_id)) {
          const nh = Math.min(tile.max_hp, tile.hp + 140);
          healAmount = Math.max(20, nh - tile.hp);
          db.prepare('UPDATE hex_tiles SET hp = ? WHERE room_id = ? AND q = ? AND r = ?')
            .run(nh, sess.room_id, sess.target_q, sess.target_r);
        }
      } else if (sess.action_type === 'EVOLVE') {
        incStat(u.id, 'evolves', 1);
        const tile = db.prepare('SELECT * FROM hex_tiles WHERE room_id = ? AND q = ? AND r = ? AND owner_id = ?').get(sess.room_id, sess.target_q, sess.target_r, u.id);
        if (tile && Number(tile.terrain_tier || 0) < 3) {
          const curTier = Number(tile.terrain_tier || 0);
          const nextTier = tile.terrain === 'golden' ? 3 : curTier + 1;
          const curStage = getTerrainStageInfo(tile.terrain, curTier);
          const nextStage = getTerrainStageInfo(tile.terrain, nextTier);
          const hpDelta = Math.max(40, nextStage.hpBonus - curStage.hpBonus);
          const nm = Math.min(700, tile.max_hp + hpDelta);
          const nh = Math.min(nm, tile.hp + hpDelta + 40);
          db.prepare('UPDATE hex_tiles SET terrain_tier = ?, terrain_stage = ?, deco = ?, max_hp = ?, hp = ? WHERE room_id = ? AND q = ? AND r = ?')
            .run(nextTier, nextStage.id, nextStage.id, nm, nh, sess.room_id, sess.target_q, sess.target_r);
          evolveMeta = { tier: nextTier, stageName: nextStage.name, stageIcon: nextStage.icon, hpDelta };
          if (nextTier >= 2) {
            log = addBattleLog(sess.room_id, 'capture', u.username, actorColor, '🌟 答題施工完成！在 (' + sess.target_q + ',' + sess.target_r + ') 進化出 ' + '★'.repeat(nextTier) + nextStage.icon + nextStage.name + '！', sess.target_q, sess.target_r);
          }
        }
      }

      const updatedTile = getTileWithOwner(sess.room_id, sess.target_q, sess.target_r);
      return {
        roomId: sess.room_id, isCorrect: true, correctIdx: qRow.correct_idx, explanation: qRow.explanation,
        combo: newCombo, gold: newGold, goldReward, damage, captured, healAmount, ...evolveMeta,
        actionType: sess.action_type, tile: updatedTile,
        missionBundle: getMissionBundle(u.id, sess.room_id), log,
        broadcast: {
          roomId: sess.room_id, attackerId: u.id, attackerName: u.username,
          srcQ: sess.src_q, srcR: sess.src_r, actionType: sess.action_type,
          damage, captured, healAmount, ...evolveMeta, combo: newCombo, tile: updatedTile, leaderboard: getLeaderboard(sess.room_id)
        }
      };
    });

    if (out.broadcast) io.to('room:' + out.roomId).emit('tile:event', out.broadcast);
    if (out.monsterBroadcast) io.to('room:' + out.roomId).emit('monster:event', out.monsterBroadcast);
    if (out.log) io.to('room:' + out.roomId).emit('battle:log', out.log);
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n🚀 HexQuiz MMO v7（多房間／聯盟組隊／限時賽／即時戰報／持久化 DB）已啟動！');
  console.log('💾 資料庫路徑：' + DB_PATH);
  console.log('🔐 Google 登入／綁定：' + (SUPABASE_URL ? '已啟用（Supabase OAuth，與魚堡同源）' : '未設定'));
  console.log('👩‍🏫 教師驗證碼：' + (process.env.TEACHER_CODE ? '[由環境變數 TEACHER_CODE 設定]' : TEACHER_CODE + '（正式上線請透過環境變數 TEACHER_CODE 修改）'));
  console.log('👉 請用瀏覽器打開：http://localhost:' + PORT + '\n');
});

function shutdown(signal) {
  console.log('\n🛑 收到 ' + signal + '，正在安全關閉伺服器與寫入資料庫...');
  server.close(() => {
    try { db.close(); } catch {}
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
