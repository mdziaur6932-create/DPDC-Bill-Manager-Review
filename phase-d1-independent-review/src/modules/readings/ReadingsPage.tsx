import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ClipboardList, Plus, Edit2 } from 'lucide-react';
import { computeExactConsumption, db } from '@/database';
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
  useToast,
} from '@/components/ui';
import type { MeterReadingRecord, MeterReadingType } from '@/types/database';
import { formatUnits } from '@/utils/format';
import {
  filterTenantMeters,
  filterTenantReadings,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';

export function ReadingsPage() {
  const { userId, repos, accountMode, tenantMemberships } = useCurrentUser();
  const isTenant = accountMode === 'tenant';
  const { lang, t } = useI18n();
  const { showToast } = useToast();

  const [meterFilter, setMeterFilter] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<MeterReadingRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [meterId, setMeterId] = useState('');
  const [previousReading, setPreviousReading] = useState('0');
  const [currentReading, setCurrentReading] = useState('0');
  const [readingType, setReadingType] = useState<MeterReadingType>('normal');
  const [readingDate, setReadingDate] = useState(new Date().toISOString().slice(0, 10));
  const [correctionReason, setCorrectionReason] = useState('');
  const [notes, setNotes] = useState('');

  const tenantScope = useMemo(
    () => (isTenant ? resolveAuthoritativeTenantScope({ userId, memberships: tenantMemberships }) : null),
    [isTenant, userId, tenantMemberships]
  );

  const meters = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantMeters(await db.meters.toArray(), tenantScope)
        : db.meters.where('user_id').equals(userId).filter((m) => m.deleted_at === null).toArray(),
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

  const filtered = useMemo(() => {
    return [...readings]
      .filter((r) => meterFilter === 'all' || r.meter_id === meterFilter)
      .sort((a, b) => b.reading_date.localeCompare(a.reading_date));
  }, [readings, meterFilter]);

  const totalConsumption = useMemo(() => {
    const sumHundredths = filtered.reduce((acc, r) => acc + Math.round(r.consumption * 100), 0);
    return sumHundredths / 100;
  }, [filtered]);

  const previewConsumption = computeExactConsumption(
    Number(previousReading) || 0,
    Number(currentReading) || 0
  );

  const openCreate = () => {
    setEditing(null);
    const defaultMeter = meters[0];
    setMeterId(defaultMeter?.id ?? '');
    const latestForMeter = readings
      .filter((r) => r.meter_id === defaultMeter?.id)
      .sort((a, b) => b.reading_date.localeCompare(a.reading_date))[0];
    setPreviousReading(
      String(latestForMeter?.current_reading ?? defaultMeter?.initial_reading ?? 0)
    );
    setCurrentReading(
      String(latestForMeter?.current_reading ?? defaultMeter?.initial_reading ?? 0)
    );
    setReadingType('normal');
    setReadingDate(new Date().toISOString().slice(0, 10));
    setCorrectionReason('');
    setNotes('');
    setErrorMsg(null);
    setShowForm(true);
  };

  const openEdit = (r: MeterReadingRecord) => {
    setEditing(r);
    setMeterId(r.meter_id);
    setPreviousReading(String(r.previous_reading));
    setCurrentReading(String(r.current_reading));
    setReadingType('corrected');
    setReadingDate(r.reading_date);
    setCorrectionReason(r.correction_reason ?? '');
    setNotes(r.notes);
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (editing) {
        await repos.meterReadings.correctReading(userId, editing.id, {
          previousReading: Number(previousReading) || 0,
          currentReading: Number(currentReading) || 0,
          correctionReason,
          notes,
        });
      } else {
        await repos.meterReadings.recordReading(userId, {
          meterId,
          previousReading: Number(previousReading) || 0,
          currentReading: Number(currentReading) || 0,
          readingType,
          isCorrection: readingType === 'corrected' || readingType === 'replacement',
          correctionReason: correctionReason || null,
          notes,
          readingDate,
        });
      }
      setShowForm(false);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t.readings.title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.readings.totalDisplayed}:{' '}
            <strong>
              {formatUnits(totalConsumption, lang)} {t.common.units}
            </strong>
          </p>
        </div>
        {!isTenant && (
          <Button onClick={openCreate} disabled={meters.length === 0}>
            <Plus className="h-4 w-4" /> {t.readings.recordReading}
          </Button>
        )}
      </div>

      <Card className="flex flex-wrap items-center gap-3">
        <ClipboardList className="h-4 w-4 text-sky-600" />
        <select
          value={meterFilter}
          onChange={(e) => setMeterFilter(e.target.value)}
          aria-label={t.readings.allMeters}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="all">{t.readings.allMeters}</option>
          {meters.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.meter_type.toUpperCase()})
            </option>
          ))}
        </select>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState title={t.readings.emptyTitle} description={t.readings.emptyDesc} />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-3">{t.common.date}</th>
                <th className="px-4 py-3">{t.nav.meters}</th>
                <th className="px-4 py-3">{t.readings.readingType}</th>
                <th className="px-4 py-3 text-right">{t.readings.previousReading}</th>
                <th className="px-4 py-3 text-right">{t.readings.currentReading}</th>
                <th className="px-4 py-3 text-right">{t.common.units}</th>
                {!isTenant && <th className="px-4 py-3 text-right">{t.common.actions}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((r) => {
                const meter = meters.find((m) => m.id === r.meter_id);
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3 whitespace-nowrap">{r.reading_date}</td>
                    <td className="px-4 py-3 font-medium">{meter?.name ?? r.meter_id}</td>
                    <td className="px-4 py-3">
                      <Badge>{r.reading_type}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">{formatUnits(r.previous_reading, lang)}</td>
                    <td className="px-4 py-3 text-right">{formatUnits(r.current_reading, lang)}</td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {formatUnits(r.consumption, lang)} {t.common.units}
                    </td>
                    {!isTenant && (
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(r)}>
                          <Edit2 className="h-3.5 w-3.5" /> {t.common.edit}
                        </Button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Modal
        open={showForm}
        title={editing ? t.readings.correctReading : t.readings.recordReading}
        onClose={() => setShowForm(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}
          {!editing && (
            <FormField label={t.nav.meters} htmlFor="read-meter">
              <Select
                id="read-meter"
                required
                value={meterId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setMeterId(nextId);
                  const m = meters.find((x) => x.id === nextId);
                  const latest = readings
                    .filter((r) => r.meter_id === nextId)
                    .sort((a, b) => b.reading_date.localeCompare(a.reading_date))[0];
                  setPreviousReading(String(latest?.current_reading ?? m?.initial_reading ?? 0));
                }}
              >
                {meters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.meter_type.toUpperCase()})
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t.readings.readingDate} htmlFor="read-date">
              <Input
                id="read-date"
                type="date"
                required
                disabled={Boolean(editing)}
                value={readingDate}
                onChange={(e) => setReadingDate(e.target.value)}
              />
            </FormField>
            {!editing && (
              <FormField label={t.readings.readingType} htmlFor="read-type">
                <Select
                  id="read-type"
                  value={readingType}
                  onChange={(e) => setReadingType(e.target.value as MeterReadingType)}
                >
                  <option value="normal">Normal</option>
                  <option value="initial">Initial</option>
                  <option value="corrected">Corrected</option>
                  <option value="replacement">Replacement</option>
                </Select>
              </FormField>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t.readings.previousReading} htmlFor="read-prev">
              <Input
                id="read-prev"
                type="number"
                step="0.01"
                min="0"
                required
                value={previousReading}
                onChange={(e) => setPreviousReading(e.target.value)}
              />
            </FormField>
            <FormField label={t.readings.currentReading} htmlFor="read-curr">
              <Input
                id="read-curr"
                type="number"
                step="0.01"
                min="0"
                required
                value={currentReading}
                onChange={(e) => setCurrentReading(e.target.value)}
              />
            </FormField>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800">
            {t.readings.calculatedConsumption}:{' '}
            <strong className={previewConsumption < 0 ? 'text-rose-600' : 'text-emerald-600'}>
              {formatUnits(previewConsumption, lang)} {t.common.units}
            </strong>
          </div>
          {(editing ||
            readingType === 'corrected' ||
            readingType === 'replacement' ||
            previewConsumption < 0) && (
            <FormField label={t.readings.correctionReason} htmlFor="read-reason">
              <Input
                id="read-reason"
                required
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
              />
            </FormField>
          )}
          <FormField label={t.common.notes} htmlFor="read-notes">
            <Input
              id="read-notes"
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
    </div>
  );
}
