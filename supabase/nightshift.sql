-- Night Shift (the animated series page, nightshift.html). Run once in Supabase → SQL Editor → New query → paste → Run.
-- Safe to re-run. Needs supabase/schema.sql first (profiles, is_admin).
--
-- Adds:
--   ns_episodes   the episode list. status: draft (only you see it) · early (listed; only supporters can play) · public (everyone)
--   ns_supporters who tipped while signed in. They can play early episodes. Filled by the Stripe webhook, or by you in Admin.
--   ns_tip_links  the four tip buttons ($3, $6, $9, custom) → Stripe Payment Links
--   ns_pitches    "Put your character in the store" submissions (anyone can send; only you can read)
--   storage buckets: ns-videos (PRIVATE: plays only through the rules below) and ns-covers (public stills)

create table if not exists public.ns_episodes (
  id          text primary key,
  number      int  not null check (number between 0 and 9999),
  title       text not null check (char_length(title) <= 80),
  teaser      text not null default '' check (char_length(teaser) <= 200),
  length      text not null default '' check (char_length(length) <= 10),
  status      text not null default 'draft' check (status in ('draft','early','public')),
  video_path  text not null default '' check (char_length(video_path) <= 200),  -- file name inside the ns-videos bucket
  cover_url   text not null default '' check (char_length(cover_url) <= 400),
  posted_at   date,
  created_at  timestamptz not null default now()
);

create table if not exists public.ns_supporters (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  total_cents int  not null default 0 check (total_cents >= 0),
  tips        int  not null default 0 check (tips >= 0),
  source      text not null default 'stripe' check (source in ('stripe','admin')),
  last_tip_at timestamptz not null default now()
);

create table if not exists public.ns_tip_links (
  id           text primary key check (id in ('t3','t6','t9','custom')),
  url          text not null default '' check (char_length(url) <= 400),   -- https://buy.stripe.com/…
  payment_link text not null default '' check (char_length(payment_link) <= 80)  -- plink_… (matches the payment to a tip)
);
insert into public.ns_tip_links (id) values ('t3'),('t6'),('t9'),('custom') on conflict (id) do nothing;

create table if not exists public.ns_pitches (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 40),
  kind       text not null default '' check (char_length(kind) <= 30),
  buys       text not null default '' check (char_length(buys) <= 60),
  deal       text not null default '' check (char_length(deal) <= 280),
  handle     text not null default '' check (char_length(handle) <= 40),
  user_id    uuid default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.ns_episodes   enable row level security;
alter table public.ns_supporters enable row level security;
alter table public.ns_tip_links  enable row level security;
alter table public.ns_pitches    enable row level security;

create or replace function public.ns_is_supporter() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ns_supporters where user_id = auth.uid());
$$;

-- episodes: everyone sees early + public episodes in the list; drafts are yours only
drop policy if exists ns_ep_select on public.ns_episodes;
create policy ns_ep_select on public.ns_episodes for select to anon, authenticated
  using (status in ('early','public') or public.is_admin());
drop policy if exists ns_ep_admin on public.ns_episodes;
create policy ns_ep_admin on public.ns_episodes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- supporters: you see your own row; only the webhook (service role) and the admin write
drop policy if exists ns_sup_select on public.ns_supporters;
create policy ns_sup_select on public.ns_supporters for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists ns_sup_admin on public.ns_supporters;
create policy ns_sup_admin on public.ns_supporters for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- tip links: public to read, admin to edit
drop policy if exists ns_tip_select on public.ns_tip_links;
create policy ns_tip_select on public.ns_tip_links for select to anon, authenticated using (true);
drop policy if exists ns_tip_admin on public.ns_tip_links;
create policy ns_tip_admin on public.ns_tip_links for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- pitches: anyone can send one; only the admin reads or deletes
drop policy if exists ns_pitch_insert on public.ns_pitches;
create policy ns_pitch_insert on public.ns_pitches for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());
drop policy if exists ns_pitch_admin on public.ns_pitches;
create policy ns_pitch_admin on public.ns_pitches for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ───────────── storage ─────────────
insert into storage.buckets (id, name, public) values ('ns-videos', 'ns-videos', false) on conflict (id) do update set public = false;
insert into storage.buckets (id, name, public) values ('ns-covers', 'ns-covers', true)  on conflict (id) do nothing;

