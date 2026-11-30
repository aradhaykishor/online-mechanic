-- Run this file once in the Supabase SQL Editor.
-- Approve a mechanic only after verification:
-- update public.mechanic_profiles
-- set approval_status = 'approved'
-- where id = '<mechanic-auth-user-uuid>';

create extension if not exists pgcrypto;

create table if not exists public.mechanic_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  phone text not null,
  service_postcodes text[] not null,
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected')),
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  check (cardinality(service_postcodes) > 0)
);

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  customer_phone text not null,
  vehicle_type text not null check (vehicle_type in ('car', 'bike')),
  vehicle_model text not null,
  service_type text not null check (service_type in ('basic', 'full', 'repair')),
  address text not null,
  postal_code text not null check (postal_code ~ '^[0-9]{6}$'),
  scheduled_date date not null check (scheduled_date >= current_date),
  scheduled_time text not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'completed')),
  assigned_mechanic uuid references public.mechanic_profiles (id),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (
    (status = 'pending' and assigned_mechanic is null)
    or (status in ('accepted', 'completed') and assigned_mechanic is not null)
  )
);

create index if not exists service_requests_postal_status_idx
  on public.service_requests (postal_code, status, scheduled_date);
create index if not exists mechanic_profiles_postcodes_idx
  on public.mechanic_profiles using gin (service_postcodes);
create index if not exists service_requests_assigned_status_idx
  on public.service_requests (assigned_mechanic, status, scheduled_date);

alter table public.mechanic_profiles enable row level security;
alter table public.service_requests enable row level security;

create or replace function public.handle_new_mechanic()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_postcodes text[];
begin
  if coalesce(new.raw_user_meta_data ->> 'role', '') <> 'mechanic' then
    return new;
  end if;

  select coalesce(array_agg(postcode), array[]::text[])
  into normalized_postcodes
  from (
    select distinct btrim(value) as postcode
    from jsonb_array_elements_text(
      coalesce(new.raw_user_meta_data -> 'service_postcodes', '[]'::jsonb)
    ) as submitted(value)
    where btrim(value) ~ '^[0-9]{6}$'
  ) as valid_postcodes;

  if cardinality(normalized_postcodes) = 0 then
    raise exception 'A mechanic must register at least one valid postal code';
  end if;

  insert into public.mechanic_profiles (id, full_name, phone, service_postcodes)
  values (
    new.id,
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'phone'), ''),
    normalized_postcodes
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_mechanic on auth.users;
create trigger on_auth_user_created_mechanic
after insert on auth.users
for each row execute procedure public.handle_new_mechanic();

create or replace function public.is_approved_mechanic_for_postcode(request_postcode text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.mechanic_profiles
    where id = (select auth.uid())
      and approval_status = 'approved'
      and is_available
      and request_postcode = any(service_postcodes)
  );
$$;

create or replace function public.get_my_service_requests()
returns table (
  id uuid,
  customer_name text,
  customer_phone text,
  vehicle_type text,
  vehicle_model text,
  service_type text,
  address text,
  postal_code text,
  scheduled_date date,
  scheduled_time text,
  status text,
  assigned_mechanic uuid,
  created_at timestamptz,
  completed_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    request.id,
    request.customer_name,
    request.customer_phone,
    request.vehicle_type,
    request.vehicle_model,
    request.service_type,
    request.address,
    request.postal_code,
    request.scheduled_date,
    request.scheduled_time,
    request.status,
    request.assigned_mechanic,
    request.created_at,
    request.completed_at
  from public.service_requests as request
  where request.assigned_mechanic = (select auth.uid())
    and request.status in ('accepted', 'completed')
  order by request.scheduled_date, request.scheduled_time;
$$;

create or replace view public.available_service_requests
with (security_invoker = true)
as
  select
    id,
    vehicle_type,
    vehicle_model,
    service_type,
    postal_code,
    scheduled_date,
    scheduled_time,
    status,
    created_at
  from public.service_requests
  where status = 'pending';

drop policy if exists "Mechanics read their own profile" on public.mechanic_profiles;
create policy "Mechanics read their own profile"
on public.mechanic_profiles for select to authenticated
using (id = (select auth.uid()));

drop policy if exists "Approved mechanics update availability" on public.mechanic_profiles;
create policy "Approved mechanics update availability"
on public.mechanic_profiles for update to authenticated
using (id = (select auth.uid()) and approval_status = 'approved')
with check (id = (select auth.uid()) and approval_status = 'approved');

drop policy if exists "Customers create service requests" on public.service_requests;
create policy "Customers create service requests"
on public.service_requests for insert to anon, authenticated
with check (status = 'pending' and assigned_mechanic is null);

drop policy if exists "Mechanics read matching or assigned requests" on public.service_requests;
create policy "Mechanics read matching or assigned requests"
on public.service_requests for select to authenticated
using (
  (status = 'pending' and public.is_approved_mechanic_for_postcode(postal_code))
  or assigned_mechanic = (select auth.uid())
);

drop policy if exists "Approved mechanics accept matching requests" on public.service_requests;
create policy "Approved mechanics accept matching requests"
on public.service_requests for update to authenticated
using (status = 'pending' and public.is_approved_mechanic_for_postcode(postal_code))
with check (status = 'accepted' and assigned_mechanic = (select auth.uid()));

drop policy if exists "Assigned mechanics complete requests" on public.service_requests;
create policy "Assigned mechanics complete requests"
on public.service_requests for update to authenticated
using (status = 'accepted' and assigned_mechanic = (select auth.uid()))
with check (
  status in ('accepted', 'completed')
  and assigned_mechanic = (select auth.uid())
);

grant select on public.mechanic_profiles to authenticated;
grant update (is_available) on public.mechanic_profiles to authenticated;
grant insert (
  customer_name,
  customer_phone,
  vehicle_type,
  vehicle_model,
  service_type,
  address,
  postal_code,
  scheduled_date,
  scheduled_time
) on public.service_requests to anon, authenticated;
grant select (
  id,
  vehicle_type,
  vehicle_model,
  service_type,
  postal_code,
  scheduled_date,
  scheduled_time,
  status,
  created_at
) on public.service_requests to authenticated;
grant update (status, assigned_mechanic, completed_at)
  on public.service_requests to authenticated;
grant select on public.available_service_requests to authenticated;
grant execute on function public.is_approved_mechanic_for_postcode(text) to authenticated;
grant execute on function public.get_my_service_requests() to authenticated;
