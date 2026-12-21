import crypto from 'crypto';
import type {
  ActivityLog,
  AppUser,
  DisbursementRecord,
  DisbursementStatus,
  MaterialCategory,
  SheetMetadata,
  StockItem,
  UserAccountStatus,
  UserRole,
} from '../src/types.ts';

export const DEFAULT_SPREADSHEET_ID = '1ApwdHGfQmwJ9hDrD9Pw7oY0dBRc-kRRMcx31gdKn9N8';

export const USER_HEADERS = [
  'ชื่อ-นามสกุล',
  'ชื่อเล่น',
  'เบอร์โทร',
  'user',
  'pin',
  'สิทธิ์',
  'วันที่สมัคร',
  'สถานะ',
];

export const STOCK_HEADERS = [
  'วันที่',
  'เวลา',
  'ชื่อวัสดุ',
  'จำนวน',
  'ผู้เพิ่ม',
  'หมวดหมู่',
  'หน่วยนับ',
  'จำนวนตั้งต้น',
  'วันหมดอายุ',
  'จุดจัดเก็บ',
  'หมายเหตุ',
  'รหัสวัสดุ',
];

export const DISBURSEMENT_HEADERS = [
  'รหัสคำขอ',
  'วันที่ขอ',
  'เวลา',
  'รหัสวัสดุ',
  'ชื่อวัสดุ',
  'หมวดหมู่',
  'จำนวนที่ขอ',
  'หน่วยนับ',
  'ผู้ขอเบิก',
  'ชื่อผู้ใช้ผู้ขอ',
  'วัตถุประสงค์',
  'สถานะ',
  'ผู้อนุมัติ',
  'วันที่ดำเนินการ',
  'หมายเหตุผู้อนุมัติ',
];

export const LOG_HEADERS = [
  'วันที่',
  'เวลา',
  'ผู้ดำเนินการ',
  'การกระทำ',
  'รายการ',
  'รายละเอียด',
];

const MATERIAL_CATEGORIES: MaterialCategory[] = [
  'วัสดุสำนักงาน',
  'อุปกรณ์',
  'ยา',
  'วัคซีน',
  'อื่นๆ',
];

export type BackendMode = 'service_account' | 'apps_script' | 'unconfigured';

export class BackendSheetsError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'BackendSheetsError';
    this.status = status;
  }
}

export function getSpreadsheetId(): string {
  return process.env.GOOGLE_SPREADSHEET_ID?.trim() || DEFAULT_SPREADSHEET_ID;
}

export function getBackendMode(): BackendMode {
  const saEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const saKey = process.env.GOOGLE_PRIVATE_KEY?.trim();
  if (saEmail && saKey) return 'service_account';

  const scriptUrl = process.env.GOOGLE_APPS_SCRIPT_URL?.trim();
  if (scriptUrl) return 'apps_script';

  return 'unconfigured';
}

