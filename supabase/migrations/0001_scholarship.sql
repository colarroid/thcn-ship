-- The Hope Nation Church Scholarship: applications, their history, and the admin accounts.
-- Run once in the Supabase SQL editor (or with the Supabase CLI).
--
-- Only the server touches these tables, with the service role key. Row level security is on with
-- no policies, so the public (anon) and signed-in (authenticated) API roles can read nothing.

create extension if not exists pgcrypto;

-- THNC-0001, THNC-0002, …
create sequence if not exists public.application_ref_seq;

create table if not exists public.applications (
  id                uuid primary key default gen_random_uuid(),
  ref               text not null unique default ('THNC-' || lpad(nextval('public.application_ref_seq')::text, 4, '0')),
  status            text not null default 'new'
                    check (status in ('new', 'in_review', 'shortlisted', 'awarded', 'declined')),
  awarded_category  text check (awarded_category in ('fees', 'laptop', 'internship')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  -- copied out of answers for listing, searching and sorting
  full_name         text not null default '',
  email             text not null default '',
  phone             text not null default '',
  level             text not null default '',
  faculty           text not null default '',
  department        text not null default '',
  opportunities     text[] not null default '{}',   -- in the applicant's order of preference

  -- normalised identity, one application per student (any one of these matching = duplicate)
  email_key         text not null default '',
  phone_key         text not null default '',
  matric_key        text not null default '',
  jamb_key          text not null default '',

  answers           jsonb not null,
  files             jsonb not null default '{}'::jsonb,
  email_sent        boolean not null default false
);

create unique index if not exists applications_email_key_uq  on public.applications (email_key)  where email_key  <> '';
create unique index if not exists applications_phone_key_uq  on public.applications (phone_key)  where phone_key  <> '';
create unique index if not exists applications_matric_key_uq on public.applications (matric_key) where matric_key <> '';
create unique index if not exists applications_jamb_key_uq   on public.applications (jamb_key)   where jamb_key   <> '';
create index if not exists applications_status_idx  on public.applications (status);
create index if not exists applications_created_idx on public.applications (created_at desc);

create table if not exists public.application_events (
  id              bigint generated always as identity primary key,
  application_id  uuid not null references public.applications (id) on delete cascade,
  created_at      timestamptz not null default now(),
  actor           text not null,
  kind            text not null check (kind in ('created', 'status', 'note', 'email')),
  from_status     text,
  to_status       text,
  body            text
);
create index if not exists application_events_app_idx on public.application_events (application_id, created_at);

create table if not exists public.admins (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique check (email = lower(email)),
  name           text not null default '',
  password_hash  text not null,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  last_login_at  timestamptz
);

alter table public.applications       enable row level security;
alter table public.application_events enable row level security;
alter table public.admins             enable row level security;

-- New Supabase projects no longer grant table access by default: grant the server role explicitly,
-- and make sure the public API roles have nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.applications, public.application_events, public.admins to service_role;
grant usage, select on sequence public.application_ref_seq to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on public.applications, public.application_events, public.admins from anon, authenticated;
revoke all on sequence public.application_ref_seq from anon, authenticated;

-- Tell the API to see the new tables straight away.
notify pgrst, 'reload schema';
