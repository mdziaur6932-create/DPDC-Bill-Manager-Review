import type { DpdcDatabase } from '@/database';
import {
  filterTenantBillResults,
  filterTenantBillingCycles,
  filterTenantMeters,
  filterTenantPayments,
  filterTenantProperties,
  filterTenantReadings,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';
import type {
  AuditLogRecord,
  BillResultRecord,
  BillingCycleRecord,
  MeterReadingRecord,
  MeterRecord,
  PaymentRecord,
  PersonalInformationRecord,
  PropertyMembershipRecord,
  PropertyRecord,
  UUID,
} from '@/types/database';

export type DateFilterPreset =
  | 'current_cycle'
  | 'this_month'
  | 'previous_month'
  | 'this_year'
  | 'previous_year'
  | 'custom'
  | 'all_time';

export interface DateRange {
  preset: DateFilterPreset;
  startDate: string | null;
  endDate: string | null;
  label: string;
}

export function resolveDateRange(
  preset: DateFilterPreset,
  options: {
    now?: Date;
    customStart?: string;
    customEnd?: string;
    latestCycleStart?: string;
    latestCycleEnd?: string;
  } = {}
): DateRange {
  const now = options.now ?? new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth(); // 0-indexed

  const pad = (n: number) => String(n).padStart(2, '0');
  const isoDate = (yr: number, mo: number, day: number) => `${yr}-${pad(mo + 1)}-${pad(day)}`;
  const lastDayOfMonth = (yr: number, mo: number) => new Date(Date.UTC(yr, mo + 1, 0)).getUTCDate();

  switch (preset) {
    case 'current_cycle':
      if (options.latestCycleStart && options.latestCycleEnd) {
        return {
          preset,
          startDate: options.latestCycleStart,
          endDate: options.latestCycleEnd,
          label: `${options.latestCycleStart} → ${options.latestCycleEnd}`,
        };
      }
      return {
        preset,
        startDate: null,
        endDate: null,
        label: 'Current Cycle (All)',
      };
    case 'this_month': {
      const start = isoDate(y, m, 1);
      const end = isoDate(y, m, lastDayOfMonth(y, m));
      return { preset, startDate: start, endDate: end, label: `${start} → ${end}` };
    }
    case 'previous_month': {
      const prevM = m === 0 ? 11 : m - 1;
      const prevY = m === 0 ? y - 1 : y;
      const start = isoDate(prevY, prevM, 1);
      const end = isoDate(prevY, prevM, lastDayOfMonth(prevY, prevM));
      return { preset, startDate: start, endDate: end, label: `${start} → ${end}` };
    }
    case 'this_year': {
      const start = `${y}-01-01`;
      const end = `${y}-12-31`;
      return { preset, startDate: start, endDate: end, label: `${y}` };
    }
    case 'previous_year': {
      const py = y - 1;
      return { preset, startDate: `${py}-01-01`, endDate: `${py}-12-31`, label: `${py}` };
    }
    case 'custom':
      return {
        preset,
        startDate: options.customStart || null,
        endDate: options.customEnd || null,
        label: `${options.customStart || 'Start'} → ${options.customEnd || 'End'}`,
      };
    case 'all_time':
    default:
      return { preset: 'all_time', startDate: null, endDate: null, label: 'All Time' };
  }
}

function inRange(dateStr: string, range: DateRange): boolean {
  const d = dateStr.slice(0, 10);
  if (range.startDate && d < range.startDate) return false;
  if (range.endDate && d > range.endDate) return false;
  return true;
}

export interface DashboardKpis {
  totalRechargePaisa: number;
  totalMainConsumptionUnits: number;
  totalSubmeterConsumptionUnits: number;
  totalMeterDifferenceUnits: number;
  totalFinalizedEnergyCostPaisa: number;
  totalFinalizedAdditionalChargesPaisa: number;
  totalEmergencyDeductedPaisa: number;
  totalFinalizedPayablePaisa: number;
  draftProvisionalPayablePaisa: number;
  totalPaymentsReceivedPaisa: number;
  outstandingPaymentsPaisa: number;
  billingCyclesCount: number;
  finalizedCyclesCount: number;
  activeResidentsCount: number;
  activeMetersCount: number;
  activeSubmetersCount: number;
}

export interface MonthlyAnalyticsPoint {
  month: string;
  mainUnits: number;
  submeterUnits: number;
  differenceUnits: number;
  rechargeTaka: number;
  energyCostTaka: number;
  additionalChargesTaka: number;
  paymentsTaka: number;
  outstandingTaka: number;
}

export interface ResidentAnalyticsPoint {
  residentId: string;
  residentName: string;
  usageUnits: number;
  finalizedBillTaka: number;
  paidTaka: number;
  outstandingTaka: number;
}

export interface PimWidgetSummary {
  totalActiveRecords: number;
  favouritesCount: number;
  pinnedCount: number;
  attachmentsCount: number;
  recentRecords: PersonalInformationRecord[];
  upcomingImportantDates: PersonalInformationRecord[];
}

export interface DashboardData {
  dateRange: DateRange;
  kpis: DashboardKpis;
  monthlySeries: MonthlyAnalyticsPoint[];
  residentSeries: ResidentAnalyticsPoint[];
  paymentStatusDistribution: Array<{ name: string; value: number }>;
  unassignedSubmeters: MeterRecord[];
  metersMissingReadings: MeterRecord[];
  recentActivity: AuditLogRecord[];
  pimSummary: PimWidgetSummary;
}

export async function loadDashboardData(
  database: DpdcDatabase,
  userId: UUID,
  preset: DateFilterPreset = 'all_time',
  customStart?: string,
  customEnd?: string
): Promise<DashboardData> {
  const [
    cycles,
    meters,
    residents,
    readings,
    recharges,
    billResults,
    payments,
    pimRecords,
    pimAttachments,
    auditLogs,
  ] = await Promise.all([
    database.billing_cycles.where('user_id').equals(userId).filter((c) => c.deleted_at === null).toArray(),
    database.meters.where('user_id').equals(userId).filter((m) => m.deleted_at === null).toArray(),
    database.residents.where('user_id').equals(userId).filter((r) => r.deleted_at === null).toArray(),
    database.meter_readings.where('user_id').equals(userId).filter((r) => r.deleted_at === null).toArray(),
    database.recharges.where('user_id').equals(userId).filter((r) => r.deleted_at === null).toArray(),
    database.bill_results.where('user_id').equals(userId).filter((b) => b.deleted_at === null).toArray(),
    database.payments.where('user_id').equals(userId).filter((p) => p.deleted_at === null).toArray(),
    database.personal_information.where('user_id').equals(userId).filter((p) => p.deleted_at === null).toArray(),
    database.information_attachments.where('user_id').equals(userId).filter((a) => a.deleted_at === null).toArray(),
    database.audit_logs.where('user_id').equals(userId).toArray(),
  ]);

  const sortedCycles = [...cycles].sort((a, b) => b.start_date.localeCompare(a.start_date));
  const latestCycle = sortedCycles[0];

  const dateRange = resolveDateRange(preset, {
    customStart,
    customEnd,
    latestCycleStart: latestCycle?.start_date,
    latestCycleEnd: latestCycle?.end_date,
  });

  const meterMap = new Map(meters.map((m) => [m.id, m]));
  const residentMap = new Map(residents.map((r) => [r.id, r]));
  const cycleMap = new Map(cycles.map((c) => [c.id, c]));

  const filteredCycles = cycles.filter((c) => inRange(c.end_date, dateRange));
  const filteredRecharges = recharges.filter((r) => inRange(r.recharge_date, dateRange));
  const filteredReadings = readings.filter((r) => inRange(r.reading_date, dateRange));
  const filteredBills = billResults.filter((b) => {
    const cyc = cycleMap.get(b.billing_cycle_id);
    return inRange(cyc ? cyc.end_date : b.created_at, dateRange);
  });
  const filteredPayments = payments.filter((p) => inRange(p.payment_date, dateRange));

  const mainReadings = filteredReadings.filter((r) => meterMap.get(r.meter_id)?.meter_type === 'main');
  const subReadings = filteredReadings.filter((r) => meterMap.get(r.meter_id)?.meter_type === 'sub');

  const sumHundredths = (arr: typeof filteredReadings) =>
    arr.reduce((acc, r) => acc + Math.round(r.consumption * 100), 0) / 100;

  const totalMainConsumptionUnits = sumHundredths(mainReadings);
  const totalSubmeterConsumptionUnits = sumHundredths(subReadings);
  const totalMeterDifferenceUnits =
    (Math.round(totalMainConsumptionUnits * 100) - Math.round(totalSubmeterConsumptionUnits * 100)) / 100;

  const finalizedBills = filteredBills.filter((b) => b.is_locked);
  const draftBills = filteredBills.filter((b) => !b.is_locked);

  // Payment totals mapped by bill_result_id (all payments against filtered finalized bills)
  const paidByBill = new Map<string, number>();
  for (const p of payments) {
    paidByBill.set(p.bill_result_id, (paidByBill.get(p.bill_result_id) ?? 0) + p.amount_paisa);
  }

  let outstandingPaymentsPaisa = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;

  for (const b of finalizedBills) {
    const paid = paidByBill.get(b.id) ?? 0;
    const rem = Math.max(0, b.total_bill_paisa - paid);
    outstandingPaymentsPaisa += rem;
    if (paid >= b.total_bill_paisa) paidCount++;
    else if (paid > 0) partialCount++;
    else unpaidCount++;
  }

  const kpis: DashboardKpis = {
    totalRechargePaisa: filteredRecharges.reduce((acc, r) => acc + r.amount_paisa, 0),
    totalMainConsumptionUnits,
    totalSubmeterConsumptionUnits,
    totalMeterDifferenceUnits,
    totalFinalizedEnergyCostPaisa: finalizedBills.reduce((acc, b) => acc + b.energy_cost_paisa, 0),
    totalFinalizedAdditionalChargesPaisa: finalizedBills.reduce(
      (acc, b) => acc + b.fixed_charge_paisa + b.extra_charge_paisa,
      0
    ),
    totalEmergencyDeductedPaisa: filteredRecharges.reduce(
      (acc, r) => acc + r.emergency_deduction_paisa,
      0
    ),
    totalFinalizedPayablePaisa: finalizedBills.reduce((acc, b) => acc + b.total_bill_paisa, 0),
    draftProvisionalPayablePaisa: draftBills.reduce((acc, b) => acc + b.total_bill_paisa, 0),
    totalPaymentsReceivedPaisa: filteredPayments.reduce((acc, p) => acc + p.amount_paisa, 0),
    outstandingPaymentsPaisa,
    billingCyclesCount: filteredCycles.length,
    finalizedCyclesCount: filteredCycles.filter((c) => c.status === 'finalized' || c.status === 'closed').length,
    activeResidentsCount: residents.filter((r) => r.is_active).length,
    activeMetersCount: meters.filter((m) => m.is_active).length,
    activeSubmetersCount: meters.filter((m) => m.is_active && m.meter_type === 'sub').length,
  };

  // Monthly Series Aggregation
  const monthBuckets = new Map<
    string,
    {
      mainH: number;
      subH: number;
      rechargeP: number;
      energyP: number;
      addP: number;
      payP: number;
      billP: number;
    }
  >();

  const ensureMonth = (ym: string) => {
    let b = monthBuckets.get(ym);
    if (!b) {
      b = { mainH: 0, subH: 0, rechargeP: 0, energyP: 0, addP: 0, payP: 0, billP: 0 };
      monthBuckets.set(ym, b);
    }
    return b;
  };

  for (const r of mainReadings) {
    ensureMonth(r.reading_date.slice(0, 7)).mainH += Math.round(r.consumption * 100);
  }
  for (const r of subReadings) {
    ensureMonth(r.reading_date.slice(0, 7)).subH += Math.round(r.consumption * 100);
  }
  for (const rc of filteredRecharges) {
    ensureMonth(rc.recharge_date.slice(0, 7)).rechargeP += rc.amount_paisa;
  }
  for (const b of finalizedBills) {
    const cyc = cycleMap.get(b.billing_cycle_id);
    const ym = (cyc ? cyc.end_date : b.created_at).slice(0, 7);
    const bucket = ensureMonth(ym);
    bucket.energyP += b.energy_cost_paisa;
    bucket.addP += b.fixed_charge_paisa + b.extra_charge_paisa;
    bucket.billP += b.total_bill_paisa;
  }
  for (const p of filteredPayments) {
    ensureMonth(p.payment_date.slice(0, 7)).payP += p.amount_paisa;
  }

  const monthlySeries: MonthlyAnalyticsPoint[] = Array.from(monthBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      mainUnits: v.mainH / 100,
      submeterUnits: v.subH / 100,
      differenceUnits: (v.mainH - v.subH) / 100,
      rechargeTaka: v.rechargeP / 100,
      energyCostTaka: v.energyP / 100,
      additionalChargesTaka: v.addP / 100,
      paymentsTaka: v.payP / 100,
      outstandingTaka: Math.max(0, (v.billP - v.payP) / 100),
    }));

  // Resident Series Aggregation
  const resBuckets = new Map<
    string,
    { name: string; usageH: number; billP: number; paidP: number }
  >();
  for (const b of finalizedBills) {
    const key = b.resident_id ?? `unassigned_${b.meter_id}`;
    const name = b.resident_id
      ? residentMap.get(b.resident_id)?.name ?? 'Resident'
      : `Unassigned (${meterMap.get(b.meter_id)?.name ?? 'Meter'})`;
    const cur = resBuckets.get(key) ?? { name, usageH: 0, billP: 0, paidP: 0 };
    cur.usageH += Math.round(b.usage_units * 100);
    cur.billP += b.total_bill_paisa;
    cur.paidP += paidByBill.get(b.id) ?? 0;
    resBuckets.set(key, cur);
  }
  const residentSeries: ResidentAnalyticsPoint[] = Array.from(resBuckets.entries()).map(
    ([residentId, v]) => ({
      residentId,
      residentName: v.name,
      usageUnits: v.usageH / 100,
      finalizedBillTaka: v.billP / 100,
      paidTaka: v.paidP / 100,
      outstandingTaka: Math.max(0, (v.billP - v.paidP) / 100),
    })
  );

  // Meter & Resident Overview Warnings
  const activeMeters = meters.filter((m) => m.is_active);
  const unassignedSubmeters = activeMeters.filter(
    (m) => m.meter_type === 'sub' && m.resident_id === null
  );
  const latestCycleReadingMeterIds = latestCycle
    ? new Set(
        readings
          .filter((r) => r.billing_cycle_id === latestCycle.id)
          .map((r) => r.meter_id)
      )
    : new Set<string>();
  const metersMissingReadings = latestCycle
    ? activeMeters.filter((m) => !latestCycleReadingMeterIds.has(m.id))
    : [];

  // Recent Activity
  const recentActivity = [...auditLogs]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 10);

  // Independent PIM Summary
  const todayIso = new Date().toISOString().slice(0, 10);
  const pimSummary: PimWidgetSummary = {
    totalActiveRecords: pimRecords.length,
    favouritesCount: pimRecords.filter((r) => r.is_favourite).length,
    pinnedCount: pimRecords.filter((r) => r.is_pinned).length,
    attachmentsCount: pimAttachments.length,
    recentRecords: [...pimRecords]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, 5),
    upcomingImportantDates: pimRecords
      .filter((r) => Boolean(r.important_date) && r.important_date! >= todayIso)
      .sort((a, b) => a.important_date!.localeCompare(b.important_date!))
      .slice(0, 5),
  };

  return {
    dateRange,
    kpis,
    monthlySeries,
    residentSeries,
    paymentStatusDistribution: [
      { name: 'Paid', value: paidCount },
      { name: 'Partially Paid', value: partialCount },
      { name: 'Unpaid', value: unpaidCount },
    ].filter((d) => d.value > 0),
    unassignedSubmeters,
    metersMissingReadings,
    recentActivity,
    pimSummary,
  };
}

