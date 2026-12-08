export interface StagingGuardResult {
  allowed: boolean;
  projectRef: string | null;
  reason: string;
}

/**
 * Fail-closed Staging-only guard for live Supabase integration tests.
 * Never infers staging status from an arbitrary URL and rejects ambiguous or production targets.
 */
export function evaluateStagingTarget(env: Record<string, string | undefined>): StagingGuardResult {
  const url = env.VITE_SUPABASE_URL?.trim();
  if (!url) {
    return { allowed: false, projectRef: null, reason: 'Missing VITE_SUPABASE_URL.' };
  }
  if (url.includes('your-project-id')) {
    return { allowed: false, projectRef: null, reason: 'Placeholder VITE_SUPABASE_URL is not a valid staging target.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { allowed: false, projectRef: null, reason: 'Malformed VITE_SUPABASE_URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { allowed: false, projectRef: null, reason: 'VITE_SUPABASE_URL must use https: protocol.' };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return { allowed: false, projectRef: null, reason: 'VITE_SUPABASE_URL must not contain credentials.' };
  }

  if (parsed.port !== '') {
    return { allowed: false, projectRef: null, reason: 'VITE_SUPABASE_URL must not specify a custom port.' };
  }

  if (parsed.pathname !== '' && parsed.pathname !== '/') {
    return { allowed: false, projectRef: null, reason: 'VITE_SUPABASE_URL must not contain a URL path.' };
  }

  const hostMatch = /^([a-z0-9-]+)\.supabase\.co$/i.exec(parsed.hostname);
  if (!hostMatch) {
    return {
      allowed: false,
      projectRef: null,
      reason: 'Ambiguous Supabase URL hostname; cannot verify project reference.',
    };
  }

  const projectRef = hostMatch[1].toLowerCase();

  if (env.TEST_STAGING_CONFIRMED?.trim() !== 'true') {
    return {
      allowed: false,
      projectRef,
      reason: 'Missing explicit TEST_STAGING_CONFIRMED=true confirmation.',
    };
  }

  const prodRefs = (env.TEST_PRODUCTION_PROJECT_REFS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (prodRefs.includes(projectRef) || /(^|[-_])(prod|production)([-_]|$)/i.test(projectRef)) {
    return {
      allowed: false,
      projectRef,
      reason: `Refusing to run live tests against production-like project ref "${projectRef}".`,
    };
  }

  const allowlist = (env.TEST_STAGING_PROJECT_ALLOWLIST ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (allowlist.length === 0) {
    return {
      allowed: false,
      projectRef,
      reason: 'TEST_STAGING_PROJECT_ALLOWLIST must specify at least one allowed staging project ref.',
    };
  }

  if (!allowlist.includes(projectRef)) {
    return {
      allowed: false,
      projectRef,
      reason: `Project ref "${projectRef}" is not in TEST_STAGING_PROJECT_ALLOWLIST.`,
    };
  }

  return {
    allowed: true,
    projectRef,
    reason: `Verified staging target "${projectRef}".`,
  };
}

export function assertStagingTargetOrThrow(env: Record<string, string | undefined>): string {
  const result = evaluateStagingTarget(env);
  if (!result.allowed || !result.projectRef) {
    throw new Error(`[STAGING GUARD BLOCKED] ${result.reason}`);
  }
  return result.projectRef;
}
