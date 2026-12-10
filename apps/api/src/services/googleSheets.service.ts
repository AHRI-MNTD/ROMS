import fs from "node:fs";
import path from "node:path";
import { google } from "googleapis";
import { logger } from "../utils/logger";

const log = logger || console;

function parseCleanNumber(val: unknown): number {
  if (val === null || val === undefined) return 0;
  const str = String(val).replace(/,/g, "").replace(/%/g, "").trim();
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

function parseCleanDateNullable(val: unknown): Date | null {
  if (!val) return null;
  const str = String(val).trim();
  if (!str || str === "-" || str.toUpperCase() === "NA" || str.toUpperCase() === "N/A") return null;

  // Excel serial date code
  if (typeof val === "number" || /^\d{5}$/.test(str)) {
    const num = typeof val === "number" ? val : parseInt(str, 10);
    if (num > 20000 && num < 70000) {
      const utcDays = num - 25569;
      const utcValue = utcDays * 86400 * 1000;
      const d = new Date(utcValue);
      if (!isNaN(d.getTime())) return d;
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

  // Format: "MM-YYYY" or "M-YYYY" (e.g. "02-2027", "9-2029")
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

  // Format: "M/D/YYYY" or "D/M/YYYY" (e.g. "5/6/2026", "6/29/2028")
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
    if (!isNaN(parsedMonth.getTime())) {
      const year = parsedMonth.getUTCFullYear();
      const month = parsedMonth.getUTCMonth() + 1;
      const lastDay = new Date(year, month, 0).getDate();
      return new Date(Date.UTC(year, month - 1, lastDay, 12, 0, 0));
    }
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime()) && parsed.getFullYear() >= 1990 && parsed.getFullYear() <= 2100) {
    return parsed;
  }

  return null;
}

function parseCleanDate(val: unknown): Date {
  return parseCleanDateNullable(val) ?? new Date();
}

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

  return str;
}

export interface SyncMovementPayload {
  id?: string;
  stockItemSku: string;
  stockItemName: string;
  movementType: "CHECK_IN" | "CHECK_OUT";
  quantity: number;
  unit?: string | null;
  unitDescription?: string | null;
  category?: string | null;
  requestedBy?: string | null;
  projectFor?: string | null;
  status?: string;
  remark?: string | null;
  occurredAt?: Date | string;
  expiryDate?: Date | string | null;
  barcode?: string | null;
  unitPrice?: number | null;
  totalPrice?: number | null;
}

export interface SyncStockItemPayload {
  sku: string;
  name: string;
  category?: string | null;
  unit?: string | null;
  quantity: number;
  minThreshold: number;
  checkInTotal: number;
  checkOutTotal: number;
}

export interface SyncMasterDataPayload {
  category?: string | null;
  unit?: string | null;
  project?: string | null;
  staff?: string | null;
}

export interface SyncPullResult {
  importedStockItems: number;
  importedCheckIns: number;
  importedCheckOuts: number;
  importedMasterData: number;
  source: "google" | "local_csv";
}

export class GoogleSheetsSyncService {
  private static auth: any = null;
  private static sheets: any = null;
  private static spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID || "1nwLTyUZPav5dOdzejqOWSxVWA1SzWSTsz8ioAPiQkJI";

  private static init(): boolean {
    if (this.sheets) return true;

    let email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    let privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;

    // Check optional JSON key files if environment variables are not directly provided
    const candidateFiles = [
      process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE,
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
      path.resolve(process.cwd(), "google-service-account.json"),
      path.resolve(process.cwd(), "service-account.json"),
      path.resolve(process.cwd(), "../../google-service-account.json"),
    ].filter(Boolean) as string[];

    for (const file of candidateFiles) {
      if (fs.existsSync(file)) {
        try {
          const content = JSON.parse(fs.readFileSync(file, "utf-8"));
          if (content.client_email && content.private_key) {
            email = content.client_email;
            privateKey = content.private_key;
            log.info(`[GoogleSheetsSync] Loaded service account credentials from ${file}`);
            break;
          }
        } catch (err) {
          log.warn(`[GoogleSheetsSync] Failed to parse credentials from ${file}`);
        }
      }
    }

    if (!email || !privateKey) {
      log.info("[GoogleSheetsSync] Google Sheets service credentials not configured. Running in local-only mode.");
      return false;
    }

    try {
      const formattedKey = privateKey.replace(/\\n/g, "\n");
      this.auth = new google.auth.JWT({
        email,
        key: formattedKey,
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
      });

      this.sheets = google.sheets({ version: "v4", auth: this.auth });
      log.info(`[GoogleSheetsSync] Initialized successfully for spreadsheet: ${this.spreadsheetId}`);
      return true;
    } catch (error) {
      log.error(error as Error, "[GoogleSheetsSync] Initialization failed");
      return false;
    }
  }

