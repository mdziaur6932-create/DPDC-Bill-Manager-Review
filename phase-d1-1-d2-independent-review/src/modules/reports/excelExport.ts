import * as XLSX from 'xlsx';
import type { FullReportData } from './reportService';

function createFormattedSheet(
  headers: string[],
  rows: Array<Array<string | number | null>>,
  options: { currencyCols?: number[]; sumCols?: number[]; colWidths?: number[] } = {}
): XLSX.WorkSheet {
  const aoa: Array<Array<string | number | null>> = [headers, ...rows];

  // Add safe SUM totals row if requested and rows exist
  if (options.sumCols && options.sumCols.length > 0 && rows.length > 0) {
    const totalRowIdx = rows.length + 2; // 1-indexed Excel row for totals
    const totals: Array<string | number | null> = headers.map((_, cIdx) => {
      if (cIdx === 0) return 'TOTAL';
      if (options.sumCols!.includes(cIdx)) {
        return null; // Placeholder replaced with formula below
      }
      return '';
    });
    aoa.push(totals);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    for (const cIdx of options.sumCols) {
      const colLetter = XLSX.utils.encode_col(cIdx);
      const cellRef = `${colLetter}${totalRowIdx}`;
      const numericSum = rows.reduce((acc, r) => {
        const val = r[cIdx];
        return acc + (typeof val === 'number' ? val : 0);
      }, 0);
      ws[cellRef] = {
        t: 'n',
        v: Math.round(numericSum * 100) / 100,
        f: `SUM(${colLetter}2:${colLetter}${rows.length + 1})`,
        z: options.currencyCols?.includes(cIdx) ? '#,##0.00' : '0.00',
      };
    }
    applySheetMetadata(ws, headers, rows.length, options);
    return ws;
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  applySheetMetadata(ws, headers, rows.length, options);
  return ws;
}

function applySheetMetadata(
  ws: XLSX.WorkSheet,
  headers: string[],
  rowCount: number,
  options: { currencyCols?: number[]; colWidths?: number[] }
): void {
  // Apply currency number format to numeric cells
  if (options.currencyCols) {
    for (let r = 2; r <= rowCount + 1; r++) {
      for (const c of options.currencyCols) {
        const ref = XLSX.utils.encode_cell({ r: r - 1, c });
        if (ws[ref] && typeof ws[ref].v === 'number') {
          ws[ref].z = '#,##0.00';
        }
      }
    }
  }

  ws['!cols'] = headers.map((h, i) => ({
    wch: options.colWidths?.[i] ?? Math.max(h.length + 4, 14),
  }));

  // Auto-filter on header row
  const lastCol = XLSX.utils.encode_col(Math.max(0, headers.length - 1));
  ws['!autofilter'] = { ref: `A1:${lastCol}${rowCount + 1}` };

  // Freeze header row
  (ws as unknown as Record<string, unknown>)['!views'] = [{ state: 'frozen', ySplit: 1 }];
}

export function buildMonthlyWorkbook(data: FullReportData): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const s = data.summary;

  // 1. Summary
  const summarySheet = createFormattedSheet(
    ['Metric', 'Amount (BDT) / Value'],
    [
      ['Reporting Period', data.periodLabel],
      ['Finalized Billing Cycles', s.finalizedCyclesCount],
      ...(data.isTenantScoped
        ? []
        : [
            ['Total Recharge (BDT)', s.rechargeTotalPaisa / 100],
            ['Emergency Deducted (BDT)', s.emergencyDeductedPaisa / 100],
          ]),
      ['Main Meter Usage (kWh)', s.mainUnits],
      ['Submeters Usage (kWh)', s.submeterUnits],
      ['Meter Difference (kWh)', s.meterDifferenceUnits],
      ['Finalized Energy Cost (BDT)', s.energyCostPaisa / 100],
      ['Finalized Fixed Charges (BDT)', s.fixedChargesPaisa / 100],
      ['Finalized Extra Charges (BDT)', s.extraChargesPaisa / 100],
      ['Finalized Emergency Allocated (BDT)', s.emergencyAllocatedPaisa / 100],
      ['Finalized Total Payable (BDT)', s.finalizedPayablePaisa / 100],
      ['Provisional Drafts (Excluded)', s.provisionalPayablePaisa / 100],
      ['Payments Received (BDT)', s.paymentsReceivedPaisa / 100],
      ['Outstanding Balance (BDT)', s.outstandingPaisa / 100],
    ],
    { currencyCols: [1], colWidths: [34, 22] }
  );
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  // 2. Billing Cycles (omit Owner-only Remaining Balance column for Tenants)
  const cyclesSheet = data.isTenantScoped
    ? createFormattedSheet(
        ['Cycle Name', 'Start Date', 'End Date', 'Reading Date', 'Status'],
        data.cycles.map((c) => [c.name, c.start_date, c.end_date, c.reading_date, c.status])
      )
    : createFormattedSheet(
        ['Cycle Name', 'Start Date', 'End Date', 'Reading Date', 'Status', 'Remaining Balance (BDT)'],
        data.cycles.map((c) => [
          c.name,
          c.start_date,
          c.end_date,
          c.reading_date,
          c.status,
          (c.remaining_balance_paisa ?? 0) / 100,
        ]),
        { currencyCols: [5], sumCols: [5] }
      );
  XLSX.utils.book_append_sheet(wb, cyclesSheet, 'Billing Cycles');

  // 3. Resident Details
  const residentSheet = createFormattedSheet(
    [
      'Resident',
      'Meter',
      'Cycle',
      'Units (kWh)',
      'Energy (BDT)',
      'Fixed (BDT)',
      'Extra (BDT)',
      'Emergency (BDT)',
      'Total Payable (BDT)',
      'Paid (BDT)',
      'Outstanding (BDT)',
      'Status',
    ],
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
    ]),
    {
      currencyCols: [4, 5, 6, 7, 8, 9, 10],
      sumCols: [3, 4, 5, 6, 7, 8, 9, 10],
    }
  );
  XLSX.utils.book_append_sheet(wb, residentSheet, 'Resident Details');

  // 4. Meter Readings
  const meterMap = new Map(data.meters.map((m) => [m.id, m.name]));
  const readingsSheet = createFormattedSheet(
    ['Date', 'Meter', 'Type', 'Previous', 'Current', 'Consumption (kWh)', 'Correction Reason'],
    data.readings.map((r) => [
      r.reading_date,
      meterMap.get(r.meter_id) ?? r.meter_id,
      r.reading_type,
      r.previous_reading,
      r.current_reading,
      r.consumption,
      r.correction_reason ?? '',
    ]),
    { sumCols: [5] }
  );
  XLSX.utils.book_append_sheet(wb, readingsSheet, 'Meter Readings');

  // 5 & 6. Owner-only Charge Breakdown & Recharge History
  if (!data.isTenantScoped) {
    const chargesSheet = createFormattedSheet(
      ['Charge Name', 'Category', 'Type', 'Allocation Method', 'Amount (BDT)', 'Notes'],
      data.charges.map((c) => [
        c.name,
        c.category,
        c.charge_type,
        c.allocation_method,
        c.amount_paisa / 100,
        c.notes,
      ]),
      { currencyCols: [4], sumCols: [4] }
    );
    XLSX.utils.book_append_sheet(wb, chargesSheet, 'Charge Breakdown');

    const rechargeSheet = createFormattedSheet(
      ['Date', 'Token / Ref', 'Amount (BDT)', 'Emergency Deduction (BDT)', 'Actual Credited (BDT)', 'Balance (BDT)'],
      data.recharges.map((r) => [
        r.recharge_date,
        r.token_number ?? '',
        r.amount_paisa / 100,
        r.emergency_deduction_paisa / 100,
        r.actual_credited_paisa / 100,
        r.current_balance_paisa / 100,
      ]),
      { currencyCols: [2, 3, 4, 5], sumCols: [2, 3, 4] }
    );
    XLSX.utils.book_append_sheet(wb, rechargeSheet, 'Recharge History');
  }

  // 7. Payment History
  const resMap = new Map(data.residents.map((r) => [r.id, r.name]));
  const paymentSheet = createFormattedSheet(
    ['Date', 'Resident', 'Method', 'Reference', 'Amount (BDT)', 'Notes'],
    data.payments.map((p) => [
      p.payment_date,
      p.resident_id ? resMap.get(p.resident_id) ?? '' : '',
      p.method,
      p.reference ?? '',
      p.amount_paisa / 100,
      p.notes,
    ]),
    { currencyCols: [4], sumCols: [4] }
  );
  XLSX.utils.book_append_sheet(wb, paymentSheet, 'Payment History');

  // 8. Owner-only Reconciliation
  if (!data.isTenantScoped) {
    const reconSheet = createFormattedSheet(
      [
        'Cycle Name',
        'Recharge (BDT)',
        'Remaining (BDT)',
        'Target Payable (BDT)',
        'Finalized Bills (BDT)',
        'Payments (BDT)',
        'Outstanding (BDT)',
        'Discrepancy (BDT)',
        'Reconciled',
      ],
      data.reconciliationRows.map((rc) => [
        rc.cycleName,
        rc.rechargePaisa / 100,
        rc.remainingBalancePaisa / 100,
        rc.targetPayablePaisa / 100,
        rc.finalizedBillsTotalPaisa / 100,
        rc.paymentsReceivedPaisa / 100,
        rc.outstandingPaisa / 100,
        rc.discrepancyPaisa / 100,
        rc.isReconciled ? 'YES' : 'NO',
      ]),
      { currencyCols: [1, 2, 3, 4, 5, 6, 7], sumCols: [1, 2, 3, 4, 5, 6, 7] }
    );
    XLSX.utils.book_append_sheet(wb, reconSheet, 'Reconciliation');
  }

  return wb;
}

