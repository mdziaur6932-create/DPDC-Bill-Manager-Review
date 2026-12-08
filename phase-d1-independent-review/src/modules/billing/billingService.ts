import { v4 as uuidv4 } from 'uuid';
import {
  type DpdcDatabase,
  createRepositories,
  enqueueSyncOperation,
  OwnershipError,
  recordAuditLog,
} from '@/database';
import { assertCanMutateAccountData } from '@/services/tenantScopeService';
import {
  calculateBillingCycle,
  type BillingCalculationInput,
  type BillingCalculationResult,
  type ChargeItemInput,
  type MeterReadingInput,
  type TariffSlabInput,
} from '@/modules/calculations';
import type {
  BillingCycleRecord,
  BillResultRecord,
  PaymentRecord,
  RechargeRecord,
  UUID,
} from '@/types/database';

export class OverlappingCycleError extends Error {
  constructor(message = 'An active billing cycle already overlaps these dates for this meter.') {
    super(message);
    this.name = 'OverlappingCycleError';
  }
}

export class DuplicateRechargeError extends Error {
  constructor(message = 'A recharge with this transaction/token reference already exists.') {
    super(message);
    this.name = 'DuplicateRechargeError';
  }
}

export class DuplicatePaymentError extends Error {
  constructor(message = 'A payment with this reference already exists for this bill.') {
    super(message);
    this.name = 'DuplicatePaymentError';
  }
}

export async function createValidatedBillingCycle(
  database: DpdcDatabase,
  userId: UUID,
  input: Omit<
    BillingCycleRecord,
    | 'id'
    | 'user_id'
    | 'created_at'
    | 'updated_at'
    | 'deleted_at'
    | 'status'
    | 'finalized_at'
  >
): Promise<BillingCycleRecord> {
  assertCanMutateAccountData();
  const existing = await database.billing_cycles
    .where('user_id')
    .equals(userId)
    .filter(
      (c) =>
        c.deleted_at === null &&
        c.property_id === input.property_id &&
        c.main_meter_id === input.main_meter_id &&
        !(c.end_date < input.start_date || c.start_date > input.end_date)
    )
    .first();

  if (existing) {
    throw new OverlappingCycleError();
  }

  const repos = createRepositories(database);
  return repos.billingCycles.create(userId, {
    ...input,
    status: 'draft',
    finalized_at: null,
  });
}

export async function createValidatedRecharge(
  database: DpdcDatabase,
  userId: UUID,
  input: Omit<
    RechargeRecord,
    'id' | 'user_id' | 'created_at' | 'updated_at' | 'deleted_at'
  >
): Promise<RechargeRecord> {
  assertCanMutateAccountData();
  const token = input.token_number?.trim().toLowerCase();
  if (token) {
    const dup = await database.recharges
      .where('user_id')
      .equals(userId)
      .filter(
        (r) =>
          r.deleted_at === null &&
          Boolean(r.token_number) &&
          r.token_number!.trim().toLowerCase() === token
      )
      .first();
    if (dup) throw new DuplicateRechargeError();
  }

  const repos = createRepositories(database);
  return repos.recharges.create(userId, input);
}

/**
 * Resolves the resident assigned to a submeter on a given reference date
 * using historical submeter_assignments first, falling back to meter.resident_id.
 */
async function resolveResidentOnDate(
  database: DpdcDatabase,
  userId: UUID,
  meterId: UUID,
  fallbackResidentId: UUID | null,
  refDate: string
): Promise<{ residentId: UUID | null; residentName: string | null }> {
  const assignments = await database.submeter_assignments
    .where('meter_id')
    .equals(meterId)
    .filter(
      (a) =>
        a.user_id === userId &&
        a.deleted_at === null &&
        a.effective_from <= refDate &&
        (a.effective_to === null || a.effective_to >= refDate)
    )
    .toArray();

  const chosen =
    assignments.sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0]
      ?.resident_id ?? fallbackResidentId;

  if (!chosen) return { residentId: null, residentName: null };
  const resident = await database.residents.get(chosen);
  return {
    residentId: chosen,
    residentName: resident?.name ?? null,
  };
}

