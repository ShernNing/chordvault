-- Song finding no longer uses a paid service, so its daily request counter goes.
-- These rows only ever held who asked and when. No songs, parts or licks here.
drop function if exists public.claim_identify_request();
drop table if exists public.identify_requests;
