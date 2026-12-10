import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { fetchDomains } from "../api/catalog";
import { DOMAIN_CATALOG } from "@roms/shared";
import { useAuth } from "../auth/useAuth";
import { hasDomainAccess, getUserRights } from "../auth/permissions";
import { apiClient } from "../api/client";
import "./DashboardPage.css";

// ── Bespoke SVG Icons ────────────────────────────────────────────────────────
const LayersIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </svg>
);

const GridIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const CheckSquareIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="9 11 12 14 22 4" />
    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
  </svg>
);

const UnlockIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 9.9-1" />
  </svg>
);

const BoxIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
    <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
    <line x1="12" y1="22.08" x2="12" y2="12" />
  </svg>
);

const LinkIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
);

const BarChartIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="18" y1="20" x2="18" y2="10" />
    <line x1="12" y1="20" x2="12" y2="4" />
    <line x1="6" y1="20" x2="6" y2="14" />
  </svg>
);

const PulseIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
  </svg>
);

const CalendarIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const ServerNodeIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3" width="20" height="7" rx="2" />
    <rect x="2" y="14" width="20" height="7" rx="2" />
    <line x1="6" y1="6.5" x2="6.01" y2="6.5" />
    <line x1="6" y1="17.5" x2="6.01" y2="17.5" />
  </svg>
);

const ArrowUpRightIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="7" y1="17" x2="17" y2="7" />
    <polyline points="7 7 17 7 17 17" />
  </svg>
);

// ── KPI stat card ─────────────────────────────────────────────────────────────
const StatCard: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
  accent?: string;
}> = ({ icon, label, value, sub, accent = "#01696f" }) => (
  <div className="roms-dash-kpi-card">
    <div
      className="roms-dash-kpi-icon"
      style={{
        background: `${accent}16`,
        border: `1px solid ${accent}33`,
        color: accent,
      }}
    >
      {icon}
    </div>
    <div style={{ minWidth: 0 }}>
      <div className="roms-dash-kpi-val">{value}</div>
      <div className="roms-dash-kpi-label">{label}</div>
      {sub && <div className="roms-dash-kpi-sub">{sub}</div>}
    </div>
  </div>
);

// ── System status row (No long dashes) ────────────────────────────────────────
const SystemStatusRow: React.FC<{
  service: string;
  meta: string;
  stateLabel: string;
  status?: "ok" | "warn" | "off";
}> = ({ service, meta, stateLabel, status = "ok" }) => (
  <div className="roms-dash-status-row">
    <div className="roms-dash-status-service">
      <span style={{ color: "#01696f", display: "inline-flex", flexShrink: 0 }}>
        <ServerNodeIcon />
      </span>
      <div style={{ minWidth: 0 }}>
        <div className="roms-dash-status-name">{service}</div>
        <div className="roms-dash-status-meta">{meta}</div>
      </div>
    </div>
    <span className={`roms-dash-status-pill ${status}`}>
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: status === "ok" ? "#10b981" : status === "warn" ? "#d97706" : "#9ca3af",
          display: "inline-block",
          flexShrink: 0,
        }}
      />
      {stateLabel}
    </span>
  </div>
);

// ── Operations overview row ───────────────────────────────────────────────────
const OverviewRow: React.FC<{ label: string; value: string | number; color?: string; last?: boolean }> = ({
  label,
  value,
  color = "var(--color-text)",
  last,
}) => (
  <div className={`roms-dash-overview-row${last ? " last" : ""}`}>
    <span className="roms-dash-overview-lbl">{label}</span>
    <span className="roms-dash-overview-val" style={{ color }}>
      {value}
    </span>
  </div>
);

