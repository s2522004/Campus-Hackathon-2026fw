import type { AiTaskDraft, GoalCategory } from "../../domain/types";
import { defaultTags, type ConditionAxis } from "../../domain/progression/conditions";

type Activity = { match: RegExp; title: string; axis: ConditionAxis };
const activities: Activity[] = [
  { match: /片付け|片づけ|かたづけ|掃除|整理整頓|部屋をきれい/, title: "部屋の一か所を選び、使った物を定位置に戻す", axis: "roomCleanliness" },
  { match: /歯磨き|歯みがき|歯をみが|歯を磨/, title: "歯を磨いたらチェックを付ける", axis: "hygiene" },
  { match: /手洗い|手を洗/, title: "帰宅後に手を洗う", axis: "hygiene" },
  { match: /身だしなみ|髪を整え|ヘアセット/, title: "鏡で髪や服装を確認し、身だしなみを整える", axis: "grooming" },
  { match: /早寝|早起き|睡眠|就寝/, title: "寝る前に明日の準備を済ませ、就寝時刻を記録する", axis: "vitality" },
];

export function localActivity(category: GoalCategory, title: string) {
  if (category !== "habit" && category !== "other") return;
  return activities.find(item => item.match.test(title));
}

// Never copy model choices into persisted fields, including on subsequent edits.
export function startTaskReview(task: AiTaskDraft): AiTaskDraft {
  return { ...task, conditionTags: defaultTags(false), proposedEvaluation: { ...task.evaluation } };
}
