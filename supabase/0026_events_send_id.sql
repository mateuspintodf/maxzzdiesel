-- Portal and site events that came from a marketing e-mail click carry the recipient (email_sends.id),
-- so the campaign report can show what each person did after clicking.
alter table public.events add column if not exists send_id uuid;
create index if not exists events_send_id_idx on public.events (send_id) where send_id is not null;
