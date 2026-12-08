import { v4 as uuidv4 } from 'uuid';
import type { Table } from 'dexie';
import type { ZodType, ZodTypeDef } from 'zod';
import type { DpdcDatabase } from './db';
import { enqueueSyncOperation } from './syncQueue';
import { assertCanMutateAccountData } from '@/services/tenantScopeService';
import type {
  AttachmentBlobRecord,
  AuditLogRecord,
  BaseEntity,
  BillResultRecord,
  InformationAttachmentRecord,
  PersonalInformationRecord,
  RecycleBinRecord,
  UUID,
} from '@/types/database';
import {
  billResultSchema,
  informationAttachmentSchema,
  personalInformationSchema,
} from '@/types/schemas';

export class OwnershipError extends Error {
  constructor(message = 'Access denied: record does not belong to the current user.') {
    super(message);
    this.name = 'OwnershipError';
  }
}

export class ImmutableSnapshotError extends Error {
  constructor(message = 'Finalized billing snapshots are immutable and cannot be modified or deleted.') {
    super(message);
    this.name = 'ImmutableSnapshotError';
  }
}

export class AttachmentInUseError extends Error {
  constructor(message = 'Attachment is still referenced by an active record.') {
    super(message);
    this.name = 'AttachmentInUseError';
  }
}

export async function recordAuditLog(
  database: DpdcDatabase,
  params: {
    userId: UUID;
    action: string;
    entityType: string;
    entityId: UUID | null;
    details?: Record<string, unknown>;
  }
): Promise<AuditLogRecord> {
  const entry: AuditLogRecord = {
    id: uuidv4(),
    user_id: params.userId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId,
    details_json: JSON.stringify(params.details ?? {}),
    device_info: typeof navigator !== 'undefined' ? navigator.userAgent : 'node-test',
    created_at: new Date().toISOString(),
  };
  await database.audit_logs.put(entry);
  return entry;
}

export class BaseRepository<T extends BaseEntity> {
  constructor(
    protected readonly database: DpdcDatabase,
    protected readonly table: Table<T, string>,
    protected readonly entityType: string,
    protected readonly schema: ZodType<T, ZodTypeDef, unknown>
  ) {}

  async create(
    userId: UUID,
    input: Omit<T, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'deleted_at'> & { id?: UUID }
  ): Promise<T> {
    assertCanMutateAccountData();
    const now = new Date().toISOString();
    const candidate = {
      ...input,
      id: input.id ?? uuidv4(),
      user_id: userId,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    } as T;

    const parsed = this.schema.parse(candidate);
    await this.table.put(parsed);
    await enqueueSyncOperation(this.database, {
      userId,
      entityType: this.entityType,
      entityId: parsed.id,
      operation: 'upsert',
    });
    await recordAuditLog(this.database, {
      userId,
      action: `${this.entityType}.create`,
      entityType: this.entityType,
      entityId: parsed.id,
    });
    return parsed;
  }

  async getById(userId: UUID, id: UUID, includeDeleted = false): Promise<T | null> {
    const record = await this.table.get(id);
    if (!record) return null;
    if (record.user_id !== userId) {
      throw new OwnershipError();
    }
    if (!includeDeleted && record.deleted_at !== null) {
      return null;
    }
    return record;
  }

  async listActive(userId: UUID): Promise<T[]> {
    const all = await this.table.where('user_id').equals(userId).toArray();
    return all.filter((item) => item.deleted_at === null);
  }

  async update(userId: UUID, id: UUID, patch: Partial<Omit<T, 'id' | 'user_id' | 'created_at'>>): Promise<T> {
    assertCanMutateAccountData();
    const existing = await this.table.get(id);
    if (!existing) {
      throw new Error(`${this.entityType} not found: ${id}`);
    }
    if (existing.user_id !== userId) {
      throw new OwnershipError();
    }

    const updated = {
      ...existing,
      ...patch,
      id: existing.id,
      user_id: existing.user_id,
      created_at: existing.created_at,
      updated_at: new Date().toISOString(),
    } as T;

    const parsed = this.schema.parse(updated);
    await this.table.put(parsed);
    await enqueueSyncOperation(this.database, {
      userId,
      entityType: this.entityType,
      entityId: parsed.id,
      operation: 'upsert',
    });
    await recordAuditLog(this.database, {
      userId,
      action: `${this.entityType}.update`,
      entityType: this.entityType,
      entityId: parsed.id,
    });
    return parsed;
  }

