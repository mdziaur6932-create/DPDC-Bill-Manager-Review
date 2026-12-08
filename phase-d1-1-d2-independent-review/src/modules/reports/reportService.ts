import type { DpdcDatabase } from '@/database';
import {
  filterTenantBillResults,
  filterTenantBillingCycles,
  filterTenantMeters,
  filterTenantPayments,
  filterTenantProperties,
  filterTenantReadings,
  filterTenantResidents,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';
import type {
  BillingCycleRecord,
  BillResultRecord,
  ChargeItemRecord,
  MeterReadingRecord,
  MeterRecord,
  PaymentRecord,
  PropertyMembershipRecord,
  PropertyRecord,
  RechargeRecord,
  ResidentRecord,
  SubmeterAssignmentRecord,
  TariffSlabRecord,
  UUID,
} from '@/types/database';

export interface ReportFilters {
  propertyId?: string;
  billingCycleId?: string;
  month?: string; // YYYY-MM
  year?: string; // YYYY
  startDate?: string;
  endDate?: string;
  residentId?: string;
  mainMeterId?: string;
  submeterId?: string;
  billingStatus?: 'all' | 'finalized' | 'draft';
  paymentStatus?: 'all' | 'paid' | 'partial' | 'unpaid';
  search?: string;
}

export interface ResidentBillReportRow {
  billResultId: string;
  billingCycleId: string;
  cycleName: string;
  cycleDate: string;
  residentId: string | null;
  residentName: string;
  meterId: string;
  meterName: string;
  usageUnits: number;
  energyCostPaisa: number;
  fixedChargePaisa: number;
  extraChargePaisa: number;
  emergencyCreditPaisa: number;
  totalPayablePaisa: number;
  paidPaisa: number;
  outstandingPaisa: number;
  paymentStatus: 'Paid' | 'Partially Paid' | 'Unpaid';
  isLocked: boolean;
}

export interface MonthlyComparisonRow {
  month: string;
  mainUnits: number;
  submeterUnits: number;
  differenceUnits: number;
  rechargePaisa: number;
  energyCostPaisa: number;
  additionalChargesPaisa: number;
  finalizedPayablePaisa: number;
  paymentsPaisa: number;
  outstandingPaisa: number;
}

export interface ReconciliationRow {
  billingCycleId: string;
  cycleName: string;
  rechargePaisa: number;
  remainingBalancePaisa: number;
  targetPayablePaisa: number;
  finalizedBillsTotalPaisa: number;
  paymentsReceivedPaisa: number;
  outstandingPaisa: number;
  discrepancyPaisa: number;
  isReconciled: boolean;
}

export type ReportBillingCycle = Omit<
  BillingCycleRecord,
  'previous_balance_paisa' | 'remaining_balance_paisa'
> & {
  previous_balance_paisa?: number;
  remaining_balance_paisa?: number;
};

export interface FullReportData {
  isTenantScoped?: boolean;
  filters: ReportFilters;
  periodLabel: string;
  properties: PropertyRecord[];
  cycles: ReportBillingCycle[];
  meters: MeterRecord[];
  residents: ResidentRecord[];
  assignments: SubmeterAssignmentRecord[];
  readings: MeterReadingRecord[];
  recharges: RechargeRecord[];
  charges: ChargeItemRecord[];
  tariffs: TariffSlabRecord[];
  payments: PaymentRecord[];
  finalizedRows: ResidentBillReportRow[];
  provisionalRows: ResidentBillReportRow[];
  monthlyComparison: MonthlyComparisonRow[];
  reconciliationRows: ReconciliationRow[];
  summary: {
    finalizedPayablePaisa: number;
    provisionalPayablePaisa: number;
    energyCostPaisa: number;
    fixedChargesPaisa: number;
    extraChargesPaisa: number;
    emergencyAllocatedPaisa: number;
    rechargeTotalPaisa: number;
    emergencyDeductedPaisa: number;
    paymentsReceivedPaisa: number;
    outstandingPaisa: number;
    mainUnits: number;
    submeterUnits: number;
    meterDifferenceUnits: number;
    finalizedCyclesCount: number;
    paidCount: number;
    partialCount: number;
    unpaidCount: number;
  };
  previousYearSummary?: {
    year: string;
    finalizedPayablePaisa: number;
    mainUnits: number;
    rechargeTotalPaisa: number;
  };
}

function matchesDateFilters(dateStr: string, f: ReportFilters): boolean {
  const d = dateStr.slice(0, 10);
  if (f.month && !d.startsWith(f.month)) return false;
  if (f.year && !d.startsWith(f.year)) return false;
  if (f.startDate && d < f.startDate) return false;
  if (f.endDate && d > f.endDate) return false;
  return true;
}

export async function generateReportData(
  database: DpdcDatabase,
  userId: UUID,
  filters: ReportFilters = {},
  tenantContext?: { accountMode: 'tenant'; memberships: PropertyMembershipRecord[] }
): Promise<FullReportData> {
  const isTenantScoped = tenantContext?.accountMode === 'tenant';
  // Never load PIM records or attachment blobs during billing report generation
  let properties: PropertyRecord[];
  let cycles: ReportBillingCycle[];
  let meters: MeterRecord[];
  let residents: ResidentRecord[];
  let assignments: SubmeterAssignmentRecord[];
  let readings: MeterReadingRecord[];
  let recharges: RechargeRecord[];
  let charges: ChargeItemRecord[];
  let tariffs: TariffSlabRecord[];
  let billResults: BillResultRecord[];
  let payments: PaymentRecord[];

  if (tenantContext?.accountMode === 'tenant') {
    const scope = resolveAuthoritativeTenantScope({
      userId,
      memberships: tenantContext.memberships,
    });
    const [rawProps, rawCycles, rawMeters, rawResidents, rawAssign, rawReadings, rawBills, rawPayments] =
      await Promise.all([
        database.properties.toArray(),
        database.billing_cycles.toArray(),
        database.meters.toArray(),
        database.residents.toArray(),
        database.submeter_assignments.toArray(),
        database.meter_readings.toArray(),
        database.bill_results.toArray(),
        database.payments.toArray(),
      ]);

    properties = filterTenantProperties(rawProps, scope);
    cycles = filterTenantBillingCycles(rawCycles, scope).map((c) => {
      const {
        previous_balance_paisa: _prevBal,
        remaining_balance_paisa: _remBal,
        ...tenantSafeCycle
      } = c;
      return tenantSafeCycle;
    });
    const allowedCycleIds = new Set(cycles.map((c) => c.id));
    meters = filterTenantMeters(rawMeters, scope);
    residents = filterTenantResidents(rawResidents, scope);
    assignments = scope.isActive
      ? rawAssign.filter(
          (a) =>
            a.deleted_at === null &&
            (scope.meterIds.has(a.meter_id) || scope.residentIds.has(a.resident_id))
        )
      : [];
    readings = filterTenantReadings(rawReadings, scope);
    billResults = filterTenantBillResults(rawBills, scope, allowedCycleIds);
    const allowedBillIds = new Set(billResults.map((b) => b.id));
    payments = filterTenantPayments(rawPayments, scope, allowedBillIds);
    // Owner-only tables are never queried for Tenants
    recharges = [];
    charges = [];
    tariffs = [];
  } else {
    [
      properties,
      cycles,
      meters,
      residents,
      assignments,
      readings,
      recharges,
      charges,
      tariffs,
      billResults,
      payments,
    ] = await Promise.all([
      database.properties.where('user_id').equals(userId).filter((p) => p.deleted_at === null).toArray(),
      database.billing_cycles.where('user_id').equals(userId).filter((c) => c.deleted_at === null).toArray(),
      database.meters.where('user_id').equals(userId).filter((m) => m.deleted_at === null).toArray(),
      database.residents.where('user_id').equals(userId).filter((r) => r.deleted_at === null).toArray(),
      database.submeter_assignments.where('user_id').equals(userId).filter((a) => a.deleted_at === null).toArray(),
      database.meter_readings.where('user_id').equals(userId).filter((r) => r.deleted_at === null).toArray(),
      database.recharges.where('user_id').equals(userId).filter((r) => r.deleted_at === null).toArray(),
      database.charge_items.where('user_id').equals(userId).filter((c) => c.deleted_at === null).toArray(),
      database.tariff_slabs.where('user_id').equals(userId).filter((t) => t.deleted_at === null).toArray(),
      database.bill_results.where('user_id').equals(userId).filter((b) => b.deleted_at === null).toArray(),
      database.payments.where('user_id').equals(userId).filter((p) => p.deleted_at === null).toArray(),
    ]);
  }

  const cycleMap = new Map(cycles.map((c) => [c.id, c]));
  const meterMap = new Map(meters.map((m) => [m.id, m]));
  const residentMap = new Map(residents.map((r) => [r.id, r]));

  const filteredCycles = cycles.filter((c) => {
    if (filters.propertyId && c.property_id !== filters.propertyId) return false;
    if (filters.billingCycleId && c.id !== filters.billingCycleId) return false;
    if (filters.mainMeterId && c.main_meter_id !== filters.mainMeterId) return false;
    if (filters.billingStatus === 'finalized' && c.status !== 'finalized' && c.status !== 'closed')
      return false;
    if (filters.billingStatus === 'draft' && (c.status === 'finalized' || c.status === 'closed'))
      return false;
    return matchesDateFilters(c.end_date, filters);
  });
  const allowedCycleIds = new Set(filteredCycles.map((c) => c.id));

  const paidByBill = new Map<string, number>();
  for (const p of payments) {
    paidByBill.set(p.bill_result_id, (paidByBill.get(p.bill_result_id) ?? 0) + p.amount_paisa);
  }

  const mapBillRow = (b: BillResultRecord): ResidentBillReportRow => {
    const cyc = cycleMap.get(b.billing_cycle_id);
    const meter = meterMap.get(b.meter_id);
    const res = b.resident_id ? residentMap.get(b.resident_id) : undefined;
    const paidPaisa = paidByBill.get(b.id) ?? 0;
    const outstandingPaisa = Math.max(0, b.total_bill_paisa - paidPaisa);
    const paymentStatus: ResidentBillReportRow['paymentStatus'] =
      paidPaisa >= b.total_bill_paisa ? 'Paid' : paidPaisa > 0 ? 'Partially Paid' : 'Unpaid';

    return {
      billResultId: b.id,
      billingCycleId: b.billing_cycle_id,
      cycleName: cyc?.name ?? 'Cycle',
      cycleDate: cyc?.end_date ?? b.created_at.slice(0, 10),
      residentId: b.resident_id,
      residentName: res?.name ?? 'Unassigned',
      meterId: b.meter_id,
      meterName: meter?.name ?? b.meter_id,
      usageUnits: b.usage_units,
      energyCostPaisa: b.energy_cost_paisa,
      fixedChargePaisa: b.fixed_charge_paisa,
      extraChargePaisa: b.extra_charge_paisa,
      emergencyCreditPaisa: b.emergency_credit_paisa,
      totalPayablePaisa: b.total_bill_paisa,
      paidPaisa,
      outstandingPaisa,
      paymentStatus,
      isLocked: b.is_locked,
    };
  };

  const q = filters.search?.trim().toLowerCase() ?? '';
  const filterRow = (row: ResidentBillReportRow): boolean => {
    if (!allowedCycleIds.has(row.billingCycleId)) return false;
    if (filters.residentId && row.residentId !== filters.residentId) return false;
    if (filters.submeterId && row.meterId !== filters.submeterId) return false;
    if (filters.paymentStatus && filters.paymentStatus !== 'all') {
      if (filters.paymentStatus === 'paid' && row.paymentStatus !== 'Paid') return false;
      if (filters.paymentStatus === 'partial' && row.paymentStatus !== 'Partially Paid') return false;
      if (filters.paymentStatus === 'unpaid' && row.paymentStatus !== 'Unpaid') return false;
    }
    if (q) {
      const text = `${row.residentName} ${row.meterName} ${row.cycleName}`.toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  };

  const allMappedRows = billResults
    .map(mapBillRow)
    .filter(filterRow)
    .sort((a, b) => {
      const dateCmp = b.cycleDate.localeCompare(a.cycleDate);
      if (dateCmp !== 0) return dateCmp;
      const mA = meterMap.get(a.meterId)?.sort_order ?? 0;
      const mB = meterMap.get(b.meterId)?.sort_order ?? 0;
      return mA - mB;
    });
  const finalizedRows = allMappedRows.filter((r) => r.isLocked);
  const provisionalRows = allMappedRows.filter((r) => !r.isLocked);

  const filteredReadings = readings.filter((r) => {
    const m = meterMap.get(r.meter_id);
    if (filters.propertyId && m?.property_id !== filters.propertyId) return false;
    if (filters.submeterId && r.meter_id !== filters.submeterId) return false;
    if (filters.mainMeterId && m?.meter_type === 'main' && r.meter_id !== filters.mainMeterId)
      return false;
    return matchesDateFilters(r.reading_date, filters);
  });

  const filteredRecharges = recharges.filter((r) => {
    if (filters.propertyId && r.property_id && r.property_id !== filters.propertyId) return false;
    if (filters.billingCycleId && r.billing_cycle_id !== filters.billingCycleId) return false;
    return matchesDateFilters(r.recharge_date, filters);
  });

  const filteredPayments = payments.filter((p) => {
    if (filters.residentId && p.resident_id !== filters.residentId) return false;
    return matchesDateFilters(p.payment_date, filters);
  });

  const filteredCharges = charges.filter((c) => allowedCycleIds.has(c.billing_cycle_id));

  const mainUnits =
    filteredReadings
      .filter((r) => meterMap.get(r.meter_id)?.meter_type === 'main')
      .reduce((acc, r) => acc + Math.round(r.consumption * 100), 0) / 100;
  const submeterUnits =
    filteredReadings
      .filter((r) => meterMap.get(r.meter_id)?.meter_type === 'sub')
      .reduce((acc, r) => acc + Math.round(r.consumption * 100), 0) / 100;

  // Monthly Comparison Table
  const mMap = new Map<string, MonthlyComparisonRow>();
  const ensureMonth = (ym: string): MonthlyComparisonRow => {
    let row = mMap.get(ym);
    if (!row) {
      row = {
        month: ym,
        mainUnits: 0,
        submeterUnits: 0,
        differenceUnits: 0,
        rechargePaisa: 0,
        energyCostPaisa: 0,
        additionalChargesPaisa: 0,
        finalizedPayablePaisa: 0,
        paymentsPaisa: 0,
        outstandingPaisa: 0,
      };
      mMap.set(ym, row);
    }
    return row;
  };

  for (const r of filteredReadings) {
    const row = ensureMonth(r.reading_date.slice(0, 7));
    if (meterMap.get(r.meter_id)?.meter_type === 'main') {
      row.mainUnits = (Math.round(row.mainUnits * 100) + Math.round(r.consumption * 100)) / 100;
    } else {
      row.submeterUnits =
        (Math.round(row.submeterUnits * 100) + Math.round(r.consumption * 100)) / 100;
    }
    row.differenceUnits =
      (Math.round(row.mainUnits * 100) - Math.round(row.submeterUnits * 100)) / 100;
  }

  for (const rc of filteredRecharges) {
    ensureMonth(rc.recharge_date.slice(0, 7)).rechargePaisa += rc.amount_paisa;
  }

  for (const fr of finalizedRows) {
    const row = ensureMonth(fr.cycleDate.slice(0, 7));
    row.energyCostPaisa += fr.energyCostPaisa;
    row.additionalChargesPaisa += fr.fixedChargePaisa + fr.extraChargePaisa;
    row.finalizedPayablePaisa += fr.totalPayablePaisa;
    row.paymentsPaisa += fr.paidPaisa;
    row.outstandingPaisa += fr.outstandingPaisa;
  }

  const monthlyComparison = Array.from(mMap.values()).sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  // Reconciliation Rows per Finalized Cycle (Owner-only; excluded for Tenant-scoped reports)
  const reconciliationRows: ReconciliationRow[] = isTenantScoped
    ? []
    : filteredCycles
        .filter((c) => c.status === 'finalized' || c.status === 'closed')
        .map((c) => {
          const cycRecharges = recharges
            .filter((r) => r.billing_cycle_id === c.id)
            .reduce((acc, r) => acc + r.amount_paisa, 0);
          const remBal = c.remaining_balance_paisa ?? 0;
          const targetPayablePaisa = cycRecharges - remBal;
          const cycBills = finalizedRows.filter((r) => r.billingCycleId === c.id);
          const finalizedBillsTotalPaisa = cycBills.reduce((acc, r) => acc + r.totalPayablePaisa, 0);
          const paymentsReceivedPaisa = cycBills.reduce((acc, r) => acc + r.paidPaisa, 0);
          const outstandingPaisa = cycBills.reduce((acc, r) => acc + r.outstandingPaisa, 0);
          const discrepancyPaisa = finalizedBillsTotalPaisa - targetPayablePaisa;

          return {
            billingCycleId: c.id,
            cycleName: c.name,
            rechargePaisa: cycRecharges,
            remainingBalancePaisa: remBal,
            targetPayablePaisa,
            finalizedBillsTotalPaisa,
            paymentsReceivedPaisa,
            outstandingPaisa,
            discrepancyPaisa,
            isReconciled: discrepancyPaisa === 0,
          };
        });

  // Year-over-Year previous year summary if filters.year is provided
  let previousYearSummary: FullReportData['previousYearSummary'];
  if (filters.year && /^\d{4}$/.test(filters.year)) {
    const prevYear = String(Number(filters.year) - 1);
    const prevCycles = new Set(
      cycles.filter((c) => c.end_date.startsWith(prevYear)).map((c) => c.id)
    );
    if (prevCycles.size > 0) {
      const prevFinalized = billResults
        .filter((b) => b.is_locked && prevCycles.has(b.billing_cycle_id))
        .reduce((acc, b) => acc + b.total_bill_paisa, 0);
      const prevMainUnits =
        readings
          .filter(
            (r) =>
              r.reading_date.startsWith(prevYear) &&
              meterMap.get(r.meter_id)?.meter_type === 'main'
          )
          .reduce((acc, r) => acc + Math.round(r.consumption * 100), 0) / 100;
      const prevRecharges = recharges
        .filter((r) => r.recharge_date.startsWith(prevYear))
        .reduce((acc, r) => acc + r.amount_paisa, 0);

      previousYearSummary = {
        year: prevYear,
        finalizedPayablePaisa: prevFinalized,
        mainUnits: prevMainUnits,
        rechargeTotalPaisa: prevRecharges,
      };
    }
  }

  const periodLabel = filters.month
    ? filters.month
    : filters.year
      ? filters.year
      : filters.startDate || filters.endDate
        ? `${filters.startDate || 'Start'} → ${filters.endDate || 'End'}`
        : 'All Time';

  return {
    isTenantScoped,
    filters,
    periodLabel,
    properties,
    cycles: filteredCycles,
    meters,
    residents,
    assignments,
    readings: filteredReadings,
    recharges: filteredRecharges,
    charges: filteredCharges,
    tariffs,
    payments: filteredPayments,
    finalizedRows,
    provisionalRows,
    monthlyComparison,
    reconciliationRows,
    summary: {
      finalizedPayablePaisa: finalizedRows.reduce((a, r) => a + r.totalPayablePaisa, 0),
      provisionalPayablePaisa: provisionalRows.reduce((a, r) => a + r.totalPayablePaisa, 0),
      energyCostPaisa: finalizedRows.reduce((a, r) => a + r.energyCostPaisa, 0),
      fixedChargesPaisa: finalizedRows.reduce((a, r) => a + r.fixedChargePaisa, 0),
      extraChargesPaisa: finalizedRows.reduce((a, r) => a + r.extraChargePaisa, 0),
      emergencyAllocatedPaisa: finalizedRows.reduce((a, r) => a + r.emergencyCreditPaisa, 0),
      rechargeTotalPaisa: filteredRecharges.reduce((a, r) => a + r.amount_paisa, 0),
      emergencyDeductedPaisa: filteredRecharges.reduce(
        (a, r) => a + r.emergency_deduction_paisa,
        0
      ),
      paymentsReceivedPaisa: filteredPayments.reduce((a, p) => a + p.amount_paisa, 0),
      outstandingPaisa: finalizedRows.reduce((a, r) => a + r.outstandingPaisa, 0),
      mainUnits,
      submeterUnits,
      meterDifferenceUnits: (Math.round(mainUnits * 100) - Math.round(submeterUnits * 100)) / 100,
      finalizedCyclesCount: filteredCycles.filter(
        (c) => c.status === 'finalized' || c.status === 'closed'
      ).length,
      paidCount: finalizedRows.filter((r) => r.paymentStatus === 'Paid').length,
      partialCount: finalizedRows.filter((r) => r.paymentStatus === 'Partially Paid').length,
      unpaidCount: finalizedRows.filter((r) => r.paymentStatus === 'Unpaid').length,
    },
    previousYearSummary,
  };
}
