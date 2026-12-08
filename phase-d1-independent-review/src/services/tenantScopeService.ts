import { getActiveAccountState, type ActiveAccountMode } from '@/database/accountDbManager';
import type {
  BillResultRecord,
  BillingCycleRecord,
  MeterReadingRecord,
  MeterRecord,
  PaymentRecord,
  PropertyMembershipRecord,
  PropertyRecord,
  ResidentRecord,
  UUID,
} from '@/types/database';

export class TenantReadOnlyError extends Error {
  constructor(
    message = 'Tenant accounts have read-only access and cannot create, modify, or delete records.'
  ) {
    super(message);
    this.name = 'TenantReadOnlyError';
  }
}

export class TenantAuthorizationError extends Error {
  constructor(message = 'Unauthorized tenant access.') {
    super(message);
    this.name = 'TenantAuthorizationError';
  }
}

/**
 * Enforces fail-closed read-only protection for Tenant accounts at the repository/service layer.
 * Note: Production authorization still depends on verified PostgreSQL RLS policies.
 */
export function assertCanMutateAccountData(
  mode: ActiveAccountMode = getActiveAccountState().mode
): void {
  if (mode === 'tenant') {
    throw new TenantReadOnlyError();
  }
}

export interface TenantScope {
  userId: UUID;
  isActive: boolean;
  propertyIds: Set<UUID>;
  meterIds: Set<UUID>;
  residentIds: Set<UUID>;
}

/**
 * Resolves the authoritative Tenant scope from active memberships.
 * Never trusts client-provided property/meter IDs outside active memberships bound to the authenticated user.
 */
export function resolveAuthoritativeTenantScope(params: {
  userId: UUID;
  memberships: PropertyMembershipRecord[];
}): TenantScope {
  const activeState = getActiveAccountState();
  const effectiveUserId =
    activeState.mode === 'tenant' && activeState.authUid ? activeState.authUid : params.userId;

  if (activeState.mode === 'tenant') {
    if (!activeState.authUid) {
      return {
        userId: params.userId,
        isActive: false,
        propertyIds: new Set(),
        meterIds: new Set(),
        residentIds: new Set(),
      };
    }
    if (params.userId !== activeState.authUid) {
      throw new TenantAuthorizationError(
        'Tenant identity mismatch: requested userId does not match authenticated session.'
      );
    }
  }

  const activeMemberships = params.memberships.filter(
    (m) =>
      m.user_id === effectiveUserId &&
      m.role === 'tenant' &&
      m.status === 'active'
  );

  const propertyIds = new Set<UUID>();
  const meterIds = new Set<UUID>();
  const residentIds = new Set<UUID>();

  for (const m of activeMemberships) {
    propertyIds.add(m.property_id);
    if (m.meter_id) meterIds.add(m.meter_id);
    if (m.resident_id) residentIds.add(m.resident_id);
  }

  return {
    userId: effectiveUserId,
    isActive: activeMemberships.length > 0,
    propertyIds,
    meterIds,
    residentIds,
  };
}

export function filterTenantProperties(
  properties: PropertyRecord[],
  scope: TenantScope
): PropertyRecord[] {
  if (!scope.isActive) return [];
  return properties.filter((p) => p.deleted_at === null && scope.propertyIds.has(p.id));
}

export function filterTenantMeters(
  meters: MeterRecord[],
  scope: TenantScope
): MeterRecord[] {
  if (!scope.isActive) return [];
  return meters.filter((m) => m.deleted_at === null && scope.meterIds.has(m.id));
}

export function filterTenantResidents(
  residents: ResidentRecord[],
  scope: TenantScope
): ResidentRecord[] {
  if (!scope.isActive) return [];
  return residents.filter((r) => r.deleted_at === null && scope.residentIds.has(r.id));
}

export function filterTenantReadings(
  readings: MeterReadingRecord[],
  scope: TenantScope
): MeterReadingRecord[] {
  if (!scope.isActive) return [];
  return readings.filter((r) => r.deleted_at === null && scope.meterIds.has(r.meter_id));
}

export function filterTenantBillingCycles(
  cycles: BillingCycleRecord[],
  scope: TenantScope
): BillingCycleRecord[] {
  if (!scope.isActive) return [];
  return cycles.filter(
    (c) =>
      c.deleted_at === null &&
      (c.status === 'finalized' || c.status === 'closed') &&
      scope.propertyIds.has(c.property_id)
  );
}

export function filterTenantBillResults(
  bills: BillResultRecord[],
  scope: TenantScope,
  allowedCycleIds?: Set<UUID>
): BillResultRecord[] {
  if (!scope.isActive) return [];
  return bills.filter((b) => {
    if (b.deleted_at !== null) return false;
    if (allowedCycleIds && !allowedCycleIds.has(b.billing_cycle_id)) return false;
    return (
      scope.meterIds.has(b.meter_id) ||
      (b.resident_id !== null && scope.residentIds.has(b.resident_id))
    );
  });
}

export function filterTenantPayments(
  payments: PaymentRecord[],
  scope: TenantScope,
  allowedBillIds?: Set<UUID>
): PaymentRecord[] {
  if (!scope.isActive) return [];
  return payments.filter((p) => {
    if (p.deleted_at !== null) return false;
    return (
      (p.resident_id !== null && scope.residentIds.has(p.resident_id)) ||
      (p.bill_result_id !== null && Boolean(allowedBillIds?.has(p.bill_result_id)))
    );
  });
}