// ════════════════════════════════════════════════════════════════════════════
// DASHBOARD
// ════════════════════════════════════════════════════════════════════════════
export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const isAdmin = !!(user?.roles?.includes("ADMIN") || user?.permissions?.includes("admin:all"));
  const isResAdmin = !!(user?.roles?.includes("RESEARCH_ADMIN"));
  const isAdminLike = isAdmin || isResAdmin;

  const isQA = user?.roles?.includes("QA_OFFICER");
  const isPI = user?.roles?.includes("PRINCIPAL_INVESTIGATOR");
  const isLabSci = user?.roles?.includes("LAB_SCIENTIST");
  const isDataMgr = user?.roles?.includes("DATA_MANAGER");

  const allRights = useMemo(
    () => getUserRights(user?.roles, user?.permissions),
    [user?.roles, user?.permissions],
  );

  const { data: domains } = useQuery({
    queryKey: ["catalog/domains"],
    queryFn: fetchDomains,
    initialData: DOMAIN_CATALOG.map((d) => ({
      id: d.id,
      slug: d.slug,
      emoji: d.emoji,
      name: d.name,
      subfunctionCount: d.subfunctions.length,
      taskCount: d.subfunctions.reduce((a, sf) => a + sf.tasks.length, 0),
    })),
  });

  const totalTasks = domains.reduce((a, d) => a + d.taskCount, 0);
  const totalSubfunctions = domains.reduce((a, d) => a + d.subfunctionCount, 0);
  const accessibleDomains = useMemo(
    () => domains.filter((d) => hasDomainAccess(user?.roles, d.slug, user?.permissions)),
    [domains, user?.roles, user?.permissions],
  );
  const totalRights = Object.values(allRights).reduce((a, s) => a + s.size, 0);

  // Admin-only: inventory + SOP + HR data
  const { data: invAnalytics, isLoading: invLoading } = useQuery({
    queryKey: ["dashboard/inv-analytics"],
    queryFn: async () => {
      const r = await apiClient.get("/domains/inventory/analytics");
      return r.data;
    },
    enabled: isAdminLike,
    refetchInterval: 60000,
  });
  const { data: sopsRes, isLoading: sopsLoading } = useQuery({
    queryKey: ["dashboard/sops"],
    queryFn: async () => {
      const r = await apiClient.get("/domains/qms/sops");
      return r.data;
    },
    enabled: isAdminLike,
    refetchInterval: 120000,
  });
  const { data: requestsRes, isLoading: reqLoading } = useQuery({
    queryKey: ["dashboard/requests"],
    queryFn: async () => {
      const r = await apiClient.get("/domains/inventory/requests", { params: { all: "true" } });
      return r.data;
    },
    enabled: isAdminLike,
    refetchInterval: 60000,
  });
  const { data: hrRes, isLoading: hrLoading } = useQuery({
    queryKey: ["dashboard/hr-approvals"],
    queryFn: async () => {
      const r = await apiClient.get("/domains/hr/approvals", { params: { status: "PENDING" } });
      return r.data;
    },
    enabled: isAdminLike,
    refetchInterval: 120000,
  });

  // Derived admin stats
  const invSummary = invAnalytics?.summary ?? { totalItems: 0, lowStockItems: 0, outOfStockItems: 0 };
  const allSops = (sopsRes?.data ?? []) as any[];
  const reviewSops = allSops.filter((s: any) => s.status === "REVIEW").length;
  const approvedSops = allSops.filter((s: any) => s.status === "APPROVED").length;
  const allRequests = (requestsRes?.data ?? []) as any[];
  const pendingRequests = allRequests.filter((r: any) => r.status === "PENDING").length;
  const hrPending = ((hrRes?.data ?? []) as any[]).length;

  // Derived visual percentages for progress bars
  const sopApprovedPct = allSops.length > 0 ? Math.round((approvedSops / allSops.length) * 100) : 0;
  const invTotal = invSummary.totalItems || 0;
  const invHealthyCount = Math.max(0, invTotal - (invSummary.lowStockItems || 0) - (invSummary.outOfStockItems || 0));
  const invHealthyPct = invTotal > 0 ? Math.round((invHealthyCount / invTotal) * 100) : 0;
  const invLowPct = invTotal > 0 ? Math.round(((invSummary.lowStockItems || 0) / invTotal) * 100) : 0;
  const invOutPct = invTotal > 0 ? Math.max(0, 100 - invHealthyPct - invLowPct) : 0;

  const dateStr = new Date().toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const roleLabel = isAdmin
    ? "System Administrator"
    : isResAdmin
      ? "Research Administrator"
      : isQA
        ? "QA Officer"
        : isPI
          ? "Principal Investigator"
          : isLabSci
            ? "Lab Scientist"
            : isDataMgr
              ? "Data Manager"
              : user?.roles?.map((r) => r.replace(/_/g, " ")).join(", ") ?? "Staff";

  return (
    <div className="roms-dash-root">
      {/* ── Hero Command Header ─────────────────────────────────────────────── */}
      <header className="roms-dash-hero">
        <div className="roms-dash-hero-main">
          <div className="roms-dash-title-row">
            <h1 className="roms-dash-title">Research Operations Dashboard</h1>
            <span className="roms-dash-live-badge">
              <span className="roms-dash-live-dot" />
              LIVE
            </span>
          </div>
          <p className="roms-dash-subtitle">
            <span>
              ROMS · {domains.length} domains · {totalSubfunctions} sub-functions · {totalTasks} operational tasks
            </span>
            <span className="roms-dash-date-chip">
              <CalendarIcon />
              {dateStr}
            </span>
          </p>
        </div>

        {/* User Profile & Access Summary */}
        <div className="roms-dash-user-card">
          <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
            <div className="roms-dash-avatar">
              {user?.displayName?.charAt(0)?.toUpperCase() ?? "?"}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="roms-dash-user-name">{user?.displayName ?? "Guest"}</div>
              <div className="roms-dash-user-role">{roleLabel}</div>
            </div>
          </div>

          <div className="roms-dash-user-sep" aria-hidden="true" />

          <div className="roms-dash-access-box">
            <div className="roms-dash-access-lbl">Domain Access</div>
            <div
              className="roms-dash-access-val"
              style={{ color: totalRights > 0 ? "#16a34a" : "var(--color-text-faint)" }}
            >
              {accessibleDomains.length}/{domains.length} domains
            </div>
          </div>
        </div>
      </header>

      {/* ── 6 Responsive KPI Cards ──────────────────────────────────────────── */}
      <section className="roms-dash-kpis" aria-label="Platform key metrics">
        <StatCard icon={<LayersIcon />} label="Domains" value={domains.length} sub="Research areas" accent="#01696f" />
        <StatCard icon={<GridIcon />} label="Sub-functions" value={totalSubfunctions} sub="5 per domain" accent="#0d6f89" />
        <StatCard icon={<CheckSquareIcon />} label="Operational Tasks" value={totalTasks} sub="5 per sub-function" accent="#6b46c1" />
        <StatCard icon={<UnlockIcon />} label="My Access" value={accessibleDomains.length} sub={`${totalRights} rights granted`} accent="#16a34a" />
        <StatCard icon={<BoxIcon />} label="Containers" value={8} sub="C2 layer (C4 model)" accent="#0284c7" />
        <StatCard icon={<LinkIcon />} label="Integrations" value={8} sub="External systems" accent="#d97706" />
      </section>

      {/* ── Admin Operations Overview & System Status ───────────────────────── */}
      {isAdminLike && (
        <section className="roms-dash-admin-grid" aria-label="Administration overview and service status">
          {/* Operations Overview */}
          <div className="roms-dash-panel">
            <div className="roms-dash-panel-head">
              <div className="roms-dash-panel-title-wrap">
                <span className="roms-dash-panel-icon">
                  <BarChartIcon />
                </span>
                <span className="roms-dash-panel-title">Operations Overview</span>
              </div>
              <span className="roms-dash-panel-badge">Live Telemetry</span>
            </div>

            {/* Visual Readiness & Stock Health Bars */}
            <div className="roms-dash-health-strip">
              <div className="roms-dash-health-card">
                <div className="roms-dash-health-top">
                  <span>SOP Approval Rate</span>
                  <span style={{ color: "#16a34a", fontVariantNumeric: "tabular-nums" }}>
                    {sopsLoading ? "…" : `${sopApprovedPct}%`}
                  </span>
                </div>
                <div className="roms-dash-health-bar" aria-hidden="true">
                  <div style={{ width: `${sopApprovedPct}%`, background: "#10b981", transition: "width 0.35s ease" }} />
                </div>
                <div className="roms-dash-health-sub">
                  <span>Approved: {sopsLoading ? "…" : approvedSops}</span>
                  <span>In Review: {sopsLoading ? "…" : reviewSops}</span>
                </div>
              </div>

              <div className="roms-dash-health-card">
                <div className="roms-dash-health-top">
                  <span>Inventory Stock Health</span>
                  <span style={{ color: "#0284c7", fontVariantNumeric: "tabular-nums" }}>
                    {invLoading ? "…" : `${invHealthyPct}% OK`}
                  </span>
                </div>
                <div className="roms-dash-health-bar" aria-hidden="true">
                  <div style={{ width: `${invHealthyPct}%`, background: "#0284c7", transition: "width 0.35s ease" }} />
                  <div style={{ width: `${invLowPct}%`, background: "#f59e0b", transition: "width 0.35s ease" }} />
                  <div style={{ width: `${invOutPct}%`, background: "#ef4444", transition: "width 0.35s ease" }} />
                </div>
                <div className="roms-dash-health-sub">
                  <span>Low: {invLoading ? "…" : invSummary.lowStockItems}</span>
                  <span>Out: {invLoading ? "…" : invSummary.outOfStockItems}</span>
                </div>
              </div>
            </div>

            <div className="roms-dash-overview-list">
              <OverviewRow label="Total Domains" value={domains.length} color="#01696f" />
              <OverviewRow label="Users with Access" value={accessibleDomains.length} color="#0d6f89" />
              <OverviewRow label="Total SOPs" value={sopsLoading ? "…" : allSops.length} color="#6b46c1" />
              <OverviewRow label="SOPs Approved" value={sopsLoading ? "…" : approvedSops} color="#16a34a" />
              <OverviewRow
                label="SOPs In Review"
                value={sopsLoading ? "…" : reviewSops}
                color={reviewSops > 0 ? "#b45309" : "var(--color-text)"}
              />
              <OverviewRow label="Inventory Items" value={invLoading ? "…" : invSummary.totalItems} color="#0284c7" />
              <OverviewRow
                label="Low / Out of Stock"
                value={invLoading ? "…" : `${invSummary.lowStockItems} / ${invSummary.outOfStockItems}`}
                color={
                  invSummary.outOfStockItems > 0
                    ? "#dc2626"
                    : invSummary.lowStockItems > 0
                      ? "#b45309"
                      : "var(--color-text)"
                }
              />
              <OverviewRow
                label="Pending HR Approvals"
                value={hrLoading ? "…" : hrPending}
                color={hrPending > 0 ? "#b45309" : "var(--color-text)"}
              />
              <OverviewRow
                label="Pending Inv. Requests"
                value={reqLoading ? "…" : pendingRequests}
                color={pendingRequests > 0 ? "#b45309" : "var(--color-text)"}
                last
              />
            </div>
          </div>

          {/* System Status */}
          <div className="roms-dash-panel">
            <div className="roms-dash-panel-head">
              <div className="roms-dash-panel-title-wrap">
                <span className="roms-dash-panel-icon">
                  <PulseIcon />
                </span>
                <span className="roms-dash-panel-title">System Status</span>
              </div>
              <span className="roms-dash-panel-badge">5/5 Operational</span>
            </div>

            <div className="roms-dash-status-list">
              <SystemStatusRow service="API Gateway" meta="TLS Edge & Reverse Proxy" stateLabel="Online" status="ok" />
              <SystemStatusRow service="Database" meta="PostgreSQL Primary Cluster" stateLabel="Connected" status="ok" />
              <SystemStatusRow service="Auth Service" meta="JWT & Google SSO RBAC" stateLabel="Active" status="ok" />
              <SystemStatusRow service="Cold Chain Monitor" meta="MQTT Sensor Telemetry" stateLabel="Online" status="ok" />
              <SystemStatusRow service="Document Store" meta="MinIO Object Storage" stateLabel="Active" status="ok" />
            </div>
          </div>
        </section>
      )}

      {/* ── Accessible Domains Quick-Launch Grid ────────────────────────────── */}
      {accessibleDomains.length > 0 && (
        <section className="roms-dash-domains-section" aria-label="Accessible research domains">
          <div className="roms-dash-section-head">
            <span className="roms-dash-section-title">Accessible Research Domains</span>
            <span className="roms-dash-section-sub">
              {accessibleDomains.length} of {domains.length} domains unlocked
            </span>
          </div>

          <div className="roms-dash-domains-grid">
            {accessibleDomains.map((dom) => {
              const rightsCount = allRights[dom.slug]?.size ?? 0;
              return (
                <button
                  key={dom.slug}
                  type="button"
                  className="roms-dash-domain-btn"
                  onClick={() => navigate(`/domains/${dom.slug}`)}
                >
                  <div className="roms-dash-domain-top">
                    <span style={{ fontSize: "1.1rem", lineHeight: 1 }} aria-hidden="true">
                      {dom.emoji}
                    </span>
                    <span className="roms-dash-domain-badge">{rightsCount} rights</span>
                  </div>
                  <div className="roms-dash-domain-name">{dom.name}</div>
                  <div className="roms-dash-domain-meta">
                    <span>
                      {dom.subfunctionCount} sub · {dom.taskCount} tasks
                    </span>
                    <ArrowUpRightIcon />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
