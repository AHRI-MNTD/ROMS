import prisma from "@roms/db";

export interface AnalyticsQueryOptions {
  project?: string;
  category?: string;
  days?: string | number;
  now?: Date;
}

export interface AnalyticsStockItemInput {
  id: string;
  sku: string;
  sourceCode: string | null;
  name: string;
  category: string | null;
  unit: string;
  quantity: number;
  minThreshold: number;
  checkInTotal: number;
  checkOutTotal: number;
  expiryDate: Date | null;
}

export interface AnalyticsMovementInput {
  id: string;
  requestBatchId: string | null;
  stockItemId: string;
  movementType: "CHECK_IN" | "CHECK_OUT";
  quantity: number;
  requestedQuantity: number;
  destination: string | null;
  recipient: string | null;
  requestedBy: string | null;
  projectFor: string | null;
  team: string | null;
  approver: string | null;
  status: "APPROVED" | "PENDING" | "REJECTED" | "PARTIAL";
  lotNumber: string | null;
  expiryDate: Date | null;
  unit: string | null;
  unitPrice: number | null;
  currency: string | null;
  totalPrice: number | null;
  remark: string | null;
  occurredAt: Date;
  createdAt: Date;
  stockItem?: {
    id: string;
    sku: string;
    sourceCode: string | null;
    name: string;
    category: string | null;
    unit: string;
    minThreshold: number;
    expiryDate: Date | null;
  } | null;
}

export interface AnalyticsLoanInput {
  id: string;
  loanCode: string;
  stockItemId: string;
  borrowerProject: string;
  lenderProject: string;
  requestedBy: string;
  requestedTo: string | null;
  requestedQuantity: number;
  approvedQuantity: number | null;
  returnedQuantity: number | null;
  status: string;
  dueDate: Date | null;
  createdAt: Date;
  stockItem?: {
    id: string;
    sku: string;
    sourceCode: string | null;
    name: string;
    unit: string;
    category: string | null;
    minThreshold: number;
    expiryDate: Date | null;
  } | null;
}

export function cleanApproverDisplay(raw?: string | null): string {
  if (!raw) return "Unassigned";
  const cleaned = raw.replace(/\[APPROVER_IDS:[^\]]+\]\s*/g, "").trim();
  return cleaned || "Unassigned";
}

/**
 * A request is disbursed when its most recent disbursement tag is a
 * "[DISBURSED ...]" / "[ISSUED ...]" tag (not a later "[DISBURSEMENT_REVERSED ...]").
 */
export function isDisbursedRemark(remark?: string | null): boolean {
  if (!remark) return false;
  const re = /\[(DISBURSED|ISSUED|DISBURSEMENT_REVERSED)\b/gi;
  let last: string | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(remark)) !== null) last = m[1].toUpperCase();
  return last === "DISBURSED" || last === "ISSUED";
}

export function parseDaysOption(daysParam?: string | number): { days: number | "all"; trendMonths: number } {
  if (typeof daysParam === "string" && daysParam.trim().toLowerCase() === "all") {
    return { days: "all", trendMonths: 12 };
  }
  const parsed = Number(daysParam);
  if (parsed === 30) return { days: 30, trendMonths: 3 };
  if (parsed === 90) return { days: 90, trendMonths: 3 };
  if (parsed === 365) return { days: 365, trendMonths: 12 };
  return { days: 180, trendMonths: 6 };
}

function normalizeProjectName(projectFor?: string | null, destination?: string | null): string {
  const raw = (projectFor || destination || "").trim();
  return raw || "General Stock";
}

function calcBalancePercent(quantity: number, checkInBase: number, checkOutTotal: number): number {
  if (quantity <= 0) return 0;
  const effectiveIn = checkInBase > 0 ? checkInBase : quantity + checkOutTotal;
  if (effectiveIn > 0) return (quantity / effectiveIn) * 100;
  return 100;
}

function getMovementPrice(m: AnalyticsMovementInput): { amount: number; currency: string } | null {
  const qty = Number(m.quantity ?? 0);
  const total = m.totalPrice != null && Number(m.totalPrice) > 0
    ? Number(m.totalPrice)
    : m.unitPrice != null && Number(m.unitPrice) > 0
      ? Number(m.unitPrice) * qty
      : 0;
  if (total <= 0) return null;
  const currency = (m.currency || "ETB").trim().toUpperCase();
  return { amount: total, currency };
}

