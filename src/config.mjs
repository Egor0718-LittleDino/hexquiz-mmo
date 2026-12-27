import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(ROOT_DIR, 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadOrCreateJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  const secretFile = path.join(DATA_DIR, '.jwt_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(48).toString('hex');
  }
}

export const PORT = Number(process.env.PORT || 3000);
export const JWT_SECRET = loadOrCreateJwtSecret();
export const TEACHER_CODE = (process.env.TEACHER_CODE || 'TEACHER2026').trim();
export const STRICT_TEACHER_CODE = String(process.env.STRICT_TEACHER_CODE || '').toLowerCase() === 'true';
export const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://pcarafriddjfkzkxrvhw.supabase.co').trim().replace(/\/+$/, '');
export const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || 'sb_publishable_pAtFJy33FOU21E3jnNAKOA_Oj1QmaUo').trim();
export const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
export const BASE_ENERGY_COST = 10;
export const ENERGY_REGEN_MS = 5000;
export const REST_COOLDOWN_MS = 3 * 60 * 1000;
export const REST_ENERGY_GAIN = 40;
export const DEFAULT_ROOM_ID = 'global';
export const DEFAULT_WORLD_RADIUS = 14;
export const VALID_TERRAINS = new Set(['grass', 'snow', 'desert', 'rock', 'sakura', 'golden']);

export const FLAG_PALETTE = [
  '#2563eb', '#dc2626', '#9333ea', '#ea580c',
  '#0d9488', '#db2777', '#4f46e5', '#0891b2'
];

export const TEAMS = {
  red:     { id: 'red',     name: '紅焰聯軍', color: '#ef4444', icon: '🔥' },
  blue:    { id: 'blue',    name: '蒼藍艦隊', color: '#3b82f6', icon: '🌊' },
  gold:    { id: 'gold',    name: '黃金帝國', color: '#f59e0b', icon: '👑' },
  emerald: { id: 'emerald', name: '翡翠同盟', color: '#10b981', icon: '🌿' }
};

