/**
 * お部屋の 3D モデルを、箱や円柱などの簡単な形だけで組み立てる（画像・3Dモデルのファイルは使わない）。
 *
 * 座標：床は x・z とも -2.5〜2.5、y が上。奥の壁は z = -2.5、左の壁は x = -2.5。
 * カメラは手前の右上（+x, +y, +z）から見下ろすので、奥と左の壁だけを作る。
 */
import * as THREE from "three";
import type { RoomItemId, RoomTheme } from "@/domain/room/roomItems";

export const ROOM_HALF = 2.5;
const WALL_HEIGHT = 2.8;
const WALL_THICKNESS = 0.12;

function mat(color: string, options: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...options });
}

/** 箱を作って group に足す（x, y, z は箱の底の中心） */
function box(group: THREE.Group, w: number, h: number, d: number, color: string, x: number, y: number, z: number, options?: Partial<THREE.MeshStandardMaterialParameters>) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, options));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function cylinder(group: THREE.Group, rTop: number, rBottom: number, h: number, color: string, x: number, y: number, z: number, options?: Partial<THREE.MeshStandardMaterialParameters>) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, 24), mat(color, options));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------------------
// 部屋（床・壁・窓）
// ---------------------------------------------------------------------------
export function buildRoomShell(theme: RoomTheme): THREE.Group {
  const g = new THREE.Group();
  const size = ROOM_HALF * 2;

  // 床（板の継ぎ目を少し入れて木の床っぽく）
  const floor = box(g, size, 0.12, size, theme.floor, 0, -0.12, 0);
  floor.castShadow = false;
  for (let i = -2; i <= 2; i++) {
    const seam = box(g, size, 0.005, 0.015, "#000000", 0, 0, i * 1.0 + 0.5, { transparent: true, opacity: 0.12 });
    seam.castShadow = false;
  }

  // 奥の壁と左の壁
  box(g, size + WALL_THICKNESS, WALL_HEIGHT, WALL_THICKNESS, theme.wall, -WALL_THICKNESS / 2, -0.12, -ROOM_HALF - WALL_THICKNESS / 2).castShadow = false;
  box(g, WALL_THICKNESS, WALL_HEIGHT, size, theme.wall, -ROOM_HALF - WALL_THICKNESS / 2, -0.12, 0).castShadow = false;
  // 巾木
  box(g, size, 0.12, 0.03, theme.trim, 0, 0, -ROOM_HALF + 0.015);
  box(g, 0.03, 0.12, size, theme.trim, -ROOM_HALF + 0.015, 0, 0);

  // 左の壁の窓（空色のガラス＋枠）
  const windowGroup = new THREE.Group();
  box(windowGroup, 0.04, 1.1, 1.3, theme.trim, 0, 0, 0);
  box(windowGroup, 0.05, 0.98, 1.18, "#bfe3ff", 0.01, 0.06, 0, { emissive: "#bfe3ff", emissiveIntensity: 0.35 });
  box(windowGroup, 0.06, 0.98, 0.03, theme.trim, 0.02, 0.06, 0);
  box(windowGroup, 0.06, 0.03, 1.18, theme.trim, 0.02, 0.53, 0);
  windowGroup.position.set(-ROOM_HALF + 0.02, 1.2, 0.9);
  g.add(windowGroup);

  return g;
}

/** 壁に飾るアバターの絵（AI で作った画像）。テクスチャは呼び出し側で読み込む */
export function buildPortrait(texture: THREE.Texture, trim: string): THREE.Group {
  const g = new THREE.Group();
  box(g, 0.86, 0.86, 0.05, trim, 0, 0, 0);
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.74), new THREE.MeshBasicMaterial({ map: texture }));
  picture.position.set(0, 0.43, 0.03);
  g.add(picture);
  g.position.set(-1.75, 1.35, -ROOM_HALF + 0.03);
  return g;
}

