import { DOMAIN_CATALOG } from "@roms/shared";

export const ROLE_SEEDS: Record<string, Record<string, string[]>> = {
  LAB_SCIENTIST: {
    biospecimen: ["Dashboard", "Sample Collection", "Processing"],
    // Must match the API role matrix (packages/shared/src/permissions.ts): read + request only.
    // Check In / Check Out / Approved Requests are granted per person on the User Rights page.
    inventory: ["Dashboard", "Current Inventory", "Request/s"],
    "reagent-inventory": ["Dashboard", "Current Inventory", "Check In", "Check Out", "Request/s"],
    "lab-workflow": ["Dashboard", "Protocols", "Experiments"],
    "data-management": ["Dashboard"],
    qms: ["Dashboard", "Author"],
  },
  DATA_MANAGER: {
    biospecimen: ["Dashboard"],
    inventory: ["Dashboard", "Current Inventory"],
    "reagent-inventory": ["Dashboard", "Current Inventory"],
    qms: ["Dashboard"],
    regulatory: ["Dashboard"],
    "data-management": ["Dashboard", "Studies", "Metadata", "Exports"],
  },
  RESEARCH_ADMIN: {
    biospecimen: ["Dashboard"],
    inventory: ["Dashboard", "Current Inventory", "Check In", "Check Out", "Request/s", "Approved Requests", "Inventory Manager", "Master Data"],
    "reagent-inventory": ["Dashboard", "Current Inventory", "Check In", "Check Out", "Request/s", "Manage Requests", "Approved Requests", "Master Data"],
    qms: ["Dashboard", "Author", "Quality Officer", "Audits", "CAPA"],
    hr: ["Dashboard", "Profiles"],
    finance: ["Dashboard", "Grants", "Budgets"],
    regulatory: ["Dashboard", "Compliance Register"],
    "data-management": ["Dashboard", "Studies"],
    infrastructure: ["Dashboard"],
  },
  PRINCIPAL_INVESTIGATOR: {
    biospecimen: ["Dashboard", "Retrieval"],
    // PIs approve their projects' requests and loans (API: inventory:approve), which is done on the Inventory Manager tab
    inventory: ["Dashboard", "Current Inventory", "Inventory Manager"],
    "reagent-inventory": ["Dashboard", "Current Inventory", "Request/s", "Manage Requests", "Approved Requests"],
    qms: ["Dashboard", "Authorizer", "Audits"],
    "lab-workflow": ["Dashboard", "Runs"],
    "data-management": ["Dashboard", "Studies", "Analytics"],
    hr: ["Dashboard"],
    finance: ["Dashboard"],
    regulatory: ["Dashboard", "Approvals"],
    infrastructure: ["Dashboard"],
  },
  QA_OFFICER: {
    biospecimen: ["Dashboard"],
    inventory: ["Dashboard"],
    "reagent-inventory": ["Dashboard", "Current Inventory"],
    qms: ["Dashboard", "Author", "Quality Officer", "Authorizer", "Audits", "CAPA"],
    "lab-workflow": ["Dashboard"],
    "data-management": ["Dashboard"],
    hr: ["Dashboard"],
    finance: ["Dashboard"],
    regulatory: ["Dashboard", "Compliance Register", "Reporting"],
    infrastructure: ["Dashboard"],
  },
  COMMUNITY_ENGAGEMENT: {
    "data-management": ["Dashboard"],
    regulatory: ["Dashboard"],
    hr: ["Dashboard"],
  },
};