export function buildYearlyWorkbook(data: FullReportData): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const s = data.summary;

  // 1. Annual Summary
  const annualSheet = createFormattedSheet(
    ['Annual Metric', 'Value'],
    [
      ['Year / Period', data.periodLabel],
      ...(data.isTenantScoped ? [] : [['Total Recharge (BDT)', s.rechargeTotalPaisa / 100]]),
      ['Main Meter Usage (kWh)', s.mainUnits],
      ['Submeter Usage (kWh)', s.submeterUnits],
      ['Finalized Energy Cost (BDT)', s.energyCostPaisa / 100],
      ['Finalized Additional Charges (BDT)', (s.fixedChargesPaisa + s.extraChargesPaisa) / 100],
      ['Finalized Payable (BDT)', s.finalizedPayablePaisa / 100],
      ['Payments Received (BDT)', s.paymentsReceivedPaisa / 100],
      ['Outstanding (BDT)', s.outstandingPaisa / 100],
      ...(data.previousYearSummary
        ? [
            [`Previous Year (${data.previousYearSummary.year}) Payable (BDT)`, data.previousYearSummary.finalizedPayablePaisa / 100],
            [`Previous Year (${data.previousYearSummary.year}) Main Units (kWh)`, data.previousYearSummary.mainUnits],
          ]
        : []),
    ],
    { currencyCols: [1], colWidths: [38, 22] }
  );
  XLSX.utils.book_append_sheet(wb, annualSheet, 'Annual Summary');

  // 2. Monthly Comparison
  const monthlySheet = data.isTenantScoped
    ? createFormattedSheet(
        [
          'Month',
          'Main Units',
          'Submeter Units',
          'Diff Units',
          'Energy Cost (BDT)',
          'Add. Charges (BDT)',
          'Finalized Payable (BDT)',
          'Payments (BDT)',
          'Outstanding (BDT)',
        ],
        data.monthlyComparison.map((m) => [
          m.month,
          m.mainUnits,
          m.submeterUnits,
          m.differenceUnits,
          m.energyCostPaisa / 100,
          m.additionalChargesPaisa / 100,
          m.finalizedPayablePaisa / 100,
          m.paymentsPaisa / 100,
          m.outstandingPaisa / 100,
        ]),
        { currencyCols: [4, 5, 6, 7, 8], sumCols: [1, 2, 3, 4, 5, 6, 7, 8] }
      )
    : createFormattedSheet(
        [
          'Month',
          'Main Units',
          'Submeter Units',
          'Diff Units',
          'Recharge (BDT)',
          'Energy Cost (BDT)',
          'Add. Charges (BDT)',
          'Finalized Payable (BDT)',
          'Payments (BDT)',
          'Outstanding (BDT)',
        ],
        data.monthlyComparison.map((m) => [
          m.month,
          m.mainUnits,
          m.submeterUnits,
          m.differenceUnits,
          m.rechargePaisa / 100,
          m.energyCostPaisa / 100,
          m.additionalChargesPaisa / 100,
          m.finalizedPayablePaisa / 100,
          m.paymentsPaisa / 100,
          m.outstandingPaisa / 100,
        ]),
        { currencyCols: [4, 5, 6, 7, 8, 9], sumCols: [1, 2, 3, 4, 5, 6, 7, 8, 9] }
      );
  XLSX.utils.book_append_sheet(wb, monthlySheet, 'Monthly Comparison');

  // 3. Resident-wise Summary
  const resAgg = new Map<string, { name: string; units: number; payable: number; paid: number; out: number }>();
  for (const r of data.finalizedRows) {
    const key = r.residentId ?? r.meterId;
    const cur = resAgg.get(key) ?? { name: r.residentName, units: 0, payable: 0, paid: 0, out: 0 };
    cur.units = (Math.round(cur.units * 100) + Math.round(r.usageUnits * 100)) / 100;
    cur.payable += r.totalPayablePaisa;
    cur.paid += r.paidPaisa;
    cur.out += r.outstandingPaisa;
    resAgg.set(key, cur);
  }
  const resSheet = createFormattedSheet(
    ['Resident', 'Annual Units (kWh)', 'Annual Payable (BDT)', 'Paid (BDT)', 'Outstanding (BDT)'],
    Array.from(resAgg.values()).map((v) => [
      v.name,
      v.units,
      v.payable / 100,
      v.paid / 100,
      v.out / 100,
    ]),
    { currencyCols: [2, 3, 4], sumCols: [1, 2, 3, 4] }
  );
  XLSX.utils.book_append_sheet(wb, resSheet, 'Resident-wise Summary');

  // 4. Meter-wise Summary
  const meterAgg = new Map<string, { name: string; type: string; units: number }>();
  const meterMeta = new Map(data.meters.map((m) => [m.id, m]));
  for (const r of data.readings) {
    const m = meterMeta.get(r.meter_id);
    const cur = meterAgg.get(r.meter_id) ?? {
      name: m?.name ?? r.meter_id,
      type: m?.meter_type ?? 'sub',
      units: 0,
    };
    cur.units = (Math.round(cur.units * 100) + Math.round(r.consumption * 100)) / 100;
    meterAgg.set(r.meter_id, cur);
  }
  const meterSheet = createFormattedSheet(
    ['Meter', 'Type', 'Annual Consumption (kWh)'],
    Array.from(meterAgg.values()).map((v) => [v.name, v.type, v.units]),
    { sumCols: [2] }
  );
  XLSX.utils.book_append_sheet(wb, meterSheet, 'Meter-wise Summary');

  // 5. Payment Summary
  const paySheet = createFormattedSheet(
    ['Date', 'Method', 'Reference', 'Amount (BDT)'],
    data.payments.map((p) => [p.payment_date, p.method, p.reference ?? '', p.amount_paisa / 100]),
    { currencyCols: [3], sumCols: [3] }
  );
  XLSX.utils.book_append_sheet(wb, paySheet, 'Payment Summary');

  // 6. Recharge Summary
  const recSheet = createFormattedSheet(
    ['Date', 'Token / Ref', 'Amount (BDT)', 'Emergency Deduction (BDT)', 'Actual Credited (BDT)'],
    data.recharges.map((r) => [
      r.recharge_date,
      r.token_number ?? '',
      r.amount_paisa / 100,
      r.emergency_deduction_paisa / 100,
      r.actual_credited_paisa / 100,
    ]),
    { currencyCols: [2, 3, 4], sumCols: [2, 3, 4] }
  );
  XLSX.utils.book_append_sheet(wb, recSheet, 'Recharge Summary');

  return wb;
}

export function downloadWorkbook(wb: XLSX.WorkBook, filename: string): void {
  XLSX.writeFile(wb, filename);
}