export async function buildCalculationInputFromDb(
  database: DpdcDatabase,
  userId: UUID,
  cycleId: UUID
): Promise<BillingCalculationInput> {
  const cycle = await database.billing_cycles.get(cycleId);
  if (!cycle || cycle.deleted_at !== null) throw new Error(`Billing cycle not found: ${cycleId}`);
  if (cycle.user_id !== userId) throw new OwnershipError();

  const mainMeter = await database.meters.get(cycle.main_meter_id);
  if (!mainMeter) throw new Error(`Main meter not found: ${cycle.main_meter_id}`);

  const submeters = await database.meters
    .where('property_id')
    .equals(cycle.property_id)
    .filter(
      (m) =>
        m.user_id === userId &&
        m.deleted_at === null &&
        m.meter_type === 'sub' &&
        (m.parent_meter_id === cycle.main_meter_id || m.parent_meter_id === null) &&
        m.is_active
    )
    .sortBy('sort_order');

  const allCycleReadings = await database.meter_readings
    .where('user_id')
    .equals(userId)
    .filter((r) => r.deleted_at === null && r.billing_cycle_id === cycleId)
    .toArray();

  const getReadingForMeter = (mId: UUID) => {
    const match = allCycleReadings
      .filter((r) => r.meter_id === mId)
      .sort((a, b) => b.reading_date.localeCompare(a.reading_date))[0];
    return match ?? null;
  };

  const mainReading = getReadingForMeter(mainMeter.id);
  const mainMeterInput: MeterReadingInput = {
    meterId: mainMeter.id,
    meterName: mainMeter.name,
    meterType: 'main',
    residentId: null,
    residentName: null,
    sortOrder: 0,
    previousReading: mainReading ? mainReading.previous_reading : null,
    currentReading: mainReading ? mainReading.current_reading : null,
    isCorrection: mainReading?.is_correction,
    correctionReason: mainReading?.correction_reason,
  };

  const submeterInputs: MeterReadingInput[] = [];
  for (const sub of submeters) {
    const r = getReadingForMeter(sub.id);
    const resolved = await resolveResidentOnDate(
      database,
      userId,
      sub.id,
      sub.resident_id,
      cycle.reading_date
    );
    submeterInputs.push({
      meterId: sub.id,
      meterName: sub.name,
      meterType: 'sub',
      residentId: resolved.residentId,
      residentName: resolved.residentName,
      sortOrder: sub.sort_order,
      previousReading: r ? r.previous_reading : null,
      currentReading: r ? r.current_reading : null,
      isCorrection: r?.is_correction,
      correctionReason: r?.correction_reason,
    });
  }

  const tariffRows = await database.tariff_slabs
    .where('property_id')
    .equals(cycle.property_id)
    .filter((t) => t.user_id === userId && t.deleted_at === null)
    .toArray();

  const tariffSlabs: TariffSlabInput[] = tariffRows.map((t) => ({
    id: t.id,
    slabOrder: t.slab_order,
    minUnits: t.min_units,
    maxUnits: t.max_units,
    ratePaisaPerUnit: t.rate_paisa_per_unit,
    effectiveFrom: t.effective_from,
    effectiveTo: t.effective_to,
    isActive: t.is_active,
  }));

  const recharges = await database.recharges
    .where('billing_cycle_id')
    .equals(cycleId)
    .filter((r) => r.user_id === userId && r.deleted_at === null)
    .toArray();
  const totalRechargePaisa = recharges.reduce((acc, r) => acc + r.amount_paisa, 0);

  const chargeRows = await database.charge_items
    .where('billing_cycle_id')
    .equals(cycleId)
    .filter((c) => c.user_id === userId && c.deleted_at === null && c.is_active)
    .toArray();

  const charges: ChargeItemInput[] = [];
  for (const ch of chargeRows) {
    let manualAmountsPaisa: Record<string, number> | undefined;
    if (ch.allocation_method === 'manual') {
      const allocs = await database.charge_allocations
        .where('charge_item_id')
        .equals(ch.id)
        .filter((a) => a.user_id === userId && a.deleted_at === null)
        .toArray();
      if (allocs.length > 0) {
        manualAmountsPaisa = {};
        for (const a of allocs) manualAmountsPaisa[a.meter_id] = a.amount_paisa;
      }
    }

    charges.push({
      id: ch.id,
      name: ch.name,
      category: ch.category,
      chargeType: ch.charge_type,
      amountPaisa: ch.amount_paisa,
      allocationMethod: ch.allocation_method,
      payer: ch.payer === 'owner_paid_excluded' ? 'owner_paid_excluded' : 'tenant_allocated',
      applicableMeterIds: ch.applicable_meter_ids_json
        ? (JSON.parse(ch.applicable_meter_ids_json) as string[])
        : undefined,
      manualPercentages: ch.manual_percentages_json
        ? (JSON.parse(ch.manual_percentages_json) as Record<string, number>)
        : undefined,
      manualAmountsPaisa,
      fixedPerPersonPaisa: ch.fixed_per_person_paisa ?? undefined,
      individualMeterId: ch.individual_meter_id ?? undefined,
      notes: ch.notes,
    });
  }

  const emergencyRows = await database.emergency_allocations
    .where('billing_cycle_id')
    .equals(cycleId)
    .filter((e) => e.user_id === userId && e.deleted_at === null)
    .toArray();
  const manualEmergency: Record<string, number> = {};
  for (const e of emergencyRows) {
    manualEmergency[e.meter_id] = (manualEmergency[e.meter_id] ?? 0) + e.amount_paisa;
  }

  return {
    billingCycleId: cycle.id,
    billingCycleName: cycle.name,
    cycleDate: cycle.reading_date,
    totalRechargePaisa,
    previousBalancePaisa: cycle.previous_balance_paisa,
    remainingBalancePaisa: cycle.remaining_balance_paisa,
    reconcileToTargetPayable: true,
    mainMeter: mainMeterInput,
    submeters: submeterInputs,
    allowUnassignedSubmeters: true,
    meterDifferenceMode: cycle.meter_difference_mode,
    meterDifferenceCostPaisa: cycle.meter_difference_cost_paisa,
    tariffSlabs,
    overrideEnergyCostPaisa: cycle.override_energy_cost_paisa ?? undefined,
    charges,
    emergencyCredit: {
      totalEmergencyCreditPaisa: cycle.emergency_used_paisa,
      emergencyDeductionPaisa: cycle.emergency_deducted_paisa,
      allocationMethod: cycle.emergency_allocation_method,
      manualAmountsPaisa:
        cycle.emergency_allocation_method === 'manual' ? manualEmergency : undefined,
    },
  };
}

