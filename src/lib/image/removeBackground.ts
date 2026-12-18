/**
 * 生成画像の背景（無地）を透明にする処理など、アバター画像を 3D 表示に使うための画像処理。
 * 2.5D 表示（AvatarStage25D）とお部屋（RoomScene）で使う。
 */

/**
 * 画像のふちとつながっている背景色の部分を透明にする（塗りつぶし）。
 * 人物とつながっていない背景だけを消すので、背景と似た色の肌や服が欠けにくい。
 *
 * 明るい頬や明るい服が背景と間違われて透けないように、塗りつぶしは次の両方を満たす所だけ進む。
 *  - 背景の色に近い（どこまで近ければよいかは、ふちの背景のばらつきから決める。無地なら厳しく）
 *  - となりの（すでに背景と決まった）ピクセルとの色の差が小さい
 *    → 背景から人物の輪郭で色が急に変わる所は越えない。背景のゆるやかなグラデーションは越えられる
 * 最後に、人物から離れて残った小さな点（消し残しの背景のノイズ）を取り除く。
 * また、腕と胴の間・脚の間のように人物に囲まれて塗りつぶしが届かないすき間も、
 * 背景の色にとても近い（ふちからの判定よりさらに厳しく）かたまりなら背景にする。
 */
export function removeBackground(img: HTMLImageElement): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);
  ctx.drawImage(img, 0, 0, size, size);
  const imageData = ctx.getImageData(0, 0, size, size);
  const px = imageData.data;

  // 背景色を測る所＝上のふちと、左右のふちの上半分
  // （上半身の構図では体が下のふちにかかるので、下側は使わない）
  const samples: number[] = [];
  for (let i = 0; i < size; i++) samples.push(i);
  for (let i = 0; i < size / 2; i++) {
    samples.push(i * size);
    samples.push(i * size + size - 1);
  }
  let r = 0, g = 0, b = 0;
  for (const idx of samples) {
    r += px[idx * 4]; g += px[idx * 4 + 1]; b += px[idx * 4 + 2];
  }
  r /= samples.length; g /= samples.length; b /= samples.length;
  const diffToBg = (o: number) => Math.abs(px[o] - r) + Math.abs(px[o + 1] - g) + Math.abs(px[o + 2] - b);
  const diffBetween = (a: number, c: number) =>
    Math.abs(px[a] - px[c]) + Math.abs(px[a + 1] - px[c + 1]) + Math.abs(px[a + 2] - px[c + 2]);

  // 背景のばらつき：平均の色からのずれ（グラデーションの大きさ）と、となり同士の差（ノイズの大きさ）
  let spread = 0;
  for (const idx of samples) spread += diffToBg(idx * 4);
  spread /= samples.length;
  let noise = 0;
  for (let x = 1; x < size; x++) noise += diffBetween(x * 4, (x - 1) * 4);
  noise /= size - 1;
  // 3色の差の合計で判定する。無地なら厳しく、ばらつきが大きい背景ほどゆるく（前の固定値 75 が上限）
  const bgTolerance = clamp(spread * 3 + 24, 30, 75);
  const stepTolerance = clamp(noise * 4 + 10, 12, 30);

  // ふちから幅優先で塗りつぶし
  const mask = new Uint8Array(size * size); // 1 = 背景
  const queue = new Int32Array(size * size);
  let head = 0, tail = 0;
  const push = (idx: number, from: number) => {
    if (mask[idx]) return;
    const o = idx * 4;
    if (diffToBg(o) >= bgTolerance) return;
    if (from >= 0 && diffBetween(o, from * 4) >= stepTolerance) return;
    mask[idx] = 1;
    queue[tail++] = idx;
  };
  // 塗りつぶしの出発点も、背景色を測った所（上のふち・左右のふちの上半分）だけにする。
  // 下のふちは服なので、出発点にすると白いシャツや明るい服が背景と間違われて透けてしまう。
  // 体の横の背景（左右の下のほう）は、上からつながっているのでそのまま消える。
  for (const idx of samples) push(idx, -1);
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % size, y = (idx - x) / size;
    if (x > 0) push(idx - 1, idx);
    if (x < size - 1) push(idx + 1, idx);
    if (y > 0) push(idx - size, idx);
    if (y < size - 1) push(idx + size, idx);
  }

  // 人物から離れて残った小さな点（背景のノイズの消し残し）を背景にする
  removeSmallIslands(mask, size, size, Math.round(size * size * 0.002));

  // 人物に囲まれたすき間の背景（腕と胴の間・脚の間など）
  removeEnclosedBackground(mask, size, (idx) => diffToBg(idx * 4) < bgTolerance * 0.7, 30);

  // 背景の割合が少なすぎる（＝背景が無地でない）ときは元の画像のまま
  let backgroundCount = 0;
  for (let i = 0; i < mask.length; i++) backgroundCount += mask[i];
  if (backgroundCount < size * size * 0.15) return canvas;

  // 境目がギザギザにならないよう、周囲 3x3 の平均で透明度を決める
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bg = 0, count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          bg += mask[ny * size + nx]; count++;
        }
      }
      px[(y * size + x) * 4 + 3] = Math.round(255 * (1 - bg / count));
    }
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * まだ背景になっていない所のうち、背景の色にとても近いピクセルのかたまり（minSize 以上）を背景にする。
 * 人物に囲まれていて、ふちからの塗りつぶしが届かないすき間に使う。小さすぎるかたまりは服の明るい点などとみなして残す。
 */