// Maps subfunction slugs to their required right in each domain
export const SUBFUNCTION_RIGHTS_MAP: Record<string, Record<string, string>> = {
  biospecimen: {
    "sample-collection-intake": "Sample Collection",
    "processing-preparation": "Processing",
    "cryopreservation-cold-chain": "Storage",
    "retrieval-dispensing": "Retrieval",
    "disposal-long-term-planning": "Disposal",
  },
  inventory: {
    "stock-management": "Dashboard",
    "equipment-instruments": "Dashboard",
    "procurement-vendors": "Dashboard",
    "waste-management": "Dashboard",
    "budget-cost-allocation": "Dashboard",
  },
  qms: {
    "sop-authoring-control": "Dashboard",
    "training-acknowledgment": "Training",
    "audits-capa": "Audits",
    "incident-deviation-reporting": "CAPA",
    "qms-accreditation": "Dashboard",
  },
  "lab-workflow": {
    "protocol-design-tracking": "Protocols",
    "instrument-scheduling": "Instruments",
    "result-capture-qc": "Experiments",
    "batch-run-management": "Runs",
    "assay-validation": "Reports",
  },
  "data-management": {
    "data-capture-edc": "Dashboard",
    "data-validation-cleaning": "Metadata",
    "standards-compliance": "Studies",
    "statistical-analysis": "Analytics",
    "data-sharing-archiving": "Exports",
  },
  infrastructure: {
    "platform-administration": "Services",
    "data-security": "Monitoring",
    "hpc-bioinformatics": "Integrations",
    "monitoring-biosafety-systems": "Monitoring",
    "disaster-recovery-continuity": "Incidents",
  },
  hr: {
    "recruitment-onboarding": "Dashboard",
    "training-competency": "Personnel Registration",
    "scheduling-capacity": "Leave",
    "performance-management": "Profiles",
    "health-safety-records": "Onboarding",
  },
  finance: {
    "pre-award-management": "Grants",
    "post-award-monitoring": "Budgets",
    "funder-reporting": "Reports",
    "sub-awards-contracts": "Expenses",
    "compliance-close-out": "Analytics",
  },
  "reagent-inventory": {
    "reagent-management": "Dashboard",
  },
  regulatory: {
    "ethics-submissions": "Ethics Review",
    "regulatory-affairs": "Approvals",
    "gcp-compliance": "Compliance Register",
    "adverse-event-reporting": "Incidents",
    "inspection-readiness-tmf": "Analytics",
  },
};

// Maps layout tab paths to their required right
export const TAB_RIGHTS_MAP: Record<string, Record<string, string>> = {
  inventory: {
    "overview": "Dashboard",
    "dashboard": "Dashboard",
    "current-inventory": "Current Inventory",
    "check-in": "Check In",
    "check-in-history": "Check In History",
    "check-out": "Check Out",
    "check-out-history": "Check Out History",
    "requests": "Request/s",
    "approved-requests": "Approved Requests",
    "project-loans": "Inventory Manager",
    "inventory-manager": "Inventory Manager",
    "analytics": "Analytics",
    "master-data": "Master Data",
  },
  "reagent-inventory": {
    "overview": "Dashboard",
    "dashboard": "Dashboard",
    "current-inventory": "Current Inventory",
    "check-in": "Check In",
    "check-in-history": "Check In History",
    "check-out": "Check Out",
    "check-out-history": "Check Out History",
    "requests": "Request/s",
    "manage-requests": "Manage Requests",
    "approved-requests": "Approved Requests",
    "master-data": "Master Data",
  },
  qms: {
    "overview": "Dashboard",
    "sops": "Dashboard",
    "library": "Dashboard",
    "resources": "Dashboard",
    "guidelines": "Dashboard",
    "author": "Author",
    "authoring": "Author",
    "create-sop": "Author",
    "qo": "Quality Officer",
    "controls": "Quality Officer",
    "review-sop": "Authorizer",
    "approval": "Authorizer",
  },
  hr: {
    "dashboard": "Dashboard",
    "personnel-registration": "Personnel Registration",
    "training-records": "Personnel Registration",
    "approved": "Profiles",
    "approve-employee": "Onboarding",
  },
};

