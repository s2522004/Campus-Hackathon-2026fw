# Goal Evolution｜データベース設計書

版 v1.0 / 2026-12-17  
参照：[総合仕様](01_PRODUCT_SPEC.md)・[計算仕様](03_ALGORITHMS.md)・[引継ぎ](05_AVATAR_HANDOFF.md)

**設計状態：設計案（未適用）。** Supabase PostgreSQLを想定。Q1〜Q20から導かれる要件は確定、テーブル/カラム/型/DDL/APIの具体名は新規設計案であり、既存DB・リポジトリと照合して決定する。以下の26テーブルを段階的に導入し、必要なら補助テーブルを追加する。実行可能な完全マイグレーションではなく、実装LLMがマイグレーションに落とすための定義書である。

## 1. データ設計の原則

- Supabase Auth の auth.users.id (uuid) を主体とする。profiles.id は同じIDの主キー/外部キー。各ユーザーデータは owner_id を持つ。
- PKは原則 uuid（gen_random_uuid()）、外部キーにインデックス、日時は timestamptz、実施日/期間キーはユーザーのタイムゾーンを反映した date、金額/EXPは整数（累積は bigint）。snake_case、APIではcamelCaseへ変換してよい。
- タスク定義と実施枠（occurrence）を区別する。過去枠は生成当時の内容・評価・期日を保持し、後の編集で報酬や達成率を変えない。
- user_growth は読み取り用集約状態、EXP/Coin取引履歴が監査・再計算の正本。集約と履歴を同じトランザクションで更新する。
- 同一ユーザー間の参照のみ許可（owner_id と id の複合 UNIQUE/FK または同等の制約）。RLSだけで不正な親レコードの紐付けを防いだと考えない。
- 記録済みのタスク、目標の削除は原則論理削除/アーカイブ。報酬の正本と履歴を残す。アカウント消去時のDB/Storageの消去方針は別途定義。
- タスク1回の完了は1つの実施枠（または週回数枠）につき1回。完了/取り消しは履歴に残し、同一枠を再完了しても純増は1回分。
- 通貨は現実通貨と交換不可。負の帳簿残高を許容し、購入可能残高を max(0, net_coin) とする。債務は max(0, -net_coin)。
- AI生成JSON、アニメーション、進化選択・衣装/家具配置は構造化し検証。自由な任意JSONを無制限に信用しない。

## 2. 概念ER図

GitHub Markdown のMermaidで表示できる。線は主要FK概念（実DDLの完全表現ではない）。

```mermaid
erDiagram
    PROFILES ||--o{ GOALS : owns
    GOALS ||--o{ MILESTONES : contains
    PROFILES ||--o{ TASKS : owns
    GOALS o|--o{ TASKS : optional_parent
    MILESTONES o|--o{ TASKS : optional_parent
    TASKS ||--o{ TASK_OCCURRENCES : schedules
    GOALS ||--o{ PLAN_VERSIONS : versions
    PROFILES ||--|| USER_GROWTH : aggregates
    PROFILES ||--o{ EXP_HISTORY : ledger
    PROFILES ||--o{ COIN_TRANSACTIONS : ledger
    PROFILES ||--o{ REWARD_CLAIMS : entitlement
    PROFILES ||--o{ STREAKS : tracks
    PROFILES ||--o{ CONDITIONS : tracks
    GOALS o|--o{ CONDITIONS : goal_scope
    PROFILES ||--|| AVATARS : owns
    AVATARS ||--o{ AVATAR_EVOLUTIONS : unlocks
    GOALS ||--o{ AVATAR_EVOLUTIONS : source
    PROFILES ||--|| PARTNERS : selects
    PROFILES ||--o{ ROOM_LAYOUTS : arranges
    PROFILES ||--o{ ALBUM_ENTRIES : snapshots
    PROFILES ||--o{ USER_INVENTORY : owns
    ITEMS ||--o{ USER_INVENTORY : catalog
    USER_INVENTORY ||--o{ EQUIPPED_ITEMS : equips
    ITEMS ||--o{ WISHLISTS : desired
    PROFILES ||--o{ WISHLISTS : owns
    ANIMATION_CATALOG o|--o{ TASKS : animation
    PROFILES ||--o{ AI_CONVERSATIONS : owns
    AI_CONVERSATIONS ||--o{ AI_MESSAGES : contains
    PROFILES ||--o{ AI_SUGGESTIONS : owns
    PROFILES ||--o{ ACTIVITY_REPORTS : receives
```

