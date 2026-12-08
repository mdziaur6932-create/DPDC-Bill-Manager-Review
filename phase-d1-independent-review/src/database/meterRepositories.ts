import { v4 as uuidv4 } from 'uuid';
import type { DpdcDatabase } from './db';
import { BaseRepository, OwnershipError, recordAuditLog } from './repositories';
import { enqueueSyncOperation } from './syncQueue';
import { assertCanMutateAccountData } from '@/services/tenantScopeService';
import type {
  MeterReadingRecord,
  MeterReadingType,
  MeterRecord,
  PropertyRecord,
  ResidentRecord,
  SubmeterAssignmentRecord,
  UUID,
} from '@/types/database';
import {
  meterReadingSchema,
  meterSchema,
  propertySchema,
  residentSchema,
  submeterAssignmentSchema,
} from '@/types/schemas';

export class PropertyInUseError extends Error {
  constructor(
    message = 'Cannot delete property with existing meters or billing cycles. Archive it instead.'
  ) {
    super(message);
    this.name = 'PropertyInUseError';
  }
}

export class DuplicateMeterError extends Error {
  constructor(message = 'A meter with this meter number already exists in the property.') {
    super(message);
    this.name = 'DuplicateMeterError';
  }
}

export class MeterInUseError extends Error {
  constructor(
    message = 'Cannot delete meter with historical readings or bills. Deactivate or replace it instead.'
  ) {
    super(message);
    this.name = 'MeterInUseError';
  }
}

export class ResidentInUseError extends Error {
  constructor(
    message = 'Cannot permanently delete resident with historical assignments, allocations, or bills. Archive instead.'
  ) {
    super(message);
    this.name = 'ResidentInUseError';
  }
}

export class DuplicateReadingError extends Error {
  constructor(message = 'A reading for this meter, date, and type already exists.') {
    super(message);
    this.name = 'DuplicateReadingError';
  }
}

export class NegativeConsumptionError extends Error {
  constructor(
    message = 'Negative consumption is not allowed without an explicit correction or replacement reason.'
  ) {
    super(message);
    this.name = 'NegativeConsumptionError';
  }
}

export function computeExactConsumption(previousReading: number, currentReading: number): number {
  const prevHundredths = Math.round(previousReading * 100);
  const currHundredths = Math.round(currentReading * 100);
  return (currHundredths - prevHundredths) / 100;
}

export class PropertyRepository extends BaseRepository<PropertyRecord> {
  constructor(database: DpdcDatabase) {
    super(database, database.properties, 'properties', propertySchema);
  }

  async archive(userId: UUID, id: UUID): Promise<PropertyRecord> {
    const existing = await this.getById(userId, id);
    if (!existing) throw new Error(`Property not found: ${id}`);
    return this.update(userId, id, { is_active: false });
  }

  async unarchive(userId: UUID, id: UUID): Promise<PropertyRecord> {
    const existing = await this.table.get(id);
    if (!existing) throw new Error(`Property not found: ${id}`);
    if (existing.user_id !== userId) throw new OwnershipError();
    if (existing.deleted_at !== null) {
      await this.restore(userId, id);
    }
    return this.update(userId, id, { is_active: true });
  }

  private async ensureNoHistoricalData(userId: UUID, propertyId: UUID): Promise<void> {
    const metersCount = await this.database.meters
      .where('property_id')
      .equals(propertyId)
      .filter((m) => m.user_id === userId)
      .count();
    const cyclesCount = await this.database.billing_cycles
      .where('property_id')
      .equals(propertyId)
      .filter((c) => c.user_id === userId)
      .count();

    if (metersCount > 0 || cyclesCount > 0) {
      throw new PropertyInUseError();
    }
  }

  override async softDelete(userId: UUID, id: UUID, titleSnapshot?: string): Promise<PropertyRecord> {
    await this.ensureNoHistoricalData(userId, id);
    return super.softDelete(userId, id, titleSnapshot);
  }

