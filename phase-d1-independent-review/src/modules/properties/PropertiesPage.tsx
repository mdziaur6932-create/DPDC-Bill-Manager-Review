import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Building2, Plus, Search, Archive, RotateCcw, Edit2, Trash2 } from 'lucide-react';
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
  Textarea,
  useToast,
} from '@/components/ui';
import type { PropertyRecord } from '@/types/database';
import { formatDate } from '@/utils/format';
import {
  filterTenantMeters,
  filterTenantProperties,
  filterTenantResidents,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';

export function PropertiesPage() {
  const { userId, repos, accountMode, tenantMemberships } = useCurrentUser();
  const isTenant = accountMode === 'tenant';
  const { lang, t } = useI18n();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [editing, setEditing] = useState<PropertyRecord | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PropertyRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  const tenantScope = useMemo(
    () => (isTenant ? resolveAuthoritativeTenantScope({ userId, memberships: tenantMemberships }) : null),
    [isTenant, userId, tenantMemberships]
  );

  const properties = useLiveQuery(
    async () => {
      if (tenantScope) {
        return filterTenantProperties(await db.properties.toArray(), tenantScope);
      }
      return db.properties.where('user_id').equals(userId).toArray();
    },
    [userId, tenantScope],
    []
  );
  const meters = useLiveQuery(
    async () => {
      if (tenantScope) {
        return filterTenantMeters(await db.meters.toArray(), tenantScope);
      }
      return db.meters.where('user_id').equals(userId).filter((m) => m.deleted_at === null).toArray();
    },
    [userId, tenantScope],
    []
  );
  const residents = useLiveQuery(
    async () => {
      if (tenantScope) {
        return filterTenantResidents(await db.residents.toArray(), tenantScope);
      }
      return db.residents.where('user_id').equals(userId).filter((r) => r.deleted_at === null).toArray();
    },
    [userId, tenantScope],
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return properties.filter((p) => {
      if (statusFilter === 'active' && (p.deleted_at !== null || !p.is_active)) return false;
      if (statusFilter === 'inactive' && (p.deleted_at !== null || p.is_active)) return false;
      if (statusFilter === 'archived' && p.deleted_at === null) return false;
      if (statusFilter === 'all' && p.deleted_at !== null) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [properties, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setAddress('');
    setDescription('');
    setIsDefault(properties.length === 0);
    setErrorMsg(null);
    setShowForm(true);
  };

  const openEdit = (p: PropertyRecord) => {
    setEditing(p);
    setName(p.name);
    setAddress(p.address);
    setDescription(p.description);
    setIsDefault(p.is_default);
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (editing) {
        await repos.properties.update(userId, editing.id, {
          name: name.trim(),
          address: address.trim(),
          description: description.trim(),
          is_default: isDefault,
        });
      } else {
        await repos.properties.create(userId, {
          name: name.trim(),
          address: address.trim(),
          description: description.trim(),
          is_active: true,
          is_default: isDefault,
        });
      }
      setShowForm(false);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setErrorMsg(null);
    try {
      await repos.properties.softDelete(userId, deleteTarget.id, deleteTarget.name);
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
          <h1 className="text-xl font-bold tracking-tight">{t.properties.title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.properties.subtitle}</p>
        </div>
        {!isTenant && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {t.properties.addProperty}
          </Button>
        )}
      </div>

      {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

      <Card className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.properties.searchPlaceholder}
            aria-label={t.properties.searchPlaceholder}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          aria-label={t.common.status}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="all">{t.properties.allNonDeleted}</option>
          <option value="active">{t.common.active}</option>
          <option value="inactive">{t.common.inactive}</option>
          <option value="archived">{t.common.archived}</option>
        </select>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          title={t.properties.emptyTitle}
          description={t.properties.emptyDesc}
          action={
            !isTenant ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                {t.properties.addProperty}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => {
            const propMeters = meters.filter((m) => m.property_id === p.id);
            const mainCount = propMeters.filter((m) => m.meter_type === 'main').length;
            const subCount = propMeters.filter((m) => m.meter_type === 'sub').length;
            const resCount = residents.filter((r) => r.property_id === p.id).length;

            return (
              <Card key={p.id} className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-sky-600 dark:text-sky-400" />
                      <h3 className="font-semibold">{p.name}</h3>
                    </div>
                    <Badge
                      variant={
                        p.deleted_at ? 'default' : p.is_active ? 'success' : 'warning'
                      }
                    >
                      {p.deleted_at
                        ? t.common.archived
                        : p.is_active
                          ? t.common.active
                          : t.common.inactive}
                    </Badge>
                  </div>
                  {p.address && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{p.address}</p>
                  )}
                  {p.description && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{p.description}</p>
                  )}

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center text-xs dark:bg-slate-800/60">
                    <div>
                      <div className="font-bold">{mainCount}</div>
                      <div className="text-slate-500">{t.meters.mainMeters}</div>
                    </div>
                    <div>
                      <div className="font-bold">{subCount}</div>
                      <div className="text-slate-500">{t.meters.submeters}</div>
                    </div>
                    <div>
                      <div className="font-bold">{resCount}</div>
                      <div className="text-slate-500">{t.nav.residents}</div>
                    </div>
                  </div>
                  <div className="mt-2 text-[11px] text-slate-400">
                    {formatDate(p.updated_at, lang)}
                  </div>
                </div>

                {!isTenant && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    {p.deleted_at ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => repos.properties.unarchive(userId, p.id)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> {t.common.restore}
                      </Button>
                    ) : (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(p)}>
                          <Edit2 className="h-3.5 w-3.5" /> {t.common.edit}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            p.is_active
                              ? repos.properties.archive(userId, p.id)
                              : repos.properties.unarchive(userId, p.id)
                          }
                        >
                          <Archive className="h-3.5 w-3.5" />
                          {p.is_active ? t.properties.deactivate : t.properties.activate}
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => setDeleteTarget(p)}>
                          <Trash2 className="h-3.5 w-3.5" /> {t.common.delete}
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={showForm}
        title={editing ? t.properties.editProperty : t.properties.addProperty}
        onClose={() => setShowForm(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label={t.properties.nameLabel} htmlFor="prop-name">
            <Input
              id="prop-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </FormField>
          <FormField label={t.properties.addressLabel} htmlFor="prop-address">
            <Input
              id="prop-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </FormField>
          <FormField label={t.properties.descriptionLabel} htmlFor="prop-desc">
            <Textarea
              id="prop-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
          <label htmlFor="prop-default" className="flex items-center gap-2 text-sm">
            <input
              id="prop-default"
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            {t.properties.defaultProperty}
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit">{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.properties.deleteProperty}
        message={t.properties.deleteConfirm}
        confirmLabel={t.common.confirm}
        cancelLabel={t.common.cancel}
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
