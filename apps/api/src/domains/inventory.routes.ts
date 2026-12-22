// inventory.routes.ts
import { Router, Request, Response } from "express";
import prisma, { Prisma } from "@roms/db";
import { randomUUID } from "node:crypto";
import { requireAuth, requirePermission, requireRole } from "../auth/auth.middleware";
import { userCan, isInventoryManager, isInventoryViewOnly } from "../auth/effectivePermissions";
import { auditMutation } from "../audit/audit.middleware";
import { 
  CreateStockItemSchema, 
  BulkCheckoutSchema, 
  BulkCheckInSchema, 
  CreateInventoryRequestSchema,
  InventoryDecisionSchema,
  CreateProjectLoanSchema,
  CreateProjectLoanBatchSchema,
  ProjectLoanDecisionSchema,
  ReturnProjectLoanSchema,
  Role 
} from "@roms/shared";
import { logger } from "../utils/logger";
import { GoogleSheetsSyncService } from "../services/googleSheets.service";
import { getInventoryDecisionDelta, getSettledRequestQuantity } from "./inventory.settlement";
import { sendApprovedRequestsNotificationEmail } from "../auth/email";
import { env } from "../env";
import { createAuditEntry, createAuditEntryTx } from "../audit/audit.service";
import { computeInventoryAnalytics, isDisbursedRemark } from "./inventory.analytics";
import { broadcast, onBroadcast } from "../utils/clusterBus";

type InventoryMasterDataRecord = {
  category: string;
  unit: string;
  requestBatchId?: string | null;
  project?: string | null;
  staff?: string | null;
};

type InventoryMasterDataPrisma = typeof prisma & {
  inventoryMasterData: {
    findMany: (args?: Record<string, unknown>) => Promise<InventoryMasterDataRecord[]>;
    count: (args?: Record<string, unknown>) => Promise<number>;
    findFirst?: (args?: Record<string, unknown>) => Promise<InventoryMasterDataRecord | null>;
  };
};

type StockItemSelect = {
  id: string;
  sku?: string | null;
  name?: string | null;
  unit?: string | null;
  category?: string | null;
};

type InventoryMovementRecord = {
  id?: string;
  stockItemId: string;
  movementType: "CHECK_IN" | "CHECK_OUT";
  quantity: number;
  occurredAt: Date;
  requestedBy?: string | null;
  projectFor?: string | null;
  recipient?: string | null;
  destination?: string | null;
  status?: "APPROVED" | "PENDING" | "REJECTED" | "PARTIAL" | null;
  decisionAt?: Date | null;
  remark?: string | null;
  requestedQuantity?: number;
  requestedFor?: string | null;
  requestBatchId?: string | null;
  team?: string | null;
  approver?: string | null;
  stockItem?: StockItemSelect | null;
  createdAt?: Date;
};

export type ResolvedApprover = {
  id: string;
  displayName: string;
  email: string;
};

/**
 * Resolves authorized approvers strictly from the database for a given project.
 * No hardcoded name fallbacks.
 * 1. Checks Study table for assigned PI.
 * 2. Checks StaffProfile table for users assigned to the project with approval authority.
 * 3. Falls back strictly to active administrators queried from the database User table.
 */
export async function resolveApproversForProject(
  project?: string | null,
  options: { adminFallback?: boolean } = {}
): Promise<ResolvedApprover[]> {
  const adminFallback = options.adminFallback ?? true;
  const normalizedProject = (project || "").trim();
  const approversMap = new Map<string, ResolvedApprover>();

  if (normalizedProject) {
    // 1. Check Study table for assigned PI
    try {
      const study = await prisma.study.findFirst({
        where: {
          OR: [
            { code: { equals: normalizedProject, mode: "insensitive" } },
            { title: { equals: normalizedProject, mode: "insensitive" } },
          ],
        },
        select: { pi: true },
      });

      if (study?.pi?.trim()) {
        const piIdentifier = study.pi.trim();
        const piUser = await prisma.user.findFirst({
          where: {
            OR: [
              { email: { equals: piIdentifier, mode: "insensitive" } },
              { displayName: { equals: piIdentifier, mode: "insensitive" } },
            ],
          },
          select: { id: true, displayName: true, email: true, permissions: true },
        });

        // View-only accounts can never act on approvals, whatever their role or assignment
        if (piUser && !isInventoryViewOnly(piUser)) {
          approversMap.set(piUser.id, {
            id: piUser.id,
            displayName: piUser.displayName || piUser.email,
            email: piUser.email,
          });
        }
      }
    } catch (err) {
      logger.error(err, `Error querying study for project approver: ${normalizedProject}`);
    }

    // 2. Check StaffProfile table for exact project assignments with approval authority
    try {
      const staffMatches = await prisma.staffProfile.findMany({
        where: {
          OR: [
            { mntdProject: { equals: normalizedProject, mode: "insensitive" } },
            { mntdProjectsInvolved: { has: normalizedProject } },
          ],
          user: {
            roles: {
              hasSome: [Role.PRINCIPAL_INVESTIGATOR, Role.RESEARCH_ADMIN, Role.ADMIN],
            },
          },
        },
        select: {
          user: { select: { id: true, displayName: true, email: true, permissions: true } },
        },
      });

      for (const sm of staffMatches) {
        if (sm.user?.id && !isInventoryViewOnly(sm.user)) {
          approversMap.set(sm.user.id, {
            id: sm.user.id,
            displayName: sm.user.displayName || sm.user.email,
            email: sm.user.email,
          });
        }
      }
    } catch (err) {
      logger.error(err, `Error querying staff profiles for project approver: ${normalizedProject}`);
    }
  }

  // 3. Fallback strictly to active administrators and research admins from the User database table
  if (approversMap.size === 0 && adminFallback) {
    try {
      const systemAdmins = await prisma.user.findMany({
        where: {
          roles: {
            hasSome: [Role.RESEARCH_ADMIN, Role.ADMIN],
          },
        },
        select: { id: true, displayName: true, email: true, permissions: true },
        orderBy: { createdAt: "asc" },
        take: 50,
      });

      // View-only check is case-insensitive (shared helper), so filter in code rather than SQL
      for (const admin of systemAdmins.filter((u) => !isInventoryViewOnly(u)).slice(0, 5)) {
        approversMap.set(admin.id, {
          id: admin.id,
          displayName: admin.displayName || admin.email,
          email: admin.email,
        });
      }
    } catch (err) {
      logger.error(err, "Error querying database system admins for fallback approvers");
    }
  }

  return Array.from(approversMap.values());
}

export function formatApproversField(approvers: ResolvedApprover[]): string {
  if (approvers.length === 0) return "ROMS Administrator";
  const idTag = `[APPROVER_IDS:${approvers.map((a) => a.id).join(",")}]`;
  const names = approvers.map((a) => a.displayName).join(", ");
  return `${idTag} ${names}`;
}

export function isUserAuthorizedForApprovers(
  user: { id?: string | null; displayName?: string | null; email?: string | null; roles?: string[]; permissions?: string[] } | undefined,
  approversString: string,
  project?: string | null
): boolean {
  if (!user) return false;

  // 1. Administrators and inventory managers (by role or by the "Inventory Manager" right)
  if (isInventoryManager(user)) {
    return true;
  }

  // Approver must hold the approval permission (PI role or an approval right)
  if (!userCan(user, "inventory:approve")) {
    return false;
  }

  // 2. Strict ID matching from [APPROVER_IDS:id1,id2]
  const idMatch = approversString.match(/\[APPROVER_IDS:([^\]]+)\]/);
  if (idMatch && idMatch[1]) {
    const ids = idMatch[1].split(",").map((s) => s.trim());
    if (user.id && ids.includes(user.id)) {
      return true;
    }
    // Security Hardening: When a structured [APPROVER_IDS:...] list is specified,
    // caller ID MUST be present in that list. Fail closed to prevent display-name spoofing.
    return false;
  }

  // 3. Fallback matching on clean email or display name ONLY for legacy records without [APPROVER_IDS:...]
  const cleaned = approversString.trim();
  const tokens = cleaned.split(/[,/]| and /).map((s) => s.trim().toLowerCase()).filter(Boolean);

  const userEmail = (user.email ?? "").trim().toLowerCase();
  const userDisplayName = (user.displayName ?? "").trim().toLowerCase();

  for (const token of tokens) {
    if (userEmail && token === userEmail) {
      return true;
    }
    if (userDisplayName && token === userDisplayName) {
      return true;
    }
  }

  return false;
}

type InventoryMovementPrisma = typeof prisma & {
  inventoryMovement: {
    findMany: (args?: Record<string, unknown>) => Promise<InventoryMovementRecord[]>;
    create: (args: Record<string, unknown>) => Promise<unknown>;
  };
};

const router: ReturnType<typeof Router> = Router();

// ─── Short-lived cache for expensive read models (analytics) ────────────────
// Every open dashboard polls analytics every 30 s. Computing it once per
// parameter set per CACHE_TTL_MS (and sharing in-flight computations) keeps the
// cost flat no matter how many people have the dashboard open. Any successful
// inventory write clears the cache so figures are never stale after a change.
const CACHE_TTL_MS = 20_000;
const readModelCache = new Map<string, { at: number; value: Promise<unknown> }>();
function cachedReadModel<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const hit = readModelCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as Promise<T>;
  const value = compute();
  readModelCache.set(key, { at: Date.now(), value });
  value.catch(() => readModelCache.delete(key));
  if (readModelCache.size > 200) {
    const oldest = readModelCache.keys().next().value;
    if (oldest) readModelCache.delete(oldest);
  }
  return value;
}
onBroadcast("inventory:changed", () => readModelCache.clear());
router.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    res.on("finish", () => {
      if (res.statusCode < 400) broadcast("inventory:changed");
    });
  }
  next();
});
const inventoryPrisma = prisma as InventoryMasterDataPrisma;
const movementPrisma = prisma as InventoryMovementPrisma;

function toStringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function toDateOrUndefined(value: unknown): Date | undefined {
  // Zod's z.coerce.date() hands us Date objects; raw bodies give strings.
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value;
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    return undefined;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/** Bounded page/pageSize parsing: never negative, never unbounded. */
function parsePaging(pageRaw: unknown, sizeRaw: unknown, defaultSize: number, maxSize = 500) {
  const page = Math.max(1, Math.floor(Number(pageRaw)) || 1);
  const size = Math.min(maxSize, Math.max(1, Math.floor(Number(sizeRaw)) || defaultSize));
  return { page, size };
}

const MOVEMENT_STATUSES = ["APPROVED", "PENDING", "REJECTED", "PARTIAL"] as const;

/** Retry interactive transactions that lose a concurrency race (serialization failure / deadlock). */
async function withTxRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message ?? "");
      const retryable = err?.code === "P2034" || /40001|40P01|could not serialize|deadlock detected|write conflict/i.test(msg);
      if (!retryable || i === attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * (i + 1)));
    }
  }
  throw lastErr;
}

/** Escape text for safe inclusion in HTML emails. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A project is valid if it exists in inventory master data or as a Study (case-insensitive). */
async function projectExists(db: any, project: string): Promise<boolean> {
  const name = project.trim();
  if (!name) return false;
  if (name.toUpperCase() === "MNTD") return true;
  const [master, study] = await Promise.all([
    db.inventoryMasterData.findFirst({ where: { project: { equals: name, mode: "insensitive" } }, select: { id: true } }),
    db.study.findFirst({
      where: { OR: [{ code: { equals: name, mode: "insensitive" } }, { title: { equals: name, mode: "insensitive" } }] },
      select: { id: true },
    }),
  ]);
  return Boolean(master || study);
}

export class StockAllocationError extends Error {
  constructor(public code: string, message: string) {
    super(`${code}:${message}`);
  }
}

export type LotAllocation = { lotNumber: string | null; expiryDate: Date | null; quantity: number };

/**
 * Decide which lot(s) a check-out of `quantity` units draws from, so that every
 * movement carries the lot it really came from and per-lot balances stay correct.
 *
 * - An explicitly requested lot must exist, be unexpired and hold enough balance.
 * - Otherwise FEFO: the earliest-expiring unexpired lot that covers the whole quantity.
 * - Otherwise untagged stock (received without a lot number), if it covers the quantity.
 * - Otherwise, when `allowSplit` is true, the quantity is split across unexpired lots in
 *   FEFO order and then untagged stock, one allocation per source. When `allowSplit` is
 *   false (a single request row), a LOT_SPLIT_REQUIRED error states the most that can be
 *   issued from one source.
 * - Expired lots are never used.
 *
 * Untagged stock = item quantity − sum of positive lot balances.
 * Lot balances are computed with one grouped query (no N+1).
 */
