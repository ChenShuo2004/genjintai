begin;
drop function if exists public.set_review_legacy_pack_done(text, boolean);
drop table if exists public.review_legacy_pack_status;
commit;
