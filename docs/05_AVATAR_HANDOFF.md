# Goal Evolution｜アバター担当者への引き継ぎ仕様書

版 v1.1 / 2026-12-18
対象：3D、アバター、部屋、パートナー、着せ替え、アニメーション、統合UIの担当者  
参照：[総合仕様](01_PRODUCT_SPEC.md)・[DB設計](02_DATABASE_DESIGN.md)・[計算仕様](03_ALGORITHMS.md)

**最初に [担当者用クイックスタート](AVATAR_QUICKSTART.md) を開いてください。** 現行実装は [成長取得](#growth-api) と [保存後のイベント](#avatar-updates) です。本文のAPI案やファイル配置案には未実装の内容があります。型は [現行コード](../src/types/avatar-contract.ts) を参照してください。

## 1. 担当範囲

| タスク管理・バックエンド担当 | 3D・アバター担当 |
|---|---|
| ユーザー/目標/タスク/履歴の管理 | 1体のアバターの初期外見と描画 |
| EXP・レベル・Coin・連続・コンディション計算 | 箱庭・視点切替、部屋の描画 |
| 報酬決定・所有・購入の検証 | 衣装・背景・家具・パートナーの着せ替え描画 |
| API・共通型・イベント・モック | タスク別モーション・達成/回復/お祝い演出 |
| AI計画・コーチの応答/人格設定の保存 | 動物パートナーの外見・反応・発話UI |
| 永続化・権限・Storage認証 | アルバム画像の撮影、過去状態の描画 |
| 共同：ホーム画面、家具配置UI、進化プレビュー、アルバム保存、契約テスト、デザイン・アセットカタログ |

**単方向の責務：** タスク管理側が状態を正しく更新し、アバター側が表現する。3Dが独自にEXPを加算・コンディションを減算・アイテムを解放しない。装備等のユーザー操作は共通APIで検証され、成功した状態を再描画する。

```mermaid
flowchart LR
 U[タスク完了確認] --> S[サーバーの達成・報酬処理]
 S --> DB[(Supabase)]
 S --> R[確定済み状態＋イベント]
 R --> A[アバター描画]
 R --> H[ホーム/レベル/残高]
 A --> V[箱庭・モーション・パートナー]
 V --> P[撮影・装備リクエスト]
 P --> S
```

## 2. 成長の3レイヤー（確定）

| レイヤー | 変化時点 | 管理/表現 |
|---|---|---|
| 恒久的な本体進化 | 最終目標達成時のみ | パーツ単位で獲得、履歴を蓄積、好きな組合せを選択可能 |
| カスタマイズ | Lvアップ、Coinで購入、節目の限定報酬 | 衣装、靴、アクセサリー、背景、家具、パートナー用品 |
| 一時的なコンディション | タスク達成/未達成、回復 | 清潔感、身だしなみ、活力、部屋の綺麗さ、目標への取り組み。タスクを再開すれば回復 |

本体を一律に細くするなど外見価値の序列を付けない。健康関連目標は姿勢・表情・動作・衣装・記念演出など本人が選べる中立的な表現とする。体型は報酬と分離した中立的カスタマイズ。コンディションは実際の衛生・健康状態や努力の価値ではなくゲーム内状態を表す。パートナー自身の退化や個別育成タスクは不要（暫定）。

### 状態と描画の対応（演出例は暫定）

| API軸 | 良好 80〜100 | 普通 60〜79 | 低下 30〜59 | 要回復 0〜29 |
|---|---|---|---|---|
| hygiene | 標準の清潔な衣装 | 軽い演出 | 衣服の小さな汚れ等 | ゲーム内の衣服の状態を強めに表現 |
| grooming | 整った髪・衣服 | 少し乱れる | 寝癖等 | 目立つが不快感を抑えた演出 |
| vitality | 通常の活気 | 落ち着いた表情 | 動作を減らす | 静かな休息モーション |
| roomCleanliness | 整った部屋 | 小物が増える | 本などが散らかる | 片付け対象が増える |
| goalEngagement | 目標専用小物・環境 | 軽い変化 | 関連エリアの状態変化 | 回復提案の導線 |

目標別のスコアで勉強机等の関連エリアを調整。どれか1つ悪いから全身・全室へ変化を適用しない。恒久的に所有する家具や衣装のデータは削除せずオーバーレイを使う。

## 3. 表示システムの共通契約案（TypeScript）

既存型と統合すること。フロントが正本を変更しないよう読み取り型を用いる。APIの数値はすべてDBの確定値。ユーザーIDは認証から導出される。

```ts
export type Conditions = {
  overall: number;
  hygiene: number;
  grooming: number;
  vitality: number;
  roomCleanliness: number;
  goalEngagement: number;
};

export interface AvatarGrowthData {
  contractVersion: 1;
  userId: string;
  stateVersion: number; // 新しい状態を古いレスポンスで上書きしない
  totalExp: number;
  level: number; // 1..100
  currentLevelExp: number;
  nextLevelExp: number | null; // 現レベル→次レベルの必要総量
  remainingToNext: number | null;
  coins: number; // 購入可能残高、0以上
  coinDebt: number; // 次回獲得から差し引く額、0以上
  completedTaskCount: number;
  completedGoalCount: number;
  currentStreak: number; // user日単位
  conditions: Conditions; // 0..100
  goalConditions: Record<string, number>;
  unlockedEvolutionIds: string[];
  equippedEvolutionIds: string[];
  unlockedItemIds: string[]; // 実際に所有して使用できるアイテム
  equippedItemIds: string[];
}

export interface AvatarEvent {
  eventId: string; // 冪等に扱う演出ID
  stateVersion: number;
  type: "TASK_COMPLETED" | "LEVEL_UP" | "GOAL_COMPLETED"
    | "STREAK_ACHIEVED" | "CONDITION_CHANGED" | "ITEM_PURCHASED"
    | "STATE_RESTORED";
  occurredAt: string; // ISO 8601
  taskId?: string;
  occurrenceId?: string;
  goalId?: string;
  animationId?: string;
  targetObject?: string;
  rewardItemIds?: string[];
  gainedExp?: number; // そのイベントの報酬内訳。表示専用
  gainedCoins?: number;
  streak?: {scope: "task"|"goal"|"user"; count: number;
    unit: "day"|"week"|"period"};
}

export interface AvatarConfig {
  schemaVersion: 1;
  avatarId: string;
  baseModelId: string;
  appearance: Record<string,string|number|boolean>;
  evolutionsBySlot: Record<string,string>;
  equipmentBySlot: Record<string,string>; // itemId
  partner: {
    speciesId: string; name: string; personalityId: string;
    equipmentBySlot: Record<string,string>;
  };
  room: {
    themeId: string;
    furniture: {instanceId:string; itemId:string;
      position:[number,number,number];
      rotationY:number; scale?:number}[];
  };
}

export interface CompletionResponse {
  occurrence: {id:string; status:string; completedAt:string|null};
  growth: AvatarGrowthData;
  events: AvatarEvent[];
}
```

上記は先に合意した AvatarGrowthData / AvatarEvent を拡張した案。contractVersion/stateVersion/coinDebt/remainingToNext/targetObject等は新たな提案フィールド。モデルID、スロット、座標等はアバター担当がカタログと一緒に確定する。

### API/接続案

- GET /api/growth → AvatarGrowthData
- GET /api/avatar → AvatarConfig とカタログ/装備参照（公開可能な範囲）
- POST /api/occurrences/:id/complete, /undo → CompletionResponse
- POST /api/shop/purchase → 確定growth/在庫/events
- PATCH /api/avatar/equipment → 更新済み設定（所有、スロット、互換性を検証）
- POST /api/album → スナップショットの保存

例：受信したCompletionResponseのgrowthで表示を更新し、eventsをeventIdごとに1回だけ再生。応答のstateVersionが古い場合は状態更新を無視し、再同期。再読込時はgrowthを取得し、過去の達成イベントを勝手に全再生しない。エラーやモデル未読込時は静止画/簡易表示に切替、タスク達成自体は確定する。

### モック（実際のAPI/DBに依存しない）

```json
{
  "contractVersion": 1,
  "userId": "demo-user",
  "stateVersion": 5,
  "totalExp": 510,
  "level": 3,
  "currentLevelExp": 60,
  "nextLevelExp": 300,
  "remainingToNext": 240,
  "coins": 128,
  "coinDebt": 0,
  "completedTaskCount": 12,
  "completedGoalCount": 1,
  "currentStreak": 7,
  "conditions": {
    "overall": 78,
    "hygiene": 90,
    "grooming": 80,
    "vitality": 70,
    "roomCleanliness": 50,
    "goalEngagement": 100
  },
  "goalConditions": {"demo-study": 60, "demo-savings": 95},
  "unlockedEvolutionIds": ["evolution_pose_01"],
  "equippedEvolutionIds": ["evolution_pose_01"],
  "unlockedItemIds": ["item_basic_top","item_basic_desk"],
  "equippedItemIds": ["item_basic_top"]
}
```

モックの数値はサンプル。累積510 EXPはLv3閾値450 EXP、現レベル60/300。総合78は5軸の平均。APIでは所有者本人の実データのみ返す。

```json
{
  "eventId": "demo-event-001",
  "stateVersion": 6,
  "type": "TASK_COMPLETED",
  "occurredAt": "2026-12-17T21:15:00+09:00",
  "taskId": "demo-brush",
  "occurrenceId": "demo-occurrence",
  "animationId": "brush_teeth",
  "targetObject": "washbasin",
  "gainedExp": 30,
  "gainedCoins": 3
}
```

## 4. 3Dアセットとモーション

[確定] 3D箱庭をホームに配置し、アバター画面で視点を切替。日常タスクの達成で該当モーションを再生。以下、具体的な制作対象は優先順位案であり、ファイルや動作をすでに作成したものではない。

### 4.1 制作優先順位

| 優先 | アセット | MVP最低範囲（暫定） |
|---|---|---|
| S | 人間アバター基本モデル・共通リグ | 1体、idle・celebrate、基本衣装 |
| S | 箱庭 | 床、壁、机、ベッド、最低限の照明 |
| S | コンディション | 4段階の部屋小物、髪/衣服レイヤー、表情 |
| A | 動物パートナー | まず1種類（追加種は後期）、idle、お祝い |
| A | 着せ替え | 基本衣装・着せ替え数点、パートナーアクセサリー |
| A | 家具 | 机/椅子/ベッド/観葉植物等、家具配置 |
| A | タスクモーション | 歯磨き、入浴後、勉強、片付け、汎用 |
| B | 目標進化 | 表情/姿勢/パーツ等の演出とプレビュー |
| B | 記念報酬 | 100日演出、トロフィー、限定衣装、アルバム |

### 4.2 モーションIDカタログ案

| ID | 表現 | 関連軸/対象物 | 優先 |
|---|---|---|---|
| idle | 待機 | なし | S |
| celebrate | 汎用達成 | なし | S |
| brush_teeth | 歯磨き | hygiene, washbasin | A |
| bath_finish | 入浴後の健全な演出（服/タオルあり、直接の入浴描写不要） | hygiene, bathroom | A |
| skincare | 鏡の前で手入れ | grooming, mirror | B |
| groom_hair | 髪を整える | grooming, mirror | B |
| drink_water | コップで飲む | vitality, cup | B |
| daily_routine | 日常行動の日誌演出（薬・サプリの摂取を強調しない） | 生活習慣、個別タグ | B |
| sleep | ベッドで眠る | vitality, bed | B |
| study | 勉強 | goalEngagement, desk | A |
| read | 本を読む | goalEngagement, book | B |
| clean_room | 片付け | roomCleanliness, broom | A |
| stretch | ゆるい動作 | vitality | B |
| save_coin | 貯金箱へコイン | goalEngagement, piggybank | B |
| goal_evolution | 最終目標の進化 | body config | B |
| streak_100 | 100日お祝い | room/avatar/partner | B |

モーションは暫定3〜5秒、スキップ可能。IDが見つからない/対象家具がない場合はcelebrate→idleへフォールバック。祝いが重複した場合はキューで短くまとめる。取り消し（STATE_RESTORED）はサーバーから新状態を取得し、進行中の演出を必要に応じ中断。

### 4.3 アセット規約案・相談事項

- GLB/glTF 2.0、メートル基準・Y-up、アバターの前方向/リグ命名を担当者で統一。衣装を同じリグで取り扱うか、ボーンアタッチ方式かを確定する。
- アセットIDは不変、ファイル名を変更してもカタログで解決。衣装/家具アセットは asset_key、itemId、装備スロット、対応species/avatarモデル、必要なbone/anchor、アセット版、利用許諾を記録。
- モーションは可能ならAnimationClip名＝animationId。同じモデルに対するIKや家具アンカーの座標・歩行位置は未確定。
- 部屋レイアウト: position [x,y,z]（メートル）、rotationY（ラジアン）の案。グリッド/当たり判定、壁/床/家具同士/サイズ制限、所有点数、複数配置を相談する。
- 写真から自動生成するか、パーツ選択型アバターか、モデルのスタイル・動物の種類は未決定。自作または利用許諾を得たオリジナル/ライセンス済み素材を使う。
- モバイル計測を行い、ポリゴン・テクスチャ/容量・影設定・解像度の予算を決める。低性能端末は静止画/軽量表示、Three.jsのリソース破棄を実装する。

## 5. パートナー・ショップ・アルバム

[確定] 初期動物選択、動物ごとの初期性格、後から性格変更、着せ替え。パートナーがユーザーのAIコーチ役。学習等に対する応援は定型リアクション、個別相談はGemini連携。外見/性格の変更でAIの計画品質を変えない。例（未確定）：犬＝応援、猫＝マイペース、フクロウ＝分析、うさぎ＝寄り添い、キツネ＝戦略、クマ＝安定。動物の選択と命名はユーザー任意。

ショップは共通カタログに従い、通常、レベル解放、季節限定、報酬専用品。着せ替えプレビューと実際の装備を区別。購入前は仮描画、確定はサーバー結果のみ。シークレット報酬モデルの内部情報を事前配布しない構成を相談。

アルバムは現時点の3D構成を保存する。初回/目標達成/100日/節目レベル/任意撮影が候補。画像はPrivate Storage、当時のアバター・衣装・パートナー・部屋・コンディション・モデル版・EXP/Lv・日時・達成目標の参照をスナップショットに保持。写真の保存に失敗しても達成を取り消さない、撮り直しを提供。ユーザーがコメント・削除可能な設計を検討する。

## 6. ファイル分担の候補

現行のディレクトリに合わせ調整し、実在確認後にパスを確定。

```text
src/
  app/                       # 既存ルートに統合（共同）
  types/avatar-contract.ts   # 共同・互換性に注意
  lib/growth/                # タスク・成長担当（計算）
  lib/api/                   # 通信契約（共同）
  features/avatar/           # アバター担当
    AvatarScene.tsx
    AvatarModel.tsx
    PartnerModel.tsx
    RoomScene.tsx
    AnimationController.ts
    ConditionOverlay.tsx
    avatarFixtures.ts
    assetManifest.ts
  features/shop/             # 購入は基盤・試着/配置は共同
public/assets/               # 公開許可のある共通モデルのみ
docs/
```

- 共有の型/DB/API/asset manifestスキーマを無断変更しない。互換性破壊が必要なら両担当でPRレビューする。
- feature/avatar、feature/task、feature/ai等それぞれの作業ブランチで編集し統合ブランチにPR（運用名は相談）。3DアセットをGitに置く場合はサイズ制限・Git LFS等を検討。
- 起動は `npm ci` 後に `npm run dev:avatar`。秘密キーは不要です。

## 7. 引継ぎ完了条件

- [ ] 共通型・バージョン・ID命名・APIエラー形式を承認
- [ ] モックデータで独立してレンダリングできる
- [ ] 実際の完了/取消から確定growth/eventsを取得でき、重複演出がない
- [ ] Lv100、Coin不足、境界コンディション、未知のモーションを扱える
- [ ] 未読込/低性能スマホでもタスクや目標を利用できる
- [ ] アセットカタログ・ライセンス・装備スロット・家具アンカーを共有
- [ ] 既存ファイル、API、DB、テスト実行結果、未実装内容を引継ぎ時に追記

上記は統合完了のチェックリストです。単体テストのみでは完了にしません。

## P0-B

契約 v1 の型とモック。実データの接続手順は下記のP3-Eを参照してください。

| 参照先 | 用途 |
|---|---|
| [共通型](../src/types/avatar-contract.ts) | AvatarGrowthData、Conditions、AvatarEvent、CompletionResponse、AvatarConfigV1、Zod 検証、受信処理 |
| [モーション](../src/domain/avatar/animationCatalog.ts) | 許可する ID 候補と resolveAnimation |
| [アセット](../src/domain/avatar/assetContract.ts) | AssetManifest の型。実モデルとライセンスは未登録 |
| [モック](../src/lib/mock/avatarFixtures.ts) | scenes、completionFixtures、demoAvatar、emptyManifest |
| [契約テスト](../tests/avatar-contract.test.mjs) | 版、所有、進化、代替モーション、取消の検証 |

### 起動と受け取り例

初回はルートで `npm ci`。以後は `npm run --silent demo:contract -- brush` で JSON を出力します。キーやログインは不要です。末尾には以下を指定できます。

- `initial`、`task`、`brush`、`undo`、`level`、`goal`、`low`、`recovery`、`streak`、`debt`、`max`、`missingClip` はそれぞれ独立した表示例です。金額、動物、姿勢 ID は例示です。順に加算しないでください。
- `completeResponse` と `undoResponse` は対になる実施枠応答です。出力の `example` 部分だけを受信処理に渡します。アバター設定は共通の初期値、アセットは空です。

```ts
import { createAvatarReceiver } from "@/types/avatar-contract";
import { completionFixtures, initialGrowth } from "@/lib/mock/avatarFixtures";

const receive = createAvatarReceiver(initialGrowth.userId, initialGrowth.stateVersion);
const done = receive(completionFixtures.complete); // growth と events
const duplicate = receive(completionFixtures.complete); // null
const restored = receive(completionFixtures.undo); // STATE_RESTORED
```

利用者ごとに受信処理を1つ保持します。1つの版には全イベントをまとめます。重複した eventId は同じ応答内で1回、同じ版や古い版は無視します。別アカウントや不正な応答は例外になるので表示を更新せず再同期してください。認可はサーバー側で別途必要です。初回ロード時には現在の版を渡し、過去の演出は再生しません。

<a id="growth-api"></a>

### P3-E① 成長状態の取得（実装済み）

同じアプリ内でログイン・初期設定後に呼びます。ユーザーIDや鍵の指定は不要です。

```ts
import { growthSchema } from "@/types/avatar-contract";

export async function loadAvatarGrowth() {
  const response = await fetch("/api/growth", { cache: "no-store" });
  if (!response.ok) throw new Error("Growth HTTP " + response.status);
  return growthSchema.parse(await response.json());
}
```

- 初期表示と保存成功後に取得します。ログイン本人の userId と一致することを確認し、同一ユーザーでは stateVersion（保存の revision）が古い応答を無視します。ログアウト時に表示を破棄します。取得だけでは日付更新や報酬付与、演出再生は行いません。
- 初回更新前はDB残高、各スコア100、目標別スコアなし、連続0。更新後はDBで集計した保存時点の値を使います。currentStreak は全体の日数、completedTaskCount は達成ログ件数、completedGoalCount は削除済みを除く完了目標数（完了後のアーカイブを含む）です。装備・解放IDは未連携のため空配列です。
- 401はログイン、403は初期設定を確認します。409 GROWTH_PENDING は移行後の集計待ちです。通常の編集を保存後に再取得し、続く場合はREADMEで適用状況を確認します。503や検証失敗時は簡易表示に切り替えます。ローカルデモは従来のモックを使います。

**完了・取消イベントの呼び出し案（未実装）**。認証済みの通信処理で `GET /api/growth` の結果を growthSchema で検証して初期表示します。次に `POST /api/occurrences/{id}/complete` へ `{ operationId, actualValue? }`、取消は `POST /api/occurrences/{id}/undo` へ新しい `{ operationId }` を送ります。同じ操作の再送時は ID を維持します。成功時だけ JSON を receive に渡します。画面では growth をそのまま反映し、events の数値は加算しません。

タスク担当は共通型、モック、認証・台帳を担当し、描画担当は既存の `src/components/avatar/` を中心に作業します。既存の `src/domain/types.ts` の AvatarConfig は旧画面用です。新しい型の変更は共同レビューとします。未知の ID は契約検証で拒否し、許可済みでも未ロードなら celebrate、idle、静止表示の順で代替します。

### 確認状況

- P3-Eまでの単体テスト37件が成功。利用者から実環境での成長取得・完了・取消の通知を確認したとの報告あり。実際の3D再生と重複防止は描画側との統合後に確認します。
- 保存は account_state と報酬・コンディション関連テーブルを使用します。今回の引き継ぎ用に追加SQLはありません。
- レビュー対象は契約名・版・1応答1版の扱い・エラー形式・モーション ID・装備スロット・描画側のモデルと座標です。決定前に既存の画像生成や達成率による進化を置き換えません。

<a id="avatar-updates"></a>

### P3-E② 保存後の演出イベント（実装済み）

ログイン後の AccountGate 内にあるクライアントコンポーネントで購読します。上記の occurrences API は設計案です。現行のタスク記録と目標保存の成功応答を使い、追加の書き込みやポーリングは行いません。

```tsx
"use client";
import { useAvatarUpdates } from "@/lib/storage/AvatarUpdates";
import type { AvatarEvent, AvatarGrowthData } from "@/types/avatar-contract";

export function AvatarBridge({ sync, enqueue }: {
  sync: (growth: AvatarGrowthData) => void;
  enqueue: (event: AvatarEvent) => void;
}) {
  useAvatarUpdates(({ growth, events }) => {
    sync(growth);
    for (const event of events) enqueue(event);
  });
  return null;
}
```

- 同一画面内で演出キューごとに1か所に配置します。初回・再購読時は最新状態だけを受け取ります。アカウント切替時にはキューを破棄します。別端末の変更はリアルタイム配信されません。専用デモではサンプルボタンから同じフックへ通知します。
- タスクの完了・取消は occurrence 付きの CompletionResponse です。ID は達成ログのIDで、取消時は元のIDを使います。再達成は新しいIDです。通常保存・初期同期には occurrence がありません。growth をそのまま反映し、報酬を再加算しないでください。
- TASK_COMPLETED は達成、STATE_RESTORED は取消、LEVEL_UP はレベル上昇時です。GOAL_COMPLETED は進行中・停止中から最終目標を達成したときだけです。レベル上昇では進化させません。
- STREAK_ACHIEVED は新規の正の連続報酬ごとに通知し、DBの初回100日フラグがあるときだけ streak_100 を指定します。CONDITION_CHANGED は全体・各軸・目標別スコアの差分で通知します。1回の保存で複数のイベントが届く場合があります。
- src/domain/avatar/updates.ts で保存版と応答を照合します。古い版・同一版は無視し、版が飛んだ場合は状態だけを同期します。eventId はユーザー内で保存版と連番の組です。演出データの検証失敗時は状態のみ反映します。未ロード時は resolveAnimation で代替し、非同期再生エラーは描画側で処理してください。

## P5-C

ショップの購入品は成長契約の `unlockedItemIds`、装備中の購入品は `equippedItemIds` に入ります。配列順に依存せずIDで判定し、未対応のIDは無視してください。無料のレベル家具は従来の仕組みを維持します。

| 商品ID | 装備枠 | 表示 |
|---|---|---|
| frame_mint / frame_sunset / frame_night | frame | 既存の名前表示が担当 |
| outfit_starry_hoodie | outfit | 星空パーカー |
| tabletop_vase | tabletop | 卓上の花瓶。座標は未確定 |
| background_dusk | background | 夕暮れの丘 |

同一枠には最大1点です。新商品の描画は未連携で、現時点のショップ表示はアイコンです。アバター側でモデル・ライセンス・装備・解除・再読み込みを検証し、チームで販売を決めた後に、DB管理者が対象商品のみ `public.shop_frames.released` を true に変更します。販売停止は false に戻します。販売を止めても購入済み品の装備は可能です。シークレット品はこの公開カタログに登録しません。

## P5-D

`partnerConfig(snapshot.partner)`（`src/domain/avatar/partner.ts`）から `AvatarConfigV1["partner"]` 相当の設定を取得できます。未選択・解除・不正値では null を返します。名前が空欄なら動物名を使います。着せ替えは未連携で equipmentBySlot は空です。3Dモデルは未選択時にも動作するようにしてください。

| 動物 | speciesId | 初期personalityId |
|---|---|---|
| 犬 | dog | cheer |
| 猫 | cat | relaxed |
| フクロウ | owl | analytic |
| うさぎ | rabbit | gentle |
| キツネ | fox | strategic |
| クマ | bear | steady |

性格は動物と独立して変更できます。成長APIに名前は含めません。

## P6-A 最終目標報酬

既存の GOAL_COMPLETED イベントで、初回報酬が確定した場合に gainedExp と gainedCoins を追加します。レベル到達分は含みません。未付与や再達成では両方省略されるため、イベントを受けただけで報酬やアイテムを増やさないでください。トロフィーは成長記録側で表示します。シークレット品や進化モデルのIDはまだ発行しません。
