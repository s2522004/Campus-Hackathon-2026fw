import { localDemo } from "../supabase/config";
import { devEmailEnabled } from "../supabase/authPolicy";
import type {
  AiFollowUpQuestion,
  AiProposedPlan,
  GoalCategory,
} from "@/domain/types";
import {
  aiProposedPlanSchema,
  questionsResponseSchema,
} from "./schemas";

interface GoalInput {
  title: string;
  category: GoalCategory;
  deadline?: string | null;
  description?: string;
}

const CATEGORY_LABELS: Record<GoalCategory, string> = {
  study: "勉強・スキル習得",
  fitness: "運動・筋トレ",
  diet: "ダイエット・健康管理",
  certification: "資格取得",
  finance: "貯金・家計管理",
  habit: "生活習慣の改善",
  other: "その他",
};

/**
 * Gemini / OpenAI の JSON レスポンスからマークダウンコードフェンス等を除去してパースする
 */
function parseJsonFromLlmText(rawText: string): unknown {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

type Provider = {
  key: () => string | undefined;
  request: (prompt: string, key: string, signal: AbortSignal) => Promise<string | undefined>;
};

const providers: Record<"gemini" | "openai", Provider> = {
  gemini: {
    key: () => process.env.GEMINI_API_KEY,
    async request(prompt, key, signal) {
      const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST", signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.5 },
          }),
        }
      );
      if (res.ok) return (await res.json())?.candidates?.[0]?.content?.parts?.[0]?.text;
    },
  },
  openai: {
    key: () => process.env.OPENAI_API_KEY,
    async request(prompt, key, signal) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST", signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: "目標達成コーチとして有効なJSONのみを返してください。" },
            { role: "user", content: prompt },
          ],
          temperature: 0.5,
        }),
      });
      if (res.ok) return (await res.json())?.choices?.[0]?.message?.content;
    },
  },
};

async function callConfiguredLlm(prompt: string) {
  const provider = process.env.GOAL_AI_PROVIDER?.trim();
  if (devEmailEnabled || localDemo || (provider !== "gemini" && provider !== "openai")) return null;
  const client = providers[provider];
  const key = client.key()?.trim();
  if (!key) return null;
  const text = await client.request(prompt, key, AbortSignal.timeout(15000));
  return typeof text === "string" && text.trim() ? { text, provider } : null;
}

export async function generateFollowUpQuestions(input: GoalInput): Promise<{
  questions: AiFollowUpQuestion[];
  source: "gemini" | "openai" | "local-fallback";
}> {
  const prompt = `
ユーザーは「Goal Evolution」という目標達成アプリで以下の目標を設定しました。
無理なく継続できる計画を作るために、現在の状況・生活スタイル・使える時間などを把握する追加質問を3〜4問、JSONで生成してください。

目標タイトル: ${input.title}
ジャンル: ${CATEGORY_LABELS[input.category]}
期限: ${input.deadline || "未設定"}
補足メモ: ${input.description || "なし"}

出力JSON形式:
{
  "questions": [
    {
      "id": "q1",
      "question": "質問文（日本語・丁寧で簡潔に）",
      "placeholder": "回答例",
      "inputType": "text",
      "options": []
    }
  ]
}
※ options がある場合は inputType を "select" にしても構いません。
`;

  try {
    const llmResult = await callConfiguredLlm(prompt);
    if (llmResult) {
      const parsed = parseJsonFromLlmText(llmResult.text) as {
        questions?: AiFollowUpQuestion[];
      };
      const validated = questionsResponseSchema.safeParse({
        ...parsed,
        source: llmResult.provider,
      });
      if (validated.success) {
        return validated.data;
      }
    }
  } catch {
    // Do not log private prompts, model output or provider credentials.
  }

  return {
    questions: buildLocalQuestions(input),
    source: "local-fallback",
  };
}

/**
 * 目標＋質問への回答から、中間目標とタスク案を生成する
 */
