-- Sysslor: klistra in allt i Supabase → SQL Editor → Run
create table if not exists public.docs (
  col text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
alter table public.docs enable row level security;
alter table public.docs replica identity full;
drop policy if exists "familjen" on public.docs;
create policy "familjen" on public.docs for all to authenticated using (true) with check (true);
alter publication supabase_realtime add table public.docs;

insert into storage.buckets (id, name, public) values ('photos','photos',false) on conflict (id) do nothing;
drop policy if exists "familjen läser foton" on storage.objects;
drop policy if exists "familjen laddar upp foton" on storage.objects;
drop policy if exists "familjen tar bort foton" on storage.objects;
create policy "familjen läser foton" on storage.objects for select to authenticated using (bucket_id = 'photos');
create policy "familjen laddar upp foton" on storage.objects for insert to authenticated with check (bucket_id = 'photos');
create policy "familjen tar bort foton" on storage.objects for delete to authenticated using (bucket_id = 'photos');
