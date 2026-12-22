-- Konto löschen (Supabase-Projekt „xbubekir“, ein Konto für xbu und xnotes), angelegt als Migration „konto_loeschen“.
-- Die App ruft public.delete_my_account() auf (supabase-js: sb.rpc('delete_my_account')). Gelöscht wird nur das eigene Konto (auth.uid()).
-- Alles, was am Konto hängt, geht mit (on delete cascade): public.xnotes (Notizbücher), public.chats (xbu-Chats),
-- public.memories (Gedächtnis von xbu) und public.allowed_users (Freischaltung). Dateien im Storage gibt es keine.
-- Kommt eine neue Tabelle mit user_id dazu, braucht sie ebenfalls „references auth.users on delete cascade“.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or auth.jwt() ->> 'client_id' is not null then -- auch nicht mit dem Token von Claude oder ChatGPT (Connector)
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;
  delete from auth.users where id = me;
end;
$$;

-- nur angemeldete Konten; Gäste (anon) und alle anderen nicht
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
