-- A price campaign is written as a draft, sent for approval and only shows to customers once a superadmin approves it.
-- Campaigns that existed before this change keep running: they count as approved.
alter table public.campaigns add column if not exists status text not null default 'approved';
alter table public.campaigns add column if not exists submitted_by text;
alter table public.campaigns add column if not exists submitted_at timestamptz;
alter table public.campaigns add column if not exists approved_by text;
alter table public.campaigns add column if not exists approved_at timestamptz;
alter table public.campaigns add column if not exists review_note text;
alter table public.campaigns drop constraint if exists campaigns_status_check;
alter table public.campaigns add constraint campaigns_status_check check (status = any (array['draft'::text, 'review'::text, 'approved'::text]));
