import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';

import {
  db,
  activateAuthenticatedAccountDatabase,
  createRepositories,
  logoutAndIsolateAccount,
  switchToGuestDatabase,
} from '@/database';
import * as XLSX from 'xlsx';
import { TenantReadOnlyError } from '@/services/tenantScopeService';
import { isTenantPortalEnabled } from '@/services/featureGates';
import { generateReportData } from '@/modules/reports/reportService';
import { buildMonthlyWorkbook, buildYearlyWorkbook } from '@/modules/reports/excelExport';
import { buildReportPdfHtml } from '@/modules/reports/pdfExport';
import { I18nProvider } from '@/i18n/I18nContext';
import { ToastProvider } from '@/components/ui';
import { MetersPage } from '@/modules/meters/MetersPage';
import { ResidentsPage } from '@/modules/residents/ResidentsPage';
import { BillingCyclesPage } from '@/modules/billing/BillingCyclesPage';
import { ReadingsPage } from '@/modules/readings/ReadingsPage';
import { PaymentsPage } from '@/modules/payments/PaymentsPage';
import type { PropertyMembershipRecord } from '@/types/database';

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const TENANT_A_ID = '00000000-0000-4000-8000-000000000002';

const mockState = {
  userId: OWNER_ID,
  authUserId: OWNER_ID as string | null,
  isAuthenticated: true,
  accountRole: 'owner' as 'owner' | 'tenant',
  accountMode: 'owner' as 'guest' | 'owner' | 'tenant',
  accountDbName: `dpdc_pim_${OWNER_ID}`,
  accountEpoch: 1,
  tenantMemberships: [] as PropertyMembershipRecord[],
};

vi.mock('@/app/UserContext', () => ({
  useCurrentUser: () => ({
    ...mockState,
    database: db,
    repos: createRepositories(db),
  }),
}));

