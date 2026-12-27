// HexQuiz MMO v7 Frontend Engine
// 2.5D Hex Canvas + Touch/Pinch Controls + Interactive Minimap + Rooms/Teams/Timers + Live Battle Feed

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// --- Web Audio SFX ---
let audioCtx = null, sfxEnabled = true;
function ensureAudio() {
  if (!sfxEnabled) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function toggleSFX() {
  sfxEnabled = !sfxEnabled;
  document.getElementById('sfxIconOn').style.display = sfxEnabled ? 'block' : 'none';
  document.getElementById('sfxIconOff').style.display = sfxEnabled ? 'none' : 'block';
  document.getElementById('sfxLabel').textContent = sfxEnabled ? '音效' : '靜音';
}
function playWhoosh() {
  const ac = ensureAudio(); if (!ac) return;
  const n = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(240, n); o.frequency.exponentialRampToValueAtTime(760, n + 0.16);
  g.gain.setValueAtTime(0.001, n); g.gain.linearRampToValueAtTime(0.14, n + 0.05); g.gain.exponentialRampToValueAtTime(0.001, n + 0.22);
  o.connect(g); g.connect(ac.destination); o.start(n); o.stop(n + 0.24);
}
function playHeavyImpact(crit) {
  const ac = ensureAudio(); if (!ac) return;
  const n = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(crit ? 190 : 155, n); o.frequency.exponentialRampToValueAtTime(34, n + 0.26);
  g.gain.setValueAtTime(0.42, n); g.gain.exponentialRampToValueAtTime(0.001, n + 0.3);
  o.connect(g); g.connect(ac.destination); o.start(n); o.stop(n + 0.32);
}
function playWaterSplashRise() {
  const ac = ensureAudio(); if (!ac) return;
  const n = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(85, n); o.frequency.exponentialRampToValueAtTime(185, n + 0.22);
  g.gain.setValueAtTime(0.28, n); g.gain.exponentialRampToValueAtTime(0.001, n + 0.26);
  o.connect(g); g.connect(ac.destination); o.start(n); o.stop(n + 0.28);
}
function playCaptureFanfare() {
  const ac = ensureAudio(); if (!ac) return;
  const n = ac.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = n + i * 0.065;
    o.type = 'triangle'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.32);
  });
}
function playWrongThud() {
  const ac = ensureAudio(); if (!ac) return;
  const n = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(170, n); o.frequency.linearRampToValueAtTime(105, n + 0.2);
  g.gain.setValueAtTime(0.12, n); g.gain.exponentialRampToValueAtTime(0.001, n + 0.22);
  o.connect(g); g.connect(ac.destination); o.start(n); o.stop(n + 0.24);
}
function playRepairChime() {
  const ac = ensureAudio(); if (!ac) return;
  const n = ac.currentTime;
  [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = n + i * 0.055;
    o.type = 'sine'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.14, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.38);
  });
}
function playEvolutionFanfare() {
  const ac = ensureAudio(); if (!ac) return;
  const n = ac.currentTime;
  [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = n + i * 0.06;
    o.type = i >= 3 ? 'triangle' : 'sine'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.48);
  });
}
function playShieldHum() {
  const ac = ensureAudio(); if (!ac) return;
  const n = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(320, n); o.frequency.exponentialRampToValueAtTime(640, n + 0.25);
  g.gain.setValueAtTime(0.14, n); g.gain.exponentialRampToValueAtTime(0.001, n + 0.35);
  o.connect(g); g.connect(ac.destination); o.start(n); o.stop(n + 0.37);
}

// --- Hex Geometry & Sprites ---
const HEX_SIZE = 46, Y_SCALE = 0.76, TILE_DEPTH = 21, LIP_HEIGHT = 6, SQRT3 = Math.sqrt(3);
const EDGE_TO_DIR = [{q:1,r:0},{q:0,r:1},{q:-1,r:1},{q:-1,r:0},{q:0,r:-1},{q:1,r:-1}];
const UNIT_HEX_PTS = Array.from({ length: 6 }, (_, i) => ({ x: Math.cos(Math.PI / 3 * i), y: Math.sin(Math.PI / 3 * i) * Y_SCALE }));
const hexKey = (q, r) => q + ',' + r;
const hexDistance = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;
const hexToPixel = (q, r) => ({ x: HEX_SIZE * (1.5 * q), y: HEX_SIZE * (SQRT3 / 2 * q + SQRT3 * r) * Y_SCALE });
function axialRound(fq, fr) {
  const fs = -fq - fr; let q = Math.round(fq), r = Math.round(fr), s = Math.round(fs);
  const qd = Math.abs(q - fq), rd = Math.abs(r - fr), sd = Math.abs(s - fs);
  if (qd > rd && qd > sd) q = -r - s; else if (rd > sd) r = -q - s;
  return { q, r };
}
const pixelToHex = (wx, wy) => axialRound((2 / 3 * wx) / HEX_SIZE, (-1 / 3 * wx + SQRT3 / 3 * (wy / Y_SCALE)) / HEX_SIZE);
function traceHexAt(g, cx, cy, size) {
  g.beginPath();
  g.moveTo(cx + UNIT_HEX_PTS[0].x * size, cy + UNIT_HEX_PTS[0].y * size);
  for (let i = 1; i < 6; i++) g.lineTo(cx + UNIT_HEX_PTS[i].x * size, cy + UNIT_HEX_PTS[i].y * size);
  g.closePath();
}

const TERRAINS = {
  grass:  { name:'翡翠草原', icon:'🌿', topLight:'#b4ee62', topMid:'#8ad442', topDark:'#69b52d', lipL:'#6eb82c', lipB:'#5a9c21', lipR:'#488018', cliffL:'#ad7a4d', cliffB:'#8f6039', cliffR:'#704828', strata:'rgba(255,224,178,0.16)' },
  snow:   { name:'阿爾卑斯雪林', icon:'❄️', topLight:'#ffffff', topMid:'#eaf5fa', topDark:'#cde3ef', lipL:'#cce2ee', lipB:'#aecad9', lipR:'#91b2c4', cliffL:'#8ea4b3', cliffB:'#718898', cliffR:'#566b7a', strata:'rgba(225,245,254,0.22)' },
  desert: { name:'暖陽金沙', icon:'🌵', topLight:'#fff0c4', topMid:'#f5d78e', topDark:'#dfb662', lipL:'#d9b05d', lipB:'#c49947', lipR:'#a87e34', cliffL:'#d18c4a', cliffB:'#b37034', cliffR:'#8f5522', strata:'rgba(255,236,179,0.22)' },
  rock:   { name:'晶石高地', icon:'💎', topLight:'#d5d8ce', topMid:'#b5baa9', topDark:'#949a89', lipL:'#8c947f', lipB:'#747d68', lipR:'#5e6653', cliffL:'#7b8287', cliffB:'#61686e', cliffR:'#4b5157', strata:'rgba(207,216,220,0.18)' },
  sakura: { name:'粉櫻花原', icon:'🌸', topLight:'#fff1f7', topMid:'#ffd0e5', topDark:'#f2a6c7', lipL:'#e793b8', lipB:'#d478a1', lipR:'#b85e87', cliffL:'#9c6855', cliffB:'#7d5041', cliffR:'#613b2f', strata:'rgba(255,228,240,0.25)' },
  golden: { name:'輝金聖土', icon:'☀️', topLight:'#fef9c3', topMid:'#fde047', topDark:'#eab308', lipL:'#ca8a04', lipB:'#a16207', lipR:'#854d0e', cliffL:'#b45309', cliffB:'#92400e', cliffR:'#78350f', strata:'rgba(254,243,199,0.32)' }
};
const BASE_RECLAIM_TERRAINS = ['grass', 'snow', 'desert', 'rock'];
const CAT_LABELS = [
  { id:'terrain', label:'✨ 地形卡進化' }, { id:'land', label:'🛡️ 土地修復' }, { id:'energy', label:'⚡ 能量' },
  { id:'attack', label:'💣 攻擊怪獸' }, { id:'wild', label:'🌀 野地傳送' }, { id:'special', label:'🎁 寶箱增益' }, { id:'deco', label:'🏰 裝飾' }
];

const SPRITE_W = 120, SPRITE_H = 122, SPRITE_CX = 60, SPRITE_CY = 54;
const SHORE_W = 140, SHORE_H = 114, SHORE_CX = 70, SHORE_CY = 48;
const SPRITE_DPR = Math.min(2, window.devicePixelRatio || 1);
const SPRITES = { terrains: {}, shrineBase: null, shoreFoam: null, shoreShadow: null };

