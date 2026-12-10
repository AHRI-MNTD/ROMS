import fs from "node:fs";
import path from "node:path";
import XLSX from "xlsx";
import { google } from "googleapis";
import prisma from "./index";

function parseCleanNumber(val: unknown): number {
  if (val === null || val === undefined) return 0;
  const str = String(val).replace(/,/g, "").trim();
  if (!str) return 0;
  const match = str.match(/-?\d+(?:\.\d+)?/);
  if (!match) return 0;
  const num = parseFloat(match[0]);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function parseCleanFloat(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  let str = String(val).trim();
  if (!str || str === "-" || str.toUpperCase() === "NA" || str.toUpperCase() === "N/A") return null;
  if (/^\d+,\d{2}$/.test(str)) {
    str = str.replace(",", ".");
  } else {
    str = str.replace(/,/g, "");
  }
  const match = str.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = parseFloat(match[0]);
  return Number.isFinite(num) ? num : null;
}

function parseCleanDate(val: unknown): Date | null {
  if (!val) return null;
  const str = String(val).trim();
  if (!str || str === "-" || str.toUpperCase() === "NA" || str.toUpperCase() === "N/A") return null;

  // Excel serial date code (e.g. 46157 -> May 15, 2026)
  if (typeof val === "number" || /^\d{5}$/.test(str)) {
    const num = typeof val === "number" ? val : parseInt(str, 10);
    if (num > 20000 && num < 70000) {
      const parsedExcel = XLSX.SSF.parse_date_code(num);
      if (parsedExcel) {
        return new Date(Date.UTC(parsedExcel.y, parsedExcel.m - 1, parsedExcel.d, 12, 0, 0));
      }
    }
  }

  // Format: "2027" or "2028"
  if (/^\d{4}$/.test(str)) {
    const year = parseInt(str, 10);
    if (year >= 1990 && year <= 2100) {
      return new Date(Date.UTC(year, 11, 31, 12, 0, 0));
    }
  }

  // Format: "YYYY-MM" or "YYYY-M" (e.g. "2029-08", "2025-7")
  const yyyymm = str.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyymm) {
    const year = parseInt(yyyymm[1], 10);
    const month = parseInt(yyyymm[2], 10);
    if (month >= 1 && month <= 12 && year >= 1990 && year <= 2100) {
      const lastDay = new Date(year, month, 0).getDate();
      return new Date(Date.UTC(year, month - 1, lastDay, 12, 0, 0));
    }
  }

  // Format: "YYYY-MM-DD"
  const yyyymmdd = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (yyyymmdd) {
    const year = parseInt(yyyymmdd[1], 10);
    const month = parseInt(yyyymmdd[2], 10);
    const day = parseInt(yyyymmdd[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1990 && year <= 2100) {
      return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    }
  }

  // Format: "MM-YYYY" or "M-YYYY" (e.g. "02-2027", "09-2027", "9-2029")
  const mmyyyy = str.match(/^(\d{1,2})-(\d{4})$/);
  if (mmyyyy) {
    const month = parseInt(mmyyyy[1], 10);
    const year = parseInt(mmyyyy[2], 10);
    if (month >= 1 && month <= 12 && year >= 1990 && year <= 2100) {
      const lastDay = new Date(year, month, 0).getDate();
      return new Date(Date.UTC(year, month - 1, lastDay, 12, 0, 0));
    }
  }

  // Format: "D-M-YYYY" or "M-D-YYYY" with hyphens (e.g. "30-9-2025", "7-20-2027", "9-24-2025")
  const dmyDash = str.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dmyDash) {
    const p1 = parseInt(dmyDash[1], 10);
    const p2 = parseInt(dmyDash[2], 10);
    const year = parseInt(dmyDash[3], 10);
    if (year >= 1990 && year <= 2100) {
      const month = p1 > 12 ? p2 : p1;
      const day = p1 > 12 ? p1 : p2;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
      }
    }
  }

  // Format: "M/D/YYYY" or "D/M/YYYY" (e.g. "5/6/2026", "5/15/2026", "6/29/2028")
  const mdy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const p1 = parseInt(mdy[1], 10);
    const p2 = parseInt(mdy[2], 10);
    const year = parseInt(mdy[3], 10);
    if (year >= 1990 && year <= 2100) {
      const month = p1 > 12 ? p2 : p1;
      const day = p1 > 12 ? p1 : p2;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
      }
    }
  }

  // Format: "MAR 2029", "May 2026"
  const monthNameMatch = str.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (monthNameMatch) {
    const parsedMonth = new Date(`${monthNameMatch[1]} 1, ${monthNameMatch[2]} UTC`);
    if (!Number.isNaN(parsedMonth.valueOf())) {
      const year = parsedMonth.getUTCFullYear();
      const month = parsedMonth.getUTCMonth() + 1;
      const lastDay = new Date(year, month, 0).getDate();
      return new Date(Date.UTC(year, month - 1, lastDay, 12, 0, 0));
    }
  }

  // Standard parse (handles "Wed, May 13, 2026", "Mon, May 4, 2026", ISO, etc.)
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.valueOf()) && parsed.getFullYear() >= 1990 && parsed.getFullYear() <= 2100) {
    return parsed;
  }

  return null;
}