## 3. テーブル定義案（26）

表の「必須」は原則 NOT NULL。? は NULL可。全ユーザー所有テーブルは owner_id uuid NOT NULL references profiles(id) と created_at timestamptz NOT NULL default now() を共通に持つ（profilesは例外）。更新されるテーブルには updated_at。カタログはowner_idなし。各IDや列名の変更は共通契約を更新してから実施。

### 3.1 ユーザー・目標・タスク（6）

| テーブル | 主なカラム（型・意味） | 制約・備考 |
|---|---|---|
| profiles | id uuid PK→auth.users, display_name text, timezone text, available_minutes int?, onboarding_completed bool, settings jsonb | timezoneはIANA名、初期 Asia/Tokyo は暫定。初回支給は一度のみ |
| goals | id uuid PK, owner_id, title text, description text?, category text, priority text, status text, deadline date?, criterion jsonb, current_metric numeric?, scale text, evolution_selection jsonb?, completed_at timestamptz?, archived_at timestamptz? | priority high/normal/low、status draft/active/paused/completed/archived、scale XS/S/M/L/XL。成果条件版を保存。進化案は許可カタログのみ |
| milestones | id uuid PK, owner_id, goal_id uuid, title text, criterion jsonb, sort_order int, due_date date?, status text, completed_at timestamptz? | goalとの同一所有者FK、status pending/completed/archived。独立した達成判定 |
| tasks | id uuid PK, owner_id, goal_id uuid?, milestone_id uuid?, kind text, title text, description text?, schedule jsonb, verification jsonb, estimated_minutes int, difficulty smallint, contribution smallint, ai_evaluation jsonb?, exp_reward int, condition_effects text[], animation_id text?, status text, version int, archived_at timestamptz? | kind goal/habit、goal型のみgoal_id必須、habitは任意。milestoneは同一goal必須。difficulty/contribution 1..5、EXP 10..100かつ10刻み。scheduleは型チェック。status active/paused/archived |
| task_occurrences | id uuid PK, owner_id, task_id uuid, occurrence_key text, schedule_version int, local_date date, period_start date, period_end date, slot_no int, due_at timestamptz?, time_zone text, status text, snapshot jsonb, actual_value numeric?, completed_at timestamptz?, completion_local_date date?, revision int | UNIQUE(task_id,occurrence_key)。snapshotにタスク名、目標・種別、報酬、条件、タグ、モーション、予定時刻を固定保存。status pending/completed/missed/overdue/skipped/paused/cancelled。週フリー回数は週終了後 missed、実施日は別途 |
| plan_versions | id uuid PK, owner_id, goal_id uuid, version int, source text, plan jsonb, status text, approved_at timestamptz? | UNIQUE(goal_id,version)、source manual/ai/mock、status draft/approved/rejected/superseded。過去の承認内容を保存 |

成果条件（criterion/verification）の例：
```json
{"type":"numeric","metric":"practice_score","operator":">=","target":80,"unit":"点"}
```
他に boolean（自己申告・結果型）、count（達成回数）、checklist を用意する案。数値には初期値、方向、単位、実績の観測日時を必要に応じ追加。健康目標について生体/体型の価値評価は行わない。

schedule JSON（暫定契約）：
```json
{"type":"weekday","startDate":"2026-12-17","endDate":null,"weekdays":[1,3,5],"slotsPerDay":1,"timezone":"Asia/Tokyo"}
```
type once/daily/weekday/weekly_quota/monthly/interval、ISO曜日1=月〜7=日、weekly_quotaは quota、monthlyは dayOfMonth、intervalは intervalDays。期間限定はendDate、1日複数回はslotsPerDay/任意slotLabel。日付変更・月末・履歴の詳細は計算書。

