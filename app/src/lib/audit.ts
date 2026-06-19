import { createClient } from '@supabase/supabase-js';

function getAdminClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key);
}

export async function writeAuditLog({
  userId,
  action,
  status,
  metadata = {},
}: {
  userId?: string | null;
  action: string;
  status: 'success' | 'failure';
  metadata?: Record<string, unknown>;
}) {
  const supabase = getAdminClient();
  if (!supabase) return;

  await supabase.from('audit_logs').insert({
    user_id: userId ?? null,
    action,
    status,
    metadata,
  });
}