export function getNowDate(): string {
  const now = new Date();
  const bangkok = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Bangkok' }));
  const y = bangkok.getFullYear();
  const m = String(bangkok.getMonth() + 1).padStart(2, '0');
  const d = String(bangkok.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNowTime(): string {
  const now = new Date();
  const bangkok = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Bangkok' }));
  const hh = String(bangkok.getHours()).padStart(2, '0');
  const mm = String(bangkok.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

// ===== Service Account JWT Token Cache =====
let cachedSaToken: { token: string; exp: number } | null = null;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function getServiceAccountAccessToken(): Promise<string> {
  if (cachedSaToken && cachedSaToken.exp > Date.now() + 60_000) {
    return cachedSaToken.token;
  }

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawKey = process.env.GOOGLE_PRIVATE_KEY?.trim();
  if (!email || !rawKey) {
    throw new BackendSheetsError(
      'ยังไม่ได้ตั้งค่า GOOGLE_SERVICE_ACCOUNT_EMAIL หรือ GOOGLE_PRIVATE_KEY',
      503
    );
  }

  const privateKey = rawKey.replace(/\\n/g, '\n');
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );

  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new BackendSheetsError(
      `ไม่สามารถยืนยันตัวตน Service Account ได้ (${tokenRes.status}): ${errText.slice(0, 180)}`,
      502
    );
  }

  const data = (await tokenRes.json()) as { access_token: string; expires_in: number };
  cachedSaToken = {
    token: data.access_token,
    exp: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return data.access_token;
}

async function saFetch<T = any>(path: string, options?: RequestInit): Promise<T> {
  const token = await getServiceAccountAccessToken();
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${getSpreadsheetId()}`;
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });

  if (!res.ok) {
    let msg = `Google Sheets API error (${res.status})`;
    try {
      const errBody = (await res.json()) as any;
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore
    }
    throw new BackendSheetsError(msg, res.status);
  }

  return (await res.json()) as T;
}

// ===== Safe Google Apps Script Web App Proxy (SSRF-guarded) =====
function validateAppsScriptUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BackendSheetsError('ค่า GOOGLE_APPS_SCRIPT_URL ไม่ถูกต้อง', 503);
  }
  if (parsed.protocol !== 'https:') {
    throw new BackendSheetsError('GOOGLE_APPS_SCRIPT_URL ต้องใช้ HTTPS เท่านั้น', 503);
  }
  const allowedHosts = ['script.google.com', 'script.googleusercontent.com'];
  if (!allowedHosts.includes(parsed.hostname.toLowerCase())) {
    throw new BackendSheetsError(
      'GOOGLE_APPS_SCRIPT_URL ต้องเป็นโดเมนของ script.google.com เท่านั้น',
      503
    );
  }
  return parsed;
}

async function appsScriptCall<T = any>(action: string, payload: Record<string, any> = {}): Promise<T> {
  const rawUrl = process.env.GOOGLE_APPS_SCRIPT_URL?.trim();
  if (!rawUrl) {
    throw new BackendSheetsError('ยังไม่ได้ตั้งค่า GOOGLE_APPS_SCRIPT_URL', 503);
  }
  const url = validateAppsScriptUrl(rawUrl);
  const secret = process.env.GOOGLE_APPS_SCRIPT_SECRET?.trim() || '';

  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({
      action,
      secret,
      spreadsheetId: getSpreadsheetId(),
      ...payload,
    }),
  });

  if (!res.ok) {
    throw new BackendSheetsError(
      `Google Apps Script ตอบกลับข้อผิดพลาด (${res.status})`,
      502
    );
  }

  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new BackendSheetsError(
      'ไม่สามารถอ่านผลลัพธ์จาก Google Apps Script ได้ กรุณาตรวจสอบว่าได้ตั้งค่าการเข้าถึงเป็น "ทุกคน (Anyone)" แล้ว',
      502
    );
  }

  if (json?.ok === false) {
    throw new BackendSheetsError(json.error || 'เกิดข้อผิดพลาดจาก Google Apps Script', 400);
  }

  return json as T;
}

// ===== Shared Parsers =====
function quoteTab(tabName: string): string {
  return `'${tabName.replace(/'/g, "''")}'`;
}

function normalizeHeader(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

function matchTab(
  tabs: { sheetId: number; title: string }[],
  candidates: string[]
): string | null {
  for (const cand of candidates) {
    const found = tabs.find((t) => t.title.trim().toLowerCase() === cand.toLowerCase());
    if (found) return found.title;
  }
  return null;
}

function getColIndex(headers: string[], aliases: string[], fallbackIndex: number): number {
  const norm = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const idx = norm.indexOf(normalizeHeader(alias));
    if (idx >= 0) return idx;
  }
  return fallbackIndex;
}

function parseNumber(raw: any, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = String(raw ?? '').replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function parseCategory(raw: string): MaterialCategory {
  const val = String(raw || '').trim();
  if ((MATERIAL_CATEGORIES as string[]).includes(val)) return val as MaterialCategory;
  if (val.includes('วัคซีน')) return 'วัคซีน';
  if (val.includes('ยา') || val.includes('เวชภัณฑ์')) return 'ยา';
  if (val.includes('อุปกรณ์') || val.includes('เครื่องมือ')) return 'อุปกรณ์';
  if (val.includes('สำนักงาน') || val.includes('กระดาษ') || val.includes('ปากกา')) {
    return 'วัสดุสำนักงาน';
  }
  return 'อื่นๆ';
}

function parseRole(raw: string): UserRole {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'admin' || val === 'แอดมิน' || val === 'ผู้ดูแลระบบ') return 'admin';
  return 'user';
}

function parseAccountStatus(raw: string): UserAccountStatus {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'inactive' || val === 'ปิดใช้งาน' || val === 'ระงับ') return 'inactive';
  return 'active';
}

