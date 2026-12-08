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
});
