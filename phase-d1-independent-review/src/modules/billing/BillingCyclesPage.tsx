import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarRange,
  Plus,
  Calculator,
  Lock,
  Printer,
  Download,
  CheckCircle2,
} from 'lucide-react';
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
  useToast,
} from '@/components/ui';
import { formatBDT, formatUnits } from '@/utils/format';
import {
  calculateAndSaveDraftCycle,
  createValidatedBillingCycle,
  finalizeBillingCycle,
} from './billingService';
import type { BillingCalculationResult } from '@/modules/calculations';
import { exportRowsToCsv, printBillingStatementPdf } from '@/services/exportService';
import {
  filterTenantBillingCycles,
  filterTenantMeters,
  filterTenantProperties,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';

export function BillingCyclesPage() {
  const { userId, accountMode, tenantMemberships } = useCurrentUser();
  const isTenant = accountMode === 'tenant';
  const { lang, t } = useI18n();
  const { showToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);
  const [calcResult, setCalcResult] = useState<BillingCalculationResult | null>(null);
  const [confirmFinalizeId, setConfirmFinalizeId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [propertyId, setPropertyId] = useState('');
  const [mainMeterId, setMainMeterId] = useState('');
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [readingDate, setReadingDate] = useState(new Date().toISOString().slice(0, 10));
  const [prevBalanceTaka, setPrevBalanceTaka] = useState('0');
  const [remBalanceTaka, setRemBalanceTaka] = useState('0');

  const tenantScope = React.useMemo(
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
  const mainMeters = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantMeters(await db.meters.toArray(), tenantScope).filter(
            (m) => m.meter_type === 'main'
          )
        : db.meters
            .where('user_id')
            .equals(userId)
            .filter((m) => m.deleted_at === null && m.meter_type === 'main')
            .toArray(),
    [userId, tenantScope],
    []
  );
  const cycles = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantBillingCycles(await db.billing_cycles.toArray(), tenantScope)
        : db.billing_cycles
            .where('user_id')
            .equals(userId)
            .filter((c) => c.deleted_at === null)
            .toArray(),
    [userId, tenantScope],
    []
  );

  const openCreate = () => {
    const p = properties[0];
    setPropertyId(p?.id ?? '');
    const m = mainMeters.find((mm) => mm.property_id === p?.id);
    setMainMeterId(m?.id ?? '');
    setName('');
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await createValidatedBillingCycle(db, userId, {
        property_id: propertyId,
        main_meter_id: mainMeterId,
        name: name.trim(),
        start_date: startDate,
        end_date: endDate,
        reading_date: readingDate,
        previous_balance_paisa: Math.round((Number(prevBalanceTaka) || 0) * 100),
        remaining_balance_paisa: Math.round((Number(remBalanceTaka) || 0) * 100),
        emergency_used_paisa: 0,
        emergency_deducted_paisa: 0,
        emergency_allocation_method: 'manual',
        meter_difference_mode: 'informational',
        meter_difference_cost_paisa: 0,
        override_energy_cost_paisa: null,
        notes: '',
      });
      setShowForm(false);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  const handleCalculate = async (cycleId: string) => {
    setErrorMsg(null);
    setSelectedCycleId(cycleId);
    try {
      const res = await calculateAndSaveDraftCycle(db, userId, cycleId);
      setCalcResult(res);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      setCalcResult(null);
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  const handleFinalize = async () => {
    if (!confirmFinalizeId) return;
    setErrorMsg(null);
    try {
      await finalizeBillingCycle(db, userId, confirmFinalizeId);
      setConfirmFinalizeId(null);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
      setConfirmFinalizeId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t.billing.cyclesTitle}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.billing.cyclesSubtitle}</p>
        </div>
        {!isTenant && (
          <Button onClick={openCreate} disabled={mainMeters.length === 0}>
            <Plus className="h-4 w-4" /> {t.billing.newCycle}
          </Button>
        )}
      </div>

      {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

      {cycles.length === 0 ? (
        <EmptyState title={t.billing.emptyTitle} description={t.billing.emptyDesc} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cycles.map((c) => (
            <Card key={c.id} className="space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <CalendarRange className="h-5 w-5 text-sky-600" />
                  <div>
                    <h3 className="font-semibold">{c.name}</h3>
                    <p className="text-xs text-slate-500">
                      {c.start_date} → {c.end_date} ({c.reading_date})
                    </p>
                  </div>
                </div>
                <Badge variant={c.status === 'finalized' ? 'success' : 'info'}>
                  {c.status.toUpperCase()}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                <div>
                  {t.billing.prevBalance}: <strong>{formatBDT(c.previous_balance_paisa, lang)}</strong>
                </div>
                <div>
                  {t.billing.remBalance}: <strong>{formatBDT(c.remaining_balance_paisa, lang)}</strong>
                </div>
              </div>
              {!isTenant && (
                <div className="flex flex-wrap gap-2">
                  {c.status !== 'finalized' && c.status !== 'closed' && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => handleCalculate(c.id)}>
                        <Calculator className="h-3.5 w-3.5" /> {t.billing.calculateDraft}
                      </Button>
                      <Button size="sm" onClick={() => setConfirmFinalizeId(c.id)}>
                        <Lock className="h-3.5 w-3.5" /> {t.billing.finalizeLock}
                      </Button>
                    </>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {calcResult && selectedCycleId && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold">{calcResult.billingCycleName}</h2>
              <p className="text-xs text-slate-500">
                {formatUnits(calcResult.mainMeterUsageUnits, lang)} /{' '}
                {formatUnits(calcResult.totalSubmeterUsageUnits, lang)} {t.common.units} (Diff:{' '}
                {formatUnits(calcResult.meterDifferenceUnits, lang)})
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => printBillingStatementPdf(calcResult, lang)}
              >
                <Printer className="h-3.5 w-3.5" /> {t.common.exportPdf}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  exportRowsToCsv(
                    `dpdc-${calcResult.billingCycleName}.csv`,
                    ['Resident', 'Meter', 'Prev', 'Curr', 'Units', 'Energy', 'Fixed', 'Extra', 'Emergency', 'Total'],
                    calcResult.submeterBills.map((b) => [
                      b.residentName ?? 'Unassigned',
                      b.meterName,
                      b.previousReading,
                      b.currentReading,
                      b.usageUnits,
                      b.energyCostPaisa / 100,
                      b.fixedChargePaisa / 100,
                      b.extraChargePaisa / 100,
                      b.emergencyCreditPaisa / 100,
                      b.totalBillPaisa / 100,
                    ])
                  )
                }
              >
                <Download className="h-3.5 w-3.5" /> {t.common.exportCsv}
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>
              {formatBDT(calcResult.targetPayablePaisa, lang)} /{' '}
              <strong>{formatBDT(calcResult.grandTotalBillPaisa, lang)}</strong>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-3 py-2">{t.nav.residents}</th>
                  <th className="px-3 py-2 text-right">{t.common.units}</th>
                  <th className="px-3 py-2 text-right">Energy</th>
                  <th className="px-3 py-2 text-right">Fixed</th>
                  <th className="px-3 py-2 text-right">Extra</th>
                  <th className="px-3 py-2 text-right">Emergency</th>
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {calcResult.submeterBills.map((b) => (
                  <tr key={b.meterId}>
                    <td className="px-3 py-2 font-medium">
                      {b.residentName ?? t.meters.unassigned} ({b.meterName})
                    </td>
                    <td className="px-3 py-2 text-right">{formatUnits(b.usageUnits, lang)}</td>
                    <td className="px-3 py-2 text-right">{formatBDT(b.energyCostPaisa, lang)}</td>
                    <td className="px-3 py-2 text-right">{formatBDT(b.fixedChargePaisa, lang)}</td>
                    <td className="px-3 py-2 text-right">{formatBDT(b.extraChargePaisa, lang)}</td>
                    <td className="px-3 py-2 text-right">
                      {formatBDT(b.emergencyCreditPaisa, lang)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold">
                      {formatBDT(b.totalBillPaisa, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={showForm} title={t.billing.newCycle} onClose={() => setShowForm(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <FormField label={t.billing.cycleName} htmlFor="cyc-name">
            <Input
              id="cyc-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., December 2026"
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t.nav.properties} htmlFor="cyc-prop">
              <Select
                id="cyc-prop"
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
            <FormField label={t.meters.mainMeters} htmlFor="cyc-main">
              <Select
                id="cyc-main"
                required
                value={mainMeterId}
                onChange={(e) => setMainMeterId(e.target.value)}
              >
                {mainMeters
                  .filter((m) => m.property_id === propertyId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </Select>
            </FormField>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <FormField label={t.billing.startDate} htmlFor="cyc-start">
              <Input
                id="cyc-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </FormField>
            <FormField label={t.billing.endDate} htmlFor="cyc-end">
              <Input
                id="cyc-end"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </FormField>
            <FormField label={t.billing.readingDate} htmlFor="cyc-read">
              <Input
                id="cyc-read"
                type="date"
                required
                value={readingDate}
                onChange={(e) => setReadingDate(e.target.value)}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t.billing.prevBalance} htmlFor="cyc-prev">
              <Input
                id="cyc-prev"
                type="number"
                step="0.01"
                min="0"
                value={prevBalanceTaka}
                onChange={(e) => setPrevBalanceTaka(e.target.value)}
              />
            </FormField>
            <FormField label={t.billing.remBalance} htmlFor="cyc-rem">
              <Input
                id="cyc-rem"
                type="number"
                step="0.01"
                min="0"
                value={remBalanceTaka}
                onChange={(e) => setRemBalanceTaka(e.target.value)}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit">{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmFinalizeId)}
        title={t.billing.finalizeConfirmTitle}
        message={t.billing.finalizeConfirmMsg}
        confirmLabel={t.common.confirm}
        cancelLabel={t.common.cancel}
        onConfirm={handleFinalize}
        onCancel={() => setConfirmFinalizeId(null)}
      />
    </div>
  );
}