// PaGamO-inspired Terrain Card & Star Evolution System (0★ -> ★1 -> ★★2 -> ★★★3)
export const TERRAIN_EVOLUTIONS = {
  grass: {
    seriesName: '草原牧場系列',
    icon: '🌿',
    rarity: 'common',
    stages: [
      { tier: 0, id: null,             name: '翡翠草原',     icon: '🌿', hpBonus: 0,   desc: '基礎草原地塊，萬物生長的起點' },
      { tier: 1, id: 'pasture_sheep',  name: '小羊牧場',     icon: '🐑', hpBonus: 40,  desc: '★1 溫馨圍欄牧場，兩隻活潑小白羊跳躍' },
      { tier: 2, id: 'pasture_cow',    name: '紅牛農莊',     icon: '🐄', hpBonus: 90,  desc: '★★2 豐收穀倉與乳牛牧場，防禦力大增' },
      { tier: 3, id: 'pasture_castle', name: '皇家奇幻城堡', icon: '🏰', hpBonus: 160, desc: '★★★ 草原終極進化！雄偉雙塔要塞' }
    ]
  },
  desert: {
    seriesName: '荒沙綠洲系列',
    icon: '🌵',
    rarity: 'common',
    stages: [
      { tier: 0, id: null,             name: '暖陽金沙',   icon: '🌵', hpBonus: 0,   desc: '基礎荒沙地塊，金色沙丘綿延' },
      { tier: 1, id: 'desert_camel',   name: '駱駝商隊',   icon: '🐪', hpBonus: 40,  desc: '★1 沙漠旅商帳篷與商隊補給站' },
      { tier: 2, id: 'desert_oasis',   name: '翡翠綠洲',   icon: '🌴', hpBonus: 90,  desc: '★★2 碧藍湧泉與棕櫚環繞的沙漠明珠' },
      { tier: 3, id: 'desert_pyramid', name: '黃金金字塔', icon: '🔺', hpBonus: 160, desc: '★★★ 荒沙終極進化！閃耀太陽神光輝' }
    ]
  },
  snow: {
    seriesName: '冬雪奇境系列',
    icon: '❄️',
    rarity: 'seasonal',
    stages: [
      { tier: 0, id: null,           name: '阿爾卑斯雪林', icon: '❄️', hpBonus: 0,   desc: '基礎雪地地塊，靜謐的銀白松林' },
      { tier: 1, id: 'snow_snowman', name: '歡樂雪人村',   icon: '⛄', hpBonus: 40,  desc: '★1 戴紅圍巾的可愛雪人守護領土' },
      { tier: 2, id: 'snow_cabin',   name: '極光雪屋',     icon: '🏔️', hpBonus: 90,  desc: '★★2 溫暖爐火木屋與節慶聖誕松' },
      { tier: 3, id: 'snow_palace',  name: '冰晶宮殿',     icon: '💎', hpBonus: 160, desc: '★★★ 冬雪終極進化！璀璨冰晶尖塔' }
    ]
  },
  rock: {
    seriesName: '晶石高地系列',
    icon: '💎',
    rarity: 'common',
    stages: [
      { tier: 0, id: null,           name: '晶石高地',   icon: '🪨', hpBonus: 0,   desc: '基礎岩石地塊，蘊藏豐富秘銀礦脈' },
      { tier: 1, id: 'rock_crystal', name: '秘銀水晶簇', icon: '🔮', hpBonus: 40,  desc: '★1 散發魔力的藍紫水晶礦柱' },
      { tier: 2, id: 'rock_tower',   name: '魔法觀星塔', icon: '🗼', hpBonus: 90,  desc: '★★2 俯瞰大陸的符文觀測高塔' },
      { tier: 3, id: 'rock_citadel', name: '雷霆水晶堡', icon: '⚡', hpBonus: 160, desc: '★★★ 高地終極進化！水晶能量要塞' }
    ]
  },
  sakura: {
    seriesName: '春櫻季節系列',
    icon: '🌸',
    rarity: 'seasonal',
    stages: [
      { tier: 0, id: null,            name: '粉櫻花原',     icon: '🌸', hpBonus: 20,  desc: '春季限定櫻花大地，粉嫩花海綻放' },
      { tier: 1, id: 'sakura_seed',   name: '櫻花花叢',     icon: '🌺', hpBonus: 55,  desc: '★1 盛開櫻樹與飄落花瓣的浪漫庭園' },
      { tier: 2, id: 'sakura_shrine', name: '櫻花神社',     icon: '⛩️', hpBonus: 115, desc: '★★2 朱紅鳥居與神聖落櫻神社' },
      { tier: 3, id: 'sakura_temple', name: '千年櫻天守閣', icon: '🏯', hpBonus: 185, desc: '★★★ 春櫻終極進化！漫天花雨奇觀' }
    ]
  },
  golden: {
    seriesName: '黃金傳說系列',
    icon: '👑',
    rarity: 'legendary',
    stages: [
      { tier: 0, id: null,         name: '輝金聖土',           icon: '✨', hpBonus: 60,  desc: '稀世黃金地脈' },
      { tier: 1, id: 'golden_sun', name: '太陽的恩賜（金殿）', icon: '☀️', hpBonus: 240, desc: '★★★ 傳說級奇觀！極致血量與金光環繞' },
      { tier: 2, id: 'golden_sun', name: '太陽的恩賜（金殿）', icon: '☀️', hpBonus: 240, desc: '★★★ 傳說級奇觀！極致血量與金光環繞' },
      { tier: 3, id: 'golden_sun', name: '太陽的恩賜（金殿）', icon: '☀️', hpBonus: 240, desc: '★★★ 傳說級奇觀！極致血量與金光環繞' }
    ]
  }
};

export function getTerrainStageInfo(terrain, tier = 0) {
  const series = TERRAIN_EVOLUTIONS[terrain] || TERRAIN_EVOLUTIONS.grass;
  const clamped = Math.max(0, Math.min(3, Number(tier) || 0));
  return series.stages[clamped] || series.stages[0];
}

