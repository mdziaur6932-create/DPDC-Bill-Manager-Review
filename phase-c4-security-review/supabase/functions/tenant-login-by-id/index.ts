// Supabase Edge Function entrypoint: tenant-login-by-id
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleTenantLoginRequest } from './handler.ts';

declare const Deno: {
  env: { get: (k: string) => string | undefined };
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
};

Deno.serve(async (req: Request) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return new Response(JSON.stringify({ error: 'Authentication service unavailable.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return handleTenantLoginRequest(req, {
    allowedCorsOriginsEnv: Deno.env.get('ALLOWED_CORS_ORIGINS'),
    reserveAttempt: async (p) => {
      const { data, error } = await adminClient.rpc('reserve_tenant_login_attempt', {
        p_login_key: p.loginKey,
        p_ip_address: p.ipAddress,
        p_window_minutes: p.windowMinutes,
        p_max_login_attempts: p.maxLoginAttempts,
        p_max_ip_attempts: p.maxIpAttempts,
        p_reservation_ttl_seconds: p.reservationTtlSeconds,
      });
      if (error || !data) return null;
      return String(data);
    },
    finalizeAttempt: async (attemptId, succeeded) => {
      const { data, error } = await adminClient.rpc('finalize_tenant_login_attempt', {
        p_attempt_id: attemptId,
        p_succeeded: succeeded,
      });
      return !error && Boolean(data);
    },
    findTenantByLoginId: async (normalizedLoginId) => {
      const { data } = await adminClient
        .from('users')
        .select('id, email, account_role')
        .ilike('tenant_login_id', normalizedLoginId)
        .eq('account_role', 'tenant')
        .maybeSingle();
      return data?.email ? { id: data.id, email: data.email } : null;
    },
    verifyPasswordWithAuth: async (email, password) => {
      const { data, error } = await authClient.auth.signInWithPassword({ email, password });
      return {
        userId: data.user?.id ?? null,
        emailConfirmedAt: data.user?.email_confirmed_at ?? null,
        accessToken: data.session?.access_token ?? null,
        refreshToken: data.session?.refresh_token ?? null,
        error: Boolean(error),
      };
    },
    hasActiveTenantMembership: async (userId) => {
      const { data } = await adminClient
        .from('property_memberships')
        .select('id')
        .eq('user_id', userId)
        .eq('role', 'tenant')
        .eq('status', 'active')
        .limit(1);
      return Boolean(data && data.length > 0);
    },
  });
});
