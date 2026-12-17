# Goal Evolution（Campus Hackathon 2026）

目標達成に向けて AI が日々の小さなタスクを提案し、タスク達成で経験値（EXP）を獲得できる目標達成支援 Web アプリケーションの MVP 構成です。

## 担当B向け · 新しい成長契約の確認（P0-B レビュー用）

```bash
npm ci
npm test
npm run --silent demo:contract -- completeResponse
npm run --silent demo:contract -- undoResponse
```

Google 認証・API キー・3D モデルは不要です。出力の `example` が確認用データです。レベルアップと本体進化の違いは末尾の引数を `level` と `goal` に変えて確認してください。[受け取り例と担当範囲](docs/05_AVATAR_HANDOFF.md#p0-b) に全パターンを記載しました。`npm run dev:avatar` は従来の画面を確認する別のコマンドです。

## 技術スタック

- **Next.js (App Router) / TypeScript / Tailwind CSS**
- **Three.js**（3D アバター描画・進化演出）
- **Zod**（AI 入出力バリデーション）
- **Supabase**（Google ログインとアカウントごとの保存。開発時のみ未設定でローカルデモ）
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
- `supabase/account_state.sql`: 現行アプリで使うテーブルとアクセス制御
- `supabase/schema.sql`: 旧設計案（現行アプリでは実行不要）。Supabase（PostgreSQL）用テーブル定義（`profiles`, `goals`, `milestones`, `tasks`, `task_logs`, `exp_logs`, `ai_planning_sessions`）および RLS ポリシー定義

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
- `src/app/page.tsx`: **ホーム画面**（3D アバター＆進化段階表示、EXP バー、今日やることリスト、進行中・達成済みの目標一覧）
- `src/app/goals/new/page.tsx`: **目標作成・AI 計画作成＆承認ページ**（`GoalPlanWizard` を配置）
- `src/app/goals/[id]/page.tsx`: **目標詳細・タスク管理ページ**（目標の編集/削除/達成/再開、中間目標表示、タスクの追加・編集・削除・完了切替）

### アバター生成・進化機能（担当B）
進化段階は `PROGRESSION_CONFIG.evolutionStages`（現行デモは目標達成率基準）をそのまま使い、各段階を「今の自分 → 理想の姿」の画像として AI で生成する。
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
開発中に Supabase の両設定が空なら、ブラウザの localStorage を使います。デモの記録は Google アカウントへ自動移行しません。デモでは AI API も認証不要なので開発サーバーを外部に公開しないでください。

## Google ログインとクラウド保存の設定

1. [Supabase](https://supabase.com/dashboard) でプロジェクトを作成し、SQL Editor で [account_state.sql](supabase/account_state.sql) を一度だけ実行します。
2. Authentication の URL Configuration で Site URL をアプリの公開 URL（開発中は `http://localhost:3000`）に設定します。Redirect URLs に `http://localhost:3000/` と公開先の HTTPS URL（末尾の `/` を含む）を登録します。本番用プロジェクトでは開発用 URL を外してください。
3. [Google ログインの公式手順](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) に沿って Google Cloud で同意画面とウェブアプリ用 OAuth クライアントを作成します。承認済みの JavaScript 生成元にはアプリのオリジン、承認済みのリダイレクト URI には Supabase の Google 設定画面に表示される `https://<project-ref>.supabase.co/auth/v1/callback` を登録します。テスト中は利用する Google アカウントをテストユーザーに追加します。
4. Supabase の Authentication で Google を有効にし、Google の Client ID と Client Secret を入力します。メールなど使わないログイン方法は無効にします。Google の秘密鍵はアプリに置きません。
5. `.env.example` を `.env.local` にコピーし、`NEXT_PUBLIC_SUPABASE_URL` に Project URL、`NEXT_PUBLIC_SUPABASE_ANON_KEY` に Publishable key または従来の anon key を設定して再起動します。secret key と service_role は使用禁止です。Vercel でもビルド前に同じ変数を設定します。AI 用キーは任意で、未設定ならモックが動きます。

### 公開前の確認

- Google アカウント A で目標を作り、タスクを完了します。保存中の表示が消えてから別ブラウザの A で目標・履歴・EXP が一致することを確認します。
- ログアウト後に詳細 URL がログイン画面に戻ること、アカウント B に A の記録が出ないことを確認します。
- 同じアカウントの2タブから順に編集し、後から保存したタブで競合が通知されることを確認します。再読み込みで未保存の編集は破棄されます。
- 公開前に Google の公開設定、プライバシーポリシー、退会・データ削除手順、AI API の利用上限を確認してください。現状は利用者自身が EXP を変更できるため、対外ランキングや金銭的な報酬には使えません。

## 変更履歴

### 2026-12-17 目標の達成と再開

- 目標詳細から手動で達成・再開できるようにしました。毎日・毎週のタスクは集計期間が変わるため、達成率が100%になっても自動で目標を完了しません。
- 達成済みの目標はホームの目標一覧に残り、進捗バーの代わりに「達成済み」と表示されます。関連タスクは「今日のタスク」から外れ、詳細では再開まで閲覧のみ可能です。
- 既存の `Goal.status` を localStorage に保存します。達成・再開でタスク履歴やEXPは変わりません。

確認手順

1. ホームで毎日のタスクがある目標を開き、タスクを完了してEXPを確認します。
2. 「目標を達成済みにする」を押し、再読み込み後も達成済みでタスクを変更できないことを確認します。
3. ホームで対象タスクが非表示になり、他の目標に影響がないことを確認します。
4. 目標一覧から同じ目標を開き「目標を再開する」を押します。同日中なら毎日のタスクが完了状態で戻り、EXPも変わりません。

### 2026-12-17 Google ログインとアカウント別の保存

- `AccountGate.tsx` で Google OAuth（PKCE）とログアウト、読み込み・保存中の表示、保存失敗時の再試行を追加しました。新規利用者は目標なし、0 EXP で始まります。初期化ボタンはローカルデモ専用です。
- `account.ts` と `GoalContext.tsx` で目標・中間目標・タスク・履歴・アバターをまとめて保存します。データは1人1行の JSONB で、[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) で本人に限定し、版番号で古い更新を検出します。毎回全履歴を送信するため、長期運用前に通信量の計測と履歴の分割を検討してください。
- 計画作成画面から認証トークンを送信し、質問・計画生成 API で Supabase に照会します。本番では設定不足でもデモに切り替えません。
- ESLint の対象から Next.js の生成物を除外しました。

### 2026-12-17 タスク連携とアバター担当への引き継ぎ

- `npm run dev:avatar` を追加。Google ログイン、Supabase、外部 AI が不要な開発専用モードです。既存の `.env.local` は変更不要です。AI はモック、タスクの保存先はこのブラウザの `goal_evolution_avatar_tasks_v2` です。本番ビルドではこのモードを有効にできません。
- 単発・期限付きタスクを完了した当日は端末の現地日付で表示します。完了を取り消すと通知が消え、獲得時の EXP が差し引かれます。達成済み目標や無効なタスクへの加算を防止しました。
- ホームと詳細画面の完了ボタンにチェック状態を追加しました。デモの初期化前に確認を表示します。
- `npm test` で進化と取り消し、日付・週の切り替え、報酬変更後の取り消しと達成済み目標の動作を確認できます。

### 2026-12-17 P0-A 開発環境の復旧

- main の修正を統合し、レイアウトとタスク完了処理の競合を解消。既存 lockfile の MediaPipe を補完しました。
- アバターデモは画像生成もローカルモックに固定。旧キー `goal_evolution_avatar_v1` は画像用に残し、旧形式のタスクがあれば初回に限り新キーへコピーします。既に上書きされた記録は復元できません。
- 現行デモは達成率による旧仕様です。新仕様では最終目標の達成時のみ本体が進化します。現行画面への切り替えは未実施です。

### 2026-12-17 P0-B 共通契約のレビュー準備

- `src/types/avatar-contract.ts` に読み取り用の型、Zod 検証、同じ版と古い版を無視する受信処理を追加しました。既存の AvatarConfig と区別するため新しい外見設定は AvatarConfigV1 としました。
- `src/domain/avatar/animationCatalog.ts` と `assetContract.ts` にモーション候補、未対応時の表示順、アセット情報の型を追加しました。
- `src/lib/mock/avatarFixtures.ts` と `scripts/avatar-contract.mjs` に12例と完了・取消の応答例を追加しました。`npm test` はタスクと契約のテストを実行します。
- 実 API、報酬計算、DB、実際の描画は未切り替えです。担当者間のレビュー後に統合します。

## アバター担当の動作確認手順（旧仕様）

初回はリポジトリのルートで次を実行します。通常の開発サーバーと同じビルド先を使うため、切り替えるときは先に Ctrl+C で停止してください。

```bash
npm ci
npm run dev:avatar
```

[アバター動作確認用ホーム](http://127.0.0.1:3100/) を開き、「今日のタスク」を上から順に押します。専用の9件は進化を短時間で確認するためのテスト用報酬です。

| 完了数 | 合計 EXP | 期待する表示 |
|---|---:|---|
| 0 | 20 | 新人 |
| 3 | 160 | 中堅 |
| 5 | 700 | エース |
| 8 | 1660 | プロフェッショナル |
| 9 | 1980 | 全件達成 |

旧デモでは取り消しても最高段階が残ります。「初期データに戻す」はデモのタスク・プロフィールを初期化します。別保存の画像は残ります。

### 連携箇所と担当範囲

ホームの `src/app/page.tsx` が `useGoalStore()` から値を読み、`src/components/avatar/AvatarCanvas.tsx` に渡します。アバター側では EXP の計算・保存を行いません。

| AvatarCanvas の props | 値 | 用途 |
|---|---|---|
| `avatarConfig` | `snapshot.profile.avatarConfig` | ユーザーが設定した外見 |
| `stage` | `progress.currentStage` | `stage.id` と `stage.visualTraits` に合わせて装備や色を変更 |
| `celebrationTrigger` | `celebration?.id ?? 0` | 正の値に変わったとき達成演出を再生。0 は通知なし |

- タスク担当は `src/lib/storage/GoalContext.tsx`、`localRepository.ts`、`src/domain/progression/rules.ts` で完了・取り消し、EXP、進化条件を管理します。
- アバター担当は `src/components/avatar/` 内の `AvatarCanvas.tsx`（描画と動作）、`avatarBuilder.ts`（形状と装備）、`AvatarCustomizerModal.tsx`（外見の設定）を中心に変更できます。
- 演出を種類別に分ける場合は `useGoalStore().celebration?.type` を参照できます。優先順は `evolution`、`level_up`、`task_complete` です。現在の数値のトリガーだけでは種類を区別できません。