  override async permanentDelete(userId: UUID, id: UUID): Promise<void> {
    await this.ensureNoHistoricalData(userId, id);
    return super.permanentDelete(userId, id);
  }
}

export class MeterRepository extends BaseRepository<MeterRecord> {
  constructor(database: DpdcDatabase) {
    super(database, database.meters, 'meters', meterSchema);
  }

  private async ensureUniqueMeterNumber(
    userId: UUID,
    propertyId: UUID,
    meterNumber: string,
    excludeId?: UUID
  ): Promise<void> {
    const normalized = meterNumber.trim().toLowerCase();
    if (!normalized) return;
    const duplicate = await this.database.meters
      .where('property_id')
      .equals(propertyId)
      .filter(
        (m) =>
          m.user_id === userId &&
          m.deleted_at === null &&
          m.id !== excludeId &&
          m.meter_number.trim().toLowerCase() === normalized
      )
      .first();

    if (duplicate) {
      throw new DuplicateMeterError();
    }
  }

  override async create(
    userId: UUID,
    input: Omit<MeterRecord, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'deleted_at'> & {
      id?: UUID;
    }
  ): Promise<MeterRecord> {
    await this.ensureUniqueMeterNumber(userId, input.property_id, input.meter_number);
    return super.create(userId, input);
  }

  override async update(
    userId: UUID,
    id: UUID,
    patch: Partial<Omit<MeterRecord, 'id' | 'user_id' | 'created_at'>>
  ): Promise<MeterRecord> {
    const existing = await this.table.get(id);
    if (!existing) throw new Error(`Meter not found: ${id}`);
    if (existing.user_id !== userId) throw new OwnershipError();

    if (patch.meter_number !== undefined) {
      await this.ensureUniqueMeterNumber(
        userId,
        patch.property_id ?? existing.property_id,
        patch.meter_number,
        id
      );
    }
    return super.update(userId, id, patch);
  }

  async replaceMeter(
    userId: UUID,
    oldMeterId: UUID,
    newMeterData: {
      name: string;
      meter_number: string;
      installation_date: string;
      initial_reading: number;
      notes?: string;
    }
  ): Promise<{ oldMeter: MeterRecord; newMeter: MeterRecord }> {
    const existing = await this.getById(userId, oldMeterId);
    if (!existing) throw new Error(`Meter not found: ${oldMeterId}`);

    await this.ensureUniqueMeterNumber(userId, existing.property_id, newMeterData.meter_number);

    const newMeter = await this.create(userId, {
      property_id: existing.property_id,
      parent_meter_id: existing.parent_meter_id,
      name: newMeterData.name,
      meter_number: newMeterData.meter_number,
      meter_type: existing.meter_type,
      resident_id: existing.resident_id,
      installation_date: newMeterData.installation_date,
      initial_reading: newMeterData.initial_reading,
      notes: newMeterData.notes ?? `Replaced meter ${existing.meter_number || existing.name}`,
      replaced_by_meter_id: null,
      is_active: true,
      sort_order: existing.sort_order,
    });

    const oldMeter = await super.update(userId, oldMeterId, {
      is_active: false,
      replaced_by_meter_id: newMeter.id,
    });

    await recordAuditLog(this.database, {
      userId,
      action: 'meters.replace',
      entityType: 'meters',
      entityId: oldMeterId,
      details: { replacedBy: newMeter.id, newMeterNumber: newMeter.meter_number },
    });

    return { oldMeter, newMeter };
  }

  private async ensureNoHistoricalData(userId: UUID, meterId: UUID): Promise<void> {
    const readings = await this.database.meter_readings
      .where('meter_id')
      .equals(meterId)
      .filter((r) => r.user_id === userId)
      .count();
    const bills = await this.database.bill_results
      .where('meter_id')
      .equals(meterId)
      .filter((b) => b.user_id === userId)
      .count();

    if (readings > 0 || bills > 0) {
      throw new MeterInUseError();
    }
  }