export const ITEM_CATALOG = [
  { id: 'green_potion',  cat: 'energy',  icon: '🧪', name: '綠色藥水',     price: 40,  target: 'self',        desc: '立即回復 30 點答題能量（不可交易）' },
  { id: 'rice_cake',     cat: 'energy',  icon: '🍡', name: '新春年糕',     price: 55,  target: 'self',        desc: '香甜點心，回復 45 點能量（不可交易）' },
  { id: 'purple_pill',   cat: 'energy',  icon: '💊', name: '紫色藥丸',     price: 75,  target: 'self',        desc: '濃縮藥丸，回復 60 點能量（不可交易）' },
  { id: 'banana_tower',  cat: 'energy',  icon: '🍌', name: '香蕉能量塔',   price: 110, target: 'self',        desc: '素養能量塔，回復 100 點能量（不可交易）' },
  { id: 'chicken_soup',  cat: 'energy',  icon: '🍲', name: '心靈雞湯',     price: 145, target: 'self',        desc: '暖胃補氣，直接補滿全部能量（不可交易）' },

  { id: 'water_gun',     cat: 'attack',  icon: '🔫', name: '強力水槍',     price: 60,  target: 'enemy',       desc: '對相鄰敵地噴射造成 40 點傷害' },
  { id: 'bomb',          cat: 'attack',  icon: '💣', name: '重型炸彈',     price: 110, target: 'enemy',       desc: '對相鄰敵地引爆造成 80 點重傷害' },
  { id: 'witch_wand',    cat: 'attack',  icon: '🪄', name: '女巫魔杖',     price: 180, target: 'enemy',       desc: '無視並破除護盾，造成 120 點魔法傷害！' },
  { id: 'monster_van',   cat: 'attack',  icon: '🚐', name: '怪獸保育車',   price: 120, target: 'enemy',       desc: '移除敵方土地上的建築／小夥伴並獲得 50 金幣' },
  { id: 'duck_breast',   cat: 'attack',  icon: '🦆', name: '迷幻鴨胸',     price: 150, target: 'enemy',       desc: '誘惑奪取敵方建築／小夥伴，直接變現 90 金幣' },

  { id: 'soil_nutrient', cat: 'land',    icon: '🧴', name: '土地營養劑',   price: 50,  target: 'own',         desc: '立即修復自己或隊友土地 +80 滴血（附治療光效）' },
  { id: 'train_card',    cat: 'land',    icon: '🃏', name: '土地訓練卡',   price: 90,  target: 'own',         desc: '免答題直接強化土地（上限+100、回血+80，不改地形外觀）' },
  { id: 'essence_dew',   cat: 'land',    icon: '💧', name: '精華露',       price: 130, target: 'own',         desc: '土地血量上限 +100 並直接完全修復至滿血！' },
  { id: 'gold_shield',   cat: 'land',    icon: '🛡️', name: '黃金防護罩',   price: 100, target: 'own',         desc: '賦予土地 10 分鐘免戰防護罩' },
  { id: 'angel_shield',  cat: 'land',    icon: '👼', name: '天使防護罩',   price: 200, target: 'own',         desc: '賦予土地 30 分鐘神聖免戰防護罩' },
  { id: 'pet_ball',      cat: 'land',    icon: '🔴', name: '寵物球',       price: 70,  target: 'own',         desc: '在土地上安撫召喚可愛放牧小夥伴並修復 +40 血' },

  { id: 'driftwood',     cat: 'wild',    icon: '🪵', name: '漂流木',       price: 110, target: 'ocean',       desc: '免答題直接將相鄰海洋填海造陸！' },
  { id: 'ocean_badge',   cat: 'wild',    icon: '🐳', name: '海洋保育徽章', price: 85,  target: 'ocean',       desc: '保護指定海域 15 分鐘禁止任何人填海' },
  { id: 'land_ticket',   cat: 'wild',    icon: '🎫', name: '土地券',       price: 130, target: 'neutral',     desc: '免答題直接佔領一塊相鄰中立野地' },
  { id: 'random_portal', cat: 'wild',    icon: '🌀', name: '隨機傳送門',   price: 140, target: 'self',        desc: '隨機傳送到地圖某處無主野地開闢前進基地！' },
  { id: 'gold_portal',   cat: 'wild',    icon: '✨', name: '黃金傳送門',   price: 220, target: 'any_neutral', desc: '無須相鄰！點擊地圖任意中立野地直接傳送佔領' },

  { id: 'terrain_chest', cat: 'special', icon: '🎁', name: '地形寶箱',     price: 100, target: 'self',        desc: '開啟獲得 80~280 金幣＋隨機稀有地形卡／進階道具！' },
  { id: 'red_envelope',  cat: 'special', icon: '🧧', name: '幸運紅包',     price: 120, target: 'self',        desc: '試試手氣！隨機開出 50~500 金幣或兌換券' },
  { id: 'voucher_1000',  cat: 'special', icon: '💵', name: '1,000元兌換券', price: 0,  target: 'self',        desc: '珍貴財富兌換券，使用直接獲得 1,000 金幣！', notForSale: true },
  { id: 'berserk_axe',   cat: 'special', icon: '🪓', name: '狂戰士飛斧',   price: 160, target: 'self',        desc: '30 分鐘內答題攻擊傷害提升 +50%！' },
  { id: 'sage_stone',    cat: 'special', icon: '💎', name: '賢者之石',     price: 150, target: 'self',        desc: '30 分鐘內答題獲得金幣 ×2 倍！' },
  { id: 'ancient_tome',  cat: 'special', icon: '📜', name: '上古魔書',     price: 160, target: 'self',        desc: '30 分鐘內答題能量消耗減半（只需 5 點）！' },

  // PaGamO Terrain Cards & Evolution Cards!
  { id: 'card_evolve_scroll', cat: 'terrain', icon: '🌟', name: '地形進化卷軸',   price: 120, target: 'own', cardType: 'evolve',    desc: '免答題立即讓土地進化 +1 星（0★→★1→★★2→★★★3）並提升血量上限！' },
  { id: 'card_sakura',        cat: 'terrain', icon: '🌸', name: '春櫻地形卡',     price: 95,  target: 'own', cardType: 'transform', terrainTo: 'sakura', startTier: 1, desc: '季節限定！將領土轉為「春櫻系列 ★1 櫻花花叢」，可再進化至神社與天守閣！' },
  { id: 'card_golden_sun',    cat: 'terrain', icon: '☀️', name: '太陽的恩賜卡',   price: 360, target: 'own', cardType: 'transform', terrainTo: 'golden', startTier: 3, desc: '傳說級 ★★★ 金卡！直接建造「黃金太陽聖殿」（上限+240、滿血、15分鐘金盾）！' },
  { id: 'card_grass',         cat: 'terrain', icon: '🌿', name: '草原之力卡',     price: 45,  target: 'own', cardType: 'transform', terrainTo: 'grass',  startTier: 0, desc: '將領土轉為草原基底（可進化：小羊牧場 → 紅牛農莊 → 皇家城堡）' },
  { id: 'card_desert',        cat: 'terrain', icon: '🌵', name: '荒沙之力卡',     price: 45,  target: 'own', cardType: 'transform', terrainTo: 'desert', startTier: 0, desc: '將領土轉為荒沙基底（可進化：駱駝商隊 → 翡翠綠洲 → 黃金金字塔）' },
  { id: 'card_snow',          cat: 'terrain', icon: '❄️', name: '雪地之力卡',     price: 55,  target: 'own', cardType: 'transform', terrainTo: 'snow',   startTier: 0, desc: '將領土轉為冬雪基底（可進化：歡樂雪人 → 極光雪屋 → 冰晶宮殿）' },
  { id: 'card_rock',          cat: 'terrain', icon: '💎', name: '晶石之力卡',     price: 55,  target: 'own', cardType: 'transform', terrainTo: 'rock',   startTier: 0, desc: '將領土轉為晶石基底（可進化：秘銀水晶 → 魔法觀星塔 → 雷霆水晶堡）' },

  { id: 'deco_castle',   cat: 'deco',    icon: '🏰', name: '奇幻城堡',     price: 80,  target: 'own', decoId: 'castle', desc: '在自己領地上建造雄偉的雙塔城堡' },
  { id: 'deco_shrine',   cat: 'deco',    icon: '⛩️', name: '櫻花神社',     price: 60,  target: 'own', decoId: 'shrine', desc: '建造朱紅鳥居與落櫻紛飛的粉色神社' },
  { id: 'deco_sheep',    cat: 'deco',    icon: '🐑', name: '放牧小羊',     price: 40,  target: 'own', decoId: 'sheep',  desc: '圍起溫馨牧場，養兩隻活潑跳躍的小白羊' },
  { id: 'deco_tree',     cat: 'deco',    icon: '🎄', name: '節慶松樹',     price: 50,  target: 'own', decoId: 'tree',   desc: '種植掛滿閃爍彩燈與金星的節慶松樹' }
];
export const ITEM_MAP = Object.fromEntries(ITEM_CATALOG.map(it => [it.id, it]));