  /**
   * Syncs a check-in or check-out movement to Google Sheets.
   * Check-in entries append to "Check-in" sheet.
   * Check-out entries append to "Check-out" sheet.
   */
  public static async syncMovement(movement: SyncMovementPayload) {
    if (!this.init()) return;

    try {
      const dateStr = movement.occurredAt
        ? new Date(movement.occurredAt).toISOString().split("T")[0]
        : new Date().toISOString().split("T")[0];

      if (movement.movementType === "CHECK_IN") {
        const sheetName = "Check-in";
        const expiryStr = movement.expiryDate
          ? new Date(movement.expiryDate).toISOString().split("T")[0]
          : "";
        const values = [[
          movement.stockItemSku,
          movement.barcode || movement.stockItemSku,
          movement.stockItemName,
          movement.quantity,
          movement.unit || "units",
          movement.unitDescription || `${movement.unit || "units"} per pack`,
          movement.category || "General",
          movement.projectFor || "MNTD",
          dateStr,
          expiryStr,
          movement.unitPrice != null ? movement.unitPrice : "",
          movement.totalPrice != null ? movement.totalPrice : "",
          movement.remark || ""
        ]];

        await this.sheets.spreadsheets.values.append({
          spreadsheetId: this.spreadsheetId,
          range: `${sheetName}!A:M`,
          valueInputOption: "RAW",
          insertDataOption: "INSERT_ROWS",
          requestBody: { values },
        });

        log.info(`[GoogleSheetsSync] Appended check-in movement for ${movement.stockItemSku} to Google Sheets.`);
      } else {
        const sheetName = "Check-out";
        const values = [[
          movement.stockItemSku,
          movement.barcode || movement.stockItemSku,
          movement.stockItemName,
          movement.quantity,
          movement.unit || "units",
          movement.unitDescription || `${movement.unit || "units"} per pack`,
          movement.category || "General",
          dateStr,
          movement.requestedBy || "System User",
          movement.projectFor || "MNTD",
          movement.remark || ""
        ]];

        await this.sheets.spreadsheets.values.append({
          spreadsheetId: this.spreadsheetId,
          range: `${sheetName}!A:K`,
          valueInputOption: "RAW",
          insertDataOption: "INSERT_ROWS",
          requestBody: { values },
        });

        log.info(`[GoogleSheetsSync] Appended check-out movement for ${movement.stockItemSku} to Google Sheets.`);
      }
    } catch (error: any) {
      log.error(error, `[GoogleSheetsSync] Failed to sync movement for ${movement.stockItemSku}`);
    }
  }

  /**
   * Syncs/updates a stock item's balance in the 'Current Inventory' sheet.
   */
  public static async syncStockItem(item: SyncStockItemPayload) {
    if (!this.init()) return;

    try {
      const sheetName = "Current Inventory";
      const readRes = await this.sheets.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: `${sheetName}!A:I`,
      });

      const rows = readRes.data.values || [];
      let matchedRowIdx = -1;

      for (let i = 1; i < rows.length; i++) {
        if (rows[i][0] === item.sku) {
          matchedRowIdx = i + 1; // 1-indexed row number
          break;
        }
      }

      const balancePercentStr = item.checkInTotal > 0
        ? `${Math.round((item.quantity / item.checkInTotal) * 100)}%`
        : "0%";

      const values = [[
        item.sku,
        item.name,
        item.category || "General",
        item.unit || "units",
        item.checkInTotal,
        item.checkOutTotal,
        item.quantity,
        balancePercentStr
      ]];

