-- Unclaimed pages: a Channel can exist before its owner does.
-- The page is kept as a private draft (nobody can see it through the public site) and is only
-- shown at /claim/<token>, a private link that is emailed to the business.

-- Safe to run twice. If owner_id already allows empty, this does nothing.
alter table public.channels alter column owner_id drop not null;

create table if not exists public.channel_claims (
  channel_id integer primary key references public.channels(id) on delete cascade,
  token text not null unique,
  source text,              -- where the page came from, e.g. 'admin_test' or 'hq_prospect'
  source_ref text,          -- the record id in that source
  google_rating numeric(2,1),
  google_rating_count integer,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  claimed_by uuid references auth.users(id) on delete set null
);

-- Row security on with no policies on purpose: only server code that holds the service key can read or write this table.
alter table public.channel_claims enable row level security;
