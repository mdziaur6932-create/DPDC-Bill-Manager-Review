import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { assertStagingTargetOrThrow } from '../integration/stagingGuard';
import {
  handleTenantLoginRequest,
  type TenantLoginDeps,
} from '../../supabase/functions/tenant-login-by-id/handler';

const ROOT = resolve(__dirname, '../..');
const mig011 = readFileSync(
  resolve(ROOT, 'supabase/migrations/20261208000002_011_phase_c4_users_role_immutability.sql'),
  'utf8'
);
const mig012 = readFileSync(
  resolve(ROOT, 'supabase/migrations/20261208000003_012_phase_c4_lock_wait_clock_timestamp.sql'),
  'utf8'
);
const mig006 = readFileSync(
  resolve(ROOT, 'supabase/migrations/20261207000001_006_phase_c1_identity_memberships_rls.sql'),
  'utf8'
);
const liveRlsTestSrc = readFileSync(
  resolve(ROOT, 'tests/integration/phase_c1_live_rls.test.ts'),
  'utf8'
);

describe('Phase C4 Remediation: Migration 011 SQL Security & Live Test Safety', () => {
  it('L-1: drops users_self_policy FOR ALL, restricts to SELECT/UPDATE, and revokes INSERT/DELETE from anon & authenticated', () => {
    expect(mig011).toMatch(/DROP POLICY IF EXISTS users_self_policy ON public\.users/i);
    expect(mig011).toMatch(/CREATE POLICY users_self_select ON public\.users[\s\S]*?FOR SELECT[\s\S]*?TO authenticated/i);
    expect(mig011).toMatch(/CREATE POLICY users_self_update ON public\.users[\s\S]*?FOR UPDATE[\s\S]*?TO authenticated/i);
    expect(mig011).toMatch(/REVOKE INSERT, DELETE ON public\.users FROM anon, authenticated/i);
    expect(mig011).toMatch(/NEW\.account_role IS DISTINCT FROM OLD\.account_role/);
    expect(mig011).toMatch(/NEW\.tenant_login_id IS DISTINCT FROM OLD\.tenant_login_id/);
  });

  it('L-1: preserves trusted Auth trigger handle_new_auth_user and service_role access', () => {
    expect(mig011).toMatch(/GRANT ALL ON public\.users TO service_role/i);
    expect(mig006).toMatch(/CREATE OR REPLACE FUNCTION public\.handle_new_auth_user\(\)[\s\S]*?SECURITY DEFINER/i);
    expect(mig006).toMatch(/AFTER INSERT ON auth\.users/i);
  });

  it('M-2: accept_tenant_invitation requires email_confirmed_at IS NOT NULL in auth.users and case-insensitive match', () => {
    expect(mig011).toMatch(/CREATE OR REPLACE FUNCTION public\.accept_tenant_invitation\(p_raw_token TEXT\)/i);
    expect(mig011).toMatch(/FROM auth\.users[\s\S]*?WHERE id = v_uid/i);
    expect(mig011).toMatch(/v_email_confirmed_at IS NULL/i);
    expect(mig011).toMatch(/lower\(v_inv\.tenant_gmail\) <> v_confirmed_email/i);
    expect(mig011).toMatch(/PERFORM public\._apply_tenant_role_transition\(v_uid, v_inv\.tenant_login_id\)/i);
    expect(mig011).toMatch(/REVOKE ALL ON FUNCTION public\.accept_tenant_invitation\(TEXT\) FROM PUBLIC, anon/i);
    expect(mig011).toMatch(/GRANT EXECUTE ON FUNCTION public\.accept_tenant_invitation\(TEXT\) TO authenticated/i);
  });

  it('M-1: finalize_tenant_login_attempt preserves 2-arg signature, rejects expired & duplicate finalization, and stays service_role-only', () => {
    expect(mig011).toMatch(/CREATE OR REPLACE FUNCTION public\.finalize_tenant_login_attempt\(\s*p_attempt_id UUID,\s*p_succeeded BOOLEAN\s*\)/i);
    expect(mig011).toMatch(/IF NOT FOUND OR v_row\.status <> 'pending' THEN\s*RETURN FALSE;/i);
    expect(mig011).toMatch(/COALESCE\(v_row\.expires_at, v_row\.attempted_at \+ INTERVAL '120 seconds'\) < v_now/i);
    expect(mig011).toMatch(/REVOKE ALL ON FUNCTION public\.finalize_tenant_login_attempt\(UUID, BOOLEAN\)\s*FROM PUBLIC, anon, authenticated/i);
    expect(mig011).toMatch(/GRANT EXECUTE ON FUNCTION public\.finalize_tenant_login_attempt\(UUID, BOOLEAN\)\s*TO service_role/i);
  });

  it('M-1 runtime simulation: expired pending reservation (>120s) and duplicate finalization are rejected', async () => {
    const clock = { nowMs: 1_700_000_000_000 };
    const rows: Array<{
      id: string;
      status: 'pending' | 'failed' | 'succeeded';
      expiresAtMs: number;
    }> = [];

    const reserveAttempt: TenantLoginDeps['reserveAttempt'] = async ({ reservationTtlSeconds }) => {
      const id = `res-${rows.length + 1}`;
      rows.push({
        id,
        status: 'pending',
        expiresAtMs: clock.nowMs + reservationTtlSeconds * 1000,
      });
      return id;
    };

    const finalizeAttempt: TenantLoginDeps['finalizeAttempt'] = async (attemptId, succeeded) => {
      const row = rows.find((r) => r.id === attemptId);
      if (!row || row.status !== 'pending') return false;
      if (row.expiresAtMs < clock.nowMs) return false;
      row.status = succeeded ? 'succeeded' : 'failed';
      return true;
    };

    const resId = await reserveAttempt({
      loginKey: 'flat-1a',
      ipAddress: '1.2.3.4',
      windowMinutes: 15,
      maxLoginAttempts: 5,
      maxIpAttempts: 20,
      reservationTtlSeconds: 120,
    });
    expect(resId).toBe('res-1');

    // Advance past 120s TTL -> finalization must be rejected (both true and false)
    clock.nowMs += 121_000;
    expect(await finalizeAttempt(resId!, true)).toBe(false);
    expect(await finalizeAttempt(resId!, false)).toBe(false);
    expect(rows[0].status).toBe('pending');

    // Fresh reservation within TTL -> first finalization succeeds, duplicate rejected
    const resId2 = await reserveAttempt({
      loginKey: 'flat-1a',
      ipAddress: '1.2.3.4',
      windowMinutes: 15,
      maxLoginAttempts: 5,
      maxIpAttempts: 20,
      reservationTtlSeconds: 120,
    });
    expect(await finalizeAttempt(resId2!, true)).toBe(true);
    expect(await finalizeAttempt(resId2!, false)).toBe(false);
    expect(rows[1].status).toBe('succeeded');

    // Also ensure handler rejects unconfirmed auth user via emailConfirmedAt === null
    const res = await handleTenantLoginRequest(
      new Request('https://edge.example/functions/v1/tenant-login-by-id', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'http://localhost:5173',
          'cf-connecting-ip': '1.2.3.4',
        },
        body: JSON.stringify({ tenantLoginId: 'flat-1a', password: 'Password123!' }),
      }),
      {
        reserveAttempt,
        finalizeAttempt,
        findTenantByLoginId: async () => ({ id: 'u1', email: 't@gmail.com' }),
        verifyPasswordWithAuth: async () => ({
          userId: 'u1',
          emailConfirmedAt: null,
          accessToken: 'a',
          refreshToken: 'r',
          error: false,
        }),
        hasActiveTenantMembership: async () => true,
      }
    );
    expect(res.status).toBe(401);
  });

  it('M-3: phase_c1_live_rls.test.ts enforces stagingGuard fail-closed and cleans up disposable invitations', () => {
    expect(liveRlsTestSrc).toContain("import { assertStagingTargetOrThrow } from './stagingGuard'");
    expect(liveRlsTestSrc).toContain('assertStagingTargetOrThrow(process.env)');
    expect(liveRlsTestSrc).toContain('createdInvitationIds');
    expect(liveRlsTestSrc).toContain(".delete()");

    // Fail-closed verification without staging confirmation or allowlist
    expect(() =>
      assertStagingTargetOrThrow({
        VITE_SUPABASE_URL: 'https://bvaoveeugtogbdwoblfm.supabase.co',
      })
    ).toThrow(/TEST_STAGING_CONFIRMED/i);

    expect(() =>
      assertStagingTargetOrThrow({
        VITE_SUPABASE_URL: 'https://bvaoveeugtogbdwoblfm.supabase.co',
        TEST_STAGING_CONFIRMED: 'true',
      })
    ).toThrow(/TEST_STAGING_PROJECT_ALLOWLIST/i);

    expect(() =>
      assertStagingTargetOrThrow({
        VITE_SUPABASE_URL: 'https://wrongprojectref12345.supabase.co',
        TEST_STAGING_CONFIRMED: 'true',
        TEST_STAGING_PROJECT_ALLOWLIST: 'bvaoveeugtogbdwoblfm',
      })
    ).toThrow(/allowlist/i);

    expect(() =>
      assertStagingTargetOrThrow({
        VITE_SUPABASE_URL: 'https://bvaoveeugtogbdwoblfm.supabase.co',
        TEST_STAGING_CONFIRMED: 'true',
        TEST_STAGING_PROJECT_ALLOWLIST: 'bvaoveeugtogbdwoblfm',
      })
    ).not.toThrow();
  });

  it('Migration 012: reserve_tenant_login_attempt acquires advisory locks BEFORE clock_timestamp() and preserves 6-arg signature & grants', () => {
    const reserveMatch = mig012.match(
      /CREATE OR REPLACE FUNCTION public\.reserve_tenant_login_attempt\([\s\S]*?\$\$;[\s\S]*?(?=-- ===)/
    );
    expect(reserveMatch).not.toBeNull();
    const reserveSql = reserveMatch![0];

    expect(reserveSql).not.toMatch(/v_now\s+TIMESTAMPTZ\s*:=\s*NOW\(\)/i);
    expect(reserveSql).toMatch(/v_now\s+TIMESTAMPTZ;/i);

    const lockIdx = reserveSql.indexOf("pg_advisory_xact_lock(hashtext('login:' || v_login))");
    const ipLockIdx = reserveSql.indexOf("pg_advisory_xact_lock(hashtext('ip:' || v_ip))");
    const clockIdx = reserveSql.indexOf('v_now := clock_timestamp();');
    const windowIdx = reserveSql.indexOf('v_window_start := v_now');
    const cutoffIdx = reserveSql.indexOf('v_pending_cutoff := v_now');
    const expiresIdx = reserveSql.indexOf('v_expires_at := v_now');

    expect(lockIdx).toBeGreaterThan(-1);
    expect(ipLockIdx).toBeGreaterThan(lockIdx);
    expect(clockIdx).toBeGreaterThan(ipLockIdx);
    expect(windowIdx).toBeGreaterThan(clockIdx);
    expect(cutoffIdx).toBeGreaterThan(clockIdx);
    expect(expiresIdx).toBeGreaterThan(clockIdx);

    expect(mig012).toMatch(
      /REVOKE ALL ON FUNCTION public\.reserve_tenant_login_attempt\(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER\)\s*FROM PUBLIC, anon, authenticated/i
    );
    expect(mig012).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.reserve_tenant_login_attempt\(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER\)\s*TO service_role/i
    );
  });

  it('Migration 012: finalize_tenant_login_attempt acquires FOR UPDATE lock BEFORE clock_timestamp() and preserves 2-arg signature & grants', () => {
    const finMatch = mig012.match(
      /CREATE OR REPLACE FUNCTION public\.finalize_tenant_login_attempt\([\s\S]*?\$\$;[\s\S]*?(?=REVOKE ALL ON FUNCTION public\.reserve)/
    );
    expect(finMatch).not.toBeNull();
    const finSql = finMatch![0];

    expect(finSql).not.toMatch(/v_now\s+TIMESTAMPTZ\s*:=\s*NOW\(\)/i);
    expect(finSql).toMatch(/v_now\s+TIMESTAMPTZ;/i);

    const forUpdateIdx = finSql.indexOf('FOR UPDATE;');
    const statusCheckIdx = finSql.indexOf("v_row.status <> 'pending'");
    const clockIdx = finSql.indexOf('v_now := clock_timestamp();');
    const expiryCheckIdx = finSql.indexOf('<= v_now');

    expect(forUpdateIdx).toBeGreaterThan(-1);
    expect(statusCheckIdx).toBeGreaterThan(forUpdateIdx);
    expect(clockIdx).toBeGreaterThan(statusCheckIdx);
    expect(expiryCheckIdx).toBeGreaterThan(clockIdx);

    expect(mig012).toMatch(
      /REVOKE ALL ON FUNCTION public\.finalize_tenant_login_attempt\(UUID, BOOLEAN\)\s*FROM PUBLIC, anon, authenticated/i
    );
    expect(mig012).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.finalize_tenant_login_attempt\(UUID, BOOLEAN\)\s*TO service_role/i
    );
  });

  it('Migration 012: accept_tenant_invitation checks expiry with clock_timestamp() AFTER FOR UPDATE lock', () => {
    const invMatch = mig012.match(
      /CREATE OR REPLACE FUNCTION public\.accept_tenant_invitation\(p_raw_token TEXT\)[\s\S]*?\$\$;[\s\S]*$/
    );
    expect(invMatch).not.toBeNull();
    const invSql = invMatch![0];

    expect(invSql).not.toMatch(/v_now\s+TIMESTAMPTZ\s*:=\s*NOW\(\)/i);
    expect(invSql).toMatch(/v_now\s+TIMESTAMPTZ;/i);

    const forUpdateIdx = invSql.indexOf('FOR UPDATE;');
    const clockIdx = invSql.indexOf('v_now := clock_timestamp();');
    const expiryCheckIdx = invSql.indexOf('v_inv.expires_at <= v_now');

    expect(forUpdateIdx).toBeGreaterThan(-1);
    expect(clockIdx).toBeGreaterThan(forUpdateIdx);
    expect(expiryCheckIdx).toBeGreaterThan(clockIdx);
    expect(invSql).toMatch(/email_confirmed_at IS NULL/i);
    expect(invSql).toMatch(/PERFORM public\._apply_tenant_role_transition\(v_uid, v_inv\.tenant_login_id\)/i);
    expect(invSql).toMatch(/GRANT EXECUTE ON FUNCTION public\.accept_tenant_invitation\(TEXT\) TO authenticated/i);
  });

  it('Migration 012: reserve_tenant_login_attempt uses strict > v_now for pending reservations and boundary simulation rejects expires_at = v_now', async () => {
    const reserveMatch = mig012.match(
      /CREATE OR REPLACE FUNCTION public\.reserve_tenant_login_attempt\([\s\S]*?\$\$;[\s\S]*?(?=-- ===)/
    );
    expect(reserveMatch).not.toBeNull();
    const reserveSql = reserveMatch![0];

    const gtMatches = reserveSql.match(/COALESCE\(expires_at,\s*attempted_at \+ make_interval\(secs => v_ttl_seconds\)\)\s*>\s*v_now/g);
    expect(gtMatches).toHaveLength(2);
    expect(reserveSql).not.toMatch(/COALESCE\(expires_at,\s*attempted_at \+ make_interval\(secs => v_ttl_seconds\)\)\s*>=\s*v_now/);

    // Boundary simulation matching Migration 012 exact operators (> v_now for active pending, <= v_now for expired finalization)
    const clock = { nowMs: 1_700_000_000_000 };
    const rows: Array<{
      id: string;
      loginKey: string;
      status: 'pending' | 'failed' | 'succeeded';
      attemptedAtMs: number;
      expiresAtMs: number;
    }> = [];

    const reserve = (loginKey: string, ttlSec = 120, maxAttempts = 5) => {
      const windowStart = clock.nowMs - 15 * 60_000;
      const pendingCutoff = clock.nowMs - ttlSec * 1000;
      const activeCount = rows.filter(
        (r) =>
          r.loginKey === loginKey &&
          ((r.status === 'failed' && r.attemptedAtMs >= windowStart) ||
            (r.status === 'pending' && r.expiresAtMs > clock.nowMs && r.attemptedAtMs >= pendingCutoff))
      ).length;
      if (activeCount >= maxAttempts) return null;
      const id = `b-${rows.length + 1}`;
      rows.push({
        id,
        loginKey,
        status: 'pending',
        attemptedAtMs: clock.nowMs,
        expiresAtMs: clock.nowMs + ttlSec * 1000,
      });
      return id;
    };

    const finalize = (id: string, succeeded: boolean) => {
      const row = rows.find((r) => r.id === id);
      if (!row || row.status !== 'pending') return false;
      if (row.expiresAtMs <= clock.nowMs) return false;
      row.status = succeeded ? 'succeeded' : 'failed';
      return true;
    };

    // Fill 5 pending reservations (maxAttempts = 5)
    for (let i = 0; i < 5; i++) {
      expect(reserve('flat-3b')).not.toBeNull();
    }
    expect(reserve('flat-3b')).toBeNull();

    // Advance to EXACT expiry boundary (expires_at === nowMs):
    // 1) Finalization MUST reject at expires_at = v_now
    clock.nowMs += 120_000;
    expect(finalize('b-1', true)).toBe(false);
    expect(finalize('b-1', false)).toBe(false);

    // 2) Pending counting MUST treat expires_at = v_now as expired, allowing a fresh reservation
    const freshId = reserve('flat-3b');
    expect(freshId).not.toBeNull();

    // 3) Unexpired reservation succeeds once, duplicate rejected
    expect(finalize(freshId!, true)).toBe(true);
    expect(finalize(freshId!, true)).toBe(false);
  });
});