function parseDisbursementStatus(raw: string): DisbursementStatus {
  const val = String(raw || '').trim();
  if (val === 'อนุมัติแล้ว' || val === 'approved' || val === 'อนุมัติ') return 'อนุมัติแล้ว';
  if (val === 'ไม่อนุมัติ' || val === 'rejected' || val === 'ปฏิเสธ') return 'ไม่อนุมัติ';
  if (val === 'ยกเลิก' || val === 'cancelled' || val === 'canceled') return 'ยกเลิก';
  return 'รออนุมัติ';
}

export interface RawUserRow extends AppUser {
  storedPin: string;
}

export interface RawWorkspaceData {
  metadata: SheetMetadata;
  users: RawUserRow[];
  stock: StockItem[];
  disbursements: DisbursementRecord[];
  logs: ActivityLog[];
  syncedAt: string;
}

function parseUsers(rows: string[][]): RawUserRow[] {
  if (!rows || rows.length <= 1) return [];
  const header = rows[0] || [];
  const iFullName = getColIndex(header, ['ชื่อ-นามสกุล', 'ชื่อนามสกุล', 'fullname', 'name', 'ชื่อ'], 0);
  const iNickname = getColIndex(header, ['ชื่อเล่น', 'nickname'], 1);
  const iPhone = getColIndex(header, ['เบอร์โทร', 'โทรศัพท์', 'phone', 'tel'], 2);
  const iUsername = getColIndex(header, ['user', 'username', 'ชื่อผู้ใช้'], 3);
  const iPin = getColIndex(header, ['pin', 'รหัสผ่าน', 'password', 'pin4หลัก'], 4);
  const iRole = getColIndex(header, ['สิทธิ์', 'role', 'level', 'ระดับ'], 5);
  const iReg = getColIndex(header, ['วันที่สมัคร', 'registeredat', 'date', 'วันที่'], 6);
  const iStatus = getColIndex(header, ['สถานะ', 'status'], 7);

  const users: RawUserRow[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const username = String(row[iUsername] ?? '').trim();
    const fullName = String(row[iFullName] ?? '').trim();
    if (!username && !fullName) continue;

    const rawPin = String(row[iPin] ?? '').replace(/^'/, '').trim();
    users.push({
      rowIndex: r + 1,
      fullName: fullName || username,
      nickname: String(row[iNickname] ?? '').trim(),
      phone: String(row[iPhone] ?? '').replace(/^'/, '').trim(),
      username,
      pin: '', // Never expose stored PIN to API clients
      storedPin: rawPin,
      role: parseRole(String(row[iRole] ?? 'user')),
      registeredAt: String(row[iReg] ?? '').trim(),
      status: parseAccountStatus(String(row[iStatus] ?? 'active')),
    });
  }
  return users;
}

function parseDisbursements(rows: string[][]): DisbursementRecord[] {
  if (!rows || rows.length <= 1) return [];
  const header = rows[0] || [];
  const iReqId = getColIndex(header, ['รหัสคำขอ', 'requestid', 'id'], 0);
  const iDate = getColIndex(header, ['วันที่ขอ', 'วันที่', 'requestdate', 'date'], 1);
  const iTime = getColIndex(header, ['เวลา', 'requesttime', 'time'], 2);
  const iCode = getColIndex(header, ['รหัสวัสดุ', 'itemcode', 'code'], 3);
  const iName = getColIndex(header, ['ชื่อวัสดุ', 'รายการ', 'itemname'], 4);
  const iCat = getColIndex(header, ['หมวดหมู่', 'category'], 5);
  const iQty = getColIndex(header, ['จำนวนที่ขอ', 'จำนวน', 'qty', 'quantity'], 6);
  const iUnit = getColIndex(header, ['หน่วยนับ', 'หน่วย', 'unit'], 7);
  const iReqName = getColIndex(header, ['ผู้ขอเบิก', 'ผู้เบิก', 'requestername'], 8);
  const iReqUser = getColIndex(header, ['ชื่อผู้ใช้ผู้ขอ', 'requesterusername', 'user'], 9);
  const iPurpose = getColIndex(header, ['วัตถุประสงค์', 'เหตุผล', 'purpose'], 10);
  const iStatus = getColIndex(header, ['สถานะ', 'status'], 11);
  const iApprover = getColIndex(header, ['ผู้อนุมัติ', 'approver'], 12);
  const iActionDate = getColIndex(header, ['วันที่ดำเนินการ', 'actiondate'], 13);
  const iNote = getColIndex(header, ['หมายเหตุผู้อนุมัติ', 'หมายเหตุ', 'note'], 14);

  const list: DisbursementRecord[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const itemName = String(row[iName] ?? '').trim();
    const requestId = String(row[iReqId] ?? '').trim();
    if (!itemName && !requestId) continue;

    list.push({
      rowIndex: r + 1,
      requestId: requestId || `REQ-${r}`,
      requestDate: String(row[iDate] ?? '').trim(),
      requestTime: String(row[iTime] ?? '').trim(),
      itemCode: String(row[iCode] ?? '').trim(),
      itemName,
      category: parseCategory(String(row[iCat] ?? '')),
      quantity: Math.max(0, parseNumber(row[iQty], 0)),
      unit: String(row[iUnit] ?? '').trim() || 'ชิ้น',
      requesterName: String(row[iReqName] ?? '').trim(),
      requesterUsername: String(row[iReqUser] ?? '').trim(),
      purpose: String(row[iPurpose] ?? '').trim(),
      status: parseDisbursementStatus(String(row[iStatus] ?? 'รออนุมัติ')),
      approverName: String(row[iApprover] ?? '').trim(),
      actionDate: String(row[iActionDate] ?? '').trim(),
      approverNote: String(row[iNote] ?? '').trim(),
    });
  }
  return list;
}

function parseStock(rows: string[][], disbursements: DisbursementRecord[]): StockItem[] {
  if (!rows || rows.length <= 1) return [];
  const header = rows[0] || [];
  const iDate = getColIndex(header, ['วันที่', 'date'], 0);
  const iTime = getColIndex(header, ['เวลา', 'time'], 1);
  const iName = getColIndex(header, ['ชื่อวัสดุ', 'รายการวัสดุ', 'รายการ', 'name', 'material'], 2);
  const iQty = getColIndex(header, ['จำนวน', 'คงเหลือ', 'จำนวนคงเหลือ', 'qty', 'quantity'], 3);
  const iAddedBy = getColIndex(header, ['ผู้เพิ่ม', 'addedby', 'admin'], 4);
  const iCategory = getColIndex(header, ['หมวดหมู่', 'ประเภท', 'category'], 5);
  const iUnit = getColIndex(header, ['หน่วยนับ', 'หน่วย', 'unit'], 6);
  const iInit = getColIndex(header, ['จำนวนตั้งต้น', 'จำนวนเริ่มต้น', 'จำนวนแรกเข้า', 'initialquantity', 'initial'], 7);
  const iExpiry = getColIndex(header, ['วันหมดอายุ', 'expirydate', 'exp'], 8);
  const iLocation = getColIndex(header, ['จุดจัดเก็บ', 'ที่เก็บ', 'location'], 9);
  const iNote = getColIndex(header, ['หมายเหตุ', 'note', 'remark'], 10);
  const iCode = getColIndex(header, ['รหัสวัสดุ', 'รหัส', 'code', 'id'], 11);

  const outByCode = new Map<string, number>();
  const outByName = new Map<string, number>();
  for (const d of disbursements) {
    if (d.status !== 'อนุมัติแล้ว') continue;
    if (d.itemCode) {
      outByCode.set(
        d.itemCode.toLowerCase(),
        (outByCode.get(d.itemCode.toLowerCase()) || 0) + d.quantity
      );
    }
    if (d.itemName) {
      outByName.set(
        d.itemName.toLowerCase(),
        (outByName.get(d.itemName.toLowerCase()) || 0) + d.quantity
      );
    }
  }

  const items: StockItem[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const name = String(row[iName] ?? '').trim();
    if (!name) continue;
    const qty = Math.max(0, parseNumber(row[iQty], 0));
    const code = String(row[iCode] ?? '').trim();
    const rawInit = String(row[iInit] ?? '').trim();
    const disbursedSoFar =
      (code ? outByCode.get(code.toLowerCase()) : undefined) ??
      outByName.get(name.toLowerCase()) ??
      0;

    let initialQuantity = rawInit ? parseNumber(rawInit, 0) : qty + disbursedSoFar;
    if (initialQuantity < qty) initialQuantity = qty;

    items.push({
      rowIndex: r + 1,
      date: String(row[iDate] ?? '').trim(),
      time: String(row[iTime] ?? '').trim(),
      name,
      quantity: qty,
      addedBy: String(row[iAddedBy] ?? '').trim(),
      category: parseCategory(String(row[iCategory] ?? '')),
      unit: String(row[iUnit] ?? '').trim() || 'ชิ้น',
      initialQuantity,
      expiryDate: String(row[iExpiry] ?? '').trim(),
      location: String(row[iLocation] ?? '').trim(),
      note: String(row[iNote] ?? '').trim(),
      code: code || `MAT-${String(r).padStart(4, '0')}`,
    });
  }
  return items;
}

function parseLogs(rows: string[][]): ActivityLog[] {
  if (!rows || rows.length <= 1) return [];
  const logs: ActivityLog[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    if (!row.some((c) => String(c || '').trim())) continue;
    logs.push({
      rowIndex: r + 1,
      date: String(row[0] ?? '').trim(),
      time: String(row[1] ?? '').trim(),
      actor: String(row[2] ?? '').trim(),
      action: String(row[3] ?? '').trim(),
      target: String(row[4] ?? '').trim(),
      details: String(row[5] ?? '').trim(),
    });
  }
  return logs.reverse();
}

// ===== Unified CRUD Operations =====
export async function fetchRawWorkspace(): Promise<RawWorkspaceData> {
  const mode = getBackendMode();
  if (mode === 'unconfigured') {
    throw new BackendSheetsError(
      'ยังไม่ได้เชื่อมต่อฐานข้อมูล Google Sheets บนเซิร์ฟเวอร์ (กรุณาตั้งค่า GOOGLE_APPS_SCRIPT_URL หรือ Service Account ใน Environment Variables)',
      503
    );
  }

  let title = 'Disbursement';
  let tabs: { sheetId: number; title: string }[] = [];
  let userRows: string[][] = [];
  let stockRows: string[][] = [];
  let disbursementRows: string[][] = [];
  let logRows: string[][] = [];

  if (mode === 'apps_script') {
    const res = await appsScriptCall<any>('readAll');
    title = res.title || 'Disbursement';
    tabs = (res.tabs || []).map((t: any, idx: number) => ({
      sheetId: typeof t.sheetId === 'number' ? t.sheetId : idx,
      title: String(t.title || t),
    }));
    const data = res.data || {};
    const resolvedPreview = {
      user: matchTab(tabs, ['user', 'users', 'ผู้ใช้งาน', 'ผู้ใช้']),
      stock: matchTab(tabs, ['stock', 'stocks', 'คลังวัสดุ', 'วัสดุ']),
      disbursement: matchTab(tabs, ['disbursement', 'disbursements', 'เบิกจ่าย', 'การเบิก']),
      logs: matchTab(tabs, ['logs', 'log', 'history', 'ประวัติ']),
    };
    userRows = resolvedPreview.user ? data[resolvedPreview.user] || [] : [];
    stockRows = resolvedPreview.stock ? data[resolvedPreview.stock] || [] : [];
    disbursementRows = resolvedPreview.disbursement
      ? data[resolvedPreview.disbursement] || []
      : [];
    logRows = resolvedPreview.logs ? data[resolvedPreview.logs] || [] : [];
  } else {
    const metaData = await saFetch<any>(
      '?fields=properties.title,sheets.properties(sheetId,title)'
    );
    title = metaData.properties?.title || 'Disbursement';
    tabs = (metaData.sheets || []).map((s: any) => ({
      sheetId: s.properties.sheetId as number,
      title: s.properties.title as string,
    }));

    const resolvedPreview = {
      user: matchTab(tabs, ['user', 'users', 'ผู้ใช้งาน', 'ผู้ใช้']),
      stock: matchTab(tabs, ['stock', 'stocks', 'คลังวัสดุ', 'วัสดุ']),
      disbursement: matchTab(tabs, ['disbursement', 'disbursements', 'เบิกจ่าย', 'การเบิก']),
      logs: matchTab(tabs, ['logs', 'log', 'history', 'ประวัติ']),
    };

    const ranges: { key: 'user' | 'stock' | 'disbursement' | 'logs'; range: string }[] = [];
    if (resolvedPreview.user) ranges.push({ key: 'user', range: `${quoteTab(resolvedPreview.user)}!A1:J1000` });
    if (resolvedPreview.stock) ranges.push({ key: 'stock', range: `${quoteTab(resolvedPreview.stock)}!A1:P2000` });
    if (resolvedPreview.disbursement) {
      ranges.push({
        key: 'disbursement',
        range: `${quoteTab(resolvedPreview.disbursement)}!A1:P3000`,
      });
    }
    if (resolvedPreview.logs) ranges.push({ key: 'logs', range: `${quoteTab(resolvedPreview.logs)}!A1:H2000` });

    if (ranges.length > 0) {
      const q = ranges.map((r) => `ranges=${encodeURIComponent(r.range)}`).join('&');
      const batch = await saFetch<any>(`/values:batchGet?${q}`);
      const valueRanges = batch.valueRanges || [];
      ranges.forEach((entry, idx) => {
        const vals: string[][] = valueRanges[idx]?.values || [];
        if (entry.key === 'user') userRows = vals;
        if (entry.key === 'stock') stockRows = vals;
        if (entry.key === 'disbursement') disbursementRows = vals;
        if (entry.key === 'logs') logRows = vals;
      });
    }
  }

  const resolvedTabs: SheetMetadata['resolvedTabs'] = {
    user: matchTab(tabs, ['user', 'users', 'ผู้ใช้งาน', 'ผู้ใช้']),
    stock: matchTab(tabs, ['stock', 'stocks', 'คลังวัสดุ', 'วัสดุ']),
    disbursement: matchTab(tabs, ['disbursement', 'disbursements', 'เบิกจ่าย', 'การเบิก']),
    logs: matchTab(tabs, ['logs', 'log', 'history', 'ประวัติ']),
  };

  const metadata: SheetMetadata = {
    spreadsheetId: getSpreadsheetId(),
    title,
    tabs,
    resolvedTabs,
  };

  const users = parseUsers(userRows);
  const disbursements = parseDisbursements(disbursementRows);
  const stock = parseStock(stockRows, disbursements);
  const logs = parseLogs(logRows);

  return {
    metadata,
    users,
    stock,
    disbursements,
    logs,
    syncedAt: `${getNowDate()} ${getNowTime()}`,
  };
}

export async function ensureRequiredTabsServer(): Promise<void> {
  const mode = getBackendMode();
  if (mode === 'unconfigured') {
    throw new BackendSheetsError('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Google Sheets', 503);
  }

  if (mode === 'apps_script') {
    await appsScriptCall('initTabs', {
      tabs: [
        { title: 'user', headers: USER_HEADERS },
        { title: 'stock', headers: STOCK_HEADERS },
        { title: 'disbursement', headers: DISBURSEMENT_HEADERS },
        { title: 'logs', headers: LOG_HEADERS },
      ],
    });
    return;
  }

  const raw = await fetchRawWorkspace();
  const required: { key: keyof SheetMetadata['resolvedTabs']; title: string; headers: string[] }[] = [
    { key: 'user', title: 'user', headers: USER_HEADERS },
    { key: 'stock', title: 'stock', headers: STOCK_HEADERS },
    { key: 'disbursement', title: 'disbursement', headers: DISBURSEMENT_HEADERS },
    { key: 'logs', title: 'logs', headers: LOG_HEADERS },
  ];

  const addRequests = required
    .filter((r) => !raw.metadata.resolvedTabs[r.key])
    .map((r) => ({ addSheet: { properties: { title: r.title } } }));

  if (addRequests.length > 0) {
    await saFetch(':batchUpdate', {
      method: 'POST',
      body: JSON.stringify({ requests: addRequests }),
    });
  }

  const refreshed = await fetchRawWorkspace();
  for (const r of required) {
    const tabName = refreshed.metadata.resolvedTabs[r.key];
    if (!tabName) continue;
    const check = await saFetch<any>(
      `/values/${encodeURIComponent(`${quoteTab(tabName)}!A1:P1`)}`
    );
    const firstRow = check?.values?.[0] || [];
    if (firstRow.length === 0 || firstRow.every((c: any) => !String(c || '').trim())) {
      await saFetch(
        `/values/${encodeURIComponent(`${quoteTab(tabName)}!A1`)}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [r.headers] }),
        }
      );
    }
  }
}

function sanitizeSheetValue(val: string | number): string | number {
  if (typeof val !== 'string') return val;
  if (/^[=+\-@]/.test(val)) {
    return `'${val}`;
  }
  return val;
}

export async function appendRowsServer(tabName: string, rows: (string | number)[][]) {
  const safeRows = rows.map((row) => row.map(sanitizeSheetValue));
  const mode = getBackendMode();
  if (mode === 'apps_script') {
    await appsScriptCall('appendRows', { sheetName: tabName, rows: safeRows });
    return;
  }
  await saFetch(
    `/values/${encodeURIComponent(`${quoteTab(tabName)}!A1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      body: JSON.stringify({ values: safeRows }),
    }
  );
}

export async function updateRowServer(
  tabName: string,
  rowIndex: number,
  endColLetter: string,
  values: (string | number)[]
) {
  const safeValues = values.map(sanitizeSheetValue);
  const mode = getBackendMode();
  if (mode === 'apps_script') {
    await appsScriptCall('updateRow', { sheetName: tabName, rowIndex, values: safeValues });
    return;
  }
  await saFetch(
    `/values/${encodeURIComponent(`${quoteTab(tabName)}!A${rowIndex}:${endColLetter}${rowIndex}`)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [safeValues] }),
    }
  );
}

export async function deleteRowServer(
  metadata: SheetMetadata,
  tabName: string,
  rowIndex: number
) {
  const mode = getBackendMode();
  if (mode === 'apps_script') {
    await appsScriptCall('deleteRow', { sheetName: tabName, rowIndex });
    return;
  }
  const tab = metadata.tabs.find((t) => t.title === tabName);
  if (!tab) throw new BackendSheetsError(`ไม่พบแผ่นงาน ${tabName}`, 404);
  await saFetch(':batchUpdate', {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: tab.sheetId,
              dimension: 'ROWS',
              startIndex: rowIndex - 1,
              endIndex: rowIndex,
            },
          },
        },
      ],
    }),
  });
}

export async function appendLogServer(
  metadata: SheetMetadata,
  actor: string,
  action: string,
  target: string,
  details: string
) {
  const tab = metadata.resolvedTabs.logs;
  if (!tab) return;
  try {
    await appendRowsServer(tab, [[getNowDate(), getNowTime(), actor, action, target, details]]);
  } catch {
    // Audit log write failure is non-fatal
  }
}