  override async softDelete(userId: UUID, id: UUID, titleSnapshot?: string): Promise<MeterRecord> {
    await this.ensureNoHistoricalData(userId, id);
    return super.softDelete(userId, id, titleSnapshot);
  }

  override async permanentDelete(userId: UUID, id: UUID): Promise<void> {
    await this.ensureNoHistoricalData(userId, id);
    return super.permanentDelete(userId, id);
  }
}

export class ResidentRepository extends BaseRepository<ResidentRecord> {
  constructor(database: DpdcDatabase) {
    super(database, database.residents, 'residents', residentSchema);
  }

  async assignSubmeter(
    userId: UUID,
    params: {
      propertyId: UUID;
      meterId: UUID;
      residentId: UUID | null;
      effectiveFrom: string;
      notes?: string;
    }
  ): Promise<SubmeterAssignmentRecord | null> {
    assertCanMutateAccountData();
    const meter = await this.database.meters.get(params.meterId);
    if (!meter) throw new Error(`Meter not found: ${params.meterId}`);
    if (meter.user_id !== userId) throw new OwnershipError();

    const now = new Date().toISOString();

    // Close any currently open assignment on this meter
    const openAssignments = await this.database.submeter_assignments
      .where('meter_id')
      .equals(params.meterId)
      .filter((a) => a.user_id === userId && a.deleted_at === null && a.effective_to === null)
      .toArray();

    for (const open of openAssignments) {
      const closed: SubmeterAssignmentRecord = {
        ...open,
        effective_to: params.effectiveFrom,
        updated_at: now,
      };
      await this.database.submeter_assignments.put(closed);
      await enqueueSyncOperation(this.database, {
        userId,
        entityType: 'submeter_assignments',
        entityId: closed.id,
        operation: 'upsert',
      });
    }

    let createdAssignment: SubmeterAssignmentRecord | null = null;
    if (params.residentId) {
      const resident = await this.database.residents.get(params.residentId);
      if (!resident) throw new Error(`Resident not found: ${params.residentId}`);
      if (resident.user_id !== userId) throw new OwnershipError();

      createdAssignment = submeterAssignmentSchema.parse({
        id: uuidv4(),
        user_id: userId,
        property_id: params.propertyId,
        meter_id: params.meterId,
        resident_id: params.residentId,
        effective_from: params.effectiveFrom,
        effective_to: null,
        notes: params.notes ?? '',
        created_at: now,
        updated_at: now,
        deleted_at: null,
      });
      await this.database.submeter_assignments.put(createdAssignment);
      await enqueueSyncOperation(this.database, {
        userId,
        entityType: 'submeter_assignments',
        entityId: createdAssignment.id,
        operation: 'upsert',
      });
    }

    await this.database.meters.put({
      ...meter,
      resident_id: params.residentId,
      updated_at: now,
    });
    await enqueueSyncOperation(this.database, {
      userId,
      entityType: 'meters',
      entityId: meter.id,
      operation: 'upsert',
    });

    await recordAuditLog(this.database, {
      userId,
      action: 'meters.assign_resident',
      entityType: 'meters',
      entityId: params.meterId,
      details: { residentId: params.residentId, effectiveFrom: params.effectiveFrom },
    });

    return createdAssignment;
  }

  async getAssignmentHistory(
    userId: UUID,
    filter: { meterId?: UUID; residentId?: UUID }
  ): Promise<SubmeterAssignmentRecord[]> {
    const all = await this.database.submeter_assignments
      .where('user_id')
      .equals(userId)
      .filter((a) => a.deleted_at === null)
      .toArray();
    return all
      .filter((a) => {
        if (filter.meterId && a.meter_id !== filter.meterId) return false;
        if (filter.residentId && a.resident_id !== filter.residentId) return false;
        return true;
      })
      .sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  }

