-- Card catalog for deck import (US-4 / architecture §11). Apply to your Supabase project, then
-- run `pnpm --filter @mtg/catalog ingest`. Read-only at runtime; the Durable Object never queries it.

create table if not exists public.cards (
  id               text primary key,        -- Scryfall card id (the printing we store)
  oracle_id        text,
  name             text not null,
  name_normalized  text not null,           -- normalizeCardName(name); the full-name resolution key
  front_normalized text,                    -- front-face name (before " // "); matches DFC decklist refs
  flavor_normalized text[],                 -- normalized flavor_name(s) across ALL printings; matches
                                            -- decklist refs that paste a printed flavor name (e.g.
                                            -- "Barrow-Downs" -> Bojuka Bog from the LTR/LTC reprints)
  "set"            text,
  collector_number text,
  image_uris       jsonb,
  card_faces       jsonb,                    -- kept for future double-faced rendering
  layout           text,
  type_line        text,
  color_identity   text[] default '{}'
);

-- Add columns to a table created before they existed (idempotent). Re-run the ingest afterward to
-- backfill flavor_normalized (it is not derivable from a single stored printing).
alter table public.cards add column if not exists front_normalized text;
alter table public.cards add column if not exists flavor_normalized text[];

-- Resolution matches the full normalized name, the front-face name, or any printed flavor name.
create index if not exists cards_name_normalized_idx on public.cards (name_normalized);
create index if not exists cards_front_normalized_idx on public.cards (front_normalized);
create index if not exists cards_flavor_normalized_idx on public.cards using gin (flavor_normalized);
create index if not exists cards_name_lower_idx on public.cards (lower(name));

-- The catalog is a public, read-only reference. Supabase enables RLS by default on new tables, which
-- would make the web's anon key read ZERO rows (the ingest's service-role key bypasses RLS, so the
-- dashboard still shows the data — a confusing mismatch). Enable RLS explicitly and grant anon a
-- read-only policy so the app can resolve decklists. Idempotent — safe to re-run.
alter table public.cards enable row level security;
drop policy if exists "public read cards" on public.cards;
create policy "public read cards" on public.cards for select to anon, authenticated using (true);
