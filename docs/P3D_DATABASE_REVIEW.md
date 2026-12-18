# P3-D コンディションの移行と確認

開発用SupabaseのP3-C適用済み環境が対象です。P3-B・P3-Cを再実行しないでください。P3-Dは一時PostgreSQLで検証しました。利用者から対象環境での適用・動作確認の報告あり。適用済みなら再実行は不要です。

## 1. 読み取り専用の確認

対象プロジェクトと復元可能なバックアップを確認し、SQL Editorで次を実行します。

```sql
select exists(select from pg_trigger where tgrelid='public.account_state'::regclass
  and tgname='zz_apply_streaks' and tgenabled in ('O','A')) as p3c,
  exists(select from pg_constraint where conrelid='public.conditions'::regclass
  and conname='conditions_check') as old_check,
  to_regclass('public.condition_days') as days,
  to_regprocedure('public.ge_apply_conditions()') as new_function,
  (select count(*) from public.user_growth g where
    (select count(*) from public.conditions c where c.owner_id=g.owner_id
      and c.scope_type in ('dimension','overall'))<>6) as missing_axes;
```

初回は p3c と old_check が true、days と new_function が NULL、missing_axes が0であることを確認します。一致しない場合は適用せず、結果を確認します。

## 2. 適用と実機テスト

- 書き込みを止め、[202612180003_conditions.sql](../supabase/migrations/202612180003_conditions.sql) の全文を一度だけ実行します。既存の conditions のチェック制約を目標にも対応するものに置き換えます。既存の報酬やログを削除する処理はありません。
- 手順1を再実行します。p3c は true、old_check は false、days は condition_days、new_function は ge_apply_conditions()、missing_axes は0になります。
- ホームを再読み込みし、目標タスクを保存します。目標への取り組みが初期選択され、習慣は未選択です。任意の項目を追加し、ホームに総合と項目別、目標詳細に目標別の数値が出ることを確認します。表示は適用後の最初の更新からです。
- 初期値は100です。満点で達成しても100のままです。テスト用の毎日タスクを未完了で翌日まで残し、翌日に開くと最初の未達成で該当項目が95になります。他に関連記録がない場合、達成で100、当日の取消で95に戻ります。
- P3-Cと同じくプロフィールのタイムゾーン（未設定時は東京時間）で、次回の保存時に前日までの結果を確定します。導入前の未達成は遡って計上しません。購入による回復はありません。

## ローカルテスト

使い捨てPostgreSQLでのみ、P3-Bのテスト用初期化とP3-C移行後に実行します。共有Supabaseで tests のSQLを実行しないでください。

```sh
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/202612180003_conditions.sql -f tests/p3c-streaks.sql -f tests/p3d-conditions.sql
```