export async function generateGoalPlan(
  input: GoalInput & { answers: Record<string, string> }
): Promise<AiProposedPlan> {
  const answerSummary = Object.entries(input.answers)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");

  const prompt = `
ユーザーは「Goal Evolution」で以下の目標と現状を共有しました。
ユーザーが無理なく毎日・毎週続けられるよう、中間目標（2〜3個）と具体的な小さなタスク（4〜6個）を提案してください。
※ ユーザーを責めず、ハードルの低い「最初の小さな一歩」を必ず含めてください。
※ 食事制限、減量ノルマ、過度な運動、服薬やサプリ摂取をタスクにせず、健康目標では無理のない記録や振り返りを提案してください。
※ 期限付きタスクはdueDateに実在する日付（YYYY-MM-DD）を指定してください。
※ frequencyType は "daily" | "weekly" | "once" | "deadline" のいずれかにしてください。
※ 1回の所要時間は分単位の非負整数、難易度と目標への貢献度は各1〜5の整数で評価し、理由を200字以内で記載してください。EXPは指定しません。

目標タイトル: ${input.title}
ジャンル: ${CATEGORY_LABELS[input.category]}
期限: ${input.deadline || "未設定"}
補足: ${input.description || "なし"}
追加質問への回答:
${answerSummary}

出力JSON形式:
{
  "summary": "計画全体のわかりやすい要約（2文程度）",
  "coachingNote": "継続のコツや応援メッセージ（1〜2文）",
  "milestones": [
    { "tempId": "ms_1", "title": "中間目標タイトル", "targetDate": null }
  ],
  "tasks": [
    {
      "tempId": "task_1",
      "milestoneTempId": "ms_1",
      "title": "具体的なタスク名",
      "description": "やり方やポイント",
      "frequencyType": "daily",
      "dueDate": null,
      "evaluation": { "minutes": 5, "difficulty": 1, "contribution": 2, "reason": "準備の一歩" }
    }
  ]
}
`;

  try {
    const llmResult = await callConfiguredLlm(prompt);
    if (llmResult) {
      const parsed = parseJsonFromLlmText(llmResult.text) as Record<string, unknown>;
      const validated = aiProposedPlanSchema.safeParse({
        ...parsed,
        source: llmResult.provider,
      });
      if (validated.success) {
        return validated.data;
      }
    }
  } catch {
    // Do not log private prompts, model output or provider credentials.
  }

  return aiProposedPlanSchema.parse(buildLocalPlan(input));
}

function buildLocalQuestions(input: GoalInput): AiFollowUpQuestion[] {
  const categorySpecific: Record<GoalCategory, AiFollowUpQuestion> = {
    study: {
      id: "current_level",
      question: "現在の学習状況や、すでに持っている知識レベルを教えてください。",
      placeholder: "例：基礎から始める／参考書を1冊持っている など",
      inputType: "text",
    },
    certification: {
      id: "current_level",
      question: "受験予定の試験や、現在の学習スタート地点を教えてください。",
      placeholder: "例：過去問はまだ見ていない／基本用語は少し分かる",
      inputType: "text",
    },
    fitness: {
      id: "current_level",
      question: "現在の運動習慣や、できる場所（自宅・ジムなど）を教えてください。",
      placeholder: "例：普段あまり運動していない・自宅で自重トレ中心",
      inputType: "text",
    },
    diet: {
      id: "current_level",
      question: "食事と運動のどちらを重点的に改善したいですか？",
      placeholder: "選択してください",
      inputType: "select",
      options: [
        "食事管理を中心に取り組みたい",
        "軽い運動を習慣にしたい",
        "食事と運動をバランスよく続けたい",
      ],
    },
    finance: {
      id: "current_level",
      question: "現在把握している収支の状況や、意識したいポイントを教えてください。",
      placeholder: "例：固定費やコンビニ出費を見直したい",
      inputType: "text",
    },
    habit: {
      id: "current_level",
      question: "その習慣を取り入れたい時間帯や、これまでのつまずきポイントを教えてください。",
      placeholder: "例：朝起きてすぐ取り組みたい／夜に疲れがち",
      inputType: "text",
    },
    other: {
      id: "current_level",
      question: `「${input.title}」に向けて、現在すでに準備できていることはありますか？`,
      placeholder: "例：これから調べるところ／道具はそろっている",
      inputType: "text",
    },
  };

  return [
    categorySpecific[input.category],
    {
      id: "daily_time",
      question: "平日にこの目標のために確保できそうな時間はどのくらいですか？",
      placeholder: "選択してください",
      inputType: "select",
      options: ["1日10〜15分", "1日30分くらい", "1日1時間以上", "週末にまとめて取り組みたい"],
    },
    {
      id: "preferred_pace",
      question: "どのようなペースで進めたいですか？",
      placeholder: "選択してください",
      inputType: "select",
      options: [
        "まずは超スモールステップで習慣化したい",
        "標準的なペースで着実に進めたい",
        "少しチャレンジングな負荷で取り組みたい",
      ],
    },
  ];
}

