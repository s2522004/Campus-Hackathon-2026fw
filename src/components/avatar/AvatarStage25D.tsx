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
 * 全身画像のときは浮かせずに足を地面につけ、呼吸・体重移動・ふとした仕草（跳ねる・首をかしげる・横を見る）で
 * 生きている感じを出す。達成時は回転せず、ためてジャンプして着地する。
 * 生成画像は無地の背景なので、ふちから背景色を塗りつぶして透明にし、人物だけを浮かせる。
 * 予定を詰め込みすぎているとき（tired）は、画像を作り直さずに疲れた様子にする：
 * 顔色を少し青白く暗く・頭の横に汗のしずく・頭の上にどんより線・ゆっくり重い呼吸でうなだれる・オーラと光の粒を弱く。
 *
 * 似せる役は画像、雰囲気づくりは 3D、と役割を分けている。
 */
import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { centerFigure, removeBackground, removeFloorShadow, trimTransparent } from "@/lib/image/removeBackground";
import { elongateFigure } from "@/lib/image/elongateFigure";

interface AvatarStage25DProps {
  /** 表示する画像（data URL） */
  imageUrl: string;
  /**
   * true なら imageUrl は全身画像（お部屋と同じもの）。
   * 人物のまわりの余白を切り落とし、足元を魔法陣にそろえて全体が見えるように立たせる。
   */
  fullBody?: boolean;
  stage: EvolutionStageDefinition;
  /** 値が増えるたびに達成リアクション（ジャンプ＆回転・光の粒がはじける・オーラが光る）を再生 */
  celebrationTrigger?: number;
  heightClassName?: string;
  /** 予定を詰め込みすぎて疲れているか（切り替わるときは、ゆっくり疲れた様子になる・戻る） */
  tired?: boolean;
}

const CARD_SIZE = 2.5;
const CARD_Y = 0.3;
const FLOOR_Y = CARD_Y - CARD_SIZE / 2 - 0.05;
/** 全身画像を立たせるときの高さ（足元が FLOOR_Y、頭が胸から上の画像の上端あたり） */
const FULL_BODY_HEIGHT = 2.75;

