"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { buildStylizedAvatar } from "@/components/avatar/avatarBuilder";

interface AvatarCanvasProps {
  avatarConfig: AvatarConfig;
  stage: EvolutionStageDefinition;
  /** 値が増えるたびに達成リアクション（ジャンプ＆回転）を再生 */
  celebrationTrigger?: number;
  heightClassName?: string;
}

export function AvatarCanvas({
  avatarConfig,
  stage,
  celebrationTrigger = 0,
  heightClassName = "h-72 sm:h-80",
}: AvatarCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const boostRef = useRef(0);

  useEffect(() => {
    if (celebrationTrigger > 0) {
      boostRef.current = 1.0;
    }
  }, [celebrationTrigger]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 320;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 4.4);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // ライティング
    const ambientLight = new THREE.AmbientLight("#ffffff", 1.15);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight("#ffffff", 1.4);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(stage.visualTraits.auraColor, 2.2, 8);
    rimLight.position.set(-2.2, 1.4, -1.8);
    scene.add(rimLight);

    // アバター構築
    const rig = buildStylizedAvatar(avatarConfig, stage);
    scene.add(rig.root);

    // ドラッグ回転操作
    let isDragging = false;
    let prevX = 0;
    let targetRotY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      prevX = e.clientX;
      targetRotY += dx * 0.012;
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    const clock = new THREE.Clock();
    let frameId = 0;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      // 達成時リアクション
      if (boostRef.current > 0.001) {
        boostRef.current *= 0.94;
        rig.character.position.y = Math.sin(boostRef.current * Math.PI) * 0.45;
        targetRotY += boostRef.current * 0.16;
      } else {
        rig.character.position.y = Math.sin(elapsed * 2.1) * 0.05;
      }

      if (!isDragging) {
        targetRotY += 0.0035;
      }
      rig.root.rotation.y += (targetRotY - rig.root.rotation.y) * 0.15;

      if (rig.orbsGroup) {
        rig.orbsGroup.rotation.y = elapsed * 1.1;
        rig.orbsGroup.position.y = Math.sin(elapsed * 2.5) * 0.08;
      }

      const ringPulse = 1 + Math.sin(elapsed * 3) * 0.025;
      rig.auraRing.scale.set(ringPulse, ringPulse, 1);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      domEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, [avatarConfig, stage]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClassName} cursor-grab active:cursor-grabbing select-none`}
      title="ドラッグしてアバターを回転できます"
    />
  );
}
