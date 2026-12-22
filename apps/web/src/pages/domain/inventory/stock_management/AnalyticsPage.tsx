import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../../../api/client";
import {
  AnalyticsResponse,
  AnalyticsTabKey,
  escapeCsvCell,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatRelativeTime,
  formatShortDate,
  percentage,
} from "./analytics/analyticsTypes";
import {
  CategoryMixBars,
  HealthDonutChart,
  MovementTrendChart,
} from "./analytics/AnalyticsCharts";
import { AnalyticsPrintReport } from "./analytics/AnalyticsPrintReport";

const TIME_HORIZONS: Array<{ value: string; label: string }> = [
  { value: "30", label: "30D" },
  { value: "90", label: "90D" },
  { value: "180", label: "6M" },
  { value: "365", label: "1Y" },
  { value: "all", label: "All" },
];

export default function AnalyticsPage() {
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof document === "undefined") return false;
    return document.documentElement.getAttribute("data-theme") === "dark";
  });

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const sync = () => setIsDarkMode(root.getAttribute("data-theme") === "dark");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  // Global Executive Scope Filters
  const [selectedProject, setSelectedProject] = useState<string>("ALL");
  const [selectedDays, setSelectedDays] = useState<string>("180");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [activeTab, setActiveTab] = useState<AnalyticsTabKey>("overview");
  const [isPrinting, setIsPrinting] = useState(false);

  // Local Feed & Risk Filters
  const [movementSearch, setMovementSearch] = useState("");
  const [movementTypeFilter, setMovementTypeFilter] = useState<"ALL" | "CHECK_IN" | "CHECK_OUT">("ALL");
  const [movementStatusFilter, setMovementStatusFilter] = useState<string>("ALL");
  const [expiryWindowFilter, setExpiryWindowFilter] = useState<"ALL" | "EXPIRED" | "0-30d" | "31-60d" | "61-90d">("ALL");
  const [projectSortBy, setProjectSortBy] = useState<"periodCheckOut" | "netAvailable" | "atRiskItems" | "pendingRequests">("periodCheckOut");

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["inventory-analytics-executive", selectedProject, selectedDays, selectedCategory],
    queryFn: async () => {
      const resp = await apiClient.get("/domains/inventory/analytics", {
        params: {
          project: selectedProject !== "ALL" ? selectedProject : undefined,
          category: selectedCategory !== "ALL" ? selectedCategory : undefined,
          days: selectedDays,
        },
      });
      return resp.data as AnalyticsResponse;
    },
    refetchInterval: 30000,
    staleTime: 10000,
  });

  const summary = data?.summary;
  const availableProjects = data?.meta?.availableProjects ?? [];
  const availableCategories = data?.meta?.availableCategories ?? [];
  const insights = data?.insights ?? [];
  const monthlyTrends = data?.monthlyTrends ?? [];
  const categoryBreakdown = data?.categoryBreakdown ?? [];
  const projectMatrix = data?.projectMatrix ?? [];
  const topProjects = data?.topProjects ?? [];
  const topStaff = data?.topStaff ?? [];
  const topDemandItems = data?.topDemandItems ?? [];
  const criticalItems = data?.criticalItems ?? [];
  const expiringSoonItems = data?.expiringSoonItems ?? [];
  const expiredItems = data?.expiredItems ?? [];
  const pendingPipeline = data?.pendingPipeline ?? [];
  const loanOverview = data?.loanOverview;
  const liveMovements = data?.liveMovements ?? [];

  const executiveNarrative = useMemo(() => {
    if (!summary) return "Synchronizing live inventory telemetry across projects.";
    const scopeText =
      selectedProject === "ALL"
        ? "across all active projects"
        : `within project ${selectedProject}`;
    const horizonText = selectedDays === "all" ? "across all recorded history" : `over the last ${selectedDays} days`;
    const flowVerb =
      summary.netPeriodFlow >= 0
        ? `a net stock build of +${formatNumber(summary.netPeriodFlow)} units`
        : `a net drawdown of ${formatNumber(summary.netPeriodFlow)} units`;
    const healthPct = percentage(summary.healthyItems, summary.totalItems || 1);

    return `Tracking ${formatNumber(summary.totalItems)} SKUs (${formatNumber(summary.totalQuantity)} units on hand, ${healthPct}% healthy) ${scopeText}. ${horizonText.charAt(0).toUpperCase() + horizonText.slice(1)}, inflows reached ${formatNumber(summary.periodCheckIn)} units against ${formatNumber(summary.periodCheckOut)} units consumed (${flowVerb} at ${summary.avgDailyCheckOut} units/day). Currently ${formatNumber(summary.atRiskItems)} SKUs are below safe threshold, ${formatNumber(summary.pendingRequestsCount)} requisition batches await approval, and ${formatNumber(summary.activeLoansCount)} inter-project loans are active.`;
  }, [summary, selectedProject, selectedDays]);

  const filteredLiveMovements = useMemo(() => {
    const q = movementSearch.trim().toLowerCase();
    return liveMovements.filter((m) => {
      if (movementTypeFilter !== "ALL" && m.movementType !== movementTypeFilter) return false;
      if (movementStatusFilter !== "ALL" && m.status !== movementStatusFilter) return false;
      if (!q) return true;
      return (
        m.itemName.toLowerCase().includes(q) ||
        m.itemCode.toLowerCase().includes(q) ||
        m.projectFor.toLowerCase().includes(q) ||
        m.requestedBy.toLowerCase().includes(q) ||
        (m.lotNumber ?? "").toLowerCase().includes(q) ||
        (m.remark ?? "").toLowerCase().includes(q)
      );
    });
  }, [liveMovements, movementSearch, movementTypeFilter, movementStatusFilter]);

  const sortedProjectMatrix = useMemo(() => {
    return [...projectMatrix].sort((a, b) => Number(b[projectSortBy] ?? 0) - Number(a[projectSortBy] ?? 0));
  }, [projectMatrix, projectSortBy]);

  const combinedExpiryList = useMemo(() => {
    const all = [...expiredItems, ...expiringSoonItems];
    if (expiryWindowFilter === "ALL") return all;
    return all.filter((i) => i.expiryWindow === expiryWindowFilter);
  }, [expiredItems, expiringSoonItems, expiryWindowFilter]);

  const hasActiveFilters = selectedProject !== "ALL" || selectedDays !== "180" || selectedCategory !== "ALL";

  const resetFilters = () => {
    setSelectedProject("ALL");
    setSelectedDays("180");
    setSelectedCategory("ALL");
  };

  const handlePrint = () => {
    const previousTitle = document.title;
    const dateStr = new Date().toISOString().slice(0, 10);
    document.title = `${dateStr} Inventory Report`;
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.title = previousTitle;
      }, 1500);
      setIsPrinting(false);
    }, 150);
  };

  const handleExportCsv = () => {
    if (!data) return;
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `${dateStr} Inventory Report.csv`;
    let headers: string[] = [];
    let rows: unknown[][] = [];

    if (activeTab === "movements") {
      headers = ["Occurred At", "Type", "Status", "Item", "Code", "Category", "Qty", "Unit", "Project", "Requested By", "Approver", "Disbursed", "Lot", "Total Price", "Currency", "Remark"];
      rows = filteredLiveMovements.map((m) => [
        m.occurredAt,
        m.movementType,
        m.status,
        m.itemName,
        m.itemCode,
        m.category,
        m.quantity,
        m.unit,
        m.projectFor,
        m.requestedBy,
        m.approver,
        m.isDisbursed ? "Yes" : "No",
        m.lotNumber ?? "",
        m.totalPrice ?? "",
        m.currency ?? "",
        m.remark ?? "",
      ]);
    } else if (activeTab === "projects") {
      headers = ["Project", "Unique SKUs", "Period Check-In", "Period Check-Out", "Total Check-In", "Total Check-Out", "Loaned In", "Loaned Out", "Net Available", "Pending Reqs", "Active Loans", "Overdue Loans", "At-Risk SKUs", "Spend", "Currency", "Last Activity"];
      rows = sortedProjectMatrix.map((p) => [
        p.project,
        p.uniqueItems,
        p.periodCheckIn,
        p.periodCheckOut,
        p.totalCheckIn,
        p.totalCheckOut,
        p.loanedIn,
        p.loanedOut,
        p.netAvailable,
        p.pendingRequests,
        p.activeLoans,
        p.overdueLoans,
        p.atRiskItems,
        p.spendTotal,
        p.currency ?? "",
        p.lastActivityAt ?? "",
      ]);
    } else if (activeTab === "risk") {
      headers = ["Item", "SKU", "Category", "Severity", "Current Qty", "Min Threshold", "Reorder Deficit", "Est Days of Cover", "Unit", "Expiry Date"];
      rows = criticalItems.map((i) => [
        i.name,
        i.sourceCode ?? i.sku,
        i.category,
        i.severity ?? "LOW",
        i.quantity,
        i.minThreshold,
        i.deficit ?? 0,
        i.daysOfCover ?? "",
        i.unit,
        i.expiryDate ?? "",
      ]);
    } else {
      headers = ["Category", "SKUs", "Units On Hand", "Check-In Total", "Check-Out Total", "At-Risk SKUs", "Out of Stock", "Expiring 90d", "Recorded Spend"];
      rows = categoryBreakdown.map((c) => [
        c.category,
        c.count,
        c.quantity,
        c.checkIn,
        c.checkOut,
        c.atRiskCount,
        c.outOfStockCount,
        c.expiringCount,
        c.spendAmount,
      ]);
    }

    const csvContent = [headers.map(escapeCsvCell).join(","), ...rows.map((r) => r.map(escapeCsvCell).join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const panelStyle: React.CSSProperties = {
    borderRadius: 16,
    border: "1px solid var(--color-border)",
    background: isDarkMode ? "var(--color-surface)" : "var(--color-surface-2)",
    boxShadow: "var(--shadow-sm)",
    overflow: "hidden",
  };

  const panelHeaderStyle: React.CSSProperties = {
    padding: "13px 16px",
    borderBottom: "1px solid var(--color-border)",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  };

  const controlSelectStyle: React.CSSProperties = {
    padding: "6px 11px",
    borderRadius: 9,
    border: "1px solid var(--color-border)",
    background: isDarkMode ? "var(--color-surface-2)" : "#ffffff",
    color: "var(--color-text)",
    fontSize: "12px",
    fontWeight: 600,
    outline: "none",
    cursor: "pointer",
  };

  const insightPalette = (severity: string) => {
    if (severity === "critical") {
      return {
        border: "rgba(220, 38, 38, 0.35)",
        bg: isDarkMode ? "rgba(220, 38, 38, 0.12)" : "rgba(254, 242, 242, 0.85)",
        accent: "#dc2626",
        icon: "🚨",
      };
    }
    if (severity === "warning") {
      return {
        border: "rgba(217, 119, 6, 0.35)",
        bg: isDarkMode ? "rgba(217, 119, 6, 0.12)" : "rgba(255, 251, 235, 0.85)",
        accent: "#d97706",
        icon: "⚠️",
      };
    }
    if (severity === "positive") {
      return {
        border: "rgba(22, 163, 74, 0.35)",
        bg: isDarkMode ? "rgba(22, 163, 74, 0.12)" : "rgba(240, 253, 244, 0.85)",
        accent: "#16a34a",
        icon: "✅",
      };
    }
    return {
      border: "rgba(1, 105, 111, 0.3)",
      bg: isDarkMode ? "rgba(1, 105, 111, 0.14)" : "rgba(237, 246, 246, 0.85)",
      accent: "var(--color-primary)",
      icon: "📡",
    };
  };

  const movementStatusBadge = (status: string, isDisbursed: boolean, type: "CHECK_IN" | "CHECK_OUT") => {
    if (status === "PENDING") {
      return { label: "PENDING APPROVAL", bg: "rgba(217,119,6,0.14)", color: "#d97706" };
    }
    if (status === "REJECTED") {
      return { label: "REJECTED", bg: "rgba(220,38,38,0.14)", color: "#dc2626" };
    }
    if (status === "PARTIAL") {
      return {
        label: isDisbursed ? "PARTIAL · DISBURSED" : "PARTIAL · AWAITING HAND-OFF",
        bg: "rgba(2,132,199,0.14)",
        color: "#0284c7",
      };
    }
    if (type === "CHECK_OUT" && !isDisbursed) {
      return { label: "APPROVED · READY", bg: "rgba(14,116,144,0.14)", color: "#0e7490" };
    }
    return { label: type === "CHECK_IN" ? "RECEIVED" : "DISBURSED", bg: "rgba(22,163,74,0.14)", color: "#16a34a" };
  };

  return (
    <div style={{ display: "grid", gap: 16, paddingBottom: 24 }}>
      <style>{`
        @media print {
          #root { display: none !important; }
          body { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
          #inventory-print-area {
            display: block !important;
            position: static !important;
            width: 100% !important;
            background: #ffffff !important;
            overflow: visible !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif !important;
            color: #0f172a !important;
          }
          #inventory-print-area .letterhead {
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            border-bottom: 2px solid #01696f !important;
            padding-bottom: 12px !important;
            margin-bottom: 20px !important;
          }
          #inventory-print-area .letterhead-logo {
            font-size: 20px !important;
            font-weight: 800 !important;
            color: #01696f !important;
            text-transform: uppercase !important;
          }
          #inventory-print-area .letterhead-dept {
            font-size: 10px !important;
            font-weight: 700 !important;
            text-align: right !important;
            color: #0f766e !important;
            text-transform: uppercase !important;
          }
          #inventory-print-area .doc-title-container {
            text-align: center !important;
            margin-bottom: 18px !important;
          }
          #inventory-print-area .doc-title {
            font-size: 17px !important;
            font-weight: 800 !important;
            text-transform: uppercase !important;
            margin: 0 !important;
            color: #01696f !important;
          }
          #inventory-print-area .doc-subtitle {
            font-size: 11px !important;
            color: #475569 !important;
            margin: 4px 0 0 !important;
          }
          #inventory-print-area .metadata-summary {
            display: grid !important;
            grid-template-columns: repeat(4, 1fr) !important;
            gap: 12px !important;
            background: #f8fafc !important;
            border: 1px solid #e2e8f0 !important;
            border-radius: 8px !important;
            padding: 10px 14px !important;
            margin-bottom: 20px !important;
          }
          #inventory-print-area .metadata-item { display: flex !important; flex-direction: column !important; }
          #inventory-print-area .metadata-label { font-size: 9px !important; font-weight: 700 !important; color: #64748b !important; text-transform: uppercase !important; }
          #inventory-print-area .metadata-value { font-size: 11px !important; font-weight: 600 !important; color: #0f172a !important; }
          #inventory-print-area .details-vertical { display: flex !important; flex-direction: column !important; gap: 18px !important; }
          #inventory-print-area .section-container { break-inside: avoid !important; page-break-inside: avoid !important; margin-bottom: 14px !important; }
          #inventory-print-area .section-title {
            font-size: 11px !important;
            font-weight: 800 !important;
            color: #01696f !important;
            text-transform: uppercase !important;
            border-bottom: 1.5px solid #01696f !important;
            padding-bottom: 4px !important;
            margin-bottom: 10px !important;
          }
          #inventory-print-area .print-page-shell {
            width: 100% !important;
            border-collapse: collapse !important;
            border: none !important;
            margin: 0 !important;
          }
          #inventory-print-area .print-page-spacer {
            height: 14mm !important;
            padding: 0 !important;
            border: none !important;
          }
          #inventory-print-area .print-page-body {
            padding: 0 16mm !important;
            border: none !important;
            vertical-align: top !important;
          }
          #inventory-print-area .details-vertical table { width: 100% !important; border-collapse: collapse !important; margin-top: 6px !important; }
          #inventory-print-area .details-vertical th {
            background: #f1f5f9 !important;
            font-weight: 700 !important;
            font-size: 9.5px !important;
            color: #475569 !important;
            text-transform: uppercase !important;
            padding: 5px 8px !important;
            border: 1px solid #e2e8f0 !important;
          }
          #inventory-print-area .details-vertical td {
            padding: 5px 8px !important;
            border: 1px solid #e2e8f0 !important;
            font-size: 10.5px !important;
            color: #0f172a !important;
          }
          #inventory-print-area .signature-section {
            display: flex !important;
            justify-content: flex-end !important;
            margin-top: 44px !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          #inventory-print-area .signature-box {
            width: 45% !important;
            border-top: 1px solid #94a3b8 !important;
            padding-top: 8px !important;
            text-align: center !important;
            font-size: 10.5px !important;
            color: #475569 !important;
          }
          @page { size: A4 portrait; margin: 0; }
        }
        #inventory-print-area { display: none; }
        @keyframes pulseDot {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.45; transform: scale(0.85); }
        }
      `}</style>

      {/* ── Executive Command Header & Filter Bar ── */}
      <div
        style={{
          padding: "18px 20px",
          borderRadius: 18,
          border: "1px solid var(--color-primary-highlight)",
          background: isDarkMode
            ? "var(--inventory-hero-bg)"
            : "linear-gradient(135deg, rgba(1, 105, 111, 0.08) 0%, rgba(255, 255, 255, 0.96) 55%, rgba(13, 111, 137, 0.06) 100%)",
          boxShadow: "var(--shadow-sm)",
          display: "grid",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
          <div style={{ maxWidth: 740 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
              <span
                style={{
                  fontSize: "10.5px",
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: "0.1em",
                  color: "var(--color-primary)",
                }}
              >
                Executive &amp; Project Manager Control Tower
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: "10.5px",
                  fontWeight: 700,
                  padding: "2px 9px",
                  borderRadius: 999,
                  background: isDarkMode ? "rgba(22, 163, 74, 0.16)" : "#dcfce7",
                  color: isDarkMode ? "#4ade80" : "#166534",
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: isFetching ? "#f59e0b" : "#16a34a",
                    animation: "pulseDot 2s infinite",
                  }}
                />
                {isFetching ? "Syncing live ledger…" : `Live · Synced ${data?.meta?.generatedAt ? formatRelativeTime(data.meta.generatedAt) : "now"}`}
              </span>
            </div>
            <h1 style={{ fontSize: "22px", fontWeight: 800, color: "var(--color-text)", lineHeight: 1.15, margin: 0 }}>
              Stock Inventory Intelligence &amp; Movement Monitor
            </h1>
            <p style={{ fontSize: "12.5px", color: "var(--color-text-muted)", marginTop: 5, lineHeight: 1.5 }}>
              {executiveNarrative}
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              style={{
                padding: "8px 13px",
                borderRadius: 10,
                border: "1px solid var(--color-border)",
                background: isDarkMode ? "var(--color-surface-2)" : "#ffffff",
                color: "var(--color-text)",
                fontSize: "12px",
                fontWeight: 700,
              }}
            >
              ↻ Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data}
              style={{
                padding: "8px 13px",
                borderRadius: 10,
                border: "1px solid var(--color-border)",
                background: isDarkMode ? "var(--color-surface-2)" : "#ffffff",
                color: "var(--color-text)",
                fontSize: "12px",
                fontWeight: 700,
              }}
            >
              ⬇ Export CSV
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={!data}
              style={{
                padding: "8px 15px",
                borderRadius: 10,
                background: "var(--color-primary)",
                color: "#ffffff",
                fontSize: "12px",
                fontWeight: 700,
                boxShadow: "0 2px 8px rgba(1, 105, 111, 0.25)",
              }}
            >
              🖨 Print / PDF Report
            </button>
          </div>
        </div>

        {/* Interactive Scope Filters + View Switcher */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            paddingTop: 12,
            borderTop: "1px solid var(--color-border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "11.5px", fontWeight: 700, color: "var(--color-text-muted)" }}>
              Project
              <select
                aria-label="Filter by project"
                value={selectedProject}
                onChange={(e) => setSelectedProject(e.target.value)}
                style={{
                  ...controlSelectStyle,
                  borderColor: selectedProject !== "ALL" ? "var(--color-primary)" : "var(--color-border)",
                }}
              >
                <option value="ALL">All Projects ({availableProjects.length})</option>
                {availableProjects.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "11.5px", fontWeight: 700, color: "var(--color-text-muted)" }}>
              Category
              <select
                aria-label="Filter by category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                style={{
                  ...controlSelectStyle,
                  borderColor: selectedCategory !== "ALL" ? "var(--color-primary)" : "var(--color-border)",
                }}
              >
                <option value="ALL">All Categories ({availableCategories.length})</option>
                {availableCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <div
              role="group"
              aria-label="Time horizon"
              style={{
                display: "inline-flex",
                padding: 3,
                borderRadius: 10,
                border: "1px solid var(--color-border)",
                background: isDarkMode ? "var(--color-surface-2)" : "#ffffff",
                gap: 2,
              }}
            >
              {TIME_HORIZONS.map((h) => {
                const active = selectedDays === h.value;
                return (
                  <button
                    key={h.value}
                    type="button"
                    onClick={() => setSelectedDays(h.value)}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 7,
                      fontSize: "11.5px",
                      fontWeight: 700,
                      background: active ? "var(--color-primary)" : "transparent",
                      color: active ? "#ffffff" : "var(--color-text-muted)",
                    }}
                  >
                    {h.label}
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                style={{
                  fontSize: "11.5px",
                  fontWeight: 700,
                  color: "var(--color-primary)",
                  padding: "5px 10px",
                  borderRadius: 8,
                  background: "var(--color-primary-soft)",
                }}
              >
                ✕ Reset Scope
              </button>
            )}
          </div>

          {/* 4-View Workspace Tabs */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {(
              [
                { key: "overview", label: "Executive Overview", icon: "📊" },
                {
                  key: "movements",
                  label: "Live Movement Feed",
                  icon: "🔄",
                  badge: liveMovements.length > 0 ? formatNumber(liveMovements.length) : undefined,
                },
                {
                  key: "projects",
                  label: "Projects & Loans",
                  icon: "📁",
                  badge:
                    (summary?.overdueLoansCount ?? 0) > 0
                      ? `${summary?.overdueLoansCount} overdue`
                      : projectMatrix.length > 0
                        ? formatNumber(projectMatrix.length)
                        : undefined,
                  badgeAlert: (summary?.overdueLoansCount ?? 0) > 0,
                },
                {
                  key: "risk",
                  label: "Risk & Expiry Radar",
                  icon: "🛡️",
                  badge:
                    summary && summary.atRiskItems + summary.expiredItems + summary.expiring30Days > 0
                      ? formatNumber(summary.atRiskItems + summary.expiredItems + summary.expiring30Days)
                      : undefined,
                  badgeAlert: (summary?.outOfStockItems ?? 0) + (summary?.expiredItems ?? 0) > 0,
                },
              ] as Array<{
                key: AnalyticsTabKey;
                label: string;
                icon: string;
                badge?: string;
                badgeAlert?: boolean;
              }>
            ).map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 12px",
                    borderRadius: 10,
                    fontSize: "12px",
                    fontWeight: active ? 800 : 600,
                    border: active ? "1.5px solid var(--color-primary)" : "1px solid var(--color-border)",
                    background: active ? "var(--color-primary)" : isDarkMode ? "var(--color-surface-2)" : "#ffffff",
                    color: active ? "#ffffff" : "var(--color-text)",
                  }}
                >
                  <span>{t.icon}</span>
                  <span>{t.label}</span>
                  {t.badge && (
                    <span
                      style={{
                        fontSize: "10px",
                        fontWeight: 800,
                        padding: "1px 6px",
                        borderRadius: 999,
                        background: active
                          ? "rgba(255,255,255,0.22)"
                          : t.badgeAlert
                            ? "rgba(220,38,38,0.14)"
                            : "var(--color-primary-soft)",
                        color: active ? "#ffffff" : t.badgeAlert ? "#dc2626" : "var(--color-primary)",
                      }}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {isLoading && (
        <div style={{ padding: 28, textAlign: "center", color: "var(--color-text-muted)", fontSize: "13px" }}>
          Loading real-time stock inventory intelligence…
        </div>
      )}

      {error && (
        <div
          style={{
            padding: "14px 16px",
            borderRadius: 12,
            border: "1px solid #fca5a5",
            background: isDarkMode ? "rgba(220,38,38,0.12)" : "#fef2f2",
            color: isDarkMode ? "#fca5a5" : "#991b1b",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          Unable to load stock analytics. Ensure the ROMS API service is running and you have `inventory:read` permission.
        </div>
      )}

      {!isLoading && !error && summary && data && (
        <>
          {/* ── 7-Card Executive KPI Strip ── */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 10 }}>
            {[
              {
                label: "Tracked SKUs",
                value: formatNumber(summary.totalItems),
                sub: `${percentage(summary.healthyItems, summary.totalItems || 1)}% healthy readiness`,
                tone: "#01696f",
                icon: "📦",
                onClick: () => setActiveTab("overview"),
              },
              {
                label: "Units On Hand",
                value: formatNumber(summary.totalQuantity),
                sub: `${formatNumber(summary.totalCheckOut)} cumulative out`,
                tone: "#0f766e",
                icon: "🧪",
                onClick: () => setActiveTab("overview"),
              },
              {
                label: `Period Flow (${selectedDays === "all" ? "All" : `${selectedDays}d`})`,
                value: `${summary.netPeriodFlow >= 0 ? "+" : ""}${formatNumber(summary.netPeriodFlow)}`,
                sub: `In ${formatNumber(summary.periodCheckIn)} · Out ${formatNumber(summary.periodCheckOut)}`,
                tone: summary.netPeriodFlow >= 0 ? "#16a34a" : "#d97706",
                icon: "📈",
                onClick: () => setActiveTab("movements"),
              },
              {
                label: "At-Risk / Stockouts",
                value: formatNumber(summary.atRiskItems),
                sub: `${formatNumber(summary.outOfStockItems)} empty · ${formatNumber(summary.lowStockItems)} low`,
                tone: summary.outOfStockItems > 0 ? "#dc2626" : "#d97706",
                icon: "⚠️",
                onClick: () => setActiveTab("risk"),
              },
              {
                label: "Shelf-Life Exposure",
                value: formatNumber(summary.expiredItems + summary.expiring90Days),
                sub: `${formatNumber(summary.expiredItems)} expired · ${formatNumber(summary.expiring30Days)} ≤30d`,
                tone: summary.expiredItems > 0 ? "#dc2626" : "#ea580c",
                icon: "⏳",
                onClick: () => setActiveTab("risk"),
              },
              {
                label: "Approval Pipeline",
                value: formatNumber(summary.pendingRequestsCount + summary.approvedAwaitingDisbursement),
                sub: `${formatNumber(summary.pendingRequestsCount)} pending · ${formatNumber(summary.approvedAwaitingDisbursement)} ready`,
                tone: "#0284c7",
                icon: "📋",
                onClick: () => setActiveTab("movements"),
              },
              {
                label: "Project Loans",
                value: formatNumber(summary.activeLoansCount),
                sub: `${formatNumber(summary.activeLoanedUnits)} units out · ${formatNumber(summary.overdueLoansCount)} overdue`,
                tone: summary.overdueLoansCount > 0 ? "#dc2626" : "#6b46c1",
                icon: "🤝",
                onClick: () => setActiveTab("projects"),
              },
            ].map((kpi) => (
              <button
                key={kpi.label}
                type="button"
                onClick={kpi.onClick}
                style={{
                  textAlign: "left",
                  padding: "13px 14px",
                  borderRadius: 14,
                  border: `1px solid ${kpi.tone}30`,
                  background: isDarkMode
                    ? "var(--color-surface)"
                    : `linear-gradient(135deg, ${kpi.tone}09, #ffffff)`,
                  boxShadow: "var(--shadow-sm)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <span style={{ fontSize: "10.5px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-muted)" }}>
                    {kpi.label}
                  </span>
                  <span style={{ fontSize: 15 }}>{kpi.icon}</span>
                </div>
                <div style={{ fontSize: "22px", fontWeight: 800, color: kpi.tone, lineHeight: 1.1 }}>{kpi.value}</div>
                <div style={{ fontSize: "11px", color: "var(--color-text-muted)", fontWeight: 600 }}>{kpi.sub}</div>
              </button>
            ))}
          </div>

          {/* Recorded Procurement Spend Strip */}
          {summary.spendByCurrency.length > 0 && (
            <div
              style={{
                padding: "10px 16px",
                borderRadius: 12,
                border: "1px solid var(--color-border)",
                background: "var(--color-surface)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
                fontSize: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--color-text)" }}>
                <span>💳 Recorded Procurement Value ({selectedDays === "all" ? "All Time" : `${selectedDays}D`} Check-Ins):</span>
                {summary.spendByCurrency.map((s) => (
                  <span
                    key={s.currency}
                    style={{
                      padding: "2px 10px",
                      borderRadius: 999,
                      background: "var(--color-primary-soft)",
                      color: "var(--color-primary)",
                      fontWeight: 800,
                    }}
                  >
                    {formatMoney(s.amount, s.currency)}
                  </span>
                ))}
              </div>
              <span style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                Computed from check-in ledger entries with recorded unit/total prices
              </span>
            </div>
          )}

          {/* ===================================================================== */}
          {/* TAB 1: EXECUTIVE OVERVIEW                                             */}
          {/* ===================================================================== */}
          {activeTab === "overview" && (
            <div style={{ display: "grid", gap: 16 }}>
              {/* Dynamic Executive Insights Grid */}
              {insights.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
                  {insights.map((ins) => {
                    const p = insightPalette(ins.severity);
                    return (
                      <button
                        key={ins.id}
                        type="button"
                        onClick={() => ins.tabHint && setActiveTab(ins.tabHint)}
                        style={{
                          textAlign: "left",
                          padding: "12px 14px",
                          borderRadius: 14,
                          border: `1px solid ${p.border}`,
                          background: p.bg,
                          display: "grid",
                          gap: 4,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: "12px", fontWeight: 800, color: p.accent, display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <span>{p.icon}</span>
                            <span>{ins.title}</span>
                          </span>
                          {ins.metric && (
                            <span
                              style={{
                                fontSize: "10.5px",
                                fontWeight: 800,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: isDarkMode ? "rgba(0,0,0,0.28)" : "rgba(255,255,255,0.8)",
                                color: p.accent,
                                flexShrink: 0,
                              }}
                            >
                              {ins.metric}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: "11.5px", color: "var(--color-text-muted)", lineHeight: 1.45 }}>
                          {ins.detail}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Primary Charts Row: Trend + Donut */}
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.65fr) minmax(300px, 1fr)", gap: 14 }}>
                <MovementTrendChart points={monthlyTrends} isDarkMode={isDarkMode} />
                <HealthDonutChart
                  summary={summary}
                  isDarkMode={isDarkMode}
                  onSelectRiskTab={() => setActiveTab("risk")}
                />
              </div>

              {/* Project Drivers + Staff Consumption + Category Mix */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
                <div style={panelStyle}>
                  <div style={panelHeaderStyle}>
                    <div>
                      <div style={{ fontSize: "12.5px", fontWeight: 800, color: "var(--color-text)" }}>
                        Top Projects by Consumption
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                        Click a project to scope the dashboard
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("projects")}
                      style={{ fontSize: "11px", fontWeight: 700, color: "var(--color-primary)" }}
                    >
                      Matrix →
                    </button>
                  </div>
                  <div style={{ padding: 14, display: "grid", gap: 10 }}>
                    {topProjects.length === 0 ? (
                      <div style={{ fontSize: "12px", color: "var(--color-text-muted)" }}>No project consumption recorded in this window.</div>
                    ) : (
                      topProjects.map((proj) => {
                        const maxOut = Math.max(...topProjects.map((p) => p.checkOut), 1);
                        const fill = Math.max(4, Math.round((proj.checkOut / maxOut) * 100));
                        const isSel = selectedProject.toLowerCase() === proj.project.toLowerCase();
                        return (
                          <button
                            key={proj.project}
                            type="button"
                            onClick={() => setSelectedProject(isSel ? "ALL" : proj.project)}
                            style={{
                              textAlign: "left",
                              padding: "7px 9px",
                              borderRadius: 10,
                              border: isSel ? "1.5px solid var(--color-primary)" : "1px solid transparent",
                              background: isSel ? "var(--color-primary-soft)" : "transparent",
                              display: "grid",
                              gap: 5,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 700 }}>
                              <span style={{ color: "var(--color-text)" }}>{proj.project}</span>
                              <span style={{ color: "var(--color-text-muted)" }}>
                                <strong style={{ color: "var(--color-text)" }}>{formatNumber(proj.checkOut)}</strong> out ({proj.sharePercent}%)
                              </span>
                            </div>
                            <div style={{ height: 7, borderRadius: 999, background: isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.07)", overflow: "hidden" }}>
                              <div style={{ width: `${fill}%`, height: "100%", borderRadius: 999, background: "#01696f" }} />
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div style={panelStyle}>
                  <div style={panelHeaderStyle}>
                    <div>
                      <div style={{ fontSize: "12.5px", fontWeight: 800, color: "var(--color-text)" }}>
                        Top Staff Consumers
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                        Requesters &amp; recipients in selected window
                      </div>
                    </div>
                  </div>
                  <div style={{ padding: 14, display: "grid", gap: 10 }}>
                    {topStaff.length === 0 ? (
                      <div style={{ fontSize: "12px", color: "var(--color-text-muted)" }}>No staff consumption records in this window.</div>
                    ) : (
                      topStaff.map((staff) => {
                        const maxOut = Math.max(...topStaff.map((s) => s.checkOut), 1);
                        const fill = Math.max(4, Math.round((staff.checkOut / maxOut) * 100));
                        return (
                          <div key={staff.name} style={{ display: "grid", gap: 4 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, fontSize: "12px" }}>
                              <span style={{ fontWeight: 700, color: "var(--color-text)" }}>
                                {staff.name}
                                <span style={{ fontSize: "10.5px", fontWeight: 500, color: "var(--color-text-muted)", marginLeft: 6 }}>
                                  ({staff.projects.slice(0, 2).join(", ")}{staff.projects.length > 2 ? ` +${staff.projects.length - 2}` : ""})
                                </span>
                              </span>
                              <span style={{ fontWeight: 700, color: "#d97706", flexShrink: 0 }}>
                                {formatNumber(staff.checkOut)} units
                              </span>
                            </div>
                            <div style={{ height: 7, borderRadius: 999, background: isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.07)", overflow: "hidden" }}>
                              <div style={{ width: `${fill}%`, height: "100%", borderRadius: 999, background: "#d97706" }} />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <CategoryMixBars
                  categories={categoryBreakdown}
                  isDarkMode={isDarkMode}
                  selectedCategory={selectedCategory}
                  onSelectCategory={(cat) => setSelectedCategory(cat)}
                />
              </div>

              {/* Bottom Row: High-Velocity SKUs + Live Updates Ticker */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 14 }}>
                <div style={panelStyle}>
                  <div style={panelHeaderStyle}>
                    <div>
                      <div style={{ fontSize: "12.5px", fontWeight: 800, color: "var(--color-text)" }}>
                        High-Velocity SKUs &amp; Burn Runway
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                        Estimated days of cover based on current period burn rate
                      </div>
                    </div>
                  </div>
                  <div className="table-responsive-container">
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid var(--color-border)", fontSize: "10.5px", color: "var(--color-text-muted)", textTransform: "uppercase" }}>
                          <th style={{ padding: "9px 14px", textAlign: "left" }}>Item</th>
                          <th style={{ padding: "9px 12px", textAlign: "right" }}>Period Out</th>
                          <th style={{ padding: "9px 12px", textAlign: "right" }}>On Hand</th>
                          <th style={{ padding: "9px 14px", textAlign: "right" }}>Cover</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topDemandItems.slice(0, 8).map((item) => {
                          const cover = item.daysOfCover;
                          const coverColor = cover == null ? "var(--color-text-muted)" : cover <= 14 ? "#dc2626" : cover <= 30 ? "#d97706" : "#16a34a";
                          return (
                            <tr key={item.id} style={{ borderBottom: "1px solid var(--color-border)" }}>
                              <td style={{ padding: "9px 14px" }}>
                                <div style={{ fontSize: "12px", fontWeight: 700, color: "var(--color-text)" }}>{item.name}</div>
                                <div style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>
                                  {item.sourceCode ?? item.sku} · {item.category}
                                </div>
                              </td>
                              <td style={{ padding: "9px 12px", textAlign: "right", fontSize: "12px", fontWeight: 800, color: "#d97706" }}>
                                {formatNumber(item.periodCheckOut ?? item.checkOutTotal)}
                              </td>
                              <td style={{ padding: "9px 12px", textAlign: "right", fontSize: "12px", fontWeight: 700, color: "var(--color-text)" }}>
                                {formatNumber(item.quantity)} {item.unit}
                              </td>
                              <td style={{ padding: "9px 14px", textAlign: "right", fontSize: "11.5px", fontWeight: 800, color: coverColor }}>
                                {cover != null ? `${cover}d` : "—"}
                              </td>
                            </tr>
                          );
                        })}
                        {topDemandItems.length === 0 && (
                          <tr>
                            <td colSpan={4} style={{ padding: 18, textAlign: "center", fontSize: "12px", color: "var(--color-text-muted)" }}>
                              No consumption records available yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={panelStyle}>
                  <div style={panelHeaderStyle}>
                    <div>
                      <div style={{ fontSize: "12.5px", fontWeight: 800, color: "var(--color-text)" }}>
                        Latest Stock Movement Updates
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                        Real-time feed across check-ins, disbursements &amp; requisitions
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("movements")}
                      style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--color-primary)" }}
                    >
                      Open Full Feed →
                    </button>
                  </div>
                  <div>
                    {liveMovements.slice(0, 7).map((m, idx) => {
                      const badge = movementStatusBadge(m.status, m.isDisbursed, m.movementType);
                      const isIn = m.movementType === "CHECK_IN";
                      return (
                        <div
                          key={m.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 12,
                            padding: "10px 14px",
                            borderBottom: idx < Math.min(7, liveMovements.length) - 1 ? "1px solid var(--color-border)" : "none",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                            <span
                              style={{
                                fontSize: "10px",
                                fontWeight: 800,
                                padding: "3px 7px",
                                borderRadius: 6,
                                background: isIn ? "rgba(13,148,136,0.14)" : "rgba(217,119,6,0.14)",
                                color: isIn ? "#0d9488" : "#d97706",
                                flexShrink: 0,
                              }}
                            >
                              {isIn ? "IN" : "OUT"}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: "12px", fontWeight: 700, color: "var(--color-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {m.itemName}{" "}
                                <span style={{ fontWeight: 600, color: "var(--color-text-muted)" }}>
                                  ({formatNumber(m.quantity)} {m.unit})
                                </span>
                              </div>
                              <div style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>
                                {m.projectFor} · {m.requestedBy} · {formatRelativeTime(m.occurredAt)}
                              </div>
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: "9.5px",
                              fontWeight: 800,
                              padding: "2px 7px",
                              borderRadius: 999,
                              background: badge.bg,
                              color: badge.color,
                              flexShrink: 0,
                            }}
                          >
                            {badge.label}
                          </span>
                        </div>
                      );
                    })}
                    {liveMovements.length === 0 && (
                      <div style={{ padding: 20, textAlign: "center", fontSize: "12px", color: "var(--color-text-muted)" }}>
                        No movement events found for this scope.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ===================================================================== */}
          {/* TAB 2: LIVE MOVEMENT FEED & APPROVAL PIPELINE                         */}
          {/* ===================================================================== */}
          {activeTab === "movements" && (
            <div style={{ display: "grid", gap: 16 }}>
              {/* Requisition Approval & Disbursement Pipeline */}
              <div style={panelStyle}>
                <div style={panelHeaderStyle}>
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--color-text)" }}>
                      Requisition &amp; Disbursement Pipeline
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                      Requests currently waiting for approver decision or storekeeper physical hand-off
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, fontSize: "11px", fontWeight: 700 }}>
                    <span style={{ padding: "3px 9px", borderRadius: 999, background: "rgba(217,119,6,0.14)", color: "#d97706" }}>
                      {formatNumber(summary.pendingRequestsCount)} Pending Approval
                    </span>
                    <span style={{ padding: "3px 9px", borderRadius: 999, background: "rgba(2,132,199,0.14)", color: "#0284c7" }}>
                      {formatNumber(summary.approvedAwaitingDisbursement)} Ready for Hand-Off
                    </span>
                  </div>
                </div>
                {pendingPipeline.length === 0 ? (
                  <div style={{ padding: 18, fontSize: "12px", color: "#16a34a", fontWeight: 700 }}>
                    ✅ No bottlenecked requisitions — all approved requests have been disbursed.
                  </div>
                ) : (
                  <div className="table-responsive-container" style={{ maxHeight: 280, overflowY: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid var(--color-border)", fontSize: "10.5px", color: "var(--color-text-muted)", textTransform: "uppercase" }}>
                          <th style={{ padding: "9px 14px", textAlign: "left" }}>Stage</th>
                          <th style={{ padding: "9px 12px", textAlign: "left" }}>Project</th>
                          <th style={{ padding: "9px 12px", textAlign: "left" }}>Requested By</th>
                          <th style={{ padding: "9px 12px", textAlign: "left" }}>Assigned Approver</th>
                          <th style={{ padding: "9px 12px", textAlign: "left" }}>Items Preview</th>
                          <th style={{ padding: "9px 12px", textAlign: "right" }}>Units</th>
                          <th style={{ padding: "9px 14px", textAlign: "right" }}>Age</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pendingPipeline.map((b) => {
                          const isPending = b.status === "PENDING";
                          return (
                            <tr key={b.requestBatchId} style={{ borderBottom: "1px solid var(--color-border)", fontSize: "12px" }}>
                              <td style={{ padding: "9px 14px" }}>
                                <span
                                  style={{
                                    fontSize: "10px",
                                    fontWeight: 800,
                                    padding: "2px 8px",
                                    borderRadius: 999,
                                    background: isPending ? "rgba(217,119,6,0.14)" : "rgba(2,132,199,0.14)",
                                    color: isPending ? "#d97706" : "#0284c7",
                                  }}
                                >
                                  {isPending ? "AWAITING APPROVAL" : "READY TO DISBURSE"}
                                </span>
                              </td>
                              <td style={{ padding: "9px 12px", fontWeight: 700, color: "var(--color-text)" }}>{b.projectFor}</td>
                              <td style={{ padding: "9px 12px", color: "var(--color-text)" }}>{b.requestedBy}</td>
                              <td style={{ padding: "9px 12px", color: "var(--color-text-muted)" }}>{b.approver}</td>
                              <td style={{ padding: "9px 12px", color: "var(--color-text-muted)", maxWidth: 240 }}>
                                {b.itemsPreview.join(", ")}
                                {b.itemCount > b.itemsPreview.length ? ` (+${b.itemCount - b.itemsPreview.length} more)` : ""}
                              </td>
                              <td style={{ padding: "9px 12px", textAlign: "right", fontWeight: 800, color: "var(--color-text)" }}>
                                {formatNumber(b.totalQty)} ({b.itemCount} lines)
                              </td>
                              <td
                                style={{
                                  padding: "9px 14px",
                                  textAlign: "right",
                                  fontWeight: 800,
                                  color: b.ageDays >= 3 ? "#dc2626" : "var(--color-text-muted)",
                                }}
                              >
                                {b.ageDays === 0 ? "Today" : `${b.ageDays}d`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Full Live Movement Stream */}
              <div style={panelStyle}>
                <div style={panelHeaderStyle}>
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--color-text)" }}>
                      Live Cross-System Stock Movement Ledger
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                      Showing {formatNumber(filteredLiveMovements.length)} of {formatNumber(liveMovements.length)} recent movements
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      type="search"
                      placeholder="Search item, SKU, staff, project, lot…"
                      value={movementSearch}
                      onChange={(e) => setMovementSearch(e.target.value)}
                      style={{
                        ...controlSelectStyle,
                        minWidth: 220,
                        cursor: "text",
                      }}
                    />
                    <select
                      aria-label="Movement type filter"
                      value={movementTypeFilter}
                      onChange={(e) => setMovementTypeFilter(e.target.value as "ALL" | "CHECK_IN" | "CHECK_OUT")}
                      style={controlSelectStyle}
                    >
                      <option value="ALL">All Movements</option>
                      <option value="CHECK_IN">Check-In Only</option>
                      <option value="CHECK_OUT">Check-Out Only</option>
                    </select>
                    <select
                      aria-label="Movement status filter"
                      value={movementStatusFilter}
                      onChange={(e) => setMovementStatusFilter(e.target.value)}
                      style={controlSelectStyle}
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="APPROVED">Approved</option>
                      <option value="PARTIAL">Partial</option>
                      <option value="PENDING">Pending</option>
                      <option value="REJECTED">Rejected</option>
                    </select>
                  </div>
                </div>

                <div className="table-responsive-container" style={{ maxHeight: 540, overflowY: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--color-border)", fontSize: "10.5px", color: "var(--color-text-muted)", textTransform: "uppercase" }}>
                        <th style={{ padding: "10px 14px", textAlign: "left" }}>Timestamp</th>
                        <th style={{ padding: "10px 10px", textAlign: "left" }}>Type</th>
                        <th style={{ padding: "10px 12px", textAlign: "left" }}>Item &amp; Lot</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Qty</th>
                        <th style={{ padding: "10px 12px", textAlign: "left" }}>Project</th>
                        <th style={{ padding: "10px 12px", textAlign: "left" }}>Actor / Approver</th>
                        <th style={{ padding: "10px 12px", textAlign: "left" }}>Status</th>
                        <th style={{ padding: "10px 14px", textAlign: "right" }}>Value / Remark</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLiveMovements.map((m) => {
                        const badge = movementStatusBadge(m.status, m.isDisbursed, m.movementType);
                        const isIn = m.movementType === "CHECK_IN";
                        return (
                          <tr key={m.id} style={{ borderBottom: "1px solid var(--color-border)", fontSize: "12px" }}>
                            <td style={{ padding: "10px 14px", whiteSpace: "nowrap" }}>
                              <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{formatDateTime(m.occurredAt)}</div>
                              <div style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>{formatRelativeTime(m.occurredAt)}</div>
                            </td>
                            <td style={{ padding: "10px 10px" }}>
                              <span
                                style={{
                                  fontSize: "10px",
                                  fontWeight: 800,
                                  padding: "3px 7px",
                                  borderRadius: 6,
                                  background: isIn ? "rgba(13,148,136,0.14)" : "rgba(217,119,6,0.14)",
                                  color: isIn ? "#0d9488" : "#d97706",
                                }}
                              >
                                {isIn ? "CHECK-IN" : "CHECK-OUT"}
                              </span>
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <div style={{ fontWeight: 700, color: "var(--color-text)" }}>{m.itemName}</div>
                              <div style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>
                                {m.itemCode || "No SKU"} · {m.category}
                                {m.lotNumber ? ` · Lot: ${m.lotNumber}` : ""}
                              </div>
                            </td>
                            <td style={{ padding: "10px 10px", textAlign: "right", fontWeight: 800, color: isIn ? "#0d9488" : "var(--color-text)", whiteSpace: "nowrap" }}>
                              {isIn ? "+" : "-"}
                              {formatNumber(m.quantity)} {m.unit}
                              {m.requestedQuantity > 0 && m.requestedQuantity !== m.quantity && (
                                <div style={{ fontSize: "10px", fontWeight: 500, color: "var(--color-text-muted)" }}>
                                  Req: {formatNumber(m.requestedQuantity)}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: "10px 12px", fontWeight: 700, color: "var(--color-text)" }}>{m.projectFor}</td>
                            <td style={{ padding: "10px 12px" }}>
                              <div style={{ color: "var(--color-text)", fontWeight: 600 }}>{m.requestedBy}</div>
                              {m.approver && m.approver !== "Unassigned" && (
                                <div style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>Appr: {m.approver}</div>
                              )}
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <span
                                style={{
                                  fontSize: "9.5px",
                                  fontWeight: 800,
                                  padding: "2px 7px",
                                  borderRadius: 999,
                                  background: badge.bg,
                                  color: badge.color,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td style={{ padding: "10px 14px", textAlign: "right", maxWidth: 220 }}>
                              {m.totalPrice && m.totalPrice > 0 && (
                                <div style={{ fontWeight: 700, color: "var(--color-primary)" }}>
                                  {formatMoney(m.totalPrice, m.currency ?? "ETB")}
                                </div>
                              )}
                              {m.remark && (
                                <div
                                  title={m.remark}
                                  style={{
                                    fontSize: "10.5px",
                                    color: "var(--color-text-muted)",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {m.remark}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredLiveMovements.length === 0 && (
                        <tr>
                          <td colSpan={8} style={{ padding: 24, textAlign: "center", fontSize: "12.5px", color: "var(--color-text-muted)" }}>
                            No movement records match your current search/filter criteria.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ===================================================================== */}
          {/* TAB 3: PROJECTS & INTER-PROJECT LOANS                                 */}
          {/* ===================================================================== */}
          {activeTab === "projects" && (
            <div style={{ display: "grid", gap: 16 }}>
              <div style={panelStyle}>
                <div style={panelHeaderStyle}>
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--color-text)" }}>
                      Cross-Project Allocation, Consumption &amp; Balance Matrix
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                      Click any project row to filter the entire Executive Analytics view to that project
                    </div>
                  </div>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "11.5px", fontWeight: 700, color: "var(--color-text-muted)" }}>
                    Sort By
                    <select
                      value={projectSortBy}
                      onChange={(e) => setProjectSortBy(e.target.value as typeof projectSortBy)}
                      style={controlSelectStyle}
                    >
                      <option value="periodCheckOut">Period Consumption</option>
                      <option value="netAvailable">Net Available Balance</option>
                      <option value="atRiskItems">At-Risk SKUs</option>
                      <option value="pendingRequests">Pending Requests</option>
                    </select>
                  </label>
                </div>
                <div className="table-responsive-container">
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--color-border)", fontSize: "10.5px", color: "var(--color-text-muted)", textTransform: "uppercase" }}>
                        <th style={{ padding: "10px 14px", textAlign: "left" }}>Project</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>SKUs</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Period In</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Period Out</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Net Balance</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Loans (+In / -Out)</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Pending Reqs</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>At-Risk SKUs</th>
                        <th style={{ padding: "10px 14px", textAlign: "right" }}>Last Activity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedProjectMatrix.map((p) => {
                        const isSelected = selectedProject.toLowerCase() === p.project.toLowerCase();
                        return (
                          <tr
                            key={p.project}
                            onClick={() => setSelectedProject(isSelected ? "ALL" : p.project)}
                            style={{
                              borderBottom: "1px solid var(--color-border)",
                              fontSize: "12px",
                              cursor: "pointer",
                              background: isSelected ? "var(--color-primary-soft)" : "transparent",
                            }}
                          >
                            <td style={{ padding: "10px 14px", fontWeight: 800, color: "var(--color-text)" }}>
                              {p.project}
                              {isSelected && (
                                <span style={{ marginLeft: 8, fontSize: "10px", color: "var(--color-primary)" }}>(Scoped)</span>
                              )}
                            </td>
                            <td style={{ padding: "10px 10px", textAlign: "right" }}>{formatNumber(p.uniqueItems)}</td>
                            <td style={{ padding: "10px 10px", textAlign: "right", color: "#0d9488", fontWeight: 700 }}>
                              +{formatNumber(p.periodCheckIn)}
                            </td>
                            <td style={{ padding: "10px 10px", textAlign: "right", color: "#d97706", fontWeight: 700 }}>
                              -{formatNumber(p.periodCheckOut)}
                            </td>
                            <td style={{ padding: "10px 10px", textAlign: "right", fontWeight: 800, color: "var(--color-text)" }}>
                              {formatNumber(p.netAvailable)}
                            </td>
                            <td style={{ padding: "10px 10px", textAlign: "right", fontSize: "11.5px", color: "var(--color-text-muted)" }}>
                              <span style={{ color: p.loanedIn > 0 ? "#0284c7" : "inherit" }}>+{formatNumber(p.loanedIn)}</span> /{" "}
                              <span style={{ color: p.loanedOut > 0 ? "#6b46c1" : "inherit" }}>-{formatNumber(p.loanedOut)}</span>
                            </td>
                            <td style={{ padding: "10px 10px", textAlign: "right" }}>
                              {p.pendingRequests > 0 ? (
                                <span style={{ padding: "2px 7px", borderRadius: 999, background: "rgba(217,119,6,0.14)", color: "#d97706", fontWeight: 800, fontSize: "11px" }}>
                                  {p.pendingRequests}
                                </span>
                              ) : (
                                "0"
                              )}
                            </td>
                            <td style={{ padding: "10px 10px", textAlign: "right" }}>
                              {p.atRiskItems > 0 ? (
                                <span style={{ padding: "2px 7px", borderRadius: 999, background: "rgba(220,38,38,0.14)", color: "#dc2626", fontWeight: 800, fontSize: "11px" }}>
                                  {p.atRiskItems}
                                </span>
                              ) : (
                                <span style={{ color: "#16a34a", fontWeight: 700 }}>0</span>
                              )}
                            </td>
                            <td style={{ padding: "10px 14px", textAlign: "right", fontSize: "11.5px", color: "var(--color-text-muted)" }}>
                              {formatRelativeTime(p.lastActivityAt)}
                            </td>
                          </tr>
                        );
                      })}
                      {sortedProjectMatrix.length === 0 && (
                        <tr>
                          <td colSpan={9} style={{ padding: 20, textAlign: "center", fontSize: "12px", color: "var(--color-text-muted)" }}>
                            No project activity recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Inter-Project Loan Governance */}
              {loanOverview && (
                <div style={panelStyle}>
                  <div style={panelHeaderStyle}>
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--color-text)" }}>
                        Inter-Project Stock Loans &amp; Return Compliance
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                        Tracks active borrowing/lending across projects and highlights overdue returns
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: "11px", fontWeight: 700 }}>
                      <span style={{ padding: "3px 9px", borderRadius: 999, background: "rgba(107,70,193,0.14)", color: "#7c3aed" }}>
                        {loanOverview.approvedCount} Active ({formatNumber(loanOverview.totalActiveUnits)} units)
                      </span>
                      <span style={{ padding: "3px 9px", borderRadius: 999, background: "rgba(217,119,6,0.14)", color: "#d97706" }}>
                        {loanOverview.pendingCount} Pending
                      </span>
                      {loanOverview.overdueCount > 0 && (
                        <span style={{ padding: "3px 9px", borderRadius: 999, background: "rgba(220,38,38,0.14)", color: "#dc2626" }}>
                          {loanOverview.overdueCount} Overdue
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="table-responsive-container">
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid var(--color-border)", fontSize: "10.5px", color: "var(--color-text-muted)", textTransform: "uppercase" }}>
                          <th style={{ padding: "10px 14px", textAlign: "left" }}>Loan Code</th>
                          <th style={{ padding: "10px 12px", textAlign: "left" }}>Item</th>
                          <th style={{ padding: "10px 12px", textAlign: "left" }}>Lender → Borrower</th>
                          <th style={{ padding: "10px 12px", textAlign: "left" }}>Requested By</th>
                          <th style={{ padding: "10px 10px", textAlign: "right" }}>Outstanding / Approved</th>
                          <th style={{ padding: "10px 12px", textAlign: "left" }}>Due Date</th>
                          <th style={{ padding: "10px 14px", textAlign: "right" }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loanOverview.loans.map((l) => (
                          <tr key={l.id} style={{ borderBottom: "1px solid var(--color-border)", fontSize: "12px" }}>
                            <td style={{ padding: "10px 14px", fontWeight: 800, color: "var(--color-text)" }}>{l.loanCode}</td>
                            <td style={{ padding: "10px 12px" }}>
                              <div style={{ fontWeight: 700, color: "var(--color-text)" }}>{l.itemName}</div>
                              <div style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>{l.itemSku}</div>
                            </td>
                            <td style={{ padding: "10px 12px", fontWeight: 600, color: "var(--color-text)" }}>
                              {l.lenderProject} → {l.borrowerProject}
                            </td>
                            <td style={{ padding: "10px 12px", color: "var(--color-text-muted)" }}>{l.requestedBy}</td>
                            <td style={{ padding: "10px 10px", textAlign: "right", fontWeight: 700 }}>
                              {formatNumber(l.outstandingQuantity)} / {formatNumber(l.approvedQuantity ?? l.requestedQuantity)} {l.unit}
                            </td>
                            <td style={{ padding: "10px 12px", color: l.isOverdue ? "#dc2626" : "var(--color-text-muted)", fontWeight: l.isOverdue ? 800 : 500 }}>
                              {formatShortDate(l.dueDate)}
                            </td>
                            <td style={{ padding: "10px 14px", textAlign: "right" }}>
                              <span
                                style={{
                                  fontSize: "10px",
                                  fontWeight: 800,
                                  padding: "2px 8px",
                                  borderRadius: 999,
                                  background: l.isOverdue
                                    ? "rgba(220,38,38,0.14)"
                                    : l.status === "APPROVED"
                                      ? "rgba(107,70,193,0.14)"
                                      : l.status === "RETURNED"
                                        ? "rgba(22,163,74,0.14)"
                                        : "rgba(217,119,6,0.14)",
                                  color: l.isOverdue
                                    ? "#dc2626"
                                    : l.status === "APPROVED"
                                      ? "#7c3aed"
                                      : l.status === "RETURNED"
                                        ? "#16a34a"
                                        : "#d97706",
                                }}
                              >
                                {l.isOverdue ? "OVERDUE" : l.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {loanOverview.loans.length === 0 && (
                          <tr>
                            <td colSpan={7} style={{ padding: 20, textAlign: "center", fontSize: "12px", color: "var(--color-text-muted)" }}>
                              No inter-project loan records found for this scope.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ===================================================================== */}
          {/* TAB 4: RISK, REORDER & EXPIRY RADAR                                   */}
          {/* ===================================================================== */}
          {activeTab === "risk" && (
            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 14 }}>
                {/* Priority Reorder Queue */}
                <div style={panelStyle}>
                  <div style={panelHeaderStyle}>
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--color-text)" }}>
                        Priority Replenishment &amp; Reorder Queue
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                        Items at or below minimum safety threshold, ranked by urgency
                      </div>
                    </div>
                    <span style={{ fontSize: "11px", fontWeight: 800, padding: "3px 9px", borderRadius: 999, background: "rgba(220,38,38,0.12)", color: "#dc2626" }}>
                      {formatNumber(criticalItems.length)} Action Items
                    </span>
                  </div>
                  <div className="table-responsive-container" style={{ maxHeight: 420, overflowY: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid var(--color-border)", fontSize: "10.5px", color: "var(--color-text-muted)", textTransform: "uppercase" }}>
                          <th style={{ padding: "9px 14px", textAlign: "left" }}>Item</th>
                          <th style={{ padding: "9px 10px", textAlign: "left" }}>Severity</th>
                          <th style={{ padding: "9px 10px", textAlign: "right" }}>On Hand / Min</th>
                          <th style={{ padding: "9px 10px", textAlign: "right" }}>Deficit</th>
                          <th style={{ padding: "9px 14px", textAlign: "right" }}>Cover</th>
                        </tr>
                      </thead>
                      <tbody>
                        {criticalItems.map((item) => {
                          const isOut = item.quantity <= 0;
                          const isCrit = item.severity === "CRITICAL";
                          const tone = isOut ? "#dc2626" : isCrit ? "#ea580c" : "#d97706";
                          return (
                            <tr key={item.id} style={{ borderBottom: "1px solid var(--color-border)", fontSize: "12px" }}>
                              <td style={{ padding: "9px 14px" }}>
                                <div style={{ fontWeight: 700, color: "var(--color-text)" }}>{item.name}</div>
                                <div style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>
                                  {item.sourceCode ?? item.sku} · {item.category}
                                </div>
                              </td>
                              <td style={{ padding: "9px 10px" }}>
                                <span style={{ fontSize: "10px", fontWeight: 800, padding: "2px 7px", borderRadius: 999, background: `${tone}18`, color: tone }}>
                                  {isOut ? "OUT OF STOCK" : isCrit ? "CRITICAL" : "LOW"}
                                </span>
                              </td>
                              <td style={{ padding: "9px 10px", textAlign: "right", fontWeight: 700, color: "var(--color-text)" }}>
                                {formatNumber(item.quantity)} / {formatNumber(item.minThreshold)}
                              </td>
                              <td style={{ padding: "9px 10px", textAlign: "right", fontWeight: 800, color: "#dc2626" }}>
                                {item.deficit && item.deficit > 0 ? `+${formatNumber(item.deficit)} ${item.unit}` : "Reorder"}
                              </td>
                              <td style={{ padding: "9px 14px", textAlign: "right", fontWeight: 700, color: tone }}>
                                {item.daysOfCover != null ? `${item.daysOfCover}d` : "—"}
                              </td>
                            </tr>
                          );
                        })}
                        {criticalItems.length === 0 && (
                          <tr>
                            <td colSpan={5} style={{ padding: 24, textAlign: "center", fontSize: "12.5px", color: "#16a34a", fontWeight: 700 }}>
                              ✅ All tracked items are above minimum threshold!
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Shelf-Life & Expiry Radar */}
                <div style={panelStyle}>
                  <div style={panelHeaderStyle}>
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--color-text)" }}>
                        Shelf-Life &amp; Expiry Radar
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                        Active stock on hand that is expired or expiring within 90 days
                      </div>
                    </div>
                    <select
                      aria-label="Filter expiry window"
                      value={expiryWindowFilter}
                      onChange={(e) => setExpiryWindowFilter(e.target.value as typeof expiryWindowFilter)}
                      style={controlSelectStyle}
                    >
                      <option value="ALL">All ({expiredItems.length + expiringSoonItems.length})</option>
                      <option value="EXPIRED">Expired ({expiredItems.length})</option>
                      <option value="0-30d">0–30 Days ({summary.expiring30Days})</option>
                      <option value="31-60d">31–60 Days</option>
                      <option value="61-90d">61–90 Days</option>
                    </select>
                  </div>
                  <div className="table-responsive-container" style={{ maxHeight: 420, overflowY: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid var(--color-border)", fontSize: "10.5px", color: "var(--color-text-muted)", textTransform: "uppercase" }}>
                          <th style={{ padding: "9px 14px", textAlign: "left" }}>Item</th>
                          <th style={{ padding: "9px 10px", textAlign: "left" }}>Window</th>
                          <th style={{ padding: "9px 12px", textAlign: "left" }}>Expiry Date</th>
                          <th style={{ padding: "9px 14px", textAlign: "right" }}>On-Hand Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {combinedExpiryList.map((item) => {
                          const isExpired = item.expiryWindow === "EXPIRED";
                          const tone = isExpired ? "#dc2626" : item.expiryWindow === "0-30d" ? "#ea580c" : "#d97706";
                          return (
                            <tr key={`${item.id}-${item.expiryWindow}`} style={{ borderBottom: "1px solid var(--color-border)", fontSize: "12px" }}>
                              <td style={{ padding: "9px 14px" }}>
                                <div style={{ fontWeight: 700, color: "var(--color-text)" }}>{item.name}</div>
                                <div style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>
                                  {item.sku} · {item.category}
                                </div>
                              </td>
                              <td style={{ padding: "9px 10px" }}>
                                <span style={{ fontSize: "10px", fontWeight: 800, padding: "2px 7px", borderRadius: 999, background: `${tone}18`, color: tone }}>
                                  {isExpired ? "EXPIRED" : `${item.daysUntilExpiry}d left`}
                                </span>
                              </td>
                              <td style={{ padding: "9px 12px", fontWeight: 600, color: tone }}>
                                {formatShortDate(item.expiryDate)}
                              </td>
                              <td style={{ padding: "9px 14px", textAlign: "right", fontWeight: 700, color: "var(--color-text)" }}>
                                {formatNumber(item.quantity)} {item.unit}
                              </td>
                            </tr>
                          );
                        })}
                        {combinedExpiryList.length === 0 && (
                          <tr>
                            <td colSpan={4} style={{ padding: 24, textAlign: "center", fontSize: "12.5px", color: "#16a34a", fontWeight: 700 }}>
                              ✅ No expired or near-expiry stock in this window.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Full Category Risk & Velocity Matrix */}
              <div style={panelStyle}>
                <div style={panelHeaderStyle}>
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--color-text)" }}>
                      Category Health &amp; Risk Breakdown
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                      Stock concentration, cumulative velocity, and risk exposure across categories
                    </div>
                  </div>
                </div>
                <div className="table-responsive-container">
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--color-border)", fontSize: "10.5px", color: "var(--color-text-muted)", textTransform: "uppercase" }}>
                        <th style={{ padding: "10px 14px", textAlign: "left" }}>Category</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>SKUs</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Units On Hand</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Total Check-In</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>Total Check-Out</th>
                        <th style={{ padding: "10px 10px", textAlign: "right" }}>At-Risk SKUs</th>
                        <th style={{ padding: "10px 14px", textAlign: "right" }}>Expiring ≤90d</th>
                      </tr>
                    </thead>
                    <tbody>
                      {categoryBreakdown.map((cat) => (
                        <tr key={cat.category} style={{ borderBottom: "1px solid var(--color-border)", fontSize: "12px" }}>
                          <td style={{ padding: "10px 14px", fontWeight: 800, color: "var(--color-text)" }}>{cat.category}</td>
                          <td style={{ padding: "10px 10px", textAlign: "right" }}>{formatNumber(cat.count)}</td>
                          <td style={{ padding: "10px 10px", textAlign: "right", fontWeight: 700 }}>{formatNumber(cat.quantity)}</td>
                          <td style={{ padding: "10px 10px", textAlign: "right", color: "#0d9488", fontWeight: 600 }}>{formatNumber(cat.checkIn)}</td>
                          <td style={{ padding: "10px 10px", textAlign: "right", color: "#d97706", fontWeight: 600 }}>{formatNumber(cat.checkOut)}</td>
                          <td style={{ padding: "10px 10px", textAlign: "right", color: cat.atRiskCount > 0 ? "#dc2626" : "#16a34a", fontWeight: 800 }}>
                            {formatNumber(cat.atRiskCount)}
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "right", color: cat.expiringCount > 0 ? "#ea580c" : "var(--color-text-muted)", fontWeight: 700 }}>
                            {formatNumber(cat.expiringCount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {isPrinting && data && (
        <AnalyticsPrintReport data={data} executiveNarrative={executiveNarrative} />
      )}
    </div>
  );
}