// Gets the set of rights for the user across all domains
export function getUserRights(roles: string[] | undefined, permissions?: string[]): Record<string, Set<string>> {
  const result: Record<string, Set<string>> = {};

  // Initialize domains
  for (const domain of DOMAIN_CATALOG) {
    result[domain.slug] = new Set<string>();
  }

  // 1. Add rights from custom permissions
  if (permissions && permissions.length > 0) {
    for (const perm of permissions) {
      if (perm === "admin:all") {
        const DOMAIN_RIGHTS: Record<string, string[]> = {
          biospecimen: ["Dashboard", "Sample Collection", "Processing", "Storage", "Retrieval", "Disposal", "Analytics"],
          inventory: ["Dashboard", "Current Inventory", "Check In", "Check Out", "Request/s", "Approved Requests", "Inventory Manager", "Master Data", "View-Only"],
          "reagent-inventory": ["Dashboard", "Current Inventory", "Check In", "Check Out", "Check In History", "Check Out History", "Request/s", "Manage Requests", "Approved Requests", "Master Data", "View-Only"],
          qms: ["Dashboard", "Author", "Quality Officer", "Authorizer", "Audits", "CAPA", "Training"],
          "lab-workflow": ["Dashboard", "Protocols", "Experiments", "Runs", "Instruments", "Reports", "Analytics"],
          "data-management": ["Dashboard", "Studies", "Metadata", "Data Dictionary", "Exports", "Integrations", "Analytics"],
          infrastructure: ["Dashboard", "Services", "Servers", "Monitoring", "Incidents", "Integrations", "Analytics"],
          hr: ["Dashboard", "Profiles", "Personnel Registration", "Onboarding", "Leave", "Performance", "Analytics"],
          finance: ["Dashboard", "Grants", "Budgets", "Expenses", "Approvals", "Reports", "Analytics"],
          regulatory: ["Dashboard", "Ethics Review", "Approvals", "Compliance Register", "Incidents", "Reporting", "Analytics"],
        };
        for (const domain of DOMAIN_CATALOG) {
          const rights = DOMAIN_RIGHTS[domain.slug] ?? [];
          for (const r of rights) {
            result[domain.slug].add(r);
          }
        }
      } else {
        const [domainSlug, rightName] = perm.split(":");
        if (domainSlug && rightName && result[domainSlug]) {
          result[domainSlug].add(rightName);
        }
      }
    }
  }

  // 2. Add rights from roles
  if (roles && roles.includes("ADMIN")) {
    // Admin has all rights
    const DOMAIN_RIGHTS: Record<string, string[]> = {
      biospecimen: ["Dashboard", "Sample Collection", "Processing", "Storage", "Retrieval", "Disposal", "Analytics"],
      inventory: ["Dashboard", "Current Inventory", "Check In", "Check Out", "Request/s", "Approved Requests", "Inventory Manager", "Master Data", "View-Only"],
      "reagent-inventory": ["Dashboard", "Current Inventory", "Check In", "Check Out", "Check In History", "Check Out History", "Request/s", "Manage Requests", "Approved Requests", "Master Data", "View-Only"],
      qms: ["Dashboard", "Author", "Quality Officer", "Authorizer", "Audits", "CAPA", "Training"],
      "lab-workflow": ["Dashboard", "Protocols", "Experiments", "Runs", "Instruments", "Reports", "Analytics"],
      "data-management": ["Dashboard", "Studies", "Metadata", "Data Dictionary", "Exports", "Integrations", "Analytics"],
      infrastructure: ["Dashboard", "Services", "Servers", "Monitoring", "Incidents", "Integrations", "Analytics"],
      hr: ["Dashboard", "Profiles", "Personnel Registration", "Onboarding", "Leave", "Performance", "Analytics"],
      finance: ["Dashboard", "Grants", "Budgets", "Expenses", "Approvals", "Reports", "Analytics"],
      regulatory: ["Dashboard", "Ethics Review", "Approvals", "Compliance Register", "Incidents", "Reporting", "Analytics"],
    };
    for (const domain of DOMAIN_CATALOG) {
      const rights = DOMAIN_RIGHTS[domain.slug] ?? [];
      for (const r of rights) {
        result[domain.slug].add(r);
      }
    }
  } else if (roles && roles.length > 0 && !(roles.length === 1 && roles[0] === "STAFF")) {
    // Union rights for all user roles
    for (const role of roles) {
      const seed = ROLE_SEEDS[role];
      if (seed) {
        for (const [domainSlug, rights] of Object.entries(seed)) {
          if (result[domainSlug]) {
            for (const r of rights) {
              result[domainSlug].add(r);
            }
          }
        }
      }
    }
  }

  // 3. Fallback: if no rights and no custom permissions (or role is STAFF and no custom permissions)
  const totalRights = Object.values(result).reduce((sum, set) => sum + set.size, 0);
  if (totalRights === 0) {
    // New/unapproved users have only Personnel Registration in hr
    result["hr"].add("Personnel Registration");
  }

  return result;
}