// ---------------------------------------------------------------------------
// 家具
// ---------------------------------------------------------------------------
const BUILDERS: Record<RoomItemId, (theme: RoomTheme, accent: string) => THREE.Group> = {
  bed: () => {
    const g = new THREE.Group();
    box(g, 1.2, 0.3, 2.0, "#a47551", 0, 0, 0); // 台
    box(g, 1.12, 0.18, 1.92, "#f8fafc", 0, 0.3, 0); // マットレス
    box(g, 1.14, 0.08, 1.3, "#93c5fd", 0, 0.46, 0.3); // 布団
    box(g, 0.7, 0.14, 0.38, "#ffffff", 0, 0.48, -0.7); // まくら
    box(g, 1.2, 0.75, 0.08, "#8b5e3c", 0, 0, -1.0); // ヘッドボード
    g.position.set(-1.85, 0, -1.4);
    return g;
  },
  desk: () => {
    const g = new THREE.Group();
    box(g, 1.4, 0.06, 0.66, "#d6b48a", 0, 0.72, 0); // 天板
    for (const [x, z] of [[-0.64, -0.27], [0.64, -0.27], [-0.64, 0.27], [0.64, 0.27]]) box(g, 0.06, 0.72, 0.06, "#8b6b4a", x, 0, z);
    // いす
    box(g, 0.5, 0.06, 0.5, "#475569", 0, 0.44, 0.7);
    box(g, 0.5, 0.55, 0.06, "#475569", 0, 0.5, 0.95);
    cylinder(g, 0.04, 0.04, 0.44, "#334155", 0, 0, 0.7);
    // 机の上のノートとペン立て
    box(g, 0.32, 0.03, 0.24, "#fde68a", -0.35, 0.78, 0.05);
    cylinder(g, 0.05, 0.05, 0.14, "#64748b", 0.5, 0.78, -0.15);
    g.position.set(1.2, 0, -2.05);
    return g;
  },
  rug: (theme) => {
    const g = new THREE.Group();
    const rug = cylinder(g, 1.05, 1.05, 0.02, theme.rug, 0, 0, 0);
    rug.scale.set(1.25, 1, 0.85);
    rug.castShadow = false;
    g.position.set(0.35, 0, 0.45);
    return g;
  },
  plant: () => {
    const g = new THREE.Group();
    cylinder(g, 0.2, 0.15, 0.35, "#c2410c", 0, 0, 0);
    for (const [x, y, z, r] of [[0, 0.6, 0, 0.28], [0.12, 0.8, 0.05, 0.2], [-0.1, 0.78, -0.06, 0.22]]) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat("#16a34a", { flatShading: true }));
      leaf.position.set(x, y, z);
      leaf.castShadow = true;
      g.add(leaf);
    }
    g.position.set(2.15, 0, -2.15);
    return g;
  },
  bookshelf: () => {
    const g = new THREE.Group();
    // 前が開いた棚（背板・側板・天板）
    box(g, 0.9, 1.7, 0.04, "#7c5232", 0, 0, -0.16);
    box(g, 0.05, 1.7, 0.36, "#9a6b45", -0.425, 0, 0);
    box(g, 0.05, 1.7, 0.36, "#9a6b45", 0.425, 0, 0);
    box(g, 0.9, 0.05, 0.36, "#9a6b45", 0, 1.65, 0);
    const bookColors = ["#ef4444", "#3b82f6", "#f59e0b", "#10b981", "#8b5cf6", "#ec4899", "#14b8a6"];
    for (let shelf = 0; shelf < 3; shelf++) {
      const y = 0.08 + shelf * 0.55;
      box(g, 0.82, 0.03, 0.3, "#7c5232", 0, y, 0.02);
      let x = -0.36;
      for (let i = 0; i < 6 && x < 0.34; i++) {
        const w = 0.07 + ((i * 7 + shelf * 3) % 4) * 0.015;
        box(g, w, 0.34 + ((i + shelf) % 3) * 0.04, 0.24, bookColors[(i + shelf * 2) % bookColors.length], x + w / 2, y + 0.03, 0.04);
        x += w + 0.015;
      }
    }
    g.position.set(-0.3, 0, -2.3);
    return g;
  },
  lamp: () => {
    const g = new THREE.Group();
    cylinder(g, 0.16, 0.18, 0.04, "#334155", 0, 0, 0);
    cylinder(g, 0.025, 0.025, 1.2, "#334155", 0, 0.04, 0);
    cylinder(g, 0.13, 0.24, 0.28, "#fef3c7", 0, 1.2, 0, { emissive: "#fde68a", emissiveIntensity: 0.6 });
    const light = new THREE.PointLight("#ffd9a0", 2.2, 3.5);
    light.position.set(0, 1.25, 0);
    g.add(light);
    g.position.set(-2.15, 0, 0.0);
    return g;
  },
  clock: (theme) => {
    const g = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 32), mat("#ffffff"));
    face.rotation.x = Math.PI / 2;
    g.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.03, 8, 32), mat(theme.trim));
    g.add(rim);
    const hour = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.01), mat("#1f2937"));
    hour.position.set(0, 0.05, 0.03);
    g.add(hour);
    const minute = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.01), mat("#1f2937"));
    minute.position.set(0.08, 0, 0.035);
    g.add(minute);
    g.position.set(1.2, 2.05, -ROOM_HALF + 0.06);
    return g;
  },
  pc: () => {
    const g = new THREE.Group();
    box(g, 0.56, 0.36, 0.04, "#1f2937", 0, 0.1, 0);
    box(g, 0.5, 0.3, 0.01, "#60a5fa", 0, 0.13, 0.025, { emissive: "#60a5fa", emissiveIntensity: 0.7 });
    box(g, 0.06, 0.1, 0.06, "#1f2937", 0, 0, 0);
    box(g, 0.2, 0.02, 0.14, "#1f2937", 0, 0, 0.02);
    box(g, 0.42, 0.02, 0.14, "#e2e8f0", 0, 0, 0.25); // キーボード
    g.position.set(1.35, 0.78, -2.2);
    return g;
  },
  beanbag: (_theme, accent) => {
    const g = new THREE.Group();
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), mat(accent));
    bag.scale.set(1, 0.6, 1);
    bag.position.y = 0.25;
    bag.castShadow = true;
    g.add(bag);
    g.position.set(1.7, 0, 1.3);
    return g;
  },
  trophy: () => {
    const g = new THREE.Group();
    box(g, 0.4, 0.5, 0.4, "#e5e7eb", 0, 0, 0); // 台
    const gold = { metalness: 0.8, roughness: 0.25, emissive: "#a16207", emissiveIntensity: 0.25 };
    cylinder(g, 0.1, 0.12, 0.06, "#facc15", 0, 0.5, 0, gold);
    cylinder(g, 0.03, 0.03, 0.14, "#facc15", 0, 0.56, 0, gold);
    cylinder(g, 0.16, 0.08, 0.2, "#facc15", 0, 0.7, 0, gold);
    g.position.set(2.1, 0, -0.6);
    return g;
  },
};