      if (matchedRowIdx !== -1) {
        await this.sheets.spreadsheets.values.update({
          spreadsheetId: this.spreadsheetId,
          range: `${sheetName}!A${matchedRowIdx}:H${matchedRowIdx}`,
          valueInputOption: "RAW",
          requestBody: { values },
        });
        log.info(`[GoogleSheetsSync] Updated stock item ${item.sku} in Google Sheets.`);
      } else {
        await this.sheets.spreadsheets.values.append({
          spreadsheetId: this.spreadsheetId,
          range: `${sheetName}!A:H`,
          valueInputOption: "RAW",
          insertDataOption: "INSERT_ROWS",
          requestBody: { values },
        });
        log.info(`[GoogleSheetsSync] Appended new stock item ${item.sku} to Google Sheets.`);
      }
    } catch (error: any) {
      log.error(error, `[GoogleSheetsSync] Failed to sync stock item ${item.sku}`);
    }
  }

  /**
   * Syncs master data record (Category, Unit of Measure, Project, Staff) to respective Google Sheet tabs.
   */
  public static async syncMasterData(data: SyncMasterDataPayload) {
    if (!this.init()) return;

    try {
      const appendIfMissing = async (sheetName: string, value: string) => {
        if (!value) return;
        const readRes = await this.sheets.spreadsheets.values.get({
          spreadsheetId: this.spreadsheetId,
          range: `'${sheetName}'!A:A`,
        });
        const rows = (readRes.data.values || []).map((r: string[]) => (r[0] || "").trim().toLowerCase());
        if (!rows.includes(value.trim().toLowerCase())) {
          await this.sheets.spreadsheets.values.append({
            spreadsheetId: this.spreadsheetId,
            range: `'${sheetName}'!A:A`,
            valueInputOption: "RAW",
            insertDataOption: "INSERT_ROWS",
            requestBody: { values: [[value.trim()]] },
          });
          log.info(`[GoogleSheetsSync] Appended '${value}' to '${sheetName}' in Google Sheets.`);
        }
      };

      if (data.category) await appendIfMissing("Category", data.category);
      if (data.unit) await appendIfMissing("Unit of Measure (UOM)", data.unit);
      if (data.project) await appendIfMissing("Project", data.project);
      if (data.staff) await appendIfMissing("Staff", data.staff);
    } catch (error: any) {
      log.error(error, "[GoogleSheetsSync] Master data sync failed");
    }
  }

  /**
   * Syncs deletion of a master data record from Google Sheet tabs.
   */
  public static async deleteMasterData(data: SyncMasterDataPayload) {
    if (!this.init()) return;

    try {
      const clearMatchingValue = async (sheetName: string, value: string | null | undefined) => {
        if (!value) return;
        const readRes = await this.sheets.spreadsheets.values.get({
          spreadsheetId: this.spreadsheetId,
          range: `'${sheetName}'!A:A`,
        });
        const rows = readRes.data.values || [];
        const normalizedTarget = value.trim().toLowerCase();
        for (let i = 0; i < rows.length; i++) {
          const rowVal = (rows[i][0] || "").trim().toLowerCase();
          if (rowVal === normalizedTarget) {
            const rowIndex = i + 1;
            await this.sheets.spreadsheets.values.clear({
              spreadsheetId: this.spreadsheetId,
              range: `'${sheetName}'!A${rowIndex}:A${rowIndex}`,
            });
            log.info(`[GoogleSheetsSync] Cleared '${value}' from '${sheetName}' (row ${rowIndex}) in Google Sheets.`);
          }
        }
      };

      if (data.category) await clearMatchingValue("Category", data.category);
      if (data.unit) await clearMatchingValue("Unit of Measure (UOM)", data.unit);
      if (data.project) await clearMatchingValue("Project", data.project);
      if (data.staff) await clearMatchingValue("Staff", data.staff);
    } catch (error: any) {
      log.error(error, "[GoogleSheetsSync] Master data deletion sync failed");
    }
  }

  /**
   * Pushes a full authoritative backup of ROMS inventory to Google Sheets.
   * ROMS is the primary source of truth; this mirrors all current stock items to the spreadsheet.
   */
  public static async pushFullBackup(prismaClient: any): Promise<{ backedUpItems: number }> {
    if (!this.init()) {
      throw new Error("Google Sheets credentials not configured. Running in local-only mode.");
    }

    const items = await prismaClient.stockItem.findMany({
      orderBy: { sku: "asc" },
    });

    const currentInventoryValues = items.map((item: any) => [
      item.sku,
      item.name,
      item.category || "General",
      item.unit || "units",
      item.checkInTotal,
      item.checkOutTotal,
      item.quantity,
      item.checkInTotal > 0 ? `${Math.round((item.quantity / item.checkInTotal) * 100)}%` : "0%",
    ]);

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: `'Current Inventory'!A2:H${currentInventoryValues.length + 1}`,
      valueInputOption: "RAW",
      requestBody: { values: currentInventoryValues },
    });

    log.info(`[GoogleSheetsSync] Backed up ${items.length} items to Google Sheets Current Inventory.`);
    return { backedUpItems: items.length };
  }

  /**
   * Alias for pullAll, returning imported stock item count.
   */
  public static async pullStockItems(prismaClient: any): Promise<{ imported: number; source: "google" | "local_csv" }> {
    const res = await this.pullAll(prismaClient);
    return { imported: res.importedStockItems, source: res.source };
  }

  /**
   * Performs full bidirectional pull from Google Sheets (or CSV fallback) into database.
   */
  public static async pullAll(prismaClient: any): Promise<SyncPullResult> {
    const hasCreds = this.init();
    if (!hasCreds) {
      log.warn("[GoogleSheetsSync] Google Sheets credentials not configured. Pull skipped.");
      return {
        importedStockItems: 0,
        importedCheckIns: 0,
        importedCheckOuts: 0,
        importedMasterData: 0,
        source: "local_csv",
      };
    }

    try {
      let importedStockItems = 0;
      let importedCheckIns = 0;
      let importedCheckOuts = 0;
      let importedMasterData = 0;

      // 1. Pull Current Inventory
      const currInvRes = await this.sheets.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: `'Current Inventory'!A:I`,
      });
      const currRows = currInvRes.data.values || [];
      for (let i = 1; i < currRows.length; i++) {
        const row = currRows[i];
        const sku = row[0]?.trim();
        const name = row[1]?.trim();
        if (!sku || !name) continue;

        const category = row[2]?.trim() || "General";
        const unit = row[3]?.trim() || "units";
        const checkInTotal = parseCleanNumber(row[4]);
        const checkOutTotal = parseCleanNumber(row[5]);
        const quantity = parseCleanNumber(row[6]);
        const minThreshold = parseCleanNumber(row[7]) || 5;

        await prismaClient.stockItem.upsert({
          where: { sku },
          update: {
            name,
            category,
            unit,
            checkInTotal,
            checkOutTotal,
            quantity,
            minThreshold,
            balancePercent: checkInTotal > 0 ? Math.round((quantity / checkInTotal) * 100) : 0,
          },
          create: {
            sku,
            barcode: sku,
            name,
            category,
            unit,
            checkInTotal,
            checkOutTotal,
            quantity,
            minThreshold,
            balancePercent: checkInTotal > 0 ? Math.round((quantity / checkInTotal) * 100) : 0,
          },
        });
        importedStockItems++;
      }

      // 2. Pull Check-in
      try {
        const checkInRes = await this.sheets.spreadsheets.values.get({
          spreadsheetId: this.spreadsheetId,
          range: `'Check-in'!A:M`,
        });
        const checkInRows = checkInRes.data.values || [];
        for (let i = 1; i < checkInRows.length; i++) {
          const row = checkInRows[i];
          const sku = row[0]?.trim();
          const name = row[2]?.trim();
          if (!sku || !name) continue;

          const quantity = parseCleanNumber(row[3]);
          if (quantity <= 0) continue;

          const unit = row[4]?.trim() || "units";
          const unitDescription = row[5]?.trim() || null;
          const expiryDate = parseCleanDateNullable(row[9]);
          const unitPrice = parseCleanFloat(row[10]);
          const totalPrice = parseCleanFloat(row[11]);

          let stockItem = await prismaClient.stockItem.findUnique({ where: { sku } });
          if (!stockItem) {
            stockItem = await prismaClient.stockItem.create({
              data: {
                sku,
                barcode: row[1]?.trim() || sku,
                name,
                unit,
                category: row[6]?.trim() || "General",
                quantity,
                checkInTotal: quantity,
                expiryDate,
              },
            });
          } else if (expiryDate && !stockItem.expiryDate) {
            stockItem = await prismaClient.stockItem.update({
              where: { id: stockItem.id },
              data: { expiryDate },
            });
          }

          const dateStr = row[8]?.trim();
          const occurredAt = parseCleanDate(dateStr);
          const rawProject = row[7]?.trim() || "MNTD";
          const projectFor = normalizeProject(rawProject);
          const rowRemark = row[12]?.trim() || "Synced from Google Sheets Check-in";
          const syncIdTag = `[GSHEET_ROW:Check-in:${i}:${sku}:${quantity}:${dateStr || ""}]`;

          // Deduplication: prevent duplicate insertions on repeated sync
          const existingMovement = await prismaClient.inventoryMovement.findFirst({
            where: {
              stockItemId: stockItem.id,
              movementType: "CHECK_IN",
              remark: { contains: syncIdTag },
            },
          });
          if (existingMovement) {
            continue;
          }

          await prismaClient.inventoryMovement.create({
            data: {
              stockItemId: stockItem.id,
              movementType: "CHECK_IN",
              quantity,
              unit,
              unitDescription,
              unitPrice,
              totalPrice,
              expiryDate,
              checkInMode: "New",
              requestedBy: "Google Sheets Sync",
              projectFor,
              status: "APPROVED",
              remark: `${rowRemark} · ${syncIdTag}`,
              occurredAt,
            },
          });
          importedCheckIns++;
        }
      } catch (err) {
        log.warn("[GoogleSheetsSync] Check-in sheet pull encountered an issue: " + err);
      }

      // 3. Pull Check-out
      try {
        const checkOutRes = await this.sheets.spreadsheets.values.get({
          spreadsheetId: this.spreadsheetId,
          range: `'Check-out'!A:K`,
        });
        const checkOutRows = checkOutRes.data.values || [];
        for (let i = 1; i < checkOutRows.length; i++) {
          const row = checkOutRows[i];
          const sku = row[0]?.trim();
          const name = row[2]?.trim();
          if (!sku || !name) continue;

          const quantity = parseCleanNumber(row[3]);
          if (quantity <= 0) continue;

          let stockItem = await prismaClient.stockItem.findUnique({ where: { sku } });
          if (!stockItem) {
            stockItem = await prismaClient.stockItem.create({
              data: {
                sku,
                barcode: row[1]?.trim() || sku,
                name,
                unit: row[4]?.trim() || "units",
                category: row[6]?.trim() || "General",
                quantity: 0,
                checkOutTotal: quantity,
              },
            });
          }

          const dateStr = row[7]?.trim();
          const occurredAt = parseCleanDate(dateStr);
          const requestedBy = row[8]?.trim() || "Google Sheets Sync";
          const rawProject = row[9]?.trim() || "MNTD";
          const projectFor = normalizeProject(rawProject);
          const rowRemark = row[10]?.trim() || "Synced from Google Sheets Check-out";
          const syncIdTag = `[GSHEET_ROW:Check-out:${i}:${sku}:${quantity}:${dateStr || ""}]`;

          // Deduplication: prevent duplicate insertions on repeated sync
          const existingMovement = await prismaClient.inventoryMovement.findFirst({
            where: {
              stockItemId: stockItem.id,
              movementType: "CHECK_OUT",
              remark: { contains: syncIdTag },
            },
          });
          if (existingMovement) {
            continue;
          }

          await prismaClient.inventoryMovement.create({
            data: {
              stockItemId: stockItem.id,
              movementType: "CHECK_OUT",
              quantity,
              unit: row[4]?.trim() || stockItem.unit || "units",
              unitDescription: row[5]?.trim() || null,
              requestedBy,
              projectFor,
              status: "APPROVED",
              remark: `${rowRemark} · ${syncIdTag}`,
              occurredAt,
            },
          });
          importedCheckOuts++;
        }
      } catch (err) {
        log.warn("[GoogleSheetsSync] Check-out sheet pull encountered an issue: " + err);
      }

      // 4. Pull Master Data tabs
      try {
        const masterTabs = [
          { tab: "Category", field: "category" },
          { tab: "Unit of Measure (UoM)", field: "unit" },
          { tab: "Project", field: "project" },
          { tab: "Staff", field: "staff" },
        ];

        for (const t of masterTabs) {
          try {
            const res = await this.sheets.spreadsheets.values.get({
              spreadsheetId: this.spreadsheetId,
              range: `'${t.tab}'!A:A`,
            });
            const rows = res.data.values || [];
            for (let i = 1; i < rows.length; i++) {
              const val = rows[i][0]?.trim();
              if (!val) continue;

              const existing = await prismaClient.inventoryMasterData.findFirst({
                where: { [t.field]: val },
              });

              if (!existing) {
                await prismaClient.inventoryMasterData.create({
                  data: {
                    category: t.field === "category" ? val : "General",
                    unit: t.field === "unit" ? val : "units",
                    project: t.field === "project" ? val : null,
                    staff: t.field === "staff" ? val : null,
                  },
                });
                importedMasterData++;
              }
            }
          } catch (err) {
            log.warn(`[GoogleSheetsSync] Tab '${t.tab}' pull failed: ` + err);
          }
        }
      } catch (err) {
        log.warn("[GoogleSheetsSync] Master data pull encountered an issue: " + err);
      }

      return {
        importedStockItems,
        importedCheckIns,
        importedCheckOuts,
        importedMasterData,
        source: "google",
      };
    } catch (error) {
      log.error(error as Error, "[GoogleSheetsSync] Google Sheets pull failed");
      throw error;
    }
  }

  /**
   * Local CSV sync deprecated - ROMS PostgreSQL database is the authoritative source of truth.
   */
  private static async syncFromLocalCsvs(_prismaClient: any): Promise<SyncPullResult> {
    return {
      importedStockItems: 0,
      importedCheckIns: 0,
      importedCheckOuts: 0,
      importedMasterData: 0,
      source: "local_csv",
    };
  }
}

