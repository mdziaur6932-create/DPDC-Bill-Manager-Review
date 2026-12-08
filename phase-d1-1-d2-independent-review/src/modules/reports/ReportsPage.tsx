import { useCallback, useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  FileBarChart2,
  Printer,
  FileSpreadsheet,
  Download,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { db } from '@/database';
import { useCurrentUser } from '@/app/UserContext';
import { useI18n } from '@/i18n/I18nContext';
import { Badge, Button, Card, EmptyState, ErrorState, Input, LoadingState, Select, useToast } from '@/components/ui';
import { formatBDT, formatUnits } from '@/utils/format';
import { exportRowsToCsv } from '@/services/exportService';
import {
  generateReportData,
  type FullReportData,
  type ReportFilters,
} from './reportService';
import { buildMonthlyWorkbook, buildYearlyWorkbook, downloadWorkbook } from './excelExport';
import { printReportPdf, type PdfReportKind } from './pdfExport';

type ReportTab =
  | 'overview'
  | 'monthly'
  | 'yearly'
  | 'resident'
  | 'meter'
  | 'recharge'
  | 'emergency'
  | 'payment'
  | 'tariff_charge'
  | 'reconciliation';

export function ReportsPage() {
  const { userId, accountMode, tenantMemberships } = useCurrentUser();
  const isTenant = accountMode === 'tenant';
  const { lang, t } = useI18n();
  const { showToast } = useToast();

  const [tab, setTab] = useState<ReportTab>('overview');
  const [filters, setFilters] = useState<ReportFilters>({});
  const [data, setData] = useState<FullReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await generateReportData(
        db,
        userId,
        filters,
        isTenant ? { accountMode: 'tenant', memberships: tenantMemberships } : undefined
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  }, [userId, filters, isTenant, tenantMemberships]);

  useEffect(() => {
    load();
  }, [load]);

  const resetFilters = () => setFilters({});

  const allTabs: Array<{ id: ReportTab; label: string; ownerOnly?: boolean }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'yearly', label: 'Yearly' },
    { id: 'resident', label: 'Resident-wise' },
    { id: 'meter', label: 'Meter-wise' },
    { id: 'recharge', label: 'Recharges', ownerOnly: true },
    { id: 'emergency', label: 'Emergency Credit', ownerOnly: true },
    { id: 'payment', label: 'Payments' },
    { id: 'tariff_charge', label: 'Tariffs & Charges', ownerOnly: true },
    { id: 'reconciliation', label: 'Reconciliation', ownerOnly: true },
  ];
  const tabs = isTenant ? allTabs.filter((item) => !item.ownerOnly) : allTabs;

  const pdfKind: PdfReportKind =
    tab === 'yearly'
      ? 'yearly'
      : tab === 'resident'
        ? 'resident'
        : tab === 'meter'
          ? 'meter'
          : tab === 'recharge'
            ? 'recharge'
            : tab === 'payment'
              ? 'payment'
              : tab === 'reconciliation'
                ? 'reconciliation'
                : 'monthly';

  const handleExcelExport = () => {
    if (!data) return;
    const wb = tab === 'yearly' ? buildYearlyWorkbook(data) : buildMonthlyWorkbook(data);
    downloadWorkbook(wb, `dpdc-${tab}-report-${data.periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`);
    showToast(t.common.exportExcel, 'success');
  };

  const handleCsvExport = () => {
    if (!data) return;
    showToast(t.common.exportCsv, 'success');
    if (tab === 'recharge') {
      exportRowsToCsv(
        `dpdc-recharges-${data.periodLabel}.csv`,
        ['Date', 'Token', 'Amount (BDT)', 'Emergency Deduction (BDT)', 'Actual Credited (BDT)'],
        data.recharges.map((r) => [
          r.recharge_date,
          r.token_number ?? '',
          r.amount_paisa / 100,
          r.emergency_deduction_paisa / 100,
          r.actual_credited_paisa / 100,
        ])
      );
      return;
    }
    if (tab === 'payment') {
      const resMap = new Map(data.residents.map((r) => [r.id, r.name]));
      exportRowsToCsv(
        `dpdc-payments-${data.periodLabel}.csv`,
        ['Date', 'Resident', 'Method', 'Reference', 'Amount (BDT)'],
        data.payments.map((p) => [
          p.payment_date,
          p.resident_id ? resMap.get(p.resident_id) ?? '' : '',
          p.method,
          p.reference ?? '',
          p.amount_paisa / 100,
        ])
      );
      return;
    }
    if (tab === 'yearly') {
      exportRowsToCsv(
        `dpdc-yearly-${data.periodLabel}.csv`,
        ['Month', 'Main Units', 'Submeter Units', 'Diff', 'Recharge (BDT)', 'Payable (BDT)', 'Payments (BDT)'],
        data.monthlyComparison.map((m) => [
          m.month,
          m.mainUnits,
          m.submeterUnits,
          m.differenceUnits,
          m.rechargePaisa / 100,
          m.finalizedPayablePaisa / 100,
          m.paymentsPaisa / 100,
        ])
      );
      return;
    }
    exportRowsToCsv(
      `dpdc-report-${tab}-${data.periodLabel}.csv`,
      ['Resident', 'Meter', 'Cycle', 'Units', 'Energy (BDT)', 'Fixed (BDT)', 'Extra (BDT)', 'Emergency (BDT)', 'Total (BDT)', 'Paid (BDT)', 'Outstanding (BDT)', 'Status'],
      data.finalizedRows.map((r) => [
        r.residentName,
        r.meterName,
        r.cycleName,
        r.usageUnits,
        r.energyCostPaisa / 100,
        r.fixedChargePaisa / 100,
        r.extraChargePaisa / 100,
        r.emergencyCreditPaisa / 100,
        r.totalPayablePaisa / 100,
        r.paidPaisa / 100,
        r.outstandingPaisa / 100,
        r.paymentStatus,
      ])
    );
  };

  if (loading && !data) return <LoadingState label="Generating report..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <FileBarChart2 className="h-5 w-5 text-sky-600" />
            {t.reports.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Period: <strong>{data.periodLabel}</strong> • Finalized snapshots only
            {data.summary.provisionalPayablePaisa > 0 && (
              <Badge variant="warning" className="ml-2">
                Drafts Excluded: {formatBDT(data.summary.provisionalPayablePaisa, lang)}
              </Badge>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => printReportPdf(data, pdfKind, lang)}>
            <Printer className="h-3.5 w-3.5" /> {t.common.exportPdf}
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExcelExport}>
            <FileSpreadsheet className="h-3.5 w-3.5" /> {t.common.exportExcel}
          </Button>
          <Button size="sm" variant="secondary" onClick={handleCsvExport}>
            <Download className="h-3.5 w-3.5" /> {t.common.exportCsv}
          </Button>
        </div>
      </div>

      {/* Report Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
        {tabs.map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setTab(tabItem.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === tabItem.id
                ? 'bg-sky-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      {/* Reusable Filters */}
      <Card className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6">
        <Select
          aria-label="Filter by property"
          value={filters.propertyId ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, propertyId: e.target.value || undefined }))}
          className="text-xs"
        >
          <option value="">All Properties</option>
          {data.properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>

        <Input
          type="month"
          value={filters.month ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, month: e.target.value || undefined }))}
          className="text-xs"
          aria-label="Filter by month"
        />

        <Input
          aria-label="Filter by year"
          type="number"
          placeholder="Year (e.g. 2026)"
          value={filters.year ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value || undefined }))}
          className="text-xs"
        />

        <Select
          aria-label="Filter by resident"
          value={filters.residentId ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, residentId: e.target.value || undefined }))}
          className="text-xs"
        >
          <option value="">All Residents</option>
          {data.residents.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filter by payment status"
          value={filters.paymentStatus ?? 'all'}
          onChange={(e) =>
            setFilters((f) => ({
              ...f,
              paymentStatus: e.target.value as ReportFilters['paymentStatus'],
            }))
          }
          className="text-xs"
        >
          <option value="all">All Payment Status</option>
          <option value="paid">{t.billing.paid}</option>
          <option value="partial">{t.billing.partiallyPaid}</option>
          <option value="unpaid">{t.billing.unpaid}</option>
        </Select>

        <Button size="sm" variant="ghost" onClick={resetFilters}>
          <RotateCcw className="h-3.5 w-3.5" /> {t.reports.resetFilters}
        </Button>
      </Card>

      {/* Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-3">
          <div className="text-xs text-slate-500">Finalized Payable</div>
          <div className="mt-1 text-base font-bold text-indigo-600">
            {formatBDT(data.summary.finalizedPayablePaisa, lang)}
          </div>
        </Card>
        {!isTenant && (
          <Card className="p-3">
            <div className="text-xs text-slate-500">Total Recharge</div>
            <div className="mt-1 text-base font-bold text-sky-600">
              {formatBDT(data.summary.rechargeTotalPaisa, lang)}
            </div>
          </Card>
        )}
        <Card className="p-3">
          <div className="text-xs text-slate-500">Main / Sub Units</div>
          <div className="mt-1 text-base font-bold">
            {formatUnits(data.summary.mainUnits, lang)} / {formatUnits(data.summary.submeterUnits, lang)}
          </div>
        </Card>
        <Card className="p-3">
          <div className="text-xs text-slate-500">Payments Received</div>
          <div className="mt-1 text-base font-bold text-emerald-600">
            {formatBDT(data.summary.paymentsReceivedPaisa, lang)}
          </div>
        </Card>
        <Card className="p-3">
          <div className="text-xs text-slate-500">Outstanding</div>
          <div className="mt-1 text-base font-bold text-rose-600">
            {formatBDT(data.summary.outstandingPaisa, lang)}
          </div>
        </Card>
      </div>

      {/* Tab Content Preview */}
      {tab === 'reconciliation' ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-2.5">Cycle</th>
                <th className="px-4 py-2.5 text-right">Recharge</th>
                <th className="px-4 py-2.5 text-right">Remaining</th>
                <th className="px-4 py-2.5 text-right">Target Payable</th>
                <th className="px-4 py-2.5 text-right">Finalized Bills</th>
                <th className="px-4 py-2.5 text-right">Discrepancy</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.reconciliationRows.map((r) => (
                <tr key={r.billingCycleId}>
                  <td className="px-4 py-2.5 font-medium">{r.cycleName}</td>
                  <td className="px-4 py-2.5 text-right">{formatBDT(r.rechargePaisa, lang)}</td>
                  <td className="px-4 py-2.5 text-right">{formatBDT(r.remainingBalancePaisa, lang)}</td>
                  <td className="px-4 py-2.5 text-right">{formatBDT(r.targetPayablePaisa, lang)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">
                    {formatBDT(r.finalizedBillsTotalPaisa, lang)}
                  </td>
                  <td className="px-4 py-2.5 text-right">{formatBDT(r.discrepancyPaisa, lang)}</td>
                  <td className="px-4 py-2.5">
                    {r.isReconciled ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Reconciled
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-600">
                        <AlertTriangle className="h-3.5 w-3.5" /> Mismatch
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : tab === 'yearly' || tab === 'overview' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="mb-3 text-sm font-semibold">Monthly Consumption Trend (kWh)</h2>
            {data.monthlyComparison.length === 0 ? (
              <EmptyState title="No monthly data for selected filters" />
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.monthlyComparison}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="month" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="mainUnits" name="Main Meter" stroke="#0284c7" strokeWidth={2} />
                    <Line type="monotone" dataKey="submeterUnits" name="Submeters" stroke="#10b981" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-semibold">Monthly Financial Breakdown (BDT)</h2>
            {data.monthlyComparison.length === 0 ? (
              <EmptyState title="No financial data for selected filters" />
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.monthlyComparison.map((m) => ({
                      month: m.month,
                      recharge: m.rechargePaisa / 100,
                      payable: m.finalizedPayablePaisa / 100,
                      payments: m.paymentsPaisa / 100,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="month" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="recharge" name="Recharge (৳)" fill="#0284c7" />
                    <Bar dataKey="payable" name="Payable (৳)" fill="#6366f1" />
                    <Bar dataKey="payments" name="Payments (৳)" fill="#10b981" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <Card className="overflow-x-auto p-0">
          {data.finalizedRows.length === 0 ? (
            <div className="p-6">
              <EmptyState title="No finalized billing records match the selected filters" />
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-3 py-2.5">Resident</th>
                  <th className="px-3 py-2.5">Meter</th>
                  <th className="px-3 py-2.5">Cycle</th>
                  <th className="px-3 py-2.5 text-right">Units</th>
                  <th className="px-3 py-2.5 text-right">Energy</th>
                  <th className="px-3 py-2.5 text-right">Fixed+Extra</th>
                  <th className="px-3 py-2.5 text-right">Emergency</th>
                  <th className="px-3 py-2.5 text-right">Total</th>
                  <th className="px-3 py-2.5 text-right">Paid</th>
                  <th className="px-3 py-2.5 text-right">Due</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.finalizedRows.map((r) => (
                  <tr key={r.billResultId}>
                    <td className="px-3 py-2.5 font-medium">{r.residentName}</td>
                    <td className="px-3 py-2.5">{r.meterName}</td>
                    <td className="px-3 py-2.5">{r.cycleName}</td>
                    <td className="px-3 py-2.5 text-right">{formatUnits(r.usageUnits, lang)}</td>
                    <td className="px-3 py-2.5 text-right">{formatBDT(r.energyCostPaisa, lang)}</td>
                    <td className="px-3 py-2.5 text-right">
                      {formatBDT(r.fixedChargePaisa + r.extraChargePaisa, lang)}
                    </td>
                    <td className="px-3 py-2.5 text-right">{formatBDT(r.emergencyCreditPaisa, lang)}</td>
                    <td className="px-3 py-2.5 text-right font-bold">
                      {formatBDT(r.totalPayablePaisa, lang)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-emerald-600">
                      {formatBDT(r.paidPaisa, lang)}
                    </td>
                    <td className="px-3 py-2.5 text-right">{formatBDT(r.outstandingPaisa, lang)}</td>
                    <td className="px-3 py-2.5">{r.paymentStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}