function removeEnclosedBackground(mask: Uint8Array, size: number, isBgLike: (idx: number) => boolean, minSize: number) {
  const seen = new Uint8Array(size * size);
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] || seen[start] || !isBgLike(start)) continue;
    const members: number[] = [];
    seen[start] = 1;
    stack.push(start);
    while (stack.length > 0) {
      const idx = stack.pop() as number;
      members.push(idx);
      const x = idx % size, y = (idx - x) / size;
      const visit = (n: number) => {
        if (!mask[n] && !seen[n] && isBgLike(n)) {
          seen[n] = 1;
          stack.push(n);
        }
      };
      if (x > 0) visit(idx - 1);
      if (x < size - 1) visit(idx + 1);
      if (y > 0) visit(idx - size);
      if (y < size - 1) visit(idx + size);
    }
    if (members.length >= minSize) for (const idx of members) mask[idx] = 1;
  }
}

/**
 * 背景でない部分（mask = 0）のかたまりのうち、minSize より小さいものを背景（mask = 1）にする。
 * いちばん大きいかたまり（人物）は、小さくても残す。
 */
function removeSmallIslands(mask: Uint8Array, width: number, height: number, minSize: number) {
  const label = new Int32Array(width * height).fill(-1);
  const stack = new Int32Array(width * height);
  const components: number[][] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] || label[start] >= 0) continue;
    const id = components.length;
    const members: number[] = [];
    let top = 0;
    stack[top++] = start;
    label[start] = id;
    while (top > 0) {
      const idx = stack[--top];
      members.push(idx);
      const x = idx % width, y = (idx - x) / width;
      const visit = (n: number) => {
        if (!mask[n] && label[n] < 0) {
          label[n] = id;
          stack[top++] = n;
        }
      };
      if (x > 0) visit(idx - 1);
      if (x < width - 1) visit(idx + 1);
      if (y > 0) visit(idx - width);
      if (y < height - 1) visit(idx + width);
    }
    components.push(members);
  }
  let largest = 0;
  components.forEach((c, i) => {
    if (c.length > components[largest].length) largest = i;
  });
  components.forEach((c, i) => {
    if (i !== largest && c.length < minSize) for (const idx of c) mask[idx] = 1;
  });
}

/**
 * 全身画像の足元に残った「床」と「床の影」を消す（removeBackground のあとに使う）。
 * AI が足元に床（背景より少し暗いグレーの面）や影を描くことがあり、背景の塗りつぶしでは消えずに残る。
 *
 *  1. 下のほうで人物の幅が急に広がる行を「床の始まり」とみなす
 *  2. 床の高さでは、すぐ上の脚の幅（＋靴のぶんの余白）より外を消す
 *  3. 脚の間・靴のまわりに残った床は、床の色に近く、となりと色が急に変わらない所だけを外側から塗りつぶして消す
 *     （輪郭で止まるので、グレーのズボンや靴は消えない）。脚の間のすき間は、上の背景側からも入れる。
 *     影は床より暗いので、床より暗い色は少しゆるく判定する
 * 床が見つからないときは、いちばん下の帯で脚の幅より外だけを消す（足元の影だけのとき）。
 */
