# アバターができるまで（担当B）

顔写真を撮ってから、アバターが画面に立つまでの流れと、関係するファイルの役割をまとめたもの。
チームの人がアバターまわりを読む・直すときの入口として使う。

- 担当A との連携（タスク側からのイベントの受け取り方）は `docs/AVATAR_QUICKSTART.md` と `docs/05_AVATAR_HANDOFF.md` を参照
- 未解決の課題・決定事項の経緯は `docs/avatar-issues.md` を参照

---

## 1. 全体の流れ

```
① 理想の姿を設定（/avatar/ideal）
   └ カメラで顔を撮影 → 顔を切り抜き → 見た目（肌・髪・メガネ）と理想の姿を入力
        ↓
② 胸から上の画像を4段階分つくる（AI・最初の1回だけ）
   └ 段階1：顔写真から描く
   └ 段階2〜4：顔写真＋段階1の画像から、同じ顔のまま服と表情だけ変える
        ↓  圧縮してブラウザに保存
③ 全身画像をつくる（AI・ホームやお部屋を開いたとき。今の段階の分と、次の段階の分を1枚ずつ）
   └ 胸から上の画像をもとに、同じ顔・同じ服の全身ちびキャラにする
        ↓  圧縮してブラウザに保存
④ 表示するときの画像処理（ブラウザ内・無料枠を使わない）
   └ 背景を消す → 床・影を消す → 余白を切る → 真ん中にそろえる → 頭身を上げる
        ↓
⑤ 画面に表示
   └ ホーム・/avatar：2.5D（画像を 3D 空間に立たせ、オーラ・魔法陣・光の粒を付ける）
   └ お部屋：3D の部屋の中に全身ちびキャラを立たせる
        ↓
⑥ 成長・進化
   └ 目標達成率で段階が上がると、保存済みの画像に切り替える（AI は呼ばない）
   └ タスク完了・レベルアップでジャンプ・吹き出し・効果音
```

### 決まっていること（理由つき）

| 決めたこと | 理由 |
|---|---|
| アバターは1人1体（全目標の合計で育てる） | 目標ごとに分けると愛着が分散するため |
| 画像生成は Cloudflare Workers AI の無料枠（FLUX.2 klein 4B） | 有料APIを使わずに運用するため。1日 10,000 Neurons、日本時間 9:00 にリセット |
| 胸から上の画像は最初に4段階分まとめて作り、あとは切り替えるだけ | 進化のたびに生成すると無料枠を使うため |
| 全身画像は「今の段階の分」と「次の段階の分」だけ作る | 次の段階の分を前もって作っておき、進化した瞬間に全身で見せるため。それより先の段階の分は作らず、無料枠を節約する |
| 絵柄は F1「ツヤを抑えた3D＋似せる指示」 | D1 → E1 → F1 と比べて決定（2026-12-17）。AI生成感を抑えて本人に似せる |
| 進化は目標達成率 0 / 25 / 50 / 80% で4段階（新人 → 中堅 → エース → プロフェッショナル） | チームで決定。一度上がった段階は下がらない |
| 見た目の調整（背景消し・頭身・位置）は表示するときにブラウザで行う | 作り直しに無料枠を使わずに直せるようにするため |

### 無料枠の目安

| 作業 | 使う量 |
|---|---|
| 胸から上の画像 1枚 | 約 37 Neurons |
| 4段階分まとめて（理想の姿の設定時） | 約 150 Neurons |
| 全身画像 1枚 | 約 37 Neurons |
| 表示するときの画像処理（④） | 0（ブラウザ内） |

同じ全身画像を2枚同時に作らないよう、ページ全体で生成中の段階を1つだけ持っている（ダブルクリックや自動生成との重なりを防ぐ）。

---

## 2. 工程ごとのファイル

### ① 理想の姿を設定する

| ファイル | 役割 |
|---|---|
| `src/app/avatar/ideal/page.tsx` | 理想の姿の設定画面 |
| `src/components/avatar/IdealAvatarForm.tsx` | 入力フォーム。写真・見た目の調整・今の見た目・理想の姿を入れて、生成を始める |
| `src/components/avatar/CameraCapture.tsx` | カメラで顔を撮る（HTTPS か localhost でだけ動く） |
| `src/lib/image/cropFace.ts` | 写真から顔を見つけて正方形に切り抜く。顔の検出はブラウザ内（MediaPipe）で、写真は外部に送らない |
| `src/lib/image/compressImage.ts` | 画像を縮小・圧縮する（ブラウザに保存できる大きさにするため） |

### ② 胸から上の画像を4段階つくる

