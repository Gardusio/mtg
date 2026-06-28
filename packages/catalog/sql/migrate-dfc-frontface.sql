-- In-place migration for an ALREADY-INGESTED catalog: add front-face matching for double-faced cards
-- and drop token/emblem noise, WITHOUT re-downloading. Run once in the Supabase SQL Editor.
-- (A fresh `pnpm --filter @mtg/catalog ingest` already does both; this is only for an existing table.)

-- 1. Remove non-deck objects (tokens, emblems, art series) that pollute name resolution.
delete from public.cards
where layout in ('token', 'double_faced_token', 'emblem', 'art_series');

-- 2. Add + backfill the front-face match key. name_normalized is already normalized per face, so the
--    front face is exactly everything before " // " (and the whole name for single-faced cards).
alter table public.cards add column if not exists front_normalized text;
update public.cards set front_normalized = split_part(name_normalized, ' // ', 1);
create index if not exists cards_front_normalized_idx on public.cards (front_normalized);
