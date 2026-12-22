import { Router } from "express";
import prisma from "@roms/db";
import { requireAuth, requirePermission, invalidateIdentityCache } from "../auth/auth.middleware";
import { auditMutation } from "../audit/audit.middleware";
import { CreateStaffProfileSchema, ReviewStaffProfileSchema, hasPermission } from "@roms/shared";
import { logger } from "../utils/logger";

const router = Router();

router.get("/staff", requireAuth, requirePermission("hr:read"), async (req, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const [data, total] = await Promise.all([
    prisma.staffProfile.findMany({
      skip: (page - 1) * 20,
      take: 20,
      include: {
        user: { select: { id: true, displayName: true, email: true, roles: true, permissions: true } },
        reviewedBy: { select: { displayName: true, email: true } },
      },
      orderBy: { department: "asc" },
    }),
    prisma.staffProfile.count(),
  ]);
  res.json({ data, total, page });
});

router.get("/approvals", requireAuth, requirePermission("hr:read"), async (req, res) => {
  const status = req.query.status as string | undefined;
  const where = status ? { approvalStatus: status as any } : {};
  const data = await prisma.staffProfile.findMany({
    where,
    include: {
      user: { select: { id: true, displayName: true, email: true, roles: true, permissions: true } },
      reviewedBy: { select: { displayName: true, email: true } },
    },
    orderBy: [{ approvalStatus: "asc" }, { updatedAt: "desc" }],
  });
  res.json({ data, total: data.length });
});

router.get("/staff/:id", requireAuth, requirePermission("hr:read"), async (req, res) => {
  const p = await prisma.staffProfile.findUnique({ where: { id: req.params.id }, include: { user: true } });
  if (!p) { res.status(404).json({ code: "NOT_FOUND" }); return; }
  res.json(p);
});

router.post("/staff", requireAuth, auditMutation("StaffProfile", "CREATE"), async (req, res) => {
  const parsed = CreateStaffProfileSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ code: "VALIDATION_ERROR", errors: parsed.error.flatten() }); return; }

  // Allow if user has hr:write permission, OR if they are creating/updating their own profile
  const hasHrWrite = req.user!.roles.some((r) => hasPermission(r as any, "hr:write"));
  const isOwnProfile = req.user!.id === parsed.data.userId;
  if (!hasHrWrite && !isOwnProfile) {
    res.status(403).json({ code: "FORBIDDEN", message: "Permission 'hr:write' required" });
    return;
  }
  try {
    const existing = await prisma.staffProfile.findUnique({ where: { userId: parsed.data.userId } });
    const isAlreadyApproved = existing?.approvalStatus === "APPROVED";
    const p = await prisma.staffProfile.upsert({
      where: { userId: parsed.data.userId },
      create: {
        ...parsed.data,
        approvalStatus: "PENDING",
      },
      update: {
        ...parsed.data,
        approvalStatus: isAlreadyApproved ? "APPROVED" : "PENDING",
        reviewedById: isAlreadyApproved ? existing.reviewedById : null,
        reviewedAt: isAlreadyApproved ? existing.reviewedAt : null,
        reviewNote: isAlreadyApproved ? existing.reviewNote : null,
      },
    });
    res.status(201).json(p);
  } catch (err: any) {
    logger.error("StaffProfile CREATE/UPSERT error:", err);
    const message = process.env.NODE_ENV !== "production" && err?.message ? err.message : "An internal error occurred.";
    res.status(500).json({ code: "INTERNAL_ERROR", message });
  }
});

router.patch("/staff/:id", requireAuth, requirePermission("hr:write"), auditMutation("StaffProfile", "UPDATE"), async (req, res) => {
  // Strip fields that must only be set through the dedicated approval endpoint
  const { approvalStatus: _a, reviewedById: _b, reviewedAt: _c, reviewNote: _d, userId: _u, displayName, email, startDate, contractEndDate, contractRenewalDate, ...safeData } = req.body as Record<string, any>;
  
  const updateData: Record<string, any> = { ...safeData };
  if (startDate) updateData.startDate = new Date(startDate);
  if (contractEndDate !== undefined) updateData.contractEndDate = contractEndDate ? new Date(contractEndDate) : null;
  if (contractRenewalDate !== undefined) updateData.contractRenewalDate = contractRenewalDate ? new Date(contractRenewalDate) : null;

  const p = await prisma.staffProfile.update({
    where: { id: req.params.id },
    data: updateData,
  });

  if (displayName || email) {
    await prisma.user.update({
      where: { id: p.userId },
      data: {
        ...(displayName ? { displayName: String(displayName) } : {}),
        ...(email ? { email: String(email) } : {}),
      },
    });
    invalidateIdentityCache(p.userId);
  }

  const updated = await prisma.staffProfile.findUnique({
    where: { id: req.params.id },
    include: {
      user: { select: { id: true, displayName: true, email: true, roles: true, permissions: true } },
      reviewedBy: { select: { displayName: true, email: true } },
    },
  });
  res.json(updated);
});

router.patch("/approvals/:id", requireAuth, requirePermission("hr:write"), auditMutation("StaffProfile", "UPDATE"), async (req, res) => {
  const parsed = ReviewStaffProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: "VALIDATION_ERROR", errors: parsed.error.flatten() });
    return;
  }

  try {
    const updated = await prisma.staffProfile.update({
      where: { id: req.params.id },
      data: {
        approvalStatus: parsed.data.approvalStatus,
        reviewedById: req.user?.id,
        reviewedAt: new Date(),
        reviewNote: parsed.data.reviewNote?.trim() || null,
      },
      include: {
        user: { select: { id: true, displayName: true, email: true, roles: true } },
        reviewedBy: { select: { displayName: true, email: true } },
      },
    });
    res.json(updated);
  } catch (err) {
    logger.error(err);
    res.status(500).json({ code: "INTERNAL_ERROR" });
  }
});

router.get("/training-records", requireAuth, requirePermission("hr:read"), async (req, res) => {
  const userId = req.query.userId as string | undefined;
  const data = await prisma.trainingRecord.findMany({
    where: userId ? { userId } : {},
    orderBy: { completedAt: "desc" },
  });
  res.json({ data, total: data.length });
});

export default router;