  async softDelete(userId: UUID, id: UUID, titleSnapshot?: string): Promise<T> {
    assertCanMutateAccountData();
    const existing = await this.table.get(id);
    if (!existing) {
      throw new Error(`${this.entityType} not found: ${id}`);
    }
    if (existing.user_id !== userId) {
      throw new OwnershipError();
    }

    const now = new Date().toISOString();
    const deleted: T = {
      ...existing,
      deleted_at: now,
      updated_at: now,
    };

    await this.table.put(deleted);

    const binEntry: RecycleBinRecord = {
      id: uuidv4(),
      user_id: userId,
      entity_type: this.entityType,
      entity_id: id,
      title_snapshot: titleSnapshot ?? id,
      payload_snapshot: JSON.stringify(existing),
      deleted_at: now,
      restored_at: null,
      purged_at: null,
    };
    await this.database.recycle_bin.put(binEntry);

    await enqueueSyncOperation(this.database, {
      userId,
      entityType: this.entityType,
      entityId: id,
      operation: 'permanent_delete',
    });
    await recordAuditLog(this.database, {
      userId,
      action: `${this.entityType}.soft_delete`,
      entityType: this.entityType,
      entityId: id,
    });
    return deleted;
  }

  async restore(userId: UUID, id: UUID): Promise<T> {
    assertCanMutateAccountData();
    const existing = await this.table.get(id);
    if (!existing) {
      throw new Error(`${this.entityType} not found: ${id}`);
    }
    if (existing.user_id !== userId) {
      throw new OwnershipError();
    }

    const now = new Date().toISOString();
    const restored: T = {
      ...existing,
      deleted_at: null,
      updated_at: now,
    };
    await this.table.put(restored);

    const binEntry = await this.database.recycle_bin
      .where('entity_id')
      .equals(id)
      .filter((b) => b.user_id === userId && b.restored_at === null && b.purged_at === null)
      .first();
    if (binEntry) {
      await this.database.recycle_bin.put({ ...binEntry, restored_at: now });
    }

    await enqueueSyncOperation(this.database, {
      userId,
      entityType: this.entityType,
      entityId: id,
      operation: 'restore',
      payload: restored,
    });
    await recordAuditLog(this.database, {
      userId,
      action: `${this.entityType}.restore`,
      entityType: this.entityType,
      entityId: id,
    });
    return restored;
  }

  async permanentDelete(userId: UUID, id: UUID): Promise<void> {
    assertCanMutateAccountData();
    const existing = await this.table.get(id);
    if (existing && existing.user_id !== userId) {
      throw new OwnershipError();
    }

    await this.table.delete(id);

    const now = new Date().toISOString();
    const binEntry = await this.database.recycle_bin
      .where('entity_id')
      .equals(id)
      .filter((b) => b.user_id === userId && b.purged_at === null)
      .first();
    if (binEntry) {
      await this.database.recycle_bin.put({ ...binEntry, purged_at: now });
    }

    await enqueueSyncOperation(this.database, {
      userId,
      entityType: this.entityType,
      entityId: id,
      operation: 'permanent_delete',
    });
    await recordAuditLog(this.database, {
      userId,
      action: `${this.entityType}.permanent_delete`,
      entityType: this.entityType,
      entityId: id,
    });
  }
}

export class BillingSnapshotRepository extends BaseRepository<BillResultRecord> {
  constructor(database: DpdcDatabase) {
    super(database, database.bill_results, 'bill_results', billResultSchema);
  }

  async finalizeCycleBills(
    userId: UUID,
    billingCycleId: UUID,
    results: Array<
      Omit<BillResultRecord, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'is_locked'>
    >
  ): Promise<BillResultRecord[]> {
    const cycle = await this.database.billing_cycles.get(billingCycleId);
    if (!cycle) throw new Error(`Billing cycle not found: ${billingCycleId}`);
    if (cycle.user_id !== userId) throw new OwnershipError();
    if (cycle.status === 'finalized') {
      throw new ImmutableSnapshotError('Billing cycle is already finalized.');
    }

    const now = new Date().toISOString();
    const saved: BillResultRecord[] = [];

    await this.database.transaction(
      'rw',
      this.database.billing_cycles,
      this.database.bill_results,
      this.database.sync_metadata,
      this.database.audit_logs,
      async () => {
        for (const item of results) {
          const record = billResultSchema.parse({
            ...item,
            id: uuidv4(),
            user_id: userId,
            billing_cycle_id: billingCycleId,
            is_locked: true,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          });
          await this.database.bill_results.put(record);
          saved.push(record);
          await enqueueSyncOperation(this.database, {
            userId,
            entityType: 'bill_results',
            entityId: record.id,
            operation: 'upsert',
          });
        }

        await this.database.billing_cycles.put({
          ...cycle,
          status: 'finalized',
          finalized_at: now,
          updated_at: now,
        });
        await enqueueSyncOperation(this.database, {
          userId,
          entityType: 'billing_cycles',
          entityId: cycle.id,
          operation: 'upsert',
        });
        await recordAuditLog(this.database, {
          userId,
          action: 'billing_cycles.finalize',
          entityType: 'billing_cycles',
          entityId: billingCycleId,
          details: { billCount: saved.length },
        });
      }
    );

    return saved;
  }