export function buildRoomItem(id: RoomItemId, theme: RoomTheme, accent: string): THREE.Group {
  return BUILDERS[id](theme, accent);
}

// ---------------------------------------------------------------------------
// 散らかった物（今日の残りタスクのぶん）
// ---------------------------------------------------------------------------
const CLUTTER_BUILDERS: (() => THREE.Group)[] = [
  // 脱ぎっぱなしの服
  () => {
    const g = new THREE.Group();
    box(g, 0.5, 0.06, 0.36, "#f472b6", 0, 0, 0).rotation.y = 0.4;
    box(g, 0.36, 0.05, 0.3, "#60a5fa", 0.08, 0.06, 0.05).rotation.y = -0.3;
    g.position.set(-0.6, 0, 1.4);
    return g;
  },
  // 散らばった紙
  () => {
    const g = new THREE.Group();
    for (const [x, z, r] of [[0, 0, 0.3], [0.25, 0.12, -0.5], [-0.15, 0.22, 1.1]]) {
      box(g, 0.24, 0.01, 0.32, "#ffffff", x, 0.01, z).rotation.y = r;
    }
    g.position.set(0.9, 0, -0.6);
    return g;
  },
  // 空き缶とペットボトル
  () => {
    const g = new THREE.Group();
    const can = cylinder(g, 0.06, 0.06, 0.16, "#ef4444", 0, 0, 0);
    can.rotation.z = Math.PI / 2;
    can.position.y = 0.06;
    cylinder(g, 0.06, 0.06, 0.26, "#a5f3fc", 0.2, 0, 0.1, { transparent: true, opacity: 0.7 });
    g.position.set(1.3, 0, 0.3);
    return g;
  },
  // 段ボール
  () => {
    const g = new THREE.Group();
    box(g, 0.5, 0.36, 0.42, "#c8a165", 0, 0, 0).rotation.y = 0.25;
    g.position.set(-1.0, 0, 2.0);
    return g;
  },
  // 靴下とマンガ
  () => {
    const g = new THREE.Group();
    box(g, 0.1, 0.05, 0.28, "#334155", 0, 0, 0).rotation.y = 0.9;
    box(g, 0.22, 0.04, 0.3, "#fbbf24", 0.3, 0, 0.1).rotation.y = -0.2;
    g.position.set(0.2, 0, 2.05);
    return g;
  },
];

export function buildClutter(count: number): THREE.Group {
  const g = new THREE.Group();
  CLUTTER_BUILDERS.slice(0, count).forEach((build) => g.add(build()));
  return g;
}
