import { describe, it, expect, beforeAll } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { v4 as uuidv4 } from 'uuid';
import { assertStagingTargetOrThrow } from './stagingGuard';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UntypedSupabaseClient = SupabaseClient<any, 'public', any>;

const liveUrl = process.env.VITE_SUPABASE_URL?.trim();
const liveAnonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();
const userAEmail = process.env.TEST_USER_A_EMAIL?.trim();
const userAPassword = process.env.TEST_USER_A_PASSWORD;
const userBEmail = process.env.TEST_USER_B_EMAIL?.trim();
const userBPassword = process.env.TEST_USER_B_PASSWORD;

const hasLiveEnv = Boolean(
  liveUrl &&
    liveAnonKey &&
    !liveUrl.includes('your-project-id') &&
    userAEmail &&
    userAPassword &&
    userBEmail &&
    userBPassword
);

describe.skipIf(!hasLiveEnv)('Phase 11A (Hardened): Live Staging Supabase Auth, RLS & Storage', () => {
  beforeAll(() => {
    // Fail-closed Staging-only guard BEFORE any Supabase client or DB mutation runs.
    assertStagingTargetOrThrow(process.env);
  });

  async function signInPair() {
    assertStagingTargetOrThrow(process.env);
    const clientA = createClient(liveUrl!, liveAnonKey!);
    const clientB = createClient(liveUrl!, liveAnonKey!);

    const signA = await clientA.auth.signInWithPassword({
      email: userAEmail!,
      password: userAPassword!,
    });
    expect(signA.error).toBeNull();
    const uidA = signA.data.user!.id;

    const signB = await clientB.auth.signInWithPassword({
      email: userBEmail!,
      password: userBPassword!,
    });
    expect(signB.error).toBeNull();
    const uidB = signB.data.user!.id;
    expect(uidA).not.toBe(uidB);

    return { clientA, clientB, uidA, uidB };
  }

  async function runWithPropertyCleanup(
    fn: (ctx: {
      clientA: UntypedSupabaseClient;
      clientB: UntypedSupabaseClient;
      uidA: string;
      propId: string;
    }) => Promise<void>
  ) {
    const { clientA, clientB, uidA } = await signInPair();
    const propId = uuidv4();
    let created = false;
    let testError: unknown = null;
    const cleanupErrors: string[] = [];

    try {
      const { error: insErr } = await clientA.from('properties').insert({
        id: propId,
        user_id: uidA,
        name: `RLS-Test-${propId}`,
        address: 'Dhaka Staging',
      });
      expect(insErr).toBeNull();
      created = true;
      await fn({ clientA, clientB, uidA, propId });
    } catch (err) {
      testError = err;
    } finally {
      if (created) {
        const { error: delErr } = await clientA
          .from('properties')
          .delete()
          .eq('id', propId)
          .eq('user_id', uidA);
        if (delErr) {
          cleanupErrors.push(`Property cleanup failed for ${propId}: ${delErr.message}`);
        }
      }
      await clientA.auth.signOut().catch((e) => cleanupErrors.push(`signOut A failed: ${String(e)}`));
      await clientB.auth.signOut().catch((e) => cleanupErrors.push(`signOut B failed: ${String(e)}`));
    }

    if (testError) {
      if (cleanupErrors.length > 0) {
        console.error('[TEST CLEANUP ERRORS]', cleanupErrors.join('; '));
      }
      throw testError;
    }
    if (cleanupErrors.length > 0) {
      throw new Error(`[CLEANUP FAILED] ${cleanupErrors.join('; ')}`);
    }
  }

  it('allows User A to read its own property', async () => {
    await runWithPropertyCleanup(async ({ clientA, propId }) => {
      const { data, error } = await clientA.from('properties').select('id, name').eq('id', propId);
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data![0].id).toBe(propId);
    });
  });

  it('denies User B cross-user read of User A property', async () => {
    await runWithPropertyCleanup(async ({ clientB, propId }) => {
      const { data } = await clientB.from('properties').select('id').eq('id', propId);
      expect(data ?? []).toHaveLength(0);
    });
  });

  it('denies User B cross-user update and delete of User A property', async () => {
    await runWithPropertyCleanup(async ({ clientA, clientB, propId }) => {
      await clientB.from('properties').update({ name: 'Tampered' }).eq('id', propId);
      await clientB.from('properties').delete().eq('id', propId);

      const { data: stillThere } = await clientA
        .from('properties')
        .select('id, name')
        .eq('id', propId);
      expect(stillThere).toHaveLength(1);
      expect(stillThere![0].name).toBe(`RLS-Test-${propId}`);
    });
  });

  it('enforces effective append-only immutability on audit_logs', async () => {
    const { clientA, clientB, uidA } = await signInPair();
    const auditEntityId = uuidv4();
    let testError: unknown = null;
    const cleanupErrors: string[] = [];

    try {
      const { error: insErr } = await clientA.from('audit_logs').insert({
        user_id: uidA,
        action: 'staging.rls_test',
        entity_type: 'properties',
        entity_id: auditEntityId,
        details_json: { testRun: auditEntityId },
      });
      expect(insErr).toBeNull();

      // RLS has no UPDATE/DELETE policy on audit_logs, so PostgREST may silently affect 0 rows
      // (error === null) before the immutability trigger fires. Verify effective immutability via SELECT.
      await clientA
        .from('audit_logs')
        .update({ action: 'tampered' })
        .eq('entity_id', auditEntityId)
        .eq('user_id', uidA);

      await clientA
        .from('audit_logs')
        .delete()
        .eq('entity_id', auditEntityId)
        .eq('user_id', uidA);

      const { data: rows, error: selErr } = await clientA
        .from('audit_logs')
        .select('action, entity_type, entity_id, details_json')
        .eq('entity_id', auditEntityId)
        .eq('user_id', uidA);

      expect(selErr).toBeNull();
      expect(rows).toHaveLength(1);
      expect(rows![0].action).toBe('staging.rls_test');
      expect(rows![0].entity_type).toBe('properties');
      expect(rows![0].entity_id).toBe(auditEntityId);
      expect(rows![0].details_json).toEqual({ testRun: auditEntityId });
    } catch (err) {
      testError = err;
    } finally {
      await clientA.auth.signOut().catch((e) => cleanupErrors.push(`signOut A failed: ${String(e)}`));
      await clientB.auth.signOut().catch((e) => cleanupErrors.push(`signOut B failed: ${String(e)}`));
    }

    if (testError) {
      if (cleanupErrors.length > 0) console.error('[AUDIT TEST CLEANUP ERRORS]', cleanupErrors.join('; '));
      throw testError;
    }
    if (cleanupErrors.length > 0) {
      throw new Error(`[CLEANUP FAILED] ${cleanupErrors.join('; ')}`);
    }
  });

  it('enforces private storage upload/download RLS on dpdc-attachments', async () => {
    const { clientA, clientB, uidA } = await signInPair();
    const filePath = `${uidA}/rls-test-${uuidv4()}.txt`;
    let uploaded = false;
    let testError: unknown = null;
    const cleanupErrors: string[] = [];

    try {
      const payload = new TextEncoder().encode(`staging-rls-${filePath}`);
      const { error: upErr } = await clientA.storage
        .from('dpdc-attachments')
        .upload(filePath, payload, { contentType: 'text/plain', upsert: false });
      expect(upErr).toBeNull();
      uploaded = true;

      const { data: ownDl, error: ownDlErr } = await clientA.storage
        .from('dpdc-attachments')
        .download(filePath);
      expect(ownDlErr).toBeNull();
      expect(ownDl).not.toBeNull();

      const { data: crossDl, error: crossDlErr } = await clientB.storage
        .from('dpdc-attachments')
        .download(filePath);
      expect(crossDl).toBeNull();
      expect(crossDlErr).not.toBeNull();
    } catch (err) {
      testError = err;
    } finally {
      if (uploaded) {
        const { error: rmErr } = await clientA.storage.from('dpdc-attachments').remove([filePath]);
        if (rmErr) {
          cleanupErrors.push(`Storage cleanup failed for ${filePath}: ${rmErr.message}`);
        }
      }
      await clientA.auth.signOut().catch((e) => cleanupErrors.push(`signOut A failed: ${String(e)}`));
      await clientB.auth.signOut().catch((e) => cleanupErrors.push(`signOut B failed: ${String(e)}`));
    }

    if (testError) {
      if (cleanupErrors.length > 0) console.error('[STORAGE CLEANUP ERRORS]', cleanupErrors.join('; '));
      throw testError;
    }
    if (cleanupErrors.length > 0) {
      throw new Error(`[CLEANUP FAILED] ${cleanupErrors.join('; ')}`);
    }
  });

  it('denies unauthenticated access to known properties and audit_logs records', async () => {
    await runWithPropertyCleanup(async ({ clientA, uidA, propId }) => {
      const { error: auditErr } = await clientA.from('audit_logs').insert({
        user_id: uidA,
        action: 'staging.anon_denial_test',
        entity_type: 'properties',
        entity_id: propId,
        details_json: { testRun: propId },
      });
      expect(auditErr).toBeNull();

      const anonClient = createClient(liveUrl!, liveAnonKey!);
      const { data: props } = await anonClient.from('properties').select('id').eq('id', propId);
      expect(props ?? []).toHaveLength(0);

      const { data: audits } = await anonClient
        .from('audit_logs')
        .select('id')
        .eq('entity_id', propId);
      expect(audits ?? []).toHaveLength(0);
    });
  });
});
