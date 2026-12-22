import { Request, Response, NextFunction } from "express";
import { verifyToken } from "./jwt";
import { userCan, isInventoryViewOnly } from "./effectivePermissions";
import { broadcast, onBroadcast } from "../utils/clusterBus";
import type { Role, DomainAction } from "@roms/shared";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        displayName?: string;
        roles: Role[];
        permissions: string[];
      };
    }
  }
}

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
}

export function createRateLimiter(options: RateLimitOptions) {
  // Per-process counter. In multi-worker mode the authoritative per-IP limit is the
  // gateway's nginx limit_req on credential endpoints; this is a second line of defence.
  const { windowMs, max, message = "Too many requests, please try again later." } = options;
  const requests = new Map<string, { count: number; resetTime: number }>();

  // Periodically clean up expired entries
  setInterval(() => {
    const now = Date.now();
    for (const [ip, data] of requests.entries()) {
      if (now > data.resetTime) {
        requests.delete(ip);
      }
    }
  }, windowMs).unref?.();

  return (req: Request, res: Response, next: NextFunction): void => {
    // Rely on req.ip (populated safely via app.set('trust proxy', 1))
    const ip = req.ip || (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const record = requests.get(ip);

    if (!record || now > record.resetTime) {
      requests.set(ip, { count: 1, resetTime: now + windowMs });
      next();
      return;
    }

    if (record.count >= max) {
      res.status(429).json({ code: "TOO_MANY_REQUESTS", message });
      return;
    }

    record.count += 1;
    next();
  };
}


// ─── Fresh identity lookup ───────────────────────────────────────────────────
// Roles and rights are re-read from the database (cached briefly) instead of
// trusting the copy frozen inside the JWT. This makes rights changes and
// account removal effective within IDENTITY_CACHE_MS instead of up to 8 hours.
const IDENTITY_CACHE_MS = 30_000;
type FreshIdentity = { exists: boolean; email: string; displayName: string; roles: string[]; permissions: string[] };
const identityCache = new Map<string, { at: number; value: FreshIdentity }>();

onBroadcast("identity:invalidate", (userId) => {
  if (typeof userId === "string" && userId) identityCache.delete(userId);
  else identityCache.clear();
});

/** Drop cached rights for a user in every API worker (call after changing roles/permissions). */
export function invalidateIdentityCache(userId?: string) {
  broadcast("identity:invalidate", userId ?? null);
}

async function loadFreshIdentity(userId: string): Promise<FreshIdentity | null> {
  const cached = identityCache.get(userId);
  if (cached && Date.now() - cached.at < IDENTITY_CACHE_MS) return cached.value;
  try {
    const { default: prisma } = await import("@roms/db");
    const u = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, displayName: true, roles: true, permissions: true },
    });
    const value: FreshIdentity = u
      ? { exists: true, email: u.email, displayName: u.displayName, roles: u.roles || [], permissions: u.permissions || [] }
      : { exists: false, email: "", displayName: "", roles: [], permissions: [] };
    identityCache.set(userId, { at: Date.now(), value });
    if (identityCache.size > 5000) {
      const oldest = identityCache.keys().next().value;
      if (oldest) identityCache.delete(oldest);
    }
    return value;
  } catch {
    // Database unreachable: fail closed (caller returns 503) instead of trusting
    // possibly-revoked rights frozen in the token.
    return null;
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ code: "UNAUTHORIZED", message: "Missing or invalid token" });
    return;
  }

  const token = authHeader.slice(7);
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    res.status(401).json({ code: "INVALID_TOKEN", message: "Token expired or invalid" });
    return;
  }

  // Refresh tokens may only be exchanged at /auth/refresh, never used as access tokens.
  if (payload.type === "refresh" || !Array.isArray(payload.roles)) {
    res.status(401).json({ code: "INVALID_TOKEN", message: "Access token required" });
    return;
  }

  const fresh = await loadFreshIdentity(payload.sub);
  if (!fresh) {
    res.status(503).json({ code: "SERVICE_UNAVAILABLE", message: "Unable to verify your account right now. Please try again shortly." });
    return;
  }
  if (!fresh.exists) {
    res.status(401).json({ code: "ACCOUNT_NOT_FOUND", message: "This account no longer exists" });
    return;
  }

  req.user = {
    id: payload.sub,
    email: fresh.email || payload.email,
    displayName: fresh.displayName,
    roles: fresh.roles as Role[],
    permissions: fresh.permissions,
  };
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ code: "UNAUTHORIZED", message: "Not authenticated" });
      return;
    }

    const isInventoryViewOnly = (req.user.permissions || []).some(
      (p) => p.toLowerCase() === "inventory:view-only"
    );
    // If request targets an inventory write/mutation route, view-only users are forbidden even with admin role
    const isMutationMethod = req.method === "POST" || req.method === "PUT" || req.method === "PATCH" || req.method === "DELETE";
    if (isInventoryViewOnly && isMutationMethod && (req.baseUrl.includes("/inventory") || req.originalUrl.includes("/inventory"))) {
      res.status(403).json({
        code: "FORBIDDEN",
        message: "Your account is configured in View-Only mode for the Inventory module. Write operations are disabled.",
      });
      return;
    }

    const allowed = roles.some((r) => req.user!.roles.includes(r));
    if (!allowed) {
      res.status(403).json({ code: "FORBIDDEN", message: "Insufficient role" });
      return;
    }
    next();
  };
}

export function requirePermission(action: DomainAction) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ code: "UNAUTHORIZED", message: "Not authenticated" });
      return;
    }

    // inventory:view-only accounts may never perform inventory writes, whatever their role
    if (isInventoryViewOnly(req.user) && action.startsWith("inventory:") && action !== "inventory:read") {
      res.status(403).json({
        code: "FORBIDDEN",
        message: "Your account is configured in View-Only mode for the Inventory module. Write operations are disabled.",
      });
      return;
    }

    if (!userCan(req.user, action)) {
      res.status(403).json({
        code: "FORBIDDEN",
        message: `Permission '${action}' required`,
      });
      return;
    }
    next();
  };
}
