/**
 * AI 画像が未生成のとき・ローカルモック生成時に使う 2D プレースホルダー（SVG）。
 * 3D アバターと同じ AvatarConfig の色と、進化段階のオーラ色を反映する。
 */
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function createAvatarPlaceholderSvg(config: AvatarConfig, stage: EvolutionStageDefinition): string {
  const t = stage.visualTraits;
  const scale = t.scaleMultiplier;
  const auraRadius = 150 + t.auraIntensity * 60;
  const halo = t.hasCrownOrHalo
    ? `<ellipse cx="256" cy="88" rx="62" ry="14" fill="none" stroke="#fbbf24" stroke-width="10"/>`
    : "";
  const armor = t.hasShoulderArmor
    ? `<circle cx="196" cy="262" r="26" fill="${t.auraColor}"/><circle cx="316" cy="262" r="26" fill="${t.auraColor}"/>`
    : "";
  const orbs = t.hasFloatingOrbs
    ? [0, 1, 2]
        .map((i) => {
          const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
          return `<circle cx="${256 + Math.cos(a) * 190}" cy="${260 + Math.sin(a) * 150}" r="14" fill="${t.auraColor}" opacity="0.9"/>`;
        })
        .join("")
    : "";
  const glasses =
    config.accessory === "glasses"
      ? `<g fill="none" stroke="#0f172a" stroke-width="5"><circle cx="230" cy="172" r="17"/><circle cx="282" cy="172" r="17"/><path d="M247 172h18"/></g>`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#f8fafc"/>
  <circle cx="256" cy="270" r="${auraRadius}" fill="${t.auraColor}" opacity="${0.1 + t.auraIntensity * 0.25}"/>
  ${orbs}
  <g transform="translate(256 290) scale(${scale}) translate(-256 -290)">
    <rect x="186" y="250" width="140" height="150" rx="55" fill="${config.outfitColor}"/>
    ${armor}
    <circle cx="256" cy="170" r="72" fill="${config.skinColor}"/>
    <path d="M182 165 Q256 60 330 165 Q305 118 256 115 Q207 118 182 165Z" fill="${config.hairColor}"/>
    <circle cx="230" cy="174" r="8" fill="${config.eyeColor}"/>
    <circle cx="282" cy="174" r="8" fill="${config.eyeColor}"/>
    ${glasses}
    <path d="M238 205 Q256 ${214 + t.auraIntensity * 8} 274 205" stroke="#334155" stroke-width="5" fill="none" stroke-linecap="round"/>
    ${halo}
  </g>
  <text x="256" y="486" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="bold" fill="#334155">Stage ${stage.stageNumber} ${escapeXml(stage.name)}</text>
</svg>`;
}

export function createAvatarPlaceholderDataUrl(config: AvatarConfig, stage: EvolutionStageDefinition): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(createAvatarPlaceholderSvg(config, stage))}`;
}