export async function calculateAndSaveDraftCycle(
  database: DpdcDatabase,
  userId: UUID,
  cycleId: UUID
): Promise<BillingCalculationResult> {
  assertCanMutateAccountData();
  const cycle = await database.billing_cycles.get(cycleId);
  if (!cycle) throw new Error(`Billing cycle not found: ${cycleId}`);
  if (cycle.user_id !== userId) throw new OwnershipError();
  if (cycle.status === 'finalized' || cycle.status === 'closed') {
    throw new Error('Cannot recalculate a finalized or closed billing cycle.');
  }

  const input = await buildCalculationInputFromDb(database, userId, cycleId);
  const result = calculateBillingCycle(input);
  const now = new Date().toISOString();

  await database.transaction(
    'rw',
    database.bill_results,
    database.billing_cycles,
    database.sync_metadata,
    database.audit_logs,
    async () => {
      // Remove previous unlocked draft results for this cycle
      const prevDrafts = await database.bill_results
        .where('billing_cycle_id')
        .equals(cycleId)
        .filter((b) => b.user_id === userId && !b.is_locked)
        .toArray();
      for (const d of prevDrafts) {
        await database.bill_results.delete(d.id);
      }

      for (const b of result.submeterBills) {
        const record: BillResultRecord = {
          id: uuidv4(),
          user_id: userId,
          billing_cycle_id: cycleId,
          meter_id: b.meterId,
          resident_id: b.residentId,
          usage_units: b.usageUnits,
          energy_cost_paisa: b.energyCostPaisa,
          fixed_charge_paisa: b.fixedChargePaisa,
          extra_charge_paisa: b.extraChargePaisa,
          emergency_credit_paisa: b.emergencyCreditPaisa,
          total_bill_paisa: b.totalBillPaisa,
          snapshot_json: JSON.stringify(result.snapshot),
          is_locked: false,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        };
        await database.bill_results.put(record);
      }

      await database.billing_cycles.put({
        ...cycle,
        status: 'calculated',
        updated_at: now,
      });
      await enqueueSyncOperation(database, {
        userId,
        entityType: 'billing_cycles',
        entityId: cycleId,
        operation: 'upsert',
      });
      await recordAuditLog(database, {
        userId,
        action: 'billing_cycles.calculate_draft',
        entityType: 'billing_cycles',
        entityId: cycleId,
        details: { grandTotalPaisa: result.grandTotalBillPaisa },
      });
    }
  );

  return result;
}

