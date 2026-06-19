-- Upgrade user_access to match current app logic

-- Add missing columns
ALTER TABLE public.user_access
ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user',
ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending',
ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'trial',
ADD COLUMN IF NOT EXISTS expires_at timestamptz NULL;

-- Safety constraints
ALTER TABLE public.user_access
DROP CONSTRAINT IF EXISTS user_access_role_check;

ALTER TABLE public.user_access
ADD CONSTRAINT user_access_role_check
CHECK (role IN ('user', 'admin'));

ALTER TABLE public.user_access
DROP CONSTRAINT IF EXISTS user_access_status_check;

ALTER TABLE public.user_access
ADD CONSTRAINT user_access_status_check
CHECK (status IN ('pending', 'active', 'suspended'));

-- Backfill existing users so prior approved users keep working
UPDATE public.user_access
SET
  status = 'active',
  role = 'user',
  plan = 'lifetime'
WHERE status IS NULL
   OR status = 'pending';

UPDATE public.user_access
SET can_render = true
WHERE can_render IS DISTINCT FROM true;

-- Helpful index
CREATE INDEX IF NOT EXISTS idx_user_access_status
ON public.user_access (status);

-- Auto-create a user_access row for every new auth user
create or replace function public.handle_new_user_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_access (
    id,
    can_render,
    render_quota,
    role,
    status,
    plan,
    expires_at
  )
  values (
    new.id,
    false,
    3,
    'user',
    'pending',
    'trial',
    null
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_user_access on auth.users;

create trigger on_auth_user_created_user_access
after insert on auth.users
for each row execute function public.handle_new_user_access();