function makeOffscreen(w, h) {
  const c = document.createElement('canvas'); c.width = w * SPRITE_DPR; c.height = h * SPRITE_DPR;
  const g = c.getContext('2d'); g.setTransform(SPRITE_DPR, 0, 0, SPRITE_DPR, 0, 0); return { c, g };
}
function drawStaticSnowPine(g, x, y, s = 1) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.ellipse(1, 3, 10, 4.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#5d4037'; g.fillRect(-2.2, -2, 4.4, 5.5);
  for (const tr of [{ y: -2, w: 11.5, h: 11.5 }, { y: -9.5, w: 9.2, h: 10 }, { y: -15.5, w: 6.8, h: 8.5 }]) {
    g.fillStyle = '#1b5e20'; g.beginPath(); g.moveTo(0, tr.y - tr.h); g.lineTo(-tr.w, tr.y); g.lineTo(tr.w, tr.y); g.closePath(); g.fill();
    g.fillStyle = '#2e7d32'; g.beginPath(); g.moveTo(0, tr.y - tr.h); g.lineTo(-tr.w, tr.y); g.lineTo(0, tr.y); g.closePath(); g.fill();
    g.fillStyle = '#f4fbff'; g.beginPath(); g.moveTo(0, tr.y - tr.h); g.lineTo(-tr.w * 0.56, tr.y - tr.h * 0.42); g.lineTo(0, tr.y - tr.h * 0.25); g.lineTo(tr.w * 0.56, tr.y - tr.h * 0.42); g.closePath(); g.fill();
  }
  g.restore();
}
function bakeTileSprite(tKey, variant, isShrine = false) {
  const { c, g } = makeOffscreen(SPRITE_W, SPRITE_H), tInfo = TERRAINS[tKey];
  const cx = SPRITE_CX, cy = SPRITE_CY;
  const pts = UNIT_HEX_PTS.map(u => ({ x: cx + u.x * (HEX_SIZE - 0.5), y: cy + u.y * (HEX_SIZE - 0.5) }));
  [{ a: pts[3], b: pts[2], lip: tInfo.lipL, cliff: tInfo.cliffL }, { a: pts[2], b: pts[1], lip: tInfo.lipB, cliff: tInfo.cliffB }, { a: pts[1], b: pts[0], lip: tInfo.lipR, cliff: tInfo.cliffR }].forEach(f => {
    g.beginPath(); g.moveTo(f.a.x, f.a.y + LIP_HEIGHT - 1); g.lineTo(f.b.x, f.b.y + LIP_HEIGHT - 1); g.lineTo(f.b.x, f.b.y + TILE_DEPTH); g.lineTo(f.a.x, f.a.y + TILE_DEPTH); g.closePath(); g.fillStyle = f.cliff; g.fill();
    g.beginPath(); g.moveTo(f.a.x, f.a.y + LIP_HEIGHT + 6); g.lineTo(f.b.x, f.b.y + LIP_HEIGHT + 6); g.lineTo(f.b.x, f.b.y + LIP_HEIGHT + 9.5); g.lineTo(f.a.x, f.a.y + LIP_HEIGHT + 9.5); g.closePath(); g.fillStyle = tInfo.strata; g.fill();
    const mx = (f.a.x + f.b.x) / 2, my = (f.a.y + f.b.y) / 2;
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(f.a.x, f.a.y + LIP_HEIGHT + 1.2); g.lineTo(f.b.x, f.b.y + LIP_HEIGHT + 1.2); g.stroke();
    g.beginPath(); g.moveTo(f.a.x, f.a.y); g.lineTo(f.b.x, f.b.y); g.lineTo(f.b.x, f.b.y + LIP_HEIGHT); g.quadraticCurveTo(mx, my + LIP_HEIGHT + 2.8, f.a.x, f.a.y + LIP_HEIGHT); g.closePath(); g.fillStyle = f.lip; g.fill();
  });
  traceHexAt(g, cx, cy, HEX_SIZE - 0.5);
  const gr = g.createLinearGradient(cx - HEX_SIZE, cy - HEX_SIZE * 0.75, cx + HEX_SIZE, cy + HEX_SIZE * 0.75);
  if (isShrine) { gr.addColorStop(0, '#fff0f7'); gr.addColorStop(0.5, '#ffd4e7'); gr.addColorStop(1, '#f2a6c7'); }
  else { gr.addColorStop(0, tInfo.topLight); gr.addColorStop(0.55, tInfo.topMid); gr.addColorStop(1, tInfo.topDark); }
  g.fillStyle = gr; g.fill();
  g.strokeStyle = 'rgba(255,253,240,0.62)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(pts[3].x, pts[3].y); g.lineTo(pts[4].x, pts[4].y); g.lineTo(pts[5].x, pts[5].y); g.lineTo(pts[0].x, pts[0].y); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.15)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(pts[0].x, pts[0].y); g.lineTo(pts[1].x, pts[1].y); g.lineTo(pts[2].x, pts[2].y); g.lineTo(pts[3].x, pts[3].y); g.stroke();
  if (variant >= 0) {
    if (tKey === 'snow') { drawStaticSnowPine(g, cx + 11, cy + 3, 1.05); if (variant !== 2) drawStaticSnowPine(g, cx - 2, cy - 8, 0.78); }
    else if (tKey === 'desert') { const x = cx + 9, y = cy + 4; g.fillStyle = '#2e7d32'; g.fillRect(x - 3, y - 17, 6, 18); g.fillRect(x - 9, y - 10, 6, 3.5); g.fillRect(x - 9, y - 16, 3.5, 7); g.fillRect(x + 3, y - 8, 6, 3.5); g.fillRect(x + 6, y - 13.5, 3.5, 6.5); g.fillStyle = '#ff80ab'; g.beginPath(); g.arc(x, y - 18, 2.4, 0, Math.PI * 2); g.fill(); }
    else if (tKey === 'grass') { const tx = cx + 11, ty = cy + 3; g.fillStyle = '#6d4c41'; g.fillRect(tx - 2, ty - 6, 4, 9); g.fillStyle = '#2e7d32'; g.beginPath(); g.arc(tx, ty - 10, 8.5, 0, Math.PI * 2); g.fill(); g.fillStyle = '#55b53d'; g.beginPath(); g.arc(tx - 2, ty - 12, 6.8, 0, Math.PI * 2); g.fill(); }
    else if (tKey === 'rock') { const rx = cx + 9, ry = cy + 4; g.fillStyle = '#607d8b'; g.beginPath(); g.moveTo(rx - 10, ry + 2); g.lineTo(rx - 3, ry - 11); g.lineTo(rx + 6, ry - 6); g.lineTo(rx + 10, ry + 2); g.closePath(); g.fill(); g.fillStyle = '#4fc3f7'; g.beginPath(); g.moveTo(rx + 3, ry - 4); g.lineTo(rx + 6, ry - 14); g.lineTo(rx + 9, ry - 3); g.closePath(); g.fill(); }
    else if (tKey === 'sakura') { const sx = cx + 10, sy = cy + 3; g.fillStyle = '#6d4c41'; g.fillRect(sx - 2, sy - 7, 4, 9); g.fillStyle = '#f472b6'; g.beginPath(); g.arc(sx, sy - 11, 8, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fbcfe8'; g.beginPath(); g.arc(sx - 3, sy - 13, 5.5, 0, Math.PI * 2); g.fill(); }
    else if (tKey === 'golden') { g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(cx + 12, cy - 6, 3.2, 0, Math.PI * 2); g.arc(cx - 10, cy + 5, 2.2, 0, Math.PI * 2); g.fill(); }
  }
  return c;
}
function initSprites() {
  for (const k of Object.keys(TERRAINS)) SPRITES.terrains[k] = { clean: bakeTileSprite(k, -1), variants: [0, 1, 2].map(v => bakeTileSprite(k, v)) };
  SPRITES.shrineBase = bakeTileSprite('sakura', -1);
  const f = makeOffscreen(SHORE_W, SHORE_H); f.g.fillStyle = 'rgba(178,250,255,0.25)'; traceHexAt(f.g, SHORE_CX, SHORE_CY + TILE_DEPTH + 3, HEX_SIZE + 11.5); f.g.fill(); f.g.fillStyle = 'rgba(255,255,255,0.46)'; traceHexAt(f.g, SHORE_CX, SHORE_CY + TILE_DEPTH + 2, HEX_SIZE + 5.5); f.g.fill(); SPRITES.shoreFoam = f.c;
  const s = makeOffscreen(SHORE_W, SHORE_H); s.g.fillStyle = 'rgba(8,58,74,0.42)'; traceHexAt(s.g, SHORE_CX + 2.5, SHORE_CY + TILE_DEPTH + 4.5, HEX_SIZE + 1.2); s.g.fill(); SPRITES.shoreShadow = s.c;
}
function assignSprite(t) {
  const bank = SPRITES.terrains[t.terrain] || SPRITES.terrains.grass;
  t.sprite = (t.deco === 'shrine' || t.deco === 'sakura_shrine' || t.deco === 'sakura_temple')
    ? SPRITES.shrineBase
    : (t.deco ? bank.clean : bank.variants[t.variant]);
}

// --- Global State ---
const urlRoomParam = new URLSearchParams(window.location.search).get('room');
const initialRoomId = (urlRoomParam || localStorage.getItem('hexquiz_room') || 'global').trim() || 'global';

const state = {
  token: localStorage.getItem('hexquiz_token') || null,
  roomId: initialRoomId,
  room: null,
  serverClockOffset: 0,
  user: null,
  catalog: [],
  catalogMap: {},
  evolutions: {},
  inventory: {},
  buffs: {},
  missionBundle: null,
  monsters: new Map(),
  protectedOceans: new Map(),
  battleLogs: [],
  categories: [],
  worldRadius: 14,
  tiles: new Map(),
  sortedTiles: [],
  expandableOcean: [],
  expandableOceanMap: new Map(),
  reclaimTerrainChoice: 'grass',
  cam: {
    x: 0, y: 0, zoom: 0.9,
    targetX: null, targetY: null, targetZoom: null,
    vx: 0, vy: 0,
    wheelZoomTarget: null, wheelAnchorWorld: null, wheelAnchorScreen: null,
    shake: 0
  },
  hitStopFrames: 0,
  screenFlashAlpha: 0,
  screenFlashColor: '#fff',
  hoveredHex: null,
  lastHoverKey: '',
  pressedHex: null,
  selectedCoordKey: null,
  selectedHex: null,
  focusedOwnerId: null,
  targetingItem: null,
  gestureMode: 'idle',
  projectiles: [],
  particles: [],
  slashes: [],
  shockwaves: [],
  tapRipples: [],
  healCrosses: [],
  starParticles: [],
  lightBeams: [],
  floatingTexts: [],
  wrongLogs: [],
  activeQuiz: null,
  pendingFX: null,
  restReadyAt: 0,
  minimapVisible: window.innerWidth > 680,
  googleConfig: { googleEnabled: false, googleClientId: null }
};

if (!state.minimapVisible) {
  document.getElementById('minimapCard').classList.add('mobile-hidden');
}

async function api(url, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = 'Bearer ' + state.token;
  const r = await fetch(url, { ...opts, headers });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || '伺服器錯誤');
  return data;
}

function isTileFriendly(tile) {
  if (!tile || !tile.owner_id || !state.user) return false;
  if (Number(tile.owner_id) === Number(state.user.id)) return true;
  if (state.room?.team_mode === 'teams' && state.user.team_id && tile.owner_team === state.user.team_id) return true;
  return false;
}

// --- Auth, Saved Quick-Login Accounts & Role Onboarding ---
const SAVED_ACCOUNTS_KEY = 'hexquiz_saved_accounts_v1';
let authMode = 'register', regRole = 'student', onboardingRole = 'student';

function getSavedAccounts() {
  try {
    const arr = JSON.parse(localStorage.getItem(SAVED_ACCOUNTS_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function saveAccountToHistory(user, token) {
  if (!user || !token) return;
  const list = getSavedAccounts().filter(a => Number(a.id) !== Number(user.id));
  list.unshift({
    id: user.id,
    username: user.username,
    role: user.role || 'student',
    avatar_url: user.avatar_url || null,
    flag_color: user.flag_color || '#2563eb',
    google_email: user.google_email || null,
    google_bound: Boolean(user.google_bound),
    token,
    lastUsedAt: Date.now()
  });
  try { localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(list.slice(0, 5))); } catch {}
}

function removeSavedAccount(id) {
  const list = getSavedAccounts().filter(a => Number(a.id) !== Number(id));
  try { localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(list)); } catch {}
  renderSavedAccounts();
}

function renderSavedAccounts() {
  const wrap = document.getElementById('savedAccountsWrap');
  const listEl = document.getElementById('savedAccountsList');
  if (!wrap || !listEl) return;
  const list = getSavedAccounts();
  if (!list.length) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'block';
  listEl.innerHTML = list.map(a => {
    const av = a.avatar_url
      ? '<img class="google-avatar" src="' + escHtml(a.avatar_url) + '" alt="" referrerpolicy="no-referrer" />'
      : '<span class="lb-dot" style="width:22px;height:22px;background:' + escHtml(a.flag_color) + ';display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;">' + escHtml((a.username || '?')[0]) + '</span>';
    const roleTag = a.role === 'teacher' ? '👩‍🏫 老師' : '🎓 學生';
    const sub = a.google_email ? ('G ' + a.google_email) : '本地帳號';
    return '<div class="saved-account-row">' +
      '<button type="button" class="saved-account-btn" onclick="quickLoginAccount(' + Number(a.id) + ')">' +
        av +
        '<div style="min-width:0;flex:1;">' +
          '<div style="font-size:13.5px;font-weight:800;display:flex;align-items:center;gap:6px;"><span>' + escHtml(a.username) + '</span><span style="font-size:10.5px;color:#4ade80;">' + roleTag + '</span></div>' +
          '<div style="font-size:11px;color:#94a3b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(sub) + '</div>' +
        '</div>' +
        '<span style="font-size:11.5px;font-weight:800;color:#fbbf24;">快速登入 →</span>' +
      '</button>' +
      '<button type="button" class="saved-account-del" title="移除此紀錄" onclick="removeSavedAccount(' + Number(a.id) + ')">✕</button>' +
    '</div>';
  }).join('');
}

async function quickLoginAccount(id) {
  const acc = getSavedAccounts().find(a => Number(a.id) === Number(id));
  if (!acc) return;
  document.getElementById('authErr').textContent = '';
  try {
    state.token = acc.token;
    localStorage.setItem('hexquiz_token', acc.token);
    await loadWorldAndProfile();
    saveAccountToHistory(state.user, state.token);
    document.getElementById('authModal').style.display = 'none';
    centerOnHome(false);
    playCaptureFanfare();
    showToast('⚡ 已快速登入「' + state.user.username + '」！');
    openOnboardingIfNeeded();
  } catch {
    state.token = null;
    localStorage.removeItem('hexquiz_token');
    if (acc.google_bound) {
      showToast('此快速登入憑證已過期，正在為您重新驗證 Google...');
      startGoogleOAuth('login');
    } else {
      setAuthMode('login');
      document.getElementById('authUser').value = acc.username;
      document.getElementById('authErr').textContent = '先前登入憑證已過期，請重新輸入密碼登入。';
    }
  }
}

function setRegRole(role) {
  regRole = role === 'teacher' ? 'teacher' : 'student';
  document.getElementById('regRoleStudent')?.classList.toggle('active', regRole === 'student');
  document.getElementById('regRoleTeacher')?.classList.toggle('active', regRole === 'teacher');
  const tcWrap = document.getElementById('teacherCodeRegWrap');
  if (tcWrap) tcWrap.style.display = (authMode === 'register' && regRole === 'teacher' && state.googleConfig.strictTeacherCode) ? 'block' : 'none';
}

function setAuthMode(m) {
  authMode = m;
  document.getElementById('tabReg').classList.toggle('active', m === 'register');
  document.getElementById('tabLogin').classList.toggle('active', m === 'login');
  const roleWrap = document.getElementById('regRolePickWrap');
  if (roleWrap) roleWrap.style.display = m === 'register' ? 'grid' : 'none';
  setRegRole(regRole);
  document.getElementById('authSubmitBtn').textContent = m === 'register' ? '🚩 建立我的 7 格王國並領取新手禮包！' : '⚔️ 登入回到我的王國';
  document.getElementById('authErr').textContent = '';
}
if (urlRoomParam && urlRoomParam.toLowerCase() !== 'global') {
  document.getElementById('authRoomHint').textContent = '受邀加入房間代碼：' + urlRoomParam.toUpperCase();
}

function openOnboardingIfNeeded() {
  if (!state.user || state.user.role_selected !== false) return;
  onboardingRole = state.user.role === 'teacher' ? 'teacher' : 'student';
  document.getElementById('onboardNameInput').value = state.user.username || '';
  document.getElementById('onboardErr').textContent = '';
  selectOnboardingRole(onboardingRole);
  document.getElementById('onboardingModal').style.display = 'flex';
}

function selectOnboardingRole(role) {
  onboardingRole = role === 'teacher' ? 'teacher' : 'student';
  document.getElementById('onboardStudentCard').classList.toggle('selected', onboardingRole === 'student');
  document.getElementById('onboardTeacherCard').classList.toggle('selected', onboardingRole === 'teacher');
  document.getElementById('onboardTeacherCodeWrap').style.display =
    (onboardingRole === 'teacher' && state.googleConfig.strictTeacherCode) ? 'block' : 'none';
}

async function submitOnboardingRole() {
  const username = document.getElementById('onboardNameInput').value.trim();
  const teacherCode = document.getElementById('onboardTeacherCode').value.trim();
  document.getElementById('onboardErr').textContent = '';
  try {
    const res = await api('/api/auth/complete-onboarding', {
      method: 'POST',
      body: JSON.stringify({ role: onboardingRole, username, teacherCode, roomId: state.roomId })
    });
    if (res.token) {
      state.token = res.token;
      localStorage.setItem('hexquiz_token', res.token);
    }
    state.user = res.user;
    saveAccountToHistory(state.user, state.token);
    document.getElementById('onboardingModal').style.display = 'none';
    updateHUD();
    playEvolutionFanfare();
    showToast(res.message);
  } catch (e) {
    document.getElementById('onboardErr').textContent = e.message;
  }
}

async function submitAuth() {
  const username = document.getElementById('authUser').value.trim();
  const password = document.getElementById('authPass').value;
  const teacherCode = document.getElementById('authTeacherCode').value.trim();
  document.getElementById('authErr').textContent = '';
  try {
    const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const data = await api(endpoint, {
      method: 'POST',
      body: JSON.stringify({ username, password, role: regRole, teacherCode, roomId: state.roomId })
    });
    state.token = data.token;
    state.user = data.user;
    state.roomId = data.roomId || 'global';
    localStorage.setItem('hexquiz_token', data.token);
    localStorage.setItem('hexquiz_room', state.roomId);
    saveAccountToHistory(state.user, state.token);
    document.getElementById('authModal').style.display = 'none';
    await loadWorldAndProfile();
    centerOnHome(false);
    showToast('🏰 歡迎領主「' + state.user.username + '」！已進入「' + (state.room?.name || '戰場') + '」');
    openOnboardingIfNeeded();
  } catch (e) {
    document.getElementById('authErr').textContent = e.message;
  }
}
function logout() {
  if (state.user && state.token) saveAccountToHistory(state.user, state.token);
  localStorage.removeItem('hexquiz_token');
  location.reload();
}

// --- Categories, Tiles & World Sync ---
function syncCategoriesDropdown(cats) {
  state.categories = cats || [];
  const sel = document.getElementById('chapterSelect');
  const prev = sel.value;
  const locked = state.room?.category_filter && state.room.category_filter !== 'ALL';
  if (locked) {
    sel.innerHTML = '<option value="' + escHtml(state.room.category_filter) + '">🔒 鎖定：' + escHtml(state.room.category_filter) + '</option>';
    sel.disabled = true;
  } else {
    sel.disabled = false;
    sel.innerHTML = '<option value="ALL">全部綜合題庫</option>' +
      state.categories.map(c => '<option value="' + escHtml(c) + '">' + escHtml(c) + '</option>').join('');
    if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
  }
  const createSel = document.getElementById('newRoomCategory');
  if (createSel) {
    createSel.innerHTML = '<option value="ALL">不限科目（玩家自選）</option>' +
      state.categories.map(c => '<option value="' + escHtml(c) + '">' + escHtml(c) + '</option>').join('');
  }
}

function upsertClientTile(row, preserveAnim = true) {
  const k = hexKey(row.q, row.r), existing = state.tiles.get(k), px = hexToPixel(row.q, row.r);
  const tile = existing && preserveAnim ? existing : {
    key: k, q: row.q, r: row.r, x: px.x, y: px.y, variant: Math.abs(row.q * 7 + row.r * 13) % 3,
    displayHp: row.hp, trailHp: row.hp, trailDelay: 0, liftY: 0, bounceVel: 0,
    shakeTime: 0, flashAlpha: 0, flashColor: '#fff', crackAlpha: 0,
    hpBarScale: 1, hpBarShake: 0, hpBarFlash: 0, decoScale: 1, flagDrop: 0
  };
  tile.key = k;
  tile.terrain = row.terrain;
  tile.owner_id = row.owner_id ? Number(row.owner_id) : null;
  tile.owner_name = row.owner_name || null;
  tile.owner_team = row.owner_team || null;
  tile.owner_color = row.owner_color || '#37474f';
  tile.is_home_base = !!row.is_home_base;
  tile.is_reclaimed = !!row.is_reclaimed;
  tile.hp = row.hp;
  tile.max_hp = row.max_hp;
  tile.deco = row.deco || null;
  tile.terrain_tier = Number(row.terrain_tier || 0);
  tile.terrain_stage = row.terrain_stage || null;
  tile.shield_until = row.shield_until || 0;
  assignSprite(tile);
  if (!existing) { state.tiles.set(k, tile); state.sortedTiles.push(tile); }
  return tile;
}

function rebuildTerritoryCache() {
  state.expandableOcean = [];
  state.expandableOceanMap.clear();
  const maxR = state.worldRadius + 3;
  const isTeams = state.room?.team_mode === 'teams';
  for (const tile of state.tiles.values()) {
    let mask = 0, adjFriendly = false;
    const friendlySelf = isTileFriendly(tile);
    for (let i = 0; i < 6; i++) {
      const d = EDGE_TO_DIR[i], nq = tile.q + d.q, nr = tile.r + d.r, nk = hexKey(nq, nr), nb = state.tiles.get(nk);
      const sameBorderGroup = tile.owner_id && nb && (
        isTeams
          ? (tile.owner_team ? nb.owner_team === tile.owner_team : nb.owner_id === tile.owner_id)
          : (nb.owner_id === tile.owner_id)
      );
      if (tile.owner_id && !sameBorderGroup) mask |= (1 << i);
      if (nb && isTileFriendly(nb)) adjFriendly = true;
      if (friendlySelf && !nb && !state.expandableOceanMap.has(nk) && hexDistance({ q: 0, r: 0 }, { q: nq, r: nr }) <= maxR) {
        const px = hexToPixel(nq, nr), o = { q: nq, r: nr, x: px.x, y: px.y, key: nk };
        state.expandableOceanMap.set(nk, o);
        state.expandableOcean.push(o);
      }
    }
    tile.outerBorderMask = mask;
    tile.isAttackable = (!friendlySelf && adjFriendly);
  }
}

function syncMonsters(list) {
  state.monsters.clear();
  (list || []).forEach(m => state.monsters.set(hexKey(m.q, m.r), m));
}

function updateRoomUrl(roomId) {
  const url = new URL(window.location.href);
  if (roomId && roomId !== 'global') url.searchParams.set('room', roomId);
  else url.searchParams.delete('room');
  window.history.replaceState({}, '', url.toString());
}

async function loadWorldAndProfile() {
  let worldData;
  try {
    worldData = await api('/api/world?roomId=' + encodeURIComponent(state.roomId));
  } catch {
    state.roomId = 'global';
    localStorage.setItem('hexquiz_room', 'global');
    worldData = await api('/api/world?roomId=global');
  }
  const [meData, shopData] = await Promise.all([
    api('/api/me?roomId=' + encodeURIComponent(state.roomId)),
    api('/api/shop')
  ]);

  state.room = worldData.room;
  state.serverClockOffset = (worldData.serverTime || Date.now()) - Date.now();
  state.user = meData.user;
  state.restReadyAt = Date.now() + (meData.user.restCooldownLeftMs || 0);
  state.inventory = meData.inventory || {};
  state.buffs = meData.buffs || {};
  state.missionBundle = meData.missionBundle;
  state.wrongLogs = meData.wrongLogs || [];
  state.catalog = shopData.items;
  state.catalogMap = Object.fromEntries(shopData.items.map(i => [i.id, i]));
  state.evolutions = shopData.evolutions || {};
  if (state.user && state.token) saveAccountToHistory(state.user, state.token);
  state.worldRadius = worldData.radius;
  state.battleLogs = worldData.battleLogs || [];

  updateRoomUrl(state.room.id);
  socket.emit('room:subscribe', state.room.id);

  document.getElementById('roomNamePill').textContent = state.room.name;
  document.getElementById('roomCodeChip').textContent = state.room.id.toUpperCase();
  document.getElementById('onlineCountText').textContent = (worldData.onlineCount || 1) + ' 人在線';

  syncCategoriesDropdown(worldData.categories);
  syncMonsters(worldData.monsters);
  state.protectedOceans.clear();
  (worldData.protectedOceans || []).forEach(p => state.protectedOceans.set(hexKey(p.q, p.r), p));

  state.tiles.clear();
  state.sortedTiles = [];
  worldData.tiles.forEach(r => upsertClientTile(r, false));
  state.sortedTiles.sort((a, b) => a.y - b.y);

  rebuildTerritoryCache();
  renderLeaderboard(worldData.leaderboard);
  renderBattleFeed();
  updateHUD();
  updateMatchTimerUI();

  if (state.room.status === 'ended' && state.room.winner_summary) {
    showVictoryModal(state.room.winner_summary);
  }
}

// --- Leaderboard ---
function renderLeaderboard(lb) {
  const players = Array.isArray(lb) ? lb : (lb?.players || []);
  const teams = Array.isArray(lb) ? [] : (lb?.teams || []);
  const myId = state.user ? Number(state.user.id) : -1;
  let html = '';

  if (teams.length > 0) {
    const maxLand = Math.max(1, ...teams.map(t => t.land_count));
    html += '<div class="lb-section-title">聯盟戰力</div><div class="team-standings">';
    teams.forEach(t => {
      const pct = Math.round((t.land_count / maxLand) * 100);
      html += '<div class="team-bar-row">' +
        '<div class="team-bar-top"><span>' + escHtml(t.icon) + ' ' + escHtml(t.name) + ' (' + t.member_count + '人)</span><strong>' + t.land_count + ' 格</strong></div>' +
        '<div class="team-bar-track"><div class="team-bar-fill" style="width:' + pct + '%;background:' + escHtml(t.color) + '"></div></div>' +
      '</div>';
    });
    html += '</div>';
  }

  html += '<div class="lb-section-title">領主排行</div>';
  if (players.length === 0) {
    html += '<div style="color:#94a3b8;text-align:center;padding:8px;">尚無領主</div>';
  } else {
    html += players.map((r, i) =>
      '<div class="lb-row ' + (Number(r.id) === myId ? 'me' : '') + '">' +
      '<span class="lb-name"><span style="color:#fbbf24;font-weight:900;">#' + (i + 1) + '</span>' +
      '<span class="lb-dot" style="background:' + escHtml(r.flag_color) + '"></span>' +
      (r.team_icon ? escHtml(r.team_icon) : '') + escHtml(r.username) + '</span>' +
      '<strong style="flex-shrink:0;">' + r.land_count + ' 格</strong></div>'
    ).join('');
  }
  document.getElementById('lbBody').innerHTML = html;
}

// --- Battle Feed & Chat ---
function toggleFeedPanel() {
  const p = document.getElementById('feedPanel');
  const collapsed = p.classList.toggle('collapsed');
  document.getElementById('feedToggleIcon').textContent = collapsed ? '▴' : '▾';
  if (!collapsed) {
    const b = document.getElementById('feedBody');
    b.scrollTop = b.scrollHeight;
  }
}

function renderBattleFeed() {
  const el = document.getElementById('feedBody');
  if (!state.battleLogs.length) {
    el.innerHTML = '<div style="color:#94a3b8;text-align:center;padding:18px;">尚無戰報，快佔領第一塊領地吧！</div>';
    return;
  }
  el.innerHTML = state.battleLogs.map(item => {
    const hasCoord = item.target_q !== null && item.target_q !== undefined;
    const cls = 'feed-item ' + (item.event_type === 'chat' ? 'chat' : (item.event_type === 'system' ? 'system' : '')) + (hasCoord ? ' clickable' : '');
    const onClickAttr = hasCoord ? ' onclick="flyToCoord(' + Number(item.target_q) + ',' + Number(item.target_r) + ')"' : '';
    const coordTag = hasCoord ? '<span class="feed-coord">(' + Number(item.target_q) + ',' + Number(item.target_r) + ')</span>' : '';
    return '<div class="' + cls + '"' + onClickAttr + '>' +
      '<span class="feed-actor" style="color:' + escHtml(item.actor_color || '#fbbf24') + '">' + escHtml(item.actor_name) + ':</span>' +
      '<span>' + escHtml(item.message) + '</span>' + coordTag + '</div>';
  }).join('');
  el.scrollTop = el.scrollHeight;
}

function flyToCoord(q, r) {
  const px = hexToPixel(q, r);
  state.cam.targetX = window.innerWidth / 2 - px.x * state.cam.zoom;
  state.cam.targetY = window.innerHeight / 2 - px.y * state.cam.zoom;
  spawnShockwave(px.x, px.y, '#fbbf24', 80, 5);
}

async function sendRoomChat() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;
  try {
    input.value = '';
    await api('/api/rooms/' + encodeURIComponent(state.roomId) + '/chat', {
      method: 'POST',
      body: JSON.stringify({ text })
    });
  } catch (e) {
    showToast('⚠️ ' + e.message);
  }
}

// --- Rooms & Lobby ---
function openRoomModal() {
  closeShieldPopup();
  document.getElementById('roomModal').style.display = 'flex';
  switchRoomTab('browse');
  refreshRoomList();
}
function switchRoomTab(tab) {
  document.getElementById('roomTabBrowse').classList.toggle('active', tab === 'browse');
  document.getElementById('roomTabCreate').classList.toggle('active', tab === 'create');
  document.getElementById('roomBrowsePane').style.display = tab === 'browse' ? 'block' : 'none';
  document.getElementById('roomCreatePane').style.display = tab === 'create' ? 'block' : 'none';
}

async function refreshRoomList() {
  try {
    const data = await api('/api/rooms');
    const el = document.getElementById('roomList');
    el.innerHTML = data.rooms.map(r => {
      const isCur = r.id === state.roomId;
      const modeBadge = r.mode === 'timed'
        ? '<span class="badge timed">⏱ 限時 ' + Math.round(r.duration_sec / 60) + 'm</span>'
        : '<span class="badge">♾️ 無盡</span>';
      const teamBadge = r.team_mode === 'teams'
        ? '<span class="badge teams">🤝 ' + r.team_count + '隊聯盟</span>'
        : '<span class="badge">⚔️ 混戰</span>';
      const statusBadge = r.status === 'ended' ? '<span class="badge ended">已結算</span>' : '';
      const catBadge = r.category_filter && r.category_filter !== 'ALL' ? '<span class="badge">📚 ' + escHtml(r.category_filter) + '</span>' : '';
      return '<div class="room-card ' + (isCur ? 'current' : '') + '">' +
        '<div style="min-width:0;">' +
          '<div style="font-weight:900;font-size:14.5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<span>' + escHtml(r.name) + '</span>' +
            '<span class="room-code-chip">' + escHtml(r.id.toUpperCase()) + '</span>' +
          '</div>' +
          '<div class="room-badges">' + modeBadge + teamBadge + catBadge + statusBadge +
            '<span class="badge">🟢 ' + r.online_count + ' 在線 / ' + r.member_count + ' 人</span>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-shrink:0;">' +
          (isCur
            ? '<button class="mini-btn gold" onclick="copyRoomLink()">複製邀請</button>'
            : '<button class="mini-btn" onclick="switchToRoom(\'' + escHtml(r.id) + '\')">進入</button>') +
        '</div></div>';
    }).join('');
  } catch (e) {
    showToast('⚠️ ' + e.message);
  }
}

async function joinRoomByCode() {
  const code = document.getElementById('joinCodeInput').value.trim().toUpperCase();
  if (!code) return;
  await switchToRoom(code);
}

async function switchToRoom(roomId) {
  try {
    closeShieldPopup();
    const res = await api('/api/rooms/' + encodeURIComponent(roomId) + '/join', { method: 'POST', body: JSON.stringify({}) });
    state.roomId = res.room.id;
    localStorage.setItem('hexquiz_room', state.roomId);
    document.getElementById('roomModal').style.display = 'none';
    document.getElementById('victoryModal').style.display = 'none';
    await loadWorldAndProfile();
    centerOnHome(false);
    playCaptureFanfare();
    showToast('🚀 已進入「' + res.room.name + '」（代碼：' + res.room.id.toUpperCase() + '）');
  } catch (e) {
    showToast('⚠️ ' + e.message);
  }
}

async function submitCreateRoom() {
  try {
    const body = {
      name: document.getElementById('newRoomName').value.trim(),
      mode: document.getElementById('newRoomMode').value,
      durationMin: Number(document.getElementById('newRoomDuration').value),
      teamMode: document.getElementById('newRoomTeamMode').value,
      teamCount: Number(document.getElementById('newRoomTeamCount').value),
      mapSize: document.getElementById('newRoomMapSize').value,
      categoryFilter: document.getElementById('newRoomCategory').value,
      isPublic: document.getElementById('newRoomPublic').checked
    };
    const res = await api('/api/rooms', { method: 'POST', body: JSON.stringify(body) });
    state.roomId = res.room.id;
    localStorage.setItem('hexquiz_room', state.roomId);
    document.getElementById('roomModal').style.display = 'none';
    document.getElementById('victoryModal').style.display = 'none';
    await loadWorldAndProfile();
    centerOnHome(false);
    playCaptureFanfare();
    showToast('🎉 已建立戰場！代碼：' + res.room.id + '（可點上方複製邀請連結）');
  } catch (e) {
    showToast('⚠️ ' + e.message);
  }
}

function copyRoomLink() {
  const url = new URL(window.location.href);
  if (state.roomId !== 'global') url.searchParams.set('room', state.roomId);
  const text = url.toString();
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('📋 已複製邀請連結（代碼：' + state.roomId.toUpperCase() + '）！'));
  } else {
    showToast('房間代碼：' + state.roomId.toUpperCase());
  }
}

async function triggerRoomBoost() {
  try {
    const res = await api('/api/rooms/' + encodeURIComponent(state.roomId) + '/boost', { method: 'POST' });
    showToast(res.message);
  } catch (e) { showToast('⚠️ ' + e.message); }
}

async function restartCurrentRoom() {
  try {
    await api('/api/rooms/' + encodeURIComponent(state.roomId) + '/restart', { method: 'POST' });
    document.getElementById('victoryModal').style.display = 'none';
    await loadWorldAndProfile();
    centerOnHome(false);
    showToast('🔄 新的一局已開始！');
  } catch (e) { showToast('⚠️ ' + e.message); }
}

async function endCurrentRoom() {
  try {
    await api('/api/rooms/' + encodeURIComponent(state.roomId) + '/end', { method: 'POST' });
  } catch (e) { showToast('⚠️ ' + e.message); }
}

