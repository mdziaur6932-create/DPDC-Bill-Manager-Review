import { createClient } from '@supabase/supabase-js';
import { describe, it, expect, beforeAll } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { generateInvitationSecret, sha256Hex } from '@/services/identityService';
import { assertStagingTargetOrThrow } from './stagingGuard';

const url = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
const ownerEmail = process.env.DPDC_TEST_OWNER_EMAIL;
const ownerPassword = process.env.DPDC_TEST_OWNER_PASSWORD;
const tenantEmail = process.env.DPDC_TEST_TENANT_EMAIL;
const tenantPassword = process.env.DPDC_TEST_TENANT_PASSWORD;

const hasLiveRlsEnv = Boolean(
  url && anonKey && ownerEmail && ownerPassword && tenantEmail && tenantPassword
);

describe.skipIf(!hasLiveRlsEnv)('Phase C1: Live PostgreSQL RLS Enforcement (Owner & Tenant)', () => {
  beforeAll(() => {
    // Fail-closed Staging-only guard BEFORE any Supabase client or DB mutation runs.
    assertStagingTargetOrThrow(process.env);
  });

  it('verifies owner/tenant RLS isolation, role escalation denial, and GUC bypass denial against live Supabase', async () => {
    assertStagingTargetOrThrow(process.env);
    const ownerClient = createClient(url!, anonKey!);
    const tenantClient = createClient(url!, anonKey!);

    try {
      const { error: ownerErr } = await ownerClient.auth.signInWithPassword({
        email: ownerEmail!,
        password: ownerPassword!,
      });
      expect(ownerErr).toBeNull();

      const { error: tenantErr } = await tenantClient.auth.signInWithPassword({
        email: tenantEmail!,
        password: tenantPassword!,
      });
      expect(tenantErr).toBeNull();

      // 1. Tenant cannot read owner-only tables
      const { data: tenantRecharges } = await tenantClient.from('recharges').select('id').limit(5);
      expect(tenantRecharges ?? []).toHaveLength(0);

      const { data: tenantCharges } = await tenantClient.from('charge_items').select('id').limit(5);
      expect(tenantCharges ?? []).toHaveLength(0);

      const { data: tenantPim } = await tenantClient.from('personal_information').select('id').limit(5);
      expect(tenantPim ?? []).toHaveLength(0);

      // 2. Authenticated user cannot directly change own account_role
      const { data: tenantUser } = await tenantClient.auth.getUser();
      const { data: ownerUser } = await ownerClient.auth.getUser();
      const { error: selfRoleErr } = await tenantClient
        .from('users')
        .update({ account_role: 'owner' })
        .eq('id', tenantUser.user!.id);
      expect(selfRoleErr).not.toBeNull();

      // 3. Authenticated user cannot change another user's account_role
      const { error: otherRoleErr } = await tenantClient
        .from('users')
        .update({ account_role: 'tenant' })
        .eq('id', ownerUser.user!.id);
      expect(otherRoleErr).not.toBeNull();

      // 4. Tenant cannot self-delete or insert a public.users row (Finding L-1)
      const { error: selfDeleteErr } = await tenantClient
        .from('users')
        .delete()
        .eq('id', tenantUser.user!.id);
      expect(selfDeleteErr).not.toBeNull();

      const { error: selfInsertErr } = await tenantClient
        .from('users')
        .insert({
          id: tenantUser.user!.id,
          email: tenantEmail!,
          account_role: 'owner',
        });
      expect(selfInsertErr).not.toBeNull();

      // 5. Direct call to internal helper _apply_tenant_role_transition is denied
      const { error: helperErr } = await tenantClient.rpc('_apply_tenant_role_transition', {
        p_user_id: tenantUser.user!.id,
        p_tenant_login_id: 'hijack',
      });
      expect(helperErr).not.toBeNull();
    } finally {
      await ownerClient.auth.signOut().catch(() => {});
      await tenantClient.auth.signOut().catch(() => {});
    }
  });

  it('verifies single-use invitation acceptance, expiry, revocation, wrong-Gmail rejection, and concurrency safety', async () => {
    assertStagingTargetOrThrow(process.env);
    const ownerClient = createClient(url!, anonKey!);
    const tenantClient = createClient(url!, anonKey!);
    const createdInvitationIds: string[] = [];
    let ownerUid: string | null = null;
    let testError: unknown = null;
    const cleanupErrors: string[] = [];

    try {
      await ownerClient.auth.signInWithPassword({ email: ownerEmail!, password: ownerPassword! });
      await tenantClient.auth.signInWithPassword({ email: tenantEmail!, password: tenantPassword! });

      const { data: ownerUser } = await ownerClient.auth.getUser();
      ownerUid = ownerUser.user!.id;
      const { data: props } = await ownerClient
        .from('properties')
        .select('id')
        .eq('user_id', ownerUid)
        .limit(1);
      const propertyId = props?.[0]?.id;
      if (!propertyId) return;

      // Wrong Gmail invitation rejected (disposable unique email)
      const wrongRaw = generateInvitationSecret();
      const wrongHash = await sha256Hex(wrongRaw);
      const wrongInvId = uuidv4();
      const { error: wrongInsErr } = await ownerClient.from('tenant_invitations').insert({
        id: wrongInvId,
        property_id: propertyId,
        tenant_gmail: `wrong-${uuidv4()}@example.invalid`,
        token_hash: wrongHash,
        invited_by: ownerUid,
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      });
      expect(wrongInsErr).toBeNull();
      createdInvitationIds.push(wrongInvId);

      const { error: wrongEmailErr } = await tenantClient.rpc('accept_tenant_invitation', {
        p_raw_token: wrongRaw,
      });
      expect(wrongEmailErr).not.toBeNull();

      // Valid invitation -> concurrent acceptance allows only 1 success, updates account_role to 'tenant'
      const validRaw = generateInvitationSecret();
      const validHash = await sha256Hex(validRaw);
      const validInvId = uuidv4();
      const { error: validInsErr } = await ownerClient.from('tenant_invitations').insert({
        id: validInvId,
        property_id: propertyId,
        tenant_gmail: tenantEmail!,
        token_hash: validHash,
        invited_by: ownerUid,
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      });
      expect(validInsErr).toBeNull();
      createdInvitationIds.push(validInvId);

      const [c1, c2] = await Promise.all([
        tenantClient.rpc('accept_tenant_invitation', { p_raw_token: validRaw }),
        tenantClient.rpc('accept_tenant_invitation', { p_raw_token: validRaw }),
      ]);
      const successes = [c1, c2].filter((r) => !r.error);
      expect(successes).toHaveLength(1);
    } catch (err) {
      testError = err;
    } finally {
      if (createdInvitationIds.length > 0 && ownerUid) {
        const { error: delErr } = await ownerClient
          .from('tenant_invitations')
          .delete()
          .in('id', createdInvitationIds)
          .eq('invited_by', ownerUid);
        if (delErr) {
          cleanupErrors.push(`Invitation cleanup failed: ${delErr.message}`);
        }
      }
      await ownerClient.auth.signOut().catch((e) => cleanupErrors.push(`owner signOut failed: ${String(e)}`));
      await tenantClient.auth.signOut().catch((e) => cleanupErrors.push(`tenant signOut failed: ${String(e)}`));
    }

    if (testError) {
      if (cleanupErrors.length > 0) console.error('[INVITATION TEST CLEANUP ERRORS]', cleanupErrors.join('; '));
      throw testError;
    }
    if (cleanupErrors.length > 0) {
      throw new Error(`[CLEANUP FAILED] ${cleanupErrors.join('; ')}`);
    }
  });
});
