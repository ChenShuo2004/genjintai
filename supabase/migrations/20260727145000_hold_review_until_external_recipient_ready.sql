begin;

-- “思考中”是外部租户成员。完成机器人对外共享与用户确认前，
-- 暂停 22:00 回看任务，避免每天产生注定失败的投递。
do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid
    from cron.job
    where jobname = 'genjintai-feishu-review-reminder'
  loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$$;

commit;