export function AvatarStage25D({
  imageUrl,
  fullBody = false,
  stage,
  celebrationTrigger = 0,
  heightClassName = "h-80 sm:h-96",
  tired = false,
}: AvatarStage25DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const celebrateRef = useRef(0);
  /** 疲れ具合の目標値（0 = 元気、1 = 疲れている）。シーンを作り直さずに切り替える */
  const tiredRef = useRef(tired ? 1 : 0);
  useEffect(() => {
    tiredRef.current = tired ? 1 : 0;
  }, [tired]);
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
    // 全身のときは背が高いので、少し上を見て足元の魔法陣を画面の下のほうに寄せる
    const lookY = fullBody ? 0.5 : 0.1;
    camera.position.set(0, lookY + 0.25, 5.2);
    camera.lookAt(0, lookY, 0);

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
    /** 全身画像の大きさ（画像の縦横比が分かってから決まる） */
    const bodyScale = { x: 1, y: 1 };
    loadImage(imageUrl)
      .then((img) => {
        if (disposed) return;
        if (fullBody) {
          // お部屋と同じ処理：背景・足元の影・余白を取り除き、人物だけの大きさにする
          // さらに、お部屋用のちびキャラ（約2.5頭身）を頭身の高い体つきに伸ばす（画像は作り直さない）
          // 伸ばす前に、体の軸が左右の真ん中（魔法陣の中心）に来るようにそろえる
          // （伸ばす処理は画像の真ん中を基準に細くするので、ずれたままだと頭と胴が左右にずれる）
          const canvas = elongateFigure(centerFigure(trimTransparent(removeFloorShadow(removeBackground(img)))));
          const h = FULL_BODY_HEIGHT;
          const w = (h * canvas.width) / Math.max(1, canvas.height);
          bodyScale.x = w / CARD_SIZE;
          bodyScale.y = h / CARD_SIZE;
          card.scale.set(bodyScale.x, bodyScale.y, 1);
          imageTexture.image = canvas;
        } else {
          imageTexture.image = removeBackground(img);
        }
        imageTexture.needsUpdate = true;
      })
      .catch(() => {
        /* 読み込めなければ何も表示しない（周囲の演出は出る） */
      });
    const cardMaterial = new THREE.ShaderMaterial({
      // 全身画像は人物の形で切り抜いてあるので、ふちのぼかし（角丸の枠）は使わない
      uniforms: {
        map: { value: imageTexture },
        feather: { value: 0.16 },
        useFrame: { value: fullBody ? 0 : 1 },
        tired: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      // 角丸の四角でふちを透明にぼかし、生成画像の背景を周囲になじませる
      // 疲れているときは、色を少し抜いて青白く・少し暗くする（顔色が悪い感じ）
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform float feather;
        uniform float useFrame;
        uniform float tired;
        varying vec2 vUv;
        void main() {
          vec4 color = texture2D(map, vUv);
          float gray = dot(color.rgb, vec3(0.299, 0.587, 0.114));
          vec3 pale = vec3(gray) * vec3(0.86, 0.93, 1.06);
          color.rgb = mix(color.rgb, pale, 0.35 * tired) * (1.0 - 0.1 * tired);
          if (useFrame < 0.5) {
            if (color.a < 0.01) discard;
            gl_FragColor = color;
            return;
          }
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
    const cardGeometry = new THREE.PlaneGeometry(CARD_SIZE, CARD_SIZE);
    // 全身画像は足元を原点にする：呼吸・体重移動・着地のつぶれが「足を地面につけたまま」になる
    if (fullBody) cardGeometry.translate(0, CARD_SIZE / 2, 0);
    const card = new THREE.Mesh(cardGeometry, cardMaterial);
    card.position.y = fullBody ? FLOOR_Y : CARD_Y;
    stageGroup.add(card);

    // ---- 疲れたときの汗のしずくと、どんより線（ふだんは見えない） --------------
    // うなだれて画像の上の方が手前に傾いても隠れないよう、いつも画像より手前に描く
    const sweat = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: createSweatTexture(), transparent: true, opacity: 0, depthWrite: false, depthTest: false }),
    );
    sweat.renderOrder = 10;
    sweat.scale.set(0.15, 0.2, 1);
    stageGroup.add(sweat);
    const gloom = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: createGloomTexture(), transparent: true, opacity: 0, depthWrite: false, depthTest: false }),
    );
    gloom.renderOrder = 10;
    stageGroup.add(gloom);
    const sweatMaterial = sweat.material;
    const gloomMaterial = gloom.material;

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
    // 全身のときは足元の丸い影を出さない（魔法陣の上に灰色のかたまりが見えるため）
    shadow.visible = !fullBody;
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
    /**
     * 全身のときの「ふとした仕草」。数秒おきに1つ選んで再生する。
     *  hop  : うれしそうに小さく跳ねる
     *  lean : 首をかしげるように体を少し傾ける
     *  look : 体を少しひねって横を見る
     */
    type Gesture = "hop" | "lean" | "look";
    let gesture: { kind: Gesture; start: number; dir: number } | null = null;
    let nextGestureAt = 3 + Math.random() * 3;
    /** 今の疲れ具合（0〜1）。tiredRef に向かってゆっくり近づく */
    let tiredAmount = tiredRef.current;
    /** 呼吸の進み具合。疲れると呼吸がゆっくりになるので、時刻ではなく進んだ量で持つ */
    let breathPhase = 0;

    /** 全身の姿勢（足元が原点）。呼吸・体重移動・仕草・達成時のジャンプを重ねる */
    const animateBody = (t: number, motion: number, tiredness: number) => {
      // 呼吸：約3秒で1回。吸うと少し縦に伸び、横は少し細くなる（疲れていると、ゆっくり深いため息のよう）
      const breath = Math.sin(breathPhase) * motion;
      let sx = 1 - breath * 0.007 * (1 + tiredness * 0.6);
      let sy = 1 + breath * 0.014 * (1 + tiredness * 0.6);
      // 疲れているときは少し背が縮んでうなだれる
      sy *= 1 - 0.03 * tiredness;
      sx *= 1 + 0.012 * tiredness;
      // 体重移動：ゆっくり左右に重心が動く（疲れていると動きが小さい）
      let lean = (Math.sin(t * 0.55) * 0.018 + Math.sin(t * 1.3) * 0.006) * motion * (1 - 0.5 * tiredness);
      let turn = Math.sin(t * 0.37) * 0.06 * motion * (1 - 0.5 * tiredness);
      let lift = 0;

      // ふとした仕草（疲れているときは、元気な仕草をしない）
      if (motion && !gesture && tiredness < 0.5 && celebrateRef.current <= 0.001 && t >= nextGestureAt) {
        const kinds: Gesture[] = ["hop", "lean", "look"];
        gesture = { kind: kinds[Math.floor(Math.random() * kinds.length)], start: t, dir: Math.random() < 0.5 ? -1 : 1 };
      }
      if (gesture) {
        const duration = gesture.kind === "hop" ? 0.9 : 1.8;
        const p = (t - gesture.start) / duration;
        if (p >= 1 || celebrateRef.current > 0.001) {
          gesture = null;
          nextGestureAt = t + 4 + Math.random() * 5;
        } else if (gesture.kind === "hop") {
          // 2回ちょこんと跳ねる（しゃがむ → 伸びる → 着地でつぶれる）
          const q = (p * 2) % 1;
          const air = q > 0.25 && q < 0.75 ? Math.sin(((q - 0.25) / 0.5) * Math.PI) : 0;
          const squash = q <= 0.25 ? Math.sin((q / 0.25) * Math.PI) : q >= 0.75 ? Math.sin(((q - 0.75) / 0.25) * Math.PI) : 0;
          lift += air * 0.12;
          sy *= 1 + air * 0.04 - squash * 0.06;
          sx *= 1 - air * 0.02 + squash * 0.04;
        } else {
          // 傾けて少し止まり、戻す
          const k = Math.sin(Math.min(1, p * 1.6) * Math.PI * 0.5) * (1 - smoothstep(0.65, 1, p));
          if (gesture.kind === "lean") lean += gesture.dir * 0.07 * k;
          else turn += gesture.dir * 0.32 * k;
        }
      }

      // 達成リアクション：ためて → 大きくジャンプ（体が伸びる）→ 着地でつぶれる → うれしくて左右にゆれる
      if (celebrateRef.current > 0.001) {
        const p = 1 - celebrateRef.current;
        if (p < 0.15) {
          const k = Math.sin((p / 0.15) * Math.PI * 0.5);
          sy *= 1 - 0.1 * k;
          sx *= 1 + 0.06 * k;
        } else if (p < 0.65) {
          const q = (p - 0.15) / 0.5;
          lift += Math.sin(q * Math.PI) * 0.45;
          const stretch = Math.sin(q * Math.PI) * (1 - q);
          sy *= 1 + 0.08 * stretch;
          sx *= 1 - 0.04 * stretch;
        } else {
          const q = (p - 0.65) / 0.35;
          const land = Math.max(0, 1 - q * 3);
          sy *= 1 - 0.08 * Math.sin(land * Math.PI);
          sx *= 1 + 0.05 * Math.sin(land * Math.PI);
          lean += Math.sin(q * Math.PI * 4) * 0.07 * (1 - q);
        }
      }
      return { sx, sy, lean, turn, lift };
    };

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

      // 疲れ具合をゆっくり変える。達成したときのジャンプの間は元気になる
      tiredAmount += (tiredRef.current - tiredAmount) * Math.min(1, delta * 1.5);
      const tiredness = tiredAmount * (1 - flash);
      breathPhase += delta * (2.1 - 0.9 * tiredness) * motion;
      cardMaterial.uniforms.tired.value = tiredness;

      tilt.x += (tilt.targetX - tilt.x) * 0.08;
      tilt.y += (tilt.targetY - tilt.y) * 0.08;
      // 全身は足を地面につけて立っているので、前後には傾けない
      stageGroup.rotation.x = fullBody ? 0 : tilt.x;
      stageGroup.rotation.y = tilt.y + Math.sin(t * 0.6) * 0.08 * motion;

      // 胸から上の画像は、疲れていると浮き方が小さく、下がり気味になる
      const float = fullBody ? 0 : Math.sin(t * 1.6) * 0.06 * motion * (1 - 0.6 * tiredness) - 0.08 * tiredness;
      // 頭のあたりの位置（汗としずくとどんより線を置く場所。画像の中の顔の位置のおおよそ）
      let headX = 0;
      let headTop = CARD_Y + 1.0;
      let headWidth = 1.2;
      let headHeight = 1.0;
      if (fullBody) {
        const pose = animateBody(t, motion, tiredness);
        card.position.y = FLOOR_Y + pose.lift;
        card.scale.set(bodyScale.x * pose.sx, bodyScale.y * pose.sy, 1);
        card.rotation.z = pose.lean;
        card.rotation.y = pose.turn;
        // 疲れているときは上半身が少し前に倒れる（うなだれる）
        card.rotation.x = 0.1 * tiredness;
        const s = 1 - Math.min(0.5, pose.lift * 0.9);
        shadow.scale.set(s, 0.55 * s, 1);
        const figureHeight = CARD_SIZE * bodyScale.y * pose.sy;
        const figureWidth = CARD_SIZE * bodyScale.x * pose.sx;
        headTop = card.position.y + figureHeight * 0.98;
        headX = -Math.sin(pose.lean) * figureHeight * 0.85;
        headWidth = figureWidth * 0.8;
        headHeight = figureHeight * 0.24;
      } else {
        card.position.y = CARD_Y + float + jump;
        card.rotation.y = spin;
        card.rotation.x = 0.12 * tiredness;
        shadow.scale.set(1 - float - jump * 0.4, 0.55 * (1 - float - jump * 0.4), 1);
        headTop = card.position.y + 1.0;
      }

      // 汗のしずく：頭の右横からゆっくり流れ落ちて消える（約2.4秒ごと）
      const drip = ((t % 2.4) + 2.4) % 2.4 / 2.4;
      sweat.position.set(headX + headWidth * 0.48, headTop - headHeight * 0.35 - drip * headHeight * 0.3, 0.2);
      sweatMaterial.opacity = tiredness * Math.sin(drip * Math.PI) * (motion ? 1 : 0.8);
      // どんより線：頭の上半分に重ねて、ゆっくり濃くなったり薄くなったりする
      gloom.position.set(headX - headWidth * 0.05, headTop - headHeight * 0.32, 0.15);
      gloom.scale.set(headWidth * 0.62, headHeight * 0.72, 1);
      gloomMaterial.opacity = tiredness * (0.7 + Math.sin(t * 1.8) * 0.15 * motion);

      const pulse = 1 + Math.sin(t * 2.2) * 0.05 * (0.5 + intensity) + flash * 0.25;
      aura.scale.set(pulse, pulse, 1);
      auraMaterial.opacity = Math.min(1, auraBaseOpacity * (1 - 0.45 * tiredness) + flash * 0.5);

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
          positions[i * 3 + 1] += speeds[i] * delta * (1 - 0.6 * tiredness);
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
  }, [imageUrl, fullBody, stage]);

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