export function removeFloorShadow(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const px = imageData.data;
  const opaque = (x: number, y: number) => px[(y * width + x) * 4 + 3] > 128;

  // 行ごとの人物の左右の端
  const rowLeft = new Int32Array(height).fill(-1);
  const rowRight = new Int32Array(height).fill(-1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!opaque(x, y)) continue;
      if (rowLeft[y] < 0) rowLeft[y] = x;
      rowRight[y] = x;
    }
  }
  const rowWidth = (y: number) => (rowLeft[y] < 0 ? 0 : rowRight[y] - rowLeft[y] + 1);

  // 人物の上端と下端
  let top = -1, bottom = -1;
  for (let y = 0; y < height; y++) if (rowLeft[y] >= 0) { if (top < 0) top = y; bottom = y; }
  if (top < 0 || bottom - top < 20) return canvas;
  const figure = bottom - top;

  // ---- 1. 床の始まりを探す --------------------------------------------------
  // 体の真ん中より下で、それまでのいちばん細い幅（脚）より急に広くなり、そこから人物の下端までずっと広い行。
  // 「下端までずっと」を見るのは、細い首の下で腕のぶん広がる所などを床と間違えないため（腕は足元まで続かない）
  let floorTop = -1;
  let narrowest = Infinity;
  for (let y = Math.round(top + figure * 0.55); y <= bottom - 4; y++) {
    const w = rowWidth(y);
    if (w > 0) narrowest = Math.min(narrowest, w);
    if (!Number.isFinite(narrowest)) continue;
    const wide = (yy: number) => rowWidth(yy) > Math.max(narrowest * 1.8, narrowest + width * 0.12);
    if (!(wide(y) && wide(y + 2) && wide(y + 4))) continue;
    let wideRows = 0;
    for (let yy = y; yy <= bottom; yy++) if (wide(yy)) wideRows++;
    if (wideRows >= (bottom - y + 1) * 0.85) {
      floorTop = y;
      break;
    }
  }

  if (floorTop < 0) {
    clearOutsideLegsAtBottom(px, width, top, bottom, figure, opaque);
    clearSpecks(px, width, height);
    ctx.putImageData(imageData, 0, 0);
    return canvas;
  }

  // ---- 2. 床の高さで、脚の幅より外を消す -----------------------------------
  let legLeft = width, legRight = -1;
  for (let y = Math.max(top, floorTop - 8); y < floorTop; y++) {
    if (rowLeft[y] < 0) continue;
    legLeft = Math.min(legLeft, rowLeft[y]);
    legRight = Math.max(legRight, rowRight[y]);
  }
  if (legRight < 0) return canvas;
  const pad = Math.round((legRight - legLeft) * 0.2) + 6; // 靴のつま先が少し外に出るぶん
  const keepLeft = Math.max(0, legLeft - pad);
  const keepRight = Math.min(width - 1, legRight + pad);

  // 床の色：床の高さで脚の幅より外にある部分のうち、明るいほう半分の平均（影を除く）
  const floorSamples: number[] = [];
  for (let y = floorTop; y <= bottom; y++) {
    for (let x = 0; x < width; x++) {
      if ((x < keepLeft || x > keepRight) && opaque(x, y)) floorSamples.push((y * width + x) * 4);
    }
  }
  const lum = (o: number) => px[o] * 0.3 + px[o + 1] * 0.59 + px[o + 2] * 0.11;
  floorSamples.sort((a, b) => lum(b) - lum(a));
  const bright = floorSamples.slice(0, Math.max(1, Math.floor(floorSamples.length / 2)));
  let fr = 0, fg = 0, fb = 0;
  for (const o of bright) { fr += px[o]; fg += px[o + 1]; fb += px[o + 2]; }
  fr /= bright.length; fg /= bright.length; fb /= bright.length;

  const floorMask = new Uint8Array(width * height); // 1 = 消す（床）
  for (let y = floorTop; y <= bottom; y++) {
    for (let x = 0; x < width; x++) {
      if (x < keepLeft || x > keepRight || !opaque(x, y)) floorMask[y * width + x] = 1;
    }
  }

  // ---- 3. 脚の間・靴のまわりの床を、外側から塗りつぶして消す ----------------
  if (floorSamples.length > 0) {
    const floorTolerance = 60;
    const shadowTolerance = 110;
    const stepTolerance = 22;
    const floorLum = fr * 0.3 + fg * 0.59 + fb * 0.11;
    const diffToFloor = (o: number) => Math.abs(px[o] - fr) + Math.abs(px[o + 1] - fg) + Math.abs(px[o + 2] - fb);
    const isFloorColor = (o: number) => diffToFloor(o) < (lum(o) < floorLum ? shadowTolerance : floorTolerance);
    const diffBetween = (a: number, c: number) =>
      Math.abs(px[a] - px[c]) + Math.abs(px[a + 1] - px[c + 1]) + Math.abs(px[a + 2] - px[c + 2]);
    const queue: number[] = [];
    // 床のすぐ上の行の背景（脚の間のすき間の上など）からも入れる
    for (let x = keepLeft; x <= keepRight; x++) {
      if (floorTop > 0 && !opaque(x, floorTop - 1)) queue.push((floorTop - 1) * width + x);
    }
    for (let y = floorTop; y <= bottom; y++) {
      for (let x = keepLeft; x <= keepRight; x++) if (floorMask[y * width + x]) queue.push(y * width + x);
      if (keepLeft > 0) queue.push(y * width + keepLeft - 1);
      if (keepRight < width - 1) queue.push(y * width + keepRight + 1);
    }
    for (let head = 0; head < queue.length; head++) {
      const idx = queue[head];
      const x = idx % width, y = (idx - x) / width;
      const visit = (n: number, nx: number, ny: number) => {
        if (ny < floorTop || ny > bottom || nx < keepLeft || nx > keepRight || floorMask[n]) return;
        const o = n * 4;
        if (!isFloorColor(o)) return;
        // 背景（透明）から入るときは、となりとの色の差は見ない（背景の色と床の色はもともと違うため）
        const fromBackground = px[idx * 4 + 3] <= 128;
        if (!fromBackground && diffBetween(o, idx * 4) >= stepTolerance) return;
        floorMask[n] = 1;
        queue.push(n);
      };
      if (x > 0) visit(idx - 1, x - 1, y);
      if (x < width - 1) visit(idx + 1, x + 1, y);
      if (y > 0) visit(idx - width, x, y - 1);
      if (y < height - 1) visit(idx + width, x, y + 1);
    }
  }

  for (let i = 0; i < floorMask.length; i++) if (floorMask[i]) px[i * 4 + 3] = 0;
  clearSpecks(px, width, height);
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * 床や影を消したあとに残った、人物から離れた小さなかけら（床の消し残しの線など）を透明にする。
 * かけらが残ると、余白を切り落としたときに範囲が広がって人物が片側に寄って見える。
 */
