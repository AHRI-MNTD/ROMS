import { describe, expect, it } from "vitest";
import { allocateLot, allocateLots, escapeHtml } from "./inventory.routes";
import { isDisbursedRemark } from "./inventory.analytics";

function fakeTx(ins: any[], outs: any[]) {
  return {
    inventoryMovement: {
      groupBy: async (args: any) => (args.where.movementType === "CHECK_IN" ? ins : outs),
    },
  };
}
const future = new Date(Date.now() + 90 * 86400000);
const soon = new Date(Date.now() + 10 * 86400000);
const past = new Date(Date.now() - 10 * 86400000);
const lotIn = (lot: string, qty: number, exp: Date | null) => ({ lotNumber: lot, _sum: { quantity: qty }, _min: { expiryDate: exp } });
const lotOut = (lot: string, qty: number) => ({ lotNumber: lot, _sum: { quantity: qty } });

describe("Stock lot allocation (FEFO)", () => {
  it("picks the earliest-expiring unexpired lot that covers the quantity", async () => {
    const tx = fakeTx([lotIn("LATE", 10, future), lotIn("EARLY", 10, soon)], []);
    const r = await allocateLot(tx, { id: "i", name: "X", quantity: 20 }, 5);
    expect(r.lotNumber).toBe("EARLY");
  });

  it("does not lock out untagged stock once lot-tagged stock is exhausted", async () => {
    const tx = fakeTx([lotIn("L-A", 5, future)], [lotOut("L-A", 5)]);
    const r = await allocateLot(tx, { id: "i", name: "X", quantity: 10 }, 3);
    expect(r.lotNumber).toBeNull();
  });

  it("never issues stock from expired lots", async () => {
    const tx = fakeTx([lotIn("OLD", 10, past)], []);
    await expect(allocateLot(tx, { id: "i", name: "X", quantity: 10 }, 1)).rejects.toThrow(/INSUFFICIENT_UNEXPIRED_STOCK/);
  });

  it("validates explicitly requested lots", async () => {
    const tx = fakeTx([lotIn("A", 2, future), lotIn("OLD", 5, past)], []);
    await expect(allocateLot(tx, { id: "i", name: "X", quantity: 7 }, 3, "A")).rejects.toThrow(/INSUFFICIENT_LOT_BALANCE/);
    await expect(allocateLot(tx, { id: "i", name: "X", quantity: 7 }, 1, "OLD")).rejects.toThrow(/EXPIRED_LOT/);
    await expect(allocateLot(tx, { id: "i", name: "X", quantity: 7 }, 1, "NOPE")).rejects.toThrow(/UNKNOWN_LOT/);
  });
});

describe("Multi-lot allocation", () => {
  it("refuses to silently split a single approval across lots", async () => {
    const tx = fakeTx([lotIn("A", 4, soon), lotIn("B", 4, future)], []);
    await expect(allocateLot(tx, { id: "i", name: "X", quantity: 8 }, 6)).rejects.toThrow(/LOT_SPLIT_REQUIRED/);
  });

  it("splits a check-out across lots in FEFO order, keeping lot balances exact", async () => {
    const tx = fakeTx([lotIn("B", 4, future), lotIn("A", 4, soon)], []);
    const r = await allocateLots(tx, { id: "i", name: "X", quantity: 10 }, 9, null, { allowSplit: true });
    expect(r.map((a) => [a.lotNumber, a.quantity])).toEqual([["A", 4], ["B", 4], [null, 1]]);
    expect(r.reduce((s, a) => s + a.quantity, 0)).toBe(9);
  });

  it("does not count expired lots toward a split", async () => {
    const tx = fakeTx([lotIn("OLD", 5, past), lotIn("A", 3, future)], []);
    await expect(allocateLots(tx, { id: "i", name: "X", quantity: 8 }, 4, null, { allowSplit: true })).rejects.toThrow(/INSUFFICIENT_UNEXPIRED_STOCK/);
  });
});

describe("Disbursement state", () => {
  it("reads the most recent disbursement tag", () => {
    expect(isDisbursedRemark("Approved · [DISBURSED on 2026-12-22 by A]")).toBe(true);
    expect(isDisbursedRemark("Approved · [DISBURSED on 2026-12-22 by A] · [DISBURSEMENT_REVERSED on 2026-12-22 by B: wrong]")).toBe(false);
    expect(isDisbursedRemark("x [DISBURSED on 1] · [DISBURSEMENT_REVERSED on 2: r] · [DISBURSED on 3]")).toBe(true);
    expect(isDisbursedRemark("Approved")).toBe(false);
  });
});

describe("HTML escaping", () => {
  it("neutralises markup in user-supplied email fields", () => {
    expect(escapeHtml('<a href="x">hi</a>')).toBe("&lt;a href=&quot;x&quot;&gt;hi&lt;/a&gt;");
  });
});