function showVictoryModal(summary) {
  const body = document.getElementById('victoryBody');
  let listHtml = '';
  if (summary.teamMode === 'teams' && summary.topTeams?.length) {
    listHtml = summary.topTeams.map((t, i) =>
      '<div class="lb-row" style="background:#1e293b;padding:8px 10px;"><span>#' + (i + 1) + ' ' + escHtml(t.icon) + ' ' + escHtml(t.name) + '</span><strong>' + t.land_count + ' 格</strong></div>'
    ).join('');
  } else if (summary.topPlayers?.length) {
    listHtml = summary.topPlayers.slice(0, 6).map((p, i) =>
      '<div class="lb-row" style="background:#1e293b;padding:8px 10px;"><span class="lb-name">#' + (i + 1) + ' <span class="lb-dot" style="background:' + escHtml(p.flag_color) + '"></span>' + escHtml(p.username) + '</span><strong>' + p.land_count + ' 格</strong></div>'
    ).join('');
  }
  body.innerHTML =
    '<div class="victory-podium">' +
      '<div style="font-size:38px;">🏆</div>' +
      '<div style="font-size:13px;color:#cbd5e1;margin-top:4px;">最終霸主</div>' +
      '<div style="font-size:24px;font-weight:900;color:' + escHtml(summary.championColor || '#fbbf24') + ';margin:4px 0;">' + escHtml(summary.championName) + '</div>' +
      '<div style="font-size:14px;font-weight:800;">共奪下 ' + Number(summary.championLands || 0) + ' 塊領地！</div>' +
    '</div>' + listHtml;

  const canManage = state.user && (state.user.role === 'teacher' || Number(state.room?.host_user_id) === Number(state.user.id));
  document.getElementById('victoryRestartBtn').style.display = canManage ? 'block' : 'none';
  document.getElementById('victoryModal').style.display = 'flex';
  playCaptureFanfare();
}

function updateMatchTimerUI() {
  const bar = document.getElementById('matchTimerBar');
  const txt = document.getElementById('matchTimerText');
  if (!state.room || state.room.mode !== 'timed') {
    bar.style.display = 'none';
    return;
  }
  bar.style.display = 'flex';
  if (state.room.status === 'ended') {
    bar.classList.remove('urgent');
    txt.textContent = '🏁 本場已結算';
    return;
  }
  const nowServer = Date.now() + state.serverClockOffset;
  const remSec = Math.max(0, Math.ceil((state.room.ends_at - nowServer) / 1000));
  const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
  const ss = String(remSec % 60).padStart(2, '0');
  txt.textContent = '剩餘 ' + mm + ':' + ss;
  bar.classList.toggle('urgent', remSec > 0 && remSec <= 60);
}

// --- Socket.IO Real-Time Events ---
const socket = io();
socket.on('connect', () => {
  if (state.roomId) socket.emit('room:subscribe', state.roomId);
});
socket.on('online:count', payload => {
  if (typeof payload === 'number') {
    document.getElementById('onlineCountText').textContent = payload + ' 人在線';
  } else if (payload && payload.roomId === state.roomId) {
    document.getElementById('onlineCountText').textContent = payload.roomOnline + ' 人在本房';
  }
});
socket.on('ocean:protected', p => {
  if (p.roomId && p.roomId !== state.roomId) return;
  state.protectedOceans.set(hexKey(p.q, p.r), p);
});
socket.on('categories:updated', cats => {
  syncCategoriesDropdown(cats);
  showToast('📚 老師已更新題庫！新科目已同步');
});
socket.on('battle:log', log => {
  if (log.room_id && log.room_id !== state.roomId) return;
  state.battleLogs.push(log);
  if (state.battleLogs.length > 50) state.battleLogs.shift();
  renderBattleFeed();
});
socket.on('room:boost', async evt => {
  if (evt.roomId !== state.roomId) return;
  showToast('⚡ ' + evt.by + ' 發放全房補給！體力 +' + evt.gain);
  if (state.token) {
    try {
      const r = await api('/api/me?roomId=' + encodeURIComponent(state.roomId));
      state.user = r.user; updateHUD();
    } catch {}
  }
});
socket.on('room:ended', evt => {
  if (evt.roomId !== state.roomId) return;
  if (state.room) {
    state.room.status = 'ended';
    state.room.winner_summary = evt.winnerSummary;
  }
  updateMatchTimerUI();
  showVictoryModal(evt.winnerSummary);
});
socket.on('room:restarted', async evt => {
  if (evt.roomId !== state.roomId) return;
  document.getElementById('victoryModal').style.display = 'none';
  await loadWorldAndProfile();
  centerOnHome(false);
  showToast('🔄 房主重新開局，新大陸已生成！');
});
socket.on('tiles:spawn', evt => {
  if (evt.roomId && evt.roomId !== state.roomId) return;
  evt.tiles.forEach(row => { const t = upsertClientTile(row, false); t.bounceVel = -6; t.flagDrop = 45; });
  state.sortedTiles.sort((a, b) => a.y - b.y);
  rebuildTerritoryCache();
  renderLeaderboard(evt.leaderboard);
});
socket.on('monster:event', evt => {
  if (evt.roomId && evt.roomId !== state.roomId) return;
  const myId = state.user ? Number(state.user.id) : -1;
  if (Number(evt.attackerId) === myId) return;
  syncMonsters(evt.monsters);
  const px = hexToPixel(evt.targetQ, evt.targetR);
  spawnShockwave(px.x, px.y, '#ce93d8', 75, 5);
  spawnFloatingText(px.x, px.y - 18, evt.defeated ? ('🏆 ' + evt.attackerName + ' 擊殺魔物！') : ('💥 -' + evt.damage), '#e1bee7', true);
  if (evt.defeated) showToast('🏆 領主「' + evt.attackerName + '」擊殺了 ' + evt.monsterName + '！');
});
socket.on('tile:event', evt => {
  if (evt.roomId && evt.roomId !== state.roomId) return;
  if (evt.leaderboard) renderLeaderboard(evt.leaderboard);
  const myId = state.user ? Number(state.user.id) : -1;
  if (Number(evt.attackerId) === myId && !evt.fromItem) return;
  const row = evt.tile, px = hexToPixel(row.q, row.r), srcPx = hexToPixel(evt.srcQ ?? row.q, evt.srcR ?? row.r);
  if (evt.actionType === 'DECORATE') {
    const t = upsertClientTile(row, true); t.decoScale = 0.1; t.bounceVel = -5; spawnShockwave(t.x, t.y, '#ffd54f', 58, 4);
  } else if (evt.actionType === 'RECLAIM') {
    playWaterSplashRise(); const nt = upsertClientTile(row, false); nt.liftY = 34; nt.bounceVel = -9.5; nt.flagDrop = 50;
    state.sortedTiles.sort((a, b) => a.y - b.y); rebuildTerritoryCache();
    spawnShockwave(px.x, px.y, '#00e5ff', 76, 5); spawnBurstParticles(px.x, px.y, ['#fff', '#80deea', '#ffd54f'], 26, 5.2);
  } else if (evt.actionType === 'ATTACK') {
    state.projectiles.push({
      sx: srcPx.x, sy: srcPx.y - 16, tx: px.x, ty: px.y - 4, progress: 0, speed: 0.085, color: '#ff7043',
      onImpact: () => {
        playHeavyImpact(evt.damage >= 100); state.cam.shake = 12;
        const t = upsertClientTile(row, true); t.liftY = 10; t.bounceVel = -7.8; t.shakeTime = 0.5; t.flashAlpha = 0.9; t.crackAlpha = 1;
        t.hpBarScale = 1.55; t.hpBarShake = 0.42; t.trailDelay = 24;
        if (evt.captured) { t.displayHp = t.trailHp = 100; t.flagDrop = 48; rebuildTerritoryCache(); playCaptureFanfare(); }
        spawnSlash(t.x, t.y - 6, -0.6, '#fff', 12); spawnShockwave(t.x, t.y, '#ff5252', 70, 5);
        spawnFloatingText(t.x, t.y - 14, (evt.fromItem || '💥') + ' -' + evt.damage + ' HP', '#ff5252', true);
        updateHUD();
      }
    });
  } else if (evt.actionType === 'TRAIN') {
    const t = upsertClientTile(row, true); t.bounceVel = -5; t.hpBarScale = 1.4; rebuildTerritoryCache();
    spawnRepairFX(t.x, t.y, evt.healAmount || 60, '🔨 強化 +60');
  } else if (evt.actionType === 'REPAIR') {
    const t = upsertClientTile(row, true);
    t.crackAlpha = 0; t.bounceVel = -5.5; t.hpBarScale = 1.5; t.hpBarFlash = 1;
    spawnRepairFX(t.x, t.y, evt.healAmount || 80);
  } else if (evt.actionType === 'EVOLVE') {
    const t = upsertClientTile(row, true);
    t.decoScale = 0.08; t.bounceVel = -9.2; t.hpBarScale = 1.55; t.crackAlpha = 0;
    rebuildTerritoryCache();
    spawnEvolutionFX(t.x, t.y, evt.tier || t.terrain_tier || 1, evt.stageName || '進階地形', evt.stageIcon || '🌟');
  } else if (evt.actionType === 'TRANSFORM') {
    const t = upsertClientTile(row, true);
    t.decoScale = 0.12; t.bounceVel = -7.2;
    spawnTransformFX(t.x, t.y, evt.terrain || t.terrain, evt.stageIcon || '✨', evt.stageName || '地形轉換');
  } else if (evt.actionType === 'SHIELD') {
    const t = upsertClientTile(row, true);
    t.bounceVel = -4.5;
    spawnShieldFX(t.x, t.y);
  }
  updateHUD();
});

// --- Monster Finder, Missions, Daily ---
function locateNearestMonster() {
  const list = Array.from(state.monsters.values());
  if (list.length === 0) { showToast('🧭 目前地圖沒有野生魔物'); return; }
  const hq = state.user?.home_q ?? 0, hr = state.user?.home_r ?? 0;
  list.sort((a, b) => hexDistance({ q: hq, r: hr }, a) - hexDistance({ q: hq, r: hr }, b));
  const m = list[0], px = hexToPixel(m.q, m.r);
  state.cam.targetX = window.innerWidth / 2 - px.x * 0.95;
  state.cam.targetY = window.innerHeight / 2 - px.y * 0.95;
  state.cam.targetZoom = 0.95;
  spawnShockwave(px.x, px.y, '#e040fb', 90, 6);
  showToast('🧭 魔物指針鎖定：' + m.icon + ' ' + m.name + ' (' + m.q + ', ' + m.r + ')！點擊即可討伐！');
}

function openMissionModal() { closeShieldPopup(); renderMissionModal(); document.getElementById('missionModal').style.display = 'flex'; }
function renderMissionModal() {
  const mb = state.missionBundle; if (!mb) return;
  const { streak, checkedInToday } = mb.daily, nextDay = checkedInToday ? streak : ((streak % 7) + 1);
  document.getElementById('dailyStrip').innerHTML = Array.from({ length: 7 }, (_, idx) => {
    const d = idx + 1, isDone = checkedInToday ? d <= streak : d < nextDay, isToday = !checkedInToday && d === nextDay;
    const bonus = (d === 3 || d === 7) ? '🎁寶箱' : ('🪙' + (80 + d * 30));
    return '<div class="day-box ' + (isDone ? 'done' : '') + ' ' + (isToday ? 'today' : '') + '"><div>Day ' + d + '</div><div style="margin-top:3px;">' + (isDone ? '✅' : bonus) + '</div></div>';
  }).join('');
  const dBtn = document.getElementById('dailyClaimBtn');
  dBtn.disabled = checkedInToday;
  dBtn.textContent = checkedInToday ? ('✅ 今日已簽到（已連續 ' + streak + ' 天）') : ('🎁 領取第 ' + nextDay + ' 天每日獎勵！');
  document.getElementById('missionList').innerHTML = mb.missions.map(m =>
    '<div class="mission-row"><div><div style="font-weight:900;font-size:14px;">' + escHtml(m.title) + ' <span style="font-size:12px;color:#94a3b8;">(' + escHtml(m.desc) + ')</span></div>' +
    '<div style="font-size:12px;color:#fbbf24;font-weight:800;margin-top:2px;">獎勵：🪙 ' + m.rewardGold + ' ＋ ' + escHtml(m.rewardItemName) + '</div>' +
    '<div style="display:flex;align-items:center;gap:8px;"><div class="m-prog-bg"><div class="m-prog-fill" style="width:' + ((m.progress / m.target) * 100) + '%"></div></div><span style="font-size:11.5px;font-weight:800;">' + m.progress + ' / ' + m.target + '</span></div></div>' +
    '<button class="mini-btn" ' + (m.canClaim ? '' : 'disabled') + ' onclick="claimMission(\'' + escHtml(m.id) + '\')">' + (m.claimed ? '已領取' : (m.canClaim ? '領取' : '進行中')) + '</button></div>'
  ).join('');
}
async function claimDaily() {
  try {
    const r = await api('/api/daily/claim', { method: 'POST', body: JSON.stringify({ roomId: state.roomId }) });
    state.user.gold = r.gold; state.inventory = r.inventory; state.missionBundle = r.missionBundle;
    playCaptureFanfare(); showToast(r.message); updateHUD(); renderMissionModal();
  } catch (e) { showToast('⚠️ ' + e.message); }
}
async function claimMission(id) {
  try {
    const r = await api('/api/missions/claim', { method: 'POST', body: JSON.stringify({ missionId: id, roomId: state.roomId }) });
    state.user.gold = r.gold; state.inventory = r.inventory; state.missionBundle = r.missionBundle;
    playCaptureFanfare(); showToast(r.message); updateHUD(); renderMissionModal();
  } catch (e) { showToast('⚠️ ' + e.message); }
}

// --- Teacher Admin Console ---
function openAdminModal() {
  closeShieldPopup();
  const isTeacher = state.user?.role === 'teacher';
  document.getElementById('teacherGatePane').style.display = isTeacher ? 'none' : 'block';
  document.getElementById('teacherConsolePane').style.display = isTeacher ? 'flex' : 'none';
  document.getElementById('elevateErr').textContent = '';
  document.getElementById('adminModal').style.display = 'flex';
  if (isTeacher) {
    switchAdminTab('import');
    refreshAdminQuestions();
  }
}
async function submitTeacherElevate() {
  const code = document.getElementById('elevateCodeInput').value.trim();
  document.getElementById('elevateErr').textContent = '';
  try {
    const res = await api('/api/auth/elevate-teacher', { method: 'POST', body: JSON.stringify({ teacherCode: code, roomId: state.roomId }) });
    state.user = res.user;
    updateHUD();
    showToast(res.message);
    openAdminModal();
  } catch (e) {
    document.getElementById('elevateErr').textContent = e.message;
  }
}
function switchAdminTab(tab) {
  document.getElementById('adminTabImport').classList.toggle('active', tab === 'import');
  document.getElementById('adminTabList').classList.toggle('active', tab === 'list');
  document.getElementById('adminImportPane').style.display = tab === 'import' ? 'block' : 'none';
  document.getElementById('adminListPane').style.display = tab === 'list' ? 'block' : 'none';
}
function handleCsvFileUpload(e) {
  const f = e.target.files[0]; if (!f) return;
  const reader = new FileReader();
  reader.onload = () => { document.getElementById('csvTextarea').value = reader.result; showToast('📄 已讀取檔案：' + f.name); };
  reader.readAsText(f, 'UTF-8');
}
function fillSampleCsv() {
  document.getElementById('csvTextarea').value = [
    '科目,題目,選項A,選項B,選項C,選項D,答案,詳解',
    '自然,地球大氣層中含量最多的氣體是什麼？,氧氣,氮氣,二氧化碳,氬氣,B,乾燥空氣中氮氣約佔 78%，氧氣約佔 21%。',
    '地理,世界上流量最大的河流是哪一條？,尼羅河,亞馬遜河,長江,密西西比河,B,亞馬遜河的年均流量居世界第一。',
    '歷史,台灣最早建立的現代化鐵路是由誰推動興建的？,鄭成功,沈葆楨,劉銘傳,後藤新平,C,清代首任台灣巡撫劉銘傳推動基隆至新竹鐵路建設。'
  ].join('\n');
}
async function submitCsvImport() {
  try {
    const r = await api('/api/admin/questions/import', { method: 'POST', body: JSON.stringify({ csvText: document.getElementById('csvTextarea').value }) });
    playCaptureFanfare(); showToast(r.message); syncCategoriesDropdown(r.categories);
    document.getElementById('csvTextarea').value = ''; await refreshAdminQuestions(); switchAdminTab('list');
  } catch (e) { showToast('⚠️ ' + e.message); }
}
async function refreshAdminQuestions() {
  try {
    const r = await api('/api/admin/questions'), letters = ['A', 'B', 'C', 'D'];
    document.getElementById('adminQCount').textContent = r.questions.length;
    document.getElementById('adminQuestionList').innerHTML = r.questions.map(q =>
      '<div class="q-admin-item"><div><span class="quiz-tag">' + escHtml(q.category) + '</span> <strong>' + escHtml(q.content) + '</strong><br>' +
      '<span style="font-size:12px;color:#4ade80;">✔ ' + letters[q.correct_idx] + '. ' + escHtml(q.options[q.correct_idx]) + '</span></div>' +
      '<button class="mini-btn del" onclick="deleteQuestion(' + Number(q.id) + ')">刪除</button></div>'
    ).join('');
  } catch {}
}
async function deleteQuestion(id) {
  try {
    const r = await api('/api/admin/questions/' + Number(id), { method: 'DELETE' });
    syncCategoriesDropdown(r.categories); refreshAdminQuestions(); showToast('🗑️ 已刪除題目');
  } catch (e) { showToast('⚠️ ' + e.message); }
}

// --- Shield Tile Popup ---
function getTileLevel(maxHp) { return Math.max(1, Math.floor((maxHp - 40) / 60)); }
function showShieldTooltip(html) { const el = document.getElementById('shieldTooltip'); el.innerHTML = html; el.classList.add('show'); }
function hideShieldTooltip() { document.getElementById('shieldTooltip').classList.remove('show'); }

