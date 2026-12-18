# P1 Google 認証と初期化の適用手順

このリポジトリの [P1 マイグレーション](../supabase/migrations/202612170001_auth_foundation.sql) は開発プロジェクトへの適用待ちです。既存の `account_state` は維持します。旧設計の `schema.sql`、旧ドラフト、`avatar.sql`、テスト用 SQL は実行しないでください。

## 1. 開発環境の確認

Supabase Dashboard で対象プロジェクトとバックアップ・復元先を確認します。SQL Editor → New query に以下の読み取り専用 SQL を貼り、Run します。結果に個人のデータや鍵は含まれません。

```sql
select c.relname, c.relkind, c.relrowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname='public' and c.relname in
('profiles','user_growth','avatars','reward_claims','coin_transactions','conditions','account_state');
select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and proname in ('initialize_account','complete_onboarding');
select column_name from information_schema.columns
where table_schema='auth' and table_name='users' and column_name in
('id','email','created_at','email_confirmed_at','raw_app_meta_data','raw_user_meta_data','is_anonymous');
```

- 1つ目は `account_state` のみ、または `account_state` と旧 `profiles` で RLS 有効、2つ目は0件、3つ目は7件を想定します。新しい空の開発用プロジェクトに限り、先に [account_state.sql](../supabase/account_state.sql) を1回適用します。
- 旧 `profiles` 以外に新設対象のテーブルや関数がある場合は実行を止め、適用履歴と列・制約・権限を比較してください。適用済みのものを再実行しません。旧ドラフトを適用済みなら個別の差分移行が必要です。

旧 `schema.sql` を適用済みの場合も下記の同じ修正版を使います。旧 `profiles` の6列（id、display_name、total_exp、avatar_config、created_at、updated_at）、型、Auth参照とポリシー名を検査し、想定外ならトランザクションを中断します。既存行に列を追加し、本人の全操作を許可していた旧ポリシーを本人参照専用に変更します。表示名の初期設定は RPC 経由です。旧プロフィールへ直接書き込む別クライアントがある場合は適用前に調整してください。既存の目標・アバター関連テーブルと外部キーは削除しません。

## 2. 適用

SQL Editor の新しいクエリで [202612170001_auth_foundation.sql](../supabase/migrations/202612170001_auth_foundation.sql) の全文を一度だけ実行します。成功後に手順1を再実行し、7表すべて RLS 有効、2関数を確認します。テーブル作成、RLS、GRANT、関数は一つのトランザクションです。失敗したら途中からの再実行や既存テーブルの削除を避け、エラー箇所を確認します。適用後に障害があれば旧アプリに戻し、新規台帳を残して前進修正します。本番適用は別途承認が必要です。

- Auth ユーザー作成トリガーは既存ユーザーを拾えず、失敗時に登録自体が止まります。今回はコード交換後に本人のセッションで `initialize_account()` を実行し、未作成の既存セッションも middleware で復旧します。アプリからユーザーID・残高は渡しません。
- 既存プロフィールは初回ログイン時だけ新しい Auth 列を補完します。旧 display_name、total_exp、avatar_config はその時点で上書きしません。初期化時のプロフィール主キーと signup の一意キーで同時実行を制御します。プロフィール・アバター・成長・6コンディション・権利・台帳は同時に確定します。EXP、Coin、レベル、履歴、条件は他のクライアント用更新権限から分離しています。Coin 不足額は max(0, -net_coin) です。
- Google の表示名・画像・メールは初回取得時の値です。氏名がなければ「チャレンジャー」、画像がなければ NULL を使います。認可には auth.uid() を使います。Google 画像は3D設定とは別です。プロフィール編集用の `complete_onboarding(text)` は本人の初回表示名だけを受け付けます。
- 今回の `onboarding_completed` は表示名設定が完了したことを示します。将来の `avatar_configured` と `partner_configured` は false のままです。時刻設定は後続フェーズで扱います。
- 本人の旧 JSON は既存機能のため引き続き編集可能です。旧画面のタスク EXP・レベルは試作値で、台帳への移行と報酬のサーバー確定は未実装です。旧 JSON から新テーブルに EXP・Coin・レベルを転記しません。

## 3. 手動確認

1. Authentication → URL Configuration で開発用 Site URL を `http://localhost:3000`、Redirect URLs を `http://localhost:3000/auth/callback` にします。Google Cloud の承認済みリダイレクト URI は Supabase が指定した HTTPS の `/auth/v1/callback` です。
2. `npm run dev` で [ログイン画面](http://localhost:3000/login) を開きます。Google のテストユーザー A で初回ログインします。ポートとホスト名を途中で変えないでください。初期化に失敗した場合は SQL 適用と権限を確認して「再試行」を押します。認証コードや Cookie は共有しないでください。
3. 表示名を保存する前にログアウトし、再ログインすると `/onboarding` に戻ることを確認します。保存後はホームへ移ります。再読み込み、ブラウザ再起動、ログアウト、保護ページの再訪、再ログインを試します。ログアウトは現在のブラウザを対象とします。
4. Table Editor で本人の profiles、avatars、user_growth、初回 reward_claims と coin_transactions が各1件、conditions が6件であることを確認します。新規は Lv.1、0 EXP、100 Coin、完了数・達成目標数・連続数0、各スコア100です。再ログイン後も件数と残高を確認します。
5. 別のブラウザプロファイルでテストユーザー B を使い、相手の目標が表示されないことを確認します。RLS の最終検証は各ユーザーの JWT で実施してください。SQL Editor の管理者表示だけでは RLS の検証になりません。
6. 実機でスマホ幅、Google 側のキャンセル、Cookie 期限切れを確認します。アプリの通常・本番認証は Google 専用です。メールを使う開発環境のため DB 初期化は確認済みメールにも対応しています。本番は未使用の認証方式を無効化し、既存メールアカウントの扱いも確認してください。

## 4. 自動検証と公開

- `npm test` は認証ロジックと旧タスク・アバター契約のテストです。`npm run test:auth` はローカルの模擬 Supabase と実際の Next.js 開発サーバーで PKCE、Cookie、期限更新、取消、初期化失敗、画面遷移、ログアウトをテストします。開発サーバーとビルドは同じ .next を使用するため先に止めます。
- [DBテスト](../tests/p1-accounts.sql) は使い捨てのローカル PostgreSQL クラスタのみで `psql -X -v ON_ERROR_STOP=1 -f tests/p1-accounts.sql` を実行します。ロール・模擬 auth.users を作成するため実際の Supabase では実行禁止です。初期化失敗、再実行、2人のデータ分離、権限、未確認メールの拒否を確認します。
- Vercel は Settings → Environment Variables で公開用2変数をビルド前に設定します。開発フラグは追加しません。Supabase に本番 Site URL と正確な `https://公開ホスト/auth/callback` を登録し、Google Cloud に同じ HTTPS オリジンを追加します。プレビュー用プロジェクトで確認してから本番に進みます。コード・トークン・Cookie がアクセスログに残らないよう外部のログ設定も点検します。


旧スキーマとの互換性は、別の空の一時 PostgreSQL で `psql -X -v ON_ERROR_STOP=1 -v legacy=1 -f tests/p1-accounts.sql` を実行して確認します。SQL Editor ではこのテストを実行しないでください。
