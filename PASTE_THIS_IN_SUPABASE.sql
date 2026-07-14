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

alter table public.children enable row level security;
alter table public.medications enable row level security;
alter table public.dose_logs enable row level security;
alter table public.caregiver_invites enable row level security;
alter table public.subscriptions enable row level security;

create policy "Users can view their own children" on public.children for select using (auth.uid() = primary_user_id);
create policy "Users can insert their own children" on public.children for insert with check (auth.uid() = primary_user_id);
create policy "Users can update their own children" on public.children for update using (auth.uid() = primary_user_id);
create policy "Users can delete their own children" on public.children for delete using (auth.uid() = primary_user_id);

create policy "View meds" on public.medications for select using (exists (select 1 from public.children where children.id = medications.child_id and children.primary_user_id = auth.uid()));
create policy "Insert meds" on public.medications for insert with check (exists (select 1 from public.children where children.id = medications.child_id and children.primary_user_id = auth.uid()));
create policy "Update meds" on public.medications for update using (exists (select 1 from public.children where children.id = medications.child_id and children.primary_user_id = auth.uid()));
create policy "Delete meds" on public.medications for delete using (exists (select 1 from public.children where children.id = medications.child_id and children.primary_user_id = auth.uid()));
create policy "Guest view meds" on public.medications for select using (exists (select 1 from public.caregiver_invites where caregiver_invites.child_id = medications.child_id and caregiver_invites.is_active = true));

create policy "View logs" on public.dose_logs for select using (exists (select 1 from public.children where children.id = dose_logs.child_id and children.primary_user_id = auth.uid()));
create policy "Insert logs" on public.dose_logs for insert with check (exists (select 1 from public.children where children.id = dose_logs.child_id and children.primary_user_id = auth.uid()));
create policy "Guest view logs" on public.dose_logs for select using (exists (select 1 from public.caregiver_invites where caregiver_invites.child_id = dose_logs.child_id and caregiver_invites.is_active = true));
create policy "Guest insert logs" on public.dose_logs for insert with check (exists (select 1 from public.caregiver_invites where caregiver_invites.child_id = dose_logs.child_id and caregiver_invites.is_active = true));

create policy "View own invites" on public.caregiver_invites for select using (auth.uid() = invited_by_user_id);
create policy "Insert invites" on public.caregiver_invites for insert with check (auth.uid() = invited_by_user_id);
create policy "Update own invites" on public.caregiver_invites for update using (auth.uid() = invited_by_user_id);
create policy "Read active invites" on public.caregiver_invites for select using (is_active = true);

create policy "View own sub" on public.subscriptions for select using (auth.uid() = user_id);
create policy "Insert own sub" on public.subscriptions for insert with check (auth.uid() = user_id);