function openShieldPopup(hex) {
  const key = hexKey(hex.q, hex.r), tile = state.tiles.get(key), monster = state.monsters.get(key), isOcean = !tile;
  if (isOcean && !state.expandableOceanMap.has(key) && !state.protectedOceans.has(key)) { closeShieldPopup(); return; }
  state.selectedCoordKey = key;
  state.selectedHex = { q: hex.q, r: hex.r };
  state.focusedOwnerId = (!monster && tile && tile.owner_id) ? tile.owner_id : null;

  const popup = document.getElementById('shieldPopup'), crestEl = document.getElementById('shieldCrest');
  const ownerBar = document.getElementById('shieldOwnerBar'), trayEl = document.getElementById('shieldTray');
  const oceanBar = document.getElementById('oceanTerrainBar'), levelEl = document.getElementById('shieldLevel');
  const mainBtn = document.getElementById('shieldMainBtn'), hpFooter = document.getElementById('shieldHpFooter');
  const subActions = document.getElementById('shieldSubActions');
  hideShieldTooltip(); oceanBar.style.display = 'none'; mainBtn.disabled = false;
  subActions.innerHTML = ''; subActions.style.display = 'none';
  const energyCost = state.buffs.half_energy ? 5 : 10;

  const fillTray = (itemIds) => {
    trayEl.innerHTML = '';
    itemIds.forEach(id => {
      const it = state.catalogMap[id], qty = state.inventory[id] || 0;
      const slot = document.createElement('div');
      slot.className = 'tray-slot' + (qty <= 0 ? ' empty' : '');
      slot.innerHTML = (it ? escHtml(it.icon) : '❓') + '<span class="tray-qty">' + qty + '</span>';
      slot.onmouseenter = () => showShieldTooltip(escHtml(it.icon + ' ' + it.name) + '<br><span style="font-size:11.5px;color:#fcd34d;">' + escHtml(it.desc) + '</span>' + (qty <= 0 ? '<br><span style="color:#fca5a5;">(點擊前往商店)</span>' : ''));
      slot.onmouseleave = hideShieldTooltip;
      slot.onclick = () => { if (qty <= 0) { closeShieldPopup(); openItemModal('shop', it.cat); return; } useItemNow(id, hex.q, hex.r); };
      trayEl.appendChild(slot);
    });
  };

  if (monster) {
    crestEl.textContent = monster.icon; ownerBar.textContent = '野生魔物：' + monster.name; levelEl.textContent = '☠️ BOSS';
    hpFooter.style.display = 'block';
    document.getElementById('shieldHpPill').textContent = monster.hp + '/' + monster.max_hp;
    document.getElementById('shieldHpFill').style.width = ((monster.hp / monster.max_hp) * 100) + '%';
    fillTray(['green_potion', 'berserk_axe', 'sage_stone']);
    mainBtn.className = 'shield-main-btn boss'; mainBtn.textContent = '⚔️ 討伐魔物';
    mainBtn.onmouseenter = () => showShieldTooltip('遠征討伐 ' + escHtml(monster.icon + monster.name) + '<br>( 賞金 🪙' + monster.reward_gold + '+稀寶 )<br>( 消耗 ' + energyCost + ' 能量 )');
    mainBtn.onmouseleave = hideShieldTooltip; mainBtn.onclick = () => startAction(hex.q, hex.r, 'BOSS');
  } else if (isOcean) {
    const prot = state.protectedOceans.get(key);
    crestEl.textContent = prot ? '🐳' : '🌊';
    ownerBar.textContent = prot ? ('保育海域（' + prot.owner_name + '）') : ('野外海域 (' + hex.q + ', ' + hex.r + ')');
    levelEl.textContent = '🌊 野海'; hpFooter.style.display = 'none';
    fillTray(['driftwood', 'ocean_badge', 'green_potion']);
    oceanBar.style.display = 'grid'; oceanBar.innerHTML = '';
    BASE_RECLAIM_TERRAINS.forEach(tk => {
      const to = TERRAINS[tk];
      const ch = document.createElement('div');
      ch.className = 'ocean-chip' + (state.reclaimTerrainChoice === tk ? ' active' : '');
      ch.textContent = to.icon + to.name.slice(-2);
      ch.onclick = () => { state.reclaimTerrainChoice = tk; openShieldPopup(hex); };
      oceanBar.appendChild(ch);
    });
    if (prot) {
      mainBtn.className = 'shield-main-btn locked'; mainBtn.textContent = '🐳 保育海域'; mainBtn.onclick = null;
    } else {
      mainBtn.className = 'shield-main-btn reclaim'; mainBtn.textContent = '🏝️ 填海';
      mainBtn.onmouseenter = () => showShieldTooltip('填海造陸開拓新地<br>( ' + escHtml(TERRAINS[state.reclaimTerrainChoice].name) + ' )<br>( 消耗 ' + energyCost + ' 能量 )');
      mainBtn.onmouseleave = hideShieldTooltip; mainBtn.onclick = () => startAction(hex.q, hex.r, 'RECLAIM', state.reclaimTerrainChoice);
    }
  } else {
    const friendly = isTileFriendly(tile);
    const isMyOwn = state.user && Number(tile.owner_id) === Number(state.user.id);
    const series = state.evolutions[tile.terrain] || state.evolutions.grass;
    const tier = Number(tile.terrain_tier || 0);
    const stageInfo = series?.stages?.[tier] || { name: (TERRAINS[tile.terrain]?.name || '草地'), icon: (TERRAINS[tile.terrain]?.icon || '🌿') };
    const nextStageInfo = (tier < 3 && series?.stages) ? (tile.terrain === 'golden' ? series.stages[3] : series.stages[tier + 1]) : null;
    const decoIcon = {
      castle: '🏰', shrine: '⛩️', sheep: '🐑', tree: '🎄',
      pasture_sheep: '🐑', pasture_cow: '🐄', pasture_castle: '🏰',
      desert_camel: '🐪', desert_oasis: '🌴', desert_pyramid: '🔺',
      snow_snowman: '⛄', snow_cabin: '🏔️', snow_palace: '💎',
      rock_crystal: '🔮', rock_tower: '🗼', rock_citadel: '⚡',
      sakura_seed: '🌸', sakura_shrine: '⛩️', sakura_temple: '🏯',
      golden_sun: '☀️'
    }[tile.deco];
    crestEl.textContent = tile.shield_until > Date.now() ? '🛡️' : (decoIcon || stageInfo.icon);
    const starLabel = tier > 0 ? (' ' + '★'.repeat(tier)) : '';
    ownerBar.textContent = (tile.owner_name || '中立無主地') + ' · ' + stageInfo.name + starLabel;
    levelEl.textContent = tier > 0 ? ('★'.repeat(tier) + ' Lv.' + getTileLevel(tile.max_hp)) : ('⭐ Lv.' + getTileLevel(tile.max_hp));
    hpFooter.style.display = 'block';
    document.getElementById('shieldHpPill').textContent = tile.hp + '/' + tile.max_hp;
    document.getElementById('shieldHpFill').style.width = ((tile.hp / tile.max_hp) * 100) + '%';
    if (friendly) {
      fillTray(['soil_nutrient', 'card_evolve_scroll', 'gold_shield']);
      if (tile.hp < tile.max_hp) {
        mainBtn.className = 'shield-main-btn train';
        mainBtn.textContent = '💚 修復土地';
        mainBtn.onmouseenter = () => showShieldTooltip('答題修復受損領地<br>( 立即回復 +140 HP 附治療動畫 )<br>( 消耗 ' + energyCost + ' 能量 )');
        mainBtn.onmouseleave = hideShieldTooltip;
        mainBtn.onclick = () => startAction(tile.q, tile.r, 'REPAIR');
      } else {
        mainBtn.className = 'shield-main-btn train';
        mainBtn.textContent = isMyOwn ? '🔨 訓練強化' : '🛡️ 協防隊友';
        mainBtn.onmouseenter = () => showShieldTooltip('訓練強化此地<br>( 回復60血、上限+60 )<br>( 消耗 ' + energyCost + ' 能量 )');
        mainBtn.onmouseleave = hideShieldTooltip;
        mainBtn.onclick = () => startAction(tile.q, tile.r, 'TRAIN');
      }
      // Secondary PaGamO Evolution & Train/Repair actions
      subActions.style.display = 'flex';
      if (tile.hp < tile.max_hp) {
        const trBtn = document.createElement('button');
        trBtn.className = 'shield-sub-btn repair';
        trBtn.textContent = '🔨 訓練+上限';
        trBtn.onclick = () => startAction(tile.q, tile.r, 'TRAIN');
        subActions.appendChild(trBtn);
      }
      if (isMyOwn && nextStageInfo) {
        const evoBtn = document.createElement('button');
        evoBtn.className = 'shield-sub-btn evolve';
        evoBtn.textContent = '✨ 進化 ' + nextStageInfo.icon + nextStageInfo.name;
        evoBtn.onmouseenter = () => showShieldTooltip('答題施工進化至 ' + '★'.repeat(Math.min(3, tier + 1)) + '<br>' + escHtml(nextStageInfo.icon + ' ' + nextStageInfo.name) + '<br>( 血量上限大幅提升，消耗 ' + energyCost + ' 能量 )');
        evoBtn.onmouseleave = hideShieldTooltip;
        evoBtn.onclick = () => startAction(tile.q, tile.r, 'EVOLVE');
        subActions.appendChild(evoBtn);
      } else if (isMyOwn && tier >= 3) {
        const maxBtn = document.createElement('button');
        maxBtn.className = 'shield-sub-btn maxed';
        maxBtn.textContent = '👑 ★★★ 傳說奇觀滿星';
        subActions.appendChild(maxBtn);
      }
    } else if (tile.isAttackable) {
      fillTray(tile.owner_id ? (tile.deco ? ['bomb', 'witch_wand', 'monster_van'] : ['water_gun', 'bomb', 'witch_wand']) : ['land_ticket', 'bomb', 'water_gun']);
      mainBtn.className = 'shield-main-btn attack'; mainBtn.textContent = tile.owner_id ? '⚔️ 攻打' : '🚩 攻佔';
      mainBtn.onmouseenter = () => showShieldTooltip((tile.owner_id ? ('攻打 ' + escHtml(tile.owner_name)) : '佔領無主地') + '<br>( 造成 ' + (state.buffs.damage_up ? 150 : 100) + '+ 傷害 )<br>( 消耗 ' + energyCost + ' 能量 )');
      mainBtn.onmouseleave = hideShieldTooltip; mainBtn.onclick = () => startAction(tile.q, tile.r, 'ATTACK');
    } else {
      fillTray(tile.owner_id ? ['water_gun', 'bomb', 'witch_wand'] : ['gold_portal', 'random_portal', 'green_potion']);
      mainBtn.className = 'shield-main-btn locked'; mainBtn.textContent = tile.owner_id ? '🔒 未相鄰' : '✨ 可用金傳送門';
      mainBtn.onmouseenter = () => showShieldTooltip(tile.owner_id ? '需與自己或隊友領地相鄰' : '可用上方 ✨黃金傳送門 空降！');
      mainBtn.onmouseleave = hideShieldTooltip; mainBtn.onclick = null;
    }
  }
  popup.style.display = 'block';
  popup.classList.remove('pop-in');
  void popup.offsetWidth;
  popup.classList.add('pop-in');
  lastPopupPos.x = -9999; lastPopupPos.y = -9999;
  repositionShieldPopup(true);
}

const lastPopupPos = { x: -9999, y: -9999, mobile: null };
function repositionShieldPopup(force = false) {
  if (!state.selectedHex) return;
  const popup = document.getElementById('shieldPopup');
  if (popup.style.display === 'none') return;
  const isMobile = window.innerWidth <= 680;
  if (isMobile) {
    if (force || lastPopupPos.mobile !== true) {
      popup.classList.add('mobile-sheet');
      popup.style.transform = '';
      lastPopupPos.mobile = true;
    }
    return;
  }
  if (lastPopupPos.mobile !== false) {
    popup.classList.remove('mobile-sheet');
    lastPopupPos.mobile = false;
  }
  const px = hexToPixel(state.selectedHex.q, state.selectedHex.r);
  const sx = px.x * state.cam.zoom + state.cam.x, sy = px.y * state.cam.zoom + state.cam.y;
  const x = Math.round(Math.max(92, Math.min(window.innerWidth - 270, sx - 130)));
  const y = Math.round(Math.max(62, Math.min(window.innerHeight - 320, sy - 278)));
  if (force || Math.abs(x - lastPopupPos.x) >= 1 || Math.abs(y - lastPopupPos.y) >= 1) {
    lastPopupPos.x = x;
    lastPopupPos.y = y;
    popup.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  }
}
function closeShieldPopup() {
  document.getElementById('shieldPopup').style.display = 'none';
  state.selectedCoordKey = null; state.selectedHex = null; state.focusedOwnerId = null;
}

// --- Bag, Shop & Terrain Evolution Encyclopedia ---
let itemModalMode = 'bag', itemModalCat = 'terrain';
function openItemModal(mode = 'bag', cat = null) {
  closeShieldPopup(); itemModalMode = mode; if (cat) itemModalCat = cat;
  document.getElementById('itemModal').style.display = 'flex'; renderItemModal();
}
function switchItemModalMode(m) { itemModalMode = m; renderItemModal(); }
function renderItemModal() {
  document.getElementById('modeBagBtn').classList.toggle('active', itemModalMode === 'bag');
  document.getElementById('modeShopBtn').classList.toggle('active', itemModalMode === 'shop');
  document.getElementById('modeEvoBtn')?.classList.toggle('active', itemModalMode === 'evo');
  document.getElementById('modalGoldText').textContent = state.user ? state.user.gold : 0;

  const tabsEl = document.getElementById('itemCatTabs');
  const gridEl = document.getElementById('itemGrid');

  if (itemModalMode === 'evo') {
    tabsEl.innerHTML = '<div style="font-size:12.5px;color:#cbd5e1;line-height:1.5;">參考 PaGamO 地形進化系統：點擊自己的土地可<strong>答題施工進化</strong>，或使用<strong>地形卡／進化卷軸</strong>打造最高 ★★★ 傳說奇觀！</div>';
    const rarityLabels = { common: '常態系列', seasonal: '季節限定', legendary: '傳說稀有' };
    gridEl.innerHTML = Object.entries(state.evolutions || {}).map(([key, ser]) => {
      const stages = (ser.stages || []).filter((s, idx, arr) => idx === 0 || s.id !== arr[idx - 1].id);
      return '<div class="evo-series-card">' +
        '<div class="evo-series-head">' +
          '<strong style="font-size:15px;">' + escHtml(ser.icon + ' ' + ser.seriesName) + '</strong>' +
          '<span class="evo-rarity ' + escHtml(ser.rarity || 'common') + '">' + escHtml(rarityLabels[ser.rarity] || '常態') + '</span>' +
        '</div>' +
        '<div class="evo-chain">' + stages.map(st =>
          '<div class="evo-node">' +
            '<div class="evo-node-stars">' + (st.tier > 0 ? '★'.repeat(st.tier) : '基礎') + '</div>' +
            '<div style="font-size:24px;">' + escHtml(st.icon) + '</div>' +
            '<div class="evo-node-name">' + escHtml(st.name) + '</div>' +
            '<div class="evo-node-hp">' + (st.hpBonus > 0 ? ('上限 +' + st.hpBonus) : '起始基底') + '</div>' +
          '</div>'
        ).join('') + '</div></div>';
    }).join('');
    return;
  }

  tabsEl.innerHTML = CAT_LABELS.map(c =>
    '<button class="tab-btn ' + (itemModalCat === c.id ? 'active' : '') + '" onclick="itemModalCat=\'' + c.id + '\';renderItemModal()">' + c.label + '</button>'
  ).join('');
  const items = state.catalog.filter(it => it.cat === itemModalCat && (itemModalMode === 'shop' ? !it.notForSale : (state.inventory[it.id] || 0) > 0));
  gridEl.innerHTML = items.length === 0
    ? '<div style="grid-column:1/-1;text-align:center;padding:30px;color:#94a3b8;">目前此分類空空的，去商店逛逛吧！</div>'
    : items.map(it => {
        const q = state.inventory[it.id] || 0;
        const act = itemModalMode === 'shop'
          ? '<span style="color:#fbbf24;font-weight:900;">🪙 ' + it.price + '</span><button class="mini-btn" onclick="buyItem(\'' + escHtml(it.id) + '\')">購買</button>'
          : '<span style="color:#cbd5e1;font-weight:900;">擁有 ×' + q + '</span><button class="mini-btn use" onclick="clickBagItem(\'' + escHtml(it.id) + '\')">' + (it.target === 'self' ? '立即使用' : '選地施放') + '</button>';
        return '<div class="item-card"><div><div class="item-card-top"><div class="item-icon">' + escHtml(it.icon) + '</div><div class="item-name">' + escHtml(it.name) + '</div></div><div class="item-desc" style="margin-top:6px;">' + escHtml(it.desc) + '</div></div><div class="item-footer">' + act + '</div></div>';
      }).join('');
}
async function buyItem(id) {
  try {
    const r = await api('/api/shop/buy', { method: 'POST', body: JSON.stringify({ itemId: id, qty: 1 }) });
    state.user.gold = r.gold; state.inventory = r.inventory;
    playCaptureFanfare(); showToast(r.message); updateHUD(); renderItemModal();
  } catch (e) { showToast('⚠️ ' + e.message); }
}
function clickBagItem(id) {
  const it = state.catalogMap[id]; if (!it) return;
  if (it.target === 'self') useItemNow(id, 0, 0);
  else {
    document.getElementById('itemModal').style.display = 'none';
    state.targetingItem = it;
    document.getElementById('targetBannerText').textContent = '🎯 請點擊地圖上的目標位置施放「' + it.icon + ' ' + it.name + '」';
    document.getElementById('targetBanner').style.display = 'flex';
  }
}
function cancelTargetingItem() { state.targetingItem = null; document.getElementById('targetBanner').style.display = 'none'; }
async function useItemNow(itemId, q, r) {
  try {
    const res = await api('/api/items/use', {
      method: 'POST',
      body: JSON.stringify({ roomId: state.roomId, itemId, targetQ: q, targetR: r, terrain: state.reclaimTerrainChoice })
    });
    state.user = res.user; state.inventory = res.inventory; state.buffs = res.buffs; state.missionBundle = res.missionBundle;
    cancelTargetingItem(); showToast(res.message);
    if (res.focusCoord) { const px = hexToPixel(res.focusCoord.q, res.focusCoord.r); focusOnPoint(px.x, px.y); }
    if (res.tile) {
      upsertClientTile(res.tile, true); rebuildTerritoryCache();
      if (state.selectedHex && state.selectedHex.q === q && state.selectedHex.r === r) openShieldPopup(state.selectedHex);
    }
    if (document.getElementById('itemModal').style.display === 'flex') renderItemModal();
    updateHUD();
  } catch (e) { showToast('⚠️ ' + e.message); }
}

// --- VFX ---
function spawnSlash(x, y, angle, color = '#fff', width = 12) { state.slashes.push({ x, y, life: 1, angle, color, width }); }
function spawnShockwave(x, y, color = '#ffeb3b', maxRadius = 68, lineWidth = 5) { state.shockwaves.push({ x, y, r: 8, maxRadius, color, lineWidth, life: 1 }); }
function spawnBurstParticles(x, y, colors, count = 24, speed = 5.2, gravity = 0.18) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = speed * (0.35 + Math.random() * 0.95);
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2.6, gravity, size: 3 + Math.random() * 4.5, color: colors[Math.floor(Math.random() * colors.length)], life: 1, decay: 0.017 + Math.random() * 0.015 });
  }
}
function spawnFloatingText(wx, wy, text, color = '#ffd54f', big = false) {
  state.floatingTexts.push({ x: wx, y: wy - 28, vx: (Math.random() - 0.5) * 1.1, vy: big ? -4.1 : -2.8, gravity: 0.095, text, color, scale: big ? 2.1 : 1.3, targetScale: big ? 1.15 : 0.95, life: 1, decay: big ? 0.011 : 0.015 });
}

// Rich Repair Land Animation (emerald healing crosses + concentric aura + rising motes + chime)
function spawnRepairFX(wx, wy, healAmount = 80, customText = null) {
  playRepairChime();
  state.screenFlashAlpha = 0.12; state.screenFlashColor = '#bbf7d0';
  state.lightBeams.push({ x: wx, y: wy, color: '#34d399', life: 1, width: 48 });
  spawnShockwave(wx, wy, '#34d399', 76, 5.5);
  setTimeout(() => spawnShockwave(wx, wy, '#a7f3d0', 58, 3.5), 110);
  spawnBurstParticles(wx, wy - 6, ['#10b981', '#34d399', '#a7f3d0', '#fde047', '#fff'], 26, 4.2, -0.05);
  for (let i = 0; i < 8; i++) {
    state.healCrosses.push({
      x: wx + (Math.random() - 0.5) * 44,
      y: wy + (Math.random() - 0.5) * 18,
      vy: -1.1 - Math.random() * 1.1,
      size: 6 + Math.random() * 4,
      life: 1,
      color: i % 2 === 0 ? '#4ade80' : '#a7f3d0'
    });
  }
  spawnFloatingText(wx, wy - 18, customText || ('💚 修復 +' + healAmount + ' HP'), '#6ee7b7', true);
}

// Glorious Terrain Evolution Animation (dual spiral beams + starburst + fanfare)
function spawnEvolutionFX(wx, wy, tier = 1, stageName = '進階地形', stageIcon = '🌟') {
  playEvolutionFanfare();
  state.hitStopFrames = 4;
  state.cam.shake = tier >= 3 ? 14 : 9;
  state.screenFlashAlpha = tier >= 3 ? 0.28 : 0.18;
  state.screenFlashColor = '#fef08a';
  state.lightBeams.push({ x: wx, y: wy, color: '#fbbf24', life: 1.2, width: 66 });
  state.lightBeams.push({ x: wx, y: wy, color: '#38bdf8', life: 1.0, width: 32 });
  spawnShockwave(wx, wy, '#fbbf24', 94, 6.5);
  setTimeout(() => spawnShockwave(wx, wy, '#fff', 72, 4), 130);
  spawnBurstParticles(wx, wy - 10, ['#fbbf24', '#fde047', '#38bdf8', '#f472b6', '#fff'], 38, 6.0, 0.12);
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12 + Math.random() * 0.25;
    const sp = 2.6 + Math.random() * 2.8;
    state.starParticles.push({
      x: wx, y: wy - 12,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2.2,
      rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 0.22,
      size: 9 + Math.random() * 6, life: 1.15,
      color: i % 3 === 0 ? '#fff' : '#fde047'
    });
  }
  spawnFloatingText(wx, wy - 28, '🌟 ' + '★'.repeat(tier) + ' ' + stageIcon + stageName + '！', '#fde047', true);
}

function spawnTransformFX(wx, wy, terrain = 'grass', icon = '✨', name = '地形轉換') {
  playCaptureFanfare();
  const paletteMap = {
    sakura: ['#f472b6', '#fbcfe8', '#fff', '#fda4af'],
    golden: ['#fde047', '#fbbf24', '#fff', '#f59e0b'],
    snow:   ['#fff', '#bae6fd', '#7dd3fc'],
    desert: ['#fde68a', '#f59e0b', '#fff'],
    rock:   ['#38bdf8', '#c084fc', '#e2e8f0'],
    grass:  ['#4ade80', '#bef264', '#fff']
  };
  const pal = paletteMap[terrain] || paletteMap.grass;
  state.lightBeams.push({ x: wx, y: wy, color: pal[0], life: 1, width: 50 });
  spawnShockwave(wx, wy, pal[0], 78, 5);
  spawnBurstParticles(wx, wy - 8, pal, 30, 5.2, 0.08);
  spawnFloatingText(wx, wy - 20, icon + ' ' + name, pal[0], true);
}

function spawnShieldFX(wx, wy) {
  playShieldHum();
  spawnShockwave(wx, wy, '#fde047', 84, 5.5);
  setTimeout(() => spawnShockwave(wx, wy, '#fef08a', 60, 3.5), 110);
  spawnBurstParticles(wx, wy - 8, ['#fde047', '#fef08a', '#fff'], 22, 4.0, -0.06);
  spawnFloatingText(wx, wy - 22, '🛡️ 護盾展開！', '#fde047', true);
}