async function seedSharedRecords() {
  const now = '2026-12-08T00:00:00.000Z';

  await db.properties.bulkPut([
    {
      id: 'prop-1',
      user_id: OWNER_ID,
      name: 'House Alpha',
      address: 'Dhaka',
      description: '',
      is_active: true,
      is_default: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
    {
      id: 'prop-2',
      user_id: OWNER_ID,
      name: 'House Beta (Other)',
      address: 'Sylhet',
      description: '',
      is_active: true,
      is_default: false,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  ]);

  await db.residents.bulkPut([
    {
      id: 'res-a',
      user_id: OWNER_ID,
      property_id: 'prop-1',
      name: 'Tenant Alpha',
      phone: '01700000001',
      email: 'alpha@example.com',
      notes: '',
      move_in_date: '2026-01-01',
      move_out_date: null,
      is_active: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
    {
      id: 'res-b',
      user_id: OWNER_ID,
      property_id: 'prop-2',
      name: 'Tenant Beta (Other)',
      phone: '01700000002',
      email: 'beta@example.com',
      notes: '',
      move_in_date: '2026-01-01',
      move_out_date: null,
      is_active: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  ]);

  await db.meters.bulkPut([
    {
      id: 'meter-main-1',
      user_id: OWNER_ID,
      property_id: 'prop-1',
      parent_meter_id: null,
      name: 'Main Meter Alpha',
      meter_number: 'MM-01',
      meter_type: 'main',
      resident_id: null,
      installation_date: '2026-01-01',
      initial_reading: 0,
      notes: '',
      replaced_by_meter_id: null,
      is_active: true,
      sort_order: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
    {
      id: 'meter-a',
      user_id: OWNER_ID,
      property_id: 'prop-1',
      parent_meter_id: 'meter-main-1',
      name: 'Flat 2A Meter',
      meter_number: 'SUB-2A',
      meter_type: 'sub',
      resident_id: 'res-a',
      installation_date: '2026-01-01',
      initial_reading: 100,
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
      user_id: OWNER_ID,
      property_id: 'prop-2',
      parent_meter_id: null,
      name: 'Flat 3B Meter (Other)',
      meter_number: 'SUB-3B',
      meter_type: 'sub',
      resident_id: 'res-b',
      installation_date: '2026-01-01',
      initial_reading: 200,
      notes: '',
      replaced_by_meter_id: null,
      is_active: true,
      sort_order: 2,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  ]);

  await db.meter_readings.bulkPut([
    {
      id: 'read-a',
      user_id: OWNER_ID,
      billing_cycle_id: 'cyc-fin',
      meter_id: 'meter-a',
      previous_reading: 100,
      current_reading: 220,
      consumption: 120,
      reading_type: 'normal',
      is_correction: false,
      correction_reason: null,
      notes: '',
      reading_date: '2026-12-08',
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
    {
      id: 'read-b',
      user_id: OWNER_ID,
      billing_cycle_id: 'cyc-fin',
      meter_id: 'meter-b',
      previous_reading: 200,
      current_reading: 500,
      consumption: 300,
      reading_type: 'normal',
      is_correction: false,
      correction_reason: null,
      notes: '',
      reading_date: '2026-12-08',
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  ]);

  await db.billing_cycles.bulkPut([
    {
      id: 'cyc-fin',
      user_id: OWNER_ID,
      property_id: 'prop-1',
      main_meter_id: 'meter-main-1',
      name: 'Dec 2026 Finalized',
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      reading_date: '2026-12-31',
      previous_balance_paisa: 123456, // ৳1,234.56 (Owner main-meter balance)
      remaining_balance_paisa: 654321, // ৳6,543.21 (Owner main-meter balance)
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
      id: 'cyc-draft',
      user_id: OWNER_ID,
      property_id: 'prop-1',
      main_meter_id: 'meter-main-1',
      name: 'Jan 2027 Secret Draft',
      start_date: '2027-01-01',
      end_date: '2027-01-31',
      reading_date: '2027-01-31',
      previous_balance_paisa: 111100,
      remaining_balance_paisa: 222200,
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

  await db.bill_results.bulkPut([
    {
      id: 'bill-a',
      user_id: OWNER_ID,
      billing_cycle_id: 'cyc-fin',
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
      id: 'bill-b',
      user_id: OWNER_ID,
      billing_cycle_id: 'cyc-fin',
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

  await db.payments.put({
    id: 'pay-a',
    user_id: OWNER_ID,
    resident_id: 'res-a',
    bill_result_id: 'bill-a',
    amount_paisa: 50000,
    payment_date: '2026-12-08',
    method: 'bKash',
    reference: 'TX-A1',
    notes: '',
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });
}

function wrapUi(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <I18nProvider>
        <ToastProvider>{ui}</ToastProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

describe('Phase D1.1: Security Hardening (L-1, L-2) & Full Tenant Component Tests (L-3)', () => {
  const tenantMemberships: PropertyMembershipRecord[] = [
    {
      id: 'mem-alpha',
      property_id: 'prop-1',
      user_id: TENANT_A_ID,
      owner_id: OWNER_ID,
      role: 'tenant',
      resident_id: 'res-a',
      meter_id: 'meter-a',
      status: 'active',
      created_at: '2026-12-08T00:00:00.000Z',
      updated_at: '2026-12-08T00:00:00.000Z',
    },
  ];

  beforeEach(async () => {
    logoutAndIsolateAccount();
    switchToGuestDatabase();
  });

  afterEach(async () => {
    const active = db;
    logoutAndIsolateAccount();
    await active.delete().catch(() => {});
    switchToGuestDatabase();
  });

  it('L-1: Tenant cannot call addAttachment or removeAttachment, while Owner can add & remove attachments normally', async () => {
    // 1. Owner adds & removes attachment successfully
    activateAuthenticatedAccountDatabase({
      authUid: OWNER_ID,
      verifiedSessionUid: OWNER_ID,
      accountRole: 'owner',
    });
    const ownerRepos = createRepositories(db);
    const pimRec = await ownerRepos.personalInformation.create(OWNER_ID, {
      category_id: null,
      title: 'Owner Note',
      description: '',
      content: 'Secret',
      record_type: 'note',
      important_date: null,
      is_favourite: false,
      is_pinned: false,
      is_encrypted: false,
      version: 1,
    });
    const att = await ownerRepos.personalInformation.addAttachment(OWNER_ID, {
      informationId: pimRec.id,
      originalFilename: 'doc.txt',
      storedFilename: 'doc.txt',
      mimeType: 'text/plain',
      fileSize: 4,
      checksumSha256: 'a'.repeat(64),
      blob: new Blob(['test'], { type: 'text/plain' }),
      bytes: new Uint8Array([1, 2, 3, 4]),
    });
    expect(att.id).toBeTruthy();

    // 2. Switch to Tenant -> addAttachment and removeAttachment MUST throw TenantReadOnlyError
    logoutAndIsolateAccount();
    activateAuthenticatedAccountDatabase({
      authUid: TENANT_A_ID,
      verifiedSessionUid: TENANT_A_ID,
      accountRole: 'tenant',
    });
    const tenantRepos = createRepositories(db);
    await expect(
      tenantRepos.personalInformation.addAttachment(TENANT_A_ID, {
        informationId: uuidv4(),
        originalFilename: 'evil.txt',
        storedFilename: 'evil.txt',
        mimeType: 'text/plain',
        fileSize: 4,
        checksumSha256: 'b'.repeat(64),
        blob: new Blob(['evil'], { type: 'text/plain' }),
        bytes: new Uint8Array([9, 9]),
      })
    ).rejects.toThrow(TenantReadOnlyError);

    await expect(
      tenantRepos.personalInformation.removeAttachment(TENANT_A_ID, att.id, true)
    ).rejects.toThrow(TenantReadOnlyError);

    expect(await db.information_attachments.count()).toBe(0);
    expect(await db.attachment_blobs.count()).toBe(0);

    // 3. Switch back to Owner -> removeAttachment succeeds
    logoutAndIsolateAccount();
    activateAuthenticatedAccountDatabase({
      authUid: OWNER_ID,
      verifiedSessionUid: OWNER_ID,
      accountRole: 'owner',
    });
    const ownerRepos2 = createRepositories(db);
    await ownerRepos2.personalInformation.removeAttachment(OWNER_ID, att.id, true);
    expect(await db.information_attachments.count()).toBe(0);
  });

  it('L-2 & L-3 (BillingCyclesPage & Reports): Tenant hides Owner main-meter balances & draft cycles; Owner retains them', async () => {
    // Tenant mode
    activateAuthenticatedAccountDatabase({
      authUid: TENANT_A_ID,
      verifiedSessionUid: TENANT_A_ID,
      accountRole: 'tenant',
    });
    await seedSharedRecords();

    mockState.userId = TENANT_A_ID;
    mockState.authUserId = TENANT_A_ID;
    mockState.accountRole = 'tenant';
    mockState.accountMode = 'tenant';
    mockState.tenantMemberships = tenantMemberships;

    const { unmount } = wrapUi(<BillingCyclesPage />);
    await waitFor(() => {
      expect(screen.getByText('Dec 2026 Finalized')).toBeInTheDocument();
    });
    expect(screen.queryByText('Jan 2027 Secret Draft')).not.toBeInTheDocument();
    expect(screen.queryByText(/1,234\.56/)).not.toBeInTheDocument();
    expect(screen.queryByText(/6,543\.21/)).not.toBeInTheDocument();
    expect(screen.queryByText(/New Billing Cycle/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Calculate Draft/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Finalize & Lock/i)).not.toBeInTheDocument();

    // Report cycles in Tenant mode must completely exclude Owner main-meter balance fields (not 0)
    const tenantReport = await generateReportData(
      db,
      TENANT_A_ID,
      {},
      { accountMode: 'tenant', memberships: tenantMemberships }
    );
    expect(tenantReport.isTenantScoped).toBe(true);
    expect(tenantReport.cycles).toHaveLength(1);
    expect('previous_balance_paisa' in tenantReport.cycles[0]).toBe(false);
    expect('remaining_balance_paisa' in tenantReport.cycles[0]).toBe(false);
    expect(tenantReport.reconciliationRows).toHaveLength(0);
    expect(tenantReport.summary.finalizedPayablePaisa).toBe(85000);
    expect(tenantReport.summary.paymentsReceivedPaisa).toBe(50000);
    expect(tenantReport.summary.outstandingPaisa).toBe(35000);

    // Tenant Excel export must exclude Owner-only sheets and columns
    const tenantMonthlyWb = buildMonthlyWorkbook(tenantReport);
    expect(tenantMonthlyWb.SheetNames).not.toContain('Charge Breakdown');
    expect(tenantMonthlyWb.SheetNames).not.toContain('Recharge History');
    expect(tenantMonthlyWb.SheetNames).not.toContain('Reconciliation');
    const tenantCycleRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      tenantMonthlyWb.Sheets['Billing Cycles']
    );
    expect(tenantCycleRows).toHaveLength(1);
    expect('Remaining Balance (BDT)' in tenantCycleRows[0]).toBe(false);
    const tenantSummaryRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      tenantMonthlyWb.Sheets['Summary']
    );
    expect(JSON.stringify(tenantSummaryRows)).not.toContain('Total Recharge');
    expect(JSON.stringify(tenantSummaryRows)).not.toContain('Emergency Deducted');

    const tenantYearlyWb = buildYearlyWorkbook(tenantReport);
    const tenantAnnualRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      tenantYearlyWb.Sheets['Annual Summary']
    );
    expect(JSON.stringify(tenantAnnualRows)).not.toContain('Total Recharge');

    // Tenant PDF output must not disclose Recharge or Owner balances
    const tenantPdfHtml = buildReportPdfHtml(tenantReport, 'monthly', 'en');
    expect(tenantPdfHtml).not.toContain('Recharge');
    expect(tenantPdfHtml).not.toContain('1,234.56');
    expect(tenantPdfHtml).not.toContain('6,543.21');
    expect(tenantPdfHtml).toContain('850.00');
    expect(tenantPdfHtml).toContain('500.00');
    expect(tenantPdfHtml).toContain('350.00');
    unmount();

    // Owner mode retains balances and controls
    logoutAndIsolateAccount();
    activateAuthenticatedAccountDatabase({
      authUid: OWNER_ID,
      verifiedSessionUid: OWNER_ID,
      accountRole: 'owner',
    });
    await seedSharedRecords();
    mockState.userId = OWNER_ID;
    mockState.authUserId = OWNER_ID;
    mockState.accountRole = 'owner';
    mockState.accountMode = 'owner';
    mockState.tenantMemberships = [];

    const ownerReport = await generateReportData(db, OWNER_ID, {});
    expect(ownerReport.isTenantScoped).toBe(false);
    expect(ownerReport.cycles.find((c) => c.id === 'cyc-fin')?.previous_balance_paisa).toBe(123456);
    expect(ownerReport.cycles.find((c) => c.id === 'cyc-fin')?.remaining_balance_paisa).toBe(654321);
    const ownerMonthlyWb = buildMonthlyWorkbook(ownerReport);
    expect(ownerMonthlyWb.SheetNames).toContain('Reconciliation');
    const ownerCycleRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      ownerMonthlyWb.Sheets['Billing Cycles']
    );
    expect('Remaining Balance (BDT)' in ownerCycleRows[0]).toBe(true);
    const ownerPdfHtml = buildReportPdfHtml(ownerReport, 'reconciliation', 'en');
    expect(ownerPdfHtml).toContain('6,543.21');

    wrapUi(<BillingCyclesPage />);
    await waitFor(() => {
      expect(screen.getByText('Dec 2026 Finalized')).toBeInTheDocument();
    });
    expect(screen.getByText('Jan 2027 Secret Draft')).toBeInTheDocument();
    expect(screen.getByText(/1,234\.56/)).toBeInTheDocument();
    expect(screen.getByText(/6,543\.21/)).toBeInTheDocument();
    expect(screen.getByText(/New Billing Cycle/i)).toBeInTheDocument();
  });

  it('L-3 (MetersPage, ResidentsPage, ReadingsPage, PaymentsPage): Tenant sees ONLY assigned records & no Owner controls; Guest/Owner preserved', async () => {
    activateAuthenticatedAccountDatabase({
      authUid: TENANT_A_ID,
      verifiedSessionUid: TENANT_A_ID,
      accountRole: 'tenant',
    });
    await seedSharedRecords();

    mockState.userId = TENANT_A_ID;
    mockState.authUserId = TENANT_A_ID;
    mockState.accountRole = 'tenant';
    mockState.accountMode = 'tenant';
    mockState.tenantMemberships = tenantMemberships;

    // 1. MetersPage
    const u1 = wrapUi(<MetersPage />);
    await waitFor(() => {
      expect(screen.getByText('Flat 2A Meter')).toBeInTheDocument();
    });
    expect(screen.queryByText('Flat 3B Meter (Other)')).not.toBeInTheDocument();
    expect(screen.queryByText(/Register Main/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Add Submeter/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Assign Resident/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Replace Meter/i)).not.toBeInTheDocument();
    u1.unmount();

    // 2. ResidentsPage
    const u2 = wrapUi(<ResidentsPage />);
    await waitFor(() => {
      expect(screen.getByText('Tenant Alpha')).toBeInTheDocument();
    });
    expect(screen.queryByText('Tenant Beta (Other)')).not.toBeInTheDocument();
    expect(screen.queryByText(/Add Resident/i)).not.toBeInTheDocument();
    u2.unmount();

    // 3. ReadingsPage
    const u3 = wrapUi(<ReadingsPage />);
    await waitFor(() => {
      expect(screen.getByText('Flat 2A Meter')).toBeInTheDocument();
    });
    expect(screen.queryByText('Flat 3B Meter (Other)')).not.toBeInTheDocument();
    expect(screen.queryByText(/Record Reading/i)).not.toBeInTheDocument();
    u3.unmount();

    // 4. PaymentsPage: Tenant sees own bill & balance, not Tenant Beta's bill, and no Pay button
    const u4 = wrapUi(<PaymentsPage />);
    await waitFor(() => {
      expect(screen.getByText(/Tenant Alpha/)).toBeInTheDocument();
      expect(screen.getByText(/500\.00/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Tenant Beta/)).not.toBeInTheDocument();
    expect(screen.getByText(/850\.00/)).toBeInTheDocument();
    expect(screen.getByText(/350\.00/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay/i })).not.toBeInTheDocument();
    u4.unmount();

    // 5. Production Tenant Portal remains disabled
    expect(isTenantPortalEnabled({ PROD: true, VITE_ENABLE_TENANT_PORTAL: 'true' })).toBe(false);
  });
});
