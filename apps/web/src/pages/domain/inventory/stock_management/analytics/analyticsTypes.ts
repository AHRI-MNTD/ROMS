export interface SpendCurrencyEntry {
  currency: string;
  amount: number;
  pricedMovements: number;
  totalCheckIns: number;
}

export interface AnalyticsSummary {
  totalItems: number;
  totalQuantity: number;
  totalCheckIn: number;
  totalCheckOut: number;
  lowStockItems: number;
  outOfStockItems: number;
  moderateItems: number;
  healthyItems: number;
  atRiskItems: number;
  expiredItems: number;
  expiring30Days: number;
  expiring60Days: number;
  expiring90Days: number;
  periodCheckIn: number;
  periodCheckOut: number;
  netPeriodFlow: number;
  avgDailyCheckOut: number;
  pendingRequestsCount: number;
  pendingUnitsRequested: number;
  approvedAwaitingDisbursement: number;
  activeLoansCount: number;
  pendingLoansCount: number;
  overdueLoansCount: number;
  activeLoanedUnits: number;
  spendByCurrency: SpendCurrencyEntry[];
}

export interface AnalyticsCategory {
  category: string;
  count: number;
  quantity: number;
  checkIn: number;
  checkOut: number;
  atRiskCount: number;
  outOfStockCount: number;
  expiringCount: number;
  spendAmount: number;
}

export interface AnalyticsMovementPoint {
  key: string;
  label: string;
  checkIn: number;
  checkOut: number;
  netFlow: number;
  stockRisk: number;
  requestsCount: number;
  spend: number;
}

export interface AnalyticsItem {
  id: string;
  sku: string;
  sourceCode?: string | null;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minThreshold: number;
  checkInTotal: number;
  checkOutTotal: number;
  periodCheckIn?: number;
  periodCheckOut?: number;
  balancePercent?: number;
  daysOfCover?: number | null;
  lastMovementAt?: string | null;
  expiryDate?: string | null;
  deficit?: number;
  severity?: "OUT_OF_STOCK" | "CRITICAL" | "LOW";
  daysUntilExpiry?: number;
  expiryWindow?: "EXPIRED" | "0-30d" | "31-60d" | "61-90d";
}

export interface ProjectMatrixRow {
  project: string;
  uniqueItems: number;
  totalCheckIn: number;
  totalCheckOut: number;
  periodCheckIn: number;
  periodCheckOut: number;
  loanedIn: number;
  loanedOut: number;
  netAvailable: number;
  pendingRequests: number;
  activeLoans: number;
  overdueLoans: number;
  atRiskItems: number;
  lastActivityAt: string | null;
  spendTotal: number;
  currency: string | null;
}

export interface TopProjectRow {
  project: string;
  checkOut: number;
  checkIn: number;
  netAvailable: number;
  sharePercent: number;
}

export interface TopStaffRow {
  name: string;
  checkOut: number;
  requestCount: number;
  projects: string[];
}

export interface PendingPipelineBatch {
  requestBatchId: string;
  projectFor: string;
  requestedBy: string;
  approver: string;
  status: "PENDING" | "AWAITING_DISBURSEMENT";
  itemCount: number;
  totalQty: number;
  createdAt: string;
  ageDays: number;
  isAwaitingDisbursement: boolean;
  itemsPreview: string[];
}

export interface LoanRecordItem {
  id: string;
  loanCode: string;
  itemName: string;
  itemSku: string;
  unit: string;
  borrowerProject: string;
  lenderProject: string;
  requestedBy: string;
  requestedQuantity: number;
  approvedQuantity: number | null;
  returnedQuantity: number;
  outstandingQuantity: number;
  status: string;
  dueDate: string | null;
  isOverdue: boolean;
  createdAt: string;
}

export interface LoanOverview {
  pendingCount: number;
  approvedCount: number;
  returnedCount: number;
  rejectedCount: number;
  overdueCount: number;
  totalActiveUnits: number;
  loans: LoanRecordItem[];
}

export interface LiveMovementRecord {
  id: string;
  requestBatchId?: string | null;
  stockItemId: string;
  itemName: string;
  itemCode: string;
  category: string;
  unit: string;
  movementType: "CHECK_IN" | "CHECK_OUT";
  quantity: number;
  requestedQuantity: number;
  requestedBy: string;
  recipient?: string | null;
  projectFor: string;
  approver: string;
  status: "APPROVED" | "PENDING" | "REJECTED" | "PARTIAL";
  isDisbursed: boolean;
  lotNumber?: string | null;
  unitPrice?: number | null;
  currency?: string | null;
  totalPrice?: number | null;
  remark?: string | null;
  occurredAt: string;
}

export interface ExecutiveInsight {
  id: string;
  severity: "critical" | "warning" | "info" | "positive";
  title: string;
  detail: string;
  metric?: string;
  tabHint?: "overview" | "movements" | "projects" | "risk";
}

export interface AnalyticsResponse {
  summary: AnalyticsSummary;
  categoryBreakdown: AnalyticsCategory[];
  topDemandItems: AnalyticsItem[];
  criticalItems: AnalyticsItem[];
  expiringSoonItems: AnalyticsItem[];
  expiringSoonCount: number;
  expiredItems: AnalyticsItem[];
  expiredCount: number;
  monthlyTrends: AnalyticsMovementPoint[];
  projectMatrix: ProjectMatrixRow[];
  topProjects: TopProjectRow[];
  topStaff: TopStaffRow[];
  pendingPipeline: PendingPipelineBatch[];
  loanOverview: LoanOverview;
  liveMovements: LiveMovementRecord[];
  insights: ExecutiveInsight[];
  meta: {
    generatedAt: string;
    days: number | "all";
    project: string;
    category: string;
    availableProjects: string[];
    availableCategories: string[];
  };
}

export type AnalyticsTabKey = "overview" | "movements" | "projects" | "risk";

export function formatNumber(value: number | undefined | null): string {
  return new Intl.NumberFormat("en-US").format(Number(value ?? 0));
}

export function formatMoney(amount: number, currency = "ETB"): string {
  return `${currency} ${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function percentage(value: number, total: number): number {
  if (!total) return 0;
  return Math.round((value / total) * 100);
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "—";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "—";
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatShortDate(iso);
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
