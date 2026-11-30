-- Gallery of the pictures sent to the e-mail designer, so they can be used again. The files stay in the public photo store;
-- a picture taken out of the gallery is only hidden, because e-mails already sent still point to it.
create table if not exists public.email_images (
  url text primary key,
  name text,
  width int,
  height int,
  bytes int,
  hidden boolean not null default false,
  uploaded_by text,
  created_at timestamptz not null default now()
);
create index if not exists email_images_created_at on public.email_images (created_at desc);
alter table public.email_images enable row level security;