  override async permanentDelete(userId: UUID, id: UUID): Promise<void> {
    assertCanMutateAccountData();
    const assignments = await this.database.submeter_assignments
      .where('resident_id')
      .equals(id)
      .filter((a) => a.user_id === userId)
      .count();
    const bills = await this.database.bill_results
      .where('resident_id')
      .equals(id)
      .filter((b) => b.user_id === userId)
      .count();
    const payments = await this.database.payments
      .where('resident_id')
      .equals(id)
      .filter((p) => p.user_id === userId)
      .count();

    if (assignments > 0 || bills > 0 || payments > 0) {
      throw new ResidentInUseError();
    }

    return super.permanentDelete(userId, id);
  }
}

export class MeterReadingRepository extends BaseRepository<MeterReadingRecord> {
  constructor(database: DpdcDatabase) {
    super(database, database.meter_readings, 'meter_readings', meterReadingSchema);
  }

  async recordReading(
    userId: UUID,
    input: {
      billingCycleId?: UUID | null;
      meterId: UUID;
      previousReading: number;
      currentReading: number;
      readingType?: MeterReadingType;
      isCorrection?: boolean;
      correctionReason?: string | null;
      notes?: string;
      readingDate: string;
    }
  ): Promise<MeterReadingRecord> {
    const meter = await this.database.meters.get(input.meterId);
    if (!meter) throw new Error(`Meter not found: ${input.meterId}`);
    if (meter.user_id !== userId) throw new OwnershipError();

    const readingType: MeterReadingType = input.readingType ?? 'normal';
    const isCorrection = Boolean(input.isCorrection) || readingType === 'corrected';
    const consumption = computeExactConsumption(input.previousReading, input.currentReading);

    if (consumption < 0 && !(isCorrection && Boolean(input.correctionReason?.trim()))) {
      throw new NegativeConsumptionError();
    }

    if (readingType === 'normal' || readingType === 'initial') {
      const duplicate = await this.database.meter_readings
        .where('[meter_id+reading_date]')
        .equals([input.meterId, input.readingDate])
        .filter(
          (r) =>
            r.user_id === userId &&
            r.deleted_at === null &&
            r.reading_type === readingType
        )
        .first();
      if (duplicate) {
        throw new DuplicateReadingError();
      }
    }

    return super.create(userId, {
      billing_cycle_id: input.billingCycleId ?? null,
      meter_id: input.meterId,
      previous_reading: input.previousReading,
      current_reading: input.currentReading,
      consumption,
      reading_type: readingType,
      is_correction: isCorrection,
      correction_reason: input.correctionReason ?? null,
      notes: input.notes ?? '',
      reading_date: input.readingDate,
    });
  }

  async correctReading(
    userId: UUID,
    readingId: UUID,
    patch: {
      previousReading: number;
      currentReading: number;
      correctionReason: string;
      notes?: string;
    }
  ): Promise<MeterReadingRecord> {
    if (!patch.correctionReason.trim()) {
      throw new Error('A correction reason is required when editing an existing reading.');
    }
    const existing = await this.getById(userId, readingId);
    if (!existing) throw new Error(`Reading not found: ${readingId}`);

    const consumption = computeExactConsumption(patch.previousReading, patch.currentReading);
    const updated = await super.update(userId, readingId, {
      previous_reading: patch.previousReading,
      current_reading: patch.currentReading,
      consumption,
      reading_type: 'corrected',
      is_correction: true,
      correction_reason: patch.correctionReason.trim(),
      notes: patch.notes ?? existing.notes,
    });

    await recordAuditLog(this.database, {
      userId,
      action: 'meter_readings.correction_edit',
      entityType: 'meter_readings',
      entityId: readingId,
      details: {
        oldPrevious: existing.previous_reading,
        oldCurrent: existing.current_reading,
        oldConsumption: existing.consumption,
        newPrevious: updated.previous_reading,
        newCurrent: updated.current_reading,
        newConsumption: updated.consumption,
        reason: patch.correctionReason.trim(),
      },
    });

    return updated;
  }
}