export interface TenantDashboardData {
  hasActiveMembership: boolean;
  assignedProperties: PropertyRecord[];
  assignedMeters: MeterRecord[];
  totalConsumptionUnits: number;
  totalFinalizedPayablePaisa: number;
  totalPaymentsReceivedPaisa: number;
  outstandingBalancePaisa: number;
  recentReadings: MeterReadingRecord[];
  recentBills: Array<{
    bill: BillResultRecord;
    cycle: BillingCycleRecord | null;
    meter: MeterRecord | null;
  }>;
  recentPayments: PaymentRecord[];
}

export async function loadTenantDashboardData(
  database: DpdcDatabase,
  userId: UUID,
  memberships: PropertyMembershipRecord[]
): Promise<TenantDashboardData> {
  const scope = resolveAuthoritativeTenantScope({ userId, memberships });
  if (!scope.isActive) {
    return {
      hasActiveMembership: false,
      assignedProperties: [],
      assignedMeters: [],
      totalConsumptionUnits: 0,
      totalFinalizedPayablePaisa: 0,
      totalPaymentsReceivedPaisa: 0,
      outstandingBalancePaisa: 0,
      recentReadings: [],
      recentBills: [],
      recentPayments: [],
    };
  }

  const [allProperties, allMeters, allReadings, allCycles, allBills, allPayments] =
    await Promise.all([
      database.properties.toArray(),
      database.meters.toArray(),
      database.meter_readings.toArray(),
      database.billing_cycles.toArray(),
      database.bill_results.toArray(),
      database.payments.toArray(),
    ]);

  const assignedProperties = filterTenantProperties(allProperties, scope);
  const assignedMeters = filterTenantMeters(allMeters, scope);
  const assignedReadings = filterTenantReadings(allReadings, scope);
  const finalizedCycles = filterTenantBillingCycles(allCycles, scope);
  const allowedCycleIds = new Set(finalizedCycles.map((c) => c.id));
  const tenantBills = filterTenantBillResults(allBills, scope, allowedCycleIds);
  const allowedBillIds = new Set(tenantBills.map((b) => b.id));
  const tenantPayments = filterTenantPayments(allPayments, scope, allowedBillIds);

  const totalConsumptionUnits = Number(
    tenantBills.reduce((sum, b) => sum + b.usage_units, 0).toFixed(4)
  );
  const totalFinalizedPayablePaisa = tenantBills.reduce((sum, b) => sum + b.total_bill_paisa, 0);
  const totalPaymentsReceivedPaisa = tenantPayments.reduce((sum, p) => sum + p.amount_paisa, 0);
  const outstandingBalancePaisa = Math.max(
    0,
    totalFinalizedPayablePaisa - totalPaymentsReceivedPaisa
  );

  const cycleMap = new Map(finalizedCycles.map((c) => [c.id, c]));
  const meterMap = new Map(assignedMeters.map((m) => [m.id, m]));

  const recentReadings = [...assignedReadings]
    .sort((a, b) => b.reading_date.localeCompare(a.reading_date))
    .slice(0, 5);

  const recentBills = [...tenantBills]
    .sort((a, b) => {
      const ca = cycleMap.get(a.billing_cycle_id)?.start_date ?? a.created_at;
      const cb = cycleMap.get(b.billing_cycle_id)?.start_date ?? b.created_at;
      return cb.localeCompare(ca);
    })
    .slice(0, 5)
    .map((bill) => ({
      bill,
      cycle: cycleMap.get(bill.billing_cycle_id) ?? null,
      meter: meterMap.get(bill.meter_id) ?? null,
    }));

  const recentPayments = [...tenantPayments]
    .sort((a, b) => b.payment_date.localeCompare(a.payment_date))
    .slice(0, 5);

  return {
    hasActiveMembership: true,
    assignedProperties,
    assignedMeters,
    totalConsumptionUnits,
    totalFinalizedPayablePaisa,
    totalPaymentsReceivedPaisa,
    outstandingBalancePaisa,
    recentReadings,
    recentBills,
    recentPayments,
  };
}