| ファイル | 役割 |
|---|---|
| `src/lib/avatar/useAvatarGeneration.ts` | 4段階を順番に生成して保存する。段階2〜4は段階1の画像も手本に渡して同じ顔にする |
| `src/app/api/avatar/generate/route.ts` | サーバー側の窓口（POST /api/avatar/generate）。1回で1段階分を作る（まとめるとタイムアウトしやすいため） |
| `src/lib/ai/avatarImage/prompt.ts` | AI に渡す指示文を組み立てる。段階ごとの服（パーカー → スポーツジャケット → ブレザー → 金の縁取りジャケット）もここ |
| `src/lib/ai/avatarImage/providers.ts` | どの生成サービスを使うかの切り替え（`local-mock` / `cloudflare` / `gemini` / `openai`）。無料枠を使い切ったときの案内もここ |
| `src/lib/ai/avatarImage/schema.ts` | API に送るデータの形のチェック |
| `src/domain/avatar/rules.ts` | 段階の並び・既定の作り方（F1）・古い作り方の画像かどうかの判定など |
| `src/components/avatar/AvatarRefreshNotice.tsx` | 画像がない・古い作り方のときに「作り直す」を案内する |
| `src/components/avatar/AvatarVariantCompare.tsx` | 開発用：作り方を何通りか試して見比べる（保存しない） |

### ③ 全身画像をつくる

| ファイル | 役割 |
|---|---|
| `src/lib/avatar/useBodyImageGeneration.tsx` | 全身画像を作る。ホーム・アバター画面・お部屋を開いたときの自動生成（今の段階の分→できたら次の段階の分を前もって1枚）、失敗したときの作り直し（8秒後・30秒後、回数制限なら作らない）、生成中の重なり防止、「作っています」の札。今の胸から上の画像より古い全身画像は使わない |
| `src/components/room/RoomAvatarControls.tsx` | お部屋の下にある「お部屋のアバター」欄。段階ごとの全身画像の一覧と「今の姿を作り直す」ボタン |

### 保存

| ファイル | 役割 |
|---|---|
| `src/lib/storage/avatarStore.ts` | 理想の姿・顔写真・胸から上の画像（`images`）・全身画像（`bodyImages`）をブラウザに保存する。キーは `goal_evolution_avatar_v1`（ログイン中は `:ユーザーID` を付けて人ごとに分ける） |
| `src/domain/avatar/types.ts` | 保存するデータの型 |

ブラウザの保存はアドレスごとに分かれるので、`localhost:3000` で作った画像は `127.0.0.1:3100` では見えない。

### ④ 表示するときの画像処理（ブラウザ内・無料枠なし）

全身画像は次の順で処理する（`AvatarStage25D.tsx` と `RoomScene.tsx` から呼ぶ）。

| 順番 | 処理 | ファイル |
|---|---|---|
| 1 | 背景を消す。ふちから背景の色を塗りつぶして透明にする。背景のばらつきに合わせて判定の厳しさを決め、色が急に変わる輪郭は越えないので、明るい頬や服が透けない。人物に囲まれたすき間（脚の間など）の背景も消す | `src/lib/image/removeBackground.ts`（`removeBackground`） |
| 2 | 足元の床と影を消す。下のほうで幅が急に広がり、足元まで続く部分を床とみなし、脚の幅より外と、床の色の部分を消す。最後に離れた小さなかけらも消す | 同（`removeFloorShadow`） |
| 3 | 透明な余白を切り落とす | 同（`trimTransparent`） |
| 4 | 頭と胴の中心が左右の真ん中に来るようにそろえる（ホーム・/avatar のみ） | 同（`centerFigure`） |
| 5 | ちびキャラ（約2.5頭身）を約3頭身にする。頭は少しだけ小さく、首から下をなめらかに伸ばす（脚を多め、靴は伸ばさない）（ホーム・/avatar のみ） | `src/lib/image/elongateFigure.ts` |

お部屋では 1〜3 だけを使い、ちびキャラのまま立たせる。

### ⑤ 画面に表示する

| ファイル | 役割 |
|---|---|
| `src/components/avatar/AvatarStage25D.tsx` | 2.5D 表示。全身画像があれば全身（足を魔法陣につけて立つ・呼吸・体重移動・ふとした仕草・達成時のジャンプ）、なければ胸から上の画像を浮かべる |
| `src/components/avatar/MainAvatarView.tsx` | ホームのアバター表示。画像があれば 2.5D、写真を撮る前は 3D 人形 |
| `src/components/avatar/AvatarCanvas.tsx` / `avatarBuilder.ts` | 3D 人形（写真を撮る前の仮の姿） |
| `src/domain/avatar/placeholder.ts` | 画像がないとき・`local-mock` のときの仮の画像（SVG） |
| `src/components/avatar/AvatarStagePortrait.tsx` | 段階の画像を平面で表示する（進化の道のりなど） |
| `src/components/room/AvatarViewSwitcher.tsx` | ホームの「アバター／お部屋」切り替え |
| `src/components/room/AvatarRoomView.tsx` / `RoomScene.tsx` / `roomBuilder.ts` | お部屋の 3D 表示。家具・散らかり具合・全身ちびキャラ |
| `src/domain/room/roomItems.ts` | 家具の一覧と、何レベルで届くか |
| `src/components/room/GiftOverlay.tsx` / `RoomGiftHost.tsx` / `src/lib/avatar/roomGift.ts` | レベルアップで家具が届くときのプレゼント箱の演出 |
| `src/components/room/RoomItemList.tsx` | 届いた家具と、次に届く家具（「？？？」） |
| `src/app/avatar/page.tsx` | アバター画面。大きいアバター・成長の記録・お部屋・進化の道のり |