export function isApprovedUser(roles: string[] | undefined, permissions?: string[]): boolean {
  if (permissions && permissions.length > 0) return true;
  if (!roles || roles.length === 0) return false;
  if (roles.length === 1 && roles[0] === "STAFF") return false;
  return true;
}

export function hasDomainAccess(roles: string[] | undefined, domainSlug: string, permissions?: string[]): boolean {
  if (roles?.includes("ADMIN") || permissions?.includes("admin:all")) return true;
  const rights = getUserRights(roles, permissions);
  return (rights[domainSlug]?.size ?? 0) > 0;
}

export function hasSubfunctionAccess(roles: string[] | undefined, domainSlug: string, subfunctionSlug?: string, permissions?: string[]): boolean {
  if (roles?.includes("ADMIN") || permissions?.includes("admin:all")) return true;
  return hasDomainAccess(roles, domainSlug, permissions);
}

export function isInventoryViewOnly(roles?: string[], permissions?: string[]): boolean {
  if (roles?.some((r) => ["ADMIN", "RESEARCH_ADMIN"].includes(r)) || permissions?.includes("admin:all")) {
    return false;
  }
  return permissions?.some((p) => p.toLowerCase() === "inventory:view-only") ?? false;
}

export function isReagentViewOnly(roles?: string[], permissions?: string[]): boolean {
  if (roles?.some((r) => ["ADMIN", "RESEARCH_ADMIN"].includes(r)) || permissions?.includes("admin:all")) {
    return false;
  }
  return permissions?.some((p) => p.toLowerCase() === "reagent-inventory:view-only") ?? false;
}

export function isInventoryWorker(userEmail?: string | null): boolean {
  if (!userEmail) return false;
  const email = userEmail.toLowerCase().trim();
  return email === "betelihemashagrie21@gmail.com" || email.includes("betelihemashagrie");
}

export function hasTabAccess(
  roles: string[] | undefined,
  domainSlug: string,
  tabSlug?: string,
  permissions?: string[],
  userEmail?: string | null
): boolean {
  if (roles?.includes("ADMIN") || permissions?.includes("admin:all")) return true;

  // Dedicated inventory worker restriction: Betelhem Ashagrie manages Check-In and Check-Out directly
  // and has built-in reference tables inside those operational views; standalone public history pages are hidden.
  if (domainSlug === "inventory" && userEmail && isInventoryWorker(userEmail)) {
    if (tabSlug === "check-in-history" || tabSlug === "check-out-history") {
      return false;
    }
  }

  // If we have a specific tab slug, check the exact right required for that tab
  if (tabSlug && TAB_RIGHTS_MAP[domainSlug]) {
    if (domainSlug === "inventory") {
      const rights = getUserRights(roles, permissions);
      const invRights = rights["inventory"];
      if (tabSlug === "check-in-history" && (invRights?.has("Check In") || invRights?.has("Check In History"))) {
        return true;
      }
      if (tabSlug === "check-out-history" && (invRights?.has("Check Out") || invRights?.has("Check Out History"))) {
        return true;
      }
      // Special access check for approved-requests tab: allow if user has "Check In", "Check Out", "Request/s", "Approved Requests", or "Inventory Manager"
      if (tabSlug === "approved-requests") {
        if (
          invRights?.has("Check In") ||
          invRights?.has("Check Out") ||
          invRights?.has("Request/s") ||
          invRights?.has("Approved Requests") ||
          invRights?.has("Inventory Manager")
        ) {
          return true;
        }
      }
      // Special access check for project-loans and inventory-manager: allow for project managers (PIs), research admins, admins, and inventory managers
      if (tabSlug === "project-loans" || tabSlug === "inventory-manager") {
        if (
          roles?.includes("PRINCIPAL_INVESTIGATOR") ||
          roles?.includes("RESEARCH_ADMIN") ||
          roles?.includes("ADMIN") ||
          invRights?.has("Inventory Manager")
        ) {
          return true;
        }
        return false;
      }
    }

    if (domainSlug === "reagent-inventory") {
      const rights = getUserRights(roles, permissions);
      const reagentRights = rights["reagent-inventory"];
      if (tabSlug === "check-in-history" && (reagentRights?.has("Check In") || reagentRights?.has("Check In History"))) {
        return true;
      }
      if (tabSlug === "check-out-history" && (reagentRights?.has("Check Out") || reagentRights?.has("Check Out History"))) {
        return true;
      }
      if (tabSlug === "manage-requests" && (reagentRights?.has("Manage Requests") || roles?.includes("ADMIN") || roles?.includes("RESEARCH_ADMIN"))) {
        return true;
      }
      if (tabSlug === "approved-requests" && (reagentRights?.has("Approved Requests") || reagentRights?.has("Manage Requests") || roles?.includes("ADMIN") || roles?.includes("RESEARCH_ADMIN"))) {
        return true;
      }
    }

    const requiredRight = TAB_RIGHTS_MAP[domainSlug][tabSlug];
    if (requiredRight) {
      const rights = getUserRights(roles, permissions);
      return rights[domainSlug]?.has(requiredRight) ?? false;
    }
  }

  // Fallback: any access to the domain
  return hasDomainAccess(roles, domainSlug, permissions);
}

