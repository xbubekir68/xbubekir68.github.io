-- xnotes in der Cloud (Supabase-Projekt „xbubekir“, dasselbe Konto wie xbu), angelegt als Migration „xnotes_sync“.
-- Aufbau wie public.chats: Die App schreibt und liest direkt (supabase-js), RLS lässt jedes Konto nur an seine eigenen Zeilen,
-- und nur Konten aus allowed_users (private.xb_allowed, siehe xbubekir/server/chats.sql).
-- Zeilen: id „nb:<Notizbuch>“ = Titel, Seitenreihenfolge und Platz in der Bibliothek (Ordner, Farbe, Umschlag, Papier für neue Seiten, Favorit, Papierkorb, Änderungsdatum),
-- id „pg:<Notizbuch>:<Seite>“ = eine Seite mit Papier, Blöcken, Handschrift, Klebeband, Text, id „sq:<Notizbuch>:<Quelle>“ = eine Quelle
-- (Material als Text, wie in Gemini Notebook), id „fd:<Ordner>“ = ein Ordner der Bibliothek.
-- Seitenweise, damit ein Strich nicht das ganze Notizbuch neu hochlädt.
-- updated: Änderungszeit auf dem Gerät (ms), die neuere gewinnt. synced_at: Serverzeit, ab der ein Gerät neu abholt.
-- Gelöschtes bleibt als Zeile ohne Inhalt (deleted = true), damit die anderen Geräte davon erfahren.
create table if not exists public.xnotes (
  user_id uuid not null references auth.users on delete cascade,
  id text not null,
  updated bigint not null,
  deleted boolean not null default false,
  data jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.xnotes enable row level security;
create index if not exists xnotes_user_synced on public.xnotes (user_id, synced_at);

drop policy if exists "eigene Notizen" on public.xnotes;
create policy "eigene Notizen" on public.xnotes for all to authenticated
  using (user_id = (select auth.uid()) and (select private.xb_allowed()))
  with check (user_id = (select auth.uid()) and (select private.xb_allowed()));

-- dieselbe Stempel-Funktion wie bei den Chats: setzt die Serverzeit, eine ältere Fassung überschreibt nie eine neuere
drop trigger if exists xnotes_stamp on public.xnotes;
create trigger xnotes_stamp before insert or update on public.xnotes for each row execute function private.chats_stamp();

revoke all on table public.xnotes from anon;
grant select, insert, update on table public.xnotes to authenticated;