-- a video plays (signed link) only if its episode is public, or early and the viewer is a supporter, or you are the admin
drop policy if exists ns_video_read on storage.objects;
create policy ns_video_read on storage.objects for select to anon, authenticated using (
  bucket_id = 'ns-videos' and (
    public.is_admin() or exists (
      select 1 from public.ns_episodes e
      where e.video_path = storage.objects.name
        and (e.status = 'public' or (e.status = 'early' and public.ns_is_supporter())))));
drop policy if exists ns_video_admin on storage.objects;
create policy ns_video_admin on storage.objects for all to authenticated
  using (bucket_id in ('ns-videos','ns-covers') and public.is_admin())
  with check (bucket_id in ('ns-videos','ns-covers') and public.is_admin());
drop policy if exists ns_cover_read on storage.objects;
create policy ns_cover_read on storage.objects for select to anon, authenticated using (bucket_id = 'ns-covers');

-- Starter episodes (safe to re-run). Upload each video in Admin → Night Shift → Episodes.
insert into public.ns_episodes (id, number, title, teaser, length, status, cover_url) values
 ('ep1',1,'Declined','His card is from the future. So is his problem.','1:33','public','media/nightshift/covers/ep1.jpg'),
 ('ep2',2,'Breath Mints','Vlad needs mints. Fast. Don''t ask who''s outside.','1:33','public','media/nightshift/covers/ep2.jpg'),
 ('ep3',3,'Power Up','One truck. Four hundred cases. Rory has a plan. Sort of.','1:30','public','media/nightshift/covers/ep3.jpg'),
 ('ep4',4,'Fish Bone','Death has a story about how he died. It gets worse.','2:02','public','media/nightshift/covers/ep4.jpg'),
 ('ep5',5,'Jackpot','Chadwick finally gets lucky. That''s the problem.','2:23','public','media/nightshift/covers/ep5.jpg'),
 ('ep6',6,'Take a Number','Somebody picked the wrong store to rob.','1:46','public','media/nightshift/covers/ep6.jpg'),
 ('ep7',7,'Thursday','The new guy has a bad feeling about Thursday.','1:35','early','media/nightshift/covers/ep7.jpg'),
 ('ep8',8,'Spare Parts','Mort has a problem. Nobody say anything.','1:24','early','media/nightshift/covers/ep8.jpg'),
 ('ep9',9,'Secret Shopper','Corporate is sending someone. Act normal.','1:44','early','media/nightshift/covers/ep9.jpg')
on conflict (id) do nothing;

-- ───────────── character art uploads (added Nov 30) ─────────────
-- A pitch can carry one picture of the character. Bucket is PRIVATE: anyone can upload a new file under pitches/,
-- nobody can list, read, overwrite or delete except you (admin). Max 5 MB, images only.
alter table public.ns_pitches add column if not exists image_path text not null default '' check (char_length(image_path) <= 200);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('ns-pitch-art', 'ns-pitch-art', false, 5242880, array['image/png','image/jpeg','image/webp','image/gif'])
  on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/png','image/jpeg','image/webp','image/gif'];
drop policy if exists ns_art_insert on storage.objects;
create policy ns_art_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'ns-pitch-art' and name like 'pitches/%' and position('..' in name) = 0);
drop policy if exists ns_art_admin on storage.objects;
create policy ns_art_admin on storage.objects for all to authenticated
  using (bucket_id = 'ns-pitch-art' and public.is_admin())
  with check (bucket_id = 'ns-pitch-art' and public.is_admin());