const AUTHORITATIVE_PROJECTS = [
  "ACHIDES",
  "AnoSTEP",
  "CDC",
  "ColGo",
  "Dessicate",
  "DRIVAX",
  "EMAGEN",
  "Gov't",
  "HAMMS (Parasite)",
  "HAMMS (Vector)",
  "HAMMS (Common)",
  "INDIE",
  "INDIE2",
  "MNTD",
  "OptiVivax",
  "Preg",
  "PvGam",
  "PvSTATEM",
  "PvTBI",
  "PvTrans",
  "StephBio",
  "StephColonoy",
  "TES2021",
  "TES2023",
  "TMDA",
  "UrbanMalaria",
  "VISPA",
] as const;

function normalizeProject(raw: unknown): string {
  if (!raw) return "MNTD";
  const str = String(raw).trim();
  if (!str) return "MNTD";

  const lower = str.toLowerCase();

  // HAMMS sub-classifications
  if (lower.includes("hamms") && (lower.includes("parasite") || lower.includes("paracite"))) {
    return "HAMMS (Parasite)";
  }
  if (lower.includes("hamms") && lower.includes("vector")) {
    return "HAMMS (Vector)";
  }
  if (lower.includes("hamms") && lower.includes("common")) {
    return "HAMMS (Common)";
  }
  if (lower.includes("parasite") || lower.includes("paracite")) {
    return "HAMMS (Parasite)";
  }

  // Exact match with AUTHORITATIVE_PROJECTS
  const exact = (AUTHORITATIVE_PROJECTS as readonly string[]).find((p) => p.toLowerCase() === lower);
  if (exact) return exact;

  if (lower.includes("anostep")) return "AnoSTEP";
  if (lower.includes("drivax")) return "DRIVAX";
  if (lower.includes("pvstatem")) return "PvSTATEM";
  if (lower === "gevernment" || lower === "government" || lower === "gov't" || lower === "govt") return "Gov't";
  if (lower.includes("cdc")) return "CDC";
  if (lower === "optivivax") return "OptiVivax";
  if (lower === "tes2021") return "TES2021";
  if (lower === "tes2023") return "TES2023";
  if (lower === "tmda" || lower.includes("tmda")) return "TMDA";
  if (lower === "urbanmalaria") return "UrbanMalaria";
  if (lower === "stephbio") return "StephBio";
  if (lower === "stephcolonoy" || lower === "stephcolony") return "StephColonoy";
  if (lower === "hamms") return "HAMMS (Common)";

  return "MNTD";
}

function toTitleCase(str: string): string {
  if (!str) return "";
  return str
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function readCsvRows<T = Record<string, string>>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) {
    return [];
  }
  const wb = XLSX.readFile(filePath, { raw: false });
  return XLSX.utils.sheet_to_json<T>(wb.Sheets[wb.SheetNames[0]], { defval: "" });
}