### ⑥ 成長・進化・反応

| ファイル | 役割 |
|---|---|
| `src/components/avatar/AvatarGrowthPanel.tsx` | 「成長の記録」。レベル・経験値・目標達成率と次の進化まで |
| `src/components/avatar/AvatarEvolutionRoadmap.tsx` | 「進化の道のり」。4段階と「今ここ」「理想の姿」 |
| `src/components/avatar/EvolutionCelebrationHost.tsx` / `EvolutionOverlay.tsx` | 進化したときの演出（どの画面でも出る） |
| `src/components/avatar/AvatarCompanion.tsx` | 応援ひとことの吹き出しと「+15 EXP」。吹き出しはアバターの上に置き、頭と重ならない |
| `src/domain/avatar/cheer.ts` | 吹き出しの文を状況から選ぶ |
| `src/components/avatar/CelebrationSoundHost.tsx` | 達成・レベルアップ・進化の効果音 |
| `src/components/avatar/AvatarNameEditor.tsx` | アバターの名前の変更 |
| `src/components/avatar/AvatarCustomizerModal.tsx` | 3D 人形の見た目の変更（写真を撮る前用） |

### 担当A との連携（アバター連携）

タスク側が状態を決め、アバター側は受け取って見せるだけ、という分担。

| ファイル | 役割 |
|---|---|
| `src/types/avatar-contract.ts` / `src/domain/avatar/updates.ts` / `src/lib/storage/AvatarUpdates.tsx` | 担当A が作った受け渡しの決まりと受信の仕組み |
| `src/components/avatar/AvatarLinkBridge.tsx` | 受信を1か所で受けて、アバター側に渡す |
| `src/lib/avatar/avatarLink.ts` | 受け取った成長データと直近のイベントを持っておく |
| `src/domain/avatar/linkedReaction.ts` | どのイベントを優先して見せるか・喜ぶか・吹き出しの文・部屋の散らかり具合 |
| `src/lib/avatar/useAvatarReaction.ts` | 端末内の達成と、連携で届いた達成のどちらに反応するかを決める（同じ達成で二重に跳ねないように） |
| `tests/avatar-reaction.test.mjs` | 上の `linkedReaction.ts` のテスト（`npm test` に含まれる） |

---

## 3. 動かし方

| コマンド | アドレス | ログイン | 画像生成 |
|---|---|---|---|
| `npm run dev` | localhost:3000 | 必要（Supabase の設定が要る） | `.env.local` の設定どおり（`cloudflare` なら本物） |
| `npm run dev:demo` | localhost:3000 | なし | 仮の画像（`local-mock` に固定） |
| `npm run dev:avatar` | 127.0.0.1:3100 | なし | 仮の画像（`local-mock` に固定）。連携のサンプルボタンつき |

- `dev:demo` / `dev:avatar` は `scripts/dev-mode.mjs` で `AVATAR_IMAGE_PROVIDER=local-mock` にしている。ログインなしの開発で無料枠を使わないため。
- ログインなしで本物の生成を試したいときは、`.env.local` の設定が効く起動のしかたにする（`dev:demo` と同じ設定から `AVATAR_IMAGE_PROVIDER` だけ外して `next dev` を起動する）。
- Cloudflare のキーは `.env.local` にだけ書く。コミットしない・チャットに貼らない。
- テスト：`npm test`

---

## 4. つまずいたこと

| 起きたこと | 原因 | 直し方 |
|---|---|---|
| カメラから作り直したらデモ画像になった | `dev:demo` / `dev:avatar` は生成を `local-mock` に固定している | `.env.local` の設定が効く起動のしかたで作る。デモ画像で上書きされた段階は作り直す |
| 頬やパーカーの明るい所が透けた | 背景を消すときの色の判定がゆるく、輪郭を越えて入り込んでいた | 判定を背景のばらつきに合わせ、輪郭で止まるようにした（`removeBackground`） |
| 足元にグレーの床と影が残った | 画像に床が描かれていて、背景より暗いので残った | 床を見つけて消す処理を追加（`removeFloorShadow`） |
| 頭の大きい画像で胴と脚が消えた | 首の下で腕の分だけ幅が広がる所を床と間違えた | 幅の広い部分が足元まで続くときだけ床とみなす |
| アバターが左に寄った | 足元に残ったかけらと、画像の中の立ち位置 | かけらを消し、頭と胴の中心で真ん中にそろえる（`centerFigure`） |
| 全身がずんぐりして見えた | 全身画像はお部屋用の約2.5頭身のちびキャラ | 表示するときだけ約3頭身に伸ばす（`elongateFigure`）。画像は作り直さない |
| 吹き出しが頭に重なった | 吹き出しをアバターに重ねて置いていた | アバターの上に吹き出し用の場所を取って置く |
