import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';

import {
  DpdcDatabase,
  activateAuthenticatedAccountDatabase,
  createRepositories,
  logoutAndIsolateAccount,
  switchToGuestDatabase,
} from '@/database';
import {
  TenantAuthorizationError,
  TenantReadOnlyError,
  assertCanMutateAccountData,
  filterTenantBillResults,
  filterTenantBillingCycles,
  filterTenantMeters,
  filterTenantPayments,
  filterTenantProperties,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';
import { isTenantPortalEnabled } from '@/services/featureGates';
import {
  createValidatedBillingCycle,
  createValidatedRecharge,
  finalizeBillingCycle,
  recordValidatedPayment,
} from '@/modules/billing/billingService';
import { loadDashboardData, loadTenantDashboardData } from '@/modules/dashboard/dashboardService';
import { generateReportData } from '@/modules/reports/reportService';
import { I18nProvider } from '@/i18n/I18nContext';
import { ToastProvider } from '@/components/ui';
import { DashboardPage } from '@/modules/dashboard/DashboardPage';
import { PropertiesPage } from '@/modules/properties/PropertiesPage';
import { ReportsPage } from '@/modules/reports/ReportsPage';
import type { PropertyMembershipRecord } from '@/types/database';

const mockUserState = {
  userId: 'owner-1',
  authUserId: 'owner-1' as string | null,
  isAuthenticated: true,
  accountRole: 'owner' as 'owner' | 'tenant',
  accountMode: 'owner' as 'guest' | 'owner' | 'tenant',
  accountDbName: 'dpdc_pim_owner-1',
  accountEpoch: 1,
  tenantMemberships: [] as PropertyMembershipRecord[],
};

vi.mock('@/app/UserContext', () => ({
  useCurrentUser: () => ({
    ...mockUserState,
    database: {} as DpdcDatabase,
    repos: {} as ReturnType<typeof createRepositories>,
  }),
}));

describe('Phase D1: Tenant Dashboard, Role-Aware Read-Only UI & Service Authorization', () => {
  let testDb: DpdcDatabase;

  beforeEach(() => {
    switchToGuestDatabase();
    testDb = new DpdcDatabase(`phase_d1_${uuidv4()}`);
    mockUserState.userId = 'owner-1';
    mockUserState.authUserId = 'owner-1';
    mockUserState.isAuthenticated = true;
    mockUserState.accountRole = 'owner';
    mockUserState.accountMode = 'owner';
    mockUserState.tenantMemberships = [];
  });

  afterEach(async () => {
    logoutAndIsolateAccount();
    switchToGuestDatabase();
    await testDb.delete();
  });

  it('1 & 2: Owner and Guest dashboards retain full KPIs, recharge summaries, and PIM cards', async () => {
    const ownerRes = await loadDashboardData(testDb, 'owner-1', 'all_time');
    expect(ownerRes.kpis).toHaveProperty('totalRechargePaisa');
    expect(ownerRes.kpis).toHaveProperty('totalEmergencyDeductedPaisa');
    expect(ownerRes.pimSummary).toHaveProperty('totalActiveRecords');

    // Render Owner dashboard
    mockUserState.accountMode = 'owner';
    const { unmount } = render(
      <MemoryRouter>
        <I18nProvider>
          <ToastProvider>
            <DashboardPage />
          </ToastProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.queryByText(/Loading analytics/i)).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Tenant Dashboard')).not.toBeInTheDocument();
    unmount();

    // Render Guest dashboard
    mockUserState.accountMode = 'guest';
    mockUserState.authUserId = null;
    mockUserState.isAuthenticated = false;
    render(
      <MemoryRouter>
        <I18nProvider>
          <ToastProvider>
            <DashboardPage />
          </ToastProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.queryByText(/Loading analytics/i)).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Tenant Dashboard')).not.toBeInTheDocument();
  });

  it('3 & 6: Tenant dashboard and report services return ONLY assigned property/meter/bills/payments and block cross-tenant access', async () => {
    const now = '2026-12-08T00:00:00.000Z';
    const ownerId = 'owner-uid-1';
    const tenantA = 'tenant-uid-a';
    const tenantB = 'tenant-uid-b';

    await testDb.properties.bulkPut([
      {
        id: 'prop-a',
        user_id: ownerId,
        name: 'House A',
        address: 'Dhaka',
        description: '',
        is_active: true,
        is_default: true,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
      {
        id: 'prop-b',
        user_id: ownerId,
        name: 'House B (Other)',
        address: 'Chattogram',
        description: '',
        is_active: true,
        is_default: false,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ]);

    await testDb.meters.bulkPut([
      {
        id: 'meter-a',
        user_id: ownerId,
        property_id: 'prop-a',
        parent_meter_id: null,
        name: 'Flat 2A',
        meter_number: 'M-2A',
        meter_type: 'sub',
        resident_id: 'res-a',
        installation_date: '2026-01-01',
        initial_reading: 0,
        notes: '',
        replaced_by_meter_id: null,
        is_active: true,
        sort_order: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
      {
        id: 'meter-b',
        user_id: ownerId,
        property_id: 'prop-b',
        parent_meter_id: null,
        name: 'Flat 3B (Other)',
        meter_number: 'M-3B',
        meter_type: 'sub',
        resident_id: 'res-b',
        installation_date: '2026-01-01',
        initial_reading: 0,
        notes: '',
        replaced_by_meter_id: null,
        is_active: true,
        sort_order: 2,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ]);

    await testDb.billing_cycles.bulkPut([
      {
        id: 'cycle-finalized',
        user_id: ownerId,
        property_id: 'prop-a',
        main_meter_id: 'meter-main',
        name: 'Dec 2026',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        reading_date: '2026-12-31',
        previous_balance_paisa: 0,
        remaining_balance_paisa: 0,
        emergency_used_paisa: 0,
        emergency_deducted_paisa: 0,
        emergency_allocation_method: 'equal',
        meter_difference_mode: 'informational',
        meter_difference_cost_paisa: 0,
        override_energy_cost_paisa: null,
        notes: '',
        status: 'finalized',
        finalized_at: now,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
      {
        id: 'cycle-draft',
        user_id: ownerId,
        property_id: 'prop-a',
        main_meter_id: 'meter-main',
        name: 'Jan 2027 Draft',
        start_date: '2027-01-01',
        end_date: '2027-01-31',
        reading_date: '2027-01-31',
        previous_balance_paisa: 0,
        remaining_balance_paisa: 0,
        emergency_used_paisa: 0,
        emergency_deducted_paisa: 0,
        emergency_allocation_method: 'equal',
        meter_difference_mode: 'informational',
        meter_difference_cost_paisa: 0,
        override_energy_cost_paisa: null,
        notes: '',
        status: 'draft',
        finalized_at: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ]);

    await testDb.bill_results.bulkPut([
      {
        id: 'bill-a',
        user_id: ownerId,
        billing_cycle_id: 'cycle-finalized',
        meter_id: 'meter-a',
        resident_id: 'res-a',
        usage_units: 120,
        energy_cost_paisa: 80000,
        fixed_charge_paisa: 5000,
        extra_charge_paisa: 0,
        emergency_credit_paisa: 0,
        total_bill_paisa: 85000,
        snapshot_json: '{}',
        is_locked: true,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
      {
        id: 'bill-b-other',
        user_id: ownerId,
        billing_cycle_id: 'cycle-finalized',
        meter_id: 'meter-b',
        resident_id: 'res-b',
        usage_units: 300,
        energy_cost_paisa: 200000,
        fixed_charge_paisa: 5000,
        extra_charge_paisa: 0,
        emergency_credit_paisa: 0,
        total_bill_paisa: 205000,
        snapshot_json: '{}',
        is_locked: true,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ]);

    await testDb.payments.put({
      id: 'pay-a',
      user_id: ownerId,
      resident_id: 'res-a',
      bill_result_id: 'bill-a',
      amount_paisa: 50000,
      payment_date: '2026-12-08',
      method: 'bKash',
      reference: 'TX1',
      notes: '',
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });

    await testDb.recharges.put({
      id: 'rech-owner-secret',
      user_id: ownerId,
      billing_cycle_id: 'cycle-finalized',
      property_id: 'prop-a',
      main_meter_id: 'meter-main',
      amount_paisa: 500000,
      previous_balance_paisa: 0,
      emergency_credit_paisa: 0,
      emergency_deduction_paisa: 0,
      actual_credited_paisa: 500000,
      current_balance_paisa: 500000,
      recharge_date: '2026-12-01',
      token_number: 'SECRET-TOKEN',
      notes: '',
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });

    const membershipsA: PropertyMembershipRecord[] = [
      {
        id: 'mem-a',
        property_id: 'prop-a',
        user_id: tenantA,
        owner_id: ownerId,
        role: 'tenant',
        resident_id: 'res-a',
        meter_id: 'meter-a',
        status: 'active',
        created_at: now,
        updated_at: now,
      },
      // Suspended membership for prop-b must NOT grant access
      {
        id: 'mem-b-susp',
        property_id: 'prop-b',
        user_id: tenantA,
        owner_id: ownerId,
        role: 'tenant',
        resident_id: 'res-b',
        meter_id: 'meter-b',
        status: 'suspended',
        created_at: now,
        updated_at: now,
      },
    ];

    activateAuthenticatedAccountDatabase({
      authUid: tenantA,
      verifiedSessionUid: tenantA,
      accountRole: 'tenant',
    });

    const dash = await loadTenantDashboardData(testDb, tenantA, membershipsA);
    expect(dash.hasActiveMembership).toBe(true);
    expect(dash.assignedProperties.map((p) => p.id)).toEqual(['prop-a']);
    expect(dash.assignedMeters.map((m) => m.id)).toEqual(['meter-a']);
    expect(dash.totalConsumptionUnits).toBe(120);
    expect(dash.totalFinalizedPayablePaisa).toBe(85000);
    expect(dash.totalPaymentsReceivedPaisa).toBe(50000);
    expect(dash.outstandingBalancePaisa).toBe(35000);

    // Tenant report must exclude recharges and other tenants' bills
    const report = await generateReportData(
      testDb,
      tenantA,
      {},
      { accountMode: 'tenant', memberships: membershipsA }
    );
    expect(report.summary.rechargeTotalPaisa).toBe(0);
    expect(report.summary.finalizedPayablePaisa).toBe(85000);
    expect(report.summary.paymentsReceivedPaisa).toBe(50000);

    // Cross-tenant identity mismatch must throw TenantAuthorizationError
    await expect(loadTenantDashboardData(testDb, tenantB, membershipsA)).rejects.toThrow(
      TenantAuthorizationError
    );

    // Direct scope filter helpers return empty when no active membership exists
    const inactiveScope = resolveAuthoritativeTenantScope({ userId: tenantA, memberships: [] });
    expect(filterTenantProperties(await testDb.properties.toArray(), inactiveScope)).toHaveLength(0);
    expect(filterTenantMeters(await testDb.meters.toArray(), inactiveScope)).toHaveLength(0);
    expect(filterTenantBillingCycles(await testDb.billing_cycles.toArray(), inactiveScope)).toHaveLength(0);
    expect(filterTenantBillResults(await testDb.bill_results.toArray(), inactiveScope)).toHaveLength(0);
    expect(filterTenantPayments(await testDb.payments.toArray(), inactiveScope)).toHaveLength(0);
  });

  it('4: Tenant UI hides Owner-only dashboard cards, write buttons, and Owner report tabs', async () => {
    mockUserState.userId = 'tenant-uid-a';
    mockUserState.authUserId = 'tenant-uid-a';
    mockUserState.accountRole = 'tenant';
    mockUserState.accountMode = 'tenant';
    mockUserState.tenantMemberships = [];

    const { unmount: unmountDash } = render(
      <MemoryRouter>
        <I18nProvider>
          <ToastProvider>
            <DashboardPage />
          </ToastProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('Tenant Dashboard')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Emergency/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Active Submeters/i)).not.toBeInTheDocument();
    unmountDash();

    const { unmount: unmountProps } = render(
      <MemoryRouter>
        <I18nProvider>
          <ToastProvider>
            <PropertiesPage />
          </ToastProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    expect(screen.queryByText(/Add Property/i)).not.toBeInTheDocument();
    unmountProps();

    render(
      <MemoryRouter>
        <I18nProvider>
          <ToastProvider>
            <ReportsPage />
          </ToastProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('Overview')).toBeInTheDocument();
    });
    expect(screen.queryByText('Recharges')).not.toBeInTheDocument();
    expect(screen.queryByText('Emergency Credit')).not.toBeInTheDocument();
    expect(screen.queryByText('Tariffs & Charges')).not.toBeInTheDocument();
    expect(screen.queryByText('Reconciliation')).not.toBeInTheDocument();
  });

  it('5: Tenant cannot execute unauthorized repository or billing service mutations', async () => {
    activateAuthenticatedAccountDatabase({
      authUid: 'tenant-uid-a',
      verifiedSessionUid: 'tenant-uid-a',
      accountRole: 'tenant',
    });

    expect(() => assertCanMutateAccountData()).toThrow(TenantReadOnlyError);

    const repos = createRepositories(testDb);
    await expect(
      repos.properties.create('tenant-uid-a', {
        name: 'Hijack',
        address: '',
        description: '',
        is_active: true,
        is_default: false,
      })
    ).rejects.toThrow(TenantReadOnlyError);

    await expect(
      repos.residents.assignSubmeter('tenant-uid-a', {
        propertyId: 'p1',
        meterId: 'm1',
        residentId: 'r1',
        effectiveFrom: '2026-12-08',
      })
    ).rejects.toThrow(TenantReadOnlyError);

    await expect(
      createValidatedBillingCycle(testDb, 'tenant-uid-a', {
        property_id: 'p1',
        main_meter_id: 'm1',
        name: 'C1',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        reading_date: '2026-12-31',
        previous_balance_paisa: 0,
        remaining_balance_paisa: 0,
        emergency_used_paisa: 0,
        emergency_deducted_paisa: 0,
        emergency_allocation_method: 'equal',
        meter_difference_mode: 'informational',
        meter_difference_cost_paisa: 0,
        override_energy_cost_paisa: null,
        notes: '',
      })
    ).rejects.toThrow(TenantReadOnlyError);

    await expect(
      createValidatedRecharge(testDb, 'tenant-uid-a', {
        billing_cycle_id: 'c1',
        property_id: 'p1',
        main_meter_id: 'm1',
        amount_paisa: 1000,
        previous_balance_paisa: 0,
        emergency_credit_paisa: 0,
        emergency_deduction_paisa: 0,
        actual_credited_paisa: 1000,
        current_balance_paisa: 1000,
        recharge_date: '2026-12-01',
        token_number: null,
        notes: '',
      })
    ).rejects.toThrow(TenantReadOnlyError);

    await expect(finalizeBillingCycle(testDb, 'tenant-uid-a', 'c1')).rejects.toThrow(
      TenantReadOnlyError
    );

    await expect(
      recordValidatedPayment(testDb, 'tenant-uid-a', {
        billResultId: 'b1',
        amountPaisa: 100,
        paymentDate: '2026-12-08',
        method: 'Cash',
      })
    ).rejects.toThrow(TenantReadOnlyError);
  });

  it('8: Production Tenant Portal remains disabled even if VITE_ENABLE_TENANT_PORTAL is true', () => {
    expect(isTenantPortalEnabled({ PROD: true, VITE_ENABLE_TENANT_PORTAL: 'true' })).toBe(false);
    expect(isTenantPortalEnabled({ PROD: true, VITE_ENABLE_TENANT_PORTAL: 'false' })).toBe(false);
  });
});
