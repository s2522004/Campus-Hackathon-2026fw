"use client";

/**
 * 2.5D アバター表示（試作）。
 * AI 生成画像（2D）を 3D 空間に板として立たせ、まわりの演出を 3D で付ける。
 *  - 背後のオーラ（段階の auraColor / auraIntensity）
 *  - 足元の魔法陣と影
 *  - 立ちのぼる光の粒子
 *  - 光の玉（hasFloatingOrbs）：画像の前後を回るので奥行きが出る
 *  - 後光（hasCrownOrHalo）：画像の背後で回る光の筋
 * マウス（スマホはドラッグ）に合わせて画像が少し傾く。
 * 生成画像は無地の背景なので、ふちから背景色を塗りつぶして透明にし、人物だけを浮かせる。
 *
 * 似せる役は画像、雰囲気づくりは 3D、と役割を分けている。
 */
import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";

interface AvatarStage25DProps {
  /** 表示する画像（data URL） */
  imageUrl: string;
  stage: EvolutionStageDefinition;
  /** 値が増えるたびに達成リアクション（ジャンプ＆回転・光の粒がはじける・オーラが光る）を再生 */
  celebrationTrigger?: number;
  heightClassName?: string;
}

const CARD_SIZE = 2.5;
const CARD_Y = 0.3;
const FLOOR_Y = CARD_Y - CARD_SIZE / 2 - 0.05;

