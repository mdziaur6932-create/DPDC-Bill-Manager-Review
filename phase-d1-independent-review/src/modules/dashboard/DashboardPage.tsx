import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  RefreshCw,
  Zap,
  FolderLock,
  Star,
  Pin,
  Paperclip,
  Calendar,
  Activity,
  ArrowRight,
} from 'lucide-react';
import { db } from '@/database';
import { useCurrentUser } from '@/app/UserContext';
import { useI18n } from '@/i18n/I18nContext';
import { Alert, Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { formatBDT, formatDate, formatUnits } from '@/utils/format';
import {
  loadDashboardData,
  loadTenantDashboardData,
  type DashboardData,
  type DateFilterPreset,
  type TenantDashboardData,
} from './dashboardService';

const PIE_COLORS = ['#10b981', '#f59e0b', '#ef4444'];

export function DashboardPage() {
  const { userId, accountMode, tenantMemberships } = useCurrentUser();
  const { lang, t } = useI18n();

  const [preset, setPreset] = useState<DateFilterPreset>('all_time');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [tenantData, setTenantData] = useState<TenantDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (accountMode === 'tenant') {
        const res = await loadTenantDashboardData(db, userId, tenantMemberships);
        setTenantData(res);
        setData(null);
      } else {
        const res = await loadDashboardData(db, userId, preset, customStart, customEnd);
        setData(res);
        setTenantData(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [userId, accountMode, tenantMemberships, preset, customStart, customEnd]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (loading && !data && !tenantData) return <LoadingState label="Loading analytics..." />;
  if (error) return <ErrorState message={error} onRetry={refresh} />;

  if (accountMode === 'tenant') {
    if (!tenantData) return null;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Tenant Dashboard</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Read-only summary of your assigned property, meter readings, bills, and payments
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={refresh}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {!tenantData.hasActiveMembership ? (
          <Alert variant="warning">
            No active property membership is currently assigned to your Tenant account.
          </Alert>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Assigned Property
                </div>
                {tenantData.assignedProperties.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No assigned property synced yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {tenantData.assignedProperties.map((p) => (
                      <div key={p.id}>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</div>
                        {p.address && (
                          <div className="text-xs text-slate-500 dark:text-slate-400">{p.address}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Assigned Meter
                </div>
                {tenantData.assignedMeters.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No assigned meter synced yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {tenantData.assignedMeters.map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{m.name}</span>
                        <span className="text-xs text-slate-500">
                          {m.meter_number || m.meter_type}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card className="p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Your Consumption</div>
                <div className="mt-1 text-base font-bold">
                  {formatUnits(tenantData.totalConsumptionUnits, lang)} {t.common.units}
                </div>
              </Card>
              <Card className="p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Billed</div>
                <div className="mt-1 text-base font-bold text-indigo-600">
                  {formatBDT(tenantData.totalFinalizedPayablePaisa, lang)}
                </div>
              </Card>
              <Card className="p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Payments Made</div>
                <div className="mt-1 text-base font-bold text-emerald-600">
                  {formatBDT(tenantData.totalPaymentsReceivedPaisa, lang)}
                </div>
              </Card>
              <Card className="p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Outstanding Balance</div>
                <div className="mt-1 text-base font-bold text-rose-600">
                  {formatBDT(tenantData.outstandingBalancePaisa, lang)}
                </div>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Card>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Recent Readings</h2>
                  <Link to="/readings" className="text-xs text-sky-600 hover:underline">
                    View all
                  </Link>
                </div>
                {tenantData.recentReadings.length === 0 ? (
                  <p className="text-sm text-slate-500">No readings available.</p>
                ) : (
                  <div className="space-y-2 text-sm">
                    {tenantData.recentReadings.map((r) => (
                      <div key={r.id} className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                        <span className="text-xs text-slate-500">{formatDate(r.reading_date, lang)}</span>
                        <span className="font-medium">
                          {formatUnits(r.current_reading, lang)} {t.common.units}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Recent Bills</h2>
                  <Link to="/billing-cycles" className="text-xs text-sky-600 hover:underline">
                    View all
                  </Link>
                </div>
                {tenantData.recentBills.length === 0 ? (
                  <p className="text-sm text-slate-500">No finalized bills available.</p>
                ) : (
                  <div className="space-y-2 text-sm">
                    {tenantData.recentBills.map(({ bill, cycle }) => (
                      <div key={bill.id} className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                        <div>
                          <div className="font-medium">{cycle?.name ?? 'Billing Cycle'}</div>
                          <div className="text-xs text-slate-500">
                            {formatUnits(bill.usage_units, lang)} {t.common.units}
                          </div>
                        </div>
                        <span className="font-semibold text-indigo-600">
                          {formatBDT(bill.total_bill_paisa, lang)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Recent Payments</h2>
                  <Link to="/payments" className="text-xs text-sky-600 hover:underline">
                    View all
                  </Link>
                </div>
                {tenantData.recentPayments.length === 0 ? (
                  <p className="text-sm text-slate-500">No payments recorded.</p>
                ) : (
                  <div className="space-y-2 text-sm">
                    {tenantData.recentPayments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                        <div>
                          <div className="font-medium">{p.method}</div>
                          <div className="text-xs text-slate-500">{formatDate(p.payment_date, lang)}</div>
                        </div>
                        <span className="font-semibold text-emerald-600">
                          {formatBDT(p.amount_paisa, lang)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    );
  }

  if (!data) return null;

  const { kpis } = data;

  const kpiCards = [
    { label: t.dashboard.totalRecharge, value: formatBDT(kpis.totalRechargePaisa, lang), accent: 'text-sky-600' },
    { label: t.dashboard.mainConsumption, value: `${formatUnits(kpis.totalMainConsumptionUnits, lang)} ${t.common.units}`, accent: '' },
    { label: t.dashboard.finalizedEnergyCost, value: formatBDT(kpis.totalFinalizedEnergyCostPaisa, lang), accent: '' },
    { label: t.dashboard.finalizedAddCharges, value: formatBDT(kpis.totalFinalizedAdditionalChargesPaisa, lang), accent: '' },
    { label: t.dashboard.emergencyDeducted, value: formatBDT(kpis.totalEmergencyDeductedPaisa, lang), accent: 'text-amber-600' },
    { label: t.dashboard.finalizedPayable, value: formatBDT(kpis.totalFinalizedPayablePaisa, lang), accent: 'text-indigo-600' },
    { label: t.dashboard.paymentsReceived, value: formatBDT(kpis.totalPaymentsReceivedPaisa, lang), accent: 'text-emerald-600' },
    { label: t.dashboard.outstandingPayments, value: formatBDT(kpis.outstandingPaymentsPaisa, lang), accent: 'text-rose-600' },
    { label: t.dashboard.billingCycles, value: `${kpis.billingCyclesCount} (${kpis.finalizedCyclesCount})`, accent: '' },
    { label: t.dashboard.activeResidents, value: String(kpis.activeResidentsCount), accent: '' },
    { label: t.dashboard.activeMeters, value: String(kpis.activeMetersCount), accent: '' },
    { label: t.dashboard.activeSubmeters, value: String(kpis.activeSubmetersCount), accent: '' },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t.dashboard.title}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.dashboard.reportingPeriod}: <strong>{data.dateRange.label}</strong>
            {kpis.draftProvisionalPayablePaisa > 0 && (
              <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {t.dashboard.provisionalExcluded}: {formatBDT(kpis.draftProvisionalPayablePaisa, lang)}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateFilterPreset)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
            aria-label="Date filter"
          >
            <option value="current_cycle">{t.dashboard.currentCycle}</option>
            <option value="this_month">{t.dashboard.thisMonth}</option>
            <option value="previous_month">{t.dashboard.previousMonth}</option>
            <option value="this_year">{t.dashboard.thisYear}</option>
            <option value="previous_year">{t.dashboard.previousYear}</option>
            <option value="custom">{t.dashboard.customRange}</option>
            <option value="all_time">{t.dashboard.allTime}</option>
          </select>

          {preset === 'custom' && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </>
          )}

          <Button size="sm" variant="secondary" onClick={refresh}>
            <RefreshCw className="h-3.5 w-3.5" /> {t.common.refresh}
          </Button>
        </div>
      </div>

      {/* 12 KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((k) => (
          <Card key={k.label} className="p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className={`mt-1 text-lg font-bold ${k.accent}`}>{k.value}</div>
          </Card>
        ))}
      </div>

      {/* Warnings: Unassigned Submeters / Missing Readings */}
      {(data.unassignedSubmeters.length > 0 || data.metersMissingReadings.length > 0) && (
        <Alert variant="warning">
          <div className="space-y-1 text-xs">
            {data.unassignedSubmeters.length > 0 && (
              <div>
                <strong>{t.dashboard.unassignedSubmeters} ({data.unassignedSubmeters.length}):</strong>{' '}
                {data.unassignedSubmeters.map((m) => m.name).join(', ')}
              </div>
            )}
            {data.metersMissingReadings.length > 0 && (
              <div>
                <strong>{t.dashboard.missingReadings} ({data.metersMissingReadings.length}):</strong>{' '}
                {data.metersMissingReadings.map((m) => m.name).join(', ')}
              </div>
            )}
          </div>
        </Alert>
      )}

      {/* Charts Grid */}
      {data.monthlySeries.length === 0 ? (
        <EmptyState
          title={t.dashboard.noAnalyticsTitle}
          description={t.dashboard.noAnalyticsDesc}
          action={
            <Link to="/properties">
              <Button size="sm">
                <Zap className="h-4 w-4" /> {t.dashboard.getStarted}
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="mb-3 text-sm font-semibold">{t.dashboard.monthlyConsumptionChart}</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="month" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="mainUnits" name="Main Meter" fill="#0284c7" />
                  <Bar dataKey="submeterUnits" name="Submeters Total" fill="#10b981" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-semibold">{t.dashboard.monthlyFinancialChart}</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="month" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="rechargeTaka" name="Recharge (৳)" stroke="#0284c7" strokeWidth={2} />
                  <Line type="monotone" dataKey="energyCostTaka" name="Energy Cost (৳)" stroke="#f59e0b" strokeWidth={2} />
                  <Line type="monotone" dataKey="paymentsTaka" name="Payments (৳)" stroke="#10b981" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {data.residentSeries.length > 0 && (
            <Card>
              <h2 className="mb-3 text-sm font-semibold">{t.dashboard.residentBillsChart}</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.residentSeries}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="residentName" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="finalizedBillTaka" name="Finalized Bill (৳)" fill="#6366f1" />
                    <Bar dataKey="paidTaka" name="Paid (৳)" fill="#10b981" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          {data.paymentStatusDistribution.length > 0 && (
            <Card>
              <h2 className="mb-3 text-sm font-semibold">{t.dashboard.paymentStatusChart}</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.paymentStatusDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label
                    >
                      {data.paymentStatusDistribution.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Bottom Row: Independent PIM Widget + Recent Activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <FolderLock className="h-4 w-4 text-sky-600" /> {t.dashboard.pimVaultTitle}
            </h2>
            <Link to="/pim" className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline">
              {t.dashboard.openVault} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-4 gap-2 rounded-lg bg-slate-50 p-2.5 text-center text-xs dark:bg-slate-800/60">
            <div>
              <div className="font-bold">{data.pimSummary.totalActiveRecords}</div>
              <div className="text-slate-500">{t.dashboard.records}</div>
            </div>
            <div>
              <div className="flex items-center justify-center gap-1 font-bold">
                <Star className="h-3 w-3 text-amber-500" /> {data.pimSummary.favouritesCount}
              </div>
              <div className="text-slate-500">{t.dashboard.favourites}</div>
            </div>
            <div>
              <div className="flex items-center justify-center gap-1 font-bold">
                <Pin className="h-3 w-3 text-sky-500" /> {data.pimSummary.pinnedCount}
              </div>
              <div className="text-slate-500">{t.dashboard.pinned}</div>
            </div>
            <div>
              <div className="flex items-center justify-center gap-1 font-bold">
                <Paperclip className="h-3 w-3 text-emerald-500" /> {data.pimSummary.attachmentsCount}
              </div>
              <div className="text-slate-500">{t.dashboard.files}</div>
            </div>
          </div>

          {data.pimSummary.upcomingImportantDates.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase text-slate-400">
                {t.dashboard.upcomingDates}
              </div>
              {data.pimSummary.upcomingImportantDates.map((item) => (
                <Link
                  key={item.id}
                  to={`/pim/edit/${item.id}`}
                  className="flex items-center justify-between rounded px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <span className="truncate font-medium">{item.title}</span>
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Calendar className="h-3 w-3" /> {item.important_date}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Activity className="h-4 w-4 text-sky-600" /> {t.dashboard.recentActivity}
            </h2>
            <Link to="/audit-logs" className="text-xs font-medium text-sky-600 hover:underline">
              {t.nav.auditLogs}
            </Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="text-xs text-slate-500">{t.dashboard.noActivity}</p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {data.recentActivity.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5 text-xs dark:border-slate-800"
                >
                  <span className="font-medium">{log.action}</span>
                  <span className="text-[11px] text-slate-400">
                    {formatDate(log.created_at, lang)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
