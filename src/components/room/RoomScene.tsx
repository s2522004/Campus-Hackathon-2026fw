"use client";

/**
 * アバターのお部屋（斜め上から見下ろす 3D）。
 *  - 家具：レベルで増える（roomItems.ts）
 *  - 壁・床の色：進化段階で変わる
 *  - 床の散らかり：今日の残りタスクのぶん
 *  - アバター：部屋の中を歩き回る。AI で作った全身ちびキャラの画像を、紙人形のように立たせる
 *    （全身画像がまだないときは、前からある 3D 人形）。AI で作った画像は壁の絵としても飾る
 * マウスを動かすと部屋が少し回る。
 */
import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { getRoomTheme, getUnlockedItems } from "@/domain/room/roomItems";
import { buildStylizedAvatar } from "@/components/avatar/avatarBuilder";
import { buildClutter, buildPortrait, buildRoomItem, buildRoomShell } from "@/components/room/roomBuilder";
import { loadImage, removeBackground, removeFloorShadow, trimTransparent } from "@/lib/image/removeBackground";

/** 全身画像の高さ（部屋の壁は 2.8） */
const FULL_BODY_HEIGHT = 1.25;

interface RoomSceneProps {
  level: number;
  stage: EvolutionStageDefinition;
  avatarConfig: AvatarConfig;
  /** 床に散らかっている物の数 */
  clutterCount: number;
  /** 壁に飾るアバターの絵（なければ飾らない） */
  portraitUrl: string | null;
  /** 全身画像（なければ 3D 人形） */
  bodyImageUrl?: string | null;
  /** 値が増えるたびにアバターが跳ねて喜ぶ */
  celebrationTrigger?: number;
  heightClassName?: string;
}

/** アバターが歩き回る場所（家具とぶつからない、ラグのまわり） */
const WALK_POINTS: [number, number][] = [
  [0.3, 0.5],
  [-0.4, 1.1],
  [0.9, 1.2],
  [1.1, -0.9],
  [-0.6, -0.2],
];

