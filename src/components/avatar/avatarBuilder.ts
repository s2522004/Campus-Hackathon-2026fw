import * as THREE from "three";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";

export interface BuiltAvatarRig {
  root: THREE.Group;
  character: THREE.Group;
  orbsGroup: THREE.Group | null;
  auraRing: THREE.Mesh;
}

/**
 * AvatarConfig と進化段階(EvolutionStageDefinition)から Three.js 3Dキャラクターを構築する。
 * 将来 GLB/VRM モデルローダーへ切り替える場合も、このモジュールを差し替えるだけで対応できる。
 */
export function buildStylizedAvatar(
  config: AvatarConfig,
  stage: EvolutionStageDefinition
): BuiltAvatarRig {
  const root = new THREE.Group();
  const character = new THREE.Group();
  const { visualTraits } = stage;

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.skinColor),
    roughness: 0.65,
  });
  const outfitMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.outfitColor),
    roughness: 0.55,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.hairColor),
    roughness: 0.6,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.eyeColor),
    roughness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(visualTraits.auraColor),
    emissive: new THREE.Color(visualTraits.auraColor),
    emissiveIntensity: 0.35 + visualTraits.auraIntensity * 0.4,
    roughness: 0.3,
    metalness: 0.4,
  });

  // 足元の台座リング（進化段階に応じて輝く）
  const pedestalGeo = new THREE.CylinderGeometry(1.05, 1.15, 0.14, 32);
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.4,
    metalness: 0.3,
  });
  const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
  pedestal.position.y = -1.35;
  pedestal.receiveShadow = true;
  root.add(pedestal);

  const auraRingGeo = new THREE.TorusGeometry(1.1, 0.045, 16, 48);
  const auraRingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(visualTraits.auraColor),
    emissive: new THREE.Color(visualTraits.auraColor),
    emissiveIntensity: 0.6 + visualTraits.auraIntensity * 1.1,
  });
  const auraRing = new THREE.Mesh(auraRingGeo, auraRingMat);
  auraRing.rotation.x = Math.PI / 2;
  auraRing.position.y = -1.26;
  root.add(auraRing);

  // 脚
  const legGeo = new THREE.CapsuleGeometry(0.15, 0.42, 8, 12);
  const pantsMat = new THREE.MeshStandardMaterial({
    color: "#334155",
    roughness: 0.75,
  });
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.22, -0.82, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.22, -0.82, 0);
  character.add(leftLeg, rightLeg);

  // 胴体
  const torsoGeo = new THREE.CapsuleGeometry(0.38, 0.52, 10, 16);
  const torso = new THREE.Mesh(torsoGeo, outfitMat);
  torso.position.y = -0.15;
  torso.castShadow = true;
  character.add(torso);

  // 胸の進化エンブレム
  const emblemGeo = new THREE.OctahedronGeometry(0.11, 0);
  const emblem = new THREE.Mesh(emblemGeo, accentMat);
  emblem.position.set(0, -0.02, 0.38);
  character.add(emblem);

  // 腕
  const armGeo = new THREE.CapsuleGeometry(0.12, 0.42, 8, 12);
  const leftArm = new THREE.Mesh(armGeo, outfitMat);
  leftArm.position.set(-0.54, -0.14, 0);
  leftArm.rotation.z = 0.22;
  const rightArm = new THREE.Mesh(armGeo, outfitMat);
  rightArm.position.set(0.54, -0.14, 0);
  rightArm.rotation.z = -0.22;
  character.add(leftArm, rightArm);

  // 進化段階2以上：ショルダーアーマー
  if (visualTraits.hasShoulderArmor) {
    const shoulderGeo = new THREE.SphereGeometry(0.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const leftShoulder = new THREE.Mesh(shoulderGeo, accentMat);
    leftShoulder.position.set(-0.52, 0.14, 0);
    leftShoulder.rotation.z = 0.35;
    const rightShoulder = new THREE.Mesh(shoulderGeo, accentMat);
    rightShoulder.position.set(0.52, 0.14, 0);
    rightShoulder.rotation.z = -0.35;
    character.add(leftShoulder, rightShoulder);
  }

  // 頭部グループ
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.68, 0);

  const headGeo = new THREE.SphereGeometry(0.46, 24, 24);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // 目・ほっぺ
  const eyeGeo = new THREE.SphereGeometry(0.055, 12, 12);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.16, 0.03, 0.41);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.16, 0.03, 0.41);
  headGroup.add(leftEye, rightEye);

  const cheekGeo = new THREE.SphereGeometry(0.06, 10, 10);
  const cheekMat = new THREE.MeshStandardMaterial({
    color: "#fda4af",
    roughness: 0.8,
  });
  const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
  leftCheek.scale.set(1.2, 0.6, 0.4);
  leftCheek.position.set(-0.26, -0.08, 0.36);
  const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
  rightCheek.scale.set(1.2, 0.6, 0.4);
  rightCheek.position.set(0.26, -0.08, 0.36);
  headGroup.add(leftCheek, rightCheek);

  // 髪型バリエーション
  const hairCapGeo = new THREE.SphereGeometry(
    0.49,
    24,
    20,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.58
  );
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.rotation.x = -0.25;
  headGroup.add(hairCap);

  if (config.hairStyle === "bob") {
    const sideHairGeo = new THREE.CylinderGeometry(0.48, 0.52, 0.48, 20, 1, true, Math.PI * 0.15, Math.PI * 1.7);
    const sideHair = new THREE.Mesh(sideHairGeo, hairMat);
    sideHair.position.set(0, -0.08, -0.05);
    sideHair.rotation.y = Math.PI;
    headGroup.add(sideHair);
  } else if (config.hairStyle === "spiky") {
    const spikeGeo = new THREE.ConeGeometry(0.11, 0.3, 8);
    const offsets: [number, number, number, number][] = [
      [0, 0.54, 0.05, 0],
      [-0.22, 0.48, 0.05, 0.4],
      [0.22, 0.48, 0.05, -0.4],
      [0, 0.44, -0.22, -0.4],
    ];
    for (const [x, y, z, rz] of offsets) {
      const spike = new THREE.Mesh(spikeGeo, hairMat);
      spike.position.set(x, y, z);
      spike.rotation.z = rz;
      headGroup.add(spike);
    }
  } else if (config.hairStyle === "ponytail") {
    const tailGeo = new THREE.CapsuleGeometry(0.14, 0.36, 8, 12);
    const tail = new THREE.Mesh(tailGeo, hairMat);
    tail.position.set(0, 0.08, -0.52);
    tail.rotation.x = 0.45;
    headGroup.add(tail);
  }

  // アクセサリ
  if (config.accessory === "glasses") {
    const frameMat = new THREE.MeshStandardMaterial({
      color: "#0f172a",
      metalness: 0.6,
      roughness: 0.3,
    });
    const ringGeo = new THREE.TorusGeometry(0.1, 0.018, 8, 20);
    const leftLens = new THREE.Mesh(ringGeo, frameMat);
    leftLens.position.set(-0.16, 0.03, 0.46);
    const rightLens = new THREE.Mesh(ringGeo, frameMat);
    rightLens.position.set(0.16, 0.03, 0.46);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.02), frameMat);
    bridge.position.set(0, 0.04, 0.46);
    headGroup.add(leftLens, rightLens, bridge);
  } else if (config.accessory === "headphones") {
    const hpMat = new THREE.MeshStandardMaterial({
      color: "#ec4899",
      roughness: 0.35,
    });
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.51, 0.035, 10, 28, Math.PI),
      hpMat
    );
    band.position.y = 0.04;
    const earGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 16);
    const leftEar = new THREE.Mesh(earGeo, hpMat);
    leftEar.rotation.z = Math.PI / 2;
    leftEar.position.set(-0.48, 0.02, 0);
    const rightEar = new THREE.Mesh(earGeo, hpMat);
    rightEar.rotation.z = Math.PI / 2;
    rightEar.position.set(0.48, 0.02, 0);
    headGroup.add(band, leftEar, rightEar);
  } else if (config.accessory === "cap") {
    const capMat = new THREE.MeshStandardMaterial({
      color: "#f97316",
      roughness: 0.6,
    });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.45),
      capMat
    );
    dome.position.y = 0.07;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.34), capMat);
    visor.position.set(0, 0.14, 0.45);
    visor.rotation.x = 0.15;
    headGroup.add(dome, visor);
  }

  // 最終進化：ゴールデンヘイロー / クラウン
  if (visualTraits.hasCrownOrHalo) {
    const haloGeo = new THREE.TorusGeometry(0.36, 0.035, 12, 36);
    const haloMat = new THREE.MeshStandardMaterial({
      color: "#fbbf24",
      emissive: "#f59e0b",
      emissiveIntensity: 0.85,
      metalness: 0.7,
      roughness: 0.2,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 0.66, 0);
    headGroup.add(halo);
  }

  character.add(headGroup);
  character.scale.setScalar(visualTraits.scaleMultiplier);
  root.add(character);

  // 進化段階3以上：浮遊オーブ
  let orbsGroup: THREE.Group | null = null;
  if (visualTraits.hasFloatingOrbs) {
    orbsGroup = new THREE.Group();
    const orbGeo = new THREE.SphereGeometry(0.085, 16, 16);
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3;
      const orb = new THREE.Mesh(orbGeo, accentMat);
      orb.position.set(Math.cos(angle) * 1.15, 0.25 + (i % 2) * 0.2, Math.sin(angle) * 1.15);
      orbsGroup.add(orb);
    }
    root.add(orbsGroup);
  }

  return { root, character, orbsGroup, auraRing };
}
