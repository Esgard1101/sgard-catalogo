-- SGARD: pedidos por tienda + interés en funciones PRO.
-- Escrituras solo desde el microservicio (clave secreta). El panel lee con sesión de Supabase Auth y RLS.

create table public.stores (
  slug text primary key check (slug ~ '^[a-z0-9-]{1,60}$'),
  name text not null,
  created_at timestamptz not null default now()
);

-- Quién administra cada tienda (cuentas creadas por SGARD en Auth).
create table public.store_members (
  store_slug text not null references public.stores (slug) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (store_slug, user_id)
);
create index store_members_user_idx on public.store_members (user_id);

create table public.order_sequences (
  store_slug text primary key references public.stores (slug) on delete cascade,
  last_value integer not null default 0
);

-- Tiempos en milisegundos (bigint) como el tipo Order de @sgard/core.
create table public.orders (
  id text primary key,
  store_slug text not null references public.stores (slug) on delete cascade,
  number text not null,
  channel text not null check (channel in ('catalog', 'whatsapp', 'simulator')),
  status text not null check (status in ('nuevo', 'confirmado', 'preparando', 'listo', 'entregado', 'cancelado')),
  customer jsonb not null,
  mode text not null check (mode in ('pickup', 'delivery')),
  address text,
  note text,
  lines jsonb not null,
  total integer not null check (total >= 0),
  history jsonb not null,
  created_at bigint not null,
  updated_at bigint not null
);
create index orders_store_created_idx on public.orders (store_slug, created_at desc);

create table public.interest_counts (
  feature text not null,
  event text not null check (event in ('open', 'submit', 'whatsapp')),
  count integer not null default 0,
  primary key (feature, event)
);

create table public.leads (
  phone text primary key check (phone ~ '^519[0-9]{8}$'),
  features text[] not null,
  source text not null,
  created_at bigint not null,
  updated_at bigint not null
);

-- Número correlativo por tienda, atómico.
create function public.next_order_number(p_store text) returns integer
language sql
set search_path = ''
as $$
  insert into public.order_sequences (store_slug, last_value) values (p_store, 1)
  on conflict (store_slug) do update set last_value = public.order_sequences.last_value + 1
  returning last_value;
$$;

create function public.track_interest(p_feature text, p_event text) returns void
language sql
set search_path = ''
as $$
  insert into public.interest_counts (feature, event, count) values (p_feature, p_event, 1)
  on conflict (feature, event) do update set count = public.interest_counts.count + 1;
$$;

-- Devuelve 'new' (número nuevo), 'added' (nueva función para un número conocido) o 'repeat'.
create function public.add_lead(p_phone text, p_feature text, p_source text, p_now bigint) returns text
language plpgsql
set search_path = ''
as $$
declare
  current_features text[];
begin
  select features into current_features from public.leads where phone = p_phone for update;
  if current_features is null then
    insert into public.leads (phone, features, source, created_at, updated_at)
    values (p_phone, array[p_feature], p_source, p_now, p_now);
  elsif p_feature = any (current_features) then
    return 'repeat';
  else
    update public.leads set features = array_append(features, p_feature), updated_at = p_now where phone = p_phone;
  end if;
  perform public.track_interest(p_feature, 'submit');
  return case when current_features is null then 'new' else 'added' end;
end;
$$;

-- Las funciones solo las llama el microservicio.
revoke execute on function public.next_order_number(text) from public, anon, authenticated;
revoke execute on function public.track_interest(text, text) from public, anon, authenticated;
revoke execute on function public.add_lead(text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.next_order_number(text) to service_role;
grant execute on function public.track_interest(text, text) to service_role;
grant execute on function public.add_lead(text, text, text, bigint) to service_role;

-- Permisos explícitos (el proyecto no expone tablas nuevas automáticamente).
grant select, insert, update, delete on
  public.stores, public.store_members, public.order_sequences, public.orders, public.interest_counts, public.leads
  to service_role;
-- El panel (sesión) solo lee; RLS limita a su tienda. anon no recibe nada.
grant select on public.stores, public.store_members, public.orders to authenticated;

-- RLS: sin políticas = sin acceso para anon/authenticated (la clave secreta lo omite).
alter table public.stores enable row level security;
alter table public.store_members enable row level security;
alter table public.order_sequences enable row level security;
alter table public.orders enable row level security;
alter table public.interest_counts enable row level security;
alter table public.leads enable row level security;

create policy "miembro ve su membresía" on public.store_members
  for select to authenticated using (user_id = (select auth.uid()));

create policy "miembro ve su tienda" on public.stores
  for select to authenticated using (
    slug in (select m.store_slug from public.store_members m where m.user_id = (select auth.uid()))
  );

create policy "miembro ve pedidos de su tienda" on public.orders
  for select to authenticated using (
    store_slug in (select m.store_slug from public.store_members m where m.user_id = (select auth.uid()))
  );

-- Avisos en vivo del panel (Realtime respeta RLS).
alter publication supabase_realtime add table public.orders;

insert into public.stores (slug, name) values ('ferreteria-demo', 'Ferretería La Llave (demo)');
