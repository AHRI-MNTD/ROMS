import { describe, expect, it } from "vitest";
import {
  buildInventoryAnalyticsPayload,
  cleanApproverDisplay,
  isDisbursedRemark,
  parseDaysOption,
  type AnalyticsLoanInput,
  type AnalyticsMovementInput,
  type AnalyticsStockItemInput,
} from "./inventory.analytics";

const NOW = new Date("2026-12-15T12:00:00.000Z");

const sampleStockItems: AnalyticsStockItemInput[] = [
  {
    id: "item-1",
    sku: "SKU-001",
    sourceCode: "SRC-1",
    name: "PCR Master Mix",
    category: "Reagents",
    unit: "kits",
    quantity: 120,
    minThreshold: 20,
    checkInTotal: 150,
    checkOutTotal: 30,
    expiryDate: new Date("2027-01-05T00:00:00.000Z"), // 21 days ahead (0-30d)
  },
  {
    id: "item-2",
    sku: "SKU-002",
    sourceCode: "SRC-2",
    name: "Nitrile Gloves (M)",
    category: "Consumables",
    unit: "boxes",
    quantity: 8,
    minThreshold: 15,
    checkInTotal: 100,
    checkOutTotal: 92,
    expiryDate: null,
  },
  {
    id: "item-3",
    sku: "SKU-003",
    sourceCode: "SRC-3",
    name: "RNA Extraction Kit",
    category: "Reagents",
    unit: "kits",
    quantity: 0,
    minThreshold: 5,
    checkInTotal: 40,
    checkOutTotal: 40,
    expiryDate: new Date("2026-12-01T00:00:00.000Z"), // expired, qty 0 -> excluded from on-hand expired
  },
  {
    id: "item-4",
    sku: "SKU-004",
    sourceCode: "SRC-4",
    name: "Expired Buffer",
    category: "Reagents",
    unit: "bottles",
    quantity: 12,
    minThreshold: 4,
    checkInTotal: 12,
    checkOutTotal: 0,
    expiryDate: new Date("2026-12-01T00:00:00.000Z"), // expired with stock > 0
  },
];

const sampleMovements: AnalyticsMovementInput[] = [
  {
    id: "m-1",
    requestBatchId: null,
    stockItemId: "item-1",
    movementType: "CHECK_IN",
    quantity: 100,
    requestedQuantity: 100,
    destination: null,
    recipient: null,
    requestedBy: "Procurement Lead",
    projectFor: "MNTD",
    team: null,
    approver: null,
    status: "APPROVED",
    lotNumber: "LOT-A1",
    expiryDate: new Date("2027-01-05T00:00:00.000Z"),
    unit: "kits",
    unitPrice: 50,
    currency: "USD",
    totalPrice: 5000,
    remark: "Opening batch",
    occurredAt: new Date("2026-11-20T09:00:00.000Z"),
    createdAt: new Date("2026-11-20T09:00:00.000Z"),
    stockItem: sampleStockItems[0],
  },
  {
    id: "m-2",
    requestBatchId: "batch-1",
    stockItemId: "item-1",
    movementType: "CHECK_OUT",
    quantity: 30,
    requestedQuantity: 30,
    destination: "MNTD",
    recipient: "Dr. Hana",
    requestedBy: "Dr. Hana",
    projectFor: "MNTD",
    team: null,
    approver: "[APPROVER_IDS:u1] Dr. Dawit",
    status: "APPROVED",
    lotNumber: "LOT-A1",
    expiryDate: null,
    unit: "kits",
    unitPrice: null,
    currency: null,
    totalPrice: null,
    remark: "[DISBURSED on 2026-12-02 by Storekeeper]",
    occurredAt: new Date("2026-12-02T10:00:00.000Z"),
    createdAt: new Date("2026-12-02T09:00:00.000Z"),
    stockItem: sampleStockItems[0],
  },
  {
    id: "m-3",
    requestBatchId: "batch-2",
    stockItemId: "item-2",
    movementType: "CHECK_OUT",
    quantity: 10,
    requestedQuantity: 10,
    destination: "TB-GEN",
    recipient: "Selam",
    requestedBy: "Selam",
    projectFor: "TB-GEN",
    team: null,
    approver: "[APPROVER_IDS:u2] Prof. Abebe",
    status: "PENDING",
    lotNumber: null,
    expiryDate: null,
    unit: "boxes",
    unitPrice: null,
    currency: null,
    totalPrice: null,
    remark: "Urgent bench request",
    occurredAt: new Date("2026-12-10T08:00:00.000Z"),
    createdAt: new Date("2026-12-10T08:00:00.000Z"),
    stockItem: sampleStockItems[1],
  },
  {
    id: "m-4",
    requestBatchId: "batch-3",
    stockItemId: "item-2",
    movementType: "CHECK_OUT",
    quantity: 12,
    requestedQuantity: 12,
    destination: "TB-GEN",
    recipient: "Abel",
    requestedBy: "Abel",
    projectFor: "TB-GEN",
    team: null,
    approver: "[APPROVER_IDS:u2] Prof. Abebe",
    status: "APPROVED",
    lotNumber: null,
    expiryDate: null,
    unit: "boxes",
    unitPrice: null,
    currency: null,
    totalPrice: null,
    remark: "Approved, awaiting store hand-off",
    occurredAt: new Date("2026-12-14T11:00:00.000Z"),
    createdAt: new Date("2026-12-14T11:00:00.000Z"),
    stockItem: sampleStockItems[1],
  },
  {
    id: "m-5",
    requestBatchId: null,
    stockItemId: "item-2",
    movementType: "CHECK_IN",
    quantity: 40,
    requestedQuantity: 40,
    destination: null,
    recipient: null,
    requestedBy: "Procurement Lead",
    projectFor: "TB-GEN",
    team: null,
    approver: null,
    status: "APPROVED",
    lotNumber: null,
    expiryDate: null,
    unit: "boxes",
    unitPrice: 200,
    currency: "ETB",
    totalPrice: 8000,
    remark: "Restock",
    occurredAt: new Date("2026-12-01T10:00:00.000Z"),
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    stockItem: sampleStockItems[1],
  },
];

