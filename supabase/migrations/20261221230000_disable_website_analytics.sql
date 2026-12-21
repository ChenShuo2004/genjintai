begin;

do $$
declare job record;
begin
  for job in select jobid from cron.job where jobname = 'genjintai-website-analytics-sync' loop
    perform cron.unschedule(job.jobid);
  end loop;
end;
$$;

drop function if exists public.configure_website_analytics_cron(text);

commit;