export async function finalizeBillingCycle(
  database: DpdcDatabase,
  userId: UUID,
  cycleId: UUID
): Promise<BillResultRecord[]> {
  assertCanMutateAccountData();
  const result = await calculateAndSaveDraftCycle(database, userId, cycleId);
  const now = new Date().toISOString();
  const cycle = await database.billing_cycles.get(cycleId);
  if (!cycle) throw new Error(`Billing cycle not found: ${cycleId}`);

  const lockedBills: BillResultRecord[] = [];
  await database.transaction(
    'rw',
    database.bill_results,
    database.billing_cycles,
    database.sync_metadata,
    database.audit_logs,
    async () => {
      const drafts = await database.bill_results
        .where('billing_cycle_id')
        .equals(cycleId)
        .filter((b) => b.user_id === userId && b.deleted_at === null)
        .toArray();

      for (const d of drafts) {
        const locked: BillResultRecord = {
          ...d,
          is_locked: true,
          snapshot_json: JSON.stringify({ ...result.snapshot, finalizedAt: now }),
          updated_at: now,
        };
        await database.bill_results.put(locked);
        lockedBills.push(locked);
        await enqueueSyncOperation(database, {
          userId,
          entityType: 'bill_results',
          entityId: locked.id,
          operation: 'upsert',
        });
      }

      await database.billing_cycles.put({
        ...cycle,
        status: 'finalized',
        finalized_at: now,
        updated_at: now,
      });
      await enqueueSyncOperation(database, {
        userId,
        entityType: 'billing_cycles',
        entityId: cycleId,
        operation: 'upsert',
      });
      await recordAuditLog(database, {
        userId,
        action: 'billing_cycles.finalize',
        entityType: 'billing_cycles',
        entityId: cycleId,
        details: { grandTotalPaisa: result.grandTotalBillPaisa, billCount: lockedBills.length },
      });
    }
  );

  return lockedBills;
}

export async function recordValidatedPayment(
  database: DpdcDatabase,
  userId: UUID,
  input: {
    billResultId: UUID;
    amountPaisa: number;
    paymentDate: string;
    method: string;
    reference?: string | null;
    notes?: string;
  }
): Promise<PaymentRecord> {
  assertCanMutateAccountData();
  const bill = await database.bill_results.get(input.billResultId);
  if (!bill || bill.deleted_at !== null) throw new Error('Bill result not found.');
  if (bill.user_id !== userId) throw new OwnershipError();

  const ref = input.reference?.trim().toLowerCase();
  if (ref) {
    const dup = await database.payments
      .where('bill_result_id')
      .equals(input.billResultId)
      .filter(
        (p) =>
          p.user_id === userId &&
          p.deleted_at === null &&
          Boolean(p.reference) &&
          p.reference!.trim().toLowerCase() === ref
      )
      .first();
    if (dup) throw new DuplicatePaymentError();
  }

  const repos = createRepositories(database);
  return repos.payments.create(userId, {
    bill_result_id: input.billResultId,
    resident_id: bill.resident_id,
    amount_paisa: input.amountPaisa,
    payment_date: input.paymentDate,
    method: input.method,
    reference: input.reference ?? null,
    notes: input.notes ?? '',
  });
}
