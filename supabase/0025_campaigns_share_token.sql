-- secret preview link for a campaign that is not public yet (superadmin turns it on and off)
alter table public.campaigns add column if not exists share_token text;
