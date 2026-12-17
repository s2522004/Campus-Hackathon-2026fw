# Goal Evolution（Campus Hackathon 2026）

目標達成に向けて AI が日々の小さなタスクを提案し、タスク達成で獲得する経験値（EXP）によって 3D アバターが成長・進化する目標達成支援 Web アプリケーションの MVP 構成です。

## 技術スタック

- **Next.js (App Router) / TypeScript / Tailwind CSS**
- **Three.js**（3D アバター描画・進化演出）
- **Zod**（AI 入出力バリデーション）
- **Supabase**（PostgreSQL スキーマ・接続クライアントを用意。環境変数未設定時はブラウザ `localStorage` で即動作）
- **AI API**（Gemini / OpenAI 対応。API キー未設定時はローカルデモ AI が動作）

---

## ファイル構成と各ファイルの役割（コード一覧）

### ルート設定・データベース
- `package.json`: 依存パッケージ（Next.js, React, Three.js, Zod, Supabase JS, Lucide React, Tailwind CSS）と実行スクリプト定義
- `tsconfig.json`: TypeScript のコンパイル設定と `@/*` パスエイリアス設定
- `next.config.ts`: Next.js の基本設定
- `postcss.config.mjs`: Tailwind CSS v4 用の PostCSS 設定
- `eslint.config.mjs`: Next.js / TypeScript 向け ESLint 設定
- `.env.example`: Supabase・Gemini / OpenAI API キー用の環境変数テンプレート
- `supabase/schema.sql`: Supabase（PostgreSQL）用テーブル定義（`profiles`, `goals`, `milestones`, `tasks`, `task_logs`, `exp_logs`, `ai_planning_sessions`）および RLS ポリシー定義

### ドメインロジック（フレームワーク非依存・拡張しやすい設計）
- `src/domain/types.ts`: アプリ全体で使う型定義（`UserProfile`, `AvatarConfig`, `Goal`, `Milestone`, `Task`, `TaskLog`, `ExpLog`, AI ドラフト型など）
- `src/domain/progression/rules.ts`: **経験値（EXP）・レベル・アバター進化ルールの設定ファイル**。`PROGRESSION_CONFIG` と算出関数（`calculateLevelProgress`, `getEvolutionStage`, `resolveDefaultExp`）を集約し、後から数値や進化段階を容易に変更可能
- `src/domain/tasks/schedule.ts`: 日付・週キー生成、`daily` / `weekly` / `once` / `deadline` の達成判定、および「今日やること」抽出ロジック

### インフラ・状態管理・AI 連携
- `src/lib/supabase/client.ts`: 環境変数設定時に Supabase クライアントを初期化するヘルパー
- `src/lib/storage/localRepository.ts`: `localStorage` を使ったデータ永続化、初期サンプルデータ生成、承認済み AI 計画の一括登録、タスク完了/取り消し時の EXP 更新ロジック
- `src/lib/storage/GoalContext.tsx`: アプリ全体に状態・操作（目標/タスク CRUD、タスク完了、進化・レベルアップ通知イベント、アバター更新）を提供する React Context
- `src/lib/ai/schemas.ts`: AI API リクエスト・レスポンスの Zod バリデーションスキーマ
- `src/lib/ai/planner.ts`: Gemini / OpenAI API 呼び出しと、API キー未設定時に動作するフォールバック計画生成ロジック

### API Route Handlers（Next.js サーバー側）
- `src/app/api/ai/questions/route.ts`: `POST /api/ai/questions` — 目標入力から AI の追加質問を生成するエンドポイント
- `src/app/api/ai/plan/route.ts`: `POST /api/ai/plan` — 追加質問への回答をもとに中間目標とタスク案を生成するエンドポイント

### UI コンポーネント
- `src/components/layout/AppHeader.tsx`: 上部ナビゲーションバー（ホーム・AI 目標作成・現在レベル表示）
- `src/components/avatar/avatarBuilder.ts`: `AvatarConfig`（髪型・色・アクセサリ等）と進化段階（`EvolutionStageDefinition`）に応じて Three.js 3D キャラクターを構築するビルダー
- `src/components/avatar/AvatarCanvas.tsx`: Three.js WebGL 描画、ドラッグ回転、アイドルアニメーション、タスク達成時のジャンプ演出を担うクライアントコンポーネント
- `src/components/avatar/AvatarCustomizerModal.tsx`: ユーザー自身に似せてアバターの外見・ニックネームを編集できるモーダル UI
- `src/components/goals/GoalPlanWizard.tsx`: 3ステップの AI 目標作成ウィザード（1. 最小限の入力 → 2. AI への回答 → 3. **ユーザーが編集・追加・削除・承認**）
- `src/components/tasks/TaskFormModal.tsx`: タスクの手動追加・編集用モーダル（毎日/毎週/単発/期限付き、難易度、EXP 設定）

