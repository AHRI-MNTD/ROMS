import React from "react";
import { createPortal } from "react-dom";
import logoAhri from "../../../../../assets/logo_ahri.png";
import {
  AnalyticsResponse,
  formatMoney,
  formatNumber,
  formatShortDate,
} from "./analyticsTypes";

export function AnalyticsPrintReport({
  data,
  executiveNarrative,
}: {
  data: AnalyticsResponse;
  executiveNarrative: string;
}) {
  const {
    summary,
    insights,
    projectMatrix,
    criticalItems,
    expiringSoonItems,
    expiredItems,
    topDemandItems,
    categoryBreakdown,
    monthlyTrends,
    loanOverview,
    meta,
  } = data;

  const scopeLabel = meta.project === "ALL" ? "All Active Projects (Global)" : `Project: ${meta.project}`;
  const horizonLabel = meta.days === "all" ? "All Recorded History" : `Last ${meta.days} Days`;
  const categoryLabel = meta.category === "ALL" ? "All Categories" : meta.category;

  return createPortal(
    <div id="inventory-print-area">
      <table className="print-page-shell">
        <thead>
          <tr>
            <td className="print-page-spacer" />
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="print-page-body">
              <div className="letterhead">
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <img src={logoAhri} style={{ height: "45px" }} alt="AHRI Logo" />
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <span className="letterhead-logo">AHRI.MNTD</span>
                    <span style={{ fontSize: "10px", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>
                      Armauer Hansen Research Institute
                    </span>
                  </div>
                </div>
              </div>

      <div className="doc-title-container">
        <h1 className="doc-title">Executive Stock Inventory &amp; Movement Report</h1>
        <p className="doc-subtitle">
          {scopeLabel} · {horizonLabel} · {categoryLabel}
        </p>
      </div>

      <div className="metadata-summary">
        <div className="metadata-item">
          <span className="metadata-label">Scope</span>
          <span className="metadata-value">{meta.project === "ALL" ? "All Projects" : meta.project}</span>
        </div>
        <div className="metadata-item">
          <span className="metadata-label">Time Window</span>
          <span className="metadata-value">{horizonLabel}</span>
        </div>
        <div className="metadata-item">
          <span className="metadata-label">Category Filter</span>
          <span className="metadata-value">{categoryLabel}</span>
        </div>
        <div className="metadata-item">
          <span className="metadata-label">Generated On</span>
          <span className="metadata-value">{formatShortDate(meta.generatedAt)}</span>
        </div>
      </div>

      <div className="details-vertical">
        <div className="section-container">
          <div className="section-title">Section 1: Executive Briefing &amp; Key Signals</div>
          <p style={{ fontSize: "11.5px", lineHeight: 1.6, margin: "6px 0 10px", color: "#334155" }}>
            {executiveNarrative}
          </p>
          {insights.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th style={{ width: "16%" }}>Priority</th>
                  <th style={{ width: "34%" }}>Signal</th>
                  <th>Operational Detail</th>
                </tr>
              </thead>
              <tbody>
                {insights.map((ins) => (
                  <tr key={ins.id}>
                    <td style={{ fontWeight: 700, textTransform: "uppercase", fontSize: "10px" }}>{ins.severity}</td>
                    <td style={{ fontWeight: 600 }}>{ins.title}</td>
                    <td>{ins.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="section-container">
          <div className="section-title">Section 2: Core Stock &amp; Movement KPIs</div>
          <table>
            <thead>
              <tr>
                <th>Tracked SKUs</th>
                <th>Units On Hand</th>
                <th>Period Check-In</th>
                <th>Period Check-Out</th>
                <th>Net Flow</th>
                <th>At-Risk SKUs</th>
                <th>Pending Requests</th>
                <th>Active / Overdue Loans</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ textAlign: "center", fontWeight: "bold" }}>{formatNumber(summary.totalItems)}</td>
                <td style={{ textAlign: "center", fontWeight: "bold" }}>{formatNumber(summary.totalQuantity)}</td>
                <td style={{ textAlign: "center" }}>{formatNumber(summary.periodCheckIn)}</td>
                <td style={{ textAlign: "center" }}>{formatNumber(summary.periodCheckOut)}</td>
                <td style={{ textAlign: "center", fontWeight: "bold" }}>
                  {summary.netPeriodFlow >= 0 ? "+" : ""}
                  {formatNumber(summary.netPeriodFlow)}
                </td>
                <td style={{ textAlign: "center", color: "#dc2626", fontWeight: "bold" }}>{formatNumber(summary.atRiskItems)}</td>
                <td style={{ textAlign: "center" }}>{formatNumber(summary.pendingRequestsCount)}</td>
                <td style={{ textAlign: "center" }}>
                  {formatNumber(summary.activeLoansCount)} ({formatNumber(summary.overdueLoansCount)} overdue)
                </td>
              </tr>
            </tbody>
          </table>

          {summary.spendByCurrency.length > 0 && (
            <p style={{ fontSize: "11px", marginTop: "8px", color: "#334155" }}>
              <strong>Recorded Procurement Spend (Period):</strong>{" "}
              {summary.spendByCurrency.map((s) => formatMoney(s.amount, s.currency)).join(" · ")}
            </p>
          )}
        </div>

        <div className="section-container">
          <div className="section-title">Section 3: Cross-Project Stock &amp; Consumption Matrix</div>
          {projectMatrix.length === 0 ? (
            <p style={{ fontSize: "11px", fontStyle: "italic", color: "#64748b" }}>No project allocation records found.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Project</th>
                  <th>SKUs</th>
                  <th>Period In</th>
                  <th>Period Out</th>
                  <th>Net Available</th>
                  <th>Loaned In / Out</th>
                  <th>Pending Reqs</th>
                  <th>At-Risk</th>
                </tr>
              </thead>
              <tbody>
                {projectMatrix.slice(0, 15).map((p) => (
                  <tr key={p.project}>
                    <td style={{ fontWeight: 600 }}>{p.project}</td>
                    <td style={{ textAlign: "right" }}>{formatNumber(p.uniqueItems)}</td>
                    <td style={{ textAlign: "right" }}>{formatNumber(p.periodCheckIn)}</td>
                    <td style={{ textAlign: "right" }}>{formatNumber(p.periodCheckOut)}</td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>{formatNumber(p.netAvailable)}</td>
                    <td style={{ textAlign: "right" }}>
                      +{formatNumber(p.loanedIn)} / -{formatNumber(p.loanedOut)}
                    </td>
                    <td style={{ textAlign: "right" }}>{formatNumber(p.pendingRequests)}</td>
                    <td style={{ textAlign: "right", color: p.atRiskItems > 0 ? "#dc2626" : "inherit" }}>
                      {formatNumber(p.atRiskItems)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="section-container">
          <div className="section-title">Section 4: Priority Reorder &amp; At-Risk Stock Register</div>
          {criticalItems.length === 0 ? (
            <p style={{ fontSize: "11px", fontStyle: "italic", color: "#64748b" }}>No stock items are currently at risk.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th style={{ width: "32%" }}>Item Name</th>
                  <th>SKU / Code</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Current</th>
                  <th>Min</th>
                  <th>Deficit</th>
                  <th>Est. Cover</th>
                </tr>
              </thead>
              <tbody>
                {criticalItems.slice(0, 20).map((item) => {
                  const status = item.quantity <= 0 ? "Out of Stock" : item.severity === "CRITICAL" ? "Critical Low" : "Low Stock";
                  const color = item.quantity <= 0 ? "#dc2626" : "#d97706";
                  return (
                    <tr key={item.id}>
                      <td style={{ fontWeight: 600 }}>{item.name}</td>
                      <td>{item.sourceCode ?? item.sku}</td>
                      <td>{item.category}</td>
                      <td style={{ color, fontWeight: "bold" }}>{status}</td>
                      <td style={{ textAlign: "right" }}>{formatNumber(item.quantity)}</td>
                      <td style={{ textAlign: "right" }}>{formatNumber(item.minThreshold)}</td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>{formatNumber(item.deficit ?? 0)}</td>
                      <td style={{ textAlign: "right" }}>
                        {item.daysOfCover != null ? `${item.daysOfCover}d` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="section-container">
          <div className="section-title">Section 5: Shelf-Life &amp; Expiry Audit (Expired &amp; Next 90 Days)</div>
          {expiredItems.length === 0 && expiringSoonItems.length === 0 ? (
            <p style={{ fontSize: "11px", fontStyle: "italic", color: "#64748b" }}>
              No expired or expiring stock items on hand within the next 90 days.
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th style={{ width: "38%" }}>Item Name</th>
                  <th>SKU</th>
                  <th>Window</th>
                  <th>Expiry Date</th>
                  <th>Qty On Hand</th>
                </tr>
              </thead>
              <tbody>
                {[...expiredItems, ...expiringSoonItems].slice(0, 20).map((item) => (
                  <tr key={`${item.id}-${item.expiryWindow}`}>
                    <td style={{ fontWeight: 600 }}>{item.name}</td>
                    <td>{item.sku}</td>
                    <td style={{ fontWeight: 700, color: item.expiryWindow === "EXPIRED" ? "#dc2626" : "#ea580c" }}>
                      {item.expiryWindow ?? "—"}
                    </td>
                    <td>{formatShortDate(item.expiryDate)}</td>
                    <td style={{ textAlign: "right" }}>
                      {formatNumber(item.quantity)} {item.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="section-container">
          <div className="section-title">Section 6: Top Demand Items &amp; Category Mix</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "18px" }}>
            <div>
              <h4 style={{ margin: "4px 0 8px", fontSize: "11px", color: "#475569" }}>Top Consumption SKUs</h4>
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th style={{ width: "80px" }}>Period Out</th>
                    <th style={{ width: "70px" }}>On Hand</th>
                  </tr>
                </thead>
                <tbody>
                  {topDemandItems.slice(0, 8).map((item) => (
                    <tr key={item.id}>
                      <td style={{ fontWeight: 600 }}>{item.name}</td>
                      <td style={{ textAlign: "right" }}>{formatNumber(item.periodCheckOut ?? item.checkOutTotal)}</td>
                      <td style={{ textAlign: "right" }}>{formatNumber(item.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h4 style={{ margin: "4px 0 8px", fontSize: "11px", color: "#475569" }}>Category Breakdown</h4>
              <table>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th style={{ width: "60px" }}>SKUs</th>
                    <th style={{ width: "80px" }}>On Hand</th>
                    <th style={{ width: "60px" }}>Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {categoryBreakdown.map((c) => (
                    <tr key={c.category}>
                      <td style={{ fontWeight: 600 }}>{c.category}</td>
                      <td style={{ textAlign: "right" }}>{formatNumber(c.count)}</td>
                      <td style={{ textAlign: "right" }}>{formatNumber(c.quantity)}</td>
                      <td style={{ textAlign: "right", color: c.atRiskCount > 0 ? "#dc2626" : "inherit" }}>
                        {formatNumber(c.atRiskCount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="section-container">
          <div className="section-title">Section 7: Monthly Movement &amp; Risk Trends</div>
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>Check-In</th>
                <th>Check-Out</th>
                <th>Net Flow</th>
                <th>Requisitions</th>
                <th>At-Risk SKUs</th>
              </tr>
            </thead>
            <tbody>
              {monthlyTrends.map((pt) => (
                <tr key={pt.key}>
                  <td style={{ fontWeight: 600 }}>{pt.label}</td>
                  <td style={{ textAlign: "right" }}>{formatNumber(pt.checkIn)}</td>
                  <td style={{ textAlign: "right" }}>{formatNumber(pt.checkOut)}</td>
                  <td style={{ textAlign: "right" }}>
                    {pt.netFlow >= 0 ? "+" : ""}
                    {formatNumber(pt.netFlow)}
                  </td>
                  <td style={{ textAlign: "right" }}>{formatNumber(pt.requestsCount)}</td>
                  <td style={{ textAlign: "right", color: pt.stockRisk > 0 ? "#dc2626" : "inherit" }}>
                    {formatNumber(pt.stockRisk)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {loanOverview.loans.length > 0 && (
          <div className="section-container">
            <div className="section-title">Section 8: Inter-Project Loans Summary</div>
            <table>
              <thead>
                <tr>
                  <th>Loan Code</th>
                  <th>Item</th>
                  <th>Lender → Borrower</th>
                  <th>Outstanding</th>
                  <th>Due Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {loanOverview.loans.slice(0, 12).map((l) => (
                  <tr key={l.id}>
                    <td style={{ fontWeight: 600 }}>{l.loanCode}</td>
                    <td>{l.itemName}</td>
                    <td>
                      {l.lenderProject} → {l.borrowerProject}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {formatNumber(l.outstandingQuantity)} {l.unit}
                    </td>
                    <td>{formatShortDate(l.dueDate)}</td>
                    <td style={{ color: l.isOverdue ? "#dc2626" : "inherit", fontWeight: l.isOverdue ? "bold" : "normal" }}>
                      {l.isOverdue ? "OVERDUE" : l.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="signature-section" style={{ justifyContent: "flex-end" }}>
        <div className="signature-box">
          <strong>Reviewed By: Project Manager / Director of Lab Operations</strong>
          <div style={{ marginTop: "40px", borderTop: "1px dashed #cbd5e1", paddingTop: "4px" }}>
            Signature / Date
          </div>
        </div>
      </div>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td className="print-page-spacer" />
          </tr>
        </tfoot>
      </table>
    </div>,
    document.body
  );
}
