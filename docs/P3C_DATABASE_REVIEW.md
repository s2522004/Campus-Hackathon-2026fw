# P3-C 全達成・連続記録の移行

対象はP3-B適用済みの開発用Supabaseです。利用者から開発用Supabaseへの適用と動作確認の報告がありました。適用済みの場合は再実行しないでください。既存のP3-B移行SQLは再実行しません。

## 1. 読み取り専用の確認

プロジェクトと復元可能なバックアップを確認し、SQL Editorで次を実行します。

```sql
select to_regprocedure('public.record_task_reward(jsonb)') as base_rpc,
       to_regclass('public.streak_periods') as periods,
       to_regprocedure('public.ge_record_base(jsonb)') as internal_rpc,
       (select count(*) from public.user_growth g
         where g.total_exp<>(select coalesce(sum(amount),0) from public.exp_history e where e.owner_id=g.owner_id)
            or g.net_coin<>(select coalesce(sum(amount),0) from public.coin_transactions c where c.owner_id=g.owner_id)
            or g.level<>public.ge_level(g.total_exp)) as mismatches,
       (select count(*) from public.profiles p where nullif(p.timezone,'') is not null
        and not exists(select from pg_timezone_names z where z.name=p.timezone)) as invalid_zones;
```

初回は base_rpc が record_task_reward(jsonb)、periods と internal_rpc が NULL、mismatches と invalid_zones が0であることを確認します。違う場合は実行を止め、適用状況を確認してください。

## 2. 適用と確認

1. チームの書き込みを止め、[202612180002_streak_rewards.sql](../supabase/migrations/202612180002_streak_rewards.sql) の全文だけを1回実行します。tests 以下は開発用Supabaseを含め共有環境では実行しません。
2. 手順1の照会で periods が streak_periods、internal_rpc が ge_record_base(jsonb)、異常件数がともに0であることを確認します。公開RPCの名前は変わりません。
3. 最新のアプリを再読み込みし、テストアカウントで「毎日」の習慣を保存します。最初の更新から集計を始めます。過去の連続記録の遡及計算はしません。当日分は移行前に完了した分も含めて再評価します。
4. 他の当日指定の予定がなく、レベルや節目の報酬がない状態で60 EXPの習慣を完了すると、合計90 EXP・16 Coinが増えます。取り消すと元に戻り、再達成後に当日分の予定を追加すると30 EXP・10 Coinが一旦差し引かれます。追加分を休息にすると再付与されます。再ログイン後の残高と履歴を確認します。
5. 問題があれば書き込みを止め、エラー内容と手順1の結果を確認します。移行ファイルはトランザクション単位です。適用済みの関数や台帳を削除しないでください。

## 集計範囲

- DBの基準日は profiles.timezone を使い、未設定なら Asia/Tokyo です。端末の現地日付と異なる場合、ホームの予定とボーナスの対象日がずれる可能性があります。
- 完了、取消、通常の予定編集で集計します。日付をまたいだ場合は次回保存時に以前の予定から空白期間を集計します。定期実行ジョブは使用しません。週の途中の休息で残りの週ノルマは消えません。
- 週内自由枠は実施日に全体の活動として数えます。全達成の対象には含めません。単発は期限日に未完了だった分と同日完了分を数え、期限前に完了済みのものは除外します。
- 100日到達時は初回の報酬履歴に印を付け、完了時にメッセージを表示します。専用3D演出、アルバム、限定品は含みません。

## 一時DBの検証

使い捨ての空のPostgreSQLに限り、[P3-Bの開発用テスト](P3B_DATABASE_REVIEW.md)の後で次を実行します。

```sh
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/202612180002_streak_rewards.sql -f tests/p3c-streaks.sql
```