export const MONSTER_TEMPLATES = [
  { id: 'dragon',    name: '烈焰魔龍', icon: '🐲', max_hp: 350, reward_gold: 260 },
  { id: 'yeti',      name: '冰霜雪怪', icon: '⛄', max_hp: 280, reward_gold: 220 },
  { id: 'scorpion',  name: '沙漠巨蠍', icon: '🦂', max_hp: 250, reward_gold: 200 },
  { id: 'void_lord', name: '虛空魔王', icon: '👾', max_hp: 400, reward_gold: 320 }
];

export const MISSIONS = [
  { id: 'm_ans_3',     title: '🎓 知識啟程', desc: '累計答對 3 題',               stat: 'correct_answers', target: 3,  rewardGold: 120, rewardItem: 'terrain_chest',      rewardQty: 1 },
  { id: 'm_evolve_1',  title: '🌟 奇觀建築師', desc: '完成 1 次進階地形進化',     stat: 'evolves',         target: 1,  rewardGold: 180, rewardItem: 'card_sakura',        rewardQty: 1 },
  { id: 'm_land_10',   title: '🚩 擴張帝國', desc: '在目前房間擁有至少 10 塊領地', stat: 'land_count',      target: 10, rewardGold: 200, rewardItem: 'card_evolve_scroll', rewardQty: 1 },
  { id: 'm_reclaim_1', title: '🏝️ 精衛填海', desc: '完成 1 次填海造陸',           stat: 'reclaims',        target: 1,  rewardGold: 150, rewardItem: 'driftwood',          rewardQty: 1 },
  { id: 'm_boss_1',    title: '⚔️ 魔物獵人', desc: '對野生魔物發動 1 次討伐',     stat: 'boss_hits',       target: 1,  rewardGold: 220, rewardItem: 'witch_wand',         rewardQty: 1 },
  { id: 'm_train_2',   title: '🔨 固若金湯', desc: '完成 2 次領地訓練或修復',     stat: 'trains',          target: 2,  rewardGold: 140, rewardItem: 'gold_shield',        rewardQty: 1 }
];

