-- ============================================================================
-- Goal Evolution Supabase (PostgreSQL) スキーマ定義
-- ============================================================================
-- 拡張性を考慮し、アバター設定(avatar_config)やAI対話コンテキスト(ai_context)は
-- JSONB 型として柔軟に項目を追加できる設計としています。

create extension if not exists "pgcrypto";

-- 1. ユーザープロフィール・アバター・成長データ
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'チャレンジャー',
  total_exp integer not null default 0 check (total_exp >= 0),
  avatar_config jsonb not null default '{
    "skinColor": "#f5cba7",
    "hairStyle": "short",
    "hairColor": "#2c221e",
    "outfitColor": "#4f46e5",
    "eyeColor": "#1e293b",
    "accessory": "none",
    "equippedItems": {}
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. 目標テーブル
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  category text not null default 'other',
  description text not null default '',
  deadline date,
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  ai_context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. 中間目標（マイルストーン）
create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  title text not null,
  target_date date,
  sort_order integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'completed')),
  created_at timestamptz not null default now()
);

-- 4. タスクテーブル（ユーザーが承認・編集して登録したタスク）
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  milestone_id uuid references public.milestones (id) on delete set null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text not null default '',
  frequency_type text not null check (frequency_type in ('daily', 'weekly', 'once', 'deadline')),
  due_date date,
  difficulty text not null default 'normal' check (difficulty in ('easy', 'normal', 'hard')),
  exp_reward integer not null default 30 check (exp_reward >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. タスク完了履歴（継続リセットを強制しない積み上げ型記録）
create table if not exists public.task_logs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  period_key text not null,
  exp_earned integer not null default 0,
  completed_at timestamptz not null default now(),
  unique (task_id, period_key)
);

-- 6. EXP 変動履歴（報酬調整・ボーナス等の将来拡張用）
create table if not exists public.exp_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source_type text not null,
  source_id text not null,
  exp_delta integer not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

-- 7. AI 計画作成・振り返りセッション履歴（Phase 2 AI継続サポート用）
create table if not exists public.ai_planning_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  goal_id uuid references public.goals (id) on delete cascade,
  questions_json jsonb not null default '[]'::jsonb,
  answers_json jsonb not null default '{}'::jsonb,
  proposed_plan_json jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'approved', 'discarded')),
  created_at timestamptz not null default now()
);

-- Row Level Security (RLS) 有効化
alter table public.profiles enable row level security;
alter table public.goals enable row level security;
alter table public.milestones enable row level security;
alter table public.tasks enable row level security;
alter table public.task_logs enable row level security;
alter table public.exp_logs enable row level security;
alter table public.ai_planning_sessions enable row level security;

create policy "Users can manage own profile"
  on public.profiles for all using (auth.uid() = id);

create policy "Users can manage own goals"
  on public.goals for all using (auth.uid() = user_id);

create policy "Users can manage milestones of own goals"
  on public.milestones for all
  using (exists (select 1 from public.goals g where g.id = goal_id and g.user_id = auth.uid()));

create policy "Users can manage own tasks"
  on public.tasks for all using (auth.uid() = user_id);

create policy "Users can manage own task_logs"
  on public.task_logs for all using (auth.uid() = user_id);

create policy "Users can view own exp_logs"
  on public.exp_logs for all using (auth.uid() = user_id);

create policy "Users can manage own ai_planning_sessions"
  on public.ai_planning_sessions for all using (auth.uid() = user_id);