### 3.2 成長・報酬（6）

| テーブル | 主なカラム | 制約・備考 |
|---|---|---|
| user_growth | owner_id uuid PK, total_exp bigint, level int, net_coin bigint, completed_task_count bigint, completed_goal_count int, state_version bigint | EXP>=0、level 1..100、net_coinは負可。利用可能Coin/不足額はビューまたはAPIで算出。state_version単調増加 |
| exp_history | id uuid PK, owner_id, amount int, source_type text, source_id text, reward_claim_id uuid, operation_key text, reversal_of uuid?, occurred_at timestamptz | 正負・10刻み、UNIQUE(owner_id,operation_key)、reversal_ofに重複防止。行の直接更新禁止 |
| coin_transactions | id uuid PK, owner_id, amount bigint, source_type text, source_id text, reward_claim_id uuid?, item_id uuid?, operation_key text, reversal_of uuid?, occurred_at timestamptz | 支給は正、購入/訂正は負。UNIQUE(owner_id,operation_key)、reversal_of重複防止 |
| streaks | id uuid PK, owner_id, scope_type text, scope_key text, current_count int, best_count int, last_period_key text?, period_unit text | UNIQUE(owner_id,scope_type,scope_key)、scope_type task/goal/user、scope_keyは対象ID又は user 固定。値>=0 |
| reward_claims | id uuid PK, owner_id, reward_type text, source_key text, state text, exp_amount int, coin_amount int, item_ids uuid[]?, rule_version text, activation_seq int, granted_at timestamptz?, revoked_at timestamptz? | UNIQUE(owner_id,reward_type,source_key)、state active/revoked。再完了では同じclaimを再有効化し純増を防ぐ。秘密報酬の事前閲覧は禁止 |
| conditions | id uuid PK, owner_id, scope_type text, scope_key text, score int, last_period_key text?, consecutive_misses int, rule_version text | UNIQUE(owner_id,scope_type,scope_key)、dimension/goal/overall、score 0..100、初期100。対象外は計測なしとして扱う案 |

source_key 例：タスク occ:{uuid}、全達成 day:2026-12-17、レベル level:3、最終 goal:{goalId}、中間 milestone:{id}、streak:{scope}:{scopeKey}:{threshold}、初回 signup。訂正は元のclaimを取り消し、取引に反対符号を記録（削除しない）。解放済み報酬は他に有効な取得根拠があれば維持する。

### 3.3 アバター・パートナー（6）

| テーブル | 主なカラム | 制約・備考 |
|---|---|---|
| avatars | id uuid PK, owner_id uuid UNIQUE, base_config jsonb, equipped_evolution_by_slot jsonb, schema_version int | 1ユーザー1体。外見ベース、選択した恒久的進化だけ保存。コンディションは別 |
| avatar_evolutions | id uuid PK, owner_id, avatar_id uuid, goal_id uuid, part_slot text, variant_id text, config jsonb, reward_claim_id uuid, acquired_at timestamptz | UNIQUE(goal_id,part_slot,variant_id) 等、同一目標で重複解除を防止、装着前に所有確認 |
| partners | id uuid PK, owner_id uuid UNIQUE, species_id text, name text, personality_id text, config jsonb | 初期選択と後から変更可能な性格、別個の育成通貨なし |
| room_layouts | id uuid PK, owner_id, avatar_id uuid, name text, layout jsonb, is_active bool, schema_version int | 1つの有効レイアウト（部分UNIQUE）、レイアウト内の所有アイテム、配置範囲、個数を検証 |
| animation_catalog | id text PK, display_name text, asset_key text, target_object text?, duration_ms int, fallback_id text?, enabled bool | brush_teeth 等固定ID、サーバー側で許可。フロントは存在しなければ fallback |
| album_entries | id uuid PK, owner_id, avatar_id uuid, goal_id uuid?, reward_claim_id uuid?, trigger_type text, captured_at timestamptz, snapshot jsonb, image_path text?, comment text? | trigger initial/goal/level/streak/manual。自動撮影 trigger+source の重複を防ぐ。個人用Storage。訂正された自動記録は無効化表示または除外 |

