# Goal Evolution（Campus Hackathon 2026）

目標達成に向けて AI が日々の小さなタスクを提案し、タスク達成で経験値（EXP）を獲得できる目標達成支援 Web アプリケーションの MVP 構成です。

## 成長記録② 週間レポートと振り返り

- 成長記録 → 週間レポート・振り返り（`/records/weekly`）。端末の現地日付で前週の月曜〜日曜とその直前の7日間を比較。活動日は1件以上達成した日。休息・スキップは未達成に含めません。
- 自動表示はローカル集計。外部AI設定済みで対象週に記録がある場合、本人が生成ボタンを押したときだけ `POST /api/ai/weekly-report` から設定先へ両週の達成数・未達成数・活動日数を送信。メモ・日付・タスク名は送りません。生成失敗時は元の文章を維持します。
- 保存ボタンで集計・文章・本人のメモ（最大1000文字）を週ごとに保存。保存済みの集計は固定。週を選んでメモを更新、またはレポートごと削除できます。ログイン時は既存のアカウントデータ、デモ時はブラウザ内に保存。追加SQL不要。

## 成長記録① 日別グラフ・履歴・統計

- ヘッダーの「成長記録」（スマホでは棒グラフのアイコン）から [記録画面](http://localhost:3000/records) を開けます。今日を含む7日間・30日間を切り替え、矢印で過去の期間へ移動できます。棒を選ぶと日別の達成内容、未達成、報酬の内訳を表示します。
- 達成は端末の現地日付で完了を記録した実施枠を数え、取消済みの枠は除外します。達成率は達成数 ÷（達成数＋確定した未達成数）です。休息・スキップや確定前の予定は含めず、分母が0の期間は「—」を表示します。計画見直しの集計は昨日までのため期間が異なります。
- EXPとCoinは保存済み履歴にある期間内の増減の合計です。ボーナスと取消を含みます。Coin履歴がない期間は「—」です。現在のレベル・日次連続記録・目標進捗率は期間を切り替えても変わりません。目標別の達成数は選択期間に応じて変わります。達成タスク名と目標との紐付けには現在のタスク情報を使用します。
- 追加SQL・環境変数は不要です。既存の保存データを読み取って集計し、外部AIには送信しません。`npm test` で期間境界・日付・休息・取消・再達成・ボーナスを、`npm run test:auth` でログイン前後のアクセスを検証します。

## P4-F② 実施頻度の見直しと予約

1. 進行中の目標詳細から「計画を見直す」を開き、昨日までの7日間に未達成記録のある評価済みタスクを選びます。「実施頻度の見直し」は所要時間・難易度とは別に承認できます。
2. 毎日・曜日指定（週2日以上）は曜日を1日外します。複数の時間帯がある場合、その曜日の全枠が対象です。ローカル案は未達成が多い曜日を最初に選び、本人が変更できます。週内自由枠は週2回以上なら1回減らします。月次・間隔指定・単発・期限付きは維持します。
3. ローカル案は外部送信なしで使えます。外部AIへの相談ボタンを押した場合だけ、達成・未達成数と実施曜日別の未達成数または週の回数を送ります。`POST /api/ai/review/frequency` は提案のみを返します。未知の曜日、範囲外の回答、通信失敗時はローカル案に戻します。
4. 「承認して頻度変更を予約」を押すと次の月曜日以降に最初に開いた日から反映します。適用までは同じ画面で予約を取り消せます。手動で予定を変更した場合は手動設定が優先され、予約と頻度見直し用の旧ルールは解除されます。
5. 端末の現地日付で前日までを元の予定で集計してから反映します。適用日の該当日・週に達成や休息等の記録が既にある場合は翌月曜まで延期します。停止中は再開まで保留し、終了日を過ぎた予約は適用しません。過去の達成ログ、EXP、Coinは書き換えません。残り時間の見積もりは反映までは現在の予定に基づきます。

既存のスナップショットに予約と変更前のルールを保存します。追加SQL・環境変数は不要です。`npm test` で年越し、予約取消、遅れて開いた日の集計、旧予定の達成率、週回数、範囲外の提案を検証します。実機での日付切替・外部AIの実接続は未確認です。

## P4-F① 本人が依頼する計画の見直し

1. 進行中の目標詳細で「計画を見直す」を開き、評価済みの繰り返しタスクを1つ選びます。旧タスクは先に編集画面で評価を設定してください。
2. 昨日までの7日間に記録された達成数と未達成数を確認します。達成率は達成数 ÷（達成数＋未達成数）です。休息・スキップ、過去の記録がない日を未達成に含めません。週内自由枠の完了は達成日、未達成は確定日で集計します。端末の現地日付を使います。
3. 今日を含む7日間の残り時間は進行中の目標の繰り返し予定から見積もります。週内自由枠は同じ週の同一枠を1回だけ数えます。習慣、単発、期限付き、所要時間未設定のタスクは時間集計から除外します。
4. 未達成記録があれば見直し案を依頼できます。記録なし・全達成の場合は現状維持です。ローカル案は所要時間を1段階短くし（既存の配点区分を使用）、難易度を最低1まで1段階下げます。任意の外部AIは選択時だけ利用します。`POST /api/ai/review` に渡す分析データは完了数、未達成数、所要時間、難易度、この目標と他の目標の残り予定分数です。目標名・タスク名・個別ログ・IDはAIに送りません。通信失敗・不正な提案時にはローカル案を表示します。
5. 変更前後を確認して「この変更を承認して保存」を選ぶと、選択したタスクの所要時間・難易度と評価理由を更新し、今後の新規枠の報酬を既存式で再計算します。「変更しない」では保存しません。頻度・数値条件・本文・貢献度は変更しません。過去の記録や報酬を遡って変更しません。確認中の記録更新や日付変更で提案は無効になり、別端末との保存競合は既存の版チェックで検出します。

追加SQL・環境変数は不要です。`npm test` と `npm run test:auth` で集計、承認、古い提案の拒否、外部送信項目、認証を検証します。認証テストは開発サーバー・ビルドと同時に実行しないでください。実画面・外部AIでの見直しは未検証です。

## P4-E 計画だけローカル案になる場合

- 質問と計画の生成元を別々に保持し、質問へ戻ったときも元の生成元を表示します。Geminiの計画生成ではJSONスキーマを指定し、分割されたテキストを結合してから従来の検証を行います。制限時間は質問15秒、計画30秒です。
- 外部利用を選択したのにローカル案になった場合、計画の上部に利用制限（HTTP 429）、時間切れ、入力や応答の安全確認、形式不一致などの理由を表示します。プロバイダーのエラー本文やキーは表示しません。429なら利用枠を確認し、連続再試行は避けてください。
- ローカル案を編集して使うか、「質問に戻る」から再試行できます。再生成すると編集中の提案は置き換わります。追加SQLや設定変更は不要です。修正後、架空の英語学習目標で質問・計画の両方がGemini応答となることを確認しました。

## P4-E Gemini接続確認（2026-12-18）

- 架空の学習目標でサーバーの質問生成・計画生成関数を個別に実行し、両方ともGeminiからHTTP 200を受信しました。質問4件、中間目標2件、タスク4件は今回の応答例です。実際の画面での承認・保存や安全性評価は別途確認してください。
- 写真からのアバター生成は別設定です。`AVATAR_IMAGE_PROVIDER=local-mock` では写真を反映せず仮画像を返します。[担当Bの方針](docs/avatar-issues.md) に沿う場合、Cloudflare用のアカウントIDとトークンをサーバーに設定し、`AVATAR_IMAGE_PROVIDER=cloudflare` を指定します。切替後は生成時に参照写真が外部へ送信されます。`npm run dev:avatar` はモック固定です。

## P4-D 外部AIの送信先と利用選択（2026-12-18）

標準はローカル提案です。SQLの追加はありません。目標ごとに外部利用を選べます。手動登録時はAIを呼びません。

### Geminiを試す場合

1. [Googleのモデル提供状況](https://ai.google.dev/gemini-api/docs/deprecations) と利用するプロジェクトの料金・上限を確認します。旧テンプレートの `gemini-2.5-flash` は非推奨です。既存の `.env.local` に旧値が残っていれば、利用前に見直してください。
2. サーバーの `.env.local` に `GOAL_AI_PROVIDER=gemini`、`GEMINI_MODEL`（利用するモデルのID）、`GEMINI_API_KEY` を設定し、通常の開発サーバーを再起動します。キーはチャットやGitに貼らず、公開用の変数に入れないでください。接続先・モデル名・キーのいずれかが空ならローカル提案になります。画像生成の設定には変更がありません。
3. ログインして [目標作成](http://localhost:3000/goals/new) を開きます。まず利用チェックを外したままローカル提案を確認します。次に架空の目標で外部利用を選び、質問・計画の両画面で生成元を確認します。モデルやキーの有効性は設定欄の表示だけでは判定できません。
4. 質問生成には目標名・ジャンル・期限、計画生成にはさらに達成条件と回答済みの質問文・回答を送ります。補足メモ・アカウント情報・履歴は計画AIには送りません。質問画面で以後の外部送信を停止できます。送信済みのデータは取り消せません。目標名・ジャンルを変えると選択を解除します。

サーバーは選択された送信先と設定を照合します。外部リクエストはリダイレクトを拒否し、質問15秒、計画30秒でタイムアウトします。一部の連絡先・認証情報の形式や危険な表現は送信前と応答時にパターンで検出し、ローカル案に切り替えます。誤検出や見落としがあるため個人情報は入力しないでください。外部送信を止めても、承認時は目標・補足メモ・回答が従来どおりアプリに保存されます。

`npm test` は外部通信を差し替えて送信条件・内容・異常応答を検証します。`npm run test:auth` は模擬Supabaseでの確認です。利用者別のリクエスト制限、実モデルの提案品質・安全性評価は未完了です。

## P4-C タスク評価・コンディション候補（2026-12-18）

- [目標作成](http://localhost:3000/goals/new) で「生活習慣の改善」を選び、「部屋を片付けたい」と入力して計画を作成します。実践タスクに「部屋の綺麗さ」の候補が表示されます。初期選択は「目標への取り組み」だけです。候補は本人がチェックして承認した場合だけ反映され、全項目を外すこともできます。
- ローカル提案は「生活習慣の改善」「その他」のタイトルに含まれる片付け・歯磨き・手洗い・身だしなみ・睡眠などの語を使います。運動・健康カテゴリの実践タスクには活力を提案します。準備や振り返りには自動で追加しません。キーワード判定のため、文脈が合わない候補は選ばずに進めてください。
- 所要時間・難易度・貢献度とその理由を確認し、「評価だけ提案に戻す」で評価を復元できます。タグや期限の編集内容は維持されます。評価の変更はEXPに反映されますが、タグの変更はEXP・Coinを変えません。
- 計画APIは追加候補を `proposedConditionTags` で返します。外部AIによる確定タグ指定、未知・重複の候補、評価理由の欠落は検証で拒否し、ローカル案を使います。保存するのは承認した `conditionTags` です。既存タスクの変更、追加SQL、環境変数の追加はありません。
- `npm test` で候補と確定値の分離、全解除、評価編集、報酬の不変性を、`npm run test:auth` で模擬環境のAPI応答を確認します。

## P4-B 回答に合わせた計画と承認後の保存（2026-12-18）

- [目標作成](http://localhost:3000/goals/new) のローカル提案に4問目を追加しました。毎日を避ける場合は週内自由枠、短時間を希望した場合は各タスク10分以内、振り返りをまとめる場合は週1回に調整します。時間はタスク1回あたりの目安です。自由記述は確認画面で見返せます。外部送信の対象と利用選択は上記P4-Dを参照してください。
- ジャンル変更時は回答をリセットします。確認画面で達成条件・優先度・中間目標の期限を編集できます。「提案を破棄して目標入力に戻る」では保存しません。
- 手動登録・提案の承認ともに、本人の保存結果に新しい目標が含まれることを確認してから詳細画面に移ります。初回保存、連打、保存応答の重複を考慮しました。通信失敗時は画面上部の再試行を使用してください。競合で再読み込みすると未保存の編集は失われます。
- 追加SQL・環境変数は不要です。`npm test` に制約の反映と保存応答の検証を追加し、`npm run test:auth` で模擬環境のAPIも確認します。

## P4-A 目標の追加質問・計画案（2026-12-18）

- 標準はローカル提案です。既存のAPIキーだけでは外部に送信しません。画像生成の設定は独立しています。SQLや環境変数の追加なしで試せます。
- [目標作成](http://localhost:3000/goals/new) で「AIに計画づくりを手伝ってもらう」を選びます。7カテゴリに応じた質問と行動例を用意しました。時間に「週末」を選ぶと毎日のタスクは提案しません。週末の実施は週内自由枠です。自由記述の意味解析はモックでは行いません。
- 提案画面で中間目標を変更したり、期限付きタスクの日付を指定したりできます。中間目標を削除した場合はタスクを残して「指定なし」に戻します。承認前に日付・参照・評価を検証し、目標・中間目標・タスクを一括登録します。手動登録も引き続き利用できます。
- 外部接続を選ぶ場合のみ、サーバーの `.env.local` に `GOAL_AI_PROVIDER=gemini` と `GEMINI_MODEL`、`GEMINI_API_KEY`、または `GOAL_AI_PROVIDER=openai` と `OPENAI_API_KEY` を設定して再起動します。画面で利用を選んだときだけ目標や回答が指定先に送信されます。デモ・開発メールモードでは常にモックです。
- タイムアウト、キー不足、不正なJSON、未知のタグ、直接のEXP指定などでは、他社に再送せずローカル案を表示します。AIの回答はそのまま保存しません。Geminiの接続結果はP4-Eを参照してください。提案内容の安全性評価は未完了です。
- `npm test` で7カテゴリ、承認後のデータ、接続先の選択と異常応答を検証します。`npm run test:auth` は模擬Supabaseで質問・計画APIを確認します。

## アバター担当の方へ（2026-12-18）

[接続ガイド・コード例・編集範囲](docs/AVATAR_QUICKSTART.md) ｜ [詳細仕様](docs/05_AVATAR_HANDOFF.md)

- `npm run dev:avatar` の [専用デモ](http://127.0.0.1:3100/) に14種類の表示例を追加しました。ログインなしで `useAvatarUpdates` の受信を確認できます。モックの配信・購読解除・再購読テストも追加しました。
- 通常画面では開発用のイベント欄を非表示にしました。実環境での成長取得、完了・取消の通知は利用者が確認済みです。3D描画の接続は担当者側で行います。

## SQLの適用状況が分からないとき（2026-12-18）

一括実行や再実行は避けてください。対象プロジェクトの SQL Editor で以下の **SELECTだけ** を実行すると、現行5段階の主要なテーブル・関数・トリガーを確認できます。業務データの読み書きはありません。

```sql
with checks(step, file_name, markers) as (
  values
    (1, 'account_state.sql', array[
      to_regclass('public.account_state') is not null,
      exists(select from pg_policies where schemaname='public' and tablename='account_state' and policyname='own_state')]),
    (2, '202612170001_auth_foundation.sql', array[
      to_regclass('public.user_growth') is not null,
      to_regclass('public.conditions') is not null,
      to_regprocedure('public.initialize_account()') is not null,
      to_regprocedure('public.complete_onboarding(text)') is not null]),
    (3, '202612180001_reward_ledger.sql', array[
      to_regclass('public.exp_history') is not null,
      to_regprocedure('public.record_task_reward(jsonb)') is not null,
      exists(select from pg_trigger where tgrelid=to_regclass('public.account_state')
        and tgname='guard_account_rewards' and tgenabled in ('O','A'))]),
    (4, '202612180002_streak_rewards.sql', array[
      to_regclass('public.streak_periods') is not null,
      to_regprocedure('public.ge_record_base(jsonb)') is not null,
      exists(select from pg_trigger where tgrelid=to_regclass('public.account_state')
        and tgname='zz_apply_streaks' and tgenabled in ('O','A'))]),
    (5, '202612180003_conditions.sql', array[
      to_regclass('public.condition_days') is not null,
      to_regprocedure('public.ge_apply_conditions()') is not null,
      exists(select from pg_trigger where tgrelid=to_regclass('public.account_state')
        and tgname='zzz_conditions' and tgenabled in ('O','A'))])
)
select step, file_name, case
  when true = all(markers) then '主要項目あり'
  when false = all(markers) then '主要項目なし'
  else '一部のみ・要確認' end as status
from checks order by step;
```

- 「主要項目あり」は再実行しません。これは現在の構成の確認で、実行履歴や全定義の一致を保証するものではありません。
- 「一部のみ・要確認」や途中の段階だけ欠けている場合は移行を止めます。「主要項目なし」でも自動的に実行せず、対象環境とバックアップを確認し、各段階の事前確認を行ってください。
- 1〜4がそろって5だけ未確認なら [P3-Dの事前確認](docs/P3D_DATABASE_REVIEW.md) へ。P1からP3-Dまでの各ファイルは `supabase/migrations/` にあります。
- `supabase/schema.sql`、`supabase/avatar.sql`、`supabase/drafts/` は現行の適用手順に含めません。`tests/*.sql` は使い捨てのローカルDB専用です。共有Supabaseで実行しないでください。

## 2026-12-18 更新 · P3-E② アバター演出イベント

- P3-E①の実環境での取得成功を利用者が確認しました。保存成功後の成長状態と6種類のイベントを React の `useAvatarUpdates` で受け取れます。[接続コードと仕様](docs/05_AVATAR_HANDOFF.md#avatar-updates) を追加しました。追加SQL・環境変数は不要です。
- 開発環境でログイン後、[確認用ホーム](http://localhost:3000/?avatarDebug=1) の画面上部の「アバター連携（開発用）」で同期状態・直近3回のイベント・検証エラーを確認できます。履歴は再読み込みで消えます。Console の `[avatar]` ログはイベント発生時だけ表示されます。タスク完了で `TASK_COMPLETED`、当日の取消で `STATE_RESTORED`、目標達成で `GOAL_COMPLETED` が各操作で1回表示され、再読み込み時に再生されないことを確認します。ログにはイベント名だけを出します。
- 重複・順序逆転・再購読・取消・演出処理の例外を含むテストを追加しました。3Dモーションの再生はアバター担当側で接続します。

## 2026-12-18 更新 · P3-E① アバター用の成長データ取得

- ログイン本人の最新保存状態を返す `GET /api/growth` と、契約への変換・認証のテストを追加しました。P3-D適用済みの環境では追加SQL・環境変数は不要です。
- 初期設定後、ログインしたブラウザで [成長データ](http://localhost:3000/api/growth) を開き、タスク完了・取消の保存後に再読み込みしてホームと比較できます。ユーザーIDを含むため、結果の共有時は伏せてください。
- API認証エラーを原因別に表示するよう変更しました。ログイン済みのホームと同じタブでURLの末尾を `/api/growth` に変更してください。`SESSION_REQUIRED` は同じブラウザ・ホストで再ログイン、`ONBOARDING_REQUIRED` は初期設定を完了してください。`AUTH_CONFIG` は接続設定、`ACCOUNT_UNAVAILABLE` は通信・アカウント初期化の確認が必要です。
- [接続例・初期値・エラー対応](docs/05_AVATAR_HANDOFF.md#growth-api)。演出イベントは上記のP3-E②を参照してください。

## 2026-12-18 更新 · P3-D コンディション（F05）

- 清潔感、身だしなみ、活力、部屋の綺麗さ、目標への取り組みを選ぶ共通フォームと保存用の型を追加しました。目標別の値は5項目と別に管理します。
- 目標タスクの初期値は「目標への取り組み」、習慣は未選択です。手動登録・編集とAI計画の確認画面で複数選択でき、完了時点の項目を保持します。旧タスクも同じ初期値を使います。
- ホームに総合と5項目の状態を4段階で、目標詳細には目標別スコアを表示します。1枠達成で10回復し、1日最大20です。未達成は直近7日間の達成率で補正します。休息・停止・スキップは低下対象外です。
- [P3-Dの確認と適用手順](docs/P3D_DATABASE_REVIEW.md) を追加しました。利用者から対象環境でのP3-D適用・動作確認の報告がありました。追加の環境変数は不要です。表示・計算は移行後のログイン環境で最初の更新から有効になります。ローカルデモではDBのスコアは表示されません。
- `npm test` で4段階の境界と補正式を検証します。アバター担当用には `conditionState.conditions` と `conditionState.goalConditions` を保存し、3Dモデルの描画は変更していません。

## 2026-12-18 更新 · P3-C 全達成と連続記録（F04）

**開発用Supabaseで利用者が動作確認済みです。** [事前確認と移行手順](docs/P3C_DATABASE_REVIEW.md) を確認してください。P3-Bの再実行や追加の環境変数は不要です。

- 当日指定の目標タスクと習慣を1枠以上すべて完了すると30 EXP・10 Coinを付与します。週内自由枠、休息、スキップを除外し、単発は期限日のみ対象です。当日の予定追加・取消でも報酬とレベルをDBで再計算します。
- ホームに全体の連続記録と全達成の進捗、目標一覧・目標詳細・習慣に対象ごとの連続数と最高記録を表示します。日と週を区別し、3・7・14・30・60・100・180・365の節目報酬を[資料03](docs/03_ALGORITHMS.md)に沿って処理します。
- 移行後の最初の更新から集計します。プロフィールのタイムゾーン未設定時は東京時間です。ローカルデモと移行前のDBでは新しいボーナスは発生しません。

- `src/domain/progression/streak.ts` に期間ごとの結果から現在の連続数・最高記録を求める処理を追加しました。予定外と休息は飛ばし、集計中の期間は未達成として扱いません。
- `npm test` で休息・予定外・未達成後の最高記録の保持を確認できます。

## 2026-12-18 更新 · P3-B Coinと報酬台帳（F03・F04）

**利用者から開発用Supabaseへの適用と動作確認の報告がありました。** [移行レビューと検証手順](docs/P3B_DATABASE_REVIEW.md) を追加しました。P1適用済みの環境が対象です。追加の管理キーや環境変数は不要です。

- 新しい報酬処理では60 EXPで6 Coin、旧タスクの15 EXPで1 Coin、新たなレベル到達ごとに20 Coinを付与します。初回100 Coinと累積EXPは保持し、過去分は遡及付与しません。
- 完了・取消時はDBで評価を計算し、EXP台帳、Coin台帳、レベルと完了記録をまとめて更新します。ホームの「タスク報酬の履歴」にレベル分を含む増減を表示します。残高不足での取消時は使用可能額を0とし、次の獲得分から差し引きます。
- 移行前の共有DBとローカルデモは従来のEXPのみの動作です。移行後は一般編集から累積EXP・完了記録・旧報酬を変更できません。配点や所要時間の自己申告は可能です。
- 一時PostgreSQLで移行・取消・再達成・同時更新・権限・ロールバックを検証しました。実機での完了・取消・再達成・再読込・再ログイン・報酬履歴の確認は利用者報告です。

## 2026-12-18 更新 · P3-A タスク評価とレベル（F03・成長基盤）

- 手動登録、習慣、AI計画の確認画面では、EXPを直接入力せず、所要時間・難易度・貢献度（習慣は重要度）から1回分の報酬を表示します。手動の初期値は15分・3・3です。評価理由は任意です。計算式と警告条件は [資料03](docs/03_ALGORITHMS.md) に従います。
- 15分・難易度3・貢献度4で60 EXPです。提案時からの大幅な変更は警告を表示し、本人が調整した内容を保存できます。旧タスクは「新ルールで再評価」を選んで保存するまで従来の報酬を保持します。過去の報酬と累積EXPは変更しません。同じ枠の再達成は最初の報酬を使います。
- 新しいレベル式を既存の累積EXPにも適用するため、表示レベルが下がる場合があります。200 EXPでLv.2、450 EXPでLv.3、92,200 EXPでLv.100です。上限以降も累積EXPを保存します。従来のアバター表示は目標達成率で決まります。
- ログイン時は `POST /api/tasks/record` が本人の保存済み評価とサーバー時刻で完了・取消を判定し、更新番号を条件に `account_state` を保存します。新規記録には評価と計算ルールの版が残ります。ローカルデモは同じ計算を端末上で行います。SQLと環境変数の追加はありません。
- 現状は本人がSupabaseの `account_state` を直接変更できます。API以外の書き込みを含めた不正防止、`user_growth` と報酬台帳の同期、タスクによるCoin付与は未実装です。公開前にDB側の権限と保存処理を移行してください。
- `npm test` で配点・レベル境界・アバター用モックの一致を、`npm run test:auth` で模擬Supabaseを使った報酬指定の拒否・再送・同時更新・取消を検証します。

## 2026-12-17 更新 · P2-C 完了・取り消し・休息（F03）

- ホーム、目標詳細、習慣の共通ダイアログで完了を確認します。タスク編集で「数値で達成を確認する」を選ぶと、目標値・単位・以上／以下／ちょうどを設定できます。条件を満たす実績のみ記録します。例として20分以上なら19分は登録できず、20分は登録できます。
- ホームの「今日の達成記録」から、予定変更後も当日中に取り消せます。完了時のタイムゾーンを使い、旧記録は東京時間として扱います。元のEXPを差し引き、同じ枠を再完了しても初回のEXPを使います。従来のアバター最高到達段階は維持します。
- ホームの未完了枠を「今日は休息」または「スキップ」にすると、今日の集計から外れ、当日中は「戻す」で復元できます。週の途中なら残りの週枠、未完了の単発なら期限超過分も翌日再表示します。週の最終日と期間終了日の除外枠は未達成になりません。
- この版の初回起動以降、日付変更時・次の起動時に経過した定期予定の未達成分を確定します。ホームの「過去の未達成記録」に残し、翌日へ持ち越しません。初回起動前には遡りません。アプリを閉じている間にサーバーで実行する処理はありません。
- 完了・取消は保存成功後に反映します。既存の `account_state` の更新番号と操作IDを利用し、同じ操作の再送と重複加算を抑止します。追加SQL・環境変数は不要です。現状はクライアント計算で、サーバー側での報酬検証、Coin・アイテムの連動、予定の版管理は未実装です。
- `npm test` で数値境界、当日取消、再送、未達成確定、休息を検証できます。画面確認ではキャンセル、保存失敗時の再試行、再ログイン後の記録も確認してください。

## 2026-12-17 更新 · P2-B 日常習慣と繰り返し（F03）

- ホームの「日常習慣の登録・管理と達成履歴」から `/habits` を開けます。目標なしで習慣を登録・編集・停止・再開できます。タスクや習慣を削除しても過去の達成ログは保持します。習慣の連続記録は実際に記録した暦日を数えます。
- 目標タスクと習慣で、曜日、週の回数、毎月の指定日、開始日からの日数間隔、終了日を含む期間を設定できます。指定日がない月はスキップします。端末の現地日付で月曜始まりです。週の回数と1日の時間帯は入力上限を各24にしています。
- 「朝、夜」と入力してホームで朝だけ完了し、習慣画面で夜が未完了のままか確認してください。週3回なら同じ週に3枠が表示され、翌月曜に更新されます。ホームと目標の実施枠は各回を別々に数え、目標の成長計算にも予定回数を反映します。
- 既存の `account_state` に保存します。追加SQL・環境変数は不要です。1枠目は従来の記録キーを維持し、2枠目から `#2` などを付けます。予定変更は即時反映され、過去の予定の版管理、未達成の自動記録、サーバーでの報酬確定は未実装です。
- `npm test` で予定判定、`npm run test:auth` で模擬認証下のアクセス制御を確認できます。

## 2026-12-17 更新 · P2-A 目標と中間目標（F02）

1. `/goals/new` で目標名を入力し、「自分で目標を登録する」を選びます。AIへの相談も同じ画面から選べます。
2. 優先度の違う目標を2件作り、`/goals` とホームの今日のタスクで高→通常→低の順を確認します。旧データは通常扱いで、優先度による報酬の変化はありません。
3. 目標詳細で中間目標を追加・編集し、タスクに紐付けます。中間目標を削除すると紐付けだけが外れ、タスクと達成記録は残ります。
4. 全タスクを終えても目標は進行中です。本人が達成条件（空欄なら目標名）を確認して達成を記録します。数値の自動判定や最終報酬は未実装です。
5. 一時停止すると今日のタスクから外れ、再開で対象に戻ります。アーカイブは一覧から元の状態に戻せます。目標の削除は記録を保持する論理削除で、画面から復元できません。

既存の `account_state` に保存し、連続する更新は順番に送信します。追加SQL・環境変数は不要です。保存後に再読み込みして状態を確認してください。テストは `npm test` で実行できます。

## 担当B向け · 新しい成長契約の確認（CLIでの確認）

```bash
npm ci
npm test
npm run --silent demo:contract -- completeResponse
npm run --silent demo:contract -- undoResponse
```

Google 認証・API キー・3D モデルは不要です。出力の `example` が確認用データです。レベルアップと本体進化の違いは末尾の引数を `level` と `goal` に変えて確認してください。[受け取り例と担当範囲](docs/05_AVATAR_HANDOFF.md#p0-b) に全パターンを記載しました。ブラウザで試すには `npm run dev:avatar` を使います。

## 技術スタック

- **Next.js (App Router) / TypeScript / Tailwind CSS**
- **Three.js**（3D アバター描画・進化演出）
- **Zod**（AI 入出力バリデーション）
- **Supabase**（Google ログインとアカウントごとの保存。ローカルデモは明示起動）
- **AI API**（Gemini / OpenAI 対応。標準はローカル提案）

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
- `src/domain/progression/rules.ts`: **経験値（EXP）・レベル・アバター進化ルールの設定ファイル**。`PROGRESSION_CONFIG` と算出関数（`calculateLevelProgress`, `getEvolutionStage`, `growthLevel`）を集約し、後から数値や進化段階を容易に変更可能
- `src/domain/tasks/schedule.ts`: 日付・週キー生成、`daily` / `weekly` / `once` / `deadline` の達成判定、および「今日やること」抽出ロジック

### インフラ・状態管理・AI 連携
- `src/lib/supabase/client.ts`: 環境変数設定時に Supabase クライアントを初期化するヘルパー
- `src/lib/storage/localRepository.ts`: `localStorage` を使ったデータ永続化、初期サンプルデータ生成、承認済み AI 計画の一括登録、タスク完了/取り消し時の EXP 更新ロジック
- `src/lib/storage/GoalContext.tsx`: アプリ全体に状態・操作（目標/タスク CRUD、タスク完了、進化・レベルアップ通知イベント、アバター更新）を提供する React Context
- `src/lib/ai/schemas.ts`: AI API リクエスト・レスポンスの Zod バリデーションスキーマ
- `src/lib/ai/planner.ts`: Gemini / OpenAI API 呼び出しと、標準のローカル計画生成ロジック

### API Route Handlers（Next.js サーバー側）
- `src/app/api/ai/questions/route.ts`: `POST /api/ai/questions` — 目標入力から AI の追加質問を生成するエンドポイント
- `src/app/api/ai/plan/route.ts`: `POST /api/ai/plan` — 追加質問への回答をもとに中間目標とタスク案を生成するエンドポイント

### UI コンポーネント
- `src/components/layout/AppHeader.tsx`: 上部ナビゲーションバー（ホーム・AI 目標作成・現在レベル表示）
- `src/components/avatar/avatarBuilder.ts`: `AvatarConfig`（髪型・色・アクセサリ等）と進化段階（`EvolutionStageDefinition`）に応じて Three.js 3D キャラクターを構築するビルダー
- `src/components/avatar/AvatarCanvas.tsx`: Three.js WebGL 描画、ドラッグ回転、アイドルアニメーション、タスク達成時のジャンプ演出を担うクライアントコンポーネント
- `src/components/avatar/AvatarCustomizerModal.tsx`: ユーザー自身に似せてアバターの外見・ニックネームを編集できるモーダル UI
- `src/components/goals/GoalPlanWizard.tsx`: 3ステップの AI 目標作成ウィザード（1. 最小限の入力 → 2. AI への回答 → 3. **ユーザーが編集・追加・削除・承認**）
- `src/components/tasks/TaskFormModal.tsx`: タスクの手動追加・編集用モーダル（毎日/毎週/単発/期限付き、評価入力、EXP プレビュー）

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

初回は `npm ci`。Google ログインを利用する前に [P1 DB の事前確認・SQL・手動テスト手順](docs/P1_DATABASE_REVIEW.md) を確認してください。既存の Supabase 設定に加えて新規 SQL の適用が必要です。

| コマンド | 用途 |
|---|---|
| `npm run dev` | [Google ログイン](http://localhost:3000/login)。Supabase 設定が不足する場合は認証を停止 |
| `npm run dev:email` | 開発用の確認済みメールと Google、実際の Supabase とモック AI |
| `npm run dev:demo` | localhost:3000 の従来のタスクデモ。クラウド接続なし |
| `npm run dev:avatar` | 127.0.0.1:3100 の担当B用デモ |
| `npm run test:auth` | 開発サーバーを停止して実行。模擬認証の HTTP テスト |

デモは開発専用でタスクデータをブラウザに保存します。外部公開せず、実ユーザーのデータや写真を使わないでください。

## メールで開発する（P1、開発専用）

1. 開発用 Supabase の Authentication → Providers で Email とメール確認を有効にします。URL Configuration の Redirect URLs に `http://localhost:3000/auth/callback` を許可します。本番とはプロジェクトを分けてください。
2. `.env.local` に `NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_ANON_KEY`（公開用のみ）を指定します。値・パスワードをチャットや Git に載せないでください。
3. ほかの Next.js 開発サーバーを停止して `npm run dev:email` を実行し、[ログイン画面](http://localhost:3000/) を開きます。「テスト用アカウントを作成」から登録して同じブラウザでメールのリンクを開きます。登録済みならメールとパスワードでログインします。実際に Supabase Auth と account_state を使うため、テスト用の情報だけを入力してください。
4. 確認メールが届かない場合は迷惑メール、認証ログ、送信上限、送信元の設定を確認します。送信制限がある場合は連打せず、管理者が用意した確認済みアカウントを利用してください。
5. 異なるブラウザプロファイルの A/B で目標を作成し、相手の目標が表示されないことと再ログイン後の保持を確認します。アバター画像はブラウザ内のユーザー別保存なので個人写真を使わないでください。

`dev:email` は計画生成・画像生成をモックに固定します。通常起動と本番の画面・計画 API は Google のみです。アプリ側の制限と Supabase 自体の認証設定は別です。本番では不要なプロバイダーを Supabase 側でも無効にします。

## Google ログインとクラウド保存の設定

1. [DB適用手順](docs/P1_DATABASE_REVIEW.md) に従い、既存の account_state を残して [P1 マイグレーション](supabase/migrations/202612170001_auth_foundation.sql) を一度だけ適用します。
2. Supabase の Site URL は `http://localhost:3000`、Redirect URLs は `http://localhost:3000/auth/callback`。本番は公開オリジンとその `/auth/callback` を指定します。
3. [Google ログインの公式手順](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) に沿って Google Cloud で同意画面とウェブアプリ用 OAuth クライアントを作成します。承認済みの JavaScript 生成元にはアプリのオリジン、承認済みのリダイレクト URI には Supabase の Google 設定画面に表示される `https://<project-ref>.supabase.co/auth/v1/callback` を登録します。テスト中は利用する Google アカウントをテストユーザーに追加します。
4. Supabase の Authentication で Google を有効にし、Google の Client ID と Client Secret を入力します。メールなど使わないログイン方法は無効にします。Google の秘密鍵はアプリに置きません。
5. `.env.example` を `.env.local` にコピーし、`NEXT_PUBLIC_SUPABASE_URL` に Project URL、`NEXT_PUBLIC_SUPABASE_ANON_KEY` に Publishable key または従来の anon key を設定して再起動します。secret key と service_role は使用禁止です。Vercel でもビルド前に同じ変数を設定します。AI 用キーは任意で、未設定ならモックが動きます。

### 公開前の確認

- Google アカウント A で目標を作り、タスクを完了します。保存中の表示が消えてから別ブラウザの A で目標・履歴・EXP が一致することを確認します。
- ログアウト後に詳細 URL がログイン画面に戻ること、アカウント B に A の記録が出ないことを確認します。
- 同じアカウントの2タブから順に編集し、後から保存したタブで競合が通知されることを確認します。再読み込みで未保存の編集は破棄されます。
- 公開前に Google の公開設定、プライバシーポリシー、退会・データ削除手順、AI API の利用上限を確認してください。現状は利用者自身が EXP を変更できるため、対外ランキングや金銭的な報酬には使えません。

## 変更履歴

### 2026-12-17 P1 旧プロフィールからの移行

- 「ユーザー情報を準備できませんでした」と表示され、旧 `profiles` があり `initialize_account()` が存在しない場合は、[事前確認](docs/P1_DATABASE_REVIEW.md) 後に [修正版SQL](supabase/migrations/202612170001_auth_foundation.sql) を一度だけ実行し、ログイン画面の「再試行」を押してください。すでに新6表と2関数がある場合は再実行しません。
- 旧 `schema.sql` のプロフィールは削除せず、認証用カラムを追加します。旧プロフィールへの直接書き込み権限を本人参照と初期設定 RPC に限定します。既存の目標・画像・旧 EXP は保持します。middleware は新しい Auth 列が未設定の既存ユーザーも初期化対象とします。
- `tests/p1-accounts.sql` に旧データの移行テストを追加し、HTTP テストのプロフィール応答も新しい判定に合わせました。

### 2026-12-17 P1 Google OAuth と Cookie セッション

- Next.js 15 の `src/middleware.ts`、`src/lib/supabase/server.ts` とブラウザクライアントを `@supabase/ssr` で分離しました。セッションを更新し、保護ページ・API で本人を検証します。API は Cookie に移行しました。旧 localStorage セッションは再ログインが必要です。
- `/login` → `/auth/callback` で PKCE コード交換・本人確認・初期化を実施。表示名未設定なら `/onboarding`、完了済みならホームへ進みます。ログアウト後はログイン画面へ戻ります。
- 6表の RLS、初回100 Coin、条件初期値、表示名設定 RPC を追加しました。Coin 表示は本人の user_growth から取得します。タスクによる EXP・レベルの新台帳への反映は今後の作業です。
- アバター画像のブラウザ保存キーを本人ごとに分離しました。所有者を特定できない旧画像は自動移行しません。同じ端末のストレージに残るため共用端末での写真保存は避けてください。
- Google の Client Secret、管理キーの追加は不要です。初期化 SQL はクラウド未適用です。実 Google 認証・端末での確認は [手順書](docs/P1_DATABASE_REVIEW.md) を参照してください。

### 2026-12-17 P1 開発用メール認証と初期支給の検証

- `scripts/dev-mode.mjs` にデモと開発用メール起動を集約。`NEXT_PUBLIC_DEV_EMAIL` はコマンドが設定し、環境ファイルへの追加は不要です。設定不足時はメールモードをローカルデモに切り替えません。
- `DevEmailForm.tsx`、`AccountGate.tsx`、`authPolicy.ts`、`authorize.ts` と計画 API で確認済みメールアカウントの開発利用に対応。`npm test` に認証判定を追加しました。
- 初期の SQL 案は上記の P1 マイグレーションに統合しました。旧 schema.sql の profiles に対応しています。[適用前の確認](docs/P1_DATABASE_REVIEW.md) を参照してください。テスト用の `tests/p1-accounts.sql` は一時 PostgreSQL 専用です。Supabase で実行しないでください。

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