  override async update(
    userId: UUID,
    id: UUID,
    patch: Partial<Omit<BillResultRecord, 'id' | 'user_id' | 'created_at'>>
  ): Promise<BillResultRecord> {
    const existing = await this.table.get(id);
    if (!existing) throw new Error(`bill_results not found: ${id}`);
    if (existing.user_id !== userId) throw new OwnershipError();
    if (existing.is_locked) {
      throw new ImmutableSnapshotError();
    }
    return super.update(userId, id, patch);
  }

  override async softDelete(userId: UUID, id: UUID): Promise<BillResultRecord> {
    const existing = await this.table.get(id);
    if (existing && existing.user_id !== userId) throw new OwnershipError();
    if (existing?.is_locked) {
      throw new ImmutableSnapshotError();
    }
    return super.softDelete(userId, id);
  }

  override async permanentDelete(userId: UUID, id: UUID): Promise<void> {
    const existing = await this.table.get(id);
    if (existing && existing.user_id !== userId) throw new OwnershipError();
    if (existing?.is_locked) {
      throw new ImmutableSnapshotError();
    }
    return super.permanentDelete(userId, id);
  }
}

export class PersonalInformationRepository extends BaseRepository<PersonalInformationRecord> {
  constructor(database: DpdcDatabase) {
    super(database, database.personal_information, 'personal_information', personalInformationSchema);
  }

  override async update(
    userId: UUID,
    id: UUID,
    patch: Partial<Omit<PersonalInformationRecord, 'id' | 'user_id' | 'created_at'>>
  ): Promise<PersonalInformationRecord> {
    const existing = await this.table.get(id);
    if (!existing) throw new Error(`personal_information not found: ${id}`);
    if (existing.user_id !== userId) throw new OwnershipError();

    return super.update(userId, id, {
      ...patch,
      version: existing.version + 1,
    });
  }

  async addAttachment(
    userId: UUID,
    params: {
      informationId: UUID;
      originalFilename: string;
      storedFilename: string;
      mimeType: string;
      fileSize: number;
      checksumSha256: string;
      blob: Blob;
      bytes?: Uint8Array;
    }
  ): Promise<InformationAttachmentRecord> {
    const info = await this.getById(userId, params.informationId);
    if (!info) throw new Error(`Information record not found: ${params.informationId}`);

    const now = new Date().toISOString();
    const attachmentId = uuidv4();
    const metadata = informationAttachmentSchema.parse({
      id: attachmentId,
      user_id: userId,
      information_id: params.informationId,
      original_filename: params.originalFilename,
      stored_filename: params.storedFilename,
      mime_type: params.mimeType,
      file_size: params.fileSize,
      storage_location: `indexeddb://attachment_blobs/${attachmentId}`,
      checksum_sha256: params.checksumSha256,
      uploaded_at: now,
      updated_at: now,
      deleted_at: null,
    });

    const blobRecord: AttachmentBlobRecord = {
      id: attachmentId,
      user_id: userId,
      attachment_id: attachmentId,
      blob: params.blob,
      bytes:
        params.bytes ??
        (typeof params.blob.arrayBuffer === 'function'
          ? new Uint8Array(await params.blob.arrayBuffer())
          : undefined),
      created_at: now,
    };

    await this.database.transaction(
      'rw',
      this.database.information_attachments,
      this.database.attachment_blobs,
      this.database.sync_metadata,
      this.database.audit_logs,
      async () => {
        await this.database.information_attachments.put(metadata);
        await this.database.attachment_blobs.put(blobRecord);
        await enqueueSyncOperation(this.database, {
          userId,
          entityType: 'information_attachments',
          entityId: attachmentId,
          operation: 'upsert',
        });
        await recordAuditLog(this.database, {
          userId,
          action: 'information_attachments.add',
          entityType: 'information_attachments',
          entityId: attachmentId,
          details: { filename: params.originalFilename, size: params.fileSize },
        });
      }
    );

    return metadata;
  }

  async removeAttachment(userId: UUID, attachmentId: UUID, force = false): Promise<void> {
    const att = await this.database.information_attachments.get(attachmentId);
    if (!att) return;
    if (att.user_id !== userId) throw new OwnershipError();

    if (!force) {
      const parent = await this.database.personal_information.get(att.information_id);
      if (parent && parent.deleted_at === null) {
        throw new AttachmentInUseError();
      }
    }

    await this.database.transaction(
      'rw',
      this.database.information_attachments,
      this.database.attachment_blobs,
      this.database.sync_metadata,
      this.database.audit_logs,
      async () => {
        await this.database.information_attachments.delete(attachmentId);
        await this.database.attachment_blobs.delete(attachmentId);
        await enqueueSyncOperation(this.database, {
          userId,
          entityType: 'information_attachments',
          entityId: attachmentId,
          operation: 'delete',
        });
        await recordAuditLog(this.database, {
          userId,
          action: 'information_attachments.remove',
          entityType: 'information_attachments',
          entityId: attachmentId,
        });
      }
    );
  }
}