function buildLocalPlan(
  input: GoalInput & { answers: Record<string, string> }
): AiProposedPlan {
  const dailyTime = input.answers.daily_time || "1日15〜30分";
  const pace = input.answers.preferred_pace || "";
  const isGentle = pace.includes("スモール") || dailyTime.includes("10〜15分");
  const isWeekend = dailyTime.includes("週末");

  const mainFreq = isWeekend ? "weekly" : "daily";
  const minutes = isGentle ? 10 : dailyTime.includes("30分") ? 30 : dailyTime.includes("1時間") ? 60 : 15;
  const action: Record<GoalCategory, string> = {
    study: "教材を1項目読み、覚えたことを自分の言葉で説明する",
    certification: "練習問題を1問解き、解説で答えを確認する",
    finance: "最近の支出を1件記録し、使い道を分類する",
    fitness: "無理なくできた活動と体調を記録する",
    diet: "生活リズムを振り返り、心地よく過ごせた場面を記録する",
    habit: "決めたきっかけに合わせて習慣を一度試す",
    other: "目標に向けて試したい小さな行動を1つ実践する",
  };
  const health = input.category === "fitness" || input.category === "diet";
  const duration = health ? 5 : minutes;

  return {
    summary: `「${input.title}」を無理なく達成するため、確保できる時間（${dailyTime}）に合わせた段階的な計画を作成しました。下の項目はすべて自由に編集・削除・追加できます。`,
    coachingNote:
      "もし達成できない日があっても気にしなくて大丈夫です。まずは一番簡単なタスクを1つだけ完了させるところから始めてみましょう！",
    milestones: [
      {
        tempId: "ms_1",
        title: "環境を整えてスタートラインに立つ",
        targetDate: null,
      },
      {
        tempId: "ms_2",
        title: `「${input.title}」の行動を習慣として定着させる`,
        targetDate: input.deadline || null,
      },
    ],
    tasks: [
      {
        tempId: "task_1",
        milestoneTempId: "ms_1",
        title: `「${input.title}」に必要な道具・教材・メモ環境を1つ準備する`,
        description: "最初のハードルを下げるための準備タスクです。",
        frequencyType: "once",
        dueDate: null,
        evaluation: { minutes: 5, difficulty: 1, contribution: 2, reason: "取り組みを始めるための準備" },
      },
      {
        tempId: "task_2",
        milestoneTempId: "ms_2",
        title: (isWeekend ? "週末に" : "") + action[input.category],
        description: "完璧を目指さず、まずは時間分だけ手を動かすのがポイントです。",
        frequencyType: mainFreq,
        dueDate: null,
        evaluation: { minutes: duration, difficulty: isGentle ? 2 : 3, contribution: 4, reason: "目標に直結する練習" },
      },
      {
        tempId: "task_3",
        milestoneTempId: "ms_2",
        title: "取り組みを1行だけメモして振り返る",
        description: "できたこと・気づいたことを記録して次の行動につなげます。",
        frequencyType: mainFreq,
        dueDate: null,
        evaluation: { minutes: 3, difficulty: 1, contribution: 2, reason: "短い振り返り" },
      },
      {
        tempId: "task_4",
        milestoneTempId: "ms_2",
        title: "週に1回、進捗とタスクの難易度を見直す",
        description: "負担が大きければタスクを小さく調整しましょう。",
        frequencyType: "weekly",
        dueDate: null,
        evaluation: { minutes: 15, difficulty: 3, contribution: 3, reason: "週ごとの計画調整" },
      },
    ],
    source: "local-fallback",
  };
}
