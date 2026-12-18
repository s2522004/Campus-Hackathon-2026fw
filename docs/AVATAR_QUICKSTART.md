# アバター担当向け接続ガイド

まず「完了で喜ぶ → 取消で戻る」を試します。実データへの接続も同じフックを使います。

## 1. ログインなしで起動

この変更を含むブランチで、リポジトリのルートから実行します。初回は `npm ci` で依存関係を入れます。ほかの Next.js 開発サーバーは同じ作業ディレクトリで同時に起動しないでください。

```sh
npm run dev:avatar
```

[担当者デモ](http://127.0.0.1:3100/) の上部で「アバター連携サンプル（保存なし）」を開きます。Googleログイン、環境変数、SQLの実行は不要です。ボタンは独立した例を通知します。タスク一覧の操作は従来のローカルデモで、この通知とは別です。

| 押すボタン | 確認すること |
|---|---|
| initial → completeResponse → undoResponse | 初期表示、タスク達成、取消。後ろ2つは同じ実施枠 |
| level → goal | レベルアップと最終目標の進化を分ける |
| low → recovery | 部屋のスコアが25から35に変わる |
| streak / debt / max | 100日、Coin負債、上限Lv.100で次レベル情報がnull |
| task / brush / missingClip | 汎用演出、歯磨き、モーション未読込時の代替 |
| undo | 取消イベント単体 |

## 2. 受信を確認

次のコードを `src/components/avatar/AvatarProbe.tsx` に置きます。開発中だけ [MainAvatarView.tsx](../src/components/avatar/MainAvatarView.tsx) に下記のインポートを追加し、関数冒頭の `const { images }` の直前で `useAvatarProbe();` を呼びます。

```tsx
"use client";

import { useAvatarUpdates } from "@/lib/storage/AvatarUpdates";

export function useAvatarProbe() {
  useAvatarUpdates(({ growth, events }) => {
    console.info("成長", growth.level, growth.totalExp, growth.conditions.overall);
    for (const event of events) {
      console.info("演出", event.type, event.animationId);
    }
  });
}
```

```tsx
import { useAvatarProbe } from "./AvatarProbe";
```

ホームでボタンを押し、ブラウザのConsoleで「成長」と「演出」を確認します。購読直後は成長だけ届きます。表示例は順不同で再試行できるため、デモの版番号を使って表示例を間引く必要はありません。確認後はログを外し、[描画用の接続例](05_AVATAR_HANDOFF.md#avatar-updates) のように状態反映と演出キューに置き換えます。描画先が複数ある場合も同じキューへの購読は1か所にまとめます。

## 3. 接続に使うもの

| 入口 | 役割 |
|---|---|
| [useAvatarUpdates](../src/lib/storage/AvatarUpdates.tsx) | Reactで最新状態とイベントを受信。画面側の追加の保存・報酬計算は不要 |
| [AvatarGrowthData](../src/types/avatar-contract.ts) | level、totalExp、remainingToNext、coins、coinDebt、達成数、currentStreak、conditions、goalConditions、装備・解放ID |
| [AvatarEvent](../src/types/avatar-contract.ts) | TASK_COMPLETED、STATE_RESTORED、LEVEL_UP、GOAL_COMPLETED、STREAK_ACHIEVED、CONDITION_CHANGED |
| [resolveAnimation](../src/domain/avatar/animationCatalog.ts) | 再生できない場合は celebrate → idle → 静止表示 |
| [GET /api/growth](05_AVATAR_HANDOFF.md#growth-api) | ログイン本人の保存済み状態を単独取得。過去の演出は返さない |

**アバター担当**は [描画コンポーネント](../src/components/avatar/) の AvatarCanvas、avatarBuilder、AvatarStage25D などを編集します。MainAvatarView は画像があると2.5D表示を選ぶので、両方の表示経路を確認してください。

**タスク担当**は認証、DB、保存、成長計算、イベント生成、モックを管理します。共通型、モーションID、ホームの配置、既存の進化表示を変更するときは両担当でレビューします。実データの装備・解放IDは現在空配列です。モック内の装備や専用モーションは表示例です。

## 4. ログイン環境で確認

デモを終了し、設定済みの環境で `npm run dev` を実行します。ログイン後に [イベント確認用ホーム](http://localhost:3000/?avatarDebug=1) を開き、タスク完了・取消で各1回通知され、再読み込みで再生されないことを確認します。実際に保存されるため確認用のタスクを使ってください。通常のホームに戻すにはURLのクエリを外します。

利用者が実環境で成長取得・完了・取消の通知を確認済みです。3D再生、端末性能、装備連携、実機での残り4種の演出は未確認です。[詳細仕様と統合チェックリスト](05_AVATAR_HANDOFF.md) を参照してください。
