// Proposed IDs only. The renderer supplies its loaded clips and available objects.
export const animationIds = [
  "idle", "celebrate", "brush_teeth", "bath_finish", "skincare", "groom_hair",
  "drink_water", "daily_routine", "sleep", "study", "read", "clean_room",
  "stretch", "save_coin", "goal_evolution", "streak_100",
] as const;
export type AnimationId = typeof animationIds[number];

export function resolveAnimation(
  requested: string, loaded: ReadonlySet<string>, targetAvailable = true,
): AnimationId | null {
  const known = animationIds.find(id => id === requested);
  if (known && loaded.has(known) && targetAvailable) return known;
  if (loaded.has("celebrate")) return "celebrate";
  return loaded.has("idle") ? "idle" : null;
}