export function hasPathAccess(roles: string[] | undefined, pathname: string, permissions?: string[]): boolean {
  if (roles?.includes("ADMIN") || permissions?.includes("admin:all")) return true;

  // Normalize pathname: remove trailing slashes
  const cleanPath = pathname.replace(/\/$/, "");

  // If new user (unapproved): they only have access to Personnel Registration
  if (!isApprovedUser(roles, permissions)) {
    return (
      cleanPath === "/domains/hr/recruitment-onboarding/personnel-registration" ||
      cleanPath === "/domains/hr/recruitment-onboarding/training-records"
    );
  }

  // 1. Root / Dashboard page
  if (cleanPath === "" || cleanPath === "/") {
    return true;
  }

  // 2. Admin user rights
  if (cleanPath === "/admin/user-rights") {
    return (
      roles?.includes("ADMIN") ||
      roles?.includes("RESEARCH_ADMIN") ||
      (permissions?.includes("admin:all") ?? false)
    );
  }

  // 3. Architecture & Operations
  if (cleanPath === "/architecture" || cleanPath === "/operations") {
    return roles?.some((r) => ["ADMIN", "RESEARCH_ADMIN"].includes(r)) || (permissions?.includes("admin:all") ?? false);
  }

  // 4. Domains paths: /domains/:domainSlug/...
  const domainMatch = cleanPath.match(/^\/domains\/([^/]+)/);
  if (domainMatch) {
    const domainSlug = domainMatch[1];

    // Check if user has access to this domain at all
    if (!hasDomainAccess(roles, domainSlug, permissions)) {
      return false;
    }

    // Check specific subfunctions / sub-paths
    // /domains/:domainSlug/:subfunctionSlug
    const subfunctionMatch = cleanPath.match(/^\/domains\/([^/]+)\/([^/]+)/);
    if (subfunctionMatch) {
      const subfunctionSlug = subfunctionMatch[2];

      // If it has a nested tab under the subfunction: /domains/:domainSlug/:subfunctionSlug/:tabSlug
      const tabMatch = cleanPath.match(/^\/domains\/([^/]+)\/([^/]+)\/([^/]+)/);
      if (tabMatch) {
        const tabSlug = tabMatch[3];
        return hasTabAccess(roles, domainSlug, tabSlug, permissions);
      }

      // Check access to the subfunction itself
      return hasSubfunctionAccess(roles, domainSlug, subfunctionSlug, permissions);
    }

    return true;
  }

  return true; // Default fallback for other paths
}