export const DEFAULT_QUESTIONS = [
  ['數學', '12 × 15 等於多少？', ['160','180','190','210'], 1, '12 × 15 = 120 + 60 = 180。'],
  ['數學', '一個正六邊形的內角和是多少度？', ['540°','720°','900°','360°'], 1, '(6 - 2) × 180° = 720°。'],
  ['數學', '如果 3x + 7 = 22，請問 x 是多少？', ['3','4','5','6'], 2, '3x = 15，所以 x = 5。'],
  ['數學', '下列哪一個數字是「質數」？', ['21','27','29','33'], 2, '29 除了 1 與自身外沒有其他因數。'],
  ['數學', '若直角三角形兩股長分別為 6 與 8，斜邊長是多少？', ['9','10','12','14'], 1, '由畢氏定理 √(6² + 8²) = √100 = 10。'],
  ['數學', '2 的 10 次方（2¹⁰）等於多少？', ['512','1000','1024','2048'], 2, '2¹⁰ = 1024，也是電腦科學中 1 KB 的二進位基礎。'],
  ['英文', '「Territory」在佔地遊戲中最常代表什麼意思？', ['體力','領地','防禦','道具'], 1, 'Territory 意為領土、領地。'],
  ['英文', 'She _____ to the library every Sunday.', ['go','goes','going','went'], 1, '第三人稱單數現在簡單式動詞加 es -> goes。'],
  ['英文', '下列哪個英文單字代表「六邊形」？', ['Pentagon','Hexagon','Octagon','Triangle'], 1, 'Hexagon 即為六邊形。'],
  ['英文', '「Alliance」在多人策略遊戲中是什麼意思？', ['敵人','聯盟／同盟','陷阱','寶箱'], 1, 'Alliance 意指同盟、聯盟。'],
  ['英文', 'If it _____ tomorrow, we will stay at home.', ['rain','rains','rained','will rain'], 1, '條件子句用現在簡單式代替未來式 -> rains。'],
  ['程式', '為了防止多人同時搶地造成覆蓋，資料庫必須使用什麼機制保護？', ['Transaction 交易鎖定','把網頁關掉','用隨機數決定','寫在前端變數'], 0, '使用資料庫交易與鎖定確保先搶先贏。'],
  ['程式', '在六角格立方座標 (q, r, s) 中，三軸恆滿足哪個公式？', ['q + r + s = 1','q + r + s = 0','q × r × s = 0','q + r = s'], 1, '恆滿足 q + r + s = 0。'],
  ['程式', '在地圖生成後，常用哪一種演算法偵測孤島並鋪設連通陸橋？', ['快速排序','BFS（廣度優先搜尋）','二分搜尋','雜湊表'], 1, 'BFS 可找出所有連通島嶼並架橋連通。'],
  ['程式', 'WebSocket 與傳統 HTTP 相比，最大的優勢是什麼？', ['只能傳送文字','伺服器可主動即時雙向推播','不需要網路','不支援瀏覽器'], 1, 'WebSocket 建立持久連線，支援即時雙向溝通。'],
  ['程式', 'HTTP 狀態碼 403 Forbidden 代表什麼意義？', ['找不到網頁','伺服器正常','沒有權限存取該資源','請求逾時'], 2, '403 表示伺服器理解請求但拒絕授權存取。'],
  ['自然', '水的化學式是什麼？', ['CO₂','H₂O','O₂','NaCl'], 1, '水分子由兩個氫原子和一個氧原子組成。'],
  ['自然', '太陽系中體積最大的行星是哪一顆？', ['地球','火星','木星','土星'], 2, '木星是太陽系八大行星中體積與質量最大的。'],
  ['自然', '植物行光合作用主要會釋放出哪一種氣體？', ['氮氣','二氧化碳','氧氣','甲烷'], 2, '葉綠體利用光能將水與二氧化碳轉化為養分並釋放氧氣。'],
  ['自然', '聲音在下列哪一種介質中傳播速度最快？', ['真空','空氣','水','鋼鐵'], 3, '聲音在固體中傳播最快，在真空中無法傳播。'],
  ['歷史', '台灣最高峰玉山的海拔大約是多少公尺？', ['2952 公尺','3952 公尺','4952 公尺','1952 公尺'], 1, '玉山主峰海拔 3952 公尺，是東北亞第一高峰。'],
  ['歷史', '工業革命最早發源於十八世紀的哪一個國家？', ['法國','英國','美國','德國'], 1, '第一次工業革命始於 18 世紀中葉的英國。'],
  ['國語', '成語「畫蛇添足」通常用來比喻什麼？', ['畫畫技術很高超','多此一舉反而弄巧成拙','速度非常快','團結力量大'], 1, '多畫了蛇的腳反而輸掉比賽，比喻多餘無益之舉。'],
  ['國語', '「破釜沉舟」這個典故與哪位歷史人物有關？', ['劉邦','項羽','諸葛亮','岳飛'], 1, '鉅鹿之戰中項羽下令砸鍋沉船，表示決一死戰。']
];
