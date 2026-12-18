-- Dedicated disposable DB after migration 005 with p3-rewards.sql fixture. Applies 006 itself.
\set ON_ERROR_STOP on
set test.uid='11111111-1111-1111-1111-111111111111';
update public.account_state set revision=revision+1,
  snapshot=snapshot||jsonb_build_object('goals',(select jsonb_agg(jsonb_build_object(
    'id',x,'userId',auth.uid(),'title',x,'status',x,'archivedFrom',case when x='archived' then 'completed' end))
    from unnest(array['active','completed','archived']) x),
    'tasks',(select jsonb_agg(jsonb_build_object('id',x,'userId',auth.uid(),'goalId',x,'isActive',true,
      'title',x,'frequencyType','once','expReward',15)) from unnest(array['active','completed','archived']) x),
    'taskLogs',(select jsonb_agg(jsonb_build_object('id',x,'userId',auth.uid(),'taskId',x,
      'periodKey','once','completedAt',now())) from unnest(array['active','completed','archived']) x))
  where user_id=auth.uid();
\ir ../supabase/migrations/202612180006_goal_rewards.sql
set role authenticated;
do $$
declare s jsonb;
begin
  if exists(select from public.reward_claims where reward_type='goal_final') then raise exception 'retroactive'; end if;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{goals}',
    (select jsonb_agg(g||'{"status":"active"}') from jsonb_array_elements(snapshot->'goals') g)) where user_id=auth.uid();
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{goals}',
    (select jsonb_agg(g||'{"status":"completed","rewardSize":"S"}') from jsonb_array_elements(snapshot->'goals') g))
    where user_id=auth.uid() returning snapshot into s;
  if (select count(*) from public.reward_claims where reward_type='goal_final')<>1 or
    not exists(select from public.reward_claims where reward_type='goal_final' and source_key='active' and exp_amount=300)
    then raise exception 'legacy eligibility'; end if;
end$$;
