import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CreditCard, Plus } from 'lucide-react';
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
  useToast,
} from '@/components/ui';
import { formatBDT } from '@/utils/format';
import { recordValidatedPayment } from '@/modules/billing/billingService';
import {
  filterTenantBillResults,
  filterTenantBillingCycles,
  filterTenantMeters,
  filterTenantPayments,
  filterTenantResidents,
  resolveAuthoritativeTenantScope,
} from '@/services/tenantScopeService';

export function PaymentsPage() {
  const { userId, accountMode, tenantMemberships } = useCurrentUser();
  const isTenant = accountMode === 'tenant';
  const { lang, t } = useI18n();
  const { showToast } = useToast();
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [amountTaka, setAmountTaka] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState('bKash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tenantScope = React.useMemo(
    () => (isTenant ? resolveAuthoritativeTenantScope({ userId, memberships: tenantMemberships }) : null),
    [isTenant, userId, tenantMemberships]
  );

  const bills = useLiveQuery(
    async () => {
      if (tenantScope) {
        const cycles = filterTenantBillingCycles(await db.billing_cycles.toArray(), tenantScope);
        const cycleIds = new Set(cycles.map((c) => c.id));
        return filterTenantBillResults(await db.bill_results.toArray(), tenantScope, cycleIds).filter(
          (b) => b.is_locked
        );
      }
      return db.bill_results
        .where('user_id')
        .equals(userId)
        .filter((b) => b.deleted_at === null && b.is_locked)
        .toArray();
    },
    [userId, tenantScope],
    []
  );
  const payments = useLiveQuery(
    async () => {
      if (tenantScope) {
        const cycles = filterTenantBillingCycles(await db.billing_cycles.toArray(), tenantScope);
        const cycleIds = new Set(cycles.map((c) => c.id));
        const allowedBills = filterTenantBillResults(
          await db.bill_results.toArray(),
          tenantScope,
          cycleIds
        );
        const billIds = new Set(allowedBills.map((b) => b.id));
        return filterTenantPayments(await db.payments.toArray(), tenantScope, billIds);
      }
      return db.payments.where('user_id').equals(userId).filter((p) => p.deleted_at === null).toArray();
    },
    [userId, tenantScope],
    []
  );
  const residents = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantResidents(await db.residents.toArray(), tenantScope)
        : db.residents.where('user_id').equals(userId).toArray(),
    [userId, tenantScope],
    []
  );
  const meters = useLiveQuery(
    async () =>
      tenantScope
        ? filterTenantMeters(await db.meters.toArray(), tenantScope)
        : db.meters.where('user_id').equals(userId).toArray(),
    [userId, tenantScope],
    []
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBillId) return;
    setErrorMsg(null);
    try {
      await recordValidatedPayment(db, userId, {
        billResultId: selectedBillId,
        amountPaisa: Math.round((Number(amountTaka) || 0) * 100),
        paymentDate,
        method,
        reference: reference.trim() || null,
        notes: notes.trim(),
      });
      showToast(t.common.savedSuccess, 'success');
      setSelectedBillId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight">{t.billing.paymentsTitle}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t.billing.paymentsSubtitle}
        </p>
      </div>

      {bills.length === 0 ? (
        <EmptyState
          title={t.common.noData}
          description={t.billing.paymentsSubtitle}
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-3">Resident / Meter</th>
                <th className="px-4 py-3 text-right">Billed</th>
                <th className="px-4 py-3 text-right">{t.billing.paid}</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
                <th className="px-4 py-3">{t.common.status}</th>
                {!isTenant && <th className="px-4 py-3 text-right">{t.common.actions}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bills.map((b) => {
                const res = residents.find((r) => r.id === b.resident_id);
                const meter = meters.find((m) => m.id === b.meter_id);
                const paidPaisa = payments
                  .filter((p) => p.bill_result_id === b.id)
                  .reduce((acc, p) => acc + p.amount_paisa, 0);
                const outstanding = Math.max(0, b.total_bill_paisa - paidPaisa);
                const status =
                  paidPaisa >= b.total_bill_paisa
                    ? t.billing.paid
                    : paidPaisa > 0
                      ? t.billing.partiallyPaid
                      : t.billing.unpaid;
                const badgeVariant =
                  paidPaisa >= b.total_bill_paisa
                    ? 'success'
                    : paidPaisa > 0
                      ? 'warning'
                      : 'danger';

                return (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-sky-500" />
                        <span>
                          {res?.name ?? 'Unassigned'} ({meter?.name ?? b.meter_id})
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">{formatBDT(b.total_bill_paisa, lang)}</td>
                    <td className="px-4 py-3 text-right text-emerald-600">
                      {formatBDT(paidPaisa, lang)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {formatBDT(outstanding, lang)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={badgeVariant}>{status}</Badge>
                    </td>
                    {!isTenant && (
                      <td className="px-4 py-3 text-right">
                        {outstanding > 0 && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setSelectedBillId(b.id);
                              setAmountTaka((outstanding / 100).toFixed(2));
                              setReference('');
                              setNotes('');
                              setErrorMsg(null);
                            }}
                          >
                            <Plus className="h-3.5 w-3.5" /> Pay
                          </Button>
                        )}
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
        open={Boolean(selectedBillId)}
        title={t.billing.recordPayment}
        onClose={() => setSelectedBillId(null)}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Amount (৳) *" htmlFor="payment-amount">
              <Input
                id="payment-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountTaka}
                onChange={(e) => setAmountTaka(e.target.value)}
              />
            </FormField>
            <FormField label="Payment Date *" htmlFor="payment-date">
              <Input
                id="payment-date"
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Method" htmlFor="payment-method">
              <Select
                id="payment-method"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                <option value="Cash">Cash</option>
                <option value="bKash">bKash</option>
                <option value="Nagad">Nagad</option>
                <option value="Bank">Bank Transfer</option>
              </Select>
            </FormField>
            <FormField label="Reference" htmlFor="payment-reference">
              <Input
                id="payment-reference"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Optional txn ID"
              />
            </FormField>
          </div>
          <FormField label={t.common.notes} htmlFor="payment-notes">
            <Input
              id="payment-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSelectedBillId(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit">{t.billing.recordPayment}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
