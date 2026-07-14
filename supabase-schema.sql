-- ============================================
-- MediKids — Complete Production Schema
-- Run this ENTIRE script in your Supabase SQL Editor:
-- https://supabase.com/dashboard → SQL Editor → New Query → Paste → Run
-- ============================================

-- 1. TABLES
-- ============================================

create table if not exists public.children (
  id uuid primary key default gen_random_uuid(),
  primary_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  date_of_birth date,
  photo_url text,
  medical_notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.medications (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  name text not null,
  dosage text not null,
  instructions text,
  frequency_label text,
  scheduled_times text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.dose_logs (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null references public.medications(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  administered_by_user_id uuid references auth.users(id),
  administered_by_name text not null,
  administered_at timestamptz not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.caregiver_invites (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  invited_by_user_id uuid not null references auth.users(id) on delete cascade,
  invite_token text unique not null,
  caregiver_name text not null,
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('free', 'premium')),
  started_at timestamptz not null default now(),
  expires_at timestamptz
);

-- 2. ENABLE ROW LEVEL SECURITY
-- ============================================

alter table public.children enable row level security;
alter table public.medications enable row level security;
alter table public.dose_logs enable row level security;
alter table public.caregiver_invites enable row level security;
alter table public.subscriptions enable row level security;

-- 3. RLS POLICIES — children
-- ============================================

create policy "Users can view their own children"
  on public.children for select
  using (auth.uid() = primary_user_id);

create policy "Users can insert their own children"
  on public.children for insert
  with check (auth.uid() = primary_user_id);

create policy "Users can update their own children"
  on public.children for update
  using (auth.uid() = primary_user_id);

create policy "Users can delete their own children"
  on public.children for delete
  using (auth.uid() = primary_user_id);

-- 4. RLS POLICIES — medications
-- ============================================

create policy "Users can view medications of their children"
  on public.medications for select
  using (
    exists (
      select 1 from public.children
      where children.id = medications.child_id
        and children.primary_user_id = auth.uid()
    )
  );

create policy "Users can insert medications for their children"
  on public.medications for insert
  with check (
    exists (
      select 1 from public.children
      where children.id = medications.child_id
        and children.primary_user_id = auth.uid()
    )
  );

create policy "Users can update medications for their children"
  on public.medications for update
  using (
    exists (
      select 1 from public.children
      where children.id = medications.child_id
        and children.primary_user_id = auth.uid()
    )
  );

create policy "Users can delete medications for their children"
  on public.medications for delete
  using (
    exists (
      select 1 from public.children
      where children.id = medications.child_id
        and children.primary_user_id = auth.uid()
    )
  );

-- Secure guest access is now handled via RPC functions.

-- 5. RLS POLICIES — dose_logs
-- ============================================

create policy "Users can view dose logs of their children"
  on public.dose_logs for select
  using (
    exists (
      select 1 from public.children
      where children.id = dose_logs.child_id
        and children.primary_user_id = auth.uid()
    )
  );

create policy "Users can insert dose logs for their children"
  on public.dose_logs for insert
  with check (
    exists (
      select 1 from public.children
      where children.id = dose_logs.child_id
        and children.primary_user_id = auth.uid()
    )
  );



-- 6. RLS POLICIES — caregiver_invites
-- ============================================

create policy "Users can view their own invites"
  on public.caregiver_invites for select
  using (auth.uid() = invited_by_user_id);

create policy "Users can insert invites"
  on public.caregiver_invites for insert
  with check (auth.uid() = invited_by_user_id);

create policy "Users can update their own invites"
  on public.caregiver_invites for update
  using (auth.uid() = invited_by_user_id);



-- 7. RLS POLICIES — subscriptions
-- ============================================

create policy "Users can view their own subscription"
  on public.subscriptions for select
  using (auth.uid() = user_id);

create policy "Users can insert their own subscription"
  on public.subscriptions for insert
  with check (auth.uid() = user_id);

-- 8. ENABLE REALTIME on dose_logs
-- ============================================

alter publication supabase_realtime add table public.dose_logs;

-- 9. INDEXES for performance
-- ============================================

create index if not exists idx_children_user on public.children(primary_user_id);
create index if not exists idx_medications_child on public.medications(child_id);
create index if not exists idx_dose_logs_child on public.dose_logs(child_id);
create index if not exists idx_dose_logs_medication on public.dose_logs(medication_id);
create index if not exists idx_dose_logs_administered_at on public.dose_logs(administered_at desc);
create index if not exists idx_caregiver_invites_token on public.caregiver_invites(invite_token);
create index if not exists idx_caregiver_invites_child on public.caregiver_invites(child_id);
create index if not exists idx_subscriptions_user on public.subscriptions(user_id);

-- 10. RPC FUNCTIONS (SECURE GUEST ACCESS)
-- ============================================

create or replace function get_invite_access_data(token text)
returns json
security definer
as $$
declare
  invite_record record;
  child_record record;
  meds json;
  logs json;
begin
  select * into invite_record
  from public.caregiver_invites
  where invite_token = token and is_active = true;

  if not found then
    raise exception 'Invalid or inactive invite token';
  end if;

  if invite_record.expires_at is not null and invite_record.expires_at < now() then
    raise exception 'This invite has expired';
  end if;

  select id, name, photo_url, medical_notes into child_record
  from public.children
  where id = invite_record.child_id;

  select coalesce(json_agg(row_to_json(m)), '[]'::json) into meds
  from public.medications m
  where child_id = invite_record.child_id and is_active = true;

  select coalesce(json_agg(row_to_json(d)), '[]'::json) into logs
  from (
    select dl.*, json_build_object('name', m.name, 'dosage', m.dosage) as medications
    from public.dose_logs dl
    left join public.medications m on m.id = dl.medication_id
    where dl.child_id = invite_record.child_id
      and dl.administered_at >= (now() - interval '7 days')
    order by dl.administered_at desc
    limit 5
  ) d;

  return json_build_object(
    'invite', row_to_json(invite_record),
    'child', row_to_json(child_record),
    'medications', meds,
    'recentDoseLogs', logs
  );
end;
$$ language plpgsql;

create or replace function log_dose_as_guest(
  p_token text,
  p_medication_id uuid,
  p_child_id uuid,
  p_administered_by_name text,
  p_administered_at timestamptz,
  p_notes text
)
returns json
security definer
as $$
declare
  invite_record record;
  new_log record;
begin
  select * into invite_record
  from public.caregiver_invites
  where invite_token = p_token and child_id = p_child_id and is_active = true;

  if not found then
    raise exception 'Invalid or inactive invite token for this child';
  end if;

  if invite_record.expires_at is not null and invite_record.expires_at < now() then
    raise exception 'This invite has expired';
  end if;

  insert into public.dose_logs (medication_id, child_id, administered_by_name, administered_at, notes)
  values (p_medication_id, p_child_id, p_administered_by_name, coalesce(p_administered_at, now()), p_notes)
  returning * into new_log;

  return row_to_json(new_log);
end;
$$ language plpgsql;
