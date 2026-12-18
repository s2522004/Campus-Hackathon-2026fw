import { z } from "zod";
import type { AppDataSnapshot } from "../types";
import type { EvolutionStageDefinition } from "../progression/rules";
import { partnerSchema } from "./partner";
import { getRoomTheme, getUnlockedItems } from "../room/roomItems";
import { previousGoal } from "../goals/continuation";

export const maxPhotoBytes = 2 * 1024 * 1024;
const label = z.string().max(500);
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const score = z.number().int().min(0).max(100);
export const albumPhoto = z.object({
  version:z.literal(1), id:z.string().uuid(), capturedAt:z.string().datetime(),
  image:z.string().max(maxPhotoBytes).regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/),
  kind:z.enum(["全身","顔","標準イラスト"]), comment:z.string().max(200),
  stage:z.object({ id:label, name:label, stageNumber:z.number().int().positive() }),
  level:z.number().int().min(1).max(100), totalExp:z.number().int().nonnegative(),
  goal:z.object({ id:label,title:label }).nullable(),
  partner:partnerSchema.nullable(), equipment:z.array(label),
  room:z.object({ wall:color, floor:color, furniture:z.array(label) }),
  conditions:z.object({overall:score,hygiene:score,grooming:score,vitality:score,roomCleanliness:score,goalEngagement:score}).nullable(),
}).strict();
export type AlbumPhoto = z.infer<typeof albumPhoto>;

export function captureDetails(state: AppDataSnapshot, stage: EvolutionStageDefinition, level: number, goalId: string) {
  const goal = previousGoal(state,goalId);
  if (goalId && !goal) throw new Error("INVALID_GOAL");
  const partner = partnerSchema.safeParse(state.partner);
  const room = getRoomTheme(stage.id);
  const shop = state.shopState;
  return {
    stage:{ id:stage.id,name:stage.name,stageNumber:stage.stageNumber },
    totalExp:state.profile.totalExp,level,
    goal:goal ? { id:goal.id,title:goal.title } : null,
    partner:partner.success ? partner.data : null,
    equipment:shop?.slots ? Object.values(shop.slots) : shop?.equipped ? [shop.equipped] : [],
    room:{wall:room.wall,floor:room.floor,furniture:getUnlockedItems(level).map(item => item.name)},
    conditions:state.conditionState?.conditions ?? null,
  };
}

export function albumPath(owner: string, id: string) {
  return z.string().uuid().parse(owner) + "/" + z.string().uuid().parse(id) + ".json";
}