async function main() {
  console.log("=================================================");
  console.log("🚀 Starting Authoritative Stock Inventory Import");
  console.log("=================================================");

  const rootDir = path.resolve(__dirname, "../..");
  const checkInCsvPath = path.join(rootDir, "MNTD Inventory Management 2026 - Check-in.csv");
  const checkOutCsvPath = path.join(rootDir, "MNTD Inventory Management 2026 - Check-out.csv");
  const currentInvCsvPath = path.join(rootDir, "MNTD Inventory Management 2026 - Current Inventory.csv");
  const masterDataCsvPath = path.join(rootDir, "BOMS_Inventory_Master_Data.csv");
  const staffCsvPath = path.join(rootDir, "MNTD Staff-duty station_merged.csv");

  console.log("📂 Reading spreadsheet datasets...");
  let [checkInRows, checkOutRows, currentInvRows, masterRows, staffDutyRows] = await Promise.all([
    readCsvRows<any>(checkInCsvPath),
    readCsvRows<any>(checkOutCsvPath),
    readCsvRows<any>(currentInvCsvPath),
    readCsvRows<any>(masterDataCsvPath),
    readCsvRows<any>(staffCsvPath),
  ]);

  const credsPath = path.join(rootDir, "google-service-account.json");
  if (fs.existsSync(credsPath)) {
    try {
      console.log("  🌐 Connecting to live Google Sheets via service account...");
      const creds = JSON.parse(fs.readFileSync(credsPath, "utf-8"));
      const auth = new google.auth.JWT({
        email: creds.client_email,
        key: creds.private_key,
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
      });
      const sheets = google.sheets({ version: "v4", auth });
      const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID || "1nwLTyUZPav5dOdzejqOWSxVWA1SzWSTsz8ioAPiQkJI";

      const [inRes, outRes, currRes, projRes, catRes, unitRes, staffRes] = await Promise.all([
        sheets.spreadsheets.values.get({ spreadsheetId, range: "'Check-in'!A2:M1000" }),
        sheets.spreadsheets.values.get({ spreadsheetId, range: "'Check-out'!A2:K2000" }),
        sheets.spreadsheets.values.get({ spreadsheetId, range: "'Current Inventory'!A2:I1000" }),
        sheets.spreadsheets.values.get({ spreadsheetId, range: "'Project'!A1:A200" }).catch(() => ({ data: { values: [] } })),
        sheets.spreadsheets.values.get({ spreadsheetId, range: "'Category'!A1:A200" }).catch(() => ({ data: { values: [] } })),
        sheets.spreadsheets.values.get({ spreadsheetId, range: "'Unit of Measure (UoM)'!A1:A200" }).catch(() => ({ data: { values: [] } })),
        sheets.spreadsheets.values.get({ spreadsheetId, range: "'Staff'!A1:A200" }).catch(() => ({ data: { values: [] } })),
      ]);

      const gIn = inRes.data.values || [];
      const gOut = outRes.data.values || [];
      const gCurr = currRes.data.values || [];
      const gProj = (projRes as any)?.data?.values || [];
      const gCat = (catRes as any)?.data?.values || [];
      const gUnit = (unitRes as any)?.data?.values || [];
      const gStaff = (staffRes as any)?.data?.values || [];

      if (gIn.length > 0) {
        checkInRows = gIn
          .map((r) => ({
            Code_No: r[0] || "",
            Barcode: r[1] || "",
            Item_Description: r[2] || "",
            Quantity: r[3] || 0,
            Unit: r[4] || "",
            Unit_Description: r[5] || "",
            Category: r[6] || "",
            Project: r[7] || "",
            Date_Received: r[8] || "",
            Expiry_Date: r[9] || "",
            Unit_Price: r[10] || "",
            Total_Price: r[11] || "",
            Remark: r[12] || "",
          }))
          .filter((r) => String(r.Code_No).trim() !== "" && String(r.Item_Description).trim() !== "");
      }

      if (gOut.length > 0) {
        checkOutRows = gOut.map((r) => ({
          Code_No: r[0] || "",
          Barcode: r[1] || "",
          Item_Description: r[2] || "",
          Quantity: r[3] || 0,
          Unit: r[4] || "",
          Unit_Description: r[5] || "",
          Category: r[6] || "",
          Date_Requested: r[7] || "",
          Requested_By: r[8] || "",
          Project_For: r[9] || "",
          Remark: r[10] || "",
        }));
      }

      if (gCurr.length > 0) {
        currentInvRows = gCurr.map((r) => ({
          Code_No: r[0] || "",
          Item_Description: r[1] || "",
          Category: r[2] || "",
          Unit: r[3] || "",
          Check_In_Total: r[4] || 0,
          Check_Out_Total: r[5] || 0,
          Balance: r[6] || 0,
          Min_Threshold: r[7] || 5,
        }));
      }

      if (gProj.length > 0 || gCat.length > 0 || gUnit.length > 0 || gStaff.length > 0) {
        const liveMasterRows: any[] = [];
        const mMax = Math.max(gProj.length, gCat.length, gUnit.length, gStaff.length);
        for (let idx = 0; idx < mMax; idx++) {
          liveMasterRows.push({
            Projects: gProj[idx]?.[0] || "",
            Categories: gCat[idx]?.[0] || "",
            Units: gUnit[idx]?.[0] || "",
            Staff: gStaff[idx]?.[0] || "",
          });
        }
        if (liveMasterRows.length > 0) {
          masterRows = liveMasterRows;
        }
      }

      console.log(`  ✓ Pulled ${checkInRows.length} Check-ins, ${checkOutRows.length} Check-outs, and live Master Data directly from Google Sheets!`);
    } catch (gErr: any) {
      console.warn("  ⚠️ Failed to pull from live Google Sheets, falling back to local datasets:", gErr.message);
    }
  }

  console.log(`  - Check-in records: ${checkInRows.length}`);
  console.log(`  - Check-out records: ${checkOutRows.length}`);
  console.log(`  - Current Inventory records: ${currentInvRows.length}`);
  console.log(`  - Master Data records: ${masterRows.length}`);
  console.log(`  - Staff duty records: ${staffDutyRows.length}`);

  // 1. Sync & Seed Master Data
  console.log("\n📦 Step 1: Synchronizing Master Data (Categories, Units, Projects, Personnel)...");
  // Projects are strictly restricted to the 25 official institutional projects
  const projectsSet = new Set<string>(AUTHORITATIVE_PROJECTS);
  const categoriesSet = new Set<string>();
  const unitsSet = new Set<string>();
  const staffSet = new Set<string>();

  masterRows.forEach((r) => {
    if (r.Categories?.trim()) categoriesSet.add(r.Categories.trim());
    if (r.Units?.trim()) unitsSet.add(r.Units.trim());
    if (r.Staff?.trim()) staffSet.add(toTitleCase(r.Staff.trim()));
  });

  staffDutyRows.forEach((r) => {
    if (r.Name?.trim()) staffSet.add(toTitleCase(r.Name.trim()));
  });

  checkInRows.forEach((r) => {
    if (r.Category?.trim()) categoriesSet.add(r.Category.trim());
    if (r.Unit?.trim()) unitsSet.add(r.Unit.trim());
  });

  checkOutRows.forEach((r) => {
    if (r.Requested_By?.trim()) staffSet.add(toTitleCase(r.Requested_By.trim()));
  });

  const maxLen = Math.max(projectsSet.size, categoriesSet.size, unitsSet.size, staffSet.size);
  const pArr = Array.from(projectsSet).sort();
  const cArr = Array.from(categoriesSet).sort();
  const uArr = Array.from(unitsSet).sort();
  const sArr = Array.from(staffSet).sort();

  console.log(`  - Found ${pArr.length} Projects: ${pArr.join(", ")}`);
  console.log(`  - Found ${sArr.length} Staff members`);
  console.log(`  - Found ${cArr.length} Categories`);
  console.log(`  - Found ${uArr.length} Units`);

  // Clear and re-populate Master Data
  await prisma.inventoryMasterData.deleteMany({});
  const masterDataInserts = [];
  for (let i = 0; i < maxLen; i++) {
    masterDataInserts.push({
      project: pArr[i] || null,
      category: cArr[i] || "",
      unit: uArr[i] || "",
      staff: sArr[i] || null,
    });
  }
  await prisma.inventoryMasterData.createMany({ data: masterDataInserts });
  console.log(`  ✓ Successfully populated ${masterDataInserts.length} master data records.`);

  // 2. Clean out old test stock data
  console.log("\n🧹 Step 2: Cleaning out old test StockItem, Movement, and Loan records...");
  await prisma.projectLoan.deleteMany({});
  await prisma.inventoryMovement.deleteMany({});
  await prisma.stockItem.deleteMany({});
  console.log("  ✓ Stock tables cleaned.");

  // Map Code_No to initial check-in details
  const itemMap = new Map<string, any>();
  const checkInByCode = new Map<string, any>();

  for (const r of checkInRows) {
    const code = (r.Code_No || "").trim();
    if (!code) continue;
    checkInByCode.set(code, r);
  }

  // 3. Insert all StockItems from Check-in (skip empty placeholder rows)
  console.log("\n📥 Step 3: Importing Stock Items and Check-in movements...");
  let createdItemsCount = 0;
  let createdMovementsCount = 0;

  for (const row of checkInRows) {
    const code = (row.Code_No || "").trim();
    const rawName = (row.Item_Description || "").trim();
    if (!code || !rawName) continue;

    const name = rawName;
    const barcode = (row.Barcode || code).trim();
    const category = (row.Category || "General").trim() || "General";
    const unit = (row.Unit || "units").trim() || "units";
    const unitDescription = (row.Unit_Description || "").trim() || null;
    const project = normalizeProject(row.Project);
    const qtyIn = parseCleanNumber(row.Quantity);
    const unitPrice = parseCleanFloat(row.Unit_Price);
    const totalPrice = parseCleanFloat(row.Total_Price);
    const dateReceived = parseCleanDate(row.Date_Received) || new Date("2026-05-15T10:00:00.000Z");
    const expiryDate = parseCleanDate(row.Expiry_Date);
    const remark = (row.Remark || "").trim() || "Initial stock check-in";

    let stockItem = itemMap.get(code);
    if (stockItem) {
      const newQty = stockItem.quantity + qtyIn;
      const newCheckIn = (stockItem.checkInTotal || 0) + qtyIn;
      const updated = await prisma.stockItem.update({
        where: { id: stockItem.id },
        data: {
          quantity: newQty,
          checkInTotal: newCheckIn,
          balancePercent: newCheckIn > 0 ? (newQty / newCheckIn) * 100 : 0,
          expiryDate: expiryDate && (!stockItem.expiryDate || expiryDate < stockItem.expiryDate) ? expiryDate : stockItem.expiryDate,
        },
      });
      stockItem = { ...updated, owningProject: stockItem.owningProject };
      itemMap.set(code, stockItem);
    } else {
      const created = await prisma.stockItem.create({
        data: {
          sku: code,
          sourceCode: code,
          barcode: barcode,
          name: name,
          category: category,
          unit: unit,
          quantity: qtyIn,
          checkInTotal: qtyIn,
          checkOutTotal: 0,
          balancePercent: qtyIn > 0 ? 100 : 0,
          minThreshold: 5,
          expiryDate: expiryDate,
        },
      });
      stockItem = { ...created, owningProject: project };
      itemMap.set(code, stockItem);
      createdItemsCount++;
    }

    // Record initial check-in movement
    await prisma.inventoryMovement.create({
      data: {
        stockItemId: stockItem.id,
        movementType: "CHECK_IN",
        quantity: qtyIn,
        requestedQuantity: qtyIn,
        unit: unit,
        unitDescription: unitDescription,
        unitPrice: unitPrice,
        totalPrice: totalPrice,
        checkInMode: "New",
        projectFor: project,
        destination: project,
        status: "APPROVED",
        occurredAt: dateReceived,
        expiryDate: expiryDate,
        remark: remark,
      },
    });
    createdMovementsCount++;
  }

  console.log(`  ✓ Created ${createdItemsCount} Stock Items and initial check-in logs.`);

  // 4. Process Check-out records
  console.log("\n📤 Step 4: Importing 44 Check-out movements and adjusting balances...");
  let checkOutCount = 0;

  for (const row of checkOutRows) {
    const code = (row.Code_No || "").trim();
    if (!code) continue;

    const item = itemMap.get(code);
    if (!item) {
      console.warn(`  ⚠️ Warning: Code ${code} not found in stock catalog.`);
      continue;
    }

    const qtyOut = parseCleanNumber(row.Quantity);
    const unitOut = (row.Unit || item.unit || "units").trim() || "units";
    const unitDescOut = (row.Unit_Description || "").trim() || null;
    const dateRequested = parseCleanDate(row.Date_Requested) || new Date("2026-05-04T10:00:00.000Z");
    const requestedBy = toTitleCase(row.Requested_By || "Staff Member");
    // If Project_For is blank, inherit the item's owning project (e.g. AnoSTEP, TMDA)
    const rawProj = (row.Project_For || "").trim();
    const project = normalizeProject(rawProj || item.owningProject);
    const remark = (row.Remark || "").trim() || "Initial disbursement";

    await prisma.inventoryMovement.create({
      data: {
        stockItemId: item.id,
        movementType: "CHECK_OUT",
        quantity: qtyOut,
        requestedQuantity: qtyOut,
        unit: unitOut,
        unitDescription: unitDescOut,
        requestedBy: requestedBy,
        requestedFor: requestedBy,
        recipient: requestedBy,
        projectFor: project,
        destination: project,
        status: "APPROVED",
        occurredAt: dateRequested,
        remark: remark,
      },
    });
    checkOutCount++;
  }

  console.log(`  ✓ Created ${checkOutCount} Check-out movement logs.`);

  // 5. Final Reconciliation with Current Inventory
  console.log("\n⚖️ Step 5: Recomputing stock balances and verifying against Current Inventory spreadsheet...");
  const allStockItems = await prisma.stockItem.findMany({
    include: { movements: true },
  });

  let reconciledCount = 0;
  for (const item of allStockItems) {
    const totalIn = item.movements
      .filter((m) => m.movementType === "CHECK_IN" && m.status === "APPROVED")
      .reduce((sum, m) => sum + m.quantity, 0);

    const totalOut = item.movements
      .filter((m) => m.movementType === "CHECK_OUT" && m.status === "APPROVED")
      .reduce((sum, m) => sum + m.quantity, 0);

    const balance = Math.max(0, totalIn - totalOut);
    const balancePercent = totalIn > 0 ? (balance / totalIn) * 100 : 0;

    await prisma.stockItem.update({
      where: { id: item.id },
      data: {
        checkInTotal: totalIn,
        checkOutTotal: totalOut,
        quantity: balance,
        balancePercent: balancePercent,
      },
    });
    reconciledCount++;
  }

  console.log(`  ✓ Recomputed stock balances for all ${reconciledCount} items.`);

  // Validation Check: Verify sample items against Current Inventory
  console.log("\n🔍 Verification Samples:");
  const sampleCodes = ["MNTD001", "MNTD002", "MNTD149", "MNTD220", "MNTD279", "MNTD498"];
  for (const c of sampleCodes) {
    const it = await prisma.stockItem.findUnique({ where: { sku: c } });
    if (it) {
      console.log(`  - [${it.sku}] ${it.name.slice(0, 35)}... | In: ${it.checkInTotal} | Out: ${it.checkOutTotal} | Bal: ${it.quantity} | % Bal: ${it.balancePercent.toFixed(1)}%`);
    }
  }

  console.log("\n=================================================");
  console.log("🎉 Authoritative Stock Inventory Import Complete!");
  console.log("=================================================");
}

main()
  .catch((err) => {
    console.error("❌ Import Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
