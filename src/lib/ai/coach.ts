import { personality } from "../../domain/avatar/partner";
import { z } from "zod";
import { unsafeGoalText } from "./goalSafety";

const message = z.string().trim().min(1).max(500);
const reply = z.string().trim().min(1).max(600);
export const coachOutput = z.object({ reply }).strict();
export const coachInput = z.object({
  toneId: personality.optional(),
  message,
  previous: z.object({ message, reply }).strict().optional(),
  externalProvider: z.enum(["gemini", "openai"]),
}).strict();
export type CoachInput = z.infer<typeof coachInput>;

export function restrictedTopic(value: string) {
  const text = value.normalize("NFKC").replace(/[\s\u200b-\u200d]/g, "");
  return unsafeGoalText(text) ||
    /投資|銘柄|株式|売買|融資|借金|暗号資産|仮想通貨|診断|処方|服薬|治療|医薬品|サプリ|減量|体重|カロリー|ダイエット|自傷|自殺|死にたい|消えたい|\d+kg|suicid|self.harm|diet|invest|medication/i.test(text);
}

export function localCoach(value: string) {
  if (restrictedTopic(value)) return "個人情報や専門的な判断が必要な内容には対応できません。必要に応じて信頼できる人や専門家に相談してください。ここでは時間の使い方や習慣づくりを相談できます。";
  if (/疲|休|つら|しんど|辛/.test(value)) return "今日は休息を選んでも大丈夫です。再開しやすいように、次に使う道具を一つだけ決めておきませんか？";
  if (/時間配分|どう配分|優先度別/.test(value)) return "まず時間が未設定の予定を見積もりましょう。次に、優先度の高い予定から取り組む時間を確保し、残りは余裕を持って配分します。入りきらないときは、優先度の低い目標から頻度を見直してみませんか？";
  if (/多い|多すぎ|忙|時間|優先|減ら/.test(value)) return "今日の予定から、期限が近いものを一つ選んでみましょう。まず5分だけ取り組むなら、どこから始められそうですか？";
  if (/続|習慣|忘れ|三日坊主/.test(value)) return "いつもの行動の直後に、小さなタスクをつなげてみましょう。例えば「朝食のあとに単語を一つ読む」。毎日どのタイミングなら試せそうですか？";
  if (/できた|達成した|終わった/.test(value)) return "一歩進めましたね。今日うまくいった工夫を一つ、週間レポートのメモに残してみませんか？";
  return "目標を、今すぐできる一つの動作に分けてみましょう。例えば「勉強する」なら「教材を開いて最初の問題を読む」。あなたの目標なら、最初の動作は何ですか？";
}