snapshot はレンダラー版、asset manifest版、等価なアバター/装備/部屋/パートナー/状態の情報、当時のEXP/Lv/達成数を保存。現在の状態に依存しない。

### 3.4 ショップ（4）

| テーブル | 主なカラム | 制約・備考 |
|---|---|---|
| items | id uuid PK, code text UNIQUE, category text, asset_key text, name text, price_coin bigint?, unlock_level int, available_from timestamptz?, available_until timestamptz?, acquisition_type text, equip_slot text?, model_config jsonb, enabled bool | acquisition_type shop/level_shop/seasonal/reward/initial。価格非負、unlock_level 1..100。秘密品メタデータは公開カタログから除外 |
| user_inventory | id uuid PK, owner_id, item_id uuid, source_type text, source_key text, reward_claim_id uuid?, acquired_at timestamptz, status text | UNIQUE(owner_id,item_id,source_type,source_key)、active/revoked。所有有効根拠を集約。購入時は同一商品を二重購入しない（複数家具個数対応は未確定） |
| equipped_items | id uuid PK, owner_id, inventory_id uuid, target_type text, slot text, config jsonb | UNIQUE(owner_id,target_type,slot)、target_type avatar/partner/room_theme。無効な在庫を装備できない。家具座標はroom_layouts |
| wishlists | owner_id uuid, item_id uuid, created_at timestamptz | PK(owner_id,item_id)。任意・後期機能 |

### 3.5 AIコーチ（4）

| テーブル | 主なカラム | 制約・備考 |
|---|---|---|
| ai_conversations | id uuid PK, owner_id, goal_id uuid?, title text, status text | 本人のみ |
| ai_messages | id uuid PK, owner_id, conversation_id uuid, role text, content text, model text?, structured_payload jsonb? | role user/assistant、サイズ制限、送信前に最小化 |
| ai_suggestions | id uuid PK, owner_id, goal_id uuid?, suggestion_type text, base_plan_version int?, payload jsonb, status text, reason text?, expires_at timestamptz? | pending/accepted/declined/expired、承認時に古い版への変更を拒否/再生成 |
| activity_reports | id uuid PK, owner_id, period_type text, period_start date, period_end date, metrics jsonb, narrative text?, model text? | UNIQUE(owner_id,period_type,period_start)、計測値とAI文章を分離 |

## 4. インデックスと制約

- 各 owner_id、すべてのFKをINDEX。goals(owner_id,status,priority)、tasks(owner_id,status,goal_id)、task_occurrences(owner_id,local_date,status)、task_occurrences(task_id,period_start)、reward_claims(owner_id,reward_type,source_key)、各台帳(owner_id,occurred_at)、album_entries(owner_id,captured_at desc)。
- task_occurrences の同一実施枠キー、台帳の操作キー、reward_claims の論理報酬キーを UNIQUE で保護する。
- スケジュール変更後でも過去枠のキーを再利用しない。未来枠を無効化/再生成する場合は履歴とルール版を保持。
- 週フリー回数は quota 個のスロットに固定。完了要求時に未使用枠を原子的に確保する。
- 定義と履歴のクロスユーザー参照、milestoneのgoal不一致を複合FKで排除。親削除は原則RESTRICTまたは論理削除。
- 数値、文字列長、enum、JSONのスキーマをAPIとDBで検証する。EXP/Coinをクライアントの申告値から直接決定しない。

### 制約・RLSのSQL例（部分的な新規設計例）

以下は既存テーブルの有無を確認後、移行SQLに組み込む断片であり、単独で全機能は構築できない。既存データを削除しない。profiles/goals/tasks等が先に定義されている前提。