export function AvatarStage25D({
  imageUrl,
  stage,
  celebrationTrigger = 0,
  heightClassName = "h-80 sm:h-96",
}: AvatarStage25DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const celebrateRef = useRef(0);
  /** true になったら次のフレームで光の粒をはじけさせる */
  const burstPendingRef = useRef(false);

  useEffect(() => {
    if (celebrationTrigger > 0) {
      celebrateRef.current = 1;
      burstPendingRef.current = true;
    }
  }, [celebrationTrigger]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const traits = stage.visualTraits;
    const auraColor = new THREE.Color(traits.auraColor);
    const intensity = traits.auraIntensity;

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 320;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 5.2);
    camera.lookAt(0, 0.1, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // 画像まわりをまとめて傾けるグループ
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    // ---- 背後のオーラ ------------------------------------------------------
    const auraTexture = createRadialTexture([
      [0, "rgba(255,255,255,1)"],
      [0.45, "rgba(255,255,255,0.45)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    const aura = new THREE.Mesh(
      new THREE.PlaneGeometry(CARD_SIZE * 2.1, CARD_SIZE * 2.1),
      new THREE.MeshBasicMaterial({
        map: auraTexture,
        color: auraColor,
        transparent: true,
        opacity: 0.35 + intensity * 0.45,
        depthWrite: false,
      }),
    );
    aura.position.set(0, CARD_Y, -0.6);
    stageGroup.add(aura);
    const auraMaterial = aura.material as THREE.MeshBasicMaterial;
    const auraBaseOpacity = auraMaterial.opacity;

    // ---- 後光（最終段階） ---------------------------------------------------
    let rays: THREE.Mesh | null = null;
    if (traits.hasCrownOrHalo) {
      rays = new THREE.Mesh(
        new THREE.PlaneGeometry(CARD_SIZE * 2.3, CARD_SIZE * 2.3),
        new THREE.MeshBasicMaterial({
          map: createRaysTexture(),
          color: auraColor,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        }),
      );
      rays.position.set(0, CARD_Y, -0.5);
      stageGroup.add(rays);
    }

    // ---- 画像（ふちをぼかした板） -------------------------------------------
    const imageTexture = new THREE.Texture();
    imageTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    let disposed = false;
    loadImage(imageUrl)
      .then((img) => {
        if (disposed) return;
        imageTexture.image = removeBackground(img);
        imageTexture.needsUpdate = true;
      })
      .catch(() => {
        /* 読み込めなければ何も表示しない（周囲の演出は出る） */
      });
    const cardMaterial = new THREE.ShaderMaterial({
      uniforms: { map: { value: imageTexture }, feather: { value: 0.16 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      // 角丸の四角でふちを透明にぼかし、生成画像の背景を周囲になじませる
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform float feather;
        varying vec2 vUv;
        void main() {
          vec4 color = texture2D(map, vUv);
          vec2 d = abs(vUv - 0.5) * 2.0;
          float r = 0.22;
          vec2 q = d - (1.0 - r);
          float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
          float alpha = 1.0 - smoothstep(-feather, 0.0, dist);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(color.rgb, color.a * alpha);
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const card = new THREE.Mesh(new THREE.PlaneGeometry(CARD_SIZE, CARD_SIZE), cardMaterial);
    card.position.y = CARD_Y;
    stageGroup.add(card);

    // ---- 足元の影と魔法陣 ---------------------------------------------------
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 1.8),
      new THREE.MeshBasicMaterial({
        map: createRadialTexture([
          [0, "rgba(15,23,42,0.35)"],
          [1, "rgba(15,23,42,0)"],
        ]),
        transparent: true,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(1, 0.55, 1);
    shadow.position.y = FLOOR_Y + 0.01;
    scene.add(shadow);

    const magicCircle = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 2.8),
      new THREE.MeshBasicMaterial({
        map: createMagicCircleTexture(),
        color: auraColor,
        transparent: true,
        opacity: 0.45 + intensity * 0.45,
        depthWrite: false,
      }),
    );
    magicCircle.rotation.x = -Math.PI / 2;
    magicCircle.position.y = FLOOR_Y;
    scene.add(magicCircle);

    // ---- 立ちのぼる光の粒子 -------------------------------------------------
    const particleCount = Math.round(18 + intensity * 50);
    const positions = new Float32Array(particleCount * 3);
    const speeds = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      resetParticle(positions, speeds, i, true);
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(
      particleGeometry,
      new THREE.PointsMaterial({
        map: createRadialTexture([
          [0, "rgba(255,255,255,1)"],
          [0.4, "rgba(255,255,255,0.8)"],
          [1, "rgba(255,255,255,0)"],
        ]),
        color: auraColor,
        size: 0.13,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    scene.add(particles);

    // ---- 達成時にはじける光の粒（ふだんは見えない） --------------------------
    const burstCount = 40;
    const burstPositions = new Float32Array(burstCount * 3);
    const burstVelocities = new Float32Array(burstCount * 3);
    const burstGeometry = new THREE.BufferGeometry();
    burstGeometry.setAttribute("position", new THREE.BufferAttribute(burstPositions, 3));
    const burstMaterial = new THREE.PointsMaterial({
      map: createRadialTexture([
        [0, "rgba(255,255,255,1)"],
        [0.35, "rgba(255,240,180,0.9)"],
        [1, "rgba(255,255,255,0)"],
      ]),
      color: auraColor.clone().lerp(new THREE.Color("#fde68a"), 0.6),
      size: 0.2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    stageGroup.add(new THREE.Points(burstGeometry, burstMaterial));
    let burstLife = 0;
    const startBurst = () => {
      for (let i = 0; i < burstCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.6 + Math.random() * 1.6;
        burstPositions[i * 3] = 0;
        burstPositions[i * 3 + 1] = CARD_Y + 0.2;
        burstPositions[i * 3 + 2] = 0.3;
        burstVelocities[i * 3] = Math.cos(angle) * speed;
        burstVelocities[i * 3 + 1] = Math.sin(angle) * speed + 0.8;
        burstVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
      }
      burstLife = 1;
    };

    // ---- 光の玉（画像の前後を回る） -----------------------------------------
    const orbs: THREE.Group[] = [];
    if (traits.hasFloatingOrbs) {
      const glowTexture = createRadialTexture([
        [0, "rgba(255,255,255,0.9)"],
        [1, "rgba(255,255,255,0)"],
      ]);
      for (let i = 0; i < 4; i++) {
        const orb = new THREE.Group();
        orb.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.07, 16, 16),
            new THREE.MeshBasicMaterial({ color: auraColor.clone().lerp(new THREE.Color("#ffffff"), 0.5) }),
          ),
        );
        const glow = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: glowTexture, color: auraColor, transparent: true, depthWrite: false }),
        );
        glow.scale.setScalar(0.45);
        orb.add(glow);
        stageGroup.add(orb);
        orbs.push(orb);
      }
    }

    // ---- 操作：ポインターに合わせて傾ける -----------------------------------
    const tilt = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const domEl = renderer.domElement;
    const onPointerMove = (e: PointerEvent) => {
      const rect = domEl.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      tilt.targetY = nx * 0.45;
      tilt.targetX = ny * 0.2;
    };
    const onPointerLeave = () => {
      tilt.targetX = 0;
      tilt.targetY = 0;
    };
    domEl.addEventListener("pointermove", onPointerMove);
    domEl.addEventListener("pointerleave", onPointerLeave);
    domEl.addEventListener("pointerup", onPointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // ---- アニメーション -----------------------------------------------------
    const clock = new THREE.Clock();
    let frameId = 0;
    let spin = 0;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const t = reduceMotion ? 0 : clock.elapsedTime;
      const motion = reduceMotion ? 0 : 1;

      if (burstPendingRef.current) {
        burstPendingRef.current = false;
        startBurst();
      }

      // 達成リアクション：跳ねて1回転
      let jump = 0;
      let flash = 0;
      if (celebrateRef.current > 0.001) {
        celebrateRef.current = Math.max(0, celebrateRef.current - delta * 0.9);
        const p = 1 - celebrateRef.current;
        jump = Math.sin(p * Math.PI) * 0.5;
        flash = Math.sin(p * Math.PI);
        spin = easeInOut(p) * Math.PI * 2;
      } else {
        spin = 0;
      }

      tilt.x += (tilt.targetX - tilt.x) * 0.08;
      tilt.y += (tilt.targetY - tilt.y) * 0.08;
      stageGroup.rotation.x = tilt.x;
      stageGroup.rotation.y = tilt.y + Math.sin(t * 0.6) * 0.08 * motion;

      const float = Math.sin(t * 1.6) * 0.06 * motion;
      card.position.y = CARD_Y + float + jump;
      card.rotation.y = spin;
      shadow.scale.set(1 - float - jump * 0.4, 0.55 * (1 - float - jump * 0.4), 1);

      const pulse = 1 + Math.sin(t * 2.2) * 0.05 * (0.5 + intensity) + flash * 0.25;
      aura.scale.set(pulse, pulse, 1);
      auraMaterial.opacity = Math.min(1, auraBaseOpacity + flash * 0.5);

      // はじけた光の粒：外へ飛んで、少し落ちながら消える
      if (burstLife > 0) {
        burstLife = Math.max(0, burstLife - delta * 0.8);
        for (let i = 0; i < burstCount; i++) {
          burstVelocities[i * 3 + 1] -= 2.2 * delta;
          for (let k = 0; k < 3; k++) {
            burstVelocities[i * 3 + k] *= 0.97;
            burstPositions[i * 3 + k] += burstVelocities[i * 3 + k] * delta;
          }
        }
        burstGeometry.attributes.position.needsUpdate = true;
        burstMaterial.opacity = Math.min(1, burstLife * 1.5);
      }
      aura.position.y = CARD_Y + float;
      if (rays) {
        rays.rotation.z = t * 0.15;
        rays.position.y = CARD_Y + float;
      }
      magicCircle.rotation.z = t * 0.25;

      if (motion) {
        for (let i = 0; i < particleCount; i++) {
          positions[i * 3 + 1] += speeds[i] * delta;
          positions[i * 3] += Math.sin(t * 1.5 + i) * 0.002;
          if (positions[i * 3 + 1] > CARD_Y + CARD_SIZE / 2 + 0.4) resetParticle(positions, speeds, i, false);
        }
        particleGeometry.attributes.position.needsUpdate = true;
      }

      orbs.forEach((orb, i) => {
        const angle = t * 0.9 + (i / orbs.length) * Math.PI * 2;
        orb.position.set(Math.cos(angle) * 1.55, CARD_Y + Math.sin(t * 1.3 + i * 1.7) * 0.55, Math.sin(angle) * 0.9);
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      domEl.removeEventListener("pointermove", onPointerMove);
      domEl.removeEventListener("pointerleave", onPointerLeave);
      domEl.removeEventListener("pointerup", onPointerLeave);
      disposeScene(scene);
      renderer.dispose();
    };
  }, [imageUrl, stage]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClassName} select-none`}
      style={{ touchAction: "pan-y" }}
      title="マウスを動かすとアバターが傾きます"
    />
  );
}

// ---------------------------------------------------------------------------
// ヘルパー
// ---------------------------------------------------------------------------

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * 画像のふちとつながっている背景色の部分を透明にする（塗りつぶし）。
 * 人物とつながっていない背景だけを消すので、背景と似た色の肌や服が欠けにくい。
 */
function removeBackground(img: HTMLImageElement): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);
  ctx.drawImage(img, 0, 0, size, size);
  const imageData = ctx.getImageData(0, 0, size, size);
  const px = imageData.data;

  // 背景色＝上のふちと、左右のふちの上半分の平均
  // （上半身の構図では体が下のふちにかかるので、下側は使わない）
  let r = 0, g = 0, b = 0, n = 0;
  const addSample = (x: number, y: number) => {
    const o = (y * size + x) * 4;
    r += px[o]; g += px[o + 1]; b += px[o + 2]; n++;
  };
  for (let i = 0; i < size; i++) addSample(i, 0);
  for (let i = 0; i < size / 2; i++) {
    addSample(0, i);
    addSample(size - 1, i);
  }
  r /= n; g /= n; b /= n;
  const tolerance = 42;
  const isBackground = (o: number) =>
    Math.abs(px[o] - r) + Math.abs(px[o + 1] - g) + Math.abs(px[o + 2] - b) < tolerance * 1.8;

  // ふちから幅優先で塗りつぶし
  const mask = new Uint8Array(size * size); // 1 = 背景
  const queue = new Int32Array(size * size);
  let head = 0, tail = 0;
  const push = (x: number, y: number) => {
    const idx = y * size + x;
    if (mask[idx] || !isBackground(idx * 4)) return;
    mask[idx] = 1;
    queue[tail++] = idx;
  };
  // 塗りつぶしの出発点も、背景色を測った所（上のふち・左右のふちの上半分）だけにする。
  // 下のふちは服なので、出発点にすると白いシャツや明るい服が背景と間違われて透けてしまう。
  // 体の横の背景（左右の下のほう）は、上からつながっているのでそのまま消える。
  for (let i = 0; i < size; i++) push(i, 0);
  for (let i = 0; i < size / 2; i++) {
    push(0, i);
    push(size - 1, i);
  }
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % size, y = (idx - x) / size;
    if (x > 0) push(x - 1, y);
    if (x < size - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < size - 1) push(x, y + 1);
  }

  // 背景の割合が少なすぎる（＝背景が無地でない）ときは元の画像のまま
  if (tail < size * size * 0.15) return canvas;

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

function resetParticle(positions: Float32Array, speeds: Float32Array, i: number, randomHeight: boolean) {
  const angle = Math.random() * Math.PI * 2;
  const radius = 0.4 + Math.random() * 1.1;
  positions[i * 3] = Math.cos(angle) * radius;
  positions[i * 3 + 1] = randomHeight ? FLOOR_Y + Math.random() * (CARD_SIZE + 0.4) : FLOOR_Y;
  positions[i * 3 + 2] = Math.sin(angle) * radius * 0.6;
  speeds[i] = 0.25 + Math.random() * 0.45;
}

function easeInOut(x: number) {
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function createCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return [canvas, canvas.getContext("2d")!];
}

/** 中心から外へ広がるグラデーション（白基調。色はマテリアル側で付ける） */
function createRadialTexture(stops: [number, string][]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([offset, color]) => g.addColorStop(offset, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/** 後光の光の筋 */
function createRaysTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512);
  const c = 256;
  const rayCount = 14;
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * Math.PI * 2;
    const g = ctx.createRadialGradient(c, c, 40, c, c, c);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, c, a - 0.07, a + 0.07);
    ctx.closePath();
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

/** 足元の魔法陣（二重円・目盛り・星形） */
function createMagicCircleTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512);
  const c = 256;
  ctx.strokeStyle = "rgba(255,255,255,1)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, c, 240, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c, c, 205, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c, c, 120, 0, Math.PI * 2);
  ctx.stroke();
  // 目盛り
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const inner = i % 4 === 0 ? 208 : 218;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
    ctx.lineTo(c + Math.cos(a) * 236, c + Math.sin(a) * 236);
    ctx.stroke();
  }
  // 六芒星
  ctx.lineWidth = 3;
  for (let k = 0; k < 2; k++) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * Math.PI * 2 + (k * Math.PI) / 3 - Math.PI / 2;
      const x = c + Math.cos(a) * 200;
      const y = c + Math.sin(a) * 200;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return new THREE.CanvasTexture(canvas);
}

function disposeScene(scene: THREE.Scene) {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    materials.forEach((m) => {
      Object.values(m).forEach((v) => {
        if (v instanceof THREE.Texture) v.dispose();
      });
      if (m instanceof THREE.ShaderMaterial) {
        Object.values(m.uniforms).forEach((u) => u.value instanceof THREE.Texture && u.value.dispose());
      }
      m.dispose();
    });
  });
}
