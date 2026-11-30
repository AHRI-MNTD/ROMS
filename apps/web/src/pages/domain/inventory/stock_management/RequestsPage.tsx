import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, getErrorMessage } from "../../../../api/client";
import { useInventoryData, useProjectStock } from "./useInventoryData";
import { useAuth } from "../../../../auth/useAuth";
import { InventoryItemSelect } from "./InventoryItemSelect";
import { RequestReferenceTable } from "./RequestReferenceTable";
import { isInventoryViewOnly } from "../../../../auth/permissions";
import { ViewOnlyBanner } from "./ViewOnlyBanner";

interface MasterDataComboboxProps {
  label: string;
  required?: boolean;
  value: string;
  onChange: (val: string) => void;
  options: string[];
  placeholder?: string;
  inputStyle?: React.CSSProperties;
  maxHeight?: number;
  dropdownWidth?: string | number;
}

function MasterDataCombobox({
  label,
  required,
  value,
  onChange,
  options,
  placeholder,
  inputStyle,
  maxHeight = 350,
  dropdownWidth = "100%",
}: MasterDataComboboxProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const filteredOptions = React.useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q || options.some((opt) => opt.toLowerCase() === q)) {
      return options;
    }
    const matches = options.filter((opt) => opt.toLowerCase().includes(q));
    return matches.length > 0 ? matches : options;
  }, [options, value]);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={containerRef} style={{ display: "flex", flexDirection: "column", gap: 4, position: "relative" }}>
      <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 3 }}>
        <span>{label}</span>
        {required && <span style={{ color: "#ef4444", fontWeight: 700 }}>*</span>}
      </label>
      <div style={{ position: "relative" }}>
        <input
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
            setActiveIndex(0);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIsOpen(true);
              setActiveIndex((prev) => Math.min(prev + 1, filteredOptions.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIsOpen(true);
              setActiveIndex((prev) => Math.max(prev - 1, 0));
            } else if (e.key === "Enter" && isOpen && filteredOptions[activeIndex]) {
              e.preventDefault();
              onChange(filteredOptions[activeIndex]);
              setIsOpen(false);
            } else if (e.key === "Escape") {
              setIsOpen(false);
            }
          }}
          placeholder={placeholder}
          style={inputStyle}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setIsOpen((prev) => !prev)}
          style={{
            position: "absolute",
            right: 8,
            top: "50%",
            transform: "translateY(-50%)",
            background: "none",
            border: "none",
            color: "var(--color-text-muted)",
            fontSize: "10px",
            cursor: "pointer",
            padding: 2,
          }}
        >
          ▼
        </button>
      </div>

      {isOpen && filteredOptions.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            width: dropdownWidth,
            minWidth: "100%",
            zIndex: 50,
            marginTop: 4,
            maxHeight: maxHeight,
            overflowY: "auto",
            borderRadius: 6,
            border: "1px solid var(--color-border)",
            background: "var(--color-surface)",
            boxShadow: "0 6px 18px rgba(0,0,0,0.18)",
          }}
        >
          {filteredOptions.map((opt, idx) => (
            <div
              key={opt}
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(opt);
                setIsOpen(false);
              }}
              style={{
                padding: "8px 12px",
                fontSize: "11.5px",
                cursor: "pointer",
                background: idx === activeIndex ? "var(--color-primary-soft)" : "transparent",
                color: idx === activeIndex ? "var(--color-primary)" : "var(--color-text)",
                fontWeight: opt === value ? 700 : 400,
                borderBottom: "1px solid var(--color-border-subtle, rgba(0,0,0,0.03))",
              }}
            >
              {opt}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function getApproverForProject(project?: string | null): string {
  if (!project) return "Assalif Demissew";
  const p = project.toUpperCase().trim();

  // 1. HAMMS(common) = either Alemayehu Godana or Assalif Demissew
  if (p.includes("COMMON")) {
    return "Alemayehu Godana, Assalif Demissew";
  }

  // 2. HAMMS(vector) = Assalif Demissew
  if (p.includes("VECTOR")) {
    return "Assalif Demissew";
  }

  // 3. HAMMS(paracite) / HAMMS(parasite) = Alemayehu Godana
  if (p.includes("PARASITE") || p.includes("PARACITE")) {
    return "Alemayehu Godana";
  }

  // 4. TMDA = Migbaru
  if (p.includes("TMDA")) {
    return "Migbaru Kefallew";
  }

  // 5. TES = Alemayehu Godana, Migbaru Kefallew, Wakweya Chali
  if (p.includes("TES")) {
    return "Alemayehu Godana, Migbaru Kefallew, Wakweya Chali";
  }

  // 6. AnoSTEP = Assalif Demissew
  if (p.includes("ANOSTEP")) {
    return "Assalif Demissew";
  }

  // 7. PvSTATEM / PvSero = Tilahun Ketema, Tadele Emiru
  if (p.includes("PVSTATEM") || p.includes("PVSERO")) {
    return "Tilahun Ketema, Tadele Emiru";
  }

  // 8. CDC = Assalif Demissew
  if (p.includes("CDC")) {
    return "Assalif Demissew";
  }

  // 9. Gov't = Assalif Demissew, Tegbar Getahun, Tadele Emiru
  if (p.includes("GOV")) {
    return "Assalif Demissew, Tegbar Getahun, Tadele Emiru";
  }

  // 10. DRIVAX = Wakweya Chali
  if (p.includes("DRIVAX")) {
    return "Wakweya Chali";
  }

  // General HAMMS fallback
  if (p.includes("HAMMS")) {
    return "Alemayehu Godana, Assalif Demissew";
  }

  return "Assalif Demissew";
}

export default function RequestsPage() {
  const user = useAuth((state) => state.user);
  const isViewOnly = isInventoryViewOnly(user?.roles, user?.permissions);
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useInventoryData({ all: true });

  // Fetch Master Data Options for Units
  const { data: masterOptionsData } = useQuery({
    queryKey: ["inventory-master-data-options"],
    queryFn: async () => {
      const resp = await apiClient.get("/domains/inventory/master-data/options");
      return resp.data as { units: string[]; categories: string[]; projects: string[] };
    },
  });

  const masterUnits = React.useMemo(() => {
    return masterOptionsData?.units ?? ["units", "pcs", "box", "pack", "vial", "bottle", "kit", "tube", "plate", "bag", "roll", "ml", "L", "g", "kg"];
  }, [masterOptionsData]);

  const [selectedItemId, setSelectedItemId] = React.useState("");
  const [selectedItemQuery, setSelectedItemQuery] = React.useState("");
  const [requestQty, setRequestQty] = React.useState(1);
  const [requestUnit, setRequestUnit] = React.useState("units");
  const [unitDescription, setUnitDescription] = React.useState("");
  const [note, setNote] = React.useState("");

  const [requestedBy, setRequestedBy] = React.useState("");
  const [requestedFor, setRequestedFor] = React.useState("");
  const [requestDate, setRequestDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [project, setProject] = React.useState("MNTD");
  const [approver, setApprover] = React.useState(() => getApproverForProject("MNTD"));
  const [team, setTeam] = React.useState("");

  const [feedback, setFeedback] = React.useState<{ type: "success" | "error"; message: string } | null>(null);
  const [projects, setProjects] = React.useState<string[]>([]);
  const [staffMembers, setStaffMembers] = React.useState<string[]>([]);

  interface CartItem {
    id: string;
    stockItemId: string;
    itemLabel: string;
    quantity: number;
    unit: string;
    unitDescription: string;
    project: string;
    approver: string;
    requestedBy: string;
    requestedFor: string;
    team: string;
    remark: string;
  }
  const [cartItems, setCartItems] = React.useState<CartItem[]>([]);

  React.useEffect(() => {
    setApprover(getApproverForProject(project));
  }, [project]);

  // Fetch real-time project stock holding balances
  const { data: projectStockList = [] } = useProjectStock();

  const selectedItem = React.useMemo(() => (data?.data ?? []).find((item) => item.id === selectedItemId), [data?.data, selectedItemId]);
  const facilityStock = Number(selectedItem?.quantity ?? 0);
  const currentQty = facilityStock;

  const projectStock = React.useMemo(() => {
    if (!selectedItem?.id || !project.trim()) return 0;
    const match = projectStockList.find(
      (ps) =>
        ps.stockItemId === selectedItem.id &&
        ps.project.trim().toLowerCase() === project.trim().toLowerCase()
    );
    return match ? Number(match.availableBalance ?? 0) : 0;
  }, [selectedItem?.id, project, projectStockList]);

  const projectProjectedBalance = projectStock - Math.max(0, requestQty);
  const projectedBalance = Math.max(0, facilityStock - Math.max(0, requestQty));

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
    }
  }, [data?.data, selectedItemQuery]);

  React.useEffect(() => {
    let mounted = true;
    apiClient
      .get("/domains/inventory/master-data", { params: { page: 1, pageSize: 1000 } })
      .then((resp) => {
        const rows = (resp.data?.data ?? []) as Array<{ project?: string | null; staff?: string | null }>;
        if (!mounted) return;
        const projectList = Array.from(new Set(rows.map((row) => String(row.project ?? "").trim()).filter((v) => v.length > 0)));
        const staffList = Array.from(new Set(rows.map((row) => String(row.staff ?? "").trim()).filter((v) => v.length > 0)));
        setProjects(projectList);
        setStaffMembers(staffList);
        setProject(projectList[0] ?? "MNTD");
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
  }; const bulkRequestMutation = useMutation({
    mutationFn: async (items: CartItem[]) => {
      if (items.length === 0) throw new Error("Cart is empty.");
      const firstItem = items[0];

      const resp = await apiClient.post("/domains/inventory/requests", {
        requestedBy: firstItem.requestedBy,
        requestedFor: firstItem.requestedFor || undefined,
        project: firstItem.project,
        approver: firstItem.approver || undefined,
        team: firstItem.team || undefined,
        timestamp: new Date().toISOString(),
        items: items.map((it) => ({
          id: it.stockItemId,
          quantity: it.quantity,
          unit: it.unit,
          unitDescription: it.unitDescription,
          remark: it.remark || undefined,
        })),
      });

      return resp.data;
    },
    onSuccess: async () => {
      setFeedback({ type: "success", message: `Submitted request(s) for review.` });
      queryClient.invalidateQueries({ queryKey: ["inventory-requests"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-project-stock"] });
      setCartItems([]);
      setRequestQty(1);
      setUnitDescription("");
      setNote("");
      setSelectedItemId("");
      setSelectedItemQuery("");
    },
    onError: (err) => {
      setFeedback({ type: "error", message: getErrorMessage(err, "Bulk request failed.") });
    },
  });

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {isViewOnly && (
        <ViewOnlyBanner
          pageName="Material Request"
          description="You have view-only access to observe the Material Requisition workflow and audit request history. Requisition submissions are disabled."
        />
      )}
      {/* Request Form & Batch Cart */}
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
              fontSize: 20,
              flexShrink: 0,
            }}
          >
            📋
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 800, fontSize: "13px", color: "var(--color-text)" }}>
                Request Form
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
                Pending Approval
              </span>
            </div>
            <div style={{ fontSize: "10px", color: "var(--color-text-muted)", marginTop: 2 }}>
              Submit an item request : it will be reviewed by the inventory manager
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

        <div className="anim" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
          <InventoryItemSelect
            label="Select Item *"
            items={data?.data ?? []}
            value={selectedItemQuery}
            onValueChange={(value) => {
              setSelectedItemQuery(value);
              setSelectedItemId("");
            }}
            onSelectItem={(item) => {
              setSelectedItemId(item.id ?? "");
              setSelectedItemQuery([item.sku, item.name].filter(Boolean).join(" - "));
              if (item.unit) {
                setRequestUnit(item.unit);
                setUnitDescription(`${item.unit} per pack`);
              }
            }}
            placeholder="Type item name or Id"
            inputStyle={{ ...inputStyle, minWidth: "auto" }}
            wrapperStyle={{ gridColumn: "span 2", display: "flex", flexDirection: "column", gap: 3, fontSize: "10px" }}
            dropdownStyle={{ width: "100%" }}
            renderItemMeta={(item) => `Current: ${Number(item.quantity ?? 0)} ${item.unit ?? "units"}`}
            variant="minimal"
          />

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Quantity <span style={{ color: "#ef4444", fontWeight: 700 }}>*</span>
            </span>
            <input type="number" min={1} value={requestQty} onChange={(e) => setRequestQty(Number(e.target.value))} style={inputStyle} />
          </label>

          {/* Master Data Dropdown for Unit */}
          <MasterDataCombobox
            label="Unit"
            required={true}
            value={requestUnit}
            onChange={(val) => {
              setRequestUnit(val);
              if (!unitDescription || unitDescription.endsWith("per pack")) {
                setUnitDescription(`${val} per pack`);
              }
            }}
            options={masterUnits}
            placeholder="Select or type unit..."
            inputStyle={inputStyle}
          />

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Unit_Description
            </span>
            <input
              type="text"
              value={unitDescription}
              onChange={(e) => setUnitDescription(e.target.value)}
              placeholder="e.g. 100 pcs/box, 50 tests/kit"
              style={inputStyle}
            />
          </label>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Project <span style={{ color: "#ef4444", fontWeight: 700 }}>*</span>
            </span>
            {projects.length > 0 ? (
              <select value={project} onChange={(e) => setProject(e.target.value)} style={inputStyle}>
                {projects.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            ) : (
              <input value={project} onChange={(e) => setProject(e.target.value)} style={inputStyle} />
            )}
          </label>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Approver <span style={{ fontSize: "9px", color: "#166534", fontWeight: 600 }}>(Auto-assigned)</span>
            </span>
            <input
              value={approver}
              readOnly
              style={{ ...inputStyle, background: "var(--color-primary-soft)", fontWeight: 700, color: "var(--color-primary)" }}
              title="Automatically assigned based on project"
            />
          </label>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Request Date <span style={{ color: "#ef4444", fontWeight: 700 }}>*</span>
            </span>
            <input type="date" value={requestDate} onChange={(e) => setRequestDate(e.target.value)} style={inputStyle} />
          </label>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Requested By <span style={{ color: "#ef4444", fontWeight: 700 }}>*</span>
            </span>
            {staffMembers.length > 0 ? (
              <select value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)} style={inputStyle}>
                {staffMembers.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            ) : (
              <input value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)} style={inputStyle} />
            )}
          </label>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Requested For <span style={{ fontSize: "9px", color: "var(--color-text-muted)", fontWeight: 400 }}>(Optional)</span>
            </span>
            {staffMembers.length > 0 ? (
              <select value={requestedFor} onChange={(e) => setRequestedFor(e.target.value)} style={inputStyle}>
                <option value="">(none)</option>
                {staffMembers.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            ) : (
              <input value={requestedFor} onChange={(e) => setRequestedFor(e.target.value)} style={inputStyle} />
            )}
          </label>

          <label style={{ fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Team <span style={{ fontSize: "9px", color: "var(--color-text-muted)", fontWeight: 400 }}>(Optional)</span>
            </span>
            <input value={team} onChange={(e) => setTeam(e.target.value)} style={inputStyle} />
          </label>

          <label style={{ gridColumn: "span 2", fontSize: "10px", color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              Remark <span style={{ fontSize: "9px", color: "var(--color-text-muted)", fontWeight: 400 }}>(Optional)</span>
            </span>
            <input value={note} onChange={(e) => setNote(e.target.value)} style={inputStyle} placeholder="Optional notes" />
          </label>
        </div>

        <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
          <div style={{ padding: "8px 10px", border: "1px solid var(--color-border)", borderRadius: "6px", background: "var(--color-surface)" }}>
            <div style={{ fontSize: "10px", color: "var(--color-text-muted)", fontWeight: 600 }}>Project Stock ({project || "Selected"})</div>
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
                : requestQty <= 0
                ? "#b91c1c"
                : requestQty > facilityStock
                ? "#b91c1c"
                : requestQty > projectStock
                ? "#b45309"
                : "#166534",
            }}>
              {!selectedItem
                ? "Select item"
                : requestQty <= 0
                ? "Enter quantity"
                : requestQty > facilityStock
                ? "❌ Exceeds Facility Stock"
                : requestQty > projectStock
                ? `⚠️ Exceeds ${project} (${projectStock} available)`
                : `✓ Covered by ${project}`}
            </div>
          </div>
        </div>

        {selectedItem && requestQty > projectStock && requestQty <= facilityStock && (
          <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 6, background: "#fffbeb", border: "1px solid #fde68a", fontSize: "11px", color: "#92400e", display: "flex", alignItems: "center", gap: 6 }}>
            <span>💡 <strong>Project Stock Notice:</strong> Project <strong>{project}</strong> has <strong>{projectStock}</strong> available in its allocation. Requesting <strong>{requestQty}</strong> will draw from other project/general holdings ({facilityStock} total physical stock available) and may require Inter-Project Loan approval.</span>
          </div>
        )}
        {selectedItem && requestQty > facilityStock && (
          <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 6, background: "#fef2f2", border: "1px solid #fecaca", fontSize: "11px", color: "#b91c1c", display: "flex", alignItems: "center", gap: 6 }}>
            <span>⛔ <strong>Physical Inventory Shortage:</strong> The requested quantity ({requestQty}) exceeds the total physical stock in the warehouse ({facilityStock} {selectedItem.unit || "units"}).</span>
          </div>
        )}

        <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: "var(--fs-xs)", color: "var(--color-text-muted)" }}>
            {isLoading && "Loading inventory items..."}
            {!isLoading && error && "Inventory list unavailable. You can still try creating a new item."}
            {!isLoading && !error && `Loaded ${(data?.data ?? []).length} items`}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                if (!selectedItem) {
                  setFeedback({ type: 'error', message: 'Select an item first.' });
                  return;
                }
                if (!Number.isFinite(requestQty) || requestQty <= 0) {
                  setFeedback({ type: 'error', message: 'Quantity must be > 0.' });
                  return;
                }
                if (requestQty > facilityStock) {
                  setFeedback({ type: 'error', message: `Cannot request ${requestQty}. Total warehouse inventory only has ${facilityStock} ${selectedItem.unit || "units"}.` });
                  return;
                }
                if (!project.trim()) {
                  setFeedback({ type: "error", message: "Project is required." });
                  return;
                }
                if (!requestedBy.trim()) {
                  setFeedback({ type: "error", message: "Requested by is required." });
                  return;
                }

                const newItem: CartItem = {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  stockItemId: selectedItem.id!,
                  itemLabel: `${selectedItem.sku ?? ""} - ${selectedItem.name ?? ""}`.trim(),
                  quantity: requestQty,
                  unit: requestUnit.trim() || selectedItem.unit || "units",
                  unitDescription: unitDescription.trim() || `${requestUnit.trim() || selectedItem.unit || "units"} per pack`,
                  project: project.trim(),
                  approver: approver.trim() || getApproverForProject(project),
                  requestedBy: requestedBy.trim(),
                  requestedFor: requestedFor.trim(),
                  team: team.trim(),
                  remark: note.trim(),
                };
                setCartItems((prev) => [...prev, newItem]);
                setFeedback({ type: 'success', message: `Added ${requestQty} ${newItem.unit} of ${selectedItem.name} to cart.` });

                setSelectedItemId("");
                setSelectedItemQuery("");
                setRequestQty(1);
                setUnitDescription("");
                setNote("");
              }}
              disabled={isViewOnly}
              title={isViewOnly ? "Requisition entry is disabled in View-Only mode" : undefined}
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

        {cartItems.length > 0 && (
          <div style={{ padding: 12, borderRadius: 12, border: "1px solid var(--color-border)", background: "var(--color-surface)", display: "grid", gap: 10, marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: "12px", fontWeight: 700, color: "var(--color-text)" }}>🛒 Batch Request Cart ({cartItems.length} items)</div>
              <button
                type="button"
                onClick={() => setCartItems([])}
                style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: "10.5px", fontWeight: 600 }}
              >
                Clear Cart
              </button>
            </div>
            <div className="table-responsive-container" style={{ border: "1px solid var(--color-divider)", background: "var(--color-surface-2)", overflow: "hidden", borderRadius: 8 }}>
              <table style={{ width: "100%", minWidth: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
                <colgroup>
                  <col style={{ width: "16%" }} />
                  <col style={{ width: "5%" }} />
                  <col style={{ width: "7%" }} />
                  <col style={{ width: "10%" }} />
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "13%" }} />
                  <col style={{ width: "9%" }} />
                  <col style={{ width: "9%" }} />
                  <col style={{ width: "7%" }} />
                  <col style={{ width: "8%" }} />
                  <col style={{ width: "5%" }} />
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
                          <th style={thStyle} title="Unit_Description">Unit_Description</th>
                          <th style={thStyle} title="Project">Project</th>
                          <th style={thStyle} title="Approver">Approver</th>
                          <th style={thStyle} title="Requested By">By</th>
                          <th style={thStyle} title="Requested For">For</th>
                          <th style={thStyle} title="Team">Team</th>
                          <th style={thStyle} title="Remark">Remark</th>
                          <th style={{ ...thStyle, textAlign: "center" }} title="Action">Action</th>
                        </>
                      );
                    })()}
                  </tr>
                </thead>
                <tbody>
                  {cartItems.map((item) => {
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
                        <td style={cellStyle} title={item.unitDescription}>{item.unitDescription}</td>
                        <td style={cellStyle} title={item.project}>{item.project}</td>
                        <td style={{ ...cellStyle, fontWeight: 700, color: "var(--color-primary)" }} title={item.approver}>{item.approver}</td>
                        <td style={cellStyle} title={item.requestedBy}>{item.requestedBy}</td>
                        <td style={cellStyle} title={item.requestedFor || "—"}>{item.requestedFor || "—"}</td>
                        <td style={cellStyle} title={item.team || "—"}>{item.team || "—"}</td>
                        <td style={cellStyle} title={item.remark}>{item.remark}</td>
                        <td style={{ padding: "4px 8px", textAlign: "center" }}>
                          <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedItemId(item.stockItemId);
                                setSelectedItemQuery(item.itemLabel);
                                setRequestQty(item.quantity);
                                setRequestUnit(item.unit || "units");
                                setUnitDescription(item.unitDescription || "");
                                setProject(item.project);
                                setRequestedBy(item.requestedBy);
                                setRequestedFor(item.requestedFor);
                                setTeam(item.team);
                                setNote(item.remark);
                                setCartItems((prev) => prev.filter((i) => i.id !== item.id));
                              }}
                              title="Edit item"
                              style={{ background: "none", border: "none", color: "var(--color-primary)", cursor: "pointer", fontSize: "12px", padding: 0 }}
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              onClick={() => setCartItems((prev) => prev.filter((i) => i.id !== item.id))}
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
                  setFeedback(null);
                  bulkRequestMutation.mutate(cartItems);
                }}
                disabled={isViewOnly || bulkRequestMutation.isPending}
                title={isViewOnly ? "Requisition submission is disabled in View-Only mode" : undefined}
                style={{
                  border: "1px solid var(--color-border)",
                  background: "var(--color-primary)",
                  color: "#fff",
                  borderRadius: "var(--radius-sm)",
                  padding: "8px 12px",
                  fontSize: "var(--fs-xs)",
                  fontWeight: 700,
                  cursor: isViewOnly || bulkRequestMutation.isPending ? "not-allowed" : "pointer",
                  opacity: isViewOnly ? 0.5 : 1,
                }}
              >
                {bulkRequestMutation.isPending ? "Submitting..." : "Submit"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Shared Request/s Reference Table */}
      <RequestReferenceTable />
    </div>
  );
}
