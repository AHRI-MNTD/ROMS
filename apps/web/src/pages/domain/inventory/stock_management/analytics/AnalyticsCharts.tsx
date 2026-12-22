import React, { useState } from "react";
import {
  AnalyticsCategory,
  AnalyticsMovementPoint,
  AnalyticsSummary,
  formatNumber,
  percentage,
} from "./analyticsTypes";

export function MovementTrendChart({
  points,
  isDarkMode,
}: {
  points: AnalyticsMovementPoint[];
  isDarkMode: boolean;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 760;
  const height = 270;
  const padLeft = 46;
  const padRight = 40;
  const padTop = 26;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVol = Math.max(
    ...points.flatMap((p) => [p.checkIn, p.checkOut]),
    10
  );
  const maxRisk = Math.max(...points.map((p) => p.stockRisk), 5);

  const slotW = points.length > 0 ? plotW / points.length : plotW;
  const barW = Math.min(26, Math.max(10, slotW * 0.28));

  const riskPath = points
    .map((pt, idx) => {
      const cx = padLeft + slotW * idx + slotW / 2;
      const cy = padTop + plotH - (pt.stockRisk / maxRisk) * plotH;
      return `${idx === 0 ? "M" : "L"}${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(" ");

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];
  const gridColor = isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)";

  return (
    <div
      style={{
        padding: 18,
        borderRadius: 16,
        border: "1px solid var(--color-border)",
        background: isDarkMode ? "var(--color-surface)" : "var(--color-surface-2)",
        boxShadow: "var(--shadow-sm)",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: "11px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--color-primary)" }}>
            Replenishment vs Consumption &amp; Risk Velocity
          </div>
          <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: 2 }}>
            Monthly Check-In inflows, Check-Out outflows, and month-end at-risk item count.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontSize: "11px", fontWeight: 600 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--color-text)" }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: "#0d9488", display: "inline-block" }} />
            Check-In
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--color-text)" }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: "#d97706", display: "inline-block" }} />
            Check-Out
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--color-text)" }}>
            <span style={{ width: 14, height: 2.5, background: "#dc2626", display: "inline-block", borderRadius: 2 }} />
            At-Risk SKUs
          </span>
        </div>
      </div>

      {/* Live readout strip */}
      {activePoint && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            padding: "8px 12px",
            borderRadius: 10,
            background: isDarkMode ? "rgba(255,255,255,0.04)" : "rgba(1, 105, 111, 0.05)",
            border: "1px solid var(--color-border)",
            fontSize: "11.5px",
          }}
        >
          <span style={{ fontWeight: 800, color: "var(--color-text)" }}>
            {hoveredIdx !== null ? "Inspecting:" : "Latest Month:"} {activePoint.label}
          </span>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <span style={{ color: "#0d9488", fontWeight: 700 }}>
              In: +{formatNumber(activePoint.checkIn)}
            </span>
            <span style={{ color: "#d97706", fontWeight: 700 }}>
              Out: -{formatNumber(activePoint.checkOut)}
            </span>
            <span style={{ color: activePoint.netFlow >= 0 ? "#16a34a" : "#dc2626", fontWeight: 700 }}>
              Net: {activePoint.netFlow >= 0 ? "+" : ""}{formatNumber(activePoint.netFlow)}
            </span>
            <span style={{ color: "#dc2626", fontWeight: 700 }}>
              Risk SKUs: {formatNumber(activePoint.stockRisk)}
            </span>
            <span style={{ color: "var(--color-text-muted)", fontWeight: 600 }}>
              Requisitions: {formatNumber(activePoint.requestsCount)}
            </span>
          </div>
        </div>
      )}

      {points.length === 0 ? (
        <div style={{ padding: 32, textAlign: "center", color: "var(--color-text-muted)", fontSize: "12px" }}>
          No monthly trend records found for this filter.
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Monthly stock movement and risk chart" style={{ width: "100%", height: "auto", display: "block" }}>
          {/* Horizontal grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padTop + plotH * (1 - t);
            const labelVal = Math.round(maxVol * t);
            return (
              <g key={t}>
                <line x1={padLeft} x2={width - padRight} y1={y} y2={y} stroke={gridColor} strokeDasharray="3 3" />
                <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--color-text-muted)">
                  {formatNumber(labelVal)}
                </text>
              </g>
            );
          })}

          {/* Grouped Bars */}
          {points.map((pt, idx) => {
            const slotX = padLeft + slotW * idx;
            const centerX = slotX + slotW / 2;
            const inH = (pt.checkIn / maxVol) * plotH;
            const outH = (pt.checkOut / maxVol) * plotH;
            const inY = padTop + plotH - inH;
            const outY = padTop + plotH - outH;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={pt.key}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <rect
                  x={slotX + 2}
                  y={padTop}
                  width={Math.max(10, slotW - 4)}
                  height={plotH}
                  rx={6}
                  fill={isHovered ? (isDarkMode ? "rgba(255,255,255,0.05)" : "rgba(1,105,111,0.06)") : "transparent"}
                />
                {/* Check-In Bar */}
                <rect
                  x={centerX - barW - 2}
                  y={inY}
                  width={barW}
                  height={Math.max(2, inH)}
                  rx={4}
                  fill="#0d9488"
                  opacity={isHovered ? 1 : 0.88}
                />
                {/* Check-Out Bar */}
                <rect
                  x={centerX + 2}
                  y={outY}
                  width={barW}
                  height={Math.max(2, outH)}
                  rx={4}
                  fill="#d97706"
                  opacity={isHovered ? 1 : 0.88}
                />
                {/* X-axis label */}
                <text
                  x={centerX}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={isHovered ? "800" : "600"}
                  fill={isHovered ? "var(--color-text)" : "var(--color-text-muted)"}
                >
                  {pt.label}
                </text>
              </g>
            );
          })}

          {/* Risk Overlay Line */}
          {riskPath && (
            <path
              d={riskPath}
              fill="none"
              stroke="#dc2626"
              strokeWidth="2.5"
              strokeDasharray="5 3"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ pointerEvents: "none" }}
            />
          )}

          {/* Risk Overlay Nodes */}
          {points.map((pt, idx) => {
            const cx = padLeft + slotW * idx + slotW / 2;
            const cy = padTop + plotH - (pt.stockRisk / maxRisk) * plotH;
            return (
              <g key={`risk-${pt.key}`} style={{ pointerEvents: "none" }}>
                <circle cx={cx} cy={cy} r="4.5" fill={isDarkMode ? "#1f1e1c" : "#ffffff"} stroke="#dc2626" strokeWidth="2.5" />
                <text x={cx} y={cy - 9} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#dc2626">
                  {pt.stockRisk}
                </text>
              </g>
            );
          })}

          {/* Right Axis Label for Risk */}
          <text x={width - padRight + 8} y={padTop + 4} fontSize="9.5" fontWeight="700" fill="#dc2626">
            {maxRisk}
          </text>
          <text x={width - padRight + 8} y={padTop + plotH} fontSize="9.5" fontWeight="700" fill="#dc2626">
            0
          </text>
        </svg>
      )}
    </div>
  );
}

export function HealthDonutChart({
  summary,
  isDarkMode,
  onSelectRiskTab,
}: {
  summary: AnalyticsSummary;
  isDarkMode: boolean;
  onSelectRiskTab?: () => void;
}) {
  const [activeSlice, setActiveSlice] = useState<string | null>(null);

  const slices = [
    { key: "healthy", label: "Healthy (≥75%)", value: summary.healthyItems, color: "#16a34a" },
    { key: "moderate", label: "Moderate (50–74%)", value: summary.moderateItems ?? 0, color: "#0284c7" },
    { key: "low", label: "Low Stock", value: summary.lowStockItems, color: "#d97706" },
    { key: "out", label: "Out of Stock", value: summary.outOfStockItems, color: "#dc2626" },
  ];

  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const radius = 58;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const arcs = slices.map((slice) => {
    const fraction = total > 0 ? slice.value / total : 0;
    const dashLen = fraction * circumference;
    const dashOffset = -cumulativeOffset;
    cumulativeOffset += dashLen;
    return { ...slice, fraction, dashLen, dashOffset };
  });

  const activeInfo = slices.find((s) => s.key === activeSlice);
  const healthyPct = percentage(summary.healthyItems, total || 1);

  return (
    <div
      style={{
        padding: 18,
        borderRadius: 16,
        border: "1px solid var(--color-border)",
        background: isDarkMode ? "var(--color-surface)" : "var(--color-surface-2)",
        boxShadow: "var(--shadow-sm)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 14,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div>
          <div style={{ fontSize: "11px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--color-primary)" }}>
            Stock Readiness Mix
          </div>
          <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: 2 }}>
            Catalog health across {formatNumber(total)} tracked SKUs
          </div>
        </div>
        {onSelectRiskTab && summary.atRiskItems > 0 && (
          <button
            type="button"
            onClick={onSelectRiskTab}
            style={{
              fontSize: "10.5px",
              fontWeight: 700,
              padding: "4px 9px",
              borderRadius: 999,
              background: "rgba(220, 38, 38, 0.1)",
              color: "#dc2626",
              border: "1px solid rgba(220, 38, 38, 0.25)",
            }}
          >
            Inspect {summary.atRiskItems} At-Risk →
          </button>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 20, flexWrap: "wrap" }}>
        <div style={{ position: "relative", width: 156, height: 156, flexShrink: 0 }}>
          <svg viewBox="0 0 160 160" style={{ width: "100%", height: "100%", transform: "rotate(-90deg)" }}>
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.07)"}
              strokeWidth={strokeWidth}
            />
            {total > 0 &&
              arcs.map((arc) => (
                <circle
                  key={arc.key}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={activeSlice === arc.key ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${arc.dashLen} ${circumference}`}
                  strokeDashoffset={arc.dashOffset}
                  style={{ cursor: "pointer", transition: "stroke-width 0.15s ease" }}
                  onMouseEnter={() => setActiveSlice(arc.key)}
                  onMouseLeave={() => setActiveSlice(null)}
                />
              ))}
          </svg>
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: "22px", fontWeight: 800, color: "var(--color-text)", lineHeight: 1.1 }}>
              {activeInfo ? formatNumber(activeInfo.value) : `${healthyPct}%`}
            </div>
            <div style={{ fontSize: "10px", fontWeight: 700, color: "var(--color-text-muted)", marginTop: 2, maxWidth: 84 }}>
              {activeInfo ? activeInfo.label : "Healthy Share"}
            </div>
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 160, display: "grid", gap: 8 }}>
          {slices.map((s) => {
            const pct = percentage(s.value, total || 1);
            const isActive = activeSlice === s.key;
            return (
              <div
                key={s.key}
                onMouseEnter={() => setActiveSlice(s.key)}
                onMouseLeave={() => setActiveSlice(null)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: isActive
                    ? isDarkMode
                      ? "rgba(255,255,255,0.06)"
                      : "rgba(15,23,42,0.04)"
                    : "transparent",
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color, flexShrink: 0 }} />
                  <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--color-text)" }}>{s.label}</span>
                </div>
                <div style={{ fontSize: "12px", fontWeight: 800, color: "var(--color-text)" }}>
                  {formatNumber(s.value)}{" "}
                  <span style={{ fontSize: "10.5px", fontWeight: 600, color: "var(--color-text-muted)" }}>({pct}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function CategoryMixBars({
  categories,
  isDarkMode,
  selectedCategory,
  onSelectCategory,
}: {
  categories: AnalyticsCategory[];
  isDarkMode: boolean;
  selectedCategory: string;
  onSelectCategory?: (category: string) => void;
}) {
  const maxUnits = Math.max(...categories.map((c) => Math.max(c.quantity, c.checkOut)), 1);

  return (
    <div
      style={{
        padding: 18,
        borderRadius: 16,
        border: "1px solid var(--color-border)",
        background: isDarkMode ? "var(--color-surface)" : "var(--color-surface-2)",
        boxShadow: "var(--shadow-sm)",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: "11px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--color-primary)" }}>
            Category Stock vs Consumption
          </div>
          <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: 2 }}>
            Click a category to filter the executive report.
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, fontSize: "11px", fontWeight: 600 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, background: "#01696f" }} /> On Hand
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, background: "#d97706" }} /> Checked Out
          </span>
        </div>
      </div>

      {categories.length === 0 ? (
        <div style={{ padding: 20, textAlign: "center", color: "var(--color-text-muted)", fontSize: "12px" }}>
          No category data available.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {categories.slice(0, 8).map((cat) => {
            const qtyPct = Math.max(2, Math.round((cat.quantity / maxUnits) * 100));
            const outPct = Math.max(2, Math.round((cat.checkOut / maxUnits) * 100));
            const isSelected = selectedCategory.toLowerCase() === cat.category.toLowerCase();

            return (
              <button
                key={cat.category}
                type="button"
                onClick={() => onSelectCategory?.(isSelected ? "ALL" : cat.category)}
                style={{
                  textAlign: "left",
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: isSelected ? "1.5px solid var(--color-primary)" : "1px solid var(--color-border)",
                  background: isSelected ? "var(--color-primary-soft)" : "transparent",
                  display: "grid",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--color-text)" }}>{cat.category}</span>
                    <span style={{ fontSize: "10.5px", color: "var(--color-text-muted)" }}>
                      {cat.count} SKUs
                    </span>
                    {cat.atRiskCount > 0 && (
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: 999,
                          background: "rgba(220,38,38,0.1)",
                          color: "#dc2626",
                        }}
                      >
                        {cat.atRiskCount} risk
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "11px", color: "var(--color-text-muted)", fontWeight: 600 }}>
                    <strong style={{ color: "var(--color-text)" }}>{formatNumber(cat.quantity)}</strong> on hand ·{" "}
                    <strong style={{ color: "#d97706" }}>{formatNumber(cat.checkOut)}</strong> out
                  </div>
                </div>
                <div style={{ display: "grid", gap: 4 }}>
                  <div style={{ height: 6, borderRadius: 999, background: isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.06)", overflow: "hidden" }}>
                    <div style={{ width: `${qtyPct}%`, height: "100%", background: "#01696f", borderRadius: 999 }} />
                  </div>
                  <div style={{ height: 5, borderRadius: 999, background: isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.06)", overflow: "hidden" }}>
                    <div style={{ width: `${outPct}%`, height: "100%", background: "#d97706", borderRadius: 999 }} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
