-- One saved Google connection per Channel, so booking confirmations can go out from the owner's
-- own Gmail (gmail.send only: it can send, it cannot read anything). Off for everyone until an
-- owner presses Connect Google. The refresh token is stored encrypted by the app, never in plain text.
-- RLS is on with no policies: only the server (service role) can read or write this table.
create table if not exists public.channel_google_connections (
  channel_id integer primary key references public.channels(id) on delete cascade,
  google_email text not null,
  refresh_token_enc text not null,
  scope text not null,
  enabled boolean not null default true,
  last_error text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.channel_google_connections enable row level security;