```sql
-- 親子の owner を揃える例
alter table public.goals
  add constraint goals_owner_id_id_uq unique (owner_id, id);
alter table public.tasks
  add constraint tasks_owner_id_id_uq unique (owner_id, id),
  add constraint tasks_goal_owner_fk foreign key (owner_id, goal_id)
    references public.goals (owner_id, id),
  add constraint tasks_kind_check check (kind in ('goal','habit')),
  add constraint tasks_goal_required check (kind <> 'goal' or goal_id is not null),
  add constraint tasks_eval_check check (
    estimated_minutes >= 0 and difficulty between 1 and 5
    and contribution between 1 and 5
    and exp_reward between 10 and 100 and exp_reward % 10 = 0
  );
alter table public.task_occurrences
  add constraint occurrences_owner_task_fk foreign key (owner_id, task_id)
    references public.tasks (owner_id, id),
  add constraint occurrences_slot_uq unique (task_id, occurrence_key);
alter table public.reward_claims
  add constraint rewards_once_uq unique (owner_id,reward_type,source_key);
alter table public.user_growth
  add constraint valid_growth check (total_exp >= 0 and level between 1 and 100);
create index if not exists occurrences_today_idx
  on public.task_occurrences (owner_id, local_date, status);

-- 本人のみ参照可能、更新は検証済みRPC経由の例
alter table public.task_occurrences enable row level security;
revoke all on public.task_occurrences from anon, authenticated;
grant select on public.task_occurrences to authenticated;
create policy occurrences_read_own on public.task_occurrences
  for select to authenticated using (owner_id = (select auth.uid()));
```

## 5. アクセス制御（Supabase）

設定方針：東京リージョン、Data API ON、自動API権限付与 OFF、RLS自動有効 ON（過去に推奨した方針。実際の設定値は確認要）。SQLで各テーブルのRLSと権限を明示する。RLSを有効にしただけで安全性は完成しない。

| 対象 | authenticated | anon | 書込経路 |
|---|---|---|---|
| profiles | 自分のみ SELECT。更新可能な設定のみ | 不可 | 検証済みAPI/RPC、初期化はサーバー |
| goals/milestones/tasks/plan_versions | 自分のみ SELECT | 不可 | サーバーAPI/RPCで所有者・過去履歴・評価を検証 |
| task_occurrences | 自分のみ SELECT | 不可 | スケジューラ・完了/取り消しRPCのみ |
| user_growth/台帳/streaks/reward_claims/conditions | 自分の公開可能な項目をSELECT | 不可 | 直接INSERT/UPDATE/DELETE禁止。報酬処理専用RPC |
| avatars/partners/room_layouts/equipped_items | 自分のみ SELECT | 不可 | 所有/解放条件を検証するAPI/RPC |
| items/animation_catalog | 許可済み公開カタログのみSELECT | 原則不可 | 管理者/シードのみ |
| user_inventory/avatar_evolutions | 自分の取得済みのみSELECT | 不可 | 購入・褒賞専用RPC |
| album_entries/wishlists/AI関連 | 自分のみSELECT | 不可 | API/RPC、必要なら所有者限定の明示ポリシー |

- SECURITY DEFINER RPC を使用する場合は固定 search_path（例：空文字列＋完全修飾名）、auth.uid() を内部確認し actor_id を信用しない。PUBLIC/anonの実行権限を取り消し、必要な authenticated（またはサーバー専用ロール）だけに execute を付与。関数/ロールの所有者・権限・テストをレビュー。service_role/secretはRLSをバイパスできるのでサーバーでのみ管理し、本来の認証/所有権検証を省かない。
- Storage：album画像や個人アセットは非公開バケット、owner_id prefix を検証、本人のみ署名URLを取得。公開してよい共通GLB等だけ別バケット/CDN。
- シークレット報酬は達成前の公開items/ビューから除外し、獲得後の本人にのみ詳細を返す。

## 6. 原子処理・API契約