### 画面ページ（App Router）
- `src/app/globals.css`: Tailwind CSS 読み込みと基本スタイル
- `src/app/layout.tsx`: ルートレイアウト（`GoalProvider` と `AppHeader` の組み込み）
- `src/app/page.tsx`: **ホーム画面**（3D アバター＆進化段階表示、EXP バー、今日やることリスト、進行中の目標一覧）
- `src/app/goals/new/page.tsx`: **目標作成・AI 計画作成＆承認ページ**（`GoalPlanWizard` を配置）
- `src/app/goals/[id]/page.tsx`: **目標詳細・タスク管理ページ**（目標の編集/削除、中間目標表示、タスクの追加・編集・削除・完了切替）

### アバター生成・進化機能（担当B）
進化段階は `PROGRESSION_CONFIG.evolutionStages`（レベル基準）をそのまま使い、各段階を「今の自分 → 理想の姿」の画像として AI で生成する。
- `src/domain/avatar/types.ts`: 理想の姿の設定・段階ごとの生成画像・画像生成 API の型
- `src/domain/avatar/rules.ts`: 絵柄の選択肢、理想の姿の入力例、段階の並び・理想度の計算、`AvatarConfig` → 画像生成用の文章変換
- `src/domain/avatar/placeholder.ts`: 画像未生成時／モック時の 2D プレースホルダー SVG（`AvatarConfig` の色と段階のオーラを反映）
- `src/lib/ai/avatarImage/schema.ts`: 画像生成 API の Zod スキーマ
- `src/lib/ai/avatarImage/prompt.ts`: 段階ごとのプロンプト生成（理想度・`visualTraits` を反映）
- `src/lib/ai/avatarImage/providers.ts`: Cloudflare Workers AI（無料枠・推奨）/ Gemini / OpenAI 画像生成とローカルモック（`AVATAR_IMAGE_PROVIDER` で切替。既定はモック）
- `src/app/api/avatar/generate/route.ts`: `POST /api/avatar/generate` — 進化段階 1 つ分の画像を生成
- `src/lib/storage/avatarStore.ts`: 理想の姿・本人写真・生成画像の `localStorage` 保存と `useAvatarStudio()` フック
- `src/lib/image/compressImage.ts`: 保存前に画像を縮小・WebP 圧縮
- `src/lib/avatar/useAvatarGeneration.ts`: 全段階を順番に生成するフック（2段階目以降は最初の画像を参照して同一人物を保つ）
- `src/components/avatar/AvatarStagePortrait.tsx`: 段階の AI 画像表示（未生成ならプレースホルダー）
- `src/components/avatar/AvatarEvolutionRoadmap.tsx`: 全段階の一覧（未到達は鍵、理想の姿は常に表示）
- `src/components/avatar/EvolutionOverlay.tsx` / `evolutionOverlay.module.css`: 進化時の全画面演出
- `src/components/avatar/EvolutionCelebrationHost.tsx`: GoalContext の進化イベントを受けて演出を表示（`layout.tsx` に配置）
- `src/components/avatar/IdealAvatarForm.tsx`: 理想の姿の設定フォーム（写真・見た目・理想・絵柄 → 画像生成）
- `src/components/avatar/CameraCapture.tsx`: カメラで顔を撮影する
- `src/lib/image/cropFace.ts`: 写真から顔を見つけて切り抜く（MediaPipe・ブラウザ内で処理）
- `src/components/avatar/AvatarStage25D.tsx`: AI画像を 3D 空間に浮かべる 2.5D 表示（オーラ・魔法陣・光の粒）
- `public/avatar-templates/`: 進化段階ごとのテンプレート画像（全員共通のキャラ）。`npm run avatar:templates` で作り直せる（Cloudflare の無料枠を約120 Neurons 使う）
  - 生成のしくみ：テンプレート（輪郭・体・服・絵柄）はそのままに、顔写真から目・鼻・口・眉・髪型・肌の色・メガネを描き込む
- `src/app/avatar/page.tsx`: **アバター画面**（3D アバター、AI 画像、進化の道のり、開発用の演出プレビュー）
- `src/app/avatar/ideal/page.tsx`: **理想の姿の設定画面**
- `supabase/avatar.sql`: Supabase 移行用のアバター関連テーブル・Storage バケット定義

---

## ローカル動作確認手順

```bash
npm install
npm run dev
```

ブラウザで `http://localhost:3000` を開くと、初期サンプル付きで即座に動作確認できます。
実際の Gemini / OpenAI API や Supabase を使う場合は `.env.example` を `.env.local` にコピーしてキーを設定してください。
