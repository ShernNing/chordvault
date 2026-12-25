-- Daily cap for the identify-song edge function. Each listen is a paid API call
-- and sign-up is open, so cap it per user and across the whole app.

create table if not exists public.identify_requests (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists identify_requests_created_idx on public.identify_requests (created_at);

-- No policies: only the function below touches it.
alter table public.identify_requests enable row level security;
revoke all on public.identify_requests from anon, authenticated;

create or replace function public.claim_identify_request()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'claim_identify_request: not authenticated' using errcode = '42501';
  end if;
  -- Serialise claims so parallel requests can't all slip under the cap.
  perform pg_advisory_xact_lock(hashtext('claim_identify_request'));
  delete from public.identify_requests where created_at < now() - interval '1 day';
  if (select count(*) from public.identify_requests where user_id = auth.uid()) >= 30
     or (select count(*) from public.identify_requests) >= 200 then
    return false;
  end if;
  insert into public.identify_requests (user_id) values (auth.uid());
  return true;
end;
$$;

revoke all on function public.claim_identify_request() from public, anon;
grant execute on function public.claim_identify_request() to authenticated;