次は候補API。現行Next.js構成に合わせRoute Handler / Server Action / RPCの境界を決定する。全操作はログイン本人をサーバーで導出する。

| メソッド/候補パス | 入力（概要） | 結果 |
|---|---|---|
| GET /api/goals | フィルター | 本人目標一覧 |
| POST /api/goals | 基本情報、承認済み計画 | goal、version |
| PATCH /api/goals/:id | 新設定、baseVersion | 確定版、変更履歴 |
| POST /api/goals/:id/complete | 実績、確認 | 達成・報酬・進化イベント |
| POST /api/milestones/:id/complete | 実績、確認 | 中間達成 |
| POST /api/tasks | 定義・評価・頻度 | システム算出EXP等 |
| PATCH /api/tasks/:id | 編集、version | 新版（過去枠は不変） |
| GET /api/tasks/today | ローカル日付 | 今日の枠+週フリー残回数、習慣との区分 |
| POST /api/occurrences/:id/complete | operationId, actualValue? | growth、events、occurrence |
| POST /api/occurrences/:id/undo | operationId | growth、events、occurrence |
| POST /api/occurrences/:id/skip | operationId, reason? | 更新された状態 |
| GET /api/growth | なし | AvatarGrowthData |
| GET /api/avatar | なし | アバター構成・部屋・パートナー・所持/装備 |
| POST /api/shop/purchase | operationId,itemId | 残高、所有品、events |
| PATCH /api/avatar/equipment | version,選択内容 | 結果構成 |
| POST /api/album | snapshot参照、画像 | entry |
| POST /api/ai/questions, /plan, /review, /chat | 必要最小限の情報 | 検証済み提案、エラー |
| POST /api/ai/suggestions/:id/accept | basePlanVersion | 反映済み計画 |

### タスク完了トランザクション（擬似処理）

1. actor=auth.uid()、本人のuser_growthと当該occurrenceを統一順序でロック。operationIdの処理結果を照合（必要なら操作要求/応答を保存する追加テーブル）。
2. pending/overdue等の許可状態か、期限/週回数/実績・snapshotを検証。
3. 完了記録付与、基本claimを有効化しEXP/Coin台帳へ追記。
4. 全タスク達成・streak・level等の派生claimを再計算。各報酬に一意キー。レベル報酬はEXPを出さない。
5. 条件値を再計算、user_growthとstate_version更新。
6. コミット成功後に状態と一意のイベントIDを返す。演出はDBトランザクション外で処理し失敗しても記録は消さない。

取り消しも同様にロックし、サーバー側で同じローカル日かを確認。claim/台帳は反対取引で訂正、関連報酬を再評価、購入済み在庫を維持。購入は同じgrowth行をロックし、価格・レベル・期間・所有・残高確認後に取引と在庫を同時更新。通信再試行・同時操作で二重計上しない。

[暫定] durable event outboxは必要に応じ補助テーブルで導入。リアルタイム通知の失敗はGET /api/growth による再同期で吸収。イベントは演出のみで、クライアントが報酬の正本を更新しない。

## 7. マイグレーション手順（提案）

1. 現行DBのスキーマ・RLS・権限・マイグレーション履歴を取得し、既存テーブルと差分を把握。既存データをバックアップ。
2. profiles、goals、milestones、tasks、plan_versions、task_occurrences と基本RLS。
3. 成長/台帳/claim/streak/conditionのテーブルとRPC。初期化を冪等にし100 Coinを一度だけ付与。
4. アバターの共通契約・カタログ/在庫/装備・部屋/パートナー/アルバム、必要なStorage policy。
5. AIテーブルと提案・承認RPC。機密・利用上限、失敗時の回復。
6. 開発DBでRLS・同時実行・復元・ロールバック/前進修正を確認し、本番適用の承認を得る。

未確定：現行スキーマ、実際のRLS、全カラムの最終型、関数実装、イベント永続化、削除と保管期間、写真の有無、家具複数所有。DDL全量と本番実行は現物調査後に行う。
