import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Users, Plus, Search, Edit2, Archive, History, Trash2 } from 'lucide-react';
import { db } from '@/database';
import { useCurrentUser } from '@/app/UserContext';
import { useI18n } from '@/i18n/I18nContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  FormField,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from '@/components/ui';
import type { ResidentRecord } from '@/types/database';
import { formatDate } from '@/utils/format';
import {
  filterTenantMeters,
  filterTenantProperties,
  filterTenantResidents,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';

export function ResidentsPage() {
  const { userId, repos, accountMode, tenantMemberships } = useCurrentUser();
  const isTenant = accountMode === 'tenant';
  const { lang, t } = useI18n();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [propertyFilter, setPropertyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ResidentRecord | null>(null);
  const [historyTarget, setHistoryTarget] = useState<ResidentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ResidentRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [propertyId, setPropertyId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [moveInDate, setMoveInDate] = useState(new Date().toISOString().slice(0, 10));
  const [moveOutDate, setMoveOutDate] = useState('');

  const tenantScope = useMemo(
    () => (isTenant ? resolveAuthoritativeTenantScope({ userId, memberships: tenantMemberships }) : null),
    [isTenant, userId, tenantMemberships]
  );

  const properties = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantProperties(await db.properties.toArray(), tenantScope)
        : db.properties.where('user_id').equals(userId).filter((p) => p.deleted_at === null).toArray(),
    [userId, tenantScope],
    []
  );
  const residents = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantResidents(await db.residents.toArray(), tenantScope)
        : db.residents.where('user_id').equals(userId).filter((r) => r.deleted_at === null).toArray(),
    [userId, tenantScope],
    []
  );
  const meters = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantMeters(await db.meters.toArray(), tenantScope)
        : db.meters.where('user_id').equals(userId).filter((m) => m.deleted_at === null).toArray(),
    [userId, tenantScope],
    []
  );
  const assignments = useLiveQuery(
    async () => {
      if (tenantScope) {
        if (!tenantScope.isActive) return [];
        const all = await db.submeter_assignments.toArray();
        return all.filter(
          (a) =>
            a.deleted_at === null &&
            (tenantScope.residentIds.has(a.resident_id) || tenantScope.meterIds.has(a.meter_id))
        );
      }
      return db.submeter_assignments
        .where('user_id')
        .equals(userId)
        .filter((a) => a.deleted_at === null)
        .toArray();
    },
    [userId, tenantScope],
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return residents.filter((r) => {
      if (propertyFilter !== 'all' && r.property_id !== propertyFilter) return false;
      if (statusFilter === 'active' && !r.is_active) return false;
      if (statusFilter === 'inactive' && r.is_active) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });
  }, [residents, search, propertyFilter, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setPropertyId(properties[0]?.id ?? '');
    setName('');
    setPhone('');
    setEmail('');
    setNotes('');
    setMoveInDate(new Date().toISOString().slice(0, 10));
    setMoveOutDate('');
    setErrorMsg(null);
    setShowForm(true);
  };

  const openEdit = (r: ResidentRecord) => {
    setEditing(r);
    setPropertyId(r.property_id);
    setName(r.name);
    setPhone(r.phone);
    setEmail(r.email);
    setNotes(r.notes);
    setMoveInDate(r.move_in_date);
    setMoveOutDate(r.move_out_date ?? '');
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (editing) {
        await repos.residents.update(userId, editing.id, {
          property_id: propertyId,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          notes: notes.trim(),
          move_in_date: moveInDate,
          move_out_date: moveOutDate || null,
        });
      } else {
        await repos.residents.create(userId, {
          property_id: propertyId,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          notes: notes.trim(),
          move_in_date: moveInDate,
          move_out_date: moveOutDate || null,
          is_active: true,
        });
      }
      setShowForm(false);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  const handlePermanentDelete = async () => {
    if (!deleteTarget) return;
    setErrorMsg(null);
    try {
      await repos.residents.permanentDelete(userId, deleteTarget.id);
      setDeleteTarget(null);
      showToast(t.common.deletedSuccess, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t.residents.title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.residents.subtitle}</p>
        </div>
        {!isTenant && (
          <Button onClick={openCreate} disabled={properties.length === 0}>
            <Plus className="h-4 w-4" />
            {t.residents.addResident}
          </Button>
        )}
      </div>

      {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

      <Card className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.residents.searchPlaceholder}
            aria-label={t.residents.searchPlaceholder}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <select
          value={propertyFilter}
          onChange={(e) => setPropertyFilter(e.target.value)}
          aria-label={t.meters.allProperties}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="all">{t.meters.allProperties}</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          aria-label={t.common.status}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="active">{t.common.active}</option>
          <option value="inactive">{t.common.archived}</option>
          <option value="all">{t.common.all}</option>
        </select>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState title={t.residents.emptyTitle} description={t.residents.emptyDesc} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((r) => {
            const assignedMeters = meters.filter((m) => m.resident_id === r.id);
            const prop = properties.find((p) => p.id === r.property_id);
            return (
              <Card key={r.id} className="flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="h-5 w-5 text-sky-600 dark:text-sky-400" />
                      <div>
                        <h3 className="font-semibold">{r.name}</h3>
                        <p className="text-xs text-slate-500">{prop?.name ?? ''}</p>
                      </div>
                    </div>
                    <Badge variant={r.is_active ? 'success' : 'default'}>
                      {r.is_active ? t.common.active : t.common.archived}
                    </Badge>
                  </div>
                  {r.phone && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                      {t.residents.phone}: {r.phone}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">
                    {t.residents.moveInDate}: {formatDate(r.move_in_date, lang)}
                    {r.move_out_date ? ` • ${t.residents.moveOutDate}: ${formatDate(r.move_out_date, lang)}` : ''}
                  </p>
                  <div className="mt-3">
                    <div className="text-[11px] font-semibold uppercase text-slate-400">
                      {t.residents.assignedSubmeters} ({assignedMeters.length})
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {assignedMeters.length === 0 ? (
                        <span className="text-xs text-slate-400">{t.residents.noneAssigned}</span>
                      ) : (
                        assignedMeters.map((m) => (
                          <Badge key={m.id} variant="info">
                            {m.name}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {!isTenant && (
                    <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>
                      <Edit2 className="h-3.5 w-3.5" /> {t.common.edit}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setHistoryTarget(r)}>
                    <History className="h-3.5 w-3.5" /> {t.residents.history}
                  </Button>
                  {!isTenant && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => repos.residents.update(userId, r.id, { is_active: !r.is_active })}
                      >
                        <Archive className="h-3.5 w-3.5" />{' '}
                        {r.is_active ? t.residents.archive : t.properties.activate}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => setDeleteTarget(r)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={showForm}
        title={editing ? t.residents.editResident : t.residents.addResident}
        onClose={() => setShowForm(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <FormField label={t.nav.properties} htmlFor="res-prop">
            <Select
              id="res-prop"
              required
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t.residents.fullName} htmlFor="res-name">
            <Input
              id="res-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t.residents.phone} htmlFor="res-phone">
              <Input id="res-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </FormField>
            <FormField label={t.residents.email} htmlFor="res-email">
              <Input
                id="res-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t.residents.moveInDate} htmlFor="res-in">
              <Input
                id="res-in"
                type="date"
                value={moveInDate}
                onChange={(e) => setMoveInDate(e.target.value)}
              />
            </FormField>
            <FormField label={t.residents.moveOutDate} htmlFor="res-out">
              <Input
                id="res-out"
                type="date"
                value={moveOutDate}
                onChange={(e) => setMoveOutDate(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label={t.common.notes} htmlFor="res-notes">
            <Textarea
              id="res-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit">{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(historyTarget)}
        title={`${t.residents.history} — ${historyTarget?.name ?? ''}`}
        onClose={() => setHistoryTarget(null)}
        maxWidthClass="max-w-lg"
      >
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {assignments
            .filter((a) => a.resident_id === historyTarget?.id)
            .map((a) => {
              const m = meters.find((mt) => mt.id === a.meter_id);
              return (
                <div
                  key={a.id}
                  className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div className="font-semibold">{m?.name ?? a.meter_id}</div>
                  <div className="text-slate-500">
                    {a.effective_from} → {a.effective_to ?? 'Present'}
                  </div>
                </div>
              );
            })}
          {assignments.filter((a) => a.resident_id === historyTarget?.id).length === 0 && (
            <p className="text-sm text-slate-500">{t.common.noData}</p>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.residents.deleteResident}
        message={`${t.common.delete} "${deleteTarget?.name}"?`}
        confirmLabel={t.common.confirm}
        cancelLabel={t.common.cancel}
        danger
        onConfirm={handlePermanentDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