function playPendingMapFX() {
  if (!state.pendingFX) return;
  const fx = state.pendingFX; state.pendingFX = null;
  const px = hexToPixel(fx.q, fx.r), srcPx = hexToPixel(fx.srcQ, fx.srcR);
  focusOnPoint(px.x, px.y);
  if (fx.type === 'BOSS') {
    setTimeout(() => {
      playWhoosh();
      state.projectiles.push({
        sx: srcPx.x, sy: srcPx.y - 16, tx: px.x, ty: px.y - 10, progress: 0, speed: 0.065, color: '#e040fb',
        onImpact: () => {
          playHeavyImpact(true); state.hitStopFrames = 6; state.screenFlashAlpha = 0.25; state.screenFlashColor = '#f3e5f5'; state.cam.shake = fx.defeated ? 18 : 13;
          syncMonsters(fx.monsters);
          spawnSlash(px.x, px.y - 8, -0.65, '#ffea00', 14); spawnSlash(px.x, px.y - 8, 0.65, '#e040fb', 12);
          spawnShockwave(px.x, px.y, '#e040fb', 85, 6); spawnBurstParticles(px.x, px.y - 10, ['#e040fb', '#ffea00', '#ff5252', '#fff'], 40, 6.4);
          spawnFloatingText(px.x, px.y - 16, '💥 -' + fx.damage + ' HP', '#ffea00', true);
          if (fx.defeated) { playCaptureFanfare(); state.lightBeams.push({ x: px.x, y: px.y, color: '#ffd54f', life: 1, width: 64 }); spawnFloatingText(px.x, px.y - 38, '🏆 魔物討伐成功！', '#ffd54f', true); if (fx.bossLootMsg) showToast(fx.bossLootMsg); }
          else setTimeout(() => spawnFloatingText(px.x, px.y - 4, '🪙 +' + fx.goldReward, '#ffe082'), 180);
          updateHUD();
        }
      });
    }, 140);
  } else if (fx.type === 'RECLAIM') {
    setTimeout(() => {
      playWhoosh();
      state.projectiles.push({
        sx: srcPx.x, sy: srcPx.y - 16, tx: px.x, ty: px.y, progress: 0, speed: 0.068, color: '#00e5ff',
        onImpact: () => {
          playWaterSplashRise(); state.hitStopFrames = 4; state.screenFlashAlpha = 0.18; state.screenFlashColor = '#e0f7fa'; state.cam.shake = 12;
          const nt = upsertClientTile(fx.tile, false); nt.liftY = 36; nt.bounceVel = -10.2; nt.flagDrop = 54; nt.flashAlpha = 0.85; nt.flashColor = '#e0f7fa';
          state.sortedTiles.sort((a, b) => a.y - b.y); rebuildTerritoryCache();
          state.lightBeams.push({ x: px.x, y: px.y, color: '#4dd0e1', life: 1, width: 52 });
          spawnShockwave(px.x, px.y, '#fff', 82, 6); spawnBurstParticles(px.x, px.y, ['#fff', '#80deea', '#ffd54f'], 34, 5.8);
          spawnFloatingText(px.x, px.y - 24, '🏝️ 填海造陸成功！', '#80deea', true);
          setTimeout(() => { playCaptureFanfare(); spawnFloatingText(px.x, px.y - 8, '🪙 +' + fx.goldReward, '#ffe082'); }, 190);
          updateHUD();
        }
      });
    }, 140);
  } else if (fx.type === 'HIT' || fx.type === 'CAPTURE') {
    const isCrit = fx.combo >= 3 || fx.damage >= 150;
    setTimeout(() => {
      playWhoosh();
      state.projectiles.push({
        sx: srcPx.x, sy: srcPx.y - 16, tx: px.x, ty: px.y - 4, progress: 0, speed: 0.068, color: isCrit ? '#ffea00' : '#ff7043',
        onImpact: () => {
          playHeavyImpact(isCrit); state.hitStopFrames = isCrit ? 6 : 4; state.screenFlashAlpha = isCrit ? 0.26 : 0.16; state.screenFlashColor = isCrit ? '#fff3c4' : '#ffebee';
          state.cam.shake = fx.type === 'CAPTURE' ? 17 : 13;
          const t = state.tiles.get(hexKey(fx.q, fx.r));
          if (t) { t.liftY = 11; t.bounceVel = -8.2; t.shakeTime = 0.58; t.flashAlpha = 0.96; t.flashColor = '#fff'; t.crackAlpha = 1; t.hp = fx.type === 'CAPTURE' ? 0 : fx.tile.hp; t.hpBarScale = 1.6; t.hpBarShake = 0.45; t.hpBarFlash = 1; t.trailDelay = 28; }
          spawnSlash(px.x, px.y - 6, -0.65, isCrit ? '#ffea00' : '#fff', 13);
          if (isCrit || fx.type === 'CAPTURE') spawnSlash(px.x, px.y - 6, 0.65, '#ff7043', 10);
          spawnShockwave(px.x, px.y, isCrit ? '#ffea00' : '#ff5252', 72, 6);
          spawnBurstParticles(px.x, px.y - 8, ['#ff1744', '#ff9100', '#ffea00', '#fff'], isCrit ? 34 : 26, 6);
          spawnFloatingText(px.x, px.y - 14, isCrit ? ('⚡ CRIT -' + fx.damage + '!') : ('💥 -' + fx.damage + ' HP'), isCrit ? '#ffea00' : '#ff5252', true);
          if (fx.type === 'CAPTURE') {
            setTimeout(() => {
              playCaptureFanfare(); const nt = upsertClientTile(fx.tile, true); nt.displayHp = nt.trailHp = 100; nt.crackAlpha = 0; nt.flagDrop = 52; nt.bounceVel = -7.5; nt.flashAlpha = 0.9; nt.flashColor = '#ffd54f';
              state.cam.shake = 9; rebuildTerritoryCache();
              state.lightBeams.push({ x: px.x, y: px.y, color: '#ffd54f', life: 1, width: 54 });
              spawnShockwave(px.x, px.y, '#29b6f6', 86, 5.5); spawnBurstParticles(px.x, px.y - 16, ['#ffd54f', '#29b6f6', '#66bb6a', '#ff80ab', '#fff'], 38, 6.2);
              spawnFloatingText(px.x, px.y - 32, '🚩 領地佔領！', '#ffd54f', true);
              setTimeout(() => spawnFloatingText(px.x, px.y - 10, '🪙 +' + fx.goldReward, '#ffe082'), 180);
              updateHUD();
            }, 420);
          } else setTimeout(() => spawnFloatingText(px.x, px.y - 6, '🪙 +' + fx.goldReward, '#ffe082'), 240);
        }
      });
    }, 140);
  } else if (fx.type === 'TRAIN') {
    setTimeout(() => {
      const t = upsertClientTile(fx.tile, true); t.hpBarScale = 1.45; t.hpBarFlash = 1; t.bounceVel = -5.5; t.flashAlpha = 0.8; t.flashColor = '#4ade80';
      spawnRepairFX(px.x, px.y, fx.healAmount || 60, '🔨 訓練強化 +60');
      setTimeout(() => spawnFloatingText(px.x, px.y - 4, '🪙 +' + fx.goldReward, '#ffe082'), 210);
    }, 150);
  } else if (fx.type === 'REPAIR') {
    setTimeout(() => {
      const t = upsertClientTile(fx.tile, true); t.crackAlpha = 0; t.hpBarScale = 1.55; t.hpBarFlash = 1; t.bounceVel = -6.0; t.flashAlpha = 0.85; t.flashColor = '#34d399';
      spawnRepairFX(px.x, px.y, fx.healAmount || 140);
      setTimeout(() => spawnFloatingText(px.x, px.y - 4, '🪙 +' + fx.goldReward, '#ffe082'), 230);
    }, 150);
  } else if (fx.type === 'EVOLVE') {
    setTimeout(() => {
      const t = upsertClientTile(fx.tile, true); t.crackAlpha = 0; t.decoScale = 0.08; t.hpBarScale = 1.6; t.hpBarFlash = 1; t.bounceVel = -9.5; t.flashAlpha = 0.92; t.flashColor = '#fde047';
      rebuildTerritoryCache();
      spawnEvolutionFX(px.x, px.y, fx.tier || t.terrain_tier || 1, fx.stageName || '進階地形', fx.stageIcon || '🌟');
      setTimeout(() => spawnFloatingText(px.x, px.y - 4, '🪙 +' + fx.goldReward, '#ffe082'), 260);
    }, 150);
  } else {
    setTimeout(() => { playWrongThud(); spawnFloatingText(px.x, px.y - 12, '💨 攻擊落空', '#eceff1'); }, 150);
  }
}

// --- Canvas & Camera ---
const canvas = document.getElementById('gameCanvas'), ctx = canvas.getContext('2d', { alpha: false });
const mmCanvas = document.getElementById('minimapCanvas'), mmCtx = mmCanvas.getContext('2d');
let oceanGrad = null;

let lastViewportMobile = window.innerWidth <= 680;
if (lastViewportMobile) {
  document.getElementById('lbPanel').classList.add('collapsed');
}
function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = window.innerWidth, h = window.innerHeight;
  canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  oceanGrad = ctx.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, Math.max(w, h) * 0.85);
  oceanGrad.addColorStop(0, '#5ae0e6'); oceanGrad.addColorStop(0.55, '#25a7ba'); oceanGrad.addColorStop(1, '#126e84');
  const nowMobile = w <= 680;
  if (nowMobile !== lastViewportMobile) {
    lastViewportMobile = nowMobile;
    state.minimapVisible = !nowMobile;
    const mmCard = document.getElementById('minimapCard');
    mmCard.classList.toggle('mobile-hidden', nowMobile);
    mmCard.style.display = state.minimapVisible ? 'block' : 'none';
    document.getElementById('lbPanel').classList.toggle('collapsed', nowMobile);
  }
  repositionShieldPopup();
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function centerOnHome(smooth = false) {
  const hq = state.user?.home_q ?? 0, hr = state.user?.home_r ?? 0, px = hexToPixel(hq, hr);
  const z = window.innerWidth < 680 ? 0.72 : 0.9;
  const tx = window.innerWidth / 2 - px.x * z, ty = window.innerHeight / 2 - px.y * z;
  state.cam.vx = 0; state.cam.vy = 0; state.cam.wheelZoomTarget = null;
  if (smooth) { state.cam.targetX = tx; state.cam.targetY = ty; state.cam.targetZoom = z; }
  else { state.cam.x = tx; state.cam.y = ty; state.cam.zoom = z; }
}
function focusOnPoint(wx, wy) {
  const sx = wx * state.cam.zoom + state.cam.x, sy = wy * state.cam.zoom + state.cam.y;
  if (sx < 140 || sx > window.innerWidth - 180 || sy < 110 || sy > window.innerHeight - 150) {
    state.cam.vx = 0; state.cam.vy = 0;
    state.cam.targetX = window.innerWidth / 2 - wx * state.cam.zoom;
    state.cam.targetY = window.innerHeight / 2 - wy * state.cam.zoom;
  }
}
function zoomBy(factor) {
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  const curTarget = state.cam.wheelZoomTarget ?? state.cam.zoom;
  state.cam.targetZoom = null; state.cam.targetX = null; state.cam.targetY = null;
  state.cam.vx = 0; state.cam.vy = 0;
  state.cam.wheelAnchorScreen = { x: cx, y: cy };
  state.cam.wheelAnchorWorld = s2w(cx, cy);
  state.cam.wheelZoomTarget = Math.max(0.38, Math.min(2.1, curTarget * factor));
  showGesturePill('🔍 縮放 ' + Math.round(state.cam.wheelZoomTarget * 100) + '%', true, 750);
}
function clampCameraSoft() {
  const maxSpan = (state.worldRadius + 7) * HEX_SIZE * 1.65 * state.cam.zoom;
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  const minX = cx - maxSpan, maxX = cx + maxSpan;
  const minY = cy - maxSpan * Y_SCALE, maxY = cy + maxSpan * Y_SCALE;
  if (state.cam.x < minX) { state.cam.x = minX; state.cam.vx = 0; }
  else if (state.cam.x > maxX) { state.cam.x = maxX; state.cam.vx = 0; }
  if (state.cam.y < minY) { state.cam.y = minY; state.cam.vy = 0; }
  else if (state.cam.y > maxY) { state.cam.y = maxY; state.cam.vy = 0; }
}
function toggleMinimap() {
  state.minimapVisible = !state.minimapVisible;
  document.getElementById('minimapCard').classList.toggle('mobile-hidden', !state.minimapVisible);
  document.getElementById('minimapCard').style.display = state.minimapVisible ? 'block' : 'none';
}