export function buildInventoryAnalyticsPayload(input: {
  stockItems: AnalyticsStockItemInput[];
  movements: AnalyticsMovementInput[];
  loans: AnalyticsLoanInput[];
  masterProjects?: string[];
  projectFilter?: string;
  categoryFilter?: string;
  daysOption?: string | number;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const projectFilterRaw = (input.projectFilter ?? "ALL").trim();
  const isProjectFiltered = Boolean(
    projectFilterRaw &&
      projectFilterRaw.toUpperCase() !== "ALL" &&
      projectFilterRaw.toLowerCase() !== "overall"
  );
  const categoryFilterRaw = (input.categoryFilter ?? "ALL").trim();
  const isCategoryFiltered = Boolean(
    categoryFilterRaw && categoryFilterRaw.toUpperCase() !== "ALL"
  );

  const { days, trendMonths } = parseDaysOption(input.daysOption);
  const periodStart =
    days === "all"
      ? null
      : new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const thirtyDaysAhead = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const sixtyDaysAhead = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
  const ninetyDaysAhead = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  const stockById = new Map(input.stockItems.map((item) => [item.id, item]));

  // Available filter options across full dataset
  const categorySet = new Set<string>();
  input.stockItems.forEach((s) => {
    const c = (s.category || "").trim();
    if (c) categorySet.add(c);
  });

  const projectSet = new Set<string>(input.masterProjects ?? []);
  input.movements.forEach((m) => {
    const p = normalizeProjectName(m.projectFor, m.destination);
    if (p && p !== "General Stock") projectSet.add(p);
  });
  input.loans.forEach((l) => {
    if (l.borrowerProject) projectSet.add(l.borrowerProject);
    if (l.lenderProject) projectSet.add(l.lenderProject);
  });

  // Category-filtered stock items & movements
  const categoryFilteredStockItems = isCategoryFiltered
    ? input.stockItems.filter(
        (s) => (s.category || "Unclassified").trim().toLowerCase() === categoryFilterRaw.toLowerCase()
      )
    : input.stockItems;

  const categoryStockIds = new Set(categoryFilteredStockItems.map((s) => s.id));

  const categoryFilteredMovements = isCategoryFiltered
    ? input.movements.filter((m) => {
        const cat = (m.stockItem?.category || stockById.get(m.stockItemId)?.category || "Unclassified").trim();
        return cat.toLowerCase() === categoryFilterRaw.toLowerCase() || categoryStockIds.has(m.stockItemId);
      })
    : input.movements;

  const categoryFilteredLoans = isCategoryFiltered
    ? input.loans.filter((l) => {
        const cat = (l.stockItem?.category || stockById.get(l.stockItemId)?.category || "Unclassified").trim();
        return cat.toLowerCase() === categoryFilterRaw.toLowerCase() || categoryStockIds.has(l.stockItemId);
      })
    : input.loans;

  // Scope movements & loans by project if requested
  const scopedMovements = isProjectFiltered
    ? categoryFilteredMovements.filter(
        (m) => normalizeProjectName(m.projectFor, m.destination).toLowerCase() === projectFilterRaw.toLowerCase()
      )
    : categoryFilteredMovements;

  const scopedLoans = isProjectFiltered
    ? categoryFilteredLoans.filter(
        (l) =>
          l.borrowerProject.toLowerCase() === projectFilterRaw.toLowerCase() ||
          l.lenderProject.toLowerCase() === projectFilterRaw.toLowerCase()
      )
    : categoryFilteredLoans;

  // Movements within the selected time window
  const periodMovements = periodStart
    ? scopedMovements.filter((m) => new Date(m.occurredAt) >= periodStart)
    : scopedMovements;

  // Determine effective period length in days for burn rate / days-of-cover
  let effectiveDays = typeof days === "number" ? days : 180;
  if (days === "all" && scopedMovements.length > 0) {
    const earliestMs = scopedMovements.reduce(
      (min, m) => Math.min(min, new Date(m.occurredAt).getTime()),
      now.getTime()
    );
    effectiveDays = Math.max(30, Math.ceil((now.getTime() - earliestMs) / (24 * 60 * 60 * 1000)));
  }

  // Compute period burn per stock item
  const periodCheckOutByItem = new Map<string, number>();
  const periodCheckInByItem = new Map<string, number>();
  const lastMovementByItem = new Map<string, Date>();

  for (const m of scopedMovements) {
    const prevDate = lastMovementByItem.get(m.stockItemId);
    const curDate = new Date(m.occurredAt);
    if (!prevDate || curDate > prevDate) {
      lastMovementByItem.set(m.stockItemId, curDate);
    }
  }

  for (const m of periodMovements) {
    if (m.movementType === "CHECK_IN" && m.status === "APPROVED") {
      periodCheckInByItem.set(m.stockItemId, (periodCheckInByItem.get(m.stockItemId) ?? 0) + Number(m.quantity || 0));
    } else if (m.movementType === "CHECK_OUT" && (m.status === "APPROVED" || m.status === "PARTIAL")) {
      periodCheckOutByItem.set(m.stockItemId, (periodCheckOutByItem.get(m.stockItemId) ?? 0) + Number(m.quantity || 0));
    }
  }

  // Build normalized working item list (either project-reconstructed or global catalog)
  interface WorkingItem {
    id: string;
    sku: string;
    sourceCode: string | null;
    name: string;
    category: string;
    unit: string;
    minThreshold: number;
    expiryDate: Date | null;
    checkInTotal: number;
    checkOutTotal: number;
    lentTotal: number;
    borrowedTotal: number;
    quantity: number;
    periodCheckIn: number;
    periodCheckOut: number;
    balancePercent: number;
    daysOfCover: number | null;
    lastMovementAt: string | null;
  }

  let workingItems: WorkingItem[] = [];

  if (isProjectFiltered) {
    const projItemMap = new Map<string, {
      id: string;
      sku: string;
      sourceCode: string | null;
      name: string;
      category: string;
      unit: string;
      minThreshold: number;
      expiryDate: Date | null;
      checkInTotal: number;
      checkOutTotal: number;
      lentTotal: number;
      borrowedTotal: number;
    }>();

    for (const m of scopedMovements) {
      const ref = m.stockItem || stockById.get(m.stockItemId);
      if (!ref) continue;
      const existing = projItemMap.get(m.stockItemId) || {
        id: ref.id,
        sku: ref.sku,
        sourceCode: ref.sourceCode ?? null,
        name: ref.name,
        category: (ref.category || "General").trim() || "General",
        unit: ref.unit || "units",
        minThreshold: ref.minThreshold || 5,
        expiryDate: ref.expiryDate ?? null,
        checkInTotal: 0,
        checkOutTotal: 0,
        lentTotal: 0,
        borrowedTotal: 0,
      };

      if (m.movementType === "CHECK_IN" && m.status === "APPROVED") {
        existing.checkInTotal += Number(m.quantity || 0);
        if (m.expiryDate && (!existing.expiryDate || m.expiryDate < existing.expiryDate)) {
          existing.expiryDate = m.expiryDate;
        }
      } else if (m.movementType === "CHECK_OUT" && (m.status === "APPROVED" || m.status === "PARTIAL")) {
        existing.checkOutTotal += Number(m.quantity || 0);
      }
      projItemMap.set(m.stockItemId, existing);
    }

    for (const l of scopedLoans) {
      if (l.status !== "APPROVED") continue;
      const outstanding = Math.max(0, Number(l.approvedQuantity ?? l.requestedQuantity ?? 0) - Number(l.returnedQuantity ?? 0));
      if (outstanding <= 0) continue;

      if (l.lenderProject.toLowerCase() === projectFilterRaw.toLowerCase()) {
        const entry = projItemMap.get(l.stockItemId);
        if (entry) entry.lentTotal += outstanding;
      }
      if (l.borrowerProject.toLowerCase() === projectFilterRaw.toLowerCase()) {
        let entry = projItemMap.get(l.stockItemId);
        if (!entry) {
          const ref = l.stockItem || stockById.get(l.stockItemId);
          if (ref) {
            entry = {
              id: ref.id,
              sku: ref.sku,
              sourceCode: ref.sourceCode ?? null,
              name: ref.name,
              category: (ref.category || "General").trim() || "General",
              unit: ref.unit || "units",
              minThreshold: ref.minThreshold || 5,
              expiryDate: ref.expiryDate ?? null,
              checkInTotal: 0,
              checkOutTotal: 0,
              lentTotal: 0,
              borrowedTotal: 0,
            };
            projItemMap.set(l.stockItemId, entry);
          }
        }
        if (entry) entry.borrowedTotal += outstanding;
      }
    }

    workingItems = Array.from(projItemMap.values()).map((item) => {
      const quantity = Math.max(0, item.checkInTotal - item.checkOutTotal - item.lentTotal + item.borrowedTotal);
      const periodOut = periodCheckOutByItem.get(item.id) ?? 0;
      const periodIn = periodCheckInByItem.get(item.id) ?? 0;
      const dailyBurn = periodOut / effectiveDays;
      const daysOfCover = dailyBurn > 0 ? Math.round(quantity / dailyBurn) : null;
      const pct = calcBalancePercent(quantity, item.checkInTotal + item.borrowedTotal, item.checkOutTotal);
      const lastDate = lastMovementByItem.get(item.id);
      return {
        ...item,
        quantity,
        periodCheckIn: periodIn,
        periodCheckOut: periodOut,
        balancePercent: pct,
        daysOfCover,
        lastMovementAt: lastDate ? lastDate.toISOString() : null,
      };
    });
  } else {
    workingItems = categoryFilteredStockItems.map((row) => {
      const quantity = Number(row.quantity ?? 0);
      const checkInTotal = Number(row.checkInTotal ?? 0);
      const checkOutTotal = Number(row.checkOutTotal ?? 0);
      const periodOut = periodCheckOutByItem.get(row.id) ?? 0;
      const periodIn = periodCheckInByItem.get(row.id) ?? 0;
      const dailyBurn = periodOut / effectiveDays;
      const daysOfCover = dailyBurn > 0 ? Math.round(quantity / dailyBurn) : null;
      const pct = calcBalancePercent(quantity, checkInTotal, checkOutTotal);
      const lastDate = lastMovementByItem.get(row.id);
      return {
        id: row.id,
        sku: row.sku,
        sourceCode: row.sourceCode ?? null,
        name: row.name,
        category: (row.category || "Unclassified").trim() || "Unclassified",
        unit: row.unit || "units",
        minThreshold: Number(row.minThreshold ?? 0),
        expiryDate: row.expiryDate ?? null,
        checkInTotal,
        checkOutTotal,
        lentTotal: 0,
        borrowedTotal: 0,
        quantity,
        periodCheckIn: periodIn,
        periodCheckOut: periodOut,
        balancePercent: pct,
        daysOfCover,
        lastMovementAt: lastDate ? lastDate.toISOString() : null,
      };
    });
  }

  // Classify stock health
  let outOfStockItems = 0;
  let lowStockItems = 0;
  let moderateItems = 0;
  let healthyItems = 0;

  for (const item of workingItems) {
    if (item.quantity <= 0) {
      outOfStockItems += 1;
    } else if (item.quantity <= item.minThreshold || item.balancePercent < 50) {
      lowStockItems += 1;
    } else if (item.balancePercent < 75) {
      moderateItems += 1;
    } else {
      healthyItems += 1;
    }
  }
  const atRiskItems = outOfStockItems + lowStockItems;

  const totalItems = workingItems.length;
  const totalQuantity = workingItems.reduce((sum, r) => sum + r.quantity, 0);
  const totalCheckIn = workingItems.reduce((sum, r) => sum + r.checkInTotal, 0);
  const totalCheckOut = workingItems.reduce((sum, r) => sum + r.checkOutTotal, 0);

  const periodCheckIn = periodMovements
    .filter((m) => m.movementType === "CHECK_IN" && m.status === "APPROVED")
    .reduce((sum, m) => sum + Number(m.quantity || 0), 0);
  const periodCheckOut = periodMovements
    .filter((m) => m.movementType === "CHECK_OUT" && (m.status === "APPROVED" || m.status === "PARTIAL"))
    .reduce((sum, m) => sum + Number(m.quantity || 0), 0);
  const netPeriodFlow = periodCheckIn - periodCheckOut;
  const avgDailyCheckOut = Number((periodCheckOut / effectiveDays).toFixed(1));

  // Expiry breakdown
  const expiredItemsList = workingItems
    .filter((r) => r.expiryDate && new Date(r.expiryDate) < now && r.quantity > 0)
    .sort((a, b) => new Date(a.expiryDate!).getTime() - new Date(b.expiryDate!).getTime())
    .map((r) => {
      const daysUntilExpiry = Math.ceil((new Date(r.expiryDate!).getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      return {
        ...r,
        daysUntilExpiry,
        expiryWindow: "EXPIRED" as const,
      };
    });

  const expiringSoonList = workingItems
    .filter((r) => r.expiryDate && new Date(r.expiryDate) >= now && new Date(r.expiryDate) <= ninetyDaysAhead && r.quantity > 0)
    .sort((a, b) => new Date(a.expiryDate!).getTime() - new Date(b.expiryDate!).getTime())
    .map((r) => {
      const exp = new Date(r.expiryDate!);
      const daysUntilExpiry = Math.max(0, Math.ceil((exp.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
      const expiryWindow =
        exp <= thirtyDaysAhead ? ("0-30d" as const) : exp <= sixtyDaysAhead ? ("31-60d" as const) : ("61-90d" as const);
      return {
        ...r,
        daysUntilExpiry,
        expiryWindow,
      };
    });

  const expiring30Days = expiringSoonList.filter((i) => i.expiryWindow === "0-30d").length;
  const expiring60Days = expiringSoonList.filter((i) => i.expiryWindow === "0-30d" || i.expiryWindow === "31-60d").length;
  const expiring90Days = expiringSoonList.length;

  // Spend aggregation (within selected period)
  const spendMap = new Map<string, { currency: string; amount: number; pricedMovements: number; totalCheckIns: number }>();
  const periodCheckInMovements = periodMovements.filter((m) => m.movementType === "CHECK_IN" && m.status === "APPROVED");
  const spendByCategory = new Map<string, number>();

  for (const m of periodCheckInMovements) {
    const priced = getMovementPrice(m);
    const curCode = priced ? priced.currency : "ETB";
    const entry = spendMap.get(curCode) ?? { currency: curCode, amount: 0, pricedMovements: 0, totalCheckIns: 0 };
    entry.totalCheckIns += 1;
    if (priced) {
      entry.amount += priced.amount;
      entry.pricedMovements += 1;
      const cat = (m.stockItem?.category || stockById.get(m.stockItemId)?.category || "Unclassified").trim() || "Unclassified";
      spendByCategory.set(cat, (spendByCategory.get(cat) ?? 0) + priced.amount);
    }
    spendMap.set(curCode, entry);
  }
  const spendByCurrency = Array.from(spendMap.values()).filter((s) => s.amount > 0);

  // Category breakdown
  const categoryMap = new Map<string, {
    category: string;
    count: number;
    quantity: number;
    checkIn: number;
    checkOut: number;
    atRiskCount: number;
    outOfStockCount: number;
    expiringCount: number;
    spendAmount: number;
  }>();

  for (const row of workingItems) {
    const category = row.category || "Unclassified";
    const current = categoryMap.get(category) ?? {
      category,
      count: 0,
      quantity: 0,
      checkIn: 0,
      checkOut: 0,
      atRiskCount: 0,
      outOfStockCount: 0,
      expiringCount: 0,
      spendAmount: spendByCategory.get(category) ?? 0,
    };
    current.count += 1;
    current.quantity += row.quantity;
    current.checkIn += row.checkInTotal;
    current.checkOut += row.checkOutTotal;
    if (row.quantity <= 0) {
      current.outOfStockCount += 1;
      current.atRiskCount += 1;
    } else if (row.quantity <= row.minThreshold || row.balancePercent < 50) {
      current.atRiskCount += 1;
    }
    if (row.expiryDate && new Date(row.expiryDate) <= ninetyDaysAhead && row.quantity > 0) {
      current.expiringCount += 1;
    }
    categoryMap.set(category, current);
  }

  const categoryBreakdown = [...categoryMap.values()].sort((a, b) => b.quantity - a.quantity);

  // Top demand & critical items
  const topDemandItems = [...workingItems]
    .sort((a, b) => (b.periodCheckOut - a.periodCheckOut) || (b.checkOutTotal - a.checkOutTotal))
    .slice(0, 12);

  const criticalItems = [...workingItems]
    .filter((r) => r.quantity <= r.minThreshold || r.balancePercent < 50)
    .sort((a, b) => a.quantity - b.quantity || b.periodCheckOut - a.periodCheckOut || b.checkOutTotal - a.checkOutTotal)
    .slice(0, 25)
    .map((r) => {
      const deficit = Math.max(0, r.minThreshold - r.quantity);
      const severity =
        r.quantity <= 0
          ? ("OUT_OF_STOCK" as const)
          : r.quantity <= Math.max(1, Math.floor(r.minThreshold / 2))
            ? ("CRITICAL" as const)
            : ("LOW" as const);
      return {
        ...r,
        deficit,
        severity,
      };
    });

  // Monthly Trends (dynamic 3 / 6 / 12 months) + Historical Stock Risk Reconstruction
  const months: Array<{
    key: string;
    label: string;
    checkIn: number;
    checkOut: number;
    netFlow: number;
    stockRisk: number;
    requestsCount: number;
    spend: number;
  }> = [];

  for (let offset = trendMonths - 1; offset >= 0; offset -= 1) {
    const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const key = `${monthDate.getUTCFullYear()}-${String(monthDate.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = monthDate.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
    months.push({ key, label, checkIn: 0, checkOut: 0, netFlow: 0, stockRisk: 0, requestsCount: 0, spend: 0 });
  }

  const monthByKey = new Map(months.map((m) => [m.key, m]));
  const batchSeenByMonth = new Map<string, Set<string>>();

  for (const m of scopedMovements) {
    const occurredAt = new Date(m.occurredAt);
    const key = `${occurredAt.getUTCFullYear()}-${String(occurredAt.getUTCMonth() + 1).padStart(2, "0")}`;
    const bucket = monthByKey.get(key);
    if (!bucket) continue;

    if (m.movementType === "CHECK_OUT" && m.requestBatchId) {
      let seen = batchSeenByMonth.get(key);
      if (!seen) {
        seen = new Set();
        batchSeenByMonth.set(key, seen);
      }
      if (!seen.has(m.requestBatchId)) {
        seen.add(m.requestBatchId);
        bucket.requestsCount += 1;
      }
    }

    if (m.movementType === "CHECK_IN" && m.status === "APPROVED") {
      bucket.checkIn += Number(m.quantity ?? 0);
      const priced = getMovementPrice(m);
      if (priced) bucket.spend += priced.amount;
    } else if (m.movementType === "CHECK_OUT" && (m.status === "APPROVED" || m.status === "PARTIAL")) {
      bucket.checkOut += Number(m.quantity ?? 0);
    }
  }

  months.forEach((month) => {
    month.netFlow = month.checkIn - month.checkOut;
    const [year, monthIndex] = month.key.split("-").map((v) => Number(v));
    const cutoff = new Date(Date.UTC(year, monthIndex, 0, 23, 59, 59, 999));

    const itemState = new Map<string, { quantity: number; threshold: number }>();
    workingItems.forEach((row) => {
      itemState.set(row.id, {
        quantity: Number(row.quantity ?? 0),
        threshold: Number(row.minThreshold ?? 0),
      });
    });

    scopedMovements.forEach((movement) => {
      if (movement.movementType === "CHECK_IN" && movement.status !== "APPROVED") return;
      if (movement.movementType === "CHECK_OUT" && movement.status !== "APPROVED" && movement.status !== "PARTIAL") return;
      if (new Date(movement.occurredAt) <= cutoff) return;
      const current = itemState.get(movement.stockItemId);
      if (!current) return;
      const delta =
        movement.movementType === "CHECK_IN"
          ? Number(movement.quantity ?? 0)
          : -Number(movement.quantity ?? 0);
      current.quantity -= delta;
    });

    month.stockRisk = [...itemState.values()].filter((item) => item.quantity <= item.threshold).length;
  });

  // Pending Requisitions & Disbursement Pipeline
  const pipelineBatchMap = new Map<string, {
    requestBatchId: string;
    projectFor: string;
    requestedBy: string;
    approver: string;
    status: string;
    itemCount: number;
    totalQty: number;
    createdAt: Date;
    isAwaitingDisbursement: boolean;
    itemsPreview: string[];
  }>();

  for (const m of scopedMovements) {
    if (m.movementType !== "CHECK_OUT" || !m.requestBatchId) continue;
    const isPending = m.status === "PENDING";
    const isAwaitingDisburse = (m.status === "APPROVED" || m.status === "PARTIAL") && !isDisbursedRemark(m.remark);
    if (!isPending && !isAwaitingDisburse) continue;

    const existing = pipelineBatchMap.get(m.requestBatchId) ?? {
      requestBatchId: m.requestBatchId,
      projectFor: normalizeProjectName(m.projectFor, m.destination),
      requestedBy: m.requestedBy || m.recipient || "Unknown Staff",
      approver: cleanApproverDisplay(m.approver),
      status: isPending ? "PENDING" : "AWAITING_DISBURSEMENT",
      itemCount: 0,
      totalQty: 0,
      createdAt: new Date(m.createdAt || m.occurredAt),
      isAwaitingDisbursement: isAwaitingDisburse,
      itemsPreview: [],
    };
    existing.itemCount += 1;
    existing.totalQty += Number(isPending ? (m.requestedQuantity || m.quantity || 0) : (m.quantity || 0));
    const itemName = m.stockItem?.name || stockById.get(m.stockItemId)?.name || "Item";
    if (existing.itemsPreview.length < 3 && !existing.itemsPreview.includes(itemName)) {
      existing.itemsPreview.push(itemName);
    }
    pipelineBatchMap.set(m.requestBatchId, existing);
  }

  const pendingPipelineAll = Array.from(pipelineBatchMap.values())
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((b) => ({
      ...b,
      createdAt: b.createdAt.toISOString(),
      ageDays: Math.max(0, Math.floor((now.getTime() - b.createdAt.getTime()) / (24 * 60 * 60 * 1000))),
    }));

  const pendingRequestsCount = pendingPipelineAll.filter((p) => p.status === "PENDING").length;
  const pendingUnitsRequested = pendingPipelineAll
    .filter((p) => p.status === "PENDING")
    .reduce((sum, p) => sum + p.totalQty, 0);
  const approvedAwaitingDisbursement = pendingPipelineAll.filter((p) => p.status === "AWAITING_DISBURSEMENT").length;

  // Inter-Project Loan Overview
  const loanItems = scopedLoans.map((l) => {
    const approvedQty = l.approvedQuantity ?? l.requestedQuantity;
    const returnedQty = Number(l.returnedQuantity ?? 0);
    const outstandingQuantity = l.status === "APPROVED" ? Math.max(0, approvedQty - returnedQty) : 0;
    const isOverdue = Boolean(l.status === "APPROVED" && l.dueDate && new Date(l.dueDate) < now && outstandingQuantity > 0);
    const ref = l.stockItem || stockById.get(l.stockItemId);
    return {
      id: l.id,
      loanCode: l.loanCode,
      itemName: ref?.name || "Unknown item",
      itemSku: ref?.sku || "—",
      unit: ref?.unit || "units",
      borrowerProject: l.borrowerProject,
      lenderProject: l.lenderProject,
      requestedBy: l.requestedBy,
      requestedQuantity: l.requestedQuantity,
      approvedQuantity: l.approvedQuantity,
      returnedQuantity: returnedQty,
      outstandingQuantity,
      status: l.status,
      dueDate: l.dueDate ? new Date(l.dueDate).toISOString() : null,
      isOverdue,
      createdAt: new Date(l.createdAt).toISOString(),
    };
  });

  const activeLoansCount = loanItems.filter((l) => l.status === "APPROVED").length;
  const pendingLoansCount = loanItems.filter((l) => l.status === "PENDING").length;
  const overdueLoansCount = loanItems.filter((l) => l.isOverdue).length;
  const activeLoanedUnits = loanItems.reduce((sum, l) => sum + l.outstandingQuantity, 0);

  const loanOverview = {
    pendingCount: pendingLoansCount,
    approvedCount: activeLoansCount,
    returnedCount: loanItems.filter((l) => l.status === "RETURNED").length,
    rejectedCount: loanItems.filter((l) => l.status === "REJECTED").length,
    overdueCount: overdueLoansCount,
    totalActiveUnits: activeLoanedUnits,
    loans: loanItems.slice(0, 25),
  };

  // Cross-Project Matrix (computed across all projects with category & time filters applied)
  const projAggMap = new Map<string, {
    project: string;
    itemIds: Set<string>;
    itemNetMap: Map<string, number>;
    totalCheckIn: number;
    totalCheckOut: number;
    periodCheckIn: number;
    periodCheckOut: number;
    loanedIn: number;
    loanedOut: number;
    pendingBatchIds: Set<string>;
    activeLoans: number;
    overdueLoans: number;
    lastActivityAt: Date | null;
    spendTotal: number;
    currency: string | null;
  }>();

  const ensureProjectAgg = (projName: string) => {
    let entry = projAggMap.get(projName);
    if (!entry) {
      entry = {
        project: projName,
        itemIds: new Set(),
        itemNetMap: new Map(),
        totalCheckIn: 0,
        totalCheckOut: 0,
        periodCheckIn: 0,
        periodCheckOut: 0,
        loanedIn: 0,
        loanedOut: 0,
        pendingBatchIds: new Set(),
        activeLoans: 0,
        overdueLoans: 0,
        lastActivityAt: null,
        spendTotal: 0,
        currency: null,
      };
      projAggMap.set(projName, entry);
    }
    return entry;
  };

  for (const m of categoryFilteredMovements) {
    const proj = normalizeProjectName(m.projectFor, m.destination);
    const agg = ensureProjectAgg(proj);
    agg.itemIds.add(m.stockItemId);

    const occ = new Date(m.occurredAt);
    if (!agg.lastActivityAt || occ > agg.lastActivityAt) {
      agg.lastActivityAt = occ;
    }

    const inPeriod = !periodStart || occ >= periodStart;
    const qty = Number(m.quantity || 0);

    if (m.movementType === "CHECK_IN" && m.status === "APPROVED") {
      agg.totalCheckIn += qty;
      agg.itemNetMap.set(m.stockItemId, (agg.itemNetMap.get(m.stockItemId) ?? 0) + qty);
      if (inPeriod) {
        agg.periodCheckIn += qty;
        const priced = getMovementPrice(m);
        if (priced) {
          agg.spendTotal += priced.amount;
          agg.currency = agg.currency || priced.currency;
        }
      }
    } else if (m.movementType === "CHECK_OUT") {
      if (m.status === "APPROVED" || m.status === "PARTIAL") {
        agg.totalCheckOut += qty;
        agg.itemNetMap.set(m.stockItemId, (agg.itemNetMap.get(m.stockItemId) ?? 0) - qty);
        if (inPeriod) agg.periodCheckOut += qty;
      } else if (m.status === "PENDING" && m.requestBatchId) {
        agg.pendingBatchIds.add(m.requestBatchId);
      }
    }
  }

  for (const l of categoryFilteredLoans) {
    if (l.status !== "APPROVED") continue;
    const outstanding = Math.max(0, Number(l.approvedQuantity ?? l.requestedQuantity ?? 0) - Number(l.returnedQuantity ?? 0));
    if (outstanding <= 0) continue;
    const isOverdue = Boolean(l.dueDate && new Date(l.dueDate) < now);

    const lenderAgg = ensureProjectAgg(l.lenderProject);
    lenderAgg.loanedOut += outstanding;
    lenderAgg.activeLoans += 1;
    if (isOverdue) lenderAgg.overdueLoans += 1;
    lenderAgg.itemIds.add(l.stockItemId);
    lenderAgg.itemNetMap.set(l.stockItemId, (lenderAgg.itemNetMap.get(l.stockItemId) ?? 0) - outstanding);

    const borrowerAgg = ensureProjectAgg(l.borrowerProject);
    borrowerAgg.loanedIn += outstanding;
    borrowerAgg.activeLoans += 1;
    if (isOverdue) borrowerAgg.overdueLoans += 1;
    borrowerAgg.itemIds.add(l.stockItemId);
    borrowerAgg.itemNetMap.set(l.stockItemId, (borrowerAgg.itemNetMap.get(l.stockItemId) ?? 0) + outstanding);
  }

  const projectMatrix = Array.from(projAggMap.values())
    .map((agg) => {
      const netAvailable = Math.max(0, agg.totalCheckIn - agg.totalCheckOut - agg.loanedOut + agg.loanedIn);
      let projAtRisk = 0;
      for (const [itemId, bal] of agg.itemNetMap.entries()) {
        const threshold = stockById.get(itemId)?.minThreshold ?? 5;
        if (bal <= threshold) projAtRisk += 1;
      }
      return {
        project: agg.project,
        uniqueItems: agg.itemIds.size,
        totalCheckIn: agg.totalCheckIn,
        totalCheckOut: agg.totalCheckOut,
        periodCheckIn: agg.periodCheckIn,
        periodCheckOut: agg.periodCheckOut,
        loanedIn: agg.loanedIn,
        loanedOut: agg.loanedOut,
        netAvailable,
        pendingRequests: agg.pendingBatchIds.size,
        activeLoans: agg.activeLoans,
        overdueLoans: agg.overdueLoans,
        atRiskItems: projAtRisk,
        lastActivityAt: agg.lastActivityAt ? agg.lastActivityAt.toISOString() : null,
        spendTotal: agg.spendTotal,
        currency: agg.currency,
      };
    })
    .sort((a, b) => b.periodCheckOut - a.periodCheckOut || b.netAvailable - a.netAvailable);

  const totalProjCheckOut = projectMatrix.reduce((sum, p) => sum + p.periodCheckOut, 0);
  const topProjects = projectMatrix
    .filter((p) => p.periodCheckOut > 0 || p.totalCheckOut > 0)
    .slice(0, 8)
    .map((p) => ({
      project: p.project,
      checkOut: p.periodCheckOut,
      checkIn: p.periodCheckIn,
      netAvailable: p.netAvailable,
      sharePercent: totalProjCheckOut > 0 ? Math.round((p.periodCheckOut / totalProjCheckOut) * 100) : 0,
    }));

  // Top Staff Consumers (within selected period & scope)
  const staffMap = new Map<string, { name: string; checkOut: number; requestCount: number; projects: Set<string> }>();
  for (const m of periodMovements) {
    if (m.movementType !== "CHECK_OUT" || (m.status !== "APPROVED" && m.status !== "PARTIAL")) continue;
    const name = (m.requestedBy || m.recipient || "Unknown User").trim();
    const entry = staffMap.get(name) ?? { name, checkOut: 0, requestCount: 0, projects: new Set<string>() };
    entry.checkOut += Number(m.quantity || 0);
    entry.requestCount += 1;
    entry.projects.add(normalizeProjectName(m.projectFor, m.destination));
    staffMap.set(name, entry);
  }
  const topStaff = Array.from(staffMap.values())
    .sort((a, b) => b.checkOut - a.checkOut)
    .slice(0, 8)
    .map((s) => ({
      name: s.name,
      checkOut: s.checkOut,
      requestCount: s.requestCount,
      projects: Array.from(s.projects),
    }));

  // Backward-compatible usageRecords (recent approved/partial checkouts)
  const usageRecords = scopedMovements
    .filter((m) => m.movementType === "CHECK_OUT" && (m.status === "APPROVED" || m.status === "PARTIAL"))
    .slice(0, 100)
    .map((m, index) => {
      const ref = m.stockItem || stockById.get(m.stockItemId);
      return {
        id: `${m.stockItemId}-${new Date(m.occurredAt).toISOString()}-${index}`,
        stockItemId: m.stockItemId,
        itemName: ref?.name ?? "Unknown item",
        itemCode: ref?.sourceCode ?? ref?.sku ?? "",
        category: ref?.category ?? "Unclassified",
        quantity: Number(m.quantity ?? 0),
        requestedBy: String(m.requestedBy ?? m.recipient ?? "Unknown User"),
        projectFor: normalizeProjectName(m.projectFor, m.destination),
        status: String(m.status ?? "APPROVED"),
        occurredAt: m.occurredAt,
      };
    });

  // Live Cross-Organization Movement Feed (all movement types and statuses, newest first)
  const liveMovements = [...scopedMovements]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .slice(0, 150)
    .map((m) => {
      const ref = m.stockItem || stockById.get(m.stockItemId);
      const priced = getMovementPrice(m);
      return {
        id: m.id,
        requestBatchId: m.requestBatchId,
        stockItemId: m.stockItemId,
        itemName: ref?.name ?? "Unknown item",
        itemCode: ref?.sourceCode ?? ref?.sku ?? "",
        category: (ref?.category || "Unclassified").trim() || "Unclassified",
        unit: m.unit || ref?.unit || "units",
        movementType: m.movementType,
        quantity: Number(m.quantity ?? 0),
        requestedQuantity: Number(m.requestedQuantity ?? 0),
        requestedBy: (m.requestedBy || m.recipient || "System").trim(),
        recipient: m.recipient ?? null,
        projectFor: normalizeProjectName(m.projectFor, m.destination),
        approver: cleanApproverDisplay(m.approver),
        status: m.status,
        isDisbursed: isDisbursedRemark(m.remark),
        lotNumber: m.lotNumber ?? null,
        unitPrice: m.unitPrice ?? null,
        currency: priced?.currency ?? m.currency ?? null,
        totalPrice: priced?.amount ?? m.totalPrice ?? null,
        remark: m.remark ?? null,
        occurredAt: new Date(m.occurredAt).toISOString(),
      };
    });

  // Dynamic Executive Insights (computed from real telemetry)
  const insights: Array<{
    id: string;
    severity: "critical" | "warning" | "info" | "positive";
    title: string;
    detail: string;
    metric?: string;
    tabHint?: "overview" | "movements" | "projects" | "risk";
  }> = [];

  if (outOfStockItems > 0) {
    insights.push({
      id: "stockout-alert",
      severity: "critical",
      title: `${outOfStockItems} SKU${outOfStockItems === 1 ? "" : "s"} completely out of stock`,
      detail: `Immediate replenishment needed to prevent lab workflow interruption${criticalItems[0] ? ` (top priority: ${criticalItems[0].name})` : ""}.`,
      metric: `${outOfStockItems} Out`,
      tabHint: "risk",
    });
  }

  if (expiredItemsList.length > 0 || expiring30Days > 0) {
    insights.push({
      id: "expiry-urgency",
      severity: expiredItemsList.length > 0 ? "critical" : "warning",
      title: `Shelf-life exposure: ${expiredItemsList.length} expired, ${expiring30Days} expiring ≤30d`,
      detail: `Quarantine expired lots and prioritize FEFO consumption for reagents expiring within 30 days.`,
      metric: `${expiredItemsList.length + expiring30Days} Lots`,
      tabHint: "risk",
    });
  }

  if (pendingRequestsCount > 0 || approvedAwaitingDisbursement > 0) {
    insights.push({
      id: "pipeline-bottleneck",
      severity: pendingRequestsCount >= 5 ? "warning" : "info",
      title: `Requisition pipeline: ${pendingRequestsCount} awaiting approval, ${approvedAwaitingDisbursement} ready for hand-off`,
      detail: `${pendingUnitsRequested.toLocaleString("en-US")} units currently queued in pending requisitions across active projects.`,
      metric: `${pendingRequestsCount + approvedAwaitingDisbursement} Batches`,
      tabHint: "movements",
    });
  }

  if (overdueLoansCount > 0) {
    insights.push({
      id: "overdue-loans",
      severity: "warning",
      title: `${overdueLoansCount} inter-project loan${overdueLoansCount === 1 ? "" : "s"} past due date`,
      detail: `${activeLoanedUnits.toLocaleString("en-US")} total units are currently on active loan between projects.`,
      metric: `${overdueLoansCount} Overdue`,
      tabHint: "projects",
    });
  }

  if (netPeriodFlow < 0) {
    insights.push({
      id: "net-drawdown",
      severity: "warning",
      title: `Net stock drawdown of ${Math.abs(netPeriodFlow).toLocaleString("en-US")} units in selected period`,
      detail: `Consumption (${periodCheckOut.toLocaleString("en-US")}) outpaced check-ins (${periodCheckIn.toLocaleString("en-US")}) at ${avgDailyCheckOut} units/day.`,
      metric: `${netPeriodFlow.toLocaleString("en-US")} Net`,
      tabHint: "overview",
    });
  } else if (periodCheckIn > 0) {
    insights.push({
      id: "healthy-replenishment",
      severity: "positive",
      title: `Net positive stock balance (+${netPeriodFlow.toLocaleString("en-US")} units)`,
      detail: `Replenishment (${periodCheckIn.toLocaleString("en-US")}) exceeded consumption (${periodCheckOut.toLocaleString("en-US")}) during the selected window.`,
      metric: `+${netPeriodFlow.toLocaleString("en-US")}`,
      tabHint: "overview",
    });
  }

  if (topProjects.length > 0) {
    const leader = topProjects[0];
    insights.push({
      id: "top-project-driver",
      severity: "info",
      title: `${leader.project} leads consumption (${leader.sharePercent}% share)`,
      detail: `${leader.checkOut.toLocaleString("en-US")} units checked out vs ${leader.checkIn.toLocaleString("en-US")} units checked in for ${leader.project}.`,
      metric: `${leader.sharePercent}%`,
      tabHint: "projects",
    });
  }

  return {
    summary: {
      totalItems,
      totalQuantity,
      totalCheckIn,
      totalCheckOut,
      lowStockItems,
      outOfStockItems,
      moderateItems,
      healthyItems,
      atRiskItems,
      expiredItems: expiredItemsList.length,
      expiring30Days,
      expiring60Days,
      expiring90Days,
      periodCheckIn,
      periodCheckOut,
      netPeriodFlow,
      avgDailyCheckOut,
      pendingRequestsCount,
      pendingUnitsRequested,
      approvedAwaitingDisbursement,
      activeLoansCount,
      pendingLoansCount,
      overdueLoansCount,
      activeLoanedUnits,
      spendByCurrency,
    },
    categoryBreakdown,
    topDemandItems,
    criticalItems,
    expiringSoonItems: expiringSoonList.slice(0, 25),
    expiringSoonCount: expiringSoonList.length,
    expiredItems: expiredItemsList.slice(0, 25),
    expiredCount: expiredItemsList.length,
    monthlyTrends: months,
    usageRecords,
    projectMatrix,
    topProjects,
    topStaff,
    pendingPipeline: pendingPipelineAll.slice(0, 25),
    loanOverview,
    liveMovements,
    insights,
    meta: {
      generatedAt: now.toISOString(),
      days,
      project: isProjectFiltered ? projectFilterRaw : "ALL",
      category: isCategoryFiltered ? categoryFilterRaw : "ALL",
      availableProjects: Array.from(projectSet).sort((a, b) => a.localeCompare(b)),
      availableCategories: Array.from(categorySet).sort((a, b) => a.localeCompare(b)),
    },
  };
}

export async function computeInventoryAnalytics(options: AnalyticsQueryOptions) {
  const [stockItems, movements, loans, masterProjects] = await Promise.all([
    prisma.stockItem.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        sku: true,
        sourceCode: true,
        name: true,
        category: true,
        unit: true,
        quantity: true,
        minThreshold: true,
        checkInTotal: true,
        checkOutTotal: true,
        expiryDate: true,
      },
    }),
    prisma.inventoryMovement.findMany({
      orderBy: { occurredAt: "desc" },
      take: 8000,
      select: {
        id: true,
        requestBatchId: true,
        stockItemId: true,
        movementType: true,
        quantity: true,
        requestedQuantity: true,
        destination: true,
        recipient: true,
        requestedBy: true,
        projectFor: true,
        team: true,
        approver: true,
        status: true,
        lotNumber: true,
        expiryDate: true,
        unit: true,
        unitPrice: true,
        currency: true,
        totalPrice: true,
        remark: true,
        occurredAt: true,
        createdAt: true,
        stockItem: {
          select: {
            id: true,
            sku: true,
            sourceCode: true,
            name: true,
            category: true,
            unit: true,
            minThreshold: true,
            expiryDate: true,
          },
        },
      },
    }),
    prisma.projectLoan.findMany({
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: {
        id: true,
        loanCode: true,
        stockItemId: true,
        borrowerProject: true,
        lenderProject: true,
        requestedBy: true,
        requestedTo: true,
        requestedQuantity: true,
        approvedQuantity: true,
        returnedQuantity: true,
        status: true,
        dueDate: true,
        createdAt: true,
        stockItem: {
          select: {
            id: true,
            sku: true,
            sourceCode: true,
            name: true,
            unit: true,
            category: true,
            minThreshold: true,
            expiryDate: true,
          },
        },
      },
    }),
    prisma.inventoryMasterData.findMany({
      where: { project: { not: null } },
      distinct: ["project"],
      select: { project: true },
    }),
  ]);

  const masterProjectNames = masterProjects
    .map((m) => (m.project || "").trim())
    .filter(Boolean);

  return buildInventoryAnalyticsPayload({
    stockItems,
    movements,
    loans,
    masterProjects: masterProjectNames,
    projectFilter: options.project,
    categoryFilter: options.category,
    daysOption: options.days,
    now: options.now,
  });
}
