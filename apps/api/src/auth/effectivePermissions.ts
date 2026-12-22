import { hasPermission } from "@roms/shared";
import type { Role } from "@roms/shared";

/**
 * Single source of truth for "what can this user do".
 *
 * Users get rights from two places:
 *  1. Their roles (PERMISSIONS matrix in @roms/shared).
 *  2. Custom per-domain rights stored as "<domain>:<Right Name>" strings
 *     (e.g. "inventory:Inventory Manager"), assigned on the User Rights page.
 *
 * Route handlers must use these helpers instead of checking raw permission
 * strings, otherwise a right such as "inventory:Inventory Manager" (which
 * expands to inventory:manage) is silently ignored.
 */

export interface PermissionSubject {
  roles?: string[] | null;
  permissions?: string[] | null;
}

const INVENTORY_RIGHTS: Record<string, string[]> = {
  "Request/s": ["inventory:request"],
  "Check In": ["inventory:check-in"],
  "Check Out": ["inventory:check-out", "inventory:disburse"],
  "Approved Requests": ["inventory:disburse"],
  "Inventory Manager": [
    "inventory:write",
    "inventory:check-in",
    "inventory:check-out",
    "inventory:request",
    "inventory:approve",
    "inventory:disburse",
    "inventory:manage",
  ],
  "Master Data": ["inventory:manage"],
  "Reagent Inventory": [
    "inventory:reagent-read",
    "inventory:reagent-request",
    "inventory:reagent-check-in",
    "inventory:reagent-check-out",
    "inventory:reagent-approve",
    "inventory:reagent-manage",
  ],
};

const REAGENT_RIGHTS: Record<string, string[]> = {
  "Check In": ["inventory:reagent-check-in"],
  "Check Out": ["inventory:reagent-check-out", "inventory:reagent-approve"],
  "Request/s": ["inventory:reagent-request"],
  "Manage Requests": ["inventory:reagent-approve", "inventory:reagent-manage"],
  "Approved Requests": ["inventory:reagent-approve", "inventory:reagent-manage"],
  "Master Data": ["inventory:reagent-manage"],
};

const WRITE_RIGHTS: Record<string, string[]> = {
  biospecimen: ["Sample Collection", "Processing", "Storage", "Retrieval", "Disposal"],
  qms: ["Document Control", "Author", "Quality Officer", "Authorizer", "Audits", "CAPA", "Training"],
  "lab-workflow": ["Protocols", "Experiments", "Runs", "Instruments", "Reports"],
  "data-management": ["Studies", "Metadata", "Data Dictionary", "Exports", "Integrations"],
  infrastructure: ["Services", "Servers", "Monitoring", "Incidents", "Integrations"],
  hr: ["Profiles", "Leave", "Onboarding", "Personnel Registration"],
  finance: ["Grants", "Budgets", "Expenses", "Approvals", "Reports"],
  participant: ["Participants", "Consent", "Visits", "Engagement", "Follow-up"],
  regulatory: ["Ethics Review", "Approvals", "Compliance Register", "Incidents", "Reporting"],
};

export function isInventoryViewOnly(user: PermissionSubject | null | undefined): boolean {
  return (user?.permissions || []).some((p) => p.toLowerCase() === "inventory:view-only");
}

/** Expands custom right names into backend permission strings. */
export function expandCustomPermissions(user: PermissionSubject | null | undefined): Set<string> {
  const viewOnly = isInventoryViewOnly(user);
  const out = new Set<string>();

  for (const perm of user?.permissions || []) {
    if (perm === "admin:all") {
      out.add("admin:all");
      continue;
    }
    const idx = perm.indexOf(":");
    if (idx <= 0) continue;
    const domain = perm.slice(0, idx);
    const right = perm.slice(idx + 1);

    // Any right inside a domain grants read access to that domain
    out.add(`${domain}:read`);

    if (domain === "inventory") {
      if (!viewOnly) (INVENTORY_RIGHTS[right] || []).forEach((p) => out.add(p));
      continue;
    }
    if (domain === "reagent-inventory") {
      out.add("inventory:reagent-read");
      (REAGENT_RIGHTS[right] || []).forEach((p) => out.add(p));
      continue;
    }
    if (WRITE_RIGHTS[domain]?.includes(right)) {
      out.add(`${domain}:write`);
    }
  }
  return out;
}

/** True when the user may perform `action`, from either roles or custom rights. */
export function userCan(user: PermissionSubject | null | undefined, action: string): boolean {
  if (!user) return false;
  if (isInventoryViewOnly(user) && action.startsWith("inventory:") && action !== "inventory:read") {
    return false;
  }
  const roles = user.roles || [];
  if (roles.some((r) => hasPermission(r as Role, action as never))) return true;
  const custom = expandCustomPermissions(user);
  return custom.has("admin:all") || custom.has(action);
}

/** Administrators and inventory managers (by role OR by custom right). */
export function isInventoryManager(user: PermissionSubject | null | undefined): boolean {
  if (!user) return false;
  const roles = user.roles || [];
  if (roles.includes("ADMIN") || roles.includes("RESEARCH_ADMIN")) return !isInventoryViewOnly(user);
  return userCan(user, "inventory:manage");
}