function resetParticle(positions: Float32Array, speeds: Float32Array, i: number, randomHeight: boolean) {
  const angle = Math.random() * Math.PI * 2;
  const radius = 0.4 + Math.random() * 1.1;
  positions[i * 3] = Math.cos(angle) * radius;
  positions[i * 3 + 1] = randomHeight ? FLOOR_Y + Math.random() * (CARD_SIZE + 0.4) : FLOOR_Y;
  positions[i * 3 + 2] = Math.sin(angle) * radius * 0.6;
  speeds[i] = 0.25 + Math.random() * 0.45;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const k = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return k * k * (3 - 2 * k);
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

/** 汗のしずく（水色のしずく形・白いハイライト） */
function createSweatTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.moveTo(48, 8);
  ctx.bezierCurveTo(60, 40, 84, 62, 84, 86);
  ctx.arc(48, 86, 36, 0, Math.PI, false);
  ctx.bezierCurveTo(12, 62, 36, 40, 48, 8);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 8, 0, 122);
  g.addColorStop(0, "#e0f2fe");
  g.addColorStop(1, "#7cc4f5");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#3b8fd9";
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.ellipse(34, 84, 7, 12, -0.3, 0, Math.PI * 2);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

/** どんより線（漫画で落ち込んだときに顔にかかる縦線。上が濃く、下へ消える） */
function createGloomTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const lengths = [70, 104, 86, 120, 92, 112, 78, 98, 66];
  lengths.forEach((length, i) => {
    const x = 20 + i * 27;
    const g = ctx.createLinearGradient(0, 0, 0, length);
    g.addColorStop(0, "rgba(76,70,160,0.95)");
    g.addColorStop(1, "rgba(76,70,160,0)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, 4);
    ctx.lineTo(x, length);
    ctx.stroke();
  });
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
