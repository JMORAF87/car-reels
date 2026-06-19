import { createClient as createServerClient } from '@/lib/supabase/server';

type AccessRow = {
  can_render: boolean;
  render_quota: number | null;
  role: 'user' | 'admin';
  status: 'pending' | 'active' | 'suspended';
  plan: string;
  expires_at: string | null;
};

type Options = {
  requireRender?: boolean;
};

export async function requireAuthAndAccess(options: Options = {}) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, status: 401, error: 'Authentication required.' };
  }

  const { data, error } = await supabase
    .from('user_access')
    .select('can_render, render_quota, role, status, plan, expires_at')
    .eq('id', user.id)
    .single();

  if (error || !data) {
    return { ok: false as const, status: 403, error: 'Access not approved. Contact support to request access.' };
  }

  const access = data as AccessRow;

  if (access.status === 'pending') {
    return { ok: false as const, status: 403, error: 'Your account is pending approval. Contact support.' };
  }

  if (access.status === 'suspended') {
    return { ok: false as const, status: 403, error: 'Your account is suspended. Contact support.' };
  }

  if (access.expires_at && new Date(access.expires_at) < new Date()) {
    return { ok: false as const, status: 403, error: 'Your access has expired. Contact support to renew.' };
  }

  if (options.requireRender) {
    if (!access.can_render) {
      return { ok: false as const, status: 403, error: 'Render access not granted for your account.' };
    }

    if (access.render_quota !== null && access.render_quota <= 0) {
      return { ok: false as const, status: 403, error: 'Render quota exhausted. Contact support to add more.' };
    }
  }

  return { ok: true as const, user, access };
}