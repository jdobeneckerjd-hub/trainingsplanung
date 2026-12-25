-- Trainingsplanung: Datenbank für Supabase. Einmal im SQL Editor ausführen (darf wiederholt werden).
-- Prinzip: Alle Daten hängen am Athleten. Ein Konto sieht einen Athleten nur, wenn `zugriff` es erlaubt.

create table if not exists public.athlet (
  id uuid primary key,                    -- vergibt das Gerät, damit Anlegen offline geht
  art text not null default 'sportler' check (art in ('sportler', 'bibliothek')),  -- bibliothek = Vorlagen, für alle Sportler
  name text not null check (length(name) between 1 and 100),
  archiviert boolean not null default false,
  geaendert bigint not null default 0,
  erstellt timestamptz not null default now()
);

create table if not exists public.zugriff (
  athlet_id uuid not null references public.athlet on delete cascade,
  konto_id uuid not null references auth.users on delete cascade,
  rolle text not null check (rolle in ('besitzer', 'trainer', 'leser')),
  primary key (athlet_id, konto_id)
);
create index if not exists zugriff_konto on public.zugriff (konto_id);

create sequence if not exists public.datensatz_rev;

create table if not exists public.datensatz (
  athlet_id uuid not null references public.athlet on delete cascade,
  id text not null check (length(id) between 1 and 120),
  typ text not null check (length(typ) between 1 and 40),
  daten jsonb not null default '{}' check (pg_column_size(daten) < 100000),
  geaendert bigint not null,              -- Zeitpunkt der Änderung auf dem Gerät (ms)
  geloescht boolean not null default false,
  rev bigint not null default 0,          -- laufende Nummer für den Abgleich
  primary key (athlet_id, id)
);
create index if not exists datensatz_rev_idx on public.datensatz (athlet_id, rev);

-- Die neuere Änderung gewinnt; eine ältere wird still verworfen.
create or replace function public.datensatz_vorher() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.geaendert := least(new.geaendert, (extract(epoch from clock_timestamp()) * 1000)::bigint + 300000);
  if tg_op = 'UPDATE' and new.geaendert < old.geaendert then
    return null;
  end if;
  new.rev := nextval('public.datensatz_rev');
  return new;
end $$;
revoke all on function public.datensatz_vorher() from public, anon, authenticated;

drop trigger if exists datensatz_vorher on public.datensatz;
create trigger datensatz_vorher before insert or update on public.datensatz
  for each row execute function public.datensatz_vorher();

-- Zugriffsregeln
create schema if not exists privat;
grant usage on schema privat to authenticated;

create or replace function privat.darf(athlet uuid, schreiben boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.zugriff z
    where z.athlet_id = athlet and z.konto_id = (select auth.uid())
      and (not schreiben or z.rolle in ('besitzer', 'trainer'))
  );
$$;
revoke all on function privat.darf(uuid, boolean) from public;
grant execute on function privat.darf(uuid, boolean) to authenticated;

alter table public.athlet enable row level security;
alter table public.zugriff enable row level security;
alter table public.datensatz enable row level security;

drop policy if exists athlet_lesen on public.athlet;
create policy athlet_lesen on public.athlet for select to authenticated using (privat.darf(id, false));
drop policy if exists zugriff_lesen on public.zugriff;
create policy zugriff_lesen on public.zugriff for select to authenticated using (konto_id = (select auth.uid()));
drop policy if exists datensatz_lesen on public.datensatz;
create policy datensatz_lesen on public.datensatz for select to authenticated using (privat.darf(athlet_id, false));
drop policy if exists datensatz_anlegen on public.datensatz;
create policy datensatz_anlegen on public.datensatz for insert to authenticated with check (privat.darf(athlet_id, true));
drop policy if exists datensatz_aendern on public.datensatz;
create policy datensatz_aendern on public.datensatz for update to authenticated
  using (privat.darf(athlet_id, true)) with check (privat.darf(athlet_id, true));

revoke all on public.athlet, public.zugriff, public.datensatz from anon, authenticated;
revoke all on sequence public.datensatz_rev from anon, authenticated;
grant select on public.athlet, public.zugriff to authenticated;
grant select, insert, update on public.datensatz to authenticated;   -- kein delete: Gelöschtes wird nur markiert

-- Sportler anlegen oder umbenennen. Wer anlegt, wird Besitzer.
create or replace function public.athlet_speichern(p_id uuid, p_art text, p_name text, p_archiviert boolean, p_geaendert bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  konto uuid := auth.uid();
begin
  if konto is null then raise exception 'Nicht angemeldet'; end if;
  perform pg_advisory_xact_lock(hashtext(konto::text));
  if exists (select 1 from public.athlet where id = p_id) then
    if not privat.darf(p_id, true) then raise exception 'Kein Zugriff auf diesen Sportler'; end if;
    update public.athlet set name = p_name, archiviert = p_archiviert, geaendert = p_geaendert
      where id = p_id and geaendert <= p_geaendert;
    return;
  end if;
  if p_art = 'bibliothek' and exists (
    select 1 from public.athlet a join public.zugriff z on z.athlet_id = a.id
    where z.konto_id = konto and z.rolle = 'besitzer' and a.art = 'bibliothek'
  ) then raise exception 'Es gibt schon eine Bibliothek. Bitte noch einmal abgleichen.'; end if;
  insert into public.athlet (id, art, name, archiviert, geaendert) values (p_id, p_art, p_name, p_archiviert, p_geaendert);
  insert into public.zugriff (athlet_id, konto_id, rolle) values (p_id, konto, 'besitzer');
end $$;

-- Sportler samt allen Daten endgültig löschen. Nur der Besitzer darf das.
create or replace function public.athlet_loeschen(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.zugriff where athlet_id = p_id and konto_id = auth.uid() and rolle = 'besitzer') then
    raise exception 'Kein Zugriff auf diesen Sportler';
  end if;
  delete from public.athlet where id = p_id;
end $$;

revoke all on function public.athlet_speichern(uuid, text, text, boolean, bigint) from public, anon;
revoke all on function public.athlet_loeschen(uuid) from public, anon;
grant execute on function public.athlet_speichern(uuid, text, text, boolean, bigint) to authenticated;
grant execute on function public.athlet_loeschen(uuid) to authenticated;