export async function allocateLots(
  tx: any,
  stockItem: { id: string; name: string; quantity: number; lotNumber?: string | null; expiryDate?: Date | null },
  quantity: number,
  requestedLot?: string | null,
  options: { allowSplit?: boolean } = {}
): Promise<LotAllocation[]> {
  const now = new Date();
  const [ins, outs] = await Promise.all([
    tx.inventoryMovement.groupBy({
      by: ["lotNumber"],
      where: { stockItemId: stockItem.id, movementType: "CHECK_IN", status: "APPROVED", lotNumber: { not: null } },
      _sum: { quantity: true },
      _min: { expiryDate: true },
    }),
    tx.inventoryMovement.groupBy({
      by: ["lotNumber"],
      where: { stockItemId: stockItem.id, movementType: "CHECK_OUT", status: { in: ["APPROVED", "PARTIAL"] }, lotNumber: { not: null } },
      _sum: { quantity: true },
    }),
  ]);
  const outByLot = new Map<string, number>(outs.map((o: any) => [o.lotNumber, Number(o._sum.quantity || 0)]));
  const lots: Array<{ lotNumber: string; expiryDate: Date | null; balance: number }> = ins
    .map((l: any) => ({
      lotNumber: l.lotNumber as string,
      expiryDate: (l._min.expiryDate as Date | null) ?? null,
      balance: Number(l._sum.quantity || 0) - (outByLot.get(l.lotNumber) || 0),
    }))
    .sort((a: any, b: any) => {
      if (!a.expiryDate && !b.expiryDate) return 0;
      if (!a.expiryDate) return 1;
      if (!b.expiryDate) return -1;
      return a.expiryDate.getTime() - b.expiryDate.getTime();
    });

  const isExpired = (d: Date | null) => Boolean(d && d < now);

  if (requestedLot) {
    const lot = lots.find((l) => l.lotNumber === requestedLot);
    if (!lot) throw new StockAllocationError("UNKNOWN_LOT", `${stockItem.name} (Lot "${requestedLot}" has no check-in records)`);
    if (isExpired(lot.expiryDate)) {
      throw new StockAllocationError("EXPIRED_LOT", `${stockItem.name} (Lot "${requestedLot}" expired on ${lot.expiryDate!.toISOString().slice(0, 10)})`);
    }
    if (quantity > lot.balance) {
      throw new StockAllocationError("INSUFFICIENT_LOT_BALANCE", `${stockItem.name} (Lot "${requestedLot}" available: ${lot.balance}, requested: ${quantity})`);
    }
    return [{ lotNumber: lot.lotNumber, expiryDate: lot.expiryDate, quantity }];
  }

  const usableLots = lots.filter((l) => l.balance > 0 && !isExpired(l.expiryDate));
  const positive = lots.filter((l) => l.balance > 0);
  const lotted = positive.reduce((sum, l) => sum + l.balance, 0);
  const expiredLotted = positive.filter((l) => isExpired(l.expiryDate)).reduce((sum, l) => sum + l.balance, 0);
  const untagged = Math.max(0, Number(stockItem.quantity) - lotted);

  // Item without any lots whose (item-level) expiry has passed
  if (positive.length === 0 && stockItem.expiryDate && isExpired(stockItem.expiryDate)) {
    throw new StockAllocationError("EXPIRED_ITEM", `${stockItem.name} (Item stock expired on ${stockItem.expiryDate.toISOString().slice(0, 10)})`);
  }

  const single = usableLots.find((l) => l.balance >= quantity);
  if (single) return [{ lotNumber: single.lotNumber, expiryDate: single.expiryDate, quantity }];
  if (untagged >= quantity) return [{ lotNumber: null, expiryDate: null, quantity }];

  const usableTotal = usableLots.reduce((sum, l) => sum + l.balance, 0) + untagged;
  if (quantity > usableTotal) {
    throw new StockAllocationError(
      "INSUFFICIENT_UNEXPIRED_STOCK",
      `${stockItem.name} (only ${Math.max(0, usableTotal)} unexpired units available${expiredLotted > 0 ? `; ${expiredLotted} units are in expired lots` : ""})`
    );
  }

  if (!options.allowSplit) {
    const maxSingle = Math.max(untagged, ...usableLots.map((l) => l.balance), 0);
    throw new StockAllocationError(
      "LOT_SPLIT_REQUIRED",
      `${stockItem.name}: ${quantity} units would have to come from more than one lot. Approve up to ${maxSingle} now (partial approval), or issue the full quantity through Check-Out, which records each lot separately.`
    );
  }

  const allocations: LotAllocation[] = [];
  let remaining = quantity;
  for (const lot of usableLots) {
    if (remaining <= 0) break;
    const take = Math.min(lot.balance, remaining);
    allocations.push({ lotNumber: lot.lotNumber, expiryDate: lot.expiryDate, quantity: take });
    remaining -= take;
  }
  if (remaining > 0) {
    allocations.push({ lotNumber: null, expiryDate: null, quantity: remaining });
  }
  return allocations;
}

/** Single-source allocation (used where one movement row must hold the whole quantity). */
export async function allocateLot(
  tx: any,
  stockItem: { id: string; name: string; quantity: number; lotNumber?: string | null; expiryDate?: Date | null },
  quantity: number,
  requestedLot?: string | null
): Promise<{ lotNumber: string | null; expiryDate: Date | null }> {
  const [only] = await allocateLots(tx, stockItem, quantity, requestedLot, { allowSplit: false });
  return { lotNumber: only.lotNumber, expiryDate: only.expiryDate };
}

/** Maps allocation / stock errors to an HTTP response. Returns true if handled. */
function sendStockError(res: Response, error: unknown): boolean {
  const message = String((error as any)?.message ?? "");
  const known = ["UNKNOWN_LOT", "EXPIRED_LOT", "INSUFFICIENT_LOT_BALANCE", "EXPIRED_ITEM", "INSUFFICIENT_UNEXPIRED_STOCK", "LOT_SPLIT_REQUIRED"];
  for (const code of known) {
    if (message.startsWith(`${code}:`)) {
      res.status(400).json({ code, message: message.slice(code.length + 1), error: message.slice(code.length + 1) });
      return true;
    }
  }
  if (message.startsWith("INSUFFICIENT_STOCK:")) {
    const text = `Insufficient stock for ${message.slice("INSUFFICIENT_STOCK:".length)}.`;
    res.status(400).json({ code: "INSUFFICIENT_STOCK", message: text, error: text });
    return true;
  }
  if ((error as any)?.code === "P2034") {
    const text = "Another user updated this stock at the same moment. Please submit again.";
    res.status(409).json({ code: "RETRY", message: text, error: text });
    return true;
  }
  return false;
}

function toNumberOrUndefined(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function toInventoryMovementStatus(value: unknown): "APPROVED" | "PENDING" | "REJECTED" | "PARTIAL" | undefined {
  const normalized = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (normalized === "APPROVED" || normalized === "PENDING" || normalized === "REJECTED" || normalized === "PARTIAL") {
    return normalized as any;
  }
  return undefined;
}

function mapMovementToRequestRow(movement: InventoryMovementRecord) {
  const stockItem = movement.stockItem;
  const requestedQuantity = Number(movement.requestedQuantity ?? movement.quantity ?? 0);
  const acceptedQuantity = Number(movement.quantity ?? 0);
  const projectFor = movement.projectFor ?? "MNTD";

  let itemUnit = stockItem?.unit ?? "units";
  if (movement.remark && movement.remark.includes("[Unit: ")) {
    const match = movement.remark.match(/\[Unit:\s*([^\]]+)\]/);
    if (match && match[1]) {
      itemUnit = match[1].trim();
    }
  }

  let unitDescription = `${itemUnit} per pack`;
  if (movement.remark && movement.remark.includes("[UnitDesc: ")) {
    const match = movement.remark.match(/\[UnitDesc:\s*([^\]]+)\]/);
    if (match && match[1]) {
      unitDescription = match[1].trim();
    }
  }

  const isDisbursed = isDisbursedRemark(movement.remark);

  return {
    rowKey: movement.id ?? `${movement.requestBatchId ?? "batch"}-${movement.stockItemId}`,
    requestBatchId: movement.requestBatchId ?? null,
    codeNo: stockItem?.sku ?? "—",
    barcode: stockItem?.sku ?? "—",
    itemDescription: stockItem?.name ?? "—",
    quantity: acceptedQuantity,
    requestedQuantity,
    unit: itemUnit,
    unitDescription,
    category: stockItem?.category ?? "General",
    dateRequested: movement.occurredAt.toISOString().slice(0, 10),
    requestedBy: movement.requestedBy ?? "Unknown User",
    requestedFor: movement.requestedFor ?? "",
    project: projectFor,
    team: movement.team ?? "",
    approver: movement.approver || "ROMS Administrator",
    remark: movement.remark ?? "",
    status: movement.status ?? "PENDING",
    decisionAt: movement.decisionAt?.toISOString() ?? null,
    acceptedQuantity,
    movementId: movement.id,
    isDisbursed,
  };
}

