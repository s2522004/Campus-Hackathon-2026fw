/**
 * ちびキャラの全身画像（約2.5頭身）を、表示するときだけ頭身を上げて人間らしい体つきにする。
 * 画像は作り直さない（無料枠を使わない）。
 *
 * 1行ずつ「その高さをどれだけ伸ばすか」「横幅をどれだけにするか」を決めて描き直す。
 * 伸ばし具合は上から下へなめらかに変える（段で急に変えると、首や腰で体が折れたように見えるため）。
 *
 *  頭       : 縦横同じ割合で少し小さく（顔の形は変わらない）
 *  首〜胸   : 少しずつ伸ばし始める
 *  腰まわり : 控えめ（ちびキャラは手がこのあたりにあり、伸ばすと手が細長くなる）
 *  太もも〜すね : いちばん伸ばす（ちびキャラは脚が特に短い）
 *  靴       : 伸ばさない（伸ばすと厚底のように見える）
 *
 * 首の位置は「上から 25〜60% の間で人物の幅がいちばん狭い行」として探す。
 * 見つからないとき（幅がほとんど変わらない）は上から 40% を首とみなす。
 */

/** 頭の大きさ（1 = そのまま） */
const HEAD_SCALE = 0.96;
/** 胴・腰まわりの伸ばし具合 */
const TORSO_STRETCH = 1.45;
/** 脚の伸ばし具合 */
const LEG_STRETCH = 2.0;
/** 体の横幅（1 = そのまま） */
const BODY_WIDTH = 0.9;

/**
 * 首から下（靴を含む）を 0〜1 としたときの区切り。
 * この間で伸ばし具合をなめらかにつなぐ。
 */
const BODY_PROFILE: { at: number; stretch: number }[] = [
  { at: 0, stretch: HEAD_SCALE }, // 首のつけね（頭と同じ）
  { at: 0.12, stretch: TORSO_STRETCH }, // 胸
  { at: 0.5, stretch: TORSO_STRETCH }, // 腰・手のあたり
  { at: 0.66, stretch: LEG_STRETCH }, // 太もも
  { at: 0.88, stretch: LEG_STRETCH }, // すね
  { at: 0.95, stretch: 1 }, // 靴
  { at: 1, stretch: 1 },
];

export function elongateFigure(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext("2d");
  const { width, height } = source;
  if (!ctx || width < 8 || height < 8) return source;

  const neck = findNeckRow(ctx, width, height);

  // 元の画像の行ごとに、縦の伸ばし具合と横幅を決める
  const stretchAt = (y: number) => {
    if (y < neck) return HEAD_SCALE;
    return profileValue((y - neck) / Math.max(1, height - neck));
  };
  const widthAt = (y: number) => {
    if (y < neck) return HEAD_SCALE;
    // 首から胸にかけて、頭の幅の割合から体の幅の割合へなめらかに移る
    const k = smoothstep(0, 0.12, (y - neck) / Math.max(1, height - neck));
    return HEAD_SCALE + (BODY_WIDTH - HEAD_SCALE) * k;
  };

  // 元の行 y の上端が、描き直したあとの何行目に来るか
  const top = new Float64Array(height + 1);
  for (let y = 0; y < height; y++) top[y + 1] = top[y] + stretchAt(y + 0.5);
  const outHeight = Math.max(1, Math.round(top[height]));

  const out = document.createElement("canvas");
  out.width = width;
  out.height = outHeight;
  const octx = out.getContext("2d");
  if (!octx) return source;
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";

  // 描き直したあとの1行ごとに、元の画像のどの高さを持ってくるかを逆にたどって描く
  let sy = 0;
  for (let oy = 0; oy < outHeight; oy++) {
    const center = oy + 0.5;
    while (sy < height - 1 && top[sy + 1] <= center) sy++;
    const span = top[sy + 1] - top[sy] || 1;
    const srcY = sy + (center - top[sy]) / span; // 元の画像での高さ（小数）
    const w = width * widthAt(srcY);
    octx.drawImage(source, 0, Math.min(height - 1, Math.max(0, srcY - 0.5)), width, 1, (width - w) / 2, oy, w, 1);
  }
  return out;
}

function profileValue(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < BODY_PROFILE.length; i++) {
    const a = BODY_PROFILE[i - 1];
    const b = BODY_PROFILE[i];
    if (x <= b.at) {
      const k = smoothstep(a.at, b.at, x);
      return a.stretch + (b.stretch - a.stretch) * k;
    }
  }
  return BODY_PROFILE[BODY_PROFILE.length - 1].stretch;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const k = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return k * k * (3 - 2 * k);
}

function findNeckRow(ctx: CanvasRenderingContext2D, width: number, height: number): number {
  const px = ctx.getImageData(0, 0, width, height).data;
  const rowWidth = (y: number) => {
    let left = -1;
    let right = -1;
    for (let x = 0; x < width; x++) {
      if (px[(y * width + x) * 4 + 3] > 40) {
        if (left < 0) left = x;
        right = x;
      }
    }
    return left < 0 ? 0 : right - left + 1;
  };

  const start = Math.round(height * 0.25);
  const end = Math.round(height * 0.6);
  let maxWidth = 0;
  for (let y = 0; y < height; y++) maxWidth = Math.max(maxWidth, rowWidth(y));
  let best = Math.round(height * 0.4);
  let bestWidth = Infinity;
  for (let y = start; y < end; y++) {
    const w = rowWidth(y);
    if (w > 0 && w < bestWidth) {
      bestWidth = w;
      best = y;
    }
  }
  // 首らしいくびれがない（幅がほとんど変わらない）なら決め打ちの位置にする
  return bestWidth < maxWidth * 0.75 ? best : Math.round(height * 0.4);
}