function drawBuilding(type, color, time, tile) {
  ctx.fillStyle = 'rgba(0,0,0,0.24)'; ctx.beginPath(); ctx.ellipse(1, 4.5, 22, 9.5, 0, 0, Math.PI * 2); ctx.fill();

  if (type === 'castle' || type === 'pasture_castle') {
    ctx.fillStyle = '#d7ccc8'; ctx.fillRect(-14, -16, 28, 18); ctx.fillStyle = '#f5f0ec'; ctx.fillRect(-14, -16, 14, 18);
    [-16, 9].forEach(tx => { ctx.fillStyle = '#f5f0ec'; ctx.fillRect(tx, -25, 8.5, 27); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(tx + 4.2, -36); ctx.lineTo(tx - 2, -24); ctx.lineTo(tx + 10.5, -24); ctx.closePath(); ctx.fill(); });
    ctx.fillStyle = '#f5f0ec'; ctx.fillRect(-5.5, -30, 11, 15); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(-7.5, -29); ctx.lineTo(7.5, -29); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4e342e'; ctx.beginPath(); ctx.arc(0, -2, 5.5, Math.PI, 0); ctx.lineTo(5.5, 2); ctx.lineTo(-5.5, 2); ctx.closePath(); ctx.fill();
    if (type === 'pasture_castle') {
      ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, -44, 3, 0, Math.PI * 2); ctx.fill();
    }
  } else if (type === 'sheep' || type === 'pasture_sheep') {
    ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-18, -9); ctx.lineTo(18, -9); ctx.moveTo(-14, -11); ctx.lineTo(-14, -5); ctx.moveTo(14, -11); ctx.lineTo(14, -5); ctx.stroke();
    const hop = Math.abs(Math.sin(time * 0.0055 + tile.q)) * 4;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4, -4 - hop, 6.5, 0, Math.PI * 2); ctx.arc(7, -2 - hop * 0.7, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#37474f'; ctx.beginPath(); ctx.arc(2, -5 - hop, 3, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'pasture_cow') {
    // Red Farm Barn + Grazing Cow (★★2)
    ctx.fillStyle = '#b91c1c'; ctx.fillRect(-15, -18, 22, 19);
    ctx.fillStyle = '#dc2626'; ctx.fillRect(-15, -18, 11, 19);
    ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.moveTo(-17, -18); ctx.lineTo(-4, -29); ctx.lineTo(9, -18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7f1d1d'; ctx.fillRect(-8, -9, 8, 10);
    const bob = Math.abs(Math.sin(time * 0.004 + tile.r)) * 2;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(12, -3 - bob, 7.5, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1f2937'; ctx.beginPath(); ctx.arc(10, -4 - bob, 2.6, 0, Math.PI * 2); ctx.arc(17, -4 - bob, 2.8, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'desert_camel') {
    // Desert Caravan Tent (★1)
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.moveTo(-16, 2); ctx.lineTo(-4, -22); ctx.lineTo(10, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.moveTo(-10, 2); ctx.lineTo(-4, -22); ctx.lineTo(2, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d97706'; ctx.beginPath(); ctx.arc(12, -4, 5, 0, Math.PI * 2); ctx.arc(15, -10, 3.2, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'desert_oasis') {
    // Shimmering Emerald Oasis + Palm (★★2)
    const shimmer = 0.65 + 0.35 * Math.sin(time * 0.005 + tile.q);
    ctx.fillStyle = '#06b6d4'; ctx.beginPath(); ctx.ellipse(-2, 0, 17, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(207,250,254,' + shimmer + ')'; ctx.beginPath(); ctx.ellipse(-4, -1, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(10, 2); ctx.quadraticCurveTo(14, -11, 8, -22); ctx.stroke();
    ctx.fillStyle = '#16a34a';
    [-1, 0, 1].forEach(d => { ctx.beginPath(); ctx.ellipse(8 + d * 7, -23 + Math.abs(d) * 2, 7.5, 2.8, d * 0.45, 0, Math.PI * 2); ctx.fill(); });
  } else if (type === 'desert_pyramid') {
    // Radiant Golden Pyramid (★★★3)
    ctx.fillStyle = '#d97706'; ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(-20, 3); ctx.lineTo(2, 7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(2, 7); ctx.lineTo(20, 1); ctx.closePath(); ctx.fill();
    const glow = 0.6 + 0.4 * Math.sin(time * 0.006);
    ctx.fillStyle = 'rgba(254,240,138,' + glow + ')'; ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(-5, -24); ctx.lineTo(5, -24); ctx.closePath(); ctx.fill();
  } else if (type === 'snow_snowman') {
    // Cheerful Snowman (★1)
    const sway = Math.sin(time * 0.004 + tile.q) * 1.4;
    ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(0, -4, 9.5, 0, Math.PI * 2); ctx.arc(sway, -17, 6.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ef4444'; ctx.fillRect(-7 + sway * 0.5, -12, 14, 3.2);
    ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.moveTo(sway + 2, -17); ctx.lineTo(sway + 9, -15.5); ctx.lineTo(sway + 2, -14.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1e293b'; ctx.fillRect(-5 + sway, -25, 10, 4); ctx.fillRect(-7 + sway, -22, 14, 2);
  } else if (type === 'snow_cabin') {
    // Cozy Alpine Cabin (★★2)
    ctx.fillStyle = '#78350f'; ctx.fillRect(-13, -15, 22, 16);
    ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.moveTo(-16, -14); ctx.lineTo(-2, -26); ctx.lineTo(12, -14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fde047'; ctx.fillRect(-7, -10, 6, 6);
    drawStaticSnowPine(ctx, 14, 2, 0.9);
  } else if (type === 'snow_palace') {
    // Crystalline Ice Palace (★★★3)
    const gl = 0.65 + 0.35 * Math.sin(time * 0.006 + tile.r);
    ctx.fillStyle = '#bae6fd'; ctx.fillRect(-14, -18, 28, 20);
    ctx.fillStyle = '#e0f2fe'; ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(-10, -18); ctx.lineTo(10, -18); ctx.closePath(); ctx.fill();
    [-13, 13].forEach(sx => { ctx.fillStyle = '#7dd3fc'; ctx.beginPath(); ctx.moveTo(sx, -33); ctx.lineTo(sx - 5, -15); ctx.lineTo(sx + 5, -15); ctx.closePath(); ctx.fill(); });
    ctx.fillStyle = 'rgba(255,255,255,' + gl + ')'; ctx.beginPath(); ctx.arc(0, -42, 3.5, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'rock_crystal') {
    // Mythril Crystal Cluster (★1)
    const p = 0.65 + 0.35 * Math.sin(time * 0.006 + tile.q);
    ctx.fillStyle = '#7c3aed'; ctx.beginPath(); ctx.moveTo(-12, 2); ctx.lineTo(-7, -22); ctx.lineTo(0, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.moveTo(-2, 3); ctx.lineTo(4, -27); ctx.lineTo(12, 3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + p + ')'; ctx.beginPath(); ctx.arc(4, -24, 2.6, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'rock_tower') {
    // Arcane Observatory Spire (★★2)
    ctx.fillStyle = '#475569'; ctx.fillRect(-7, -28, 14, 30);
    ctx.fillStyle = '#3b82f6'; ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(-10, -27); ctx.lineTo(10, -27); ctx.closePath(); ctx.fill();
    const ox = Math.cos(time * 0.005) * 12, oy = Math.sin(time * 0.005) * 4 - 36;
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(ox, oy, 3, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'rock_citadel') {
    // Thunder Crystal Citadel (★★★3)
    const p = 0.5 + 0.5 * Math.sin(time * 0.009);
    ctx.fillStyle = '#334155'; ctx.fillRect(-16, -20, 32, 22);
    ctx.fillStyle = '#0ea5e9'; ctx.beginPath(); ctx.moveTo(0, -44); ctx.lineTo(-8, -20); ctx.lineTo(8, -20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(125,211,252,' + p + ')'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -32, 11 + p * 3, 0, Math.PI * 2); ctx.stroke();
  } else if (type === 'sakura_seed') {
    // Blooming Sakura Tree + Drifting Petals (★1)
    ctx.fillStyle = '#5d4037'; ctx.fillRect(-3, -14, 6, 16);
    [{ x: 0, y: -21, r: 12, c: '#f472b6' }, { x: -8, y: -17, r: 8.5, c: '#fbcfe8' }, { x: 8, y: -17, r: 8.5, c: '#f9a8d4' }].forEach(b => { ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); });
    for (let i = 0; i < 3; i++) {
      const ph = ((time * 0.001 + i * 0.33 + tile.q) % 1);
      ctx.fillStyle = 'rgba(251,207,232,' + (1 - ph) + ')';
      ctx.beginPath(); ctx.arc(-10 + i * 10 + Math.sin(ph * 6) * 4, -22 + ph * 26, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (type === 'shrine' || type === 'sakura_shrine') {
    ctx.fillStyle = '#5d4037'; ctx.fillRect(7.5, -15, 4, 16);
    [{ x: 10, y: -20, r: 9.5, c: '#f06292' }, { x: 3.5, y: -17, r: 7.5, c: '#f8bbd0' }, { x: 15, y: -16, r: 7, c: '#ec407a' }].forEach(b => { ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = '#d32f2f'; ctx.fillRect(-13.5, -19, 3.6, 22); ctx.fillRect(0.5, -19, 3.6, 22); ctx.fillRect(-16.5, -15.5, 23, 3); ctx.fillRect(-19, -22, 28, 3.5);
    const ph = ((time * 0.0012 + tile.r) % 1);
    ctx.fillStyle = 'rgba(255,205,225,' + (1 - ph) + ')';
    ctx.beginPath(); ctx.arc(10 + Math.sin(ph * 6) * 5, -20 + ph * 24, 2.2, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'sakura_temple') {
    // ★★★ Sakura Pagoda Castle with Falling Petal Shower
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(-13, -12, 26, 14);
    ctx.fillStyle = '#db2777'; ctx.beginPath(); ctx.moveTo(-19, -11); ctx.lineTo(0, -19); ctx.lineTo(19, -11); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(-9, -24, 18, 10);
    ctx.fillStyle = '#ec4899'; ctx.beginPath(); ctx.moveTo(-14, -23); ctx.lineTo(0, -32); ctx.lineTo(14, -23); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fde047'; ctx.fillRect(-1.5, -39, 3, 9);
    for (let i = 0; i < 4; i++) {
      const ph = ((time * 0.0013 + i * 0.25 + tile.q) % 1);
      ctx.fillStyle = 'rgba(251,207,232,' + (1 - ph) + ')';
      ctx.beginPath(); ctx.arc(-14 + i * 9 + Math.sin(ph * 6 + i) * 5, -34 + ph * 38, 2.3, 0, Math.PI * 2); ctx.fill();
    }
  } else if (type === 'golden_sun') {
    // ★★★ Legendary Sun Sanctuary (太陽的恩賜)
    const rot = time * 0.0025;
    ctx.save();
    ctx.translate(0, -28);
    ctx.rotate(rot);
    ctx.strokeStyle = 'rgba(253,224,71,0.72)'; ctx.lineWidth = 2;
    for (let r = 0; r < 8; r++) {
      const a = (Math.PI / 4) * r;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#fef3c7'; ctx.fillRect(-15, -14, 30, 16);
    [-11, -4, 4, 11].forEach(px => { ctx.fillStyle = '#fbbf24'; ctx.fillRect(px - 1.5, -14, 3, 15); });
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.moveTo(-19, -14); ctx.lineTo(0, -25); ctx.lineTo(19, -14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, -28, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -28, 3.5, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'tree') {
    drawStaticSnowPine(ctx, 0, 3.5, 1.5); ctx.fillStyle = '#ffd600'; ctx.beginPath(); ctx.arc(0, -34, 4.2, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSingleTile(t, time, nowMs, myId, isSpotlighted) {
  const k = t.key, mon = state.monsters.get(k);
  const isPanning = state.gestureMode === 'panning' || state.gestureMode === 'pinching';
  const isHov = !isPanning && state.hoveredHex && state.hoveredHex.q === t.q && state.hoveredHex.r === t.r;
  const isPressed = state.pressedHex && state.pressedHex.q === t.q && state.pressedHex.r === t.r;
  const isSel = state.selectedCoordKey === k;
  const sx = t.shakeTime > 0 ? (Math.random() - 0.5) * t.shakeTime * 19 : 0, sy = t.shakeTime > 0 ? (Math.random() - 0.5) * t.shakeTime * 19 : 0;
  const cx = t.x + sx, cy = t.y + sy + t.liftY;
  ctx.drawImage(t.sprite, cx - SPRITE_CX, cy - SPRITE_CY, SPRITE_W, SPRITE_H);

  if (t.outerBorderMask !== 0 && t.owner_id) {
    const bSize = HEX_SIZE - 4.0; ctx.lineCap = 'round';
    for (let e = 0; e < 6; e++) {
      if ((t.outerBorderMask & (1 << e)) === 0) continue;
      const u1 = UNIT_HEX_PTS[e], u2 = UNIT_HEX_PTS[(e + 1) % 6];
      if (isSpotlighted) { ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 7.2; ctx.beginPath(); ctx.moveTo(cx + u1.x * bSize, cy + u1.y * bSize); ctx.lineTo(cx + u2.x * bSize, cy + u2.y * bSize); ctx.stroke(); }
      ctx.strokeStyle = isSpotlighted ? '#ffea00' : t.owner_color; ctx.lineWidth = isSpotlighted ? 3.8 : 3.4;
      ctx.beginPath(); ctx.moveTo(cx + u1.x * bSize, cy + u1.y * bSize); ctx.lineTo(cx + u2.x * bSize, cy + u2.y * bSize); ctx.stroke();
    }
  }
  if (t.isAttackable && !state.focusedOwnerId && !mon) {
    ctx.save(); traceHexAt(ctx, cx, cy, HEX_SIZE - 4.5); ctx.setLineDash([7, 4.5]); ctx.lineDashOffset = -time * 0.022;
    ctx.strokeStyle = 'rgba(255,224,70,' + (0.6 + 0.4 * Math.sin(time * 0.006)) + ')'; ctx.lineWidth = 2.8; ctx.stroke(); ctx.restore();
  }
  if (isPressed) {
    traceHexAt(ctx, cx, cy, HEX_SIZE - 0.5);
    ctx.fillStyle = 'rgba(251,191,36,0.28)'; ctx.fill();
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3.2; ctx.stroke();
  } else if (isHov) {
    traceHexAt(ctx, cx, cy, HEX_SIZE - 0.5);
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
  }
  if (isSel) {
    ctx.save();
    traceHexAt(ctx, cx, cy, HEX_SIZE - 1);
    ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3.4; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(cx, cy + 2, 22, 16, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 28, cy + 2); ctx.lineTo(cx - 16, cy + 2); ctx.moveTo(cx + 16, cy + 2); ctx.lineTo(cx + 28, cy + 2); ctx.moveTo(cx, cy - 18); ctx.lineTo(cx, cy - 9); ctx.moveTo(cx, cy + 13); ctx.lineTo(cx, cy + 22); ctx.stroke();
    ctx.restore();
  }
  if (t.crackAlpha > 0.02) { ctx.save(); ctx.globalAlpha = t.crackAlpha * 0.78; ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx - 14, cy - 6); ctx.lineTo(cx - 2, cy); ctx.lineTo(cx + 13, cy + 5); ctx.moveTo(cx - 2, cy); ctx.lineTo(cx + 6, cy - 10); ctx.stroke(); ctx.restore(); }

  if (mon) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 0.007), bob = Math.sin(time * 0.006 + t.q) * 4.5;
    ctx.save();
    ctx.fillStyle = 'rgba(171,71,188,' + (0.28 * pulse) + ')';
    ctx.strokeStyle = 'rgba(234,128,252,' + (0.7 + 0.3 * pulse) + ')'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(cx, cy + 2, 24, 17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = '32px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(mon.icon, cx, cy - 11 + bob);
    if (!isSel) {
      const bw = 48, bh = 7, bx = cx - 24, by = cy + 14;
      ctx.fillStyle = '#1a0a24'; ctx.beginPath(); ctx.roundRect(bx - 1, by - 1, bw + 2, bh + 2, 4); ctx.fill();
      ctx.fillStyle = '#e040fb'; ctx.beginPath(); ctx.roundRect(bx, by, bw * Math.max(0, mon.hp / mon.max_hp), bh, 3); ctx.fill();
    }
    ctx.restore();
  } else {
    if (t.deco) { ctx.save(); ctx.translate(cx, cy + 4); ctx.scale(t.decoScale, t.decoScale); drawBuilding(t.deco, t.owner_color, time, t); ctx.restore(); }
    if (t.terrain_tier > 0 && !isSel) {
      ctx.save();
      ctx.font = '900 10px sans-serif'; ctx.textAlign = 'center';
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3;
      const stars = '★'.repeat(Math.min(3, t.terrain_tier));
      ctx.strokeText(stars, cx + 14, cy - 16);
      ctx.fillStyle = t.terrain_tier >= 3 ? '#fde047' : '#fbbf24';
      ctx.fillText(stars, cx + 14, cy - 16);
      ctx.restore();
    }
    if (t.shield_until > nowMs) {
      const shPulse = 0.2 + 0.08 * Math.sin(time * 0.006 + t.q);
      ctx.save(); ctx.fillStyle = 'rgba(255,215,64,' + shPulse + ')'; ctx.strokeStyle = 'rgba(255,241,118,0.88)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy - 4, 24, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    const fx = cx - 18, fy = cy + 7 - t.flagDrop, wave = Math.sin(time * 0.008 + t.q) * 2.2;
    ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 22); ctx.stroke();
    ctx.fillStyle = t.owner_id ? t.owner_color : '#37474f';
    ctx.beginPath(); ctx.moveTo(fx + 1, fy - 21); ctx.quadraticCurveTo(fx + 7.5, fy - 21 + wave, fx + 14.5, fy - 16.8 - wave * 0.5); ctx.quadraticCurveTo(fx + 7.5, fy - 12 + wave, fx + 1, fy - 12); ctx.closePath(); ctx.fill();
    if (t.owner_id === myId) { ctx.fillStyle = '#ffeb3b'; ctx.beginPath(); ctx.arc(fx + 5, fy - 16.5 + wave * 0.3, 1.8, 0, Math.PI * 2); ctx.fill(); }
    if (!isSel && (t.hpBarScale > 1.03 || t.trailHp > t.hp + 1 || t.max_hp > 120 || t.hp < t.max_hp || (t.owner_id && !isTileFriendly(t)) || isHov)) {
      ctx.save();
      const jx = t.hpBarShake > 0 ? (Math.random() - 0.5) * t.hpBarShake * 11 : 0;
      ctx.translate(cx + jx, cy + 17); ctx.scale(t.hpBarScale, t.hpBarScale);
      const bw = 46, bh = 8, bx = -23, by = -4;
      ctx.fillStyle = t.hpBarFlash > 0.2 ? '#fff' : 'rgba(15,23,42,0.88)'; ctx.beginPath(); ctx.roundRect(bx - 1.5, by - 1.5, bw + 3, bh + 3, 4); ctx.fill();
      ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 3); ctx.fill();
      const tr = Math.max(0, Math.min(1, t.trailHp / t.max_hp)); if (tr > 0) { ctx.fillStyle = t.hpBarFlash > 0.15 ? '#fff' : '#fbbf24'; ctx.beginPath(); ctx.roundRect(bx, by, bw * tr, bh, 3); ctx.fill(); }
      const hr = Math.max(0, Math.min(1, t.displayHp / t.max_hp)); if (hr > 0) { ctx.fillStyle = isTileFriendly(t) ? '#38bdf8' : '#ef4444'; ctx.beginPath(); ctx.roundRect(bx, by, bw * hr, bh, 3); ctx.fill(); }
      ctx.restore();
    }
  }
  if (t.flashAlpha > 0.01) { ctx.save(); traceHexAt(ctx, cx, cy, HEX_SIZE - 0.5); ctx.globalAlpha = t.flashAlpha; ctx.fillStyle = t.flashColor; ctx.fill(); ctx.restore(); }
}

function drawHoverIntentBadge() {
  if (!state.user || state.selectedCoordKey || state.gestureMode === 'panning' || state.gestureMode === 'pinching' || !state.hoveredHex) return;
  if (window.innerWidth <= 680) return;
  const k = hexKey(state.hoveredHex.q, state.hoveredHex.r);
  const mon = state.monsters.get(k);
  const tile = state.tiles.get(k);
  const ocean = !tile ? state.expandableOceanMap.get(k) : null;
  let label = '', accent = '#fbbf24', wx = 0, wy = 0;

  if (mon) {
    const px = hexToPixel(mon.q, mon.r); wx = px.x; wy = px.y - 42;
    label = '☠️ 點擊討伐 ' + mon.name; accent = '#e879f9';
  } else if (tile) {
    wx = tile.x; wy = tile.y + tile.liftY - 40;
    if (state.targetingItem) {
      label = '🎯 施放 ' + state.targetingItem.icon + state.targetingItem.name; accent = '#f97316';
    } else if (isTileFriendly(tile)) {
      label = Number(tile.owner_id) === Number(state.user.id) ? '🔨 點擊訓練強化' : ('🛡️ 協防 ' + (tile.owner_name || '隊友'));
      accent = '#4ade80';
    } else if (tile.isAttackable) {
      label = tile.owner_id ? ('⚔️ 點擊攻打 ' + tile.owner_name) : '🚩 點擊答題佔領';
      accent = '#f87171';
    } else {
      label = tile.owner_id ? ('🔒 ' + tile.owner_name + '（需相鄰）') : '✨ 中立野地（可空降）';
      accent = '#94a3b8';
    }
  } else if (ocean) {
    wx = ocean.x; wy = ocean.y - 34;
    label = state.protectedOceans.has(k) ? '🐳 保育海域' : '🏝️ 點擊填海造陸';
    accent = '#22d3ee';
  } else {
    return;
  }

  ctx.save();
  ctx.font = '800 12px "Outfit","Noto Sans TC",sans-serif';
  const tw = ctx.measureText(label).width;
  const bw = tw + 18, bh = 24, bx = wx - bw / 2, by = wy - bh / 2;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 999); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, wx, wy + 0.5);
  ctx.restore();
}

// --- Interactive Minimap Rendering & Click/Drag ---
const MM_W = 160, MM_H = 132;
let mmScale = 0.055;
function drawMinimap(time) {
  if (!state.minimapVisible) return;
  const maxWorldSpan = (state.worldRadius + 4) * HEX_SIZE * 3.1;
  mmScale = Math.min(MM_W / maxWorldSpan, MM_H / (maxWorldSpan * Y_SCALE));
  const ox = MM_W / 2, oy = MM_H / 2;

  mmCtx.clearRect(0, 0, MM_W, MM_H);
  for (let i = 0; i < state.sortedTiles.length; i++) {
    const t = state.sortedTiles[i];
    const mx = ox + t.x * mmScale, my = oy + t.y * mmScale;
    mmCtx.fillStyle = t.owner_id ? t.owner_color : (t.terrain === 'snow' ? '#cbd5e1' : (t.terrain === 'desert' ? '#eab308' : '#4d7c0f'));
    mmCtx.fillRect(mx - 2, my - 1.6, 4, 3.2);
  }

  // Bosses
  const pulseR = 2.4 + Math.sin(time * 0.008) * 0.9;
  for (const m of state.monsters.values()) {
    const px = hexToPixel(m.q, m.r);
    mmCtx.fillStyle = '#e879f9';
    mmCtx.beginPath(); mmCtx.arc(ox + px.x * mmScale, oy + px.y * mmScale, pulseR, 0, Math.PI * 2); mmCtx.fill();
  }

  // Home Base Star
  if (state.user) {
    const hp = hexToPixel(state.user.home_q ?? 0, state.user.home_r ?? 0);
    mmCtx.fillStyle = '#fde047';
    mmCtx.beginPath(); mmCtx.arc(ox + hp.x * mmScale, oy + hp.y * mmScale, 3.2, 0, Math.PI * 2); mmCtx.fill();
  }

  // Camera Viewport Box
  const tl = s2w(0, 0), br = s2w(window.innerWidth, window.innerHeight);
  const rx = ox + tl.x * mmScale, ry = oy + tl.y * mmScale;
  const rw = (br.x - tl.x) * mmScale, rh = (br.y - tl.y) * mmScale;
  mmCtx.strokeStyle = '#ffffff';
  mmCtx.lineWidth = 1.4;
  mmCtx.strokeRect(rx, ry, rw, rh);
}

let mmDragging = false;
function panFromMinimapEvent(clientX, clientY) {
  const rect = mmCanvas.getBoundingClientRect();
  const lx = (clientX - rect.left) * (MM_W / rect.width);
  const ly = (clientY - rect.top) * (MM_H / rect.height);
  const wx = (lx - MM_W / 2) / mmScale;
  const wy = (ly - MM_H / 2) / mmScale;
  state.cam.targetX = null; state.cam.targetY = null;
  state.cam.x = window.innerWidth / 2 - wx * state.cam.zoom;
  state.cam.y = window.innerHeight / 2 - wy * state.cam.zoom;
}
mmCanvas.addEventListener('pointerdown', e => { mmDragging = true; mmCanvas.setPointerCapture(e.pointerId); panFromMinimapEvent(e.clientX, e.clientY); });
mmCanvas.addEventListener('pointermove', e => { if (mmDragging) panFromMinimapEvent(e.clientX, e.clientY); });
mmCanvas.addEventListener('pointerup', () => { mmDragging = false; });

// --- Main Render Loop (Delta-Time Smooth 60-120FPS + Zero-GC Buffers) ---
let fpsFrames = 0, fpsLast = performance.now(), mmFrameCount = 0, lastFrameTime = performance.now();
const visNormal = [], visFocused = [], allVis = [];
const pressedKeys = new Set();

function render(time) {
  const dt = Math.min(0.05, Math.max(0.001, (time - lastFrameTime) / 1000));
  lastFrameTime = time;
  const dt60 = dt * 60;
  const nowMs = Date.now();
  const damp = (rate) => 1 - Math.exp(-rate * dt);

  fpsFrames++;
  if (time - fpsLast >= 500) {
    document.getElementById('fpsText').textContent = Math.round(fpsFrames * 1000 / (time - fpsLast)) + ' FPS';
    fpsFrames = 0; fpsLast = time;
  }

  const w = window.innerWidth, h = window.innerHeight, paused = state.hitStopFrames > 0;
  if (paused) state.hitStopFrames--;

  if (!paused) {
    // Keyboard smooth panning (Arrows / WASD)
    if (pressedKeys.size > 0 && state.user) {
      const panSpeed = 620 * dt;
      let kx = 0, ky = 0;
      if (pressedKeys.has('ArrowLeft') || pressedKeys.has('KeyA')) kx += panSpeed;
      if (pressedKeys.has('ArrowRight') || pressedKeys.has('KeyD')) kx -= panSpeed;
      if (pressedKeys.has('ArrowUp') || pressedKeys.has('KeyW')) ky += panSpeed;
      if (pressedKeys.has('ArrowDown') || pressedKeys.has('KeyS')) ky -= panSpeed;
      if (kx || ky) {
        state.cam.targetX = state.cam.targetY = null;
        state.cam.vx = 0; state.cam.vy = 0;
        state.cam.x += kx; state.cam.y += ky;
        clampCameraSoft();
      }
    }

    // Smooth focal-point wheel / button zoom
    if (state.cam.wheelZoomTarget !== null && state.cam.wheelAnchorWorld && state.cam.wheelAnchorScreen) {
      const kZoom = damp(16);
      state.cam.zoom += (state.cam.wheelZoomTarget - state.cam.zoom) * kZoom;
      state.cam.x = state.cam.wheelAnchorScreen.x - state.cam.wheelAnchorWorld.x * state.cam.zoom;
      state.cam.y = state.cam.wheelAnchorScreen.y - state.cam.wheelAnchorWorld.y * state.cam.zoom;
      if (Math.abs(state.cam.wheelZoomTarget - state.cam.zoom) < 0.002) {
        state.cam.zoom = state.cam.wheelZoomTarget;
        state.cam.x = state.cam.wheelAnchorScreen.x - state.cam.wheelAnchorWorld.x * state.cam.zoom;
        state.cam.y = state.cam.wheelAnchorScreen.y - state.cam.wheelAnchorWorld.y * state.cam.zoom;
        state.cam.wheelZoomTarget = null;
      }
      clampCameraSoft();
    }

    // Target camera glide (Home / Boss / Battle Feed jump)
    if (state.cam.targetX !== null) {
      const kCam = damp(9.5);
      state.cam.x += (state.cam.targetX - state.cam.x) * kCam;
      state.cam.y += (state.cam.targetY - state.cam.y) * kCam;
      if (Math.hypot(state.cam.targetX - state.cam.x, state.cam.targetY - state.cam.y) < 0.6) {
        state.cam.x = state.cam.targetX; state.cam.y = state.cam.targetY;
        state.cam.targetX = state.cam.targetY = null;
      }
    }
    if (state.cam.targetZoom !== null) {
      const kZ = damp(9.5);
      state.cam.zoom += (state.cam.targetZoom - state.cam.zoom) * kZ;
      if (Math.abs(state.cam.targetZoom - state.cam.zoom) < 0.003) {
        state.cam.zoom = state.cam.targetZoom;
        state.cam.targetZoom = null;
      }
    }

    // Kinetic inertia coasting after drag release
    if (state.gestureMode === 'idle' && (Math.abs(state.cam.vx) > 6 || Math.abs(state.cam.vy) > 6)) {
      state.cam.x += state.cam.vx * dt;
      state.cam.y += state.cam.vy * dt;
      const friction = Math.exp(-7.8 * dt);
      state.cam.vx *= friction;
      state.cam.vy *= friction;
      clampCameraSoft();
    } else if (state.gestureMode === 'idle') {
      state.cam.vx = 0; state.cam.vy = 0;
    }

    if (state.screenFlashAlpha > 0) state.screenFlashAlpha = Math.max(0, state.screenFlashAlpha - 2.1 * dt);
  }

  let shakeX = 0, shakeY = 0;
  if (state.cam.shake > 0.25) {
    shakeX = (Math.random() - 0.5) * state.cam.shake * 2;
    shakeY = (Math.random() - 0.5) * state.cam.shake * 2;
    if (!paused) state.cam.shake *= Math.pow(0.84, dt60);
  } else state.cam.shake = 0;

  ctx.fillStyle = oceanGrad; ctx.fillRect(0, 0, w, h);

  const margin = 125;
  const minWX = (-margin - state.cam.x) / state.cam.zoom, maxWX = (w + margin - state.cam.x) / state.cam.zoom;
  const minWY = (-margin - state.cam.y) / state.cam.zoom, maxWY = (h + margin - state.cam.y) / state.cam.zoom;
  const focusId = state.focusedOwnerId, selKey = state.selectedCoordKey;
  const isPanning = state.gestureMode === 'panning' || state.gestureMode === 'pinching';
  visNormal.length = 0; visFocused.length = 0; allVis.length = 0;

  const kHp = damp(18), kTrail = damp(5), kBar = damp(8.5);
  const springFriction = Math.pow(0.72, dt60);

  for (let i = 0; i < state.sortedTiles.length; i++) {
    const t = state.sortedTiles[i];
    if (!paused) {
      const isPressed = state.pressedHex && state.pressedHex.q === t.q && state.pressedHex.r === t.r;
      const hov = !isPanning && state.hoveredHex && state.hoveredHex.q === t.q && state.hoveredHex.r === t.r;
      const targetLift = isPressed ? 3.5 : (selKey === t.key ? -6.5 : (hov ? -4.5 : 0));
      t.bounceVel += (targetLift - t.liftY) * 0.2 * dt60;
      t.bounceVel *= springFriction;
      t.liftY += t.bounceVel * dt60;
      if (t.shakeTime > 0) t.shakeTime = Math.max(0, t.shakeTime - dt);
      if (t.flashAlpha > 0) t.flashAlpha = Math.max(0, t.flashAlpha - 3.0 * dt);
      if (t.crackAlpha > 0) t.crackAlpha = Math.max(0, t.crackAlpha - 0.36 * dt);
      if (t.decoScale < 1) t.decoScale = Math.min(1, t.decoScale + 5.4 * dt);
      if (t.flagDrop > 0) t.flagDrop = Math.max(0, t.flagDrop * Math.pow(0.76, dt60) - 30 * dt);
      t.hpBarScale += (1 - t.hpBarScale) * kBar;
      if (t.hpBarShake > 0) t.hpBarShake = Math.max(0, t.hpBarShake - 1.1 * dt);
      if (t.hpBarFlash > 0) t.hpBarFlash = Math.max(0, t.hpBarFlash - 4.8 * dt);
      t.displayHp += (t.hp - t.displayHp) * kHp;
      if (t.trailDelay > 0) t.trailDelay = Math.max(0, t.trailDelay - dt60);
      else t.trailHp += (t.hp - t.trailHp) * kTrail;
    }
    if (t.x >= minWX && t.x <= maxWX && t.y >= minWY && t.y <= maxWY) {
      allVis.push(t);
      if (focusId !== null && t.owner_id === focusId) visFocused.push(t);
      else if (focusId === null && selKey === t.key) visFocused.push(t);
      else visNormal.push(t);
    }
  }
  const myId = state.user ? Number(state.user.id) : -1;

  ctx.save(); ctx.translate(state.cam.x + shakeX, state.cam.y + shakeY); ctx.scale(state.cam.zoom, state.cam.zoom);
  const pulse = 1 + Math.sin(time * 0.0028) * 0.025;
  for (let i = 0; i < allVis.length; i++) ctx.drawImage(SPRITES.shoreFoam, allVis[i].x - SHORE_CX * pulse, allVis[i].y - SHORE_CY * pulse, SHORE_W * pulse, SHORE_H * pulse);
  for (let i = 0; i < allVis.length; i++) ctx.drawImage(SPRITES.shoreShadow, allVis[i].x - SHORE_CX, allVis[i].y - SHORE_CY, SHORE_W, SHORE_H);

  const oceanPulse = 0.5 + 0.3 * Math.sin(time * 0.0045);
  ctx.save();
  for (let i = 0; i < state.expandableOcean.length; i++) {
    const o = state.expandableOcean[i]; if (o.x < minWX || o.x > maxWX || o.y < minWY || o.y > maxWY) continue;
    const isHov = !isPanning && state.hoveredHex && state.hoveredHex.q === o.q && state.hoveredHex.r === o.r;
    const isPr = state.pressedHex && state.pressedHex.q === o.q && state.pressedHex.r === o.r;
    traceHexAt(ctx, o.x, o.y + (isPr ? 7 : 4), HEX_SIZE - 3.5);
    ctx.fillStyle = isPr ? 'rgba(251,191,36,0.34)' : (isHov ? 'rgba(178,252,255,0.34)' : 'rgba(255,255,255,0.11)'); ctx.fill();
    ctx.setLineDash([6, 5]); ctx.lineDashOffset = -time * 0.018;
    ctx.strokeStyle = isPr ? '#fbbf24' : (isHov ? '#fff' : ('rgba(178,255,255,' + oceanPulse + ')'));
    ctx.lineWidth = (isPr || isHov) ? 2.6 : 1.9; ctx.stroke();
    if (state.protectedOceans.has(o.key)) { ctx.setLineDash([]); ctx.font = '18px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🐳', o.x, o.y + 10); }
    else if (isHov || isPr) { ctx.setLineDash([]); ctx.font = '900 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('🏝️＋', o.x, o.y + 8); }
  }
  ctx.restore();

  for (let i = 0; i < visNormal.length; i++) drawSingleTile(visNormal[i], time, nowMs, myId, false);
  ctx.restore();

  if (selKey) {
    ctx.fillStyle = focusId !== null ? 'rgba(8,16,28,0.52)' : 'rgba(8,16,28,0.3)';
    ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.translate(state.cam.x + shakeX, state.cam.y + shakeY); ctx.scale(state.cam.zoom, state.cam.zoom);
    for (let i = 0; i < visFocused.length; i++) drawSingleTile(visFocused[i], time, nowMs, myId, focusId !== null);
    if (focusId === null && state.expandableOceanMap.has(selKey)) { const o = state.expandableOceanMap.get(selKey); traceHexAt(ctx, o.x, o.y + 4, HEX_SIZE - 2); ctx.fillStyle = 'rgba(77,208,225,0.38)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.restore();
    repositionShieldPopup(false);
  }

  ctx.save(); ctx.translate(state.cam.x + shakeX, state.cam.y + shakeY); ctx.scale(state.cam.zoom, state.cam.zoom);
  // Tap confirmation ripples
  for (let i = state.tapRipples.length - 1; i >= 0; i--) {
    const r = state.tapRipples[i];
    if (!paused) { r.r += (r.maxR - r.r) * damp(12); r.life -= 2.8 * dt; }
    if (r.life <= 0) { state.tapRipples.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = r.life * 0.9;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3.2 * r.life;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * Y_SCALE, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  for (let i = state.lightBeams.length - 1; i >= 0; i--) { const b = state.lightBeams[i]; if (!paused) b.life -= 1.9 * dt; if (b.life <= 0) { state.lightBeams.splice(i, 1); continue; } ctx.save(); ctx.globalAlpha = b.life * 0.65; const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y - 250); g.addColorStop(0, b.color); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(b.x - b.width * b.life / 2, b.y - 250, b.width * b.life, 250); ctx.restore(); }
  for (let i = state.projectiles.length - 1; i >= 0; i--) { const p = state.projectiles[i]; if (!paused) p.progress += p.speed * dt60; const t = Math.min(1, p.progress), x = p.sx + (p.tx - p.sx) * t, y = p.sy + (p.ty - p.sy) * t - Math.sin(t * Math.PI) * 85; ctx.save(); ctx.fillStyle = p.color; ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill(); ctx.restore(); if (p.progress >= 1) { state.projectiles.splice(i, 1); if (p.onImpact) p.onImpact(); } }
  for (let i = state.shockwaves.length - 1; i >= 0; i--) { const s = state.shockwaves[i]; if (!paused) { s.r += (s.maxRadius - s.r) * damp(11); s.life -= 2.7 * dt; } if (s.life <= 0) { state.shockwaves.splice(i, 1); continue; } ctx.save(); ctx.globalAlpha = s.life; ctx.strokeStyle = s.color; ctx.lineWidth = s.lineWidth * s.life; ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * Y_SCALE, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  for (let i = state.slashes.length - 1; i >= 0; i--) { const s = state.slashes[i]; if (!paused) s.life -= 4.5 * dt; if (s.life <= 0) { state.slashes.splice(i, 1); continue; } ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle); ctx.globalAlpha = s.life; ctx.strokeStyle = s.color; ctx.lineWidth = s.width * s.life; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 14, 38, Math.PI * 1.15, Math.PI * 1.9); ctx.stroke(); ctx.restore(); }
  for (let i = state.particles.length - 1; i >= 0; i--) { const p = state.particles[i]; if (!paused) { p.x += p.vx * dt60; p.y += p.vy * dt60; p.vy += p.gravity * dt60; p.life -= p.decay * dt60; } if (p.life <= 0) { state.particles.splice(i, 1); continue; } ctx.save(); ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  // Rising Emerald Healing Crosses (Repair Land VFX!)
  for (let i = state.healCrosses.length - 1; i >= 0; i--) {
    const c = state.healCrosses[i];
    if (!paused) { c.y += c.vy * dt60; c.life -= 1.05 * dt; }
    if (c.life <= 0) { state.healCrosses.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = Math.min(1, c.life * 1.4);
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.x - c.size * 0.5, c.y); ctx.lineTo(c.x + c.size * 0.5, c.y);
    ctx.moveTo(c.x, c.y - c.size * 0.5); ctx.lineTo(c.x, c.y + c.size * 0.5);
    ctx.stroke();
    ctx.restore();
  }
  // Spinning Golden Evolution Stars (Terrain Evolution VFX!)
  for (let i = state.starParticles.length - 1; i >= 0; i--) {
    const st = state.starParticles[i];
    if (!paused) { st.x += st.vx * dt60; st.y += st.vy * dt60; st.vy += 0.08 * dt60; st.rot += st.vrot * dt60; st.life -= 1.05 * dt; }
    if (st.life <= 0) { state.starParticles.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = Math.min(1, st.life * 1.3);
    ctx.translate(st.x, st.y); ctx.rotate(st.rot);
    ctx.font = '900 ' + Math.round(st.size) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = st.color;
    ctx.fillText('★', 0, 0);
    ctx.restore();
  }
  for (let i = state.floatingTexts.length - 1; i >= 0; i--) { const f = state.floatingTexts[i]; if (!paused) { f.x += f.vx * dt60; f.y += f.vy * dt60; f.vy += f.gravity * dt60; f.scale += (f.targetScale - f.scale) * damp(12); f.life -= f.decay * dt60; } if (f.life <= 0) { state.floatingTexts.splice(i, 1); continue; } ctx.save(); ctx.globalAlpha = Math.min(1, f.life * 1.4); ctx.translate(f.x, f.y); ctx.scale(f.scale, f.scale); ctx.font = '900 18px sans-serif'; ctx.textAlign = 'center'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 4.5; ctx.strokeText(f.text, 0, 0); ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0); ctx.restore(); }
  drawHoverIntentBadge();
  ctx.restore();

  if (state.screenFlashAlpha > 0.005) { ctx.save(); ctx.globalAlpha = state.screenFlashAlpha; ctx.fillStyle = state.screenFlashColor; ctx.fillRect(0, 0, w, h); ctx.restore(); }

  if (mmDragging || (++mmFrameCount % 4) === 0) drawMinimap(time);
  requestAnimationFrame(render);
}

// --- Smart Pointer Gesture State Machine (Tap vs Pan vs Pinch-Zoom) ---
const s2w = (sx, sy) => ({ x: (sx - state.cam.x) / state.cam.zoom, y: (sy - state.cam.y) / state.cam.zoom });
const activePointers = new Map();
let primaryStart = null, pinchInitDist = 0, pinchInitZoom = 1, pinchWorldMid = null;
let suppressTapUntil = 0, lastMoveTime = 0, lastMoveX = 0, lastMoveY = 0;
let gesturePillTimer = null;

function showGesturePill(text, isZoom = false, autoHideMs = 0) {
  const el = document.getElementById('gesturePill');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('zoom', isZoom);
  el.classList.add('show');
  clearTimeout(gesturePillTimer);
  if (autoHideMs > 0) {
    gesturePillTimer = setTimeout(() => el.classList.remove('show'), autoHideMs);
  }
}
function hideGesturePill(delayMs = 260) {
  const el = document.getElementById('gesturePill');
  if (!el) return;
  clearTimeout(gesturePillTimer);
  gesturePillTimer = setTimeout(() => el.classList.remove('show'), delayMs);
}
function setGestureMode(mode) {
  state.gestureMode = mode;
  canvas.classList.toggle('is-panning', mode === 'panning');
  canvas.classList.toggle('is-pinching', mode === 'pinching');
}
function spawnTapRipple(q, r, color = '#fde047') {
  const px = hexToPixel(q, r);
  state.tapRipples.push({ x: px.x, y: px.y + 2, r: 10, maxR: 54, color, life: 1 });
}

function handleMapTap(clientX, clientY, isTouch) {
  if (!state.user) return;
  const w = s2w(clientX, clientY), hex = pixelToHex(w.x, w.y);
  const k = hexKey(hex.q, hex.r);
  if (state.targetingItem) {
    spawnTapRipple(hex.q, hex.r, '#f97316');
    if (isTouch && navigator.vibrate) navigator.vibrate(10);
    useItemNow(state.targetingItem.id, hex.q, hex.r);
    return;
  }
  const hasTile = state.tiles.has(k) || state.expandableOceanMap.has(k) || state.protectedOceans.has(k);
  if (hasTile) {
    if (state.selectedCoordKey === k) {
      closeShieldPopup();
      return;
    }
    spawnTapRipple(hex.q, hex.r, '#fde047');
    if (isTouch && navigator.vibrate) navigator.vibrate(8);
    openShieldPopup(hex);
  } else {
    closeShieldPopup();
  }
}

canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  state.cam.targetX = state.cam.targetY = state.cam.targetZoom = null;
  state.cam.wheelZoomTarget = null;
  state.cam.vx = 0; state.cam.vy = 0;

  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

  if (activePointers.size === 1) {
    const threshold = e.pointerType === 'touch' ? 13 : 6;
    const w = s2w(e.clientX, e.clientY);
    const hex = pixelToHex(w.x, w.y);
    primaryStart = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      cx: state.cam.x, cy: state.cam.y,
      threshold, type: e.pointerType, downAt: performance.now()
    };
    lastMoveTime = performance.now();
    lastMoveX = e.clientX; lastMoveY = e.clientY;
    state.pressedHex = hex;
    setGestureMode('pressing');
  } else if (activePointers.size === 2) {
    state.pressedHex = null;
    setGestureMode('pinching');
    suppressTapUntil = performance.now() + 260;
    const [p1, p2] = Array.from(activePointers.values());
    pinchInitDist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    pinchInitZoom = state.cam.zoom;
    pinchWorldMid = s2w((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
    showGesturePill('🤏 雙指縮放 ' + Math.round(state.cam.zoom * 100) + '%', true);
  }
});

canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse' && state.gestureMode !== 'panning') {
    const w = s2w(e.clientX, e.clientY), hex = pixelToHex(w.x, w.y);
    const hk = hexKey(hex.q, hex.r);
    state.hoveredHex = hex;
    if (hk !== state.lastHoverKey) {
      state.lastHoverKey = hk;
      document.getElementById('hoverCoord').textContent = '(' + hex.q + ', ' + hex.r + ')';
    }
  }

  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

  if (activePointers.size === 2 && pinchWorldMid) {
    const [p1, p2] = Array.from(activePointers.values());
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
    state.cam.zoom = Math.max(0.38, Math.min(2.1, pinchInitZoom * (dist / pinchInitDist)));
    state.cam.x = midX - pinchWorldMid.x * state.cam.zoom;
    state.cam.y = midY - pinchWorldMid.y * state.cam.zoom;
    clampCameraSoft();
    showGesturePill('🤏 雙指縮放 ' + Math.round(state.cam.zoom * 100) + '%', true);
  } else if (activePointers.size === 1 && primaryStart && primaryStart.id === e.pointerId) {
    const dx = e.clientX - primaryStart.x, dy = e.clientY - primaryStart.y;
    const dist = Math.hypot(dx, dy);

    if (state.gestureMode === 'pressing' && dist >= primaryStart.threshold) {
      state.pressedHex = null;
      setGestureMode('panning');
      showGesturePill('✋ 拖曳瀏覽地圖', false);
    }

    if (state.gestureMode === 'panning') {
      const now = performance.now();
      const stepDt = Math.max(0.004, (now - lastMoveTime) / 1000);
      const instVx = (e.clientX - lastMoveX) / stepDt;
      const instVy = (e.clientY - lastMoveY) / stepDt;
      // Exponentially smooth velocity for silky inertia release
      state.cam.vx = state.cam.vx * 0.55 + instVx * 0.45;
      state.cam.vy = state.cam.vy * 0.55 + instVy * 0.45;
      lastMoveTime = now;
      lastMoveX = e.clientX;
      lastMoveY = e.clientY;

      state.cam.x = primaryStart.cx + dx;
      state.cam.y = primaryStart.cy + dy;
      clampCameraSoft();
    }
  }
});

function releasePointer(e) {
  const now = performance.now();
  const isTapRelease =
    activePointers.size === 1 &&
    state.gestureMode === 'pressing' &&
    primaryStart && primaryStart.id === e.pointerId &&
    now > suppressTapUntil;
  const wasPanning = state.gestureMode === 'panning';
  const wasPinching = state.gestureMode === 'pinching';
  const isTouch = e.pointerType === 'touch';

  activePointers.delete(e.pointerId);
  state.pressedHex = null;

  if (activePointers.size === 1) {
    const [remId, remPos] = Array.from(activePointers.entries())[0];
    primaryStart = {
      id: remId, x: remPos.x, y: remPos.y,
      cx: state.cam.x, cy: state.cam.y,
      threshold: remPos.type === 'touch' ? 13 : 6,
      type: remPos.type, downAt: now
    };
    pinchWorldMid = null;
    if (wasPinching) suppressTapUntil = now + 260;
    setGestureMode('panning');
  } else if (activePointers.size === 0) {
    primaryStart = null;
    pinchWorldMid = null;
    if (wasPinching) {
      suppressTapUntil = now + 260;
      state.cam.vx = 0; state.cam.vy = 0;
      hideGesturePill(320);
    } else if (wasPanning) {
      // Zero velocity if user paused finger before lifting
      if (now - lastMoveTime > 90) { state.cam.vx = 0; state.cam.vy = 0; }
      else {
        const maxV = 1900;
        const speed = Math.hypot(state.cam.vx, state.cam.vy);
        if (speed > maxV) { state.cam.vx *= maxV / speed; state.cam.vy *= maxV / speed; }
      }
      hideGesturePill(260);
    }
    setGestureMode('idle');
  }

  if (isTapRelease) handleMapTap(e.clientX, e.clientY, isTouch);
}
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  state.cam.targetZoom = null; state.cam.targetX = null; state.cam.targetY = null;
  state.cam.vx = 0; state.cam.vy = 0;
  const step = e.deltaY < 0 ? 1.14 : 0.87;
  const curTarget = state.cam.wheelZoomTarget ?? state.cam.zoom;
  state.cam.wheelAnchorScreen = { x: e.clientX, y: e.clientY };
  state.cam.wheelAnchorWorld = s2w(e.clientX, e.clientY);
  state.cam.wheelZoomTarget = Math.max(0.38, Math.min(2.1, curTarget * step));
  showGesturePill('🔍 縮放 ' + Math.round(state.cam.wheelZoomTarget * 100) + '%', true, 700);
}, { passive: false });

window.addEventListener('keydown', e => {
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === 'Escape') { closeShieldPopup(); cancelTargetingItem(); return; }
  if (e.key === '+' || e.key === '=') { zoomBy(1.16); return; }
  if (e.key === '-' || e.key === '_') { zoomBy(0.86); return; }
  if (e.key === 'Home' || e.key === 'h' || e.key === 'H') { centerOnHome(true); return; }
  if (e.key === 'c' || e.key === 'C') { toggleCleanView(); return; }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
    pressedKeys.add(e.code);
  }
});
window.addEventListener('keyup', e => { pressedKeys.delete(e.code); });
window.addEventListener('blur', () => { pressedKeys.clear(); });

// --- Quiz Combat ---
let quizTimer = null;
async function startAction(q, r, actionType, reclaimTerrain = 'grass') {
  closeShieldPopup();
  try {
    const cat = document.getElementById('chapterSelect').value;
    const data = await api('/api/action/start', {
      method: 'POST',
      body: JSON.stringify({ roomId: state.roomId, targetQ: q, targetR: r, actionType, category: cat, reclaimTerrain })
    });
    state.user.energy = data.energy; updateHUD();
    state.activeQuiz = { sessionId: data.sessionId, q, r, srcQ: data.srcHex.q, srcR: data.srcHex.r, actionType, question: data.question, answered: false, timeLeft: 25 };
    document.getElementById('quizTag').textContent = data.question.cat;
    document.getElementById('quizActionLabel').textContent =
      actionType === 'BOSS' ? ('☠️ 討伐魔物 (' + q + ',' + r + ')') :
      actionType === 'RECLAIM' ? ('🏝️ 填海 (' + q + ',' + r + ')') :
      actionType === 'REPAIR' ? ('💚 修復土地 (' + q + ',' + r + ')') :
      actionType === 'EVOLVE' ? ('🌟 地形進化施工 (' + q + ',' + r + ')') :
      actionType === 'ATTACK' ? ('⚔️ 攻佔 (' + q + ',' + r + ')') : ('🔨 訓練 (' + q + ',' + r + ')');
    document.getElementById('quizQuestion').textContent = data.question.q;
    const optsEl = document.getElementById('quizOptions'); optsEl.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach((L, i) => {
      const b = document.createElement('button');
      b.className = 'option-btn';
      b.textContent = L + '. ' + data.question.opts[i];
      b.onclick = () => submitAnswer(i);
      optsEl.appendChild(b);
    });
    document.getElementById('quizFeedback').style.display = 'none';
    document.getElementById('quizCloseBtn').style.display = 'none';
    document.getElementById('quizExitHint').style.display = 'none';
    document.getElementById('quizModal').style.display = 'flex';
    document.getElementById('quizTimer').textContent = '⏱ 25s';
    clearInterval(quizTimer);
    quizTimer = setInterval(() => {
      if (!state.activeQuiz || state.activeQuiz.answered) return;
      state.activeQuiz.timeLeft--;
      document.getElementById('quizTimer').textContent = '⏱ ' + state.activeQuiz.timeLeft + 's';
      if (state.activeQuiz.timeLeft <= 0) submitAnswer(-1);
    }, 1000);
  } catch (e) { showToast('⚠️ ' + e.message); }
}

async function submitAnswer(idx) {
  const aq = state.activeQuiz; if (!aq || aq.answered) return;
  aq.answered = true; clearInterval(quizTimer);
  document.querySelectorAll('#quizOptions .option-btn').forEach(b => b.disabled = true);
  try {
    const res = await api('/api/action/submit', { method: 'POST', body: JSON.stringify({ sessionId: aq.sessionId, selectedIdx: idx }) });
    document.querySelectorAll('#quizOptions .option-btn').forEach((b, i) => {
      if (i === res.correctIdx) b.classList.add('correct');
      else if (i === idx) b.classList.add('wrong');
    });
    state.user.gold = res.gold; state.user.combo = res.combo;
    if (res.inventory) state.inventory = res.inventory;
    if (res.missionBundle) state.missionBundle = res.missionBundle;
    const fb = document.getElementById('quizFeedback'), cb = document.getElementById('quizCloseBtn');
    fb.style.display = 'block';
    if (res.isCorrect) {
      if (res.actionType === 'BOSS') {
        state.pendingFX = { type: 'BOSS', q: aq.q, r: aq.r, srcQ: aq.srcQ, srcR: aq.srcR, damage: res.damage, goldReward: res.goldReward, combo: res.combo, defeated: res.captured, bossLootMsg: res.bossLootMsg, monsters: res.monsters };
        fb.className = 'quiz-feedback ok';
        fb.innerHTML = '<strong>✅ 討伐命中！（傷害 ' + res.damage + '，獲得 🪙 ' + res.goldReward + '）</strong>' + (res.bossLootMsg ? '<br>' + escHtml(res.bossLootMsg) : '') + '<br>💡 ' + escHtml(res.explanation);
        cb.className = 'action-btn btn-boss'; cb.textContent = '⚔️ 點出畫面 → 施放魔物討伐重擊！';
      } else {
        const fxType =
          res.actionType === 'RECLAIM' ? 'RECLAIM' :
          res.actionType === 'REPAIR' ? 'REPAIR' :
          res.actionType === 'EVOLVE' ? 'EVOLVE' :
          res.actionType === 'TRAIN' ? 'TRAIN' :
          (res.captured ? 'CAPTURE' : 'HIT');
        state.pendingFX = {
          type: fxType, q: aq.q, r: aq.r, srcQ: aq.srcQ, srcR: aq.srcR,
          damage: res.damage, goldReward: res.goldReward, combo: res.combo,
          healAmount: res.healAmount, tier: res.tier, stageName: res.stageName, stageIcon: res.stageIcon,
          tile: res.tile
        };
        fb.className = 'quiz-feedback ok';
        fb.innerHTML = '<strong>✅ 答對了！（Combo x' + res.combo + '，獲得 🪙 ' + res.goldReward + '）</strong>' +
          (fxType === 'EVOLVE' ? ('<br>🌟 進化達成：<strong>' + '★'.repeat(res.tier || 1) + ' ' + escHtml((res.stageIcon || '') + (res.stageName || '')) + '</strong>！') : '') +
          (fxType === 'REPAIR' ? ('<br>💚 土地已修復 +' + (res.healAmount || 140) + ' HP！') : '') +
          '<br>💡 ' + escHtml(res.explanation);
        cb.className = 'action-btn ' + (fxType === 'RECLAIM' ? 'btn-reclaim' : (fxType === 'EVOLVE' ? 'btn-accent' : (fxType === 'TRAIN' || fxType === 'REPAIR' ? 'btn-primary' : 'btn-attack')));
        cb.textContent =
          fxType === 'RECLAIM' ? '🏝️ 點出畫面 → 施放填海造陸！' :
          fxType === 'REPAIR' ? '💚 點出畫面 → 施放土地修復特效！' :
          fxType === 'EVOLVE' ? '🌟 點出畫面 → 見證地形進化奇觀！' :
          fxType === 'TRAIN' ? '🔨 點出畫面 → 完成土地訓練！' : '⚔️ 點出畫面 → 施放重擊扣血！';
      }
    } else {
      playWrongThud();
      state.wrongLogs.unshift({ q: aq.question.q, correctText: aq.question.opts[res.correctIdx], exp: res.explanation });
      state.pendingFX = { type: 'MISS', q: aq.q, r: aq.r, srcQ: aq.srcQ, srcR: aq.srcR };
      fb.className = 'quiz-feedback fail';
      fb.innerHTML = '<strong>' + (res.isExpired ? '⏰ 超時！' : '❌ 答錯了！') + '</strong> 正確答案：' + escHtml(aq.question.opts[res.correctIdx]) + '<br>💡 ' + escHtml(res.explanation);
      cb.className = 'action-btn btn-train'; cb.textContent = '返回地圖';
    }
    updateHUD(); cb.style.display = 'block'; document.getElementById('quizExitHint').style.display = 'block';
  } catch (e) { showToast('⚠️ ' + e.message); closeQuizModal(); }
}

function onQuizBackdropClick(e) { if (e.target === document.getElementById('quizModal') && state.activeQuiz?.answered) closeQuizModal(); }
function closeQuizModal() { clearInterval(quizTimer); document.getElementById('quizModal').style.display = 'none'; state.activeQuiz = null; playPendingMapFX(); }

// --- Balanced Rest Cooldown ---
async function restEnergy() {
  try {
    const r = await api('/api/energy/rest', { method: 'POST' });
    state.user.energy = r.energy;
    state.restReadyAt = Date.now() + (r.restCooldownLeftMs || 0);
    playCaptureFanfare();
    updateHUD();
    showToast(r.message);
  } catch (e) { showToast('⚠️ ' + e.message); }
}

function updateRestButtonUI() {
  const btn = document.getElementById('restBtn');
  const lbl = document.getElementById('restBtnLabel');
  const leftMs = Math.max(0, state.restReadyAt - Date.now());
  if (leftMs > 0) {
    const s = Math.ceil(leftMs / 1000);
    const m = Math.floor(s / 60), rs = String(s % 60).padStart(2, '0');
    btn.disabled = true;
    lbl.textContent = m + ':' + rs;
  } else {
    btn.disabled = false;
    lbl.textContent = '休息+40';
  }
}

// --- HUD ---
function updateHUD() {
  if (!state.user) return;
  const avatarHtml = state.user.avatar_url
    ? '<img class="google-avatar" src="' + escHtml(state.user.avatar_url) + '" alt="" referrerpolicy="no-referrer" />'
    : '<span class="lb-dot" style="background:' + escHtml(state.user.flag_color) + '"></span>';
  document.getElementById('playerNameText').innerHTML = avatarHtml + escHtml(state.user.username);

  let badgesHtml = '';
  if (state.user.role === 'teacher') {
    badgesHtml += '<span class="role-chip">👩‍🏫 教師帳號</span>';
    document.getElementById('adminNavBtn').classList.add('teacher-active');
  }
  if (state.user.team_name) {
    badgesHtml += '<span class="team-chip" style="background:' + escHtml(state.user.flag_color) + '">' + escHtml(state.user.team_icon + ' ' + state.user.team_name) + '</span>';
  }
  if (state.user.google_bound) {
    badgesHtml += '<button class="account-chip-btn bound" onclick="openAccountModal()" title="管理 Google 綁定">G 已綁定</button>';
  } else {
    badgesHtml += '<button class="account-chip-btn" onclick="openAccountModal()" title="綁定 Google 帳號">🔗 綁定 Google</button>';
  }
  document.getElementById('playerBadges').innerHTML = badgesHtml;

  document.getElementById('energyText').textContent = state.user.energy + ' / ' + state.user.max_energy;
  document.getElementById('energyBar').style.width = ((state.user.energy / state.user.max_energy) * 100) + '%';
  document.getElementById('goldText').textContent = state.user.gold;
  let mine = 0; state.tiles.forEach(t => { if (t.owner_id === Number(state.user.id)) mine++; });
  document.getElementById('landText').textContent = mine + ' 格';
  const miniEl = document.getElementById('hudMiniStats');
  if (miniEl) miniEl.textContent = '⚡' + state.user.energy + ' · 🪙' + state.user.gold + ' · 🚩' + mine;

  const canManage = state.user.role === 'teacher' || (state.room && Number(state.room.host_user_id) === Number(state.user.id));
  document.getElementById('hostControlsBar').classList.toggle('show', !!canManage);
  document.getElementById('endRoomBtn').style.display = (state.room && state.room.id !== 'global' && state.room.status === 'active') ? 'inline-block' : 'none';

  const wb = document.getElementById('wrongBadge');
  wb.textContent = state.wrongLogs.length;
  wb.classList.toggle('show', state.wrongLogs.length > 0);
  document.getElementById('bagBadge').textContent = Object.values(state.inventory).reduce((a, b) => a + b, 0);

  if (state.missionBundle) {
    const totalPending = state.missionBundle.claimableCount + (state.missionBundle.daily.checkedInToday ? 0 : 1);
    const mb = document.getElementById('missionBadge');
    mb.textContent = totalPending;
    mb.classList.toggle('show', totalPending > 0);
  }

  const cp = document.getElementById('comboPill');
  if (state.user.combo >= 2) { cp.style.display = 'inline-block'; cp.textContent = '🔥 COMBO x' + state.user.combo; }
  else cp.style.display = 'none';

  const now = Date.now(), names = { damage_up: '🪓 傷害+50%', gold_2x: '💎 金幣×2', half_energy: '📜 耗能減半' };
  document.getElementById('buffBar').innerHTML = Object.entries(state.buffs)
    .filter(([, exp]) => exp > now)
    .map(([k, exp]) => '<div class="buff-pill">' + names[k] + ' (' + Math.ceil((exp - now) / 60000) + 'm)</div>').join('');

  updateRestButtonUI();
}

function openWrongModal() {
  const el = document.getElementById('wrongList');
  el.innerHTML = state.wrongLogs.length === 0
    ? '<div style="text-align:center;padding:24px;color:#94a3b8;">尚無錯題紀錄 🎉</div>'
    : state.wrongLogs.map((w, i) =>
        '<div class="wrong-item"><strong>#' + (i + 1) + ' ' + escHtml(w.q) + '</strong><br>' +
        '<span style="color:#4ade80;">✔ ' + escHtml(w.correctText) + '</span><br>' +
        '<span style="color:#cbd5e1;">💡 ' + escHtml(w.exp) + '</span></div>'
      ).join('');
  document.getElementById('wrongModal').style.display = 'flex';
}

let toastT = null;
function showToast(m) {
  const el = document.getElementById('toast');
  el.textContent = m; el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 3400);
}

// --- Collapsible Sidebars & Clean Map Mode ---
const UI_PREFS_KEY = 'hexquiz_ui_prefs_v1';
let uiPrefs = { dockCollapsed: false, hudCollapsed: false, lbCollapsed: window.innerWidth <= 680 };
try {
  const saved = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || 'null');
  if (saved && typeof saved === 'object') uiPrefs = { ...uiPrefs, ...saved };
} catch {}

function saveUiPrefs() {
  try { localStorage.setItem(UI_PREFS_KEY, JSON.stringify(uiPrefs)); } catch {}
}

function applySidebarPrefs() {
  const dock = document.getElementById('actionDock');
  const reveal = document.getElementById('dockRevealBtn');
  const stack = document.getElementById('bottomLeftStack');
  const hud = document.getElementById('hudCard');
  const arrow = document.getElementById('hudToggleArrow');
  const lb = document.getElementById('lbPanel');

  if (dock) dock.classList.toggle('collapsed', !!uiPrefs.dockCollapsed);
  if (reveal) reveal.classList.toggle('show', !!uiPrefs.dockCollapsed);
  if (stack) stack.classList.toggle('dock-hidden', !!uiPrefs.dockCollapsed);
  if (hud) hud.classList.toggle('collapsed', !!uiPrefs.hudCollapsed);
  if (arrow) arrow.textContent = uiPrefs.hudCollapsed ? '▴' : '▾';
  if (lb) lb.classList.toggle('collapsed', !!uiPrefs.lbCollapsed);

  const allHidden = !!(uiPrefs.dockCollapsed && uiPrefs.hudCollapsed && uiPrefs.lbCollapsed);
  const lbl = document.getElementById('cleanViewLabel');
  const icH = document.getElementById('cleanIconHide');
  const icS = document.getElementById('cleanIconShow');
  if (lbl) lbl.textContent = allHidden ? '展開面板' : '收合面板';
  if (icH) icH.style.display = allHidden ? 'none' : 'block';
  if (icS) icS.style.display = allHidden ? 'block' : 'none';
}

function toggleDockCollapsed(forceVal) {
  uiPrefs.dockCollapsed = typeof forceVal === 'boolean' ? forceVal : !uiPrefs.dockCollapsed;
  saveUiPrefs();
  applySidebarPrefs();
}

function toggleHudCollapsed(forceVal) {
  uiPrefs.hudCollapsed = typeof forceVal === 'boolean' ? forceVal : !uiPrefs.hudCollapsed;
  saveUiPrefs();
  applySidebarPrefs();
}

function toggleLbCollapsed(forceVal) {
  uiPrefs.lbCollapsed = typeof forceVal === 'boolean' ? forceVal : !uiPrefs.lbCollapsed;
  saveUiPrefs();
  applySidebarPrefs();
}

function toggleCleanView() {
  const allHidden = !!(uiPrefs.dockCollapsed && uiPrefs.hudCollapsed && uiPrefs.lbCollapsed);
  const nextCollapse = !allHidden;
  uiPrefs.dockCollapsed = nextCollapse;
  uiPrefs.hudCollapsed = nextCollapse;
  uiPrefs.lbCollapsed = nextCollapse;
  document.getElementById('feedPanel')?.classList.add('collapsed');
  const ft = document.getElementById('feedToggleIcon');
  if (ft) ft.textContent = '▴';
  state.minimapVisible = !nextCollapse && window.innerWidth > 680;
  const mm = document.getElementById('minimapCard');
  if (mm) {
    mm.classList.toggle('mobile-hidden', !state.minimapVisible);
    mm.style.display = state.minimapVisible ? 'block' : 'none';
  }
  saveUiPrefs();
  applySidebarPrefs();
  showToast(nextCollapse ? '🗺️ 已收起側欄（按 C 或頂部按鈕隨時展開）' : '📋 已展開操作面板');
}

// --- Fish-Style Simple Supabase Google OAuth Sign-In & Binding ---
const OAUTH_INTENT_KEY = 'hexquiz_oauth_intent';
let sbClient = null;

function readOAuthCallbackError() {
  const q = new URLSearchParams(window.location.search);
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return q.get('error_description') || h.get('error_description') || q.get('error') || h.get('error') || null;
}

async function initAuthConfig() {
  try {
    state.googleConfig = await api('/api/auth/config');
  } catch {
    state.googleConfig = { googleEnabled: false, googleMode: 'none', googleClientId: null, supabaseUrl: null, supabaseAnonKey: null };
  }
  renderSavedAccounts();
  const btn = document.getElementById('googleLoginBtn');
  const gsiSlot = document.getElementById('gsiAuthSlot');

  if (state.googleConfig.googleMode === 'gsi' && state.googleConfig.googleClientId) {
    if (btn) btn.style.display = 'none';
    if (gsiSlot) {
      gsiSlot.style.display = 'flex';
      renderDirectGsiButton(gsiSlot, 'login');
    }
  } else if (state.googleConfig.supabaseUrl && state.googleConfig.supabaseAnonKey && window.supabase?.createClient) {
    sbClient = window.supabase.createClient(state.googleConfig.supabaseUrl, state.googleConfig.supabaseAnonKey, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: false, detectSessionInUrl: true }
    });
    if (gsiSlot) gsiSlot.style.display = 'none';
    if (btn) btn.style.display = 'inline-flex';
  } else {
    if (btn) btn.style.display = 'none';
    if (gsiSlot) gsiSlot.style.display = 'none';
  }
}

let activeGsiMode = 'login';
function renderDirectGsiButton(container, mode, attempt = 0) {
  if (!container || !state.googleConfig.googleClientId) return;
  if (!window.google?.accounts?.id) {
    if (attempt < 25) setTimeout(() => renderDirectGsiButton(container, mode, attempt + 1), 200);
    return;
  }
  activeGsiMode = mode;
  window.google.accounts.id.initialize({
    client_id: state.googleConfig.googleClientId,
    callback: async (response) => {
      const idToken = response?.credential;
      if (!idToken) return;
      try {
        if (activeGsiMode === 'bind' && state.token) {
          const res = await api('/api/auth/bind-google', { method: 'POST', body: JSON.stringify({ idToken, roomId: state.roomId }) });
          state.user = res.user;
          saveAccountToHistory(state.user, state.token);
          updateHUD(); playCaptureFanfare(); showToast(res.message); renderAccountModal();
        } else {
          const res = await api('/api/auth/google', { method: 'POST', body: JSON.stringify({ idToken, roomId: state.roomId }) });
          state.token = res.token; state.user = res.user; state.roomId = res.roomId || 'global';
          localStorage.setItem('hexquiz_token', res.token); localStorage.setItem('hexquiz_room', state.roomId);
          saveAccountToHistory(state.user, state.token);
          document.getElementById('authModal').style.display = 'none';
          await loadWorldAndProfile(); centerOnHome(false); playCaptureFanfare();
          showToast(res.isNew ? ('🎉 歡迎加入，「' + state.user.username + '」！') : ('🏰 歡迎回來，' + state.user.username + '！'));
          openOnboardingIfNeeded();
        }
      } catch (e) {
        document.getElementById('authErr').textContent = e.message;
        showToast('⚠️ ' + e.message);
      }
    },
    ux_mode: 'popup'
  });
  container.innerHTML = '';
  window.google.accounts.id.renderButton(container, { theme: 'outline', size: 'large', shape: 'pill', width: 320, locale: 'zh_TW' });
}

async function startGoogleOAuth(intent = 'login') {
  if (!sbClient) {
    showToast('⚠️ Google 登入模組尚未就緒，請重新整理頁面');
    return;
  }
  try {
    const teacherCode = document.getElementById('authTeacherCode')?.value.trim() || '';
    const customName = document.getElementById('authUser')?.value.trim() || '';
    localStorage.setItem(OAUTH_INTENT_KEY, JSON.stringify({
      intent,
      roomId: state.roomId,
      teacherCode,
      customName,
      ts: Date.now()
    }));
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await sbClient.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo }
    });
    if (error) throw error;
  } catch (e) {
    localStorage.removeItem(OAUTH_INTENT_KEY);
    const msg = 'Google 登入失敗：' + (e.message || e);
    const errEl = document.getElementById('authErr');
    if (errEl) errEl.textContent = msg;
    showToast('⚠️ ' + msg);
  }
}

async function handleSupabaseOAuthReturn() {
  const oauthErr = readOAuthCallbackError();
  if (oauthErr) {
    localStorage.removeItem(OAUTH_INTENT_KEY);
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('error');
    cleanUrl.searchParams.delete('error_description');
    cleanUrl.hash = '';
    window.history.replaceState({}, '', cleanUrl.toString());
    showToast('⚠️ Google 登入失敗：' + oauthErr);
    return false;
  }

  const hasOAuthCode = new URLSearchParams(window.location.search).has('code') || window.location.hash.includes('access_token=');
  let pending = null;
  try { pending = JSON.parse(localStorage.getItem(OAUTH_INTENT_KEY) || 'null'); } catch {}
  if (pending && Date.now() - pending.ts > 10 * 60 * 1000) {
    localStorage.removeItem(OAUTH_INTENT_KEY);
    pending = null;
  }
  if (!sbClient || (!hasOAuthCode && !pending)) return false;

  const { data, error } = await sbClient.auth.getSession();
  const accessToken = data?.session?.access_token;
  if (error || !accessToken) {
    if (hasOAuthCode) localStorage.removeItem(OAUTH_INTENT_KEY);
    return false;
  }

  // Strip ?code= from URL cleanly
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete('code');
  cleanUrl.hash = '';
  window.history.replaceState({}, '', cleanUrl.toString());
  localStorage.removeItem(OAUTH_INTENT_KEY);

  const intent = pending?.intent || (state.token ? 'bind' : 'login');
  const targetRoom = pending?.roomId || state.roomId || 'global';

  try {
    if (intent === 'bind' && state.token) {
      const res = await api('/api/auth/bind-google', {
        method: 'POST',
        body: JSON.stringify({ accessToken, roomId: targetRoom })
      });
      state.user = res.user;
      await sbClient.auth.signOut().catch(() => {});
      showToast(res.message);
      return 'bound';
    } else {
      const res = await api('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          accessToken,
          roomId: targetRoom,
          teacherCode: pending?.teacherCode || '',
          username: pending?.customName || ''
        })
      });
      state.token = res.token;
      state.user = res.user;
      state.roomId = res.roomId || 'global';
      localStorage.setItem('hexquiz_token', res.token);
      localStorage.setItem('hexquiz_room', state.roomId);
      saveAccountToHistory(state.user, state.token);
      await sbClient.auth.signOut().catch(() => {});
      document.getElementById('authModal').style.display = 'none';
      await loadWorldAndProfile();
      centerOnHome(false);
      playCaptureFanfare();
      showToast(res.isNew
        ? ('🎉 已用 Google 帳號建立王國「' + state.user.username + '」！')
        : ('🏰 歡迎回來，' + state.user.username + '！'));
      openOnboardingIfNeeded();
      return 'logged_in';
    }
  } catch (e) {
    await sbClient.auth.signOut().catch(() => {});
    const errEl = document.getElementById('authErr');
    if (errEl) errEl.textContent = e.message;
    showToast('⚠️ ' + e.message);
    return false;
  }
}

function openAccountModal() {
  if (!state.user) return;
  closeShieldPopup();
  document.getElementById('accountModal').style.display = 'flex';
  renderAccountModal();
}

function renderAccountModal() {
  const u = state.user;
  if (!u) return;
  const body = document.getElementById('accountModalBody');
  const avatarHtml = u.avatar_url
    ? '<img class="google-avatar-lg" src="' + escHtml(u.avatar_url) + '" alt="" referrerpolicy="no-referrer" />'
    : '<div style="width:46px;height:46px;border-radius:50%;background:' + escHtml(u.flag_color) + ';border:2px solid #fbbf24;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:20px;">' + escHtml((u.username || '?')[0]) + '</div>';

  const googleSvg = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>';

  let googleSection = '';
  if (u.google_bound) {
    googleSection =
      '<div class="account-card" style="border-color:rgba(96,165,250,0.55);margin-bottom:0;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
          '<strong style="color:#93c5fd;">✅ 已綁定 Google 帳號</strong>' +
          (u.has_password ? '<button class="mini-btn del" onclick="unbindGoogleAccount()">解除綁定</button>' : '') +
        '</div>' +
        '<div style="font-size:13.5px;color:#f8fafc;font-weight:700;">' + escHtml(u.google_name || '') + '</div>' +
        '<div style="font-size:12.5px;color:#94a3b8;margin-top:2px;">' + escHtml(u.google_email || '已連結 Google 身分') + '</div>' +
        '<div style="font-size:12px;color:#86efac;margin-top:8px;">下次換裝置點「使用 Google 帳號登入」即可自動接續所有領地與進度！</div>' +
      '</div>';
  } else {
    googleSection =
      '<div class="account-card" style="margin-bottom:0;">' +
        '<p style="font-size:13px;color:#cbd5e1;margin:0 0 12px;line-height:1.55;">一鍵綁定 Google 帳號後，你目前的<strong>領地、金幣、道具與權限</strong>都會完整保留，之後換手機或電腦也能直接登入。</p>' +
        (state.googleConfig.googleMode === 'gsi'
          ? '<div id="gsiBindSlot" class="google-btn-slot"></div>'
          : '<button class="google-social-btn" type="button" onclick="startGoogleOAuth(\'bind\')">' + googleSvg + '<span>綁定 Google 帳號</span></button>') +
      '</div>';
  }

  body.innerHTML =
    '<div class="account-card" style="display:flex;align-items:center;gap:12px;">' +
      avatarHtml +
      '<div style="min-width:0;">' +
        '<div style="font-size:16px;font-weight:900;">' + escHtml(u.username) + '</div>' +
        '<div style="font-size:12px;color:#4ade80;margin-top:2px;">' + (u.role === 'teacher' ? '👩‍🏫 教師帳號' : '🎓 學生領主') + '</div>' +
      '</div>' +
    '</div>' +
    googleSection;

  if (!u.google_bound && state.googleConfig.googleMode === 'gsi') {
    renderDirectGsiButton(document.getElementById('gsiBindSlot'), 'bind');
  }
}

async function unbindGoogleAccount() {
  try {
    const res = await api('/api/auth/unbind-google', { method: 'POST', body: JSON.stringify({ roomId: state.roomId }) });
    state.user = res.user;
    updateHUD();
    showToast(res.message);
    renderAccountModal();
  } catch (e) { showToast('⚠️ ' + e.message); }
}

// --- Boot ---
initSprites();
applySidebarPrefs();
requestAnimationFrame(render);

setInterval(() => {
  updateMatchTimerUI();
  updateRestButtonUI();
}, 1000);

setInterval(async () => {
  if (state.token && state.user) {
    try {
      const r = await api('/api/me?roomId=' + encodeURIComponent(state.roomId));
      state.user = r.user;
      state.restReadyAt = Date.now() + (r.user.restCooldownLeftMs || 0);
      state.buffs = r.buffs || {};
      state.missionBundle = r.missionBundle;
      updateHUD();
    } catch {}
  }
}, 5000);

(async () => {
  await initAuthConfig();
  const oauthOutcome = await handleSupabaseOAuthReturn();
  if (oauthOutcome === 'logged_in') return;
  if (state.token) {
    try {
      document.getElementById('authModal').style.display = 'none';
      await loadWorldAndProfile();
      centerOnHome(false);
      openOnboardingIfNeeded();
    } catch {
      localStorage.removeItem('hexquiz_token');
      state.token = null;
      renderSavedAccounts();
      document.getElementById('authModal').style.display = 'flex';
    }
  } else {
    renderSavedAccounts();
  }
})();
