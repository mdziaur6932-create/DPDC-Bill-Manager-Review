import type { FullReportData } from './reportService';
import { formatBDT, formatUnits, type Language } from '@/utils/format';

export type PdfReportKind =
  | 'monthly'
  | 'yearly'
  | 'resident'
  | 'meter'
  | 'recharge'
  | 'payment'
  | 'reconciliation';

export function buildReportPdfHtml(
  data: FullReportData,
  kind: PdfReportKind,
  lang: Language = 'en'
): string {
  const s = data.summary;
  const generatedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const propName =
    data.filters.propertyId
      ? data.properties.find((p) => p.id === data.filters.propertyId)?.name ?? 'Selected Property'
      : data.properties.map((p) => p.name).join(', ') || 'All Properties';

  const titles: Record<PdfReportKind, { en: string; bn: string }> = {
    monthly: { en: 'Monthly Electricity Billing Statement', bn: 'মাসিক বিদ্যুৎ বিল বিবরণী' },
    yearly: { en: 'Yearly Electricity Billing Report', bn: 'বাৎসরিক বিদ্যুৎ বিল রিপোর্ট' },
    resident: { en: 'Resident-wise Billing Statement', bn: 'বাসিন্দাভিত্তিক বিল বিবরণী' },
    meter: { en: 'Meter-wise Consumption Statement', bn: 'মিটারভিত্তিক ব্যবহার বিবরণী' },
    recharge: { en: 'Prepaid Recharge Statement', bn: 'প্রিপেইড রিচার্জ বিবরণী' },
    payment: { en: 'Payment Collection Statement', bn: 'পেমেন্ট আদায় বিবরণী' },
    reconciliation: { en: 'Financial Reconciliation Statement', bn: 'আর্থিক সমন্বয় বিবরণী' },
  };

  const title = lang === 'bn' ? titles[kind].bn : titles[kind].en;
  const appTitle =
    lang === 'bn' ? 'ডিপিডিসি বিদ্যুৎ বিল ব্যবস্থাপনা সিস্টেম' : 'DPDC Electricity Bill Management System';

  let tableHtml = '';
  if (kind === 'reconciliation' && !data.isTenantScoped) {
    tableHtml = `
      <table>
        <thead><tr>
          <th>Cycle</th><th>Recharge</th><th>Remaining</th><th>Target Payable</th>
          <th>Finalized Bills</th><th>Payments</th><th>Outstanding</th><th>Discrepancy</th><th>Status</th>
        </tr></thead>
        <tbody>
          ${data.reconciliationRows
            .map(
              (r) => `<tr>
                <td>${r.cycleName}</td>
                <td class="num">${formatBDT(r.rechargePaisa, lang)}</td>
                <td class="num">${formatBDT(r.remainingBalancePaisa, lang)}</td>
                <td class="num">${formatBDT(r.targetPayablePaisa, lang)}</td>
                <td class="num">${formatBDT(r.finalizedBillsTotalPaisa, lang)}</td>
                <td class="num">${formatBDT(r.paymentsReceivedPaisa, lang)}</td>
                <td class="num">${formatBDT(r.outstandingPaisa, lang)}</td>
                <td class="num">${formatBDT(r.discrepancyPaisa, lang)}</td>
                <td>${r.isReconciled ? 'RECONCILED' : 'MISMATCH'}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>`;
  } else if (kind === 'recharge' && !data.isTenantScoped) {
    tableHtml = `
      <table>
        <thead><tr><th>Date</th><th>Token / Ref</th><th>Amount</th><th>Emergency Ded.</th><th>Actual Credited</th></tr></thead>
        <tbody>
          ${data.recharges
            .map(
              (r) => `<tr>
                <td>${r.recharge_date}</td>
                <td>${r.token_number ?? '—'}</td>
                <td class="num">${formatBDT(r.amount_paisa, lang)}</td>
                <td class="num">${formatBDT(r.emergency_deduction_paisa, lang)}</td>
                <td class="num">${formatBDT(r.actual_credited_paisa, lang)}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>`;
  } else if (kind === 'payment') {
    const resMap = new Map(data.residents.map((r) => [r.id, r.name]));
    tableHtml = `
      <table>
        <thead><tr><th>Date</th><th>Resident</th><th>Method</th><th>Reference</th><th>Amount</th></tr></thead>
        <tbody>
          ${data.payments
            .map(
              (p) => `<tr>
                <td>${p.payment_date}</td>
                <td>${p.resident_id ? resMap.get(p.resident_id) ?? '—' : '—'}</td>
                <td>${p.method}</td>
                <td>${p.reference ?? '—'}</td>
                <td class="num">${formatBDT(p.amount_paisa, lang)}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>`;
  } else {
    tableHtml = `
      <table>
        <thead><tr>
          <th>Resident / বাসিন্দা</th><th>Meter</th><th>Cycle</th><th>Units</th>
          <th>Energy</th><th>Fixed</th><th>Extra</th><th>Emergency</th><th>Total</th><th>Paid</th><th>Due</th>
        </tr></thead>
        <tbody>
          ${data.finalizedRows
            .map(
              (r) => `<tr>
                <td>${r.residentName}</td>
                <td>${r.meterName}</td>
                <td>${r.cycleName}</td>
                <td class="num">${formatUnits(r.usageUnits, lang)}</td>
                <td class="num">${formatBDT(r.energyCostPaisa, lang)}</td>
                <td class="num">${formatBDT(r.fixedChargePaisa, lang)}</td>
                <td class="num">${formatBDT(r.extraChargePaisa, lang)}</td>
                <td class="num">${formatBDT(r.emergencyCreditPaisa, lang)}</td>
                <td class="num bold">${formatBDT(r.totalPayablePaisa, lang)}</td>
                <td class="num">${formatBDT(r.paidPaisa, lang)}</td>
                <td class="num">${formatBDT(r.outstandingPaisa, lang)}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>`;
  }

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    @font-face {
      font-family: 'Noto Sans Bengali';
      src: url('/fonts/NotoSansBengali.ttf') format('truetype');
      font-weight: 100 900;
      font-style: normal;
    }
    @page {
      size: A4 landscape;
      margin: 14mm;
      @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 9px; color: #64748b; }
    }
    body { font-family: 'Noto Sans Bengali', 'Inter', system-ui, sans-serif; color: #0f172a; margin: 20px; }
    .header { border-bottom: 2px solid #0284c7; padding-bottom: 10px; margin-bottom: 14px; }
    .app { font-size: 12px; font-weight: 700; color: #0284c7; text-transform: uppercase; }
    h1 { font-size: 18px; margin: 4px 0; }
    .meta { font-size: 11px; color: #475569; }
    .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; font-size: 11px; }
    .kpi strong { display: block; font-size: 13px; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; page-break-inside: auto; }
    tr { page-break-inside: avoid; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    .num { text-align: right; }
    .bold { font-weight: 700; }
    .footer { margin-top: 14px; font-size: 10px; color: #64748b; }
  </style>
</head>
<body>
  <div class="header">
    <div class="app">${appTitle}</div>
    <h1>${title}</h1>
    <div class="meta">Property: ${propName} • Period: ${data.periodLabel} • Generated: ${generatedAt}</div>
  </div>
  <div class="kpis">
    ${data.isTenantScoped ? '' : `<div class="kpi">Recharge<strong>${formatBDT(s.rechargeTotalPaisa, lang)}</strong></div>`}
    <div class="kpi">Main / Sub Units<strong>${formatUnits(s.mainUnits, lang)} / ${formatUnits(s.submeterUnits, lang)}</strong></div>
    <div class="kpi">Finalized Payable<strong>${formatBDT(s.finalizedPayablePaisa, lang)}</strong></div>
    <div class="kpi">Payments Received<strong>${formatBDT(s.paymentsReceivedPaisa, lang)}</strong></div>
    <div class="kpi">Outstanding<strong>${formatBDT(s.outstandingPaisa, lang)}</strong></div>
  </div>
  ${tableHtml}
  <div class="footer">
    Finalized bills are sourced from immutable locked billing snapshots. Provisional drafts (${formatBDT(s.provisionalPayablePaisa, lang)}) are excluded from finalized totals.
  </div>
</body>
</html>`;
}

export function printReportPdf(data: FullReportData, kind: PdfReportKind, lang: Language = 'en'): void {
  const html = buildReportPdfHtml(data, kind, lang);
  const win = window.open('', '_blank', 'width=1024,height=768');
  if (!win) return;
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 350);
}
