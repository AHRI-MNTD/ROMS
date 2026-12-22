import { describe, expect, it } from "vitest";
import { Role, CreateProjectLoanSchema, ProjectLoanDecisionSchema, ReturnProjectLoanSchema } from "@roms/shared";
import { requirePermission } from "../auth/auth.middleware";
import { isUserApproverForProject, getApproverForProjectFallback } from "./inventory.routes";

function createMockReqRes(user: any, method = "POST", url = "/domains/inventory/loans") {
  const req: any = {
    user,
    method,
    baseUrl: url,
    originalUrl: url,
    headers: {},
  };
  let statusCode: number | null = null;
  let jsonBody: any = null;
  const res: any = {
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (body: any) => {
      jsonBody = body;
      return res;
    },
  };
  let nextCalled = false;
  const next = () => {
    nextCalled = true;
  };

  return { req, res, next, getStatus: () => statusCode, getBody: () => jsonBody, wasNextCalled: () => nextCalled };
}

describe("Inter-Project Item Loans - RBAC & Business Rules", () => {
  it("enforces inventory:request permission to submit loan requests", () => {
    const scientist = {
      id: "u1",
      email: "sci@roms.dev",
      roles: [Role.LAB_SCIENTIST],
      permissions: [],
    };
    const { req, res, next, wasNextCalled } = createMockReqRes(scientist, "POST", "/domains/inventory/loans");
    requirePermission("inventory:request")(req, res, next);
    expect(wasNextCalled()).toBe(true);

    const viewer = {
      id: "u_viewer",
      email: "viewer@roms.dev",
      roles: [Role.DATA_MANAGER],
      permissions: [],
    };
    const m2 = createMockReqRes(viewer, "POST", "/domains/inventory/loans");
    requirePermission("inventory:request")(m2.req, m2.res, m2.next);
    expect(m2.wasNextCalled()).toBe(false);
    expect(m2.getStatus()).toBe(403);
  });

  it("enforces inventory:approve permission for loan decisions and return confirmation", () => {
    const scientist = {
      id: "u1",
      email: "sci@roms.dev",
      roles: [Role.LAB_SCIENTIST],
      permissions: [],
    };
    const m1 = createMockReqRes(scientist, "POST", "/domains/inventory/loans/123/decision");
    requirePermission("inventory:approve")(m1.req, m1.res, m1.next);
    expect(m1.wasNextCalled()).toBe(false);
    expect(m1.getStatus()).toBe(403);

    const pi = {
      id: "u_pi",
      email: "pi@roms.dev",
      roles: [Role.PRINCIPAL_INVESTIGATOR],
      permissions: [],
    };
    const m2 = createMockReqRes(pi, "POST", "/domains/inventory/loans/123/decision");
    requirePermission("inventory:approve")(m2.req, m2.res, m2.next);
    expect(m2.wasNextCalled()).toBe(true);

    const m3 = createMockReqRes(pi, "PATCH", "/domains/inventory/loans/123/return");
    requirePermission("inventory:approve")(m3.req, m3.res, m3.next);
    expect(m3.wasNextCalled()).toBe(true);
  });

  it("validates that CreateProjectLoanSchema enforces required fields and positive quantity", () => {
    const valid = CreateProjectLoanSchema.safeParse({
      stockItemId: "stock_123",
      borrowerProject: "TES",
      lenderProject: "HAMMS",
      requestedQuantity: 5,
      dueDate: "2026-11-15",
      requestNotes: "Urgent need for sample analysis",
    });
    expect(valid.success).toBe(true);

    const invalidQty = CreateProjectLoanSchema.safeParse({
      stockItemId: "stock_123",
      borrowerProject: "TES",
      lenderProject: "HAMMS",
      requestedQuantity: 0,
    });
    expect(invalidQty.success).toBe(false);

    const missingItem = CreateProjectLoanSchema.safeParse({
      borrowerProject: "TES",
      lenderProject: "HAMMS",
      requestedQuantity: 5,
    });
    expect(missingItem.success).toBe(false);
  });

  it("validates ProjectLoanDecisionSchema and ReturnProjectLoanSchema", () => {
    const validApproval = ProjectLoanDecisionSchema.safeParse({
      status: "APPROVED",
      approvedQuantity: 5,
      decisionNotes: "Approved under standard return terms",
    });
    expect(validApproval.success).toBe(true);

    const validRejection = ProjectLoanDecisionSchema.safeParse({
      status: "REJECTED",
      decisionNotes: "Stock reserved for upcoming cohort run",
    });
    expect(validRejection.success).toBe(true);

    const invalidStatus = ProjectLoanDecisionSchema.safeParse({
      status: "PENDING",
    });
    expect(invalidStatus.success).toBe(false);

    const validReturn = ReturnProjectLoanSchema.safeParse({
      returnedQuantity: 5,
      returnNotes: "Items verified intact in original packaging",
    });
    expect(validReturn.success).toBe(true);
  });

  it("authorizes loan approvers by user ID, never by fuzzy display-name matching", () => {
    const adminUser = { id: "adm", displayName: "Super Admin", email: "admin@roms.dev", roles: [Role.ADMIN] };
    expect(isUserApproverForProject(adminUser, "HAMMS Vector", "[APPROVER_IDS:someone] Someone")).toBe(true);

    const inventoryManager = { id: "mgr", displayName: "Store Manager", email: "mgr@roms.dev", roles: [], permissions: ["inventory:Inventory Manager"] };
    expect(isUserApproverForProject(inventoryManager, "TMDA", "[APPROVER_IDS:someone] Someone")).toBe(true);

    const assalif = { id: "u_assalif", displayName: "Assalif Demissew", email: "ashifera@gmail.com", roles: [Role.PRINCIPAL_INVESTIGATOR] };
    const alemayehu = { id: "u_alem", displayName: "Alemayehu Godana", email: "alexbiology@gmail.com", roles: [Role.PRINCIPAL_INVESTIGATOR] };
    const impostor = { id: "u_fake", displayName: "Assalif Demissew Fake", email: "assalif.fake@example.com", roles: [Role.PRINCIPAL_INVESTIGATOR] };
    const unrelatedUser = { id: "u_john", displayName: "John Doe", email: "johndoe@example.com", roles: [Role.LAB_SCIENTIST] };

    const vectorLoan = "[APPROVER_IDS:u_assalif] Assalif Demissew";
    expect(isUserApproverForProject(assalif, "HAMMS Vector", vectorLoan)).toBe(true);
    expect(isUserApproverForProject(alemayehu, "HAMMS Vector", vectorLoan)).toBe(false);
    expect(isUserApproverForProject(impostor, "HAMMS Vector", vectorLoan)).toBe(false);
    expect(isUserApproverForProject(unrelatedUser, "HAMMS Vector", vectorLoan)).toBe(false);

    // Legacy loans (no IDs): exact display name only, no substring matches
    expect(isUserApproverForProject(assalif, "HAMMS Vector", "Assalif Demissew")).toBe(true);
    expect(isUserApproverForProject(impostor, "HAMMS Vector", "Assalif Demissew")).toBe(false);
    // No assigned approver at all: only admins / inventory managers
    expect(isUserApproverForProject(assalif, "HAMMS Vector", null)).toBe(false);
  });

  it("maps lending projects to the organisational approver policy without substring false positives", () => {
    expect(getApproverForProjectFallback("HAMMS Vector")).toBe("Assalif Demissew");
    expect(getApproverForProjectFallback("HAMMS(vector)")).toBe("Assalif Demissew");
    expect(getApproverForProjectFallback("HAMMS Parasite")).toBe("Alemayehu Godana");
    expect(getApproverForProjectFallback("HAMMS (Common)")).toContain("Alemayehu Godana");
    expect(getApproverForProjectFallback("HAMMS (Common)")).toContain("Assalif Demissew");
    expect(getApproverForProjectFallback("TMDA")).toContain("Migbaru");
    expect(getApproverForProjectFallback("TES")).toContain("Wakweya Chali");
    expect(getApproverForProjectFallback("ANOSTEP")).toContain("Assalif Demissew");
    expect(getApproverForProjectFallback("PvSTATEM")).toContain("Tilahun Ketema");
    // "TESTS" / "PROTEST" must not be treated as the TES project
    expect(getApproverForProjectFallback("PROTEST STUDY")).toBe("Assalif Demissew");
  });
});