const sampleLoans: AnalyticsLoanInput[] = [
  {
    id: "loan-1",
    loanCode: "LN-001",
    stockItemId: "item-1",
    borrowerProject: "TB-GEN",
    lenderProject: "MNTD",
    requestedBy: "Selam",
    requestedTo: "Dr. Dawit",
    requestedQuantity: 15,
    approvedQuantity: 15,
    returnedQuantity: 5,
    status: "APPROVED",
    dueDate: new Date("2026-12-10T00:00:00.000Z"), // overdue as of Dec 15
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    stockItem: sampleStockItems[0],
  },
];

describe("Inventory Analytics Engine", () => {
  it("cleans approver ID tags and detects disbursed remarks accurately", () => {
    expect(cleanApproverDisplay("[APPROVER_IDS:u1,u2] Dr. Hana, Dr. Dawit")).toBe("Dr. Hana, Dr. Dawit");
    expect(cleanApproverDisplay(null)).toBe("Unassigned");
    expect(isDisbursedRemark("[DISBURSED on 2026-12-02 by Storekeeper]")).toBe(true);
    expect(isDisbursedRemark("[DISBURSEMENT_REVERSED on 2026-12-03]")).toBe(false);
    expect(isDisbursedRemark("Waiting hand-off")).toBe(false);
    expect(parseDaysOption("30")).toEqual({ days: 30, trendMonths: 3 });
    expect(parseDaysOption("all")).toEqual({ days: "all", trendMonths: 12 });
  });

  it("computes global executive metrics, pipeline bottlenecks, loans, spend, and expiry radar", () => {
    const result = buildInventoryAnalyticsPayload({
      stockItems: sampleStockItems,
      movements: sampleMovements,
      loans: sampleLoans,
      masterProjects: ["MNTD", "TB-GEN"],
      projectFilter: "ALL",
      categoryFilter: "ALL",
      daysOption: "30",
      now: NOW,
    });

    expect(result.summary.totalItems).toBe(4);
    expect(result.summary.totalQuantity).toBe(140);
    expect(result.summary.outOfStockItems).toBe(1);
    expect(result.summary.lowStockItems).toBe(1);
    expect(result.summary.expiredItems).toBe(1); // only item-4 has quantity > 0
    expect(result.summary.expiring30Days).toBe(1); // item-1
    expect(result.summary.pendingRequestsCount).toBe(1); // batch-2
    expect(result.summary.pendingUnitsRequested).toBe(10);
    expect(result.summary.approvedAwaitingDisbursement).toBe(1); // batch-3
    expect(result.summary.activeLoansCount).toBe(1);
    expect(result.summary.overdueLoansCount).toBe(1);
    expect(result.summary.activeLoanedUnits).toBe(10); // 15 - 5

    // Period (30d) check-in/out: m-1 (100 in), m-5 (40 in) => 140 in; m-2 (30 out), m-4 (12 out) => 42 out (m-3 is PENDING)
    expect(result.summary.periodCheckIn).toBe(140);
    expect(result.summary.periodCheckOut).toBe(42);
    expect(result.summary.netPeriodFlow).toBe(98);

    // Multi-currency spend
    expect(result.summary.spendByCurrency).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ currency: "USD", amount: 5000 }),
        expect.objectContaining({ currency: "ETB", amount: 8000 }),
      ])
    );

    // Live movements feed includes BOTH check-in and check-out and pending
    expect(result.liveMovements.length).toBe(5);
    expect(result.liveMovements.some((m) => m.movementType === "CHECK_IN")).toBe(true);
    expect(result.liveMovements.some((m) => m.status === "PENDING")).toBe(true);

    // Project matrix tracks MNTD & TB-GEN including loans
    const mntd = result.projectMatrix.find((p) => p.project === "MNTD");
    expect(mntd).toBeDefined();
    expect(mntd?.totalCheckIn).toBe(100);
    expect(mntd?.totalCheckOut).toBe(30);
    expect(mntd?.loanedOut).toBe(10);
    expect(mntd?.netAvailable).toBe(60); // 100 - 30 - 10
  });

  it("scopes metrics accurately when filtered by project and category", () => {
    const result = buildInventoryAnalyticsPayload({
      stockItems: sampleStockItems,
      movements: sampleMovements,
      loans: sampleLoans,
      projectFilter: "TB-GEN",
      categoryFilter: "Consumables",
      daysOption: "90",
      now: NOW,
    });

    expect(result.meta.project).toBe("TB-GEN");
    expect(result.meta.category).toBe("Consumables");
    expect(result.summary.totalItems).toBe(1); // item-2 only
    expect(result.summary.totalQuantity).toBe(28); // 40 check-in - 12 approved check-out (pending m-3 ignored)
    expect(result.summary.pendingRequestsCount).toBe(1);
    expect(result.summary.activeLoansCount).toBe(0); // loan-1 is on item-1 (Reagents), excluded by Consumables filter
    expect(result.monthlyTrends).toHaveLength(3);
  });
});
