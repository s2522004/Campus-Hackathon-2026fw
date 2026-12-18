# P3-B 報酬台帳の移行レビュー

2026-12-18 に開発用Supabaseへの適用と動作確認について利用者から報告あり。適用済みの環境で再実行しないでください。対象は F03・F04 です。

## 適用前の確認

認証基盤P1と既存の `account_state` が必要です。テストSQLをSupabaseに貼り付けないでください。
対象プロジェクトと復元可能なバックアップを確認し、SQL Editorで次の集計だけを実行します。

```sql
select to_regclass('public.exp_history') as ledger,
       to_regprocedure('public.record_task_reward(jsonb)') as record_rpc;
select count(*) as accounts,
       count(*) filter(where g.owner_id is null) as missing_growth,
       count(*) filter(where coalesce(a.snapshot#>>'{profile,totalExp}','') !~ '^[0-9]{1,15}$') as invalid_exp,
       max((a.snapshot#>>'{profile,totalExp}')::numeric) as highest_imported_exp
from public.account_state a left join public.user_growth g on g.owner_id=a.user_id;
select count(*) filter(where total_exp<>0 or level<>1) as existing_progress,
       count(*) filter(where net_coin<>(select coalesce(sum(amount),0)
         from public.coin_transactions c where c.owner_id=g.owner_id)) as coin_mismatch
from public.user_growth g;
select count(*) filter(where t->>'userId' is distinct from a.user_id::text) as wrong_owner,
       count(*) filter(where not t ? 'evaluation' and
         (coalesce(t->>'expReward','') !~ '^[0-9]{1,3}$' or (t->>'expReward')::numeric>500)) as invalid_legacy
from public.account_state a cross join lateral jsonb_array_elements(a.snapshot->'tasks') t;
```

初回適用時は ledger と record_rpc が null、異常件数がすべて0であることを確認します。エラーが出たら原因を調べます。すでに関数・台帳が存在する場合は再適用しません。移行前の累積EXPや旧報酬は本人が編集可能だったため、異常値は事前に調査してください。過去の正当性までは自動検証できません。

## 移行手順（承認後）

1. 書き込みを止め、[202612180001_reward_ledger.sql](../supabase/migrations/202612180001_reward_ledger.sql) を検証用プロジェクトで一度だけ実行します。新旧のAPIを混在させず、P3-Bのアプリを起動します。PostgRESTのスキーマ反映後に確認します。
2. 冒頭の照会で関数と台帳が存在することを確認します。本人の累積EXPとCoin残高を移行前と比較します。既存の初回支給は再発行しません。過去の完了・到達済みレベルには遡及付与しません。
3. 例として190 EXP・100 Coinから60 EXPの新規タスクを達成すると、250 EXP・Lv.2・126 Coinになります。取り消すと190 EXP・Lv.1・100 Coinに戻ります。再達成、再ログイン、別アカウントの分離も確認します。
4. 以下の不一致が0件か確認します。SQL適用中にエラーが発生した場合はトランザクションをロールバックします。適用後の不具合は書き込みを止め、台帳を残して修正します。旧APIは保護後の完了記録を直接更新できません。

```sql
select count(*) as mismatches from public.user_growth g
where g.total_exp<>(select coalesce(sum(amount),0) from public.exp_history e where e.owner_id=g.owner_id)
   or g.net_coin<>(select coalesce(sum(amount),0) from public.coin_transactions c where c.owner_id=g.owner_id)
   or g.level<>public.ge_level(g.total_exp);
```

## 保存の範囲

- `record_task_reward` は認証UIDを取り、本人の状態と成長行をロックします。評価・予定・実績・取消期限をDBで判定し、報酬、台帳、残高、完了ログを同じトランザクションで更新します。残高不足でも取消を許可します。
- 一般編集では本人の目標・タスク・プロフィール編集を維持し、完了記録、累積EXP、旧報酬額の変更をトリガーで拒否します。新規タスクの自己申告、評価の変更や端末タイムゾーンの申告自体は可能です。実際の行動を証明する仕組みはありません。
- APIは関数未登録の応答（PGRST202）に限りP3-A互換処理を使います。移行前の完了はCoin対象外です。DBで拒否された操作を旧経路で再実行しません。ローカルデモはEXPのみです。
- 新規の評価済みタスクはEXP÷10、旧タスクは切り捨て、移行時のレベルを超える新しいレベルごとに20 Coinです。日次全達成、連続達成、アイテム、ショップは未接続です。

## 開発用テスト

空の使い捨てPostgreSQLクラスタでのみ、次の順番で実行します。実際のSupabaseでは実行しません。

```sh
psql -X -v ON_ERROR_STOP=1 -f tests/p1-accounts.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/account_state.sql
psql -X -v ON_ERROR_STOP=1 -f tests/p3-rewards.sql
```

最後のファイルが移行SQLと tests/p3-checks.sql を読み込みます。操作の再送、ユーザー分離、直接更新拒否、障害時のロールバック、負残高の相殺、旧記録の取消を検査します。