function clearSpecks(px: Uint8ClampedArray, width: number, height: number) {
  const mask = new Uint8Array(width * height); // 1 = 透明
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3] <= 128 ? 1 : 0;
  const before = mask.slice();
  removeSmallIslands(mask, width, height, Math.round(width * height * 0.002));
  for (let i = 0; i < mask.length; i++) if (mask[i] && !before[i]) px[i * 4 + 3] = 0;
}

/** 床が見つからないとき：いちばん下の帯（足元）で、脚の幅より外にはみ出した影だけを消す */
function clearOutsideLegsAtBottom(
  px: Uint8ClampedArray,
  width: number,
  top: number,
  bottom: number,
  figure: number,
  opaque: (x: number, y: number) => boolean,
) {
  // 脚の幅：体の高さの 70〜85% あたり（すねのあたり。影はまだかからない）
  let left = width, right = -1;
  for (let y = Math.round(top + figure * 0.7); y <= Math.round(top + figure * 0.85); y++) {
    for (let x = 0; x < width; x++) {
      if (!opaque(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  if (right < 0) return;
  const pad = Math.round((right - left) * 0.15) + 4; // 靴のつま先が少し外に出るぶん
  for (let y = Math.round(top + figure * 0.88); y <= bottom; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= left - pad && x <= right + pad) continue;
      px[(y * width + x) * 4 + 3] = 0;
    }
  }
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした"));
    img.src = src;
  });
}

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas を使えません");
  return [canvas, ctx];
}

/**
 * 人物が左右の真ん中に来るように、左右に透明な余白を足す（trimTransparent のあとに使う）。
 * 真ん中は、頭と胴（上から 65% まで）の不透明な部分の重心で決める。
 * 足元の向きや、片側だけに出た腕・かけらで左右の端がずれても、体の軸が真ん中に来る。
 */
export function centerFigure(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext("2d");
  if (!ctx) return source;
  const { width, height } = source;
  const px = ctx.getImageData(0, 0, width, height).data;
  let sum = 0, weight = 0;
  for (let y = 0; y < Math.round(height * 0.65); y++) {
    for (let x = 0; x < width; x++) {
      const a = px[(y * width + x) * 4 + 3];
      if (a > 128) { sum += x * a; weight += a; }
    }
  }
  if (weight === 0) return source;
  const center = sum / weight + 0.5;
  const half = Math.ceil(Math.max(center, width - center));
  if (half * 2 - width < 2) return source; // ほぼ真ん中
  const out = document.createElement("canvas");
  out.width = half * 2;
  out.height = height;
  out.getContext("2d")?.drawImage(source, Math.round(half - center), 0);
  return out;
}

/** 透明なまわりを切り落とす（全身画像の余白を取って、足元を画像の下ぴったりにする） */
export function trimTransparent(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext("2d");
  if (!ctx) return source;
  const { width, height } = source;
  const px = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (px[(y * width + x) * 4 + 3] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return source;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d")?.drawImage(source, minX, minY, w, h, 0, 0, w, h);
  return out;
}