// GET / — list stock items
router.get("/", requireAuth, requirePermission("inventory:read"), async (req: Request, res: Response) => {
  const { page, size: pageSize } = parsePaging(req.query.page, req.query.pageSize, 20);
  const all = String(req.query.all ?? "").toLowerCase() === "true";
  const search = String(req.query.search ?? "").trim();
  const category = String(req.query.category ?? "").trim();
  const project = String(req.query.project ?? "").trim();
  const stockFilter = String(req.query.stockFilter ?? "all").toLowerCase();
  const filterClauses: Prisma.Sql[] = [];

  if (search.length > 0) {
    const pattern = `%${search}%`;
    filterClauses.push(Prisma.sql`(
      "sourceCode" ILIKE ${pattern}
      OR sku ILIKE ${pattern}
      OR name ILIKE ${pattern}
      OR category ILIKE ${pattern}
      OR unit ILIKE ${pattern}
    )`);
  }

  if (category.length > 0 && category.toLowerCase() !== "all") {
    filterClauses.push(Prisma.sql`category ILIKE ${category}`);
  }

  if (project.length > 0 && project.toLowerCase() !== "all") {
    filterClauses.push(Prisma.sql`id IN (
      SELECT DISTINCT "stockItemId" FROM "InventoryMovement"
      WHERE ("projectFor" ILIKE ${project} OR "destination" ILIKE ${project})
    )`);
  }

  const pctCalcSql = Prisma.sql`(CASE WHEN "checkInTotal" > 0 THEN ("quantity"::float / "checkInTotal") * 100 WHEN "quantity" > 0 THEN 100 ELSE 0 END)`;

  if (stockFilter === "low") {
    filterClauses.push(Prisma.sql`quantity > 0 AND ${pctCalcSql} > 0 AND ${pctCalcSql} < 50`);
  } else if (stockFilter === "moderate") {
    filterClauses.push(Prisma.sql`quantity > 0 AND ${pctCalcSql} >= 50 AND ${pctCalcSql} < 75`);
  } else if (stockFilter === "out") {
    filterClauses.push(Prisma.sql`(quantity <= 0 OR ${pctCalcSql} <= 0)`);
  } else if (stockFilter === "healthy") {
    filterClauses.push(Prisma.sql`quantity > 0 AND ${pctCalcSql} >= 75`);
  }

  const whereClause =
    filterClauses.length > 0
      ? Prisma.sql`WHERE ${Prisma.join(filterClauses, " AND ")}`
      : Prisma.empty;

  const selectClause = Prisma.sql`
    SELECT
      id,
      sku,
      "sourceCode",
      name,
      category,
      "lotNumber",
      quantity,
      "minThreshold",
      "checkInTotal",
      "checkOutTotal",
      "balancePercent",
      unit,
      "expiryDate",
      "createdAt"
    FROM "StockItem"
  `;

  const paginationClause = all ? Prisma.empty : Prisma.sql`LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;

  if (all) {
    const data = await prisma.$queryRaw<unknown[]>(Prisma.sql`${selectClause} ${whereClause} ORDER BY name ASC`);
    res.json({ data, total: data.length, page: 1, pageSize: data.length });
    return;
  }

  const [data, totalRows] = await Promise.all([
    prisma.$queryRaw<unknown[]>(Prisma.sql`${selectClause} ${whereClause} ORDER BY name ASC ${paginationClause}`),
    prisma.$queryRaw<Array<{ total: bigint | number }>>(Prisma.sql`SELECT COUNT(*)::bigint AS total FROM "StockItem" ${whereClause}`),
  ]);

  const total = Number(totalRows[0]?.total ?? 0);
  res.json({ data, total, page, pageSize });
});

router.get("/equipment", requireAuth, requirePermission("inventory:read"), async (_req, res) => {
  const data = await prisma.equipment.findMany({ orderBy: { model: "asc" } });
  res.json({ data, total: data.length });
});

router.get("/master-data", requireAuth, requirePermission("inventory:read"), async (req: Request, res: Response) => {
  const { page, size: pageSize } = parsePaging(req.query.page, req.query.pageSize, 20, 1000);
  const search = String(req.query.search ?? "").trim().toLowerCase();

  const allRows = await inventoryPrisma.inventoryMasterData.findMany();

  // Build unique non-empty sorted lists for each of the 4 columns
  const categoriesMap = new Map<string, string>(); // val -> id
  const unitsMap = new Map<string, string>();
  const projectsMap = new Map<string, string>();
  const staffMap = new Map<string, string>();

  allRows.forEach((r) => {
    if (r.category && r.category.trim() && r.category.trim() !== "-") {
      const v = r.category.trim();
      if (!categoriesMap.has(v)) categoriesMap.set(v, r.id);
    }
    if (r.unit && r.unit.trim() && r.unit.trim() !== "-") {
      const v = r.unit.trim();
      if (!unitsMap.has(v)) unitsMap.set(v, r.id);
    }
    if (r.project && r.project.trim() && r.project.trim() !== "-") {
      const v = r.project.trim();
      if (!projectsMap.has(v)) projectsMap.set(v, r.id);
    }
    if (r.staff && r.staff.trim() && r.staff.trim() !== "-") {
      const v = r.staff.trim();
      if (!staffMap.has(v)) staffMap.set(v, r.id);
    }
  });

  let sortedCategories = Array.from(categoriesMap.entries())
    .map(([val, id]) => ({ val, id }))
    .sort((a, b) => a.val.localeCompare(b.val, undefined, { sensitivity: "base" }));

  let sortedUnits = Array.from(unitsMap.entries())
    .map(([val, id]) => ({ val, id }))
    .sort((a, b) => a.val.localeCompare(b.val, undefined, { sensitivity: "base" }));

  let sortedProjects = Array.from(projectsMap.entries())
    .map(([val, id]) => ({ val, id }))
    .sort((a, b) => a.val.localeCompare(b.val, undefined, { sensitivity: "base" }));

  let sortedStaff = Array.from(staffMap.entries())
    .map(([val, id]) => ({ val, id }))
    .sort((a, b) => a.val.localeCompare(b.val, undefined, { sensitivity: "base" }));

  if (search) {
    sortedCategories = sortedCategories.filter((c) => c.val.toLowerCase().includes(search));
    sortedUnits = sortedUnits.filter((u) => u.val.toLowerCase().includes(search));
    sortedProjects = sortedProjects.filter((p) => p.val.toLowerCase().includes(search));
    sortedStaff = sortedStaff.filter((s) => s.val.toLowerCase().includes(search));
  }

  const maxTotal = Math.max(
    sortedCategories.length,
    sortedUnits.length,
    sortedProjects.length,
    sortedStaff.length
  );

  const startIdx = (page - 1) * pageSize;
  const pageRows = [];

  for (let i = 0; i < pageSize; i++) {
    const idx = startIdx + i;
    if (idx >= maxTotal) break;

    const cat = sortedCategories[idx];
    const unt = sortedUnits[idx];
    const prj = sortedProjects[idx];
    const stf = sortedStaff[idx];

    pageRows.push({
      id: cat?.id || unt?.id || prj?.id || stf?.id || `idx-${idx}`,
      category: cat?.val || "",
      categoryId: cat?.id || null,
      unit: unt?.val || "",
      unitId: unt?.id || null,
      project: prj?.val || "",
      projectId: prj?.id || null,
      staff: stf?.val || "",
      staffId: stf?.id || null,
    });
  }

  const summary = {
    rows: maxTotal,
    categories: categoriesMap.size,
    units: unitsMap.size,
    projects: projectsMap.size,
    staff: staffMap.size,
  };

  res.json({
    data: pageRows,
    total: maxTotal,
    page,
    pageSize,
    summary,
  });
});

router.get("/master-data/projects", requireAuth, requirePermission("inventory:read"), async (_req: Request, res: Response) => {
  const rows = await prisma.inventoryMasterData.findMany({ select: { project: true } });
  const projects = Array.from(new Set(rows.map((r: any) => String(r.project ?? "")).filter((p: string) => p.trim().length > 0)));
  res.json({ projects });
});

router.get("/master-data/options", requireAuth, requirePermission("inventory:read"), async (_req: Request, res: Response) => {
  const [masterRows, stockRows] = await Promise.all([
    prisma.inventoryMasterData.findMany({ select: { category: true, unit: true, project: true } }),
    prisma.stockItem.findMany({ select: { category: true, unit: true } }),
  ]);

  const defaultUnits = ["units", "pcs", "box", "pack", "vial", "bottle", "kit", "tube", "plate", "bag", "roll", "ml", "L", "g", "kg", "meter"];
  const defaultCategories = ["Consumables", "Equipment", "Reagents", "Glassware", "Chemicals", "PPE", "General", "Office Supplies", "Diagnostic Kits"];

  const unitsSet = new Set<string>(defaultUnits);
  const categoriesSet = new Set<string>(defaultCategories);
  const projectsSet = new Set<string>();

  masterRows.forEach((r) => {
    if (r.unit?.trim()) unitsSet.add(r.unit.trim());
    if (r.category?.trim()) categoriesSet.add(r.category.trim());
    if (r.project?.trim()) projectsSet.add(r.project.trim());
  });

  stockRows.forEach((r) => {
    if (r.unit?.trim()) unitsSet.add(r.unit.trim());
    if (r.category?.trim()) categoriesSet.add(r.category.trim());
  });

  res.json({
    units: Array.from(unitsSet).sort(),
    categories: Array.from(categoriesSet).sort(),
    projects: Array.from(projectsSet).sort(),
  });
});


// POST /master-data - add a new master data record
router.post("/master-data", requireAuth, requirePermission("inventory:manage"), async (req: Request, res: Response) => {
  const { category, unit, project, staff } = req.body;

  const record = await prisma.inventoryMasterData.create({
    data: {
      category: category ? String(category).trim() : "",
      unit: unit ? String(unit).trim() : "",
      project: project ? String(project).trim() : null,
      staff: staff ? String(staff).trim() : null,
    },
  });

  GoogleSheetsSyncService.syncMasterData({ category, unit, project, staff });

  res.status(201).json(record);
});

// PUT /master-data/:id - update an existing master data record
router.put("/master-data/:id", requireAuth, requirePermission("inventory:manage"), async (req: Request, res: Response) => {
  const { id } = req.params;
  const { category, unit, project, staff } = req.body;
  try {
    const record = await prisma.inventoryMasterData.update({
      where: { id },
      data: {
        category: category ? String(category).trim() : "",
        unit: unit ? String(unit).trim() : "",
        project: project ? String(project).trim() : null,
        staff: staff ? String(staff).trim() : null,
      },
    });

    GoogleSheetsSyncService.syncMasterData({ category, unit, project, staff });

    res.json(record);
  } catch (error) {
    res.status(404).json({ error: "Master data record not found." });
  }
});

// DELETE /master-data/:id - delete a master data record
router.delete("/master-data/:id", requireAuth, requirePermission("inventory:manage"), async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const existing = await prisma.inventoryMasterData.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: "Master data record not found." });
      return;
    }

    await prisma.inventoryMasterData.delete({
      where: { id },
    });

    GoogleSheetsSyncService.deleteMasterData({
      category: existing.category,
      unit: existing.unit,
      project: existing.project,
      staff: existing.staff,
    });

    res.json({ success: true, message: "Record deleted successfully." });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete master data record." });
  }
});

router.get("/requests", requireAuth, requirePermission("inventory:read"), async (req: Request, res: Response) => {
  const statusFilter = req.query.status as string | undefined;
  const isAll = String(req.query.all ?? "").toLowerCase() === "true";
  const hasExplicitPage = req.query.page !== undefined;
  const { page, size: limit } = parsePaging(req.query.page, req.query.limit, 20, 200);

  const where: any = {
    movementType: "CHECK_OUT",
    requestBatchId: { not: null },
  };
  if (statusFilter && statusFilter !== "ALL") {
    const statuses = String(statusFilter).split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    if (statuses.some((st) => !(MOVEMENT_STATUSES as readonly string[]).includes(st))) {
      res.status(400).json({ code: "VALIDATION_ERROR", message: `status must be one of ${MOVEMENT_STATUSES.join(", ")}` });
      return;
    }
    where.status = statuses.length > 1 ? { in: statuses } : statuses[0];
  }

  // 1. If `all=true` (or unpaged query without page parameter), return matching records with a safe upper limit
  if (isAll && !hasExplicitPage) {
    const movements = await prisma.inventoryMovement.findMany({
      where,
      take: 1000,
      include: {
        stockItem: {
          select: { id: true, sku: true, barcode: true, name: true, unit: true, category: true, expiryDate: true },
        },
      },
      orderBy: [{ createdAt: "desc" }, { occurredAt: "desc" }],
    });

    const data = movements.map((movement) =>
      mapMovementToRequestRow({
        ...movement,
        stockItem: movement.stockItem,
      })
    );

    res.json({
      data,
      total: data.length,
      page: 1,
      limit: data.length,
      all: true,
    });
    return;
  }

  // 2. Batch-aware pagination:
  // Count total distinct batches directly in PostgreSQL without loading all batch IDs into application memory
  let totalBatchesCount = 0;
  if (where.status && where.status.in && Array.isArray(where.status.in)) {
    const res = await prisma.$queryRaw<Array<{ count: string | number | bigint }>>`
      SELECT COUNT(DISTINCT "requestBatchId") as count 
      FROM "InventoryMovement" 
      WHERE "movementType" = 'CHECK_OUT' 
        AND "requestBatchId" IS NOT NULL 
        AND "status"::text IN (${Prisma.join(where.status.in)})
    `;
    totalBatchesCount = Number(res[0]?.count ?? 0);
  } else if (where.status && typeof where.status === "string") {
    const res = await prisma.$queryRaw<Array<{ count: string | number | bigint }>>`
      SELECT COUNT(DISTINCT "requestBatchId") as count 
      FROM "InventoryMovement" 
      WHERE "movementType" = 'CHECK_OUT' 
        AND "requestBatchId" IS NOT NULL 
        AND "status"::text = ${where.status}
    `;
    totalBatchesCount = Number(res[0]?.count ?? 0);
  } else {
    const res = await prisma.$queryRaw<Array<{ count: string | number | bigint }>>`
      SELECT COUNT(DISTINCT "requestBatchId") as count 
      FROM "InventoryMovement" 
      WHERE "movementType" = 'CHECK_OUT' 
        AND "requestBatchId" IS NOT NULL
    `;
    totalBatchesCount = Number(res[0]?.count ?? 0);
  }

  const pagedBatches = await prisma.inventoryMovement.findMany({
    where,
    select: { requestBatchId: true },
    distinct: ["requestBatchId"],
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * limit,
    take: limit,
  });

  const totalBatches = totalBatchesCount;
  const pagedBatchIds = pagedBatches
    .map((b) => b.requestBatchId)
    .filter((id): id is string => Boolean(id));

  const movements = pagedBatchIds.length > 0
    ? await prisma.inventoryMovement.findMany({
        where: {
          requestBatchId: { in: pagedBatchIds },
          ...(where.status ? { status: where.status } : {}),
        },
        include: {
          stockItem: {
            select: { id: true, sku: true, name: true, unit: true, category: true },
          },
        },
        orderBy: [{ createdAt: "desc" }, { occurredAt: "desc" }],
      })
    : [];

  const data = movements.map((movement) =>
    mapMovementToRequestRow({
      ...movement,
      stockItem: movement.stockItem,
    })
  );

  res.json({
    data,
    total: totalBatches,
    totalMovements: data.length,
    page,
    limit,
    totalPages: Math.ceil(totalBatches / limit) || 1,
  });
});

router.get("/movements", requireAuth, requirePermission("inventory:read"), async (req: Request, res: Response) => {
  const type = req.query.type as string;
  const stockItemId = String(req.query.stockItemId ?? "").trim();
  const project = String(req.query.project ?? "").trim();
  const { page, size: limit } = parsePaging(req.query.page, req.query.limit, 50, 1000);
  const all = String(req.query.all ?? "").toLowerCase() === "true";

  const where: any = {};
  if (type === "CHECK_IN" || type === "CHECK_OUT") {
    where.movementType = type;
  }
  if (stockItemId.length > 0) {
    where.stockItemId = stockItemId;
  }
  if (project && project !== "ALL") {
    where.projectFor = { equals: project, mode: "insensitive" };
  }

  const [data, total] = await Promise.all([
    prisma.inventoryMovement.findMany({
      where,
      skip: all ? undefined : (page - 1) * limit,
      take: all ? 10000 : limit,
      include: {
        stockItem: {
          select: { id: true, sku: true, barcode: true, name: true, unit: true, category: true, expiryDate: true },
        },
      },
      orderBy: { occurredAt: "desc" },
    }),
    prisma.inventoryMovement.count({ where }),
  ]);
  res.json({ data, total });
});

router.post("/requests", requireAuth, requirePermission("inventory:request"), async (req: Request, res: Response) => {
  const parsed = CreateInventoryRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  // Client-supplied timestamps are ignored: request dates are always server time (no backdating).
  const { items, project, requestedFor, team } = parsed.data;

  // Derive requester identity strictly from authenticated user context — never client body
  const user = req.user!;
  const requestedBy = user.email || (user as any)?.displayName || "authenticated_user";
  const userDisplayName = (user as any)?.displayName || user.email || "";
  const projectFor = toStringOrUndefined(project) ?? "MNTD";

  const userRoles = (user.roles || []) as string[];
  const userPerms = (user.permissions || []) as string[];
  const isAdmin =
    userRoles.includes(Role.ADMIN) ||
    userRoles.includes(Role.RESEARCH_ADMIN) ||
    userPerms.includes("admin:all") ||
    userPerms.includes("inventory:manage");

  // Validate requester project against trusted database assignment source
  if (projectFor !== "MNTD") {
    const [masterProject, studyProject] = await Promise.all([
      prisma.inventoryMasterData.findFirst({
        where: { project: { equals: projectFor, mode: "insensitive" } },
      }),
      prisma.study.findFirst({
        where: {
          OR: [
            { code: { equals: projectFor, mode: "insensitive" } },
            { title: { equals: projectFor, mode: "insensitive" } },
          ],
        },
      }),
    ]);

    if (!masterProject && !studyProject) {
      res.status(400).json({
        code: "INVALID_PROJECT",
        message: `Project "${projectFor}" is not recognized in system master data or active projects.`,
      });
      return;
    }

    // For non-administrative users, strictly verify project assignment in StaffProfile or MasterData
    if (!isAdmin) {
      const staffProfile = user.id
        ? await prisma.staffProfile.findUnique({
            where: { userId: user.id },
            select: { mntdProject: true, mntdProjectsInvolved: true },
          })
        : null;

      let isAssigned = false;
      const targetLower = projectFor.trim().toLowerCase();

      if (staffProfile) {
        const primaryLower = (staffProfile.mntdProject || "").trim().toLowerCase();
        if (primaryLower === targetLower) {
          isAssigned = true;
        } else if (Array.isArray(staffProfile.mntdProjectsInvolved)) {
          isAssigned = staffProfile.mntdProjectsInvolved.some(
            (p) => p.trim().toLowerCase() === targetLower
          );
        }
      }

      if (!isAssigned && masterProject && masterProject.staff) {
        const staffTokens = masterProject.staff.split(/[,/]| and /).map((s) => s.trim().toLowerCase());
        const userDisplayLower = userDisplayName.trim().toLowerCase();
        const userEmailLower = (user.email || "").trim().toLowerCase();
        if (staffTokens.includes(userDisplayLower) || staffTokens.includes(userEmailLower)) {
          isAssigned = true;
        }
      }

      // Strictly reject if not assigned (exact matching required)
      if (!isAssigned) {
        res.status(403).json({
          code: "UNAUTHORIZED_PROJECT",
          message: `Requester is not assigned to project "${projectFor}". Verified project assignment in Staff Profile or Master Data is required.`,
        });
        return;
      }
    }
  }

  // Approver is resolved strictly from database project assignment
  const resolvedApprovers = await resolveApproversForProject(projectFor);
  const approver = formatApproversField(resolvedApprovers);
  const occurredAt = new Date();
  const batchId = randomUUID();

  try {
    const created = await prisma.$transaction(async (tx) => {
      const createdRows: any[] = [];
      for (const rawItem of items) {
        createdRows.push(await (async () => {
          const stockItemId = toStringOrUndefined(rawItem.id);
          const stockItem = stockItemId ? await tx.stockItem.findUnique({ where: { id: stockItemId } }) : null;
          if (!stockItemId || !stockItem) {
            throw new Error("INVALID_ITEM_ID");
          }

          const requestedQuantity = Math.max(0, Math.floor(toNumberOrUndefined(rawItem.quantity) ?? 0));
          const requestedUnit = toStringOrUndefined(rawItem.unit) ?? stockItem.unit ?? "units";
          const requestedUnitDesc = toStringOrUndefined(rawItem.unitDescription);
          const userRemark = toStringOrUndefined(rawItem.remark) ?? "Requested by user";
          let finalRemark = requestedUnit !== (stockItem.unit ?? "units")
            ? (userRemark ? `${userRemark} [Unit: ${requestedUnit}]` : `[Unit: ${requestedUnit}]`)
            : userRemark;
          if (requestedUnitDesc) {
            finalRemark = finalRemark ? `${finalRemark} [UnitDesc: ${requestedUnitDesc}]` : `[UnitDesc: ${requestedUnitDesc}]`;
          }

          const lotNumber = toStringOrUndefined(rawItem.lotNumber) ?? null;

          return tx.inventoryMovement.create({
            data: {
              requestBatchId: batchId,
              stockItemId,
              movementType: "CHECK_OUT",
              quantity: requestedQuantity,
              requestedQuantity,
              requestedBy,
              requestedFor: requestedFor ?? null,
              recipient: requestedFor ?? null,
              destination: projectFor,
              projectFor,
              team: team ?? null,
              approver,
              lotNumber,
              status: "PENDING",
              remark: finalRemark,
              occurredAt,
            },
            include: {
              stockItem: {
                select: { id: true, sku: true, name: true, unit: true, category: true },
              },
            },
          });
        })());
      }

      // Durable transaction-level audit log entry
      await createAuditEntryTx(tx, {
        userId: req.user?.id,
        entityType: "InventoryRequest",
        entityId: batchId,
        action: "CREATE",
        afterJson: {
          batchId,
          requestedBy,
          requestedFor,
          projectFor,
          itemCount: createdRows.length,
        },
        ip: req.ip,
        userAgent: req.get("user-agent"),
      });

      return createdRows;
    });

    res.status(201).json({
      data: created.map((movement) =>
        mapMovementToRequestRow({
          ...movement,
          stockItem: movement.stockItem,
        })
      ),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_ITEM_ID") {
      res.status(400).json({ code: "VALIDATION_ERROR", message: "Each item must include a valid id" });
      return;
    }
    logger.error(error);
    res.status(500).json({ code: "INTERNAL_ERROR" });
  }
});

router.patch("/requests/:id/disburse", requireAuth, requirePermission("inventory:disburse"), async (req: Request, res: Response) => {
  const movementId = req.params.id;
  try {
    const markAsDisbursed = req.body?.disbursed !== false;
    const reversalReason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    const user = req.user!;
    const userRoles = (user.roles || []) as string[];
    const userPerms = (user.permissions || []) as string[];
    const isManagerOrAdmin = isInventoryManager(user);
    void userRoles;
    void userPerms;

    // If reversing disbursement, enforce administrative authority and mandatory documented reason
    if (!markAsDisbursed) {
      if (!isManagerOrAdmin) {
        res.status(403).json({
          code: "FORBIDDEN",
          message: "Only inventory managers and administrators are authorized to reverse a recorded disbursement.",
        });
        return;
      }
      if (!reversalReason) {
        res.status(400).json({
          code: "REASON_REQUIRED",
          message: "A documented reason is required to reverse a disbursement record.",
        });
        return;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Row lock the movement
      const movementRows = await tx.$queryRaw<any[]>(
        Prisma.sql`SELECT * FROM "InventoryMovement" WHERE id = ${movementId} FOR UPDATE`
      );
      const movement = movementRows[0];
      if (!movement) {
        throw new Error("NOT_FOUND");
      }

      if (movement.status !== "APPROVED" && movement.status !== "PARTIAL") {
        throw new Error("INVALID_STATE");
      }

      const officerName = (user as any)?.displayName || user?.email || "Inventory Officer";
      const today = new Date().toISOString().slice(0, 10);
      const currentRemark = movement.remark || "";
      let nextRemark = currentRemark;

      const alreadyDisbursed = isDisbursedRemark(currentRemark);
      if (markAsDisbursed) {
        if (alreadyDisbursed) {
          // Idempotent: a second click must not add a second disbursement record
          throw new Error("ALREADY_DISBURSED");
        }
        const tag = `[DISBURSED on ${today} by ${officerName}]`;
        nextRemark = currentRemark ? `${currentRemark} · ${tag}` : tag;
      } else {
        // Controlled audit reversal: append a reversal tag, keep the original history
        if (!alreadyDisbursed) {
          throw new Error("NOT_DISBURSED");
        }
        const safeReason = reversalReason.replace(/[\[\]]/g, "").slice(0, 300);
        const reversalTag = `[DISBURSEMENT_REVERSED on ${today} by ${officerName}: ${safeReason}]`;
        nextRemark = `${currentRemark} · ${reversalTag}`;
      }

      const updatedRecord = await tx.inventoryMovement.update({
        where: { id: movementId },
        data: { remark: nextRemark },
        include: {
          stockItem: {
            select: { id: true, sku: true, name: true, unit: true, category: true },
          },
        },
      });

      // Atomic transaction-level audit log entry
      await createAuditEntryTx(tx, {
        userId: user.id,
        entityType: "InventoryMovement",
        entityId: movementId,
        action: "UPDATE",
        beforeJson: { remark: currentRemark },
        afterJson: {
          remark: nextRemark,
          isDisbursed: markAsDisbursed,
          officer: officerName,
          reason: markAsDisbursed ? undefined : reversalReason,
        },
        ip: req.ip,
        userAgent: req.get("user-agent"),
      });

      return updatedRecord;
    });

    res.json({
      success: true,
      data: mapMovementToRequestRow({
        ...updated,
        stockItem: updated.stockItem,
      }),
    });
  } catch (error: any) {
    if (error.message === "NOT_FOUND") {
      res.status(404).json({ code: "NOT_FOUND", message: "Request movement record not found." });
      return;
    }
    if (error.message === "INVALID_STATE") {
      res.status(400).json({ code: "INVALID_STATE", message: "Only approved or partially approved requests can be marked as disbursed." });
      return;
    }
    if (error.message === "ALREADY_DISBURSED") {
      res.status(409).json({ code: "ALREADY_DISBURSED", message: "This request has already been marked as disbursed." });
      return;
    }
    if (error.message === "NOT_DISBURSED") {
      res.status(400).json({ code: "NOT_DISBURSED", message: "Request movement is not currently marked as disbursed." });
      return;
    }
    logger.error(error);
    res.status(500).json({ code: "INTERNAL_ERROR" });
  }
});

router.post("/request-decisions", requireAuth, requirePermission("inventory:approve"), async (req: Request, res: Response) => {
  const isInventoryViewOnly = (req.user?.permissions || []).some(
    (p) => p.toLowerCase() === "inventory:view-only"
  );
  if (isInventoryViewOnly) {
    res.status(403).json({
      code: "FORBIDDEN",
      message: "Your account is configured in View-Only mode for the Inventory module. Write operations are disabled.",
    });
    return;
  }

  const parsed = InventoryDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const { items } = parsed.data;

  const user = req.user;
  let userDisplayName = (user as any)?.displayName;
  if (!userDisplayName && user?.id) {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { displayName: true },
    });
    if (dbUser?.displayName) {
      userDisplayName = dbUser.displayName;
    }
  }
  const userForAuth = { ...user, displayName: userDisplayName };
  const decisionTimestamp = new Date();

  try {
    // Lock movements in a stable order to avoid deadlocks between concurrent approvers
    const orderedItems = [...items].sort((x, y) => x.movementId.localeCompare(y.movementId));
    const created = await withTxRetry(() => prisma.$transaction(async (tx) => {
      const createdRows = [];

      for (const rawItem of orderedItems) {
        const movementId = rawItem.movementId;
        // Lock the movement row for the duration of the transaction to prevent concurrent decisions
        const movementRows = await tx.$queryRaw<any[]>(
          Prisma.sql`SELECT * FROM "InventoryMovement" WHERE id = ${movementId} FOR UPDATE`
        );
        const existingMovement = movementRows[0];

        if (!existingMovement) {
          throw new Error(`MOVEMENT_NOT_FOUND:${movementId}`);
        }

        // Invariant 1: Only pending requests can be decided
        if (existingMovement.status !== "PENDING") {
          throw new Error(`MOVEMENT_NOT_PENDING:${movementId}`);
        }

        // Invariant 2: Cannot modify an already disbursed or issued record
        if (isDisbursedRemark(existingMovement.remark)) {
          throw new Error(`CANNOT_MODIFY_DISBURSED:${movementId}`);
        }

        // Invariant 3: Independently authorize user for THIS item's project & approver
        const itemProject = existingMovement.projectFor || "MNTD";
        const assignedApprover = existingMovement.approver || "ROMS Administrator";
        const isItemAuthorized = isUserAuthorizedForApprovers(userForAuth as any, assignedApprover, itemProject);
        if (!isItemAuthorized) {
          throw new Error(`UNAUTHORIZED_FOR_ITEM:${movementId}`);
        }

        // Invariant 4: Enforce original requested quantity from DB — cannot be inflated by client
        const originalRequestedQuantity = Math.max(0, existingMovement.requestedQuantity || existingMovement.quantity);
        const targetStatus = rawItem.status;
        let finalStatus: "APPROVED" | "REJECTED" | "PARTIAL" = targetStatus;
        let quantity = 0;

        if (targetStatus === "APPROVED") {
          quantity = originalRequestedQuantity;
        } else if (targetStatus === "REJECTED") {
          quantity = 0;
        } else if (targetStatus === "PARTIAL") {
          const accepted = Math.max(0, Math.floor(rawItem.acceptedQuantity ?? 0));
          if (accepted >= originalRequestedQuantity) {
            finalStatus = "APPROVED";
            quantity = originalRequestedQuantity;
          } else if (accepted <= 0) {
            finalStatus = "REJECTED";
            quantity = 0;
          } else {
            finalStatus = "PARTIAL";
            quantity = accepted;
          }
        }

        // Deduct approved quantity from stockItem with row locking and FEFO lot allocation
        let allocatedLotNumber: string | null = existingMovement.lotNumber ?? null;
        let allocatedExpiryDate: Date | null = existingMovement.expiryDate ?? null;

        const delta = quantity;
        if (delta > 0) {
          const stockItems = await tx.$queryRaw<any[]>(
            Prisma.sql`SELECT * FROM "StockItem" WHERE id = ${existingMovement.stockItemId} FOR UPDATE`
          );
          const stockItem = stockItems[0];
          if (!stockItem) {
            throw new Error("ITEM_NOT_FOUND");
          }

          const currentQuantity = Number(stockItem.quantity ?? 0);
          if (currentQuantity < delta) {
            throw new Error(`INSUFFICIENT_STOCK:${stockItem.name}`);
          }

          // Lot allocation: requested lot or FEFO; never from expired lots
          const allocation = await allocateLot(tx, stockItem, delta, allocatedLotNumber);
          allocatedLotNumber = allocation.lotNumber;
          allocatedExpiryDate = allocation.expiryDate;

          const nextQuantity = currentQuantity - delta;
          const nextCheckOutTotal = Number(stockItem.checkOutTotal ?? 0) + delta;
          const nextCheckInTotal = Number(stockItem.checkInTotal ?? 0);

          await tx.stockItem.update({
            where: { id: stockItem.id },
            data: {
              quantity: nextQuantity,
              checkOutTotal: nextCheckOutTotal,
              balancePercent: nextCheckInTotal > 0 ? (nextQuantity / nextCheckInTotal) * 100 : 0,
            },
          });
        }

        const approverName = userDisplayName || user?.email || "Authorized Approver";
        const approverRemark = toStringOrUndefined(rawItem.remark);
        const summary =
          finalStatus === "REJECTED"
            ? `Rejected by ${approverName}${originalRequestedQuantity > 0 ? ` (${originalRequestedQuantity} requested)` : ""}`
            : finalStatus === "PARTIAL"
              ? `Partial approval by ${approverName}: accepted ${quantity} of ${originalRequestedQuantity}`
              : `Approved by ${approverName}${originalRequestedQuantity > 0 ? ` (${originalRequestedQuantity} requested)` : ""}`;

        let nextRemark = [summary, approverRemark ? `Approver remark: ${approverRemark}` : null].filter(Boolean).join(" · ");
        if (existingMovement.remark) {
          const unitMatch = existingMovement.remark.match(/\[Unit:\s*([^\]]+)\]/);
          if (unitMatch) nextRemark += ` ${unitMatch[0]}`;
          const unitDescMatch = existingMovement.remark.match(/\[UnitDesc:\s*([^\]]+)\]/);
          if (unitDescMatch) nextRemark += ` ${unitDescMatch[0]}`;
        }

        // Conditional status update: strictly requires status to be PENDING
        const updateResult = await tx.inventoryMovement.updateMany({
          where: { id: movementId, status: "PENDING" },
          data: {
            quantity,
            requestedQuantity: originalRequestedQuantity,
            status: finalStatus,
            approver: approverName,
            decisionAt: decisionTimestamp,
            remark: nextRemark,
            lotNumber: allocatedLotNumber,
            expiryDate: allocatedExpiryDate,
          },
        });
        if (updateResult.count === 0) {
          throw new Error(`MOVEMENT_NOT_PENDING:${movementId}`);
        }

        const updated = await tx.inventoryMovement.findUnique({
          where: { id: movementId },
          include: {
            stockItem: {
              select: { id: true, sku: true, name: true, unit: true, category: true },
            },
          },
        });
        if (!updated) {
          throw new Error(`MOVEMENT_NOT_FOUND:${movementId}`);
        }

        // Durable atomic audit log
        await createAuditEntryTx(tx, {
          userId: req.user?.id,
          entityType: "InventoryMovement",
          entityId: movementId,
          action: "UPDATE",
          beforeJson: {
            status: existingMovement.status,
            quantity: existingMovement.quantity,
            requestedQuantity: existingMovement.requestedQuantity,
          },
          afterJson: {
            status: finalStatus,
            quantity,
            requestedQuantity: originalRequestedQuantity,
            approver: approverName,
          },
          ip: req.ip,
          userAgent: req.get("user-agent"),
        });

        createdRows.push(updated);
      }

      return createdRows;
    }, { timeout: 20000 }));

    // Keep the Google Sheets mirror in step with stock deducted on approval
    // (movement rows + item balances, one call at a time to respect Sheets API quotas)
    const issuedMovements = created.filter((m: any) => (m.status === "APPROVED" || m.status === "PARTIAL") && Number(m.quantity) > 0);
    if (issuedMovements.length > 0) {
      (async () => {
        for (const m of issuedMovements as any[]) {
          await GoogleSheetsSyncService.syncMovement({
            id: m.id,
            stockItemSku: m.stockItem?.sku,
            stockItemName: m.stockItem?.name,
            movementType: "CHECK_OUT",
            quantity: m.quantity,
            unit: m.stockItem?.unit,
            requestedBy: m.requestedBy,
            projectFor: m.projectFor,
            status: m.status,
            remark: m.remark,
            occurredAt: m.decisionAt ?? m.occurredAt,
          });
        }
        const itemIds = Array.from(new Set(issuedMovements.map((m: any) => m.stockItemId)));
        const rows = await prisma.stockItem.findMany({ where: { id: { in: itemIds } } });
        for (const it of rows) {
          await GoogleSheetsSyncService.syncStockItem({
            sku: it.sku, name: it.name, category: it.category, unit: it.unit, quantity: it.quantity,
            minThreshold: it.minThreshold, checkInTotal: it.checkInTotal, checkOutTotal: it.checkOutTotal,
          });
        }
      })().catch((err) => logger.error(err, "Google Sheets sync after approval failed"));
    }

    // Send email notification for approved items
    const approvedMovements = created.filter(
      (m: any) => m.status === "APPROVED" || m.status === "PARTIAL"
    );
    if (approvedMovements.length > 0) {
      const managerName = userDisplayName || user?.email || "Inventory Manager";
      const inventoryWorkerEmail = (env.INVENTORY_DISPATCH_EMAIL || "").trim();
      const primaryProject = approvedMovements[0]?.projectFor || "MNTD";
      const requestedBy = approvedMovements[0]?.requestedBy;
      const requesterEmail = requestedBy && requestedBy.includes("@") ? requestedBy.trim() : null;

      const emailPayload = {
        managerName,
        project: primaryProject,
        requestedBy: requestedBy || "Staff Member",
        requestedFor: approvedMovements[0]?.requestedFor || undefined,
        items: approvedMovements.map((m: any) => ({
          name: m.stockItem?.name || "Inventory Item",
          quantity: Number(m.quantity ?? 0),
          unit: m.stockItem?.unit || "units",
          status: m.status,
        })),
      };

      if (inventoryWorkerEmail) {
        sendApprovedRequestsNotificationEmail(inventoryWorkerEmail, emailPayload).catch((err) =>
          logger.error(err, "Error dispatching approved request email notification to Inventory Worker")
        );
      } else {
        logger.warn("INVENTORY_DISPATCH_EMAIL is not configured; store-keeper approval email skipped");
      }

      if (requesterEmail && requesterEmail.toLowerCase() !== inventoryWorkerEmail.toLowerCase()) {
        sendApprovedRequestsNotificationEmail(requesterEmail, emailPayload).catch((err) =>
          logger.error(err, "Error dispatching approved request email notification to Requester")
        );
      }
    }

    res.status(201).json({
      data: created.map((movement: any) =>
        mapMovementToRequestRow({
          ...movement,
          stockItem: movement.stockItem,
        })
      ),
    });
  } catch (error: any) {
    const message = error?.message || "";
    if (message.startsWith("MOVEMENT_NOT_PENDING:")) {
      res.status(409).json({ code: "CONFLICT", message: "One or more requests are not pending or have already been decided." });
      return;
    }
    if (message.startsWith("CANNOT_MODIFY_DISBURSED:")) {
      res.status(409).json({ code: "CONFLICT", message: "Cannot modify a request that has already been disbursed or issued." });
      return;
    }
    if (message.startsWith("UNAUTHORIZED_FOR_ITEM:")) {
      res.status(403).json({ code: "FORBIDDEN", message: "You are not authorized to make decisions for one or more items in this batch." });
      return;
    }
    if (sendStockError(res, error)) {
      return;
    }
    if (message.startsWith("MOVEMENT_NOT_FOUND:")) {
      res.status(404).json({ code: "NOT_FOUND", message: "One or more request items could not be found." });
      return;
    }
    logger.error(error);
    res.status(500).json({ code: "INTERNAL_ERROR" });
  }
});

router.get("/analytics", requireAuth, requirePermission("inventory:read"), async (req: Request, res: Response) => {
  try {
    const project = String(req.query.project ?? "ALL").trim();
    const category = String(req.query.category ?? "ALL").trim();
    const days = String(req.query.days ?? "180").trim();

    const payload = await cachedReadModel(`analytics|${project}|${category}|${days}`, () =>
      computeInventoryAnalytics({ project, category, days })
    );

    res.json(payload);
  } catch (error) {
    logger.error(error, "Failed to compute inventory analytics");
    res.status(500).json({ code: "INTERNAL_ERROR", message: "Failed to compute inventory analytics" });
  }
});

// POST /google-sheets/sync - Backup ROMS inventory to Google Sheets backup
router.post("/google-sheets/sync", requireAuth, requireRole(Role.ADMIN, Role.RESEARCH_ADMIN), async (req, res) => {
  try {
    const result = await GoogleSheetsSyncService.pushFullBackup(prisma);
    res.json({
      success: true,
      message: `Successfully backed up ROMS inventory to Google Sheets (${result.backedUpItems} items backed up).`,
      backedUpItems: result.backedUpItems,
    });
  } catch (error: any) {
    logger.error(error);
    res.status(500).json({
      code: "SYNC_ERROR",
      message: error.message || "Failed to backup to Google Sheets.",
    });
  }
});

// ─── Inter-Project Loans & Project Stock Ledger ──────────────────────────────

/**
 * Organisational policy: which named staff approve loans for each lending project.
 * Names are resolved to real user accounts (exact display-name match, approval
 * permission required) when a loan is created; authorization is then checked
 * by user ID, never by fuzzy name matching.
 */
export function getApproverForProjectFallback(project?: string | null): string {
  if (!project) return "Assalif Demissew";
  const p = project.toUpperCase().trim();
  const tokens = new Set(p.split(/[^A-Z0-9]+/).filter(Boolean));
  const has = (word: string) => tokens.has(word) || p.replace(/[^A-Z0-9]/g, "").includes(word) && word.length >= 5;

  if (has("COMMON")) return "Alemayehu Godana, Assalif Demissew";
  if (has("VECTOR")) return "Assalif Demissew";
  if (has("PARASITE") || has("PARACITE")) return "Alemayehu Godana";
  if (has("TMDA")) return "Migbaru Kefallew";
  if (tokens.has("TES")) return "Alemayehu Godana, Migbaru Kefallew, Wakweya Chali";
  if (has("ANOSTEP")) return "Assalif Demissew";
  if (has("PVSTATEM") || has("PVSERO")) return "Tilahun Ketema, Tadele Emiru";
  if (tokens.has("CDC")) return "Assalif Demissew";
  if (tokens.has("GOV") || tokens.has("GOVT") || has("GOVERNMENT")) return "Assalif Demissew, Tegbar Getahun, Tadele Emiru";
  if (has("DRIVAX")) return "Wakweya Chali";
  if (has("HAMMS")) return "Alemayehu Godana, Assalif Demissew";
  return "Assalif Demissew";
}

/** Resolve the approvers of a loan for `lenderProject` to real user accounts. */
export async function resolveLoanApprovers(lenderProject: string): Promise<ResolvedApprover[]> {
  const result = new Map<string, ResolvedApprover>();
  const policyNames = getApproverForProjectFallback(lenderProject).split(",").map((n) => n.trim()).filter(Boolean);
  const named = await prisma.user.findMany({
    where: { OR: policyNames.map((n) => ({ displayName: { equals: n, mode: "insensitive" as const } })) },
    select: { id: true, displayName: true, email: true, roles: true, permissions: true },
  });
  for (const u of named) {
    if (userCan(u, "inventory:approve")) {
      result.set(u.id, { id: u.id, displayName: u.displayName || u.email, email: u.email });
    }
  }
  // Project-specific approvers (Study PI, staff assigned to the project with an approval role).
  // The generic administrator fallback is used only when nobody else could be resolved;
  // administrators can decide any loan through their role regardless.
  const projectApprovers = await resolveApproversForProject(lenderProject, { adminFallback: false });
  projectApprovers.forEach((a) => result.set(a.id, a));
  if (result.size === 0) {
    (await resolveApproversForProject(null)).forEach((a) => result.set(a.id, a));
  }
  return Array.from(result.values());
}

/** Loan approver check: ID-based (via isUserAuthorizedForApprovers); admins/managers always allowed. */
export function isUserApproverForProject(
  user: { id?: string | null; displayName?: string | null; email?: string | null; roles?: string[]; permissions?: string[] } | null | undefined,
  project?: string | null,
  approverField?: string | null
): boolean {
  if (!user) return false;
  return isUserAuthorizedForApprovers(user, approverField || "", project);
}

async function generateLoanCode(attempt: number): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `LN-${year}-`;
  const last = await prisma.projectLoan.findFirst({
    where: { loanCode: { startsWith: prefix } },
    orderBy: { loanCode: "desc" },
    select: { loanCode: true },
  });
  const lastNum = last ? parseInt(last.loanCode.slice(prefix.length), 10) || 0 : 0;
  return `${prefix}${String(lastNum + 1 + attempt).padStart(4, "0")}`;
}

/** Creates a loan with a unique sequential code, retrying if two users submit at the same moment. */
async function createLoanWithCode(data: Record<string, unknown>) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const loanCode = await generateLoanCode(attempt);
    try {
      return await prisma.projectLoan.create({ data: { ...data, loanCode } as any, include: { stockItem: true } });
    } catch (err: any) {
      if (err?.code === "P2002") continue;
      throw err;
    }
  }
  throw new Error("LOAN_CODE_EXHAUSTED");
}

// GET /domains/inventory/project-stock - Get real-time stock balance held by each project
router.get("/project-stock", requireAuth, requirePermission("inventory:read"), async (req: Request, res: Response) => {
  const project = String(req.query.project ?? "").trim();
  const stockItemId = String(req.query.stockItemId ?? "").trim();

  // Aggregate per (item, project) in PostgreSQL instead of loading every movement into memory
  const itemFilter = stockItemId ? Prisma.sql`AND m."stockItemId" = ${stockItemId}` : Prisma.empty;
  const projectFilter = project && project !== "ALL"
    ? Prisma.sql`AND LOWER(COALESCE(NULLIF(TRIM(m."projectFor"), ''), NULLIF(TRIM(m."destination"), ''), 'General Stock')) = LOWER(${project})`
    : Prisma.empty;
  const [grouped, activeLoans] = await Promise.all([
    prisma.$queryRaw<Array<{ stockItemId: string; project: string; name: string; sku: string; unit: string | null; category: string | null; totalCheckIn: bigint | number; totalCheckOut: bigint | number }>>`
      SELECT m."stockItemId", s.name, s.sku, s.unit, s.category,
             COALESCE(NULLIF(TRIM(m."projectFor"), ''), NULLIF(TRIM(m."destination"), ''), 'General Stock') AS project,
             COALESCE(SUM(m.quantity) FILTER (WHERE m."movementType" = 'CHECK_IN' AND m.status = 'APPROVED'), 0) AS "totalCheckIn",
             COALESCE(SUM(m.quantity) FILTER (WHERE m."movementType" = 'CHECK_OUT' AND m.status IN ('APPROVED','PARTIAL')), 0) AS "totalCheckOut"
      FROM "InventoryMovement" m JOIN "StockItem" s ON s.id = m."stockItemId"
      WHERE 1=1 ${itemFilter} ${projectFilter}
      GROUP BY m."stockItemId", s.name, s.sku, s.unit, s.category, 6`,
    prisma.projectLoan.findMany({
      where: {
        status: "APPROVED",
        ...(stockItemId ? { stockItemId } : {}),
      },
    }),
  ]);
  const movements = grouped.map((g) => ({ ...g, totalCheckIn: Number(g.totalCheckIn), totalCheckOut: Number(g.totalCheckOut) }));

  const map = new Map<string, {
    stockItemId: string;
    project: string;
    name: string;
    sku: string;
    unit: string;
    category: string;
    totalCheckIn: number;
    totalCheckOut: number;
    loanedOut: number;
    loanedIn: number;
    availableBalance: number;
  }>();

  for (const m of movements) {
    map.set(`${m.stockItemId}__${m.project}`, {
      stockItemId: m.stockItemId,
      project: m.project,
      name: m.name || "Unknown",
      sku: m.sku || "—",
      unit: m.unit || "units",
      category: m.category || "General",
      totalCheckIn: m.totalCheckIn,
      totalCheckOut: m.totalCheckOut,
      loanedOut: 0,
      loanedIn: 0,
      availableBalance: 0,
    });
  }

  for (const l of activeLoans) {
    if (stockItemId && l.stockItemId !== stockItemId) continue;
    const lenderKey = `${l.stockItemId}__${l.lenderProject}`;
    if (map.has(lenderKey)) {
      const cur = map.get(lenderKey)!;
      cur.loanedOut += Math.max(0, Number(l.approvedQuantity || l.requestedQuantity || 0) - Number(l.returnedQuantity || 0));
    }
    const borrowerKey = `${l.stockItemId}__${l.borrowerProject}`;
    if (map.has(borrowerKey)) {
      const cur = map.get(borrowerKey)!;
      cur.loanedIn += Math.max(0, Number(l.approvedQuantity || l.requestedQuantity || 0) - Number(l.returnedQuantity || 0));
    }
  }

  const result = Array.from(map.values())
    .map((row) => ({
      ...row,
      availableBalance: Math.max(0, row.totalCheckIn - row.totalCheckOut - row.loanedOut + row.loanedIn),
    }))
    .filter((row) => row.availableBalance > 0);

  res.json({ data: result });
});

// GET /domains/inventory/loans - List all inter-project loan requests
router.get("/loans", requireAuth, requirePermission("inventory:read"), async (req: Request, res: Response) => {
  const status = String(req.query.status ?? "").trim();
  const project = String(req.query.project ?? "").trim();
  const search = String(req.query.search ?? "").trim();

  const where: any = {};
  if (status && status !== "ALL") {
    where.status = status;
  }
  if (project && project !== "ALL") {
    where.OR = [
      { borrowerProject: { equals: project, mode: "insensitive" } },
      { lenderProject: { equals: project, mode: "insensitive" } },
    ];
  }
  if (search) {
    where.AND = [
      ...(where.AND || []),
      {
        OR: [
          { loanCode: { contains: search, mode: "insensitive" } },
          { requestedBy: { contains: search, mode: "insensitive" } },
          { stockItem: { name: { contains: search, mode: "insensitive" } } },
          { stockItem: { sku: { contains: search, mode: "insensitive" } } },
          { borrowerProject: { contains: search, mode: "insensitive" } },
          { lenderProject: { contains: search, mode: "insensitive" } },
        ],
      },
    ];
  }

  const loans = await prisma.projectLoan.findMany({
    where,
    include: {
      stockItem: {
        select: { id: true, sku: true, name: true, unit: true, category: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  res.json({ data: loans, total: loans.length });
});

// GET /domains/inventory/loans/pending-count - Pending loans requiring user's decision
router.get("/loans/pending-count", requireAuth, requirePermission("inventory:read"), async (req: Request, res: Response) => {
  const user = req.user;
  const userRoles = user?.roles ?? [];
  const isAdmin = isInventoryManager(user) || (userRoles.includes(Role.ADMIN) && !isInventoryViewOnly(user));

  const pendingLoans = await prisma.projectLoan.findMany({
    where: { status: "PENDING" },
    select: { id: true, lenderProject: true, requestedTo: true },
  });

  if (isAdmin) {
    res.json({ count: pendingLoans.length });
    return;
  }

  let userDisplayName = ((user as any)?.displayName ?? "").toLowerCase().trim();
  const userEmail = (user?.email ?? "").toLowerCase().trim();
  if (!userDisplayName && user?.id) {
    const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } });
    if (dbUser?.displayName) userDisplayName = dbUser.displayName.toLowerCase().trim();
  }

  const userWithDisplayName = { ...user, displayName: userDisplayName };

  void userEmail;
  const count = pendingLoans.filter((loan) => isUserApproverForProject(userWithDisplayName, loan.lenderProject, loan.requestedTo)).length;

  res.json({ count });
});

// POST /domains/inventory/loans - Create new inter-project loan request (single or batch)
router.post("/loans", requireAuth, requirePermission("inventory:request"), async (req: Request, res: Response) => {
  const isBatch = Array.isArray(req.body?.items);
  const parsed = isBatch ? CreateProjectLoanBatchSchema.safeParse(req.body) : CreateProjectLoanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const items = isBatch ? (parsed.data as any).items as any[] : [parsed.data as any];
  if (items.length > 100) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "At most 100 loan items per submission" });
    return;
  }

  // Validate every line before creating anything (no half-created batches)
  const stockItems = new Map<string, any>();
  for (const item of items) {
    if (item.borrowerProject.trim().toLowerCase() === item.lenderProject.trim().toLowerCase()) {
      res.status(400).json({ code: "INVALID_PROJECT", message: "Borrowing project and lending project cannot be the same" });
      return;
    }
    for (const proj of [item.borrowerProject, item.lenderProject]) {
      if (!(await projectExists(prisma, proj))) {
        res.status(400).json({ code: "INVALID_PROJECT", message: `Project "${proj}" is not recognized in master data or active projects.` });
        return;
      }
    }
    const stockItem = stockItems.get(item.stockItemId) ?? await prisma.stockItem.findUnique({ where: { id: item.stockItemId } });
    if (!stockItem) {
      res.status(404).json({ code: "ITEM_NOT_FOUND", message: `Stock item not found for id ${item.stockItemId}` });
      return;
    }
    stockItems.set(item.stockItemId, stockItem);
    if (item.dueDate && Number.isNaN(new Date(item.dueDate).getTime())) {
      res.status(400).json({ code: "VALIDATION_ERROR", message: "dueDate is not a valid date" });
      return;
    }
  }

  const requesterName = req.user?.displayName || req.user?.email || "Unknown Requester";
  const createdLoans = [];
  for (const item of items) {
    const stockItem = stockItems.get(item.stockItemId);
    const approvers = await resolveLoanApprovers(item.lenderProject);
    const requestedToStr = formatApproversField(approvers);

    const loan = await createLoanWithCode({
      stockItemId: item.stockItemId,
      borrowerProject: item.borrowerProject.trim(),
      lenderProject: item.lenderProject.trim(),
      requestedBy: requesterName,
      requestedTo: requestedToStr,
      requestedQuantity: item.requestedQuantity,
      dueDate: item.dueDate ? new Date(item.dueDate) : null,
      requestNotes: item.requestNotes ? String(item.requestNotes).trim().slice(0, 1000) : null,
      status: "PENDING",
    });

    for (const approver of approvers) {
      try {
        await prisma.notification.create({
          data: {
            userId: approver.id,
            kind: "IN_APP",
            title: `Inter-Project Loan Request: ${loan.loanCode}`,
            body: `${loan.requestedBy} requested to loan ${item.requestedQuantity} ${stockItem.unit} of ${stockItem.name} from ${item.lenderProject} to ${item.borrowerProject}.`,
          },
        });
      } catch (notifErr) {
        logger.warn(notifErr, `Failed to deliver notification to approver ${approver.email}`);
      }
    }

    await createAuditEntry({
      action: "CREATE",
      entityType: "ProjectLoan",
      entityId: loan.id,
      userId: req.user?.id,
      afterJson: {
        operation: "inventory:loan:requested",
        loanCode: loan.loanCode,
        stockItemId: item.stockItemId,
        borrowerProject: item.borrowerProject,
        lenderProject: item.lenderProject,
        requestedQuantity: item.requestedQuantity,
        requestedBy: loan.requestedBy,
        requestedTo: requestedToStr,
      },
      ip: req.ip,
      userAgent: req.get("user-agent"),
    });
    createdLoans.push(loan);
  }

  if (isBatch) {
    res.status(201).json({ data: createdLoans, count: createdLoans.length, message: `Successfully submitted ${createdLoans.length} inter-project loan request(s)` });
  } else {
    res.status(201).json({ data: createdLoans[0], message: "Inter-project loan request created successfully" });
  }
});

// POST /domains/inventory/loans/:id/decision - Approve or Reject inter-project loan
router.post("/loans/:id/decision", requireAuth, requirePermission("inventory:approve"), async (req: Request, res: Response) => {
  const { id } = req.params;
  const parsed = ProjectLoanDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const { status, approvedQuantity, decisionNotes } = parsed.data;

  const existing = await prisma.projectLoan.findUnique({ where: { id }, include: { stockItem: true } });
  if (!existing) {
    res.status(404).json({ code: "NOT_FOUND", message: "Loan record not found" });
    return;
  }
  if (existing.status !== "PENDING") {
    res.status(400).json({ code: "INVALID_STATE", message: `Loan is already ${existing.status}` });
    return;
  }

  if (!isUserApproverForProject(req.user, existing.lenderProject, existing.requestedTo)) {
    res.status(403).json({
      code: "FORBIDDEN",
      message: `You are not an assigned approver for loan requests from project "${existing.lenderProject}".`,
    });
    return;
  }

  let finalApprovedQty = 0;
  if (status === "APPROVED") {
    const asked = typeof approvedQuantity === "number" && approvedQuantity > 0 ? Math.floor(approvedQuantity) : existing.requestedQuantity;
    if (asked > existing.requestedQuantity) {
      res.status(400).json({ code: "VALIDATION_ERROR", message: `Approved quantity cannot exceed the requested quantity (${existing.requestedQuantity}).` });
      return;
    }
    finalApprovedQty = asked;
  }

  // Conditional update: only one approver can decide a pending loan
  const result = await prisma.projectLoan.updateMany({
    where: { id, status: "PENDING" },
    data: {
      status,
      approvedQuantity: finalApprovedQty,
      decisionNotes: decisionNotes ? decisionNotes.trim().slice(0, 1000) : null,
      decisionAt: new Date(),
    },
  });
  if (result.count === 0) {
    res.status(409).json({ code: "CONFLICT", message: "This loan was decided by someone else a moment ago." });
    return;
  }
  const updated = await prisma.projectLoan.findUnique({ where: { id }, include: { stockItem: true } });

  await createAuditEntry({
    action: "UPDATE",
    entityType: "ProjectLoan",
    entityId: id,
    userId: req.user?.id,
    beforeJson: { status: existing.status },
    afterJson: {
      operation: `inventory:loan:${status.toLowerCase()}`,
      loanCode: existing.loanCode,
      status,
      approvedQuantity: finalApprovedQty,
      decisionNotes,
      decidedBy: req.user?.displayName || req.user?.email,
    },
    ip: req.ip,
    userAgent: req.get("user-agent"),
  });

  res.json({ data: updated, message: `Loan request has been ${status.toLowerCase()}` });
});

// PATCH /domains/inventory/loans/:id/return - Lender marks loaned items as returned
router.patch("/loans/:id/return", requireAuth, requirePermission("inventory:approve"), async (req: Request, res: Response) => {
  const { id } = req.params;
  const parsed = ReturnProjectLoanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const { returnedQuantity, returnNotes } = parsed.data;

  const existing = await prisma.projectLoan.findUnique({ where: { id }, include: { stockItem: true } });
  if (!existing) {
    res.status(404).json({ code: "NOT_FOUND", message: "Loan record not found" });
    return;
  }
  if (existing.status !== "APPROVED") {
    res.status(400).json({ code: "INVALID_STATE", message: "Only approved / active loans can be returned" });
    return;
  }
  if (!isUserApproverForProject(req.user, existing.lenderProject, existing.requestedTo)) {
    res.status(403).json({
      code: "FORBIDDEN",
      message: `Only the lending project approver for "${existing.lenderProject}" or an inventory manager can confirm the return of loaned items.`,
    });
    return;
  }

  const approvedTotal = existing.approvedQuantity || existing.requestedQuantity;
  const alreadyReturned = existing.returnedQuantity || 0;
  const outstanding = Math.max(0, approvedTotal - alreadyReturned);
  const thisReturn = typeof returnedQuantity === "number" && returnedQuantity > 0 ? Math.floor(returnedQuantity) : outstanding;
  if (thisReturn > outstanding) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: `Returned quantity cannot exceed the outstanding quantity (${outstanding}).` });
    return;
  }
  const newReturnedTotal = alreadyReturned + thisReturn;
  const fullyReturned = newReturnedTotal >= approvedTotal;
  const returnedBy = req.user?.displayName || req.user?.email || "Lender Manager";

  const result = await prisma.projectLoan.updateMany({
    where: { id, status: "APPROVED", returnedQuantity: existing.returnedQuantity },
    data: {
      status: fullyReturned ? "RETURNED" : "APPROVED",
      returnedQuantity: newReturnedTotal,
      returnNotes: [existing.returnNotes, returnNotes ? returnNotes.trim().slice(0, 1000) : null].filter(Boolean).join(" | ") || null,
      returnedAt: new Date(),
      returnedBy,
    },
  });
  if (result.count === 0) {
    res.status(409).json({ code: "CONFLICT", message: "This loan was updated by someone else a moment ago. Please refresh." });
    return;
  }
  const updated = await prisma.projectLoan.findUnique({ where: { id }, include: { stockItem: true } });

  await createAuditEntry({
    action: "UPDATE",
    entityType: "ProjectLoan",
    entityId: id,
    userId: req.user?.id,
    afterJson: {
      operation: "inventory:loan:returned",
      loanCode: existing.loanCode,
      returnedQuantity: thisReturn,
      totalReturned: newReturnedTotal,
      fullyReturned,
      returnedBy,
      returnNotes,
    },
    ip: req.ip,
    userAgent: req.get("user-agent"),
  });

  res.json({ data: updated, message: fullyReturned ? "Loan items successfully recorded as returned to lender" : `Partial return recorded (${newReturnedTotal} of ${approvedTotal})` });
});

router.get("/:id", requireAuth, requirePermission("inventory:read"), async (req, res) => {
  const item = await prisma.stockItem.findUnique({ where: { id: req.params.id } });
  if (!item) {
    res.status(404).json({ code: "NOT_FOUND" });
    return;
  }
  res.json(item);
});

router.post("/", requireAuth, requirePermission("inventory:manage"), auditMutation("StockItem", "CREATE"), async (req, res) => {
  const parsed = CreateStockItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: "VALIDATION_ERROR", errors: parsed.error.flatten() });
    return;
  }
  const { dateReceived: parsedDateReceived, ...stockItemData } = parsed.data;
  // enforce projectFor exists in master-data
  const projectForValue = String(req.body.projectFor ?? "MNTD").trim();
  if (projectForValue.length > 0) {
    const found = await projectExists(prisma, projectForValue);
    if (!found) {
      res.status(400).json({ code: "INVALID_PROJECT", message: "projectFor must exist in inventory master data" });
      return;
    }
  }
  try {
    const result = await prisma.$transaction(async (tx) => {
      const movementTx = tx as typeof tx & InventoryMovementPrisma;
      const createdItem = await tx.stockItem.create({
        data: {
          ...stockItemData,
          checkInTotal: Number(parsed.data.quantity ?? 0),
          checkOutTotal: 0,
          balancePercent: Number(parsed.data.quantity ?? 0) > 0 ? 100 : 0,
        } as never,
      });
      const movement = await movementTx.inventoryMovement.create({
        data: {
          stockItemId: createdItem.id,
          movementType: "CHECK_IN",
          quantity: createdItem.quantity,
          requestedBy: req.user?.email ?? null,
          projectFor: String(req.body.projectFor ?? "MNTD"),
          lotNumber: stockItemData.lotNumber ?? null,
          expiryDate: stockItemData.expiryDate ?? null,
          // Opening stock is always an approved receipt; the quantity is already on the shelf
          status: "APPROVED",
          remark: String(req.body.remark ?? req.body.note ?? "Opening stock").slice(0, 1000),
          occurredAt: parsedDateReceived ?? new Date(),
        },
      });
      return { createdItem, movement };
    });

    // Non-blocking Google Sheets sync in background
    GoogleSheetsSyncService.syncStockItem({
      sku: result.createdItem.sku,
      name: result.createdItem.name,
      category: result.createdItem.category,
      unit: result.createdItem.unit,
      quantity: result.createdItem.quantity,
      minThreshold: result.createdItem.minThreshold,
      checkInTotal: result.createdItem.checkInTotal,
      checkOutTotal: result.createdItem.checkOutTotal,
    });

    GoogleSheetsSyncService.syncMovement({
      id: result.movement.id,
      stockItemSku: result.createdItem.sku,
      stockItemName: result.createdItem.name,
      movementType: "CHECK_IN",
      quantity: result.movement.quantity,
      requestedBy: result.movement.requestedBy,
      projectFor: result.movement.projectFor,
      status: result.movement.status,
      remark: result.movement.remark,
      occurredAt: result.movement.occurredAt,
    });

    res.status(201).json(result.createdItem);
  } catch (err: any) {
    if (err?.code === "P2002") {
      res.status(409).json({ code: "SKU_EXISTS", message: "An item with this SKU already exists." });
      return;
    }
    logger.error(err);
    res.status(500).json({ code: "INTERNAL_ERROR" });
  }
});

router.post("/bulk-checkout", requireAuth, requirePermission("inventory:check-out"), async (req: Request, res: Response) => {
  const parsed = BulkCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
  }
  const { items } = parsed.data;
  if (items.length > 200) {
    return res.status(400).json({ code: "VALIDATION_ERROR", error: "At most 200 items per check-out" });
  }
  for (const it of items) {
    const proj = String(it.projectFor ?? "MNTD").trim() || "MNTD";
    if (!(await projectExists(prisma, proj))) {
      return res.status(400).json({ code: "INVALID_PROJECT", error: `Project "${proj}" is not recognized in master data or active projects.` });
    }
  }

  // Sort items by stockItemId to avoid database deadlock in concurrent transactions
  const sortedItems = [...items].sort((a, b) => {
    const idA = String(a.stockItemId || "");
    const idB = String(b.stockItemId || "");
    return idA.localeCompare(idB);
  });

  try {
    // Row locks (SELECT ... FOR UPDATE) serialise access per item; READ COMMITTED + retry
    // avoids the spurious serialization failures SERIALIZABLE produced under parallel use.
    const results = await withTxRetry(() => prisma.$transaction(async (tx) => {
      const movementTx = tx as typeof tx & InventoryMovementPrisma;
      const updatedItems = [];
      const createdMovements = [];

      for (const cartItem of sortedItems) {
        const { stockItemId, quantity, projectFor, requestedBy: staffName, remark } = cartItem;
        if (!stockItemId || !quantity || quantity <= 0) {
          throw new Error(`INVALID_ITEM_PARAMS:${stockItemId}`);
        }

        // 1. Lock the StockItem row exclusively with FOR UPDATE to prevent concurrent checkouts
        const stockRows = await tx.$queryRaw<any[]>(
          Prisma.sql`SELECT * FROM "StockItem" WHERE id = ${stockItemId} FOR UPDATE`
        );
        const existing = stockRows[0];
        if (!existing) {
          throw new Error(`ITEM_NOT_FOUND:${stockItemId}`);
        }

        const currentQty = Number(existing.quantity ?? 0);
        if (quantity > currentQty) {
          throw new Error(`INSUFFICIENT_STOCK:${existing.name}`);
        }

        // 2. Lot allocation: requested lot or FEFO; never from expired lots
        const suppliedLot = toStringOrUndefined(cartItem.lotNumber) ?? null;
        const allocations = await allocateLots(tx, existing, quantity, suppliedLot, { allowSplit: true });

        // 3. Atomic conditional decrement on StockItem:
        const updateResult = await tx.stockItem.updateMany({
          where: { id: stockItemId, quantity: { gte: quantity } },
          data: {
            quantity: { decrement: quantity },
            checkOutTotal: { increment: quantity },
          },
        });
        if (updateResult.count === 0) {
          throw new Error(`INSUFFICIENT_STOCK:${existing.name}`);
        }

        const updated = await tx.stockItem.findUnique({ where: { id: stockItemId } });
        if (!updated) {
          throw new Error(`ITEM_NOT_FOUND:${stockItemId}`);
        }

        const totalIn = Number(updated.checkInTotal ?? 0);
        const currentBal = Number(updated.quantity ?? 0);
        const finalBalancePercent = totalIn > 0 ? (currentBal / totalIn) * 100 : 0;
        await tx.stockItem.update({
          where: { id: stockItemId },
          data: { balancePercent: finalBalancePercent },
        });

        const checkoutUnit = toStringOrUndefined(cartItem.unit) ?? existing.unit ?? "units";
        const baseRemark = String(remark ?? "Bulk checkout").slice(0, 900);
        // One movement per lot actually issued, so each lot's ledger balance stays correct
        for (const allocation of allocations) {
          const movement = await movementTx.inventoryMovement.create({
            data: {
              stockItemId: updated.id,
              movementType: "CHECK_OUT",
              quantity: allocation.quantity,
              unit: checkoutUnit,
              requestedBy: req.user?.email ?? null,
              destination: String(projectFor ?? "MNTD"),
              recipient: String(staffName ?? "").trim() || null,
              projectFor: String(projectFor ?? "MNTD"),
              lotNumber: allocation.lotNumber,
              expiryDate: allocation.expiryDate,
              status: "APPROVED",
              remark: allocations.length > 1
                ? `${baseRemark} [Split ${allocation.quantity} of ${quantity} from ${allocation.lotNumber ? `lot ${allocation.lotNumber}` : "untagged stock"}]`
                : baseRemark,
              occurredAt: new Date(),
            },
          });
          createdMovements.push({ ...movement, stockItem: updated });
        }

        updatedItems.push(updated);
      }

      // Durable atomic transaction audit log
      await createAuditEntryTx(tx, {
        userId: req.user?.id,
        entityType: "InventoryMovement",
        entityId: createdMovements[0]?.id || "bulk-checkout",
        action: "CREATE",
        afterJson: {
          operation: "BULK_CHECKOUT",
          itemCount: createdMovements.length,
          items: sortedItems.map((it) => ({
            stockItemId: it.stockItemId,
            quantity: it.quantity,
            projectFor: it.projectFor,
            recipient: it.requestedBy,
          })),
        },
        ip: req.ip,
        userAgent: req.get("user-agent"),
      });

      return { updatedItems, createdMovements };
    }, { timeout: 30000 }));

    // Sync to Google Sheets asynchronously in background
    results.createdMovements.forEach((mov) => {
      GoogleSheetsSyncService.syncStockItem({
        sku: mov.stockItem.sku,
        name: mov.stockItem.name,
        category: mov.stockItem.category,
        unit: mov.stockItem.unit,
        quantity: mov.stockItem.quantity,
        minThreshold: mov.stockItem.minThreshold,
        checkInTotal: mov.stockItem.checkInTotal,
        checkOutTotal: mov.stockItem.checkOutTotal,
      });

      GoogleSheetsSyncService.syncMovement({
        id: mov.id,
        stockItemSku: mov.stockItem.sku,
        stockItemName: mov.stockItem.name,
        movementType: "CHECK_OUT",
        quantity: mov.quantity,
        unit: mov.unit || mov.stockItem.unit,
        requestedBy: mov.requestedBy,
        projectFor: mov.projectFor,
        status: mov.status,
        remark: mov.remark,
        occurredAt: mov.occurredAt,
      });
    });

    res.json({ success: true, updatedItems: results.updatedItems });
  } catch (error: any) {
    const message = error.message || "";
    if (sendStockError(res, error)) {
      return;
    }
    logger.error(error);
    if (message.startsWith("ITEM_NOT_FOUND:")) {
      return res.status(404).json({ error: "One or more items in the batch could not be found." });
    }
    res.status(500).json({ error: "Bulk checkout transaction failed." });
  }
});

router.post("/bulk-checkin", requireAuth, requirePermission("inventory:check-in"), async (req: Request, res: Response) => {
  const parsed = BulkCheckInSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const { items } = parsed.data;
  if (items.length > 200) {
    res.status(400).json({ code: "VALIDATION_ERROR", error: "At most 200 items per check-in" });
    return;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (const it of items) {
    const exp = toDateOrUndefined(it.expiryDate);
    if (exp && exp < today) {
      res.status(400).json({ code: "EXPIRED_ON_RECEIPT", error: `Expiry date ${exp.toISOString().slice(0, 10)} is in the past. Expired stock must not be received into usable inventory.` });
      return;
    }
    const received = toDateOrUndefined(it.dateReceived);
    if (received && received.getTime() > Date.now() + 24 * 3600 * 1000) {
      res.status(400).json({ code: "VALIDATION_ERROR", error: "Date received cannot be in the future." });
      return;
    }
  }

  try {
    const results = await withTxRetry(() => prisma.$transaction(async (tx) => {
      const movementTx = tx as typeof tx & InventoryMovementPrisma;
      const batchId = randomUUID();
      const updatedItems = [];
      const createdMovements = [];

      for (const cartItem of items) {
        const mode = cartItem.mode;
        if (mode !== "existing" && mode !== "new") {
          throw new Error("INVALID_MODE");
        }

        const projectFor = toStringOrUndefined(cartItem.projectFor) ?? "MNTD";
        if (!(await projectExists(tx, projectFor))) {
          throw new Error("INVALID_PROJECT");
        }

        const dateReceived = toDateOrUndefined(cartItem.dateReceived) ?? new Date();
        const remark = toStringOrUndefined(cartItem.remark) ?? toStringOrUndefined(cartItem.note) ?? (mode === "existing" ? "Stock increased" : "Opening stock");
        const lotNumber = toStringOrUndefined(cartItem.lotNumber) ?? null;
        const expiryDate = toDateOrUndefined(cartItem.expiryDate);
        const unitPrice = toNumberOrUndefined(cartItem.unitPrice) ?? null;
        const currency = toStringOrUndefined(cartItem.currency) ?? null;
        const totalPrice = toNumberOrUndefined(cartItem.totalPrice) ?? null;
        const checkInModeLabel = mode === "new" ? "New" : "Existing";

        if (mode === "existing") {
          const stockItemId = toStringOrUndefined(cartItem.stockItemId);
          if (!stockItemId) {
            throw new Error("MISSING_STOCK_ITEM_ID");
          }
          const quantity = Math.max(0, Math.floor(Number(cartItem.quantity) || 0));
          if (quantity <= 0) {
            throw new Error("INVALID_QUANTITY");
          }

          // Lock the row so concurrent check-ins/check-outs cannot overwrite each other
          const lockedRows = await tx.$queryRaw<any[]>(Prisma.sql`SELECT * FROM "StockItem" WHERE id = ${stockItemId} FOR UPDATE`);
          const existing = lockedRows[0];
          if (!existing) {
            throw new Error(`ITEM_NOT_FOUND:${stockItemId}`);
          }

          const previousQuantity = Number(existing.quantity ?? 0);
          const nextQuantity = previousQuantity + quantity;
          const nextCheckInTotal = Number(existing.checkInTotal ?? 0) + quantity;
          const nextBalancePercent = nextCheckInTotal > 0 ? (nextQuantity / nextCheckInTotal) * 100 : 0;

          // FEFO policy: do not overwrite an earlier active expiry date with a later one!
          let nextExpiryDate = existing.expiryDate;
          if (expiryDate) {
            if (!existing.expiryDate || previousQuantity === 0 || expiryDate < existing.expiryDate) {
              nextExpiryDate = expiryDate;
            }
          }
          const nextLotNumber = lotNumber || existing.lotNumber;

          const updated = await tx.stockItem.update({
            where: { id: stockItemId },
            data: {
              quantity: nextQuantity,
              checkInTotal: nextCheckInTotal,
              balancePercent: nextBalancePercent,
              expiryDate: nextExpiryDate,
              lotNumber: nextLotNumber,
            },
          });

          // Check if this item is settling an active inter-project loan
          let settleReturnQty = 0;
          let settledLoan = null;
          const settleLoanId = toStringOrUndefined(cartItem.settleLoanId);

          if (settleLoanId) {
            // Lock the loan row so two concurrent check-ins cannot both settle the same balance
            const lockedLoans = await tx.$queryRaw<any[]>(
              Prisma.sql`SELECT * FROM "ProjectLoan" WHERE id = ${settleLoanId} FOR UPDATE`
            );
            const foundLoan = lockedLoans[0] as
              | { id: string; loanCode: string; status: string; stockItemId: string; borrowerProject: string; lenderProject: string;
                  approvedQuantity: number | null; requestedQuantity: number; returnedQuantity: number | null; returnNotes: string | null }
              | undefined;
            if (foundLoan && foundLoan.status === "APPROVED" && foundLoan.stockItemId === stockItemId
              && foundLoan.borrowerProject.trim().toLowerCase() === projectFor.trim().toLowerCase()) {
              const approvedTotal = foundLoan.approvedQuantity || foundLoan.requestedQuantity;
              const alreadyReturned = foundLoan.returnedQuantity || 0;
              const remainingOwed = Math.max(0, approvedTotal - alreadyReturned);
              const requestedReturn = Math.max(1, Math.floor(Number(cartItem.settleLoanQuantity) || remainingOwed));
              settleReturnQty = Math.min(quantity, Math.min(remainingOwed, requestedReturn));

              if (settleReturnQty > 0) {
                const newReturnedTotal = alreadyReturned + settleReturnQty;
                const isFullyReturned = newReturnedTotal >= approvedTotal;
                settledLoan = await tx.projectLoan.update({
                  where: { id: foundLoan.id },
                  data: {
                    status: isFullyReturned ? "RETURNED" : "APPROVED",
                    returnedQuantity: newReturnedTotal,
                    returnedAt: new Date(),
                    returnedBy: (req.user as any)?.displayName || req.user?.email || "Check-In System",
                    returnNotes: [
                      foundLoan.returnNotes,
                      `Returned ${settleReturnQty} via Check-In by ${projectFor} on ${new Date().toISOString().slice(0, 10)}`,
                    ].filter(Boolean).join(" | "),
                  },
                });

                await createAuditEntryTx(tx, {
                  userId: req.user?.id,
                  entityType: "ProjectLoan",
                  entityId: foundLoan.id,
                  action: "UPDATE",
                  afterJson: {
                    operation: "LOAN_SETTLED_VIA_CHECKIN",
                    loanCode: foundLoan.loanCode,
                    settledQuantity: settleReturnQty,
                    newReturnedTotal,
                    status: settledLoan.status,
                    borrowerProject: foundLoan.borrowerProject,
                    lenderProject: foundLoan.lenderProject,
                    checkInProject: projectFor,
                  },
                });
              }
            }
          }

          const movementUnit = toStringOrUndefined(cartItem.unit) ?? existing.unit ?? "units";
          const movementUnitDesc = toStringOrUndefined(cartItem.unitDescription) ?? null;

          // Create movements: allocate settleReturnQty to lender, and remainder (if any) to projectFor
          if (settleReturnQty > 0 && settledLoan) {
            const lenderMovement = await movementTx.inventoryMovement.create({
              data: {
                requestBatchId: batchId,
                stockItemId,
                movementType: "CHECK_IN",
                quantity: settleReturnQty,
                unit: movementUnit,
                unitDescription: movementUnitDesc,
                unitPrice,
                currency,
                totalPrice,
                checkInMode: checkInModeLabel,
                requestedBy: req.user?.email ?? null,
                destination: settledLoan.lenderProject,
                recipient: null,
                projectFor: settledLoan.lenderProject,
                status: "APPROVED",
                lotNumber,
                expiryDate: expiryDate ?? null,
                remark: `Loan repayment from ${projectFor} (Loan: ${settledLoan.loanCode}) · ${remark}`,
                occurredAt: dateReceived,
              },
            });
            createdMovements.push({ ...lenderMovement, stockItem: updated });

            const borrowerRemainingQty = quantity - settleReturnQty;
            if (borrowerRemainingQty > 0) {
              const borrowerMovement = await movementTx.inventoryMovement.create({
                data: {
                  requestBatchId: batchId,
                  stockItemId,
                  movementType: "CHECK_IN",
                  quantity: borrowerRemainingQty,
                  unit: movementUnit,
                  unitDescription: movementUnitDesc,
                  unitPrice,
                  currency,
                  totalPrice,
                  checkInMode: checkInModeLabel,
                  requestedBy: req.user?.email ?? null,
                  destination: projectFor,
                  recipient: null,
                  projectFor,
                  status: "APPROVED",
                  lotNumber,
                  expiryDate: expiryDate ?? null,
                  remark,
                  occurredAt: dateReceived,
                },
              });
              createdMovements.push({ ...borrowerMovement, stockItem: updated });
            }
          } else {
            const movement = await movementTx.inventoryMovement.create({
              data: {
                requestBatchId: batchId,
                stockItemId,
                movementType: "CHECK_IN",
                quantity,
                unit: movementUnit,
                unitDescription: movementUnitDesc,
                unitPrice,
                currency,
                totalPrice,
                checkInMode: checkInModeLabel,
                requestedBy: req.user?.email ?? null,
                destination: projectFor,
                recipient: null,
                projectFor,
                status: "APPROVED",
                lotNumber,
                expiryDate: expiryDate ?? null,
                remark,
                occurredAt: dateReceived,
              },
            });
            createdMovements.push({ ...movement, stockItem: updated });
          }

          updatedItems.push(updated);
        } else {
          const sku = toStringOrUndefined(cartItem.sku);
          const name = toStringOrUndefined(cartItem.name) ?? toStringOrUndefined(cartItem.itemDescription);
          if (!sku || !name) {
            throw new Error("MISSING_NEW_ITEM_FIELDS");
          }
          const quantity = Math.max(0, Math.floor(Number(cartItem.quantity) || 0));
          if (quantity <= 0) {
            throw new Error("INVALID_QUANTITY");
          }

          const existingItem = await tx.stockItem.findUnique({ where: { sku } });
          if (existingItem) {
            throw new Error(`SKU_ALREADY_EXISTS:${sku}`);
          }

          const barcode = toStringOrUndefined(cartItem.barcode) ?? sku;
          const category = toStringOrUndefined(cartItem.category) ?? "General";
          const unit = toStringOrUndefined(cartItem.unit) ?? "units";
          const unitDescription = toStringOrUndefined(cartItem.unitDescription) ?? null;
          const minThreshold = typeof cartItem.minThreshold === "number" ? cartItem.minThreshold : 5;

          const createdItem = await tx.stockItem.create({
            data: {
              sku,
              barcode,
              name,
              category,
              unit,
              quantity,
              minThreshold,
              checkInTotal: quantity,
              checkOutTotal: 0,
              balancePercent: 100,
              lotNumber,
              expiryDate: expiryDate ?? null,
            } as never,
          });

          const movement = await movementTx.inventoryMovement.create({
            data: {
              requestBatchId: batchId,
              stockItemId: createdItem.id,
              movementType: "CHECK_IN",
              quantity,
              unit,
              unitDescription,
              unitPrice,
              currency,
              totalPrice,
              checkInMode: checkInModeLabel,
              requestedBy: req.user?.email ?? null,
              destination: projectFor,
              recipient: null,
              projectFor,
              status: "APPROVED",
              lotNumber,
              expiryDate: expiryDate ?? null,
              remark,
              occurredAt: dateReceived,
            },
          });

          updatedItems.push(createdItem);
          createdMovements.push({ ...movement, stockItem: createdItem });
        }
      }

      // Durable atomic transaction audit log
      await createAuditEntryTx(tx, {
        userId: req.user?.id,
        entityType: "InventoryMovement",
        entityId: createdMovements[0]?.id || "bulk-checkin",
        action: "CREATE",
        afterJson: {
          operation: "BULK_CHECKIN",
          itemCount: createdMovements.length,
          items: createdMovements.map((m) => ({
            stockItemId: m.stockItemId,
            quantity: m.quantity,
            movementType: m.movementType,
            lotNumber: m.lotNumber,
          })),
        },
        ip: req.ip,
        userAgent: req.get("user-agent"),
      });

      return { updatedItems, createdMovements };
    }, { timeout: 30000 }));

    results.createdMovements.forEach((mov) => {
      GoogleSheetsSyncService.syncStockItem({
        sku: mov.stockItem.sku,
        name: mov.stockItem.name,
        category: mov.stockItem.category,
        unit: mov.stockItem.unit,
        quantity: mov.stockItem.quantity,
        minThreshold: mov.stockItem.minThreshold,
        checkInTotal: mov.stockItem.checkInTotal,
        checkOutTotal: mov.stockItem.checkOutTotal,
      });

      GoogleSheetsSyncService.syncMovement({
        id: mov.id,
        stockItemSku: mov.stockItem.sku,
        stockItemName: mov.stockItem.name,
        movementType: "CHECK_IN",
        quantity: mov.quantity,
        unit: mov.unit || mov.stockItem.unit,
        unitDescription: mov.unitDescription,
        category: mov.stockItem.category,
        barcode: mov.stockItem.barcode,
        requestedBy: mov.requestedBy,
        projectFor: mov.projectFor,
        status: mov.status,
        remark: mov.remark,
        occurredAt: mov.occurredAt,
        expiryDate: mov.expiryDate,
        unitPrice: mov.unitPrice,
        totalPrice: mov.totalPrice,
      });
    });

    res.json({ success: true, updatedItems: results.updatedItems });
  } catch (error: any) {
    logger.error(error);
    const message = error.message || "";
    if (message === "INVALID_MODE") {
      return res.status(400).json({ error: "Invalid check-in mode. Must be 'existing' or 'new'." });
    }
    if (message === "INVALID_PROJECT") {
      return res.status(400).json({ error: "Project For must exist in inventory master data." });
    }
    if (message === "MISSING_STOCK_ITEM_ID") {
      return res.status(400).json({ error: "Stock Item ID is required for existing items." });
    }
    if (message === "INVALID_QUANTITY") {
      return res.status(400).json({ error: "Check-in quantity must be greater than zero." });
    }
    if (message === "MISSING_NEW_ITEM_FIELDS") {
      return res.status(400).json({ error: "SKU and Item Description are required for new items." });
    }
    if (message.startsWith("ITEM_NOT_FOUND:")) {
      return res.status(404).json({ error: "One or more items in the batch could not be found." });
    }
    if (message.startsWith("SKU_ALREADY_EXISTS:")) {
      return res.status(400).json({ error: `SKU '${message.split(":")[1]}' already exists.` });
    }
    if (sendStockError(res, error)) {
      return;
    }
    res.status(500).json({ error: "Bulk check-in transaction failed." });
  }
});

router.patch("/:id", requireAuth, requirePermission("inventory:manage"), auditMutation("StockItem", "UPDATE"), async (req, res) => {
  // Item details (name, SKU, category, unit, threshold, lot, expiry) may be corrected by
  // anyone holding inventory:manage (Admins, Research Admins, "Inventory Manager" / "Master Data" rights).
  // Direct quantity corrections bypass the check-in / check-out workflow, so they are restricted
  // to Admin / Research Admin roles and always require a documented reason.
  const isAdmin = ((req.user?.roles.some(r => r === Role.ADMIN || r === Role.RESEARCH_ADMIN) ?? false) || (req.user?.permissions ?? []).includes("admin:all")) && !isInventoryViewOnly(req.user);
  if (req.body.quantity !== undefined) {
    if (!isAdmin) {
      res.status(403).json({
        code: "FORBIDDEN",
        message: "Quantity changes must be submitted through the Check-In, Check-Out or Request workflow. Direct quantity corrections are restricted to administrators.",
      });
      return;
    }
    const reason = toStringOrUndefined(req.body.remark) ?? toStringOrUndefined(req.body.note) ?? toStringOrUndefined(req.body.reason);
    if (!reason || reason.length < 5) {
      res.status(400).json({ code: "REASON_REQUIRED", message: "A reason (at least 5 characters) is required for a direct stock quantity correction." });
      return;
    }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const movementTx = tx as typeof tx & InventoryMovementPrisma;
      const lockedRows = await tx.$queryRaw<any[]>(Prisma.sql`SELECT * FROM "StockItem" WHERE id = ${req.params.id} FOR UPDATE`);
      const existing = lockedRows[0];
      if (!existing) {
        return null;
      }

      const stockUpdate: Record<string, unknown> = {};
      const quantityUpdate = toNumberOrUndefined(req.body.quantity);
      const sku = toStringOrUndefined(req.body.sku);
      const sourceCode = toStringOrUndefined(req.body.sourceCode);
      const name = toStringOrUndefined(req.body.name);
      const category = toStringOrUndefined(req.body.category);
      const lotNumber = toStringOrUndefined(req.body.lotNumber);
      const unit = toStringOrUndefined(req.body.unit);
      const expiryDate = toDateOrUndefined(req.body.expiryDate);
      const minThreshold = toNumberOrUndefined(req.body.minThreshold);

      if (sku) stockUpdate.sku = sku;
      if (sourceCode) stockUpdate.sourceCode = sourceCode;
      if (name) stockUpdate.name = name;
      if (category) stockUpdate.category = category;
      if (lotNumber !== undefined) stockUpdate.lotNumber = lotNumber;
      if (unit) stockUpdate.unit = unit;
      if (expiryDate !== undefined) stockUpdate.expiryDate = expiryDate;
      if (minThreshold !== undefined) stockUpdate.minThreshold = Math.max(0, Math.floor(minThreshold));
      if (quantityUpdate !== undefined) stockUpdate.quantity = Math.max(0, Math.floor(quantityUpdate));

      // If projectFor provided, validate it exists in master-data
      const projectForProvided = toStringOrUndefined(req.body.projectFor);
      if (projectForProvided) {
        if (!(await projectExists(tx, projectForProvided))) {
          throw new Error("INVALID_PROJECT");
        }
      }

      const previousQuantity = Number(existing.quantity ?? 0);
      const nextQuantity = stockUpdate.quantity !== undefined ? Number(stockUpdate.quantity) : previousQuantity;
      const difference = nextQuantity - previousQuantity;

      if (difference > 0) {
        stockUpdate.checkInTotal = Number(existing.checkInTotal ?? 0) + difference;
      } else if (difference < 0) {
        stockUpdate.checkOutTotal = Number(existing.checkOutTotal ?? 0) + Math.abs(difference);
      }

      const nextCheckInTotal = Number(stockUpdate.checkInTotal ?? existing.checkInTotal ?? 0);
      stockUpdate.balancePercent = nextCheckInTotal > 0 ? (nextQuantity / nextCheckInTotal) * 100 : 0;

      const updated = await tx.stockItem.update({ where: { id: req.params.id }, data: stockUpdate });

      let createdMovement = null;
      if (difference !== 0) {
        createdMovement = await movementTx.inventoryMovement.create({
          data: {
            stockItemId: updated.id,
            movementType: difference > 0 ? "CHECK_IN" : "CHECK_OUT",
            quantity: Math.abs(difference),
            requestedBy: req.user?.email ?? null,
            destination: String(req.body.destination ?? req.body.projectFor ?? "MNTD"),
            recipient: String(req.body.recipient ?? "").trim() || null,
            projectFor: String(req.body.projectFor ?? "MNTD"),
            status: "APPROVED",
            remark: `Stock correction by administrator: ${String(req.body.remark ?? req.body.note ?? req.body.reason ?? "").slice(0, 900)}`,
            occurredAt: toDateOrUndefined(req.body.dateReceived ?? req.body.dateFiled) ?? new Date(),
          },
        });
      }

      return { updated, createdMovement };
    });

    if (!result) {
      res.status(404).json({ code: "NOT_FOUND" });
      return;
    }

    // Sync to Google Sheets asynchronously in background
    GoogleSheetsSyncService.syncStockItem({
      sku: result.updated.sku,
      name: result.updated.name,
      category: result.updated.category,
      unit: result.updated.unit,
      quantity: result.updated.quantity,
      minThreshold: result.updated.minThreshold,
      checkInTotal: result.updated.checkInTotal,
      checkOutTotal: result.updated.checkOutTotal,
    });

    if (result.createdMovement) {
      GoogleSheetsSyncService.syncMovement({
        id: result.createdMovement.id,
        stockItemSku: result.updated.sku,
        stockItemName: result.updated.name,
        movementType: result.createdMovement.movementType,
        quantity: result.createdMovement.quantity,
        requestedBy: result.createdMovement.requestedBy,
        projectFor: result.createdMovement.projectFor,
        status: result.createdMovement.status,
        remark: result.createdMovement.remark,
        occurredAt: result.createdMovement.occurredAt,
      });
    }

    res.json(result.updated);
  } catch (error: any) {
    if (error instanceof Error && error.message === "INVALID_PROJECT") {
      res.status(400).json({ code: "INVALID_PROJECT", message: "projectFor must exist in inventory master data" });
      return;
    }
    if (error?.code === "P2002") {
      res.status(409).json({ code: "SKU_EXISTS", message: "Another item already uses this SKU." });
      return;
    }
    logger.error(error);
    res.status(500).json({ code: "INTERNAL_ERROR" });
  }
});

router.delete("/:id", requireAuth, requirePermission("inventory:manage"), auditMutation("StockItem", "DELETE"), async (req, res) => {
  const target = await prisma.stockItem.findUnique({ where: { id: req.params.id }, select: { id: true } });
  if (!target) {
    res.status(404).json({ code: "NOT_FOUND", message: "Stock item not found" });
    return;
  }
  const movementCount = await prisma.inventoryMovement.count({
    where: { stockItemId: req.params.id },
  });

  if (movementCount > 0) {
    res.status(400).json({
      code: "HAS_MOVEMENT_HISTORY",
      message: `Cannot delete stock item because it has ${movementCount} historical movement record(s). Preserving audit history is required for inventory governance.`,
    });
    return;
  }

  await prisma.stockItem.delete({ where: { id: req.params.id } });
  res.json({ ok: true, id: req.params.id });
});

export default router;
