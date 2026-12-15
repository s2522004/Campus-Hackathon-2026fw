-- ============================================================================
-- アバター生成・進化機能（担当B）用スキーマ
-- schema.sql を実行した後に実行する。
--
-- 現在アプリは localStorage（src/lib/storage/avatarStore.ts）で動いている。
-- Supabase 連携を有効にするときに、このテーブルと Storage を使う。
-- 3D アバターの見た目は profiles.avatar_config（schema.sql）に保存済み。
-- ============================================================================

-- 1. 理想の姿の設定（1ユーザー1件）
create table if not exists public.avatar_ideal_settings (
  user_id             uuid primary key references public.profiles (id) on delete cascade,
  current_description text not null default '',
  ideal_description   text not null default '',
  style               text not null default 'anime' check (style in ('anime', 'chibi', 'realistic')),
  -- 本人写真の Storage パス（avatars バケット内）
  reference_photo_path text,
  updated_at          timestamptz not null default now()
);

-- 2. 進化段階ごとの生成画像（段階ごとに最新1枚）
--    stage_id は PROGRESSION_CONFIG.evolutionStages[].id（seedling / challenger / achiever / master）
create table if not exists public.avatar_stage_images (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  stage_id    text not null,
  image_path  text not null,  -- Storage パス
  provider    text not null check (provider in ('gemini', 'openai', 'local-mock')),
  prompt      text not null default '',
  created_at  timestamptz not null default now(),
  unique (user_id, stage_id)
);

-- 3. 進化の履歴（成長記録画面での振り返り用）
create table if not exists public.avatar_evolution_logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  from_stage_id  text,
  to_stage_id    text not null,
  level          integer not null,
  total_exp      integer not null,
  created_at     timestamptz not null default now()
);

create index if not exists avatar_evolution_logs_user_idx
  on public.avatar_evolution_logs (user_id, created_at desc);

-- RLS（自分のデータだけ読み書きできる）
alter table public.avatar_ideal_settings enable row level security;
alter table public.avatar_stage_images enable row level security;
alter table public.avatar_evolution_logs enable row level security;

create policy "Users can manage own avatar_ideal_settings"
  on public.avatar_ideal_settings for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users can manage own avatar_stage_images"
  on public.avatar_stage_images for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users can manage own avatar_evolution_logs"
  on public.avatar_evolution_logs for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Storage: 本人写真を含むので非公開バケット。パスは `{user_id}/...` で始める
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', false)
on conflict (id) do nothing;

create policy "Users can manage own avatar files"
  on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
