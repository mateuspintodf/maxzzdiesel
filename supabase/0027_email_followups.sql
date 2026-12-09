-- Automatic follow-ups after a campaign: rules written by marketing, switched on by a superadmin.
-- Each rule sends a template (with the parts the person looked at in place of {{viewed}}) to the recipients of a campaign
-- who did something (clicked, saw parts) and sent no quote, a few days later. Sends go through the normal campaign machinery:
-- one child campaign per rule and source campaign, so the report, robots filter and call list work the same way.
create table if not exists public.email_followups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  source_id uuid references public.email_campaigns(id) on delete set null,   -- null: every campaign sent from now on
  wait_days int not null default 3 check (wait_days between 1 and 21),
  rule text not null default 'viewed_no_quote',                             -- viewed_no_quote | clicked_no_quote | opened_no_click
  template_id uuid references public.email_campaigns(id) on delete set null,
  max_parts int not null default 6 check (max_parts between 1 and 12),
  active boolean not null default false,
  approved_by text, approved_at timestamptz,
  created_by text, updated_by text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  last_run_at timestamptz
);
alter table public.email_followups enable row level security;
alter table public.email_campaigns add column if not exists followup_id uuid references public.email_followups(id) on delete set null;
alter table public.email_campaigns add column if not exists source_id uuid references public.email_campaigns(id) on delete set null;
alter table public.email_sends add column if not exists parts text[];
create unique index if not exists email_campaigns_followup_source on public.email_campaigns (followup_id, source_id) where followup_id is not null;
