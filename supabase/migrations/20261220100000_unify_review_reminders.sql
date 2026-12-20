begin;
-- The MD reminder job now sends one combined daily card for writing and packing.
select cron.unschedule(jobid)
from cron.job
where jobname='genjintai-review-schedule-reminder';
commit;
