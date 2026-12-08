import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Gauge,
  Plus,
  Search,
  Edit2,
  RefreshCw,
  UserPlus,
  History,
  Power,
} from 'lucide-react';
import { db } from '@/database';
import { useCurrentUser } from '@/app/UserContext';
import { useI18n } from '@/i18n/I18nContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  FormField,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from '@/components/ui';
import type {
  MeterOwnershipType,
  MeterPhaseType,
  MeterRecord,
  MeterType,
  MeteringSystemStatus,
} from '@/types/database';
import { formatDate, formatUnits } from '@/utils/format';
import {
  filterTenantMeters,
  filterTenantProperties,
  filterTenantReadings,
  filterTenantResidents,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';

export function MetersPage() {
  const { userId, repos, accountMode, tenantMemberships } = useCurrentUser();
  const isTenant = accountMode === 'tenant';
  const { lang, t } = useI18n();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [propertyFilter, setPropertyFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'main' | 'sub' | 'unassigned'>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<MeterRecord | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<MeterRecord | null>(null);
  const [assignTarget, setAssignTarget] = useState<MeterRecord | null>(null);
  const [historyTarget, setHistoryTarget] = useState<MeterRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [propertyId, setPropertyId] = useState('');
  const [meterType, setMeterType] = useState<MeterType>('sub');
  const [parentMeterId, setParentMeterId] = useState('');
  const [name, setName] = useState('');
  const [meterNumber, setMeterNumber] = useState('');
  const [installationDate, setInstallationDate] = useState(new Date().toISOString().slice(0, 10));
  const [initialReading, setInitialReading] = useState('0');
  const [notes, setNotes] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [sanctionedLoadKw, setSanctionedLoadKw] = useState('');
  const [phaseType, setPhaseType] = useState<MeterPhaseType>('unknown');
  const [meterOwnership, setMeterOwnership] = useState<MeterOwnershipType>('unknown');
  const [meterRentExempt, setMeterRentExempt] = useState(false);
  const [meteringSystemStatus, setMeteringSystemStatus] =
    useState<MeteringSystemStatus>('unconfirmed');

  const [assignResidentId, setAssignResidentId] = useState('');
  const [assignEffectiveFrom, setAssignEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [assignNotes, setAssignNotes] = useState('');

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
  const meters = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantMeters(await db.meters.toArray(), tenantScope).sort(
            (a, b) => a.sort_order - b.sort_order
          )
        : db.meters
            .where('user_id')
            .equals(userId)
            .filter((m) => m.deleted_at === null)
            .sortBy('sort_order'),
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
  const readings = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantReadings(await db.meter_readings.toArray(), tenantScope)
        : db.meter_readings
            .where('user_id')
            .equals(userId)
            .filter((r) => r.deleted_at === null)
            .toArray(),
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
            (tenantScope.meterIds.has(a.meter_id) || tenantScope.residentIds.has(a.resident_id))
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

  const mainMeters = useMemo(() => meters.filter((m) => m.meter_type === 'main'), [meters]);
  const totalSubmeters = useMemo(
    () => meters.filter((m) => m.meter_type === 'sub' && m.is_active).length,
    [meters]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return meters.filter((m) => {
      if (propertyFilter !== 'all' && m.property_id !== propertyFilter) return false;
      if (typeFilter === 'main' && m.meter_type !== 'main') return false;
      if (typeFilter === 'sub' && m.meter_type !== 'sub') return false;
      if (typeFilter === 'unassigned' && (m.meter_type !== 'sub' || m.resident_id !== null))
        return false;
      if (statusFilter === 'active' && !m.is_active) return false;
      if (statusFilter === 'inactive' && m.is_active) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.meter_number.toLowerCase().includes(q) ||
        m.notes.toLowerCase().includes(q)
      );
    });
  }, [meters, search, propertyFilter, typeFilter, statusFilter]);

  const openCreate = (defaultType: MeterType) => {
    setEditing(null);
    setReplaceTarget(null);
    const defaultProp = properties[0]?.id ?? '';
    setPropertyId(defaultProp);
    setMeterType(defaultType);
    const propMain = mainMeters.find((m) => m.property_id === defaultProp);
    setParentMeterId(propMain?.id ?? '');
    setName('');
    setMeterNumber('');
    setInstallationDate(new Date().toISOString().slice(0, 10));
    setInitialReading('0');
    setNotes('');
    setSortOrder(String(meters.length + 1));
    setSanctionedLoadKw('');
    setPhaseType('unknown');
    setMeterOwnership('unknown');
    setMeterRentExempt(false);
    setMeteringSystemStatus('unconfirmed');
    setErrorMsg(null);
    setShowForm(true);
  };

  const openEdit = (m: MeterRecord) => {
    setEditing(m);
    setReplaceTarget(null);
    setPropertyId(m.property_id);
    setMeterType(m.meter_type);
    setParentMeterId(m.parent_meter_id ?? '');
    setName(m.name);
    setMeterNumber(m.meter_number);
    setInstallationDate(m.installation_date);
    setInitialReading(String(m.initial_reading));
    setNotes(m.notes);
    setSortOrder(String(m.sort_order));
    setSanctionedLoadKw(
      m.sanctioned_load_kw !== undefined && m.sanctioned_load_kw !== null
        ? String(m.sanctioned_load_kw)
        : ''
    );
    setPhaseType(m.phase_type ?? 'unknown');
    setMeterOwnership(m.meter_ownership ?? 'unknown');
    setMeterRentExempt(Boolean(m.meter_rent_exempt));
    setMeteringSystemStatus(m.metering_system_status ?? 'unconfirmed');
    setErrorMsg(null);
    setShowForm(true);
  };

  const openReplace = (m: MeterRecord) => {
    setEditing(null);
    setReplaceTarget(m);
    setName(`${m.name} (New)`);
    setMeterNumber('');
    setInstallationDate(new Date().toISOString().slice(0, 10));
    setInitialReading('0');
    setNotes(`Replacement for ${m.meter_number || m.name}`);
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (replaceTarget) {
        await repos.meters.replaceMeter(userId, replaceTarget.id, {
          name: name.trim(),
          meter_number: meterNumber.trim(),
          installation_date: installationDate,
          initial_reading: Number(initialReading) || 0,
          notes: notes.trim(),
        });
      } else if (editing) {
        const parsedSanctioned =
          sanctionedLoadKw.trim() === '' ? null : Number(sanctionedLoadKw);
        await repos.meters.update(userId, editing.id, {
          property_id: propertyId,
          parent_meter_id: meterType === 'sub' ? parentMeterId || null : null,
          name: name.trim(),
          meter_number: meterNumber.trim(),
          meter_type: meterType,
          installation_date: installationDate,
          initial_reading: Number(initialReading) || 0,
          notes: notes.trim(),
          sort_order: Number(sortOrder) || 0,
          sanctioned_load_kw:
            parsedSanctioned !== null && Number.isFinite(parsedSanctioned)
              ? parsedSanctioned
              : null,
          phase_type: phaseType,
          meter_ownership: meterOwnership,
          meter_rent_exempt: meterRentExempt,
          metering_system_status: meteringSystemStatus,
        });
      } else {
        const parsedSanctioned =
          sanctionedLoadKw.trim() === '' ? null : Number(sanctionedLoadKw);
        await repos.meters.create(userId, {
          property_id: propertyId,
          parent_meter_id: meterType === 'sub' ? parentMeterId || null : null,
          name: name.trim(),
          meter_number: meterNumber.trim(),
          meter_type: meterType,
          resident_id: null,
          installation_date: installationDate,
          initial_reading: Number(initialReading) || 0,
          notes: notes.trim(),
          replaced_by_meter_id: null,
          is_active: true,
          sort_order: Number(sortOrder) || 0,
          sanctioned_load_kw:
            parsedSanctioned !== null && Number.isFinite(parsedSanctioned)
              ? parsedSanctioned
              : null,
          phase_type: phaseType,
          meter_ownership: meterOwnership,
          meter_rent_exempt: meterRentExempt,
          metering_system_status: meteringSystemStatus,
        });
      }
      setShowForm(false);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget) return;
    setErrorMsg(null);
    try {
      await repos.residents.assignSubmeter(userId, {
        propertyId: assignTarget.property_id,
        meterId: assignTarget.id,
        residentId: assignResidentId || null,
        effectiveFrom: assignEffectiveFrom,
        notes: assignNotes.trim(),
      });
      setAssignTarget(null);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t.meters.title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.meters.activeSubmeters}: <strong>{totalSubmeters}</strong> ({t.meters.noLimit})
          </p>
        </div>
        {!isTenant && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => openCreate('main')}
              disabled={properties.length === 0}
            >
              <Plus className="h-4 w-4" /> {t.meters.registerMain}
            </Button>
            <Button onClick={() => openCreate('sub')} disabled={properties.length === 0}>
              <Plus className="h-4 w-4" /> {t.meters.addSubmeter}
            </Button>
          </div>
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
            placeholder={t.meters.searchPlaceholder}
            aria-label={t.meters.searchPlaceholder}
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
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
          aria-label={t.meters.allTypes}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="all">{t.meters.allTypes}</option>
          <option value="main">{t.meters.mainMeters}</option>
          <option value="sub">{t.meters.submeters}</option>
          <option value="unassigned">{t.meters.unassignedOnly}</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          aria-label={t.common.status}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="active">{t.common.active}</option>
          <option value="inactive">{t.meters.inactiveReplaced}</option>
          <option value="all">{t.common.all}</option>
        </select>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState title={t.meters.emptyTitle} description={t.meters.emptyDesc} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((m) => {
            const prop = properties.find((p) => p.id === m.property_id);
            const resident = residents.find((r) => r.id === m.resident_id);
            const meterReadings = readings.filter((r) => r.meter_id === m.id);
            const latestReading = [...meterReadings].sort((a, b) =>
              b.reading_date.localeCompare(a.reading_date)
            )[0];

            return (
              <Card key={m.id} className="flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Gauge
                        className={`h-5 w-5 ${
                          m.meter_type === 'main'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-sky-600 dark:text-sky-400'
                        }`}
                      />
                      <div>
                        <h3 className="font-semibold">{m.name}</h3>
                        <p className="text-xs text-slate-500">
                          {prop?.name ?? ''} • #{m.meter_number || 'N/A'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant={m.meter_type === 'main' ? 'warning' : 'info'}>
                        {m.meter_type.toUpperCase()}
                      </Badge>
                      {!m.is_active && (
                        <Badge variant="default">
                          {m.replaced_by_meter_id ? 'Replaced' : t.common.inactive}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <div>
                      {t.meters.installDate}: {formatDate(m.installation_date, lang)} •{' '}
                      {t.meters.initialReading}: {formatUnits(m.initial_reading, lang)}
                    </div>
                    <div>
                      {latestReading
                        ? `${formatUnits(latestReading.current_reading, lang)} (${latestReading.reading_date})`
                        : t.readings.emptyTitle}
                    </div>
                    {m.meter_type === 'sub' && (
                      <div>
                        {resident ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {resident.name}
                          </span>
                        ) : (
                          <Badge variant="warning">{t.meters.unassigned}</Badge>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {!isTenant && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => openEdit(m)}>
                        <Edit2 className="h-3.5 w-3.5" /> {t.common.edit}
                      </Button>
                      {m.meter_type === 'sub' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setAssignTarget(m);
                            setAssignResidentId(m.resident_id ?? '');
                            setAssignEffectiveFrom(new Date().toISOString().slice(0, 10));
                            setAssignNotes('');
                            setErrorMsg(null);
                          }}
                        >
                          <UserPlus className="h-3.5 w-3.5" /> {t.meters.assignResident}
                        </Button>
                      )}
                      {m.is_active && (
                        <Button size="sm" variant="ghost" onClick={() => openReplace(m)}>
                          <RefreshCw className="h-3.5 w-3.5" /> {t.meters.replaceMeter}
                        </Button>
                      )}
                    </>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setHistoryTarget(m)}>
                    <History className="h-3.5 w-3.5" /> {t.residents.history}
                  </Button>
                  {!isTenant && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => repos.meters.update(userId, m.id, { is_active: !m.is_active })}
                    >
                      <Power className="h-3.5 w-3.5" />{' '}
                      {m.is_active ? t.properties.deactivate : t.properties.activate}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={showForm}
        title={
          replaceTarget
            ? `${t.meters.replaceMeter}: ${replaceTarget.name}`
            : editing
              ? t.meters.editMeter
              : meterType === 'main'
                ? t.meters.registerMain
                : t.meters.addSubmeter
        }
        onClose={() => setShowForm(false)}
      >
        <form onSubmit={handleFormSubmit} className="space-y-3">
          {!replaceTarget && (
            <FormField label={t.nav.properties} htmlFor="meter-prop">
              <Select
                id="meter-prop"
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
          )}
          {!replaceTarget && meterType === 'sub' && (
            <FormField label={t.meters.parentMain} htmlFor="meter-parent">
              <Select
                id="meter-parent"
                value={parentMeterId}
                onChange={(e) => setParentMeterId(e.target.value)}
              >
                <option value="">{t.common.all}</option>
                {mainMeters
                  .filter((m) => m.property_id === propertyId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.meter_number || 'No #'})
                    </option>
                  ))}
              </Select>
            </FormField>
          )}
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t.meters.meterLabel} htmlFor="meter-label">
              <Input
                id="meter-label"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Flat 3A"
              />
            </FormField>
            <FormField label={t.meters.meterNumber} htmlFor="meter-num">
              <Input
                id="meter-num"
                value={meterNumber}
                onChange={(e) => setMeterNumber(e.target.value)}
                placeholder="Unique per property"
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t.meters.installDate} htmlFor="meter-date">
              <Input
                id="meter-date"
                type="date"
                value={installationDate}
                onChange={(e) => setInstallationDate(e.target.value)}
              />
            </FormField>
            <FormField label={t.meters.initialReading} htmlFor="meter-init">
              <Input
                id="meter-init"
                type="number"
                step="0.01"
                min="0"
                value={initialReading}
                onChange={(e) => setInitialReading(e.target.value)}
              />
            </FormField>
          </div>
          {!replaceTarget && (
            <div className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t.phaseB.meterProfileTitle}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <FormField label={t.phaseB.sanctionedLoadKw} htmlFor="meter-sanctioned-load">
                  <Input
                    id="meter-sanctioned-load"
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="e.g. 2"
                    value={sanctionedLoadKw}
                    onChange={(e) => setSanctionedLoadKw(e.target.value)}
                  />
                </FormField>
                <FormField label={t.phaseB.phaseType} htmlFor="meter-phase-type">
                  <Select
                    id="meter-phase-type"
                    value={phaseType}
                    onChange={(e) => setPhaseType(e.target.value as MeterPhaseType)}
                  >
                    <option value="unknown">{t.phaseB.unknown}</option>
                    <option value="single_phase">{t.phaseB.singlePhase}</option>
                    <option value="three_phase">{t.phaseB.threePhase}</option>
                  </Select>
                </FormField>
                <FormField label={t.phaseB.meterOwnership} htmlFor="meter-ownership">
                  <Select
                    id="meter-ownership"
                    value={meterOwnership}
                    onChange={(e) => setMeterOwnership(e.target.value as MeterOwnershipType)}
                  >
                    <option value="unknown">{t.phaseB.unknown}</option>
                    <option value="dpdc_owned">{t.phaseB.dpdcOwned}</option>
                    <option value="customer_owned">{t.phaseB.customerOwned}</option>
                  </Select>
                </FormField>
                <FormField label={t.phaseB.meteringSystemStatus} htmlFor="meter-system-status">
                  <Select
                    id="meter-system-status"
                    value={meteringSystemStatus}
                    onChange={(e) =>
                      setMeteringSystemStatus(e.target.value as MeteringSystemStatus)
                    }
                  >
                    <option value="unconfirmed">{t.phaseB.unconfirmed}</option>
                    <option value="confirmed">{t.phaseB.confirmed}</option>
                  </Select>
                </FormField>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={meterRentExempt}
                  onChange={(e) => setMeterRentExempt(e.target.checked)}
                />
                {t.phaseB.meterRentExempt}
              </label>
            </div>
          )}
          <FormField label={t.common.notes} htmlFor="meter-notes">
            <Textarea
              id="meter-notes"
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
        open={Boolean(assignTarget)}
        title={`${t.meters.assignResident} — ${assignTarget?.name ?? ''}`}
        onClose={() => setAssignTarget(null)}
      >
        <form onSubmit={handleAssignSubmit} className="space-y-3">
          <FormField label={t.nav.residents} htmlFor="assign-res">
            <Select
              id="assign-res"
              value={assignResidentId}
              onChange={(e) => setAssignResidentId(e.target.value)}
            >
              <option value="">-- {t.meters.unassigned} --</option>
              {residents
                .filter((r) => r.property_id === assignTarget?.property_id && r.is_active)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </Select>
          </FormField>
          <FormField label="Effective From *" htmlFor="assign-date">
            <Input
              id="assign-date"
              type="date"
              required
              value={assignEffectiveFrom}
              onChange={(e) => setAssignEffectiveFrom(e.target.value)}
            />
          </FormField>
          <FormField label={t.common.notes} htmlFor="assign-notes">
            <Input
              id="assign-notes"
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAssignTarget(null)}>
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
        maxWidthClass="max-w-2xl"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase text-slate-400">
              {t.nav.readings}
            </h4>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {readings
                .filter((r) => r.meter_id === historyTarget?.id)
                .sort((a, b) => b.reading_date.localeCompare(a.reading_date))
                .map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>{r.reading_date}</span>
                      <span>
                        {formatUnits(r.consumption, lang)} {t.common.units}
                      </span>
                    </div>
                    <div className="text-slate-500">
                      {r.previous_reading} → {r.current_reading} ({r.reading_type})
                    </div>
                  </div>
                ))}
              {readings.filter((r) => r.meter_id === historyTarget?.id).length === 0 && (
                <p className="text-xs text-slate-500">{t.common.noData}</p>
              )}
            </div>
          </div>
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase text-slate-400">
              {t.residents.history}
            </h4>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {assignments
                .filter((a) => a.meter_id === historyTarget?.id)
                .sort((a, b) => b.effective_from.localeCompare(a.effective_from))
                .map((a) => {
                  const res = residents.find((r) => r.id === a.resident_id);
                  return (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
                    >
                      <div className="font-semibold">{res?.name ?? a.resident_id}</div>
                      <div className="text-slate-500">
                        {a.effective_from} → {a.effective_to ?? 'Present'}
                      </div>
                    </div>
                  );
                })}
              {assignments.filter((a) => a.meter_id === historyTarget?.id).length === 0 && (
                <p className="text-xs text-slate-500">{t.common.noData}</p>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
