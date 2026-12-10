import React from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, getErrorMessage } from "../../../../api/client";
import { useInventoryData, useProjectStock } from "./useInventoryData";
import { useAuth } from "../../../../auth/useAuth";
import { InventoryItemSelect } from "./InventoryItemSelect";
import { CheckOutReferenceTable } from "./CheckOutReferenceTable";
import { isInventoryViewOnly } from "../../../../auth/permissions";
import { ViewOnlyBanner } from "./ViewOnlyBanner";

interface LabelOverrides {
  mainTitle?: string;
  quantity?: string;
  referenceTable?: string;
}

interface CheckOutPageProps {
  mode?: string;
  labelOverrides?: LabelOverrides;
}

export default function CheckOutPage({ mode, labelOverrides }: CheckOutPageProps = {}) {
  const navigate = useNavigate();
  const user = useAuth((state) => state.user);
  const isViewOnly = isInventoryViewOnly(user?.roles, user?.permissions);
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useInventoryData({ all: true });

  const [hasAcknowledgedGuidance, setHasAcknowledgedGuidance] = React.useState(() => {
    if (typeof window === "undefined") return false;
    return sessionStorage.getItem("roms_checkout_guidance_acknowledged") === "true";
  });
  const [showGuidanceModal, setShowGuidanceModal] = React.useState(false);

  const triggerGuidance = () => {
    if (!hasAcknowledgedGuidance) {
      setShowGuidanceModal(true);
    }
  };

  const [selectedItemId, setSelectedItemId] = React.useState("");
  const [selectedItemQuery, setSelectedItemQuery] = React.useState("");
  const [checkOutQty, setCheckOutQty] = React.useState(1);
  const [checkOutUnit, setCheckOutUnit] = React.useState("units");
  const [isUnitDropdownOpen, setIsUnitDropdownOpen] = React.useState(false);
  const unitComboboxRef = React.useRef<HTMLDivElement>(null);
  const [projectFor, setProjectFor] = React.useState("MNTD");
  const [dateRequested, setDateRequested] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [requestedBy, setRequestedBy] = React.useState("");
  const [note, setNote] = React.useState("");

  const [feedback, setFeedback] = React.useState<{ type: "success" | "error"; message: string } | null>(null);

  interface CartItem {
    id: string;
    stockItemId: string;
    itemLabel: string;
    quantity: number;
    unit: string;
    projectFor: string;
    requestedBy: string;
    remark: string;
  }
  const [cart, setCart] = React.useState<CartItem[]>([]);

  const bulkCheckoutMutation = useMutation({
    mutationFn: async (items: Omit<CartItem, "id" | "itemLabel">[]) => {
      const resp = await apiClient.post("/domains/inventory/bulk-checkout", { items });
      return resp.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["inventory-list"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory-project-stock"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory-checkout-movements"] });
      setFeedback({
        type: "success",
        message: `Successfully checked out batch of ${cart.length} item(s).`,
      });
      setCart([]);
    },
    onError: (err) => {
      setFeedback({ type: "error", message: getErrorMessage(err, "Bulk check-out failed.") });
    },
  });



  const [projects, setProjects] = React.useState<string[]>([]);
  const [staffMembers, setStaffMembers] = React.useState<string[]>([]);
  const [units, setUnits] = React.useState<string[]>(["units", "pcs", "box", "pack", "bag", "bottle", "roll", "vial", "kit", "piece"]);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (unitComboboxRef.current && !unitComboboxRef.current.contains(event.target as Node)) {
        setIsUnitDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch real-time project stock holding balances
  const { data: projectStockList = [] } = useProjectStock();

  const selectedItem = React.useMemo(() => (data?.data ?? []).find((item) => item.id === selectedItemId), [data?.data, selectedItemId]);
  const facilityStock = Number(selectedItem?.quantity ?? 0);
  const currentQty = facilityStock;

  const projectStock = React.useMemo(() => {
    if (!selectedItem?.id || !projectFor.trim()) return 0;
    const match = projectStockList.find(
      (ps) =>
        ps.stockItemId === selectedItem.id &&
        ps.project.trim().toLowerCase() === projectFor.trim().toLowerCase()
    );
    return match ? Number(match.availableBalance ?? 0) : 0;
  }, [selectedItem?.id, projectFor, projectStockList]);

  const projectProjectedBalance = projectStock - Math.max(0, checkOutQty);
  const projectedBalance = Math.max(0, facilityStock - Math.max(0, checkOutQty));

  React.useEffect(() => {
    if (!selectedItemQuery.trim()) {
      setSelectedItemId("");
      return;
    }

    const exact = (data?.data ?? []).find((item) => {
      const sku = String(item.sku ?? "").trim().toLowerCase();
      const name = String(item.name ?? "").trim().toLowerCase();
      const query = selectedItemQuery.trim().toLowerCase();
      return query === sku || query === name || query === `${sku} - ${name}`;
    });

    if (exact) {
      setSelectedItemId(exact.id ?? "");
      if (exact.unit) {
        setCheckOutUnit(exact.unit);
      }
    }
  }, [data?.data, selectedItemQuery]);

  const inventoryReferenceRows = React.useMemo(() => {
    return (data?.data ?? []).map((item, index) => {
      const quantity = Number(item.quantity ?? 0);
      const minThreshold = Number(item.minThreshold ?? 0);
      const isOutOfStock = quantity <= 0;
      const isLowStock = quantity > 0 && quantity <= minThreshold;
      const name = String(item.name ?? "").toLowerCase();
      const category =
        name.includes("tube") || name.includes("plate") || name.includes("dish")
          ? "Consumables"
          : name.includes("meter") || name.includes("thermo")
            ? "Equipment"
            : "General";
      return {
        rowKey: item.id ?? item.sku ?? `${index}`,
        codeNo: item.sku ?? "—",
        barcode: item.sku ?? "—",
        itemDescription: item.name ?? "—",
        quantity,
        unit: item.unit ?? "units",
        unitDescription: `${item.unit ?? "units"} per pack`,
        category,
        dateRequested: new Date().toISOString().slice(0, 10),
        requestedBy: user?.displayName ?? user?.email ?? "Unknown User",
        projectFor: "MNTD",
        remark: isOutOfStock ? "Out of stock" : isLowStock ? "Low stock" : item.lotNumber ? `Lot: ${item.lotNumber}` : "In stock",
      };
    });
  }, [data?.data, user?.displayName, user?.email]);

  React.useEffect(() => {
    let mounted = true;
    apiClient
      .get("/domains/inventory/master-data", { params: { page: 1, pageSize: 1000 } })
      .then((resp) => {
        const rows = (resp.data?.data ?? []) as Array<{ project?: string | null; staff?: string | null; unit?: string | null }>;
        if (!mounted) return;
        const projectList = Array.from(new Set(rows.map((row) => String(row.project ?? "").trim()).filter((value): value is string => value.length > 0)));
        const staffList = Array.from(new Set(rows.map((row) => String(row.staff ?? "").trim()).filter((value): value is string => value.length > 0)));
        const unitList = Array.from(new Set(rows.map((row) => String(row.unit ?? "").trim()).filter((value): value is string => value.length > 0))).sort();
        setProjects(projectList);
        setStaffMembers(staffList);
        if (unitList.length > 0) setUnits(unitList);
        setProjectFor(projectList[0] ?? "MNTD");
        setRequestedBy(staffList[0] ?? "");
      })
      .catch(() => { });
    return () => {
      mounted = false;
    };
  }, []);

  const inputStyle: React.CSSProperties = {
    border: "1px solid var(--color-border)",
    borderRadius: "6px",
    background: "var(--color-surface-2)",
    color: "var(--color-text)",
    padding: "5px 8px",
    fontSize: "10.5px",
    width: "100%",
    height: 30,
  };

  const checkOutMutation = useMutation({
    mutationFn: async () => {
      if (!selectedItem?.id) {
        throw new Error("Select an item to check out.");
      }
      if (!Number.isFinite(checkOutQty) || checkOutQty <= 0) {
        throw new Error("Check-out quantity must be greater than zero.");
      }
      if (checkOutQty > currentQty) {
        throw new Error("Check-out quantity cannot exceed current stock.");
      }
      if (!projectFor.trim()) {
        throw new Error("Project for is required.");
      }
      if (!requestedBy.trim()) {
        throw new Error("Requested by is required.");
      }

      await apiClient.post("/domains/inventory/bulk-checkout", {
        items: [{
          stockItemId: selectedItem.id,
          quantity: checkOutQty,
          unit: checkOutUnit.trim() || selectedItem.unit || "units",
          projectFor: projectFor.trim(),
          requestedBy: requestedBy.trim(),
          remark: note.trim() || undefined,
        }],
      });

      return {
        itemLabel: `${selectedItem.sku ?? ""} ${selectedItem.name ?? ""}`.trim(),
        quantity: checkOutQty,
        destination: projectFor.trim(),
      };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["inventory-list"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory-project-stock"] });

      setFeedback({
        type: "success",
        message: `Checked out ${result.quantity} unit(s) for ${result.itemLabel} to ${result.destination}.`,
      });

      await queryClient.invalidateQueries({ queryKey: ["inventory-checkout-movements"] });


      setCheckOutQty(1);
      setDateRequested(new Date().toISOString().slice(0, 10));
      setRequestedBy(staffMembers[0] || "");
      setNote("");
    },
    onError: (err) => {
      setFeedback({ type: "error", message: getErrorMessage(err, "Check-out failed.") });
    },
  });

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {isViewOnly && (
        <ViewOnlyBanner
          pageName="Check-Out"
          description="You have view-only access to inspect the Check-Out workflow and disbursement history. Submitting checkout requests is disabled."
        />
      )}
      {/* Operational Guidance Modal Overlay (Direct Walk-In Disbursements) */}
      {showGuidanceModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setHasAcknowledgedGuidance(true);
              sessionStorage.setItem("roms_checkout_guidance_acknowledged", "true");
              setShowGuidanceModal(false);
            }
          }}
        >
          <div
            style={{
              maxWidth: 490,
              width: "100%",
              background: "var(--color-surface)",
              borderRadius: 12,
              border: "1px solid var(--color-border)",
              boxShadow: "0 20px 45px rgba(0, 0, 0, 0.3)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "16px 20px",
                background: "linear-gradient(135deg, rgba(2, 132, 199, 0.12), rgba(14, 165, 233, 0.04))",
                borderBottom: "1px solid var(--color-border)",
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: "rgba(2, 132, 199, 0.15)",
                  color: "#0284c7",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  flexShrink: 0,
                }}
              >
                ℹ️
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: "14px", color: "var(--color-text)" }}>
                  Operational Guidance
                </div>
                <div style={{ fontSize: "11px", color: "#0284c7", fontWeight: 600 }}>
                  Direct Walk-In Disbursements Only
                </div>
              </div>
            </div>

            <div style={{ padding: "18px 20px", fontSize: "12px", lineHeight: 1.6, color: "var(--color-text)" }}>
              <p style={{ margin: "0 0 12px 0", color: "var(--color-text-muted)" }}>
                This screen is reserved for <strong>immediate, over-the-counter stock withdrawals</strong>.
              </p>
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: 8,
                  background: "rgba(2, 132, 199, 0.08)",
                  border: "1px solid rgba(2, 132, 199, 0.25)",
                  color: "var(--color-text)",
                  fontSize: "11.5px",
                  lineHeight: 1.5,
                }}
              >
                💡 If lab staff already submitted an institutional material request that was approved by a manager, the stock has <strong>already been deducted</strong> upon approval. Please fulfill and hand over approved requests via the <strong>Approved Requests</strong> tab to avoid double-deducting inventory balances.
              </div>
            </div>

            <div
              style={{
                padding: "12px 20px",
                background: "var(--color-surface-2, rgba(0,0,0,0.02))",
                borderTop: "1px solid var(--color-border)",
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
              }}
            >
              <button
                type="button"
                onClick={() => navigate("../approved-requests")}
                style={{
                  padding: "7px 14px",
                  borderRadius: 6,
                  fontSize: "11.5px",
                  fontWeight: 600,
                  border: "1px solid var(--color-border)",
                  background: "var(--color-surface)",
                  color: "var(--color-text-muted)",
                  cursor: "pointer",
                }}
              >
                Go to Approved Requests
              </button>
              <button
                type="button"
                onClick={() => {
                  setHasAcknowledgedGuidance(true);
                  sessionStorage.setItem("roms_checkout_guidance_acknowledged", "true");
                  setShowGuidanceModal(false);
                }}
                style={{
                  padding: "7px 18px",
                  borderRadius: 6,
                  fontSize: "11.5px",
                  fontWeight: 700,
                  border: "none",
                  background: "#0284c7",
                  color: "#ffffff",
                  cursor: "pointer",
                  boxShadow: "0 2px 6px rgba(2, 132, 199, 0.3)",
                }}
              >
                Proceed, I Know
              </button>
            </div>
          </div>
        </div>
      )}
      <div
        style={{
          padding: 18,
          borderRadius: "var(--radius)",
          border: "1px solid var(--color-primary-highlight)",
          background: "var(--inventory-card-bg)",
          boxShadow: "0 4px 16px rgb(37 147 153 / 65%)",
          transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        }}
      >
        {/* Header Banner */}
        <div
          style={{
            marginBottom: 16,
            padding: "12px 14px",
            background: "var(--inventory-hero-bg)",
            border: "1px solid var(--color-primary-highlight)",
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            gap: 14,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: "var(--color-primary-soft)",
              color: "var(--color-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 18,
              flexShrink: 0,
            }}
          >
            📦
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 800, fontSize: "13px", color: "var(--color-text)" }}>
                {labelOverrides?.mainTitle || "Check Out"}
              </span>
              <span
                style={{
                  fontSize: "9px",
                  padding: "2px 8px",
                  borderRadius: 10,
                  background: "var(--color-primary-soft)",
                  color: "var(--color-primary)",
                  border: "1px solid var(--color-primary-highlight)",
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                }}
              >
                Outgoing Stock
              </span>
            </div>
            <div style={{ fontSize: "10px", color: "var(--color-text-muted)", marginTop: 2 }}>
              Select an item from inventory and enter the quantity to dispense
            </div>
          </div>
        </div>

        {feedback && (
          <div
            style={{
              marginBottom: 14,
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              border: `1px solid ${feedback.type === "success" ? "#86efac" : "#fca5a5"}`,
              background: feedback.type === "success" ? "#f0fdf4" : "#fef2f2",
              color: feedback.type === "success" ? "#166534" : "#991b1b",
              fontSize: "var(--fs-xs)",
            }}
          >
            {feedback.message}
          </div>
        )}

        <div
          className="anim"
          onFocusCapture={triggerGuidance}
          onClickCapture={triggerGuidance}
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}
        >
          <InventoryItemSelect
            label="Select Item"
            items={data?.data ?? []}
            value={selectedItemQuery}
            onValueChange={(value) => {
              setSelectedItemQuery(value);
              setSelectedItemId("");
            }}
            onSelectItem={(item) => {
              setSelectedItemId(item.id ?? "");
              setSelectedItemQuery([item.sku, item.name].filter(Boolean).join(" - "));
              setCheckOutUnit(item.unit?.trim() || "units");
            }}
            placeholder="Type item name or Id"
            inputStyle={{ ...inputStyle, minWidth: "auto" }}
            wrapperStyle={{ gridColumn: "span 2", display: "flex", flexDirection: "column", gap: 3, fontSize: "10px" }}
            dropdownStyle={{ width: "100%" }}
            renderItemMeta={(item) => `Current: ${Number(item.quantity ?? 0)} ${item.unit ?? "units"}`}
            variant="minimal"
          />

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            {labelOverrides?.quantity || "Quantity"}
            <input type="number" min={1} value={checkOutQty} onChange={(e) => setCheckOutQty(Number(e.target.value))} style={inputStyle} />
          </label>

          <div ref={unitComboboxRef} style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3, position: "relative" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 3 }}>
              <span>Unit</span>
              <span style={{ color: "#ef4444", fontWeight: 700 }}>*</span>
            </label>
            <div style={{ position: "relative" }}>
              <input
                type="text"
                value={checkOutUnit}
                onChange={(e) => {
                  setCheckOutUnit(e.target.value);
                  setIsUnitDropdownOpen(true);
                }}
                onFocus={() => setIsUnitDropdownOpen(true)}
                placeholder="Select or type unit..."
                style={{ ...inputStyle, paddingRight: 24 }}
                required
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setIsUnitDropdownOpen((prev) => !prev)}
                style={{
                  position: "absolute",
                  right: 6,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  color: "var(--color-text-muted)",
                  fontSize: "9px",
                  cursor: "pointer",
                  padding: 2,
                }}
              >
                ▼
              </button>
            </div>
            {isUnitDropdownOpen && units.length > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  width: "100%",
                  zIndex: 50,
                  marginTop: 4,
                  maxHeight: 220,
                  overflowY: "auto",
                  borderRadius: 6,
                  border: "1px solid var(--color-border)",
                  background: "var(--color-surface)",
                  boxShadow: "0 6px 18px rgba(0,0,0,0.18)",
                }}
              >
                {units.map((u) => (
                  <div
                    key={u}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setCheckOutUnit(u);
                      setIsUnitDropdownOpen(false);
                    }}
                    style={{
                      padding: "6px 10px",
                      fontSize: "11px",
                      cursor: "pointer",
                      background: u.toLowerCase() === checkOutUnit.trim().toLowerCase() ? "var(--color-primary-soft)" : "transparent",
                      color: u.toLowerCase() === checkOutUnit.trim().toLowerCase() ? "var(--color-primary)" : "var(--color-text)",
                      fontWeight: u.toLowerCase() === checkOutUnit.trim().toLowerCase() ? 700 : 400,
                      borderBottom: "1px solid var(--color-border-subtle, rgba(0,0,0,0.03))",
                    }}
                  >
                    {u}
                  </div>
                ))}
              </div>
            )}
          </div>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            Project For
            {projects.length > 0 ? (
              <select value={projectFor} onChange={(e) => setProjectFor(e.target.value)} style={inputStyle}>
                {projects.map((project) => (
                  <option key={project} value={project}>
                    {project}
                  </option>
                ))}
              </select>
            ) : (
              <input value={projectFor} onChange={(e) => setProjectFor(e.target.value)} style={inputStyle} />
            )}
          </label>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            Date Requested
            <input type="date" value={dateRequested} onChange={(e) => setDateRequested(e.target.value)} style={inputStyle} />
          </label>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            Requested By
            {staffMembers.length > 0 ? (
              <select value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)} style={inputStyle}>
                {staffMembers.map((staff) => (
                  <option key={staff} value={staff}>
                    {staff}
                  </option>
                ))}
              </select>
            ) : (
              <input value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)} style={inputStyle} />
            )}
          </label>

          <label style={{ gridColumn: "span 2", fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            Remark
            <input value={note} onChange={(e) => setNote(e.target.value)} style={inputStyle} />
          </label>
        </div>

        <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
          <div style={{ padding: "8px 10px", border: "1px solid var(--color-border)", borderRadius: "6px", background: "var(--color-surface)" }}>
            <div style={{ fontSize: "10px", color: "var(--color-text-muted)", fontWeight: 600 }}>Project Stock ({projectFor || "Selected"})</div>
            <div style={{ fontSize: "var(--fs-sm)", color: selectedItem ? (projectStock > 0 ? "#166534" : "#b45309") : "var(--color-text)", fontWeight: 800 }}>
              {selectedItem ? `${projectStock} ${selectedItem.unit || "units"}` : "—"}
            </div>
          </div>
          <div style={{ padding: "8px 10px", border: "1px solid var(--color-border)", borderRadius: "6px", background: "var(--color-surface)" }}>
            <div style={{ fontSize: "10px", color: "var(--color-text-muted)", fontWeight: 600 }}>Project Projected Balance</div>
            <div style={{ fontSize: "var(--fs-sm)", color: !selectedItem ? "var(--color-text-muted)" : projectProjectedBalance < 0 ? "#b45309" : "#166534", fontWeight: 800 }}>
              {selectedItem ? `${projectProjectedBalance} ${selectedItem.unit || "units"}` : "—"}
            </div>
          </div>
          <div style={{ padding: "8px 10px", border: "1px solid var(--color-border)", borderRadius: "6px", background: "var(--color-surface)" }}>
            <div style={{ fontSize: "10px", color: "var(--color-text-muted)", fontWeight: 600 }}>Total Facility Stock</div>
            <div style={{ fontSize: "var(--fs-sm)", color: "var(--color-text)", fontWeight: 800 }}>
              {selectedItem ? `${facilityStock} ${selectedItem.unit || "units"}` : "—"}
            </div>
          </div>
          <div style={{ padding: "8px 10px", border: "1px solid var(--color-border)", borderRadius: "6px", background: "var(--color-surface)" }}>
            <div style={{ fontSize: "10px", color: "var(--color-text-muted)", fontWeight: 600 }}>Validation</div>
            <div style={{
              fontSize: "11px",
              fontWeight: 800,
              color: !selectedItem
                ? "var(--color-text-muted)"
                : checkOutQty <= 0
                ? "#b91c1c"
                : checkOutQty > facilityStock
                ? "#b91c1c"
                : checkOutQty > projectStock
                ? "#b45309"
                : "#166534",
            }}>
              {!selectedItem
                ? "Select item"
                : checkOutQty <= 0
                ? "Enter quantity"
                : checkOutQty > facilityStock
                ? "❌ Exceeds Facility Stock"
                : checkOutQty > projectStock
                ? `⚠️ Exceeds ${projectFor} (${projectStock} available)`
                : `✓ Covered by ${projectFor}`}
            </div>
          </div>
        </div>

        {selectedItem && checkOutQty > projectStock && checkOutQty <= facilityStock && (
          <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 6, background: "#fffbeb", border: "1px solid #fde68a", fontSize: "11px", color: "#92400e", display: "flex", alignItems: "center", gap: 6 }}>
            <span>💡 <strong>Project Allocation Notice:</strong> Project <strong>{projectFor}</strong> has <strong>{projectStock}</strong> available in its stock allocation. Checking out <strong>{checkOutQty}</strong> draws from other project or general facility holdings ({facilityStock} total physical stock in warehouse) and may require Inter-Project Loan documentation.</span>
          </div>
        )}
        {selectedItem && checkOutQty > facilityStock && (
          <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 6, background: "#fef2f2", border: "1px solid #fecaca", fontSize: "11px", color: "#b91c1c", display: "flex", alignItems: "center", gap: 6 }}>
            <span>⛔ <strong>Physical Inventory Shortage:</strong> The check-out quantity ({checkOutQty}) exceeds total physical warehouse stock ({facilityStock} {selectedItem.unit || "units"}).</span>
          </div>
        )}

        <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: "var(--fs-xs)", color: "var(--color-text-muted)" }}>
            {isLoading && "Loading inventory items..."}
            {!isLoading && error && "Inventory list unavailable."}
            {!isLoading && !error && `Loaded ${(data?.data ?? []).length} items`}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                if (!selectedItem) {
                  setFeedback({ type: "error", message: "Select an item to add to batch." });
                  return;
                }
                if (!Number.isFinite(checkOutQty) || checkOutQty <= 0) {
                  setFeedback({ type: "error", message: "Quantity must be greater than zero." });
                  return;
                }
                if (checkOutQty > facilityStock) {
                  setFeedback({ type: "error", message: `Quantity cannot exceed total facility stock (${facilityStock} ${selectedItem.unit || "units"}).` });
                  return;
                }
                if (!checkOutUnit.trim()) {
                  setFeedback({ type: "error", message: "Unit is required." });
                  return;
                }
                if (!projectFor.trim()) {
                  setFeedback({ type: "error", message: "Project for is required." });
                  return;
                }
                if (!requestedBy.trim()) {
                  setFeedback({ type: "error", message: "Requested by is required." });
                  return;
                }

                const resolvedUnit = checkOutUnit.trim();
                const newItem: CartItem = {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  stockItemId: selectedItem.id!,
                  itemLabel: `${selectedItem.sku ?? ""} ${selectedItem.name ?? ""}`.trim(),
                  quantity: checkOutQty,
                  unit: resolvedUnit,
                  projectFor: projectFor.trim(),
                  requestedBy: requestedBy.trim(),
                  remark: note.trim() || "Batch checkout",
                };
                setCart((prev) => [...prev, newItem]);
                setFeedback({ type: "success", message: `Added ${checkOutQty} ${resolvedUnit} of ${selectedItem.name} to batch.` });

                setSelectedItemId("");
                setSelectedItemQuery("");
                setCheckOutQty(1);
                setCheckOutUnit("units");
                setNote("");
              }}
              disabled={isViewOnly}
              title={isViewOnly ? "Checkout entry is disabled in View-Only mode" : undefined}
              style={{
                border: "1px solid var(--color-border)",
                background: "var(--color-surface)",
                color: "var(--color-text)",
                borderRadius: "var(--radius-sm)",
                padding: "8px 12px",
                fontSize: "var(--fs-xs)",
                fontWeight: 700,
                cursor: isViewOnly ? "not-allowed" : "pointer",
                opacity: isViewOnly ? 0.5 : 1,
              }}
            >
              ➕ Add to Cart
            </button>

          </div>
        </div>

        {cart.length > 0 && (
          <div style={{ padding: 12, borderRadius: 12, border: "1px solid var(--color-border)", background: "var(--color-surface)", display: "grid", gap: 10, marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: "12px", fontWeight: 700, color: "var(--color-text)" }}>🛒 Batch Checkout Cart ({cart.length} items)</div>
              <button
                type="button"
                onClick={() => setCart([])}
                style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: "10.5px", fontWeight: 600 }}
              >
                Clear Cart
              </button>
            </div>
            <div className="table-responsive-container" style={{ border: "1px solid var(--color-divider)", background: "var(--color-surface-2)", overflow: "hidden", borderRadius: 8 }}>
              <table style={{ width: "100%", minWidth: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
                <colgroup>
                  <col style={{ width: "26%" }} />
                  <col style={{ width: "7%" }} />
                  <col style={{ width: "9%" }} />
                  <col style={{ width: "15%" }} />
                  <col style={{ width: "15%" }} />
                  <col style={{ width: "22%" }} />
                  <col style={{ width: "6%" }} />
                </colgroup>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--color-divider)" }}>
                    {(() => {
                      const thStyle: React.CSSProperties = { padding: "6px 8px", textAlign: "left", fontSize: "10.5px", color: "var(--color-text-faint)", textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
                      return (
                        <>
                          <th style={thStyle} title="Item Label">Item</th>
                          <th style={thStyle} title="Quantity">Qty</th>
                          <th style={thStyle} title="Unit">Unit</th>
                          <th style={thStyle} title="Project For">Project</th>
                          <th style={thStyle} title="Recipient">Recipient</th>
                          <th style={thStyle} title="Remark">Remark</th>
                          <th style={{ ...thStyle, textAlign: "center" }} title="Action">Action</th>
                        </>
                      );
                    })()}
                  </tr>
                </thead>
                <tbody>
                  {cart.map((item) => {
                    const cellStyle: React.CSSProperties = {
                      padding: "6px 8px",
                      fontSize: "10.5px",
                      color: "var(--color-text-muted)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis"
                    };
                    return (
                      <tr key={item.id} style={{ borderBottom: "1px solid var(--color-divider)", height: 32 }}>
                        <td style={cellStyle} title={item.itemLabel}>{item.itemLabel}</td>
                        <td style={cellStyle}>{item.quantity}</td>
                        <td style={cellStyle} title={item.unit}>{item.unit}</td>
                        <td style={cellStyle} title={item.projectFor}>{item.projectFor}</td>
                        <td style={cellStyle} title={item.requestedBy}>{item.requestedBy}</td>
                        <td style={cellStyle} title={item.remark}>{item.remark}</td>
                        <td style={{ padding: "4px 8px", textAlign: "center" }}>
                          <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedItemId(item.stockItemId);
                                setSelectedItemQuery(item.itemLabel);
                                setCheckOutQty(item.quantity);
                                setCheckOutUnit(item.unit);
                                setProjectFor(item.projectFor);
                                setRequestedBy(item.requestedBy);
                                setNote(item.remark);
                                setCart((prev) => prev.filter((i) => i.id !== item.id));
                              }}
                              title="Edit item"
                              style={{ background: "none", border: "none", color: "var(--color-primary)", cursor: "pointer", fontSize: "12px", padding: 0 }}
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              onClick={() => setCart((prev) => prev.filter((i) => i.id !== item.id))}
                              title="Remove item"
                              style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: "12px", padding: 0 }}
                            >
                              🗑️
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
              <button
                type="button"
                onClick={() => {
                  const payload = cart.map((i) => ({
                    stockItemId: i.stockItemId,
                    quantity: i.quantity,
                    unit: i.unit,
                    projectFor: i.projectFor,
                    requestedBy: i.requestedBy,
                    remark: i.remark,
                  }));
                  bulkCheckoutMutation.mutate(payload);
                }}
                disabled={isViewOnly || bulkCheckoutMutation.isPending}
                title={isViewOnly ? "Checkout submission is disabled in View-Only mode" : undefined}
                style={{
                  border: "1px solid var(--color-border)",
                  background: "var(--color-primary)",
                  color: "#fff",
                  borderRadius: "var(--radius-sm)",
                  padding: "8px 16px",
                  fontSize: "var(--fs-xs)",
                  fontWeight: 700,
                  cursor: isViewOnly || bulkCheckoutMutation.isPending ? "not-allowed" : "pointer",
                  opacity: isViewOnly ? 0.5 : 1,
                }}
              >
                {bulkCheckoutMutation.isPending ? "Submitting..." : "Submit"}
              </button>
            </div>
          </div>
        )}
      </div>

      <CheckOutReferenceTable isSticky={true} height="calc(100vh - 140px)" />
    </div>
  );
}