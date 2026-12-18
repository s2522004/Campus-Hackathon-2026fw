/**
 * アバターの「お部屋」のルール（純粋関数のみ）。
 *
 *  - 家具：レベルが上がると増える（ROOM_ITEMS の unlockLevel）
 *  - 部屋の雰囲気（壁・床の色）：進化段階で変わる（ROOM_THEMES）
 *  - 散らかり：今日のタスクが残っているぶん床に物が散らかり、終えるたびに片付く
 *
 * 画像生成AIは使わない（家具は 3D の簡単な形で描く）ので、無料枠も使わない。
 */

export type RoomItemId =
  | "bed"
  | "desk"
  | "rug"
  | "plant"
  | "bookshelf"
  | "lamp"
  | "clock"
  | "pc"
  | "beanbag"
  | "trophy";

export interface RoomItem {
  id: RoomItemId;
  name: string;
  /** このレベルになると部屋に届く */
  unlockLevel: number;
  description: string;
  /** プレゼントを開けたときに見せる絵文字 */
  emoji: string;
}

/**
 * 家具の一覧（届く順）。
 * レベルは「60 EXP → 100 → 140 …」と上がりにくくなるので、序盤は毎レベル、後半は間をあける。
 */
export const ROOM_ITEMS: RoomItem[] = [
  { id: "bed", name: "ベッド", unlockLevel: 1, description: "まずはしっかり眠るところから", emoji: "🛏️" },
  { id: "desk", name: "机といす", unlockLevel: 1, description: "ここで目標に取り組む", emoji: "🪑" },
  { id: "rug", name: "ラグ", unlockLevel: 2, description: "部屋が少しあたたかくなった", emoji: "🧶" },
  { id: "plant", name: "観葉植物", unlockLevel: 3, description: "毎日の水やりのように、こつこつ", emoji: "🪴" },
  { id: "bookshelf", name: "本棚", unlockLevel: 4, description: "知識がたまっていく", emoji: "📚" },
  { id: "lamp", name: "スタンドライト", unlockLevel: 5, description: "夜もがんばれる明かり", emoji: "💡" },
  { id: "clock", name: "壁かけ時計", unlockLevel: 6, description: "時間を味方につける", emoji: "🕰️" },
  { id: "pc", name: "パソコン", unlockLevel: 8, description: "できることがぐっと広がる", emoji: "💻" },
  { id: "beanbag", name: "ビーズクッション", unlockLevel: 10, description: "がんばったあとは、ゆっくり休もう", emoji: "🛋️" },
  { id: "trophy", name: "トロフィー", unlockLevel: 12, description: "ここまで続けてきた証", emoji: "🏆" },
];

/** 床に散らかる物の最大数（今日の残りタスクがこれより多くても、これ以上は散らからない） */
export const MAX_CLUTTER = 5;

export function getUnlockedItems(level: number): RoomItem[] {
  return ROOM_ITEMS.filter((item) => item.unlockLevel <= level);
}

/** 次に届く家具（全部そろっていれば null） */
export function getNextItem(level: number): RoomItem | null {
  return ROOM_ITEMS.find((item) => item.unlockLevel > level) ?? null;
}

/** fromLevel より上〜toLevel までに届いた家具（レベルアップのお知らせ用） */
export function getItemsUnlockedBetween(fromLevel: number, toLevel: number): RoomItem[] {
  return ROOM_ITEMS.filter((item) => item.unlockLevel > fromLevel && item.unlockLevel <= toLevel);
}

/** 床に散らかっている物の数（今日の残りタスクの数。上限あり） */
export function getClutterCount(todayTotal: number, todayDone: number): number {
  return Math.max(0, Math.min(MAX_CLUTTER, todayTotal - todayDone));
}

export interface RoomTheme {
  wall: string;
  floor: string;
  /** 巾木・窓枠などのアクセント */
  trim: string;
  /** ラグの色 */
  rug: string;
}

/** 進化段階ごとの部屋の雰囲気（stageId → 色）。段階が上がるほど明るく、最後は金色に */
export const ROOM_THEMES: Record<string, RoomTheme> = {
  seedling: { wall: "#efe9e1", floor: "#c9a27e", trim: "#b08968", rug: "#cbd5e1" },
  challenger: { wall: "#e3eef7", floor: "#c69c72", trim: "#7c9cb8", rug: "#86efac" },
  achiever: { wall: "#ece8fb", floor: "#b98b62", trim: "#8b7fc7", rug: "#c4b5fd" },
  master: { wall: "#fbf3dc", floor: "#a8754a", trim: "#d4a72c", rug: "#fcd34d" },
};

export function getRoomTheme(stageId: string): RoomTheme {
  return ROOM_THEMES[stageId] ?? ROOM_THEMES.seedling;
}