export function RoomScene({
  level,
  stage,
  avatarConfig,
  clutterCount,
  portraitUrl,
  bodyImageUrl = null,
  celebrationTrigger = 0,
  heightClassName = "h-80 sm:h-96",
}: RoomSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const jumpRef = useRef(0);

  useEffect(() => {
    if (celebrationTrigger > 0) jumpRef.current = 1;
  }, [celebrationTrigger]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const theme = getRoomTheme(stage.id);
    const accent = stage.visualTraits.auraColor;

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 320;
    const scene = new THREE.Scene();

    // 斜め上から見下ろす（遠近感のない正投影で、ミニチュアっぽく）
    // 縦横どちらにも部屋全体（壁の上まで）が入る大きさにする
    const viewSize = 7.0;
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const fitCamera = (w: number, h: number) => {
      const aspect = w / h;
      const size = Math.max(viewSize, 8.2 / aspect);
      camera.left = (-size * aspect) / 2;
      camera.right = (size * aspect) / 2;
      camera.top = size / 2;
      camera.bottom = -size / 2;
      camera.updateProjectionMatrix();
    };
    fitCamera(width, height);
    camera.position.set(8, 7.2, 8);
    camera.lookAt(0, 1.0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // 光：全体のやわらかい光＋窓から差しこむ光
    scene.add(new THREE.HemisphereLight("#ffffff", "#d6c4b0", 1.6));
    const sun = new THREE.DirectionalLight("#fff4e0", 1.6);
    sun.position.set(-4, 7, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -4;
    sun.shadow.camera.right = 4;
    sun.shadow.camera.top = 4;
    sun.shadow.camera.bottom = -4;
    sun.shadow.bias = -0.002;
    scene.add(sun);

    // 部屋全体をまとめて回すグループ
    const room = new THREE.Group();
    scene.add(room);
    room.add(buildRoomShell(theme));
    for (const item of getUnlockedItems(level)) room.add(buildRoomItem(item.id, theme, accent));
    room.add(buildClutter(clutterCount));

    // 壁のアバターの絵
    let portraitTexture: THREE.Texture | null = null;
    if (portraitUrl) {
      portraitTexture = new THREE.TextureLoader().load(portraitUrl);
      portraitTexture.colorSpace = THREE.SRGBColorSpace;
      room.add(buildPortrait(portraitTexture, theme.trim));
    }

    // ---- アバター -----------------------------------------------------------
    const avatar = new THREE.Group();
    const spriteTextures: THREE.Texture[] = [];
    let disposed = false;
    /** 全身画像（向きに合わせて左右反転する） */
    let bodySprite: THREE.Sprite | null = null;

    if (!bodyImageUrl) {
      // 全身画像がまだないとき（作っている途中など）：前からある 3D 人形（台座と光の輪は外して、小さくして置く）
      const rig = buildStylizedAvatar(avatarConfig, stage);
      rig.character.position.y = 1.2; // 足が床につくように
      const doll = new THREE.Group();
      doll.add(rig.character);
      doll.scale.setScalar(0.42);
      avatar.add(doll);
    } else {
      loadImage(bodyImageUrl)
        .then((img) => {
          if (disposed) return;
          const canvas = trimTransparent(removeFloorShadow(removeBackground(img)));
          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          spriteTextures.push(texture);
          bodySprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
          bodySprite.center.set(0.5, 0); // 足元を床に
          bodySprite.scale.set((FULL_BODY_HEIGHT * canvas.width) / canvas.height, FULL_BODY_HEIGHT, 1);
          avatar.add(bodySprite);
        })
        .catch(() => {});
    }
    avatar.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    // 板（スプライト）は影を落とさないので、足元に丸い影を置く
    const footShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.22, 24),
      new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.18, depthWrite: false }),
    );
    footShadow.rotation.x = -Math.PI / 2;
    footShadow.position.y = 0.012;
    room.add(footShadow);
    avatar.position.set(WALK_POINTS[0][0], 0, WALK_POINTS[0][1]);
    room.add(avatar);

    // ---- 操作：ポインターに合わせて部屋を少し回す ---------------------------
    const turn = { current: 0, target: 0 };
    const domEl = renderer.domElement;
    const onPointerMove = (e: PointerEvent) => {
      const rect = domEl.getBoundingClientRect();
      turn.target = (((e.clientX - rect.left) / rect.width) * 2 - 1) * 0.35;
    };
    const onPointerLeave = () => {
      turn.target = 0;
    };
    domEl.addEventListener("pointermove", onPointerMove);
    domEl.addEventListener("pointerleave", onPointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 320;
      fitCamera(w, h);
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // ---- アニメーション：歩く → 止まる → 次の場所へ --------------------------
    const clock = new THREE.Clock();
    let frameId = 0;
    let targetIndex = 1;
    let waitTime = 1.5;
    const target = new THREE.Vector3();

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      turn.current += (turn.target - turn.current) * 0.06;
      room.rotation.y = turn.current;

      let walking = false;
      if (!reduceMotion && jumpRef.current <= 0.001) {
        if (waitTime > 0) {
          waitTime -= delta;
        } else {
          const [tx, tz] = WALK_POINTS[targetIndex];
          target.set(tx, 0, tz);
          const toTarget = target.clone().sub(avatar.position);
          const dist = toTarget.length();
          if (dist < 0.03) {
            targetIndex = (targetIndex + 1 + Math.floor(Math.random() * (WALK_POINTS.length - 1))) % WALK_POINTS.length;
            waitTime = 1.5 + Math.random() * 2.5;
          } else {
            walking = true;
            // C の全身画像は、画面の左へ歩くときに左右反転する（カメラの右方向は x - z）
            if (bodySprite) {
              const screenX = toTarget.x - toTarget.z;
              if (Math.abs(screenX) > 0.01) {
                const map = bodySprite.material.map!;
                map.repeat.x = screenX < 0 ? -1 : 1;
                map.offset.x = screenX < 0 ? 1 : 0;
              }
            }
            avatar.position.add(toTarget.multiplyScalar(Math.min(1, (0.6 * delta) / dist)));
            const facing = Math.atan2(tx - avatar.position.x, tz - avatar.position.z);
            avatar.rotation.y = turnToward(avatar.rotation.y, facing, 0.15);
          }
        }
      }
      if (!walking && jumpRef.current <= 0.001) {
        // 止まっているときは、こちら（カメラ）を向く
        avatar.rotation.y = turnToward(avatar.rotation.y, Math.PI / 4 - turn.current, 0.05);
      }

      // 喜ぶ：その場で2回跳ねる
      let jump = 0;
      if (jumpRef.current > 0.001) {
        jumpRef.current = Math.max(0, jumpRef.current - delta * 0.8);
        jump = Math.abs(Math.sin((1 - jumpRef.current) * Math.PI * 2)) * 0.35;
        avatar.rotation.y = turnToward(avatar.rotation.y, Math.PI / 4 - turn.current, 0.2);
      }
      const bob = walking ? Math.abs(Math.sin(t * 9)) * 0.06 : reduceMotion ? 0 : Math.sin(t * 2) * 0.015;
      avatar.position.y = jump + bob;
      footShadow.position.x = avatar.position.x;
      footShadow.position.z = avatar.position.z;
      footShadow.scale.setScalar(1 - jump * 0.8);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      domEl.removeEventListener("pointermove", onPointerMove);
      domEl.removeEventListener("pointerleave", onPointerLeave);
      disposed = true;
      portraitTexture?.dispose();
      spriteTextures.forEach((t) => t.dispose());
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        materials.forEach((m) => m.dispose());
      });
      renderer.dispose();
    };
  }, [level, stage, avatarConfig, clutterCount, portraitUrl, bodyImageUrl]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClassName} select-none`}
      style={{ touchAction: "pan-y" }}
      title="マウスを動かすと部屋が回ります"
    />
  );
}

/** 向きを target に近づける（遠回りせず、近いほうに回る） */
function turnToward(current: number, target: number, rate: number): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * rate;
}
