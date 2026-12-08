import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  activateAuthenticatedAccountDatabase,
  createRepositories,
  db,
  getAccountEpoch,
  getActiveAccountState,
  logoutAndIsolateAccount,
  switchToGuestDatabase,
  type ActiveAccountMode,
  type DpdcDatabase,
} from '@/database';
import { getSupabaseClient } from '@/services/supabaseClient';
import {
  fetchActiveMemberships,
  fetchAuthenticatedUserProfile,
  getAuthoritativeAuthUserId,
} from '@/services/identityService';
import type { AccountRole, PropertyMembershipRecord } from '@/types/database';

const LOCAL_USER_KEY = 'dpdc_local_user_id';

export function getOrCreateLocalUserId(): string {
  const existing = localStorage.getItem(LOCAL_USER_KEY);
  if (existing) return existing;
  const created = uuidv4();
  localStorage.setItem(LOCAL_USER_KEY, created);
  return created;
}

export interface UserContextValue {
  /** Authoritative `auth.uid()` when authenticated, or Guest local-only UUID when unauthenticated. */
  userId: string;
  /** Non-null only when a verified Supabase Auth session is active. */
  authUserId: string | null;
  isAuthenticated: boolean;
  /** Server-authoritative role ('owner' | 'tenant'); defaults to 'owner' in Guest local-only mode. */
  accountRole: AccountRole;
  accountMode: ActiveAccountMode;
  accountDbName: string;
  accountEpoch: number;
  tenantMemberships: PropertyMembershipRecord[];
  database: DpdcDatabase;
  repos: ReturnType<typeof createRepositories>;
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [accountRole, setAccountRole] = useState<AccountRole>('owner');
  const [tenantMemberships, setTenantMemberships] = useState<PropertyMembershipRecord[]>([]);
  const [accountEpoch, setAccountEpoch] = useState<number>(() => getAccountEpoch());
  const localGuestId = useMemo(() => getOrCreateLocalUserId(), []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      switchToGuestDatabase();
      setAccountEpoch(getAccountEpoch());
      return;
    }

    let active = true;

    const syncSession = async (uid: string | null) => {
      if (!active) return;

      // Immediately invalidate previous account context & close DB handle before any async work
      logoutAndIsolateAccount();
      setAuthUserId(null);
      setAccountRole('owner');
      setTenantMemberships([]);
      const transitionEpoch = getAccountEpoch();
      setAccountEpoch(transitionEpoch);

      if (!uid) {
        return;
      }

      let profile = null;
      try {
        profile = await fetchAuthenticatedUserProfile(client);
      } catch {
        profile = null;
      }

      // Abort if unmounted, epoch invalidated by a newer switch, or session UID changed
      const revalidatedUid = await getAuthoritativeAuthUserId(client);
      if (!active || transitionEpoch !== getAccountEpoch() || revalidatedUid !== uid) {
        return;
      }

      // Least-privilege fallback ('tenant') if profile fetch failed
      const resolvedRole: AccountRole =
        profile?.account_role === 'owner' ? 'owner' : 'tenant';

      let memberships: PropertyMembershipRecord[] = [];
      if (resolvedRole === 'tenant') {
        try {
          memberships = await fetchActiveMemberships(client);
        } catch {
          memberships = [];
        }
        const postMembershipUid = await getAuthoritativeAuthUserId(client);
        if (!active || transitionEpoch !== getAccountEpoch() || postMembershipUid !== uid) {
          return;
        }
      }

      activateAuthenticatedAccountDatabase({
        authUid: uid,
        verifiedSessionUid: revalidatedUid,
        accountRole: resolvedRole,
      });

      setAuthUserId(uid);
      setAccountRole(resolvedRole);
      setTenantMemberships(memberships);
      setAccountEpoch(getAccountEpoch());
    };

    void client.auth.getSession().then(({ data }) => {
      void syncSession(data.session?.user?.id ?? null);
    });

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      void syncSession(session?.user?.id ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<UserContextValue>(() => {
    const activeState = getActiveAccountState();
    return {
      userId: authUserId ?? localGuestId,
      authUserId,
      isAuthenticated: authUserId !== null,
      accountRole,
      accountMode: authUserId === null ? 'guest' : accountRole,
      accountDbName: activeState.dbName,
      accountEpoch,
      tenantMemberships,
      database: db,
      repos: createRepositories(db),
    };
  }, [authUserId, localGuestId, accountRole, accountEpoch, tenantMemberships]);

  return (
    <UserContext.Provider value={value}>
      <React.Fragment key={`${value.userId}:${value.accountEpoch}`}>{children}</React.Fragment>
    </UserContext.Provider>
  );
}

export function useCurrentUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error('useCurrentUser must be used inside UserProvider');
  return ctx;
}
