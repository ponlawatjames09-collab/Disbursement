export type UserRole = 'admin' | 'user';
export type UserAccountStatus = 'active' | 'inactive';

export type MaterialCategory =
  | 'วัสดุสำนักงาน'
  | 'อุปกรณ์'
  | 'ยา'
  | 'วัคซีน'
  | 'อื่นๆ';

export type DisbursementStatus =
  | 'รออนุมัติ'
  | 'อนุมัติแล้ว'
  | 'ไม่อนุมัติ'
  | 'ยกเลิก';

export interface AppUser {
  rowIndex: number; // 1-indexed row in Google Sheets (row 1 = header)
  fullName: string; // ชื่อ-นามสกุล
  nickname: string; // ชื่อเล่น
  phone: string; // เบอร์โทร
  username: string; // user
  pin: string; // pin (4 digits)
  role: UserRole; // สิทธิ์ (admin | user)
  registeredAt: string; // วันที่สมัคร
  status: UserAccountStatus; // สถานะ
}

export interface StockItem {
  rowIndex: number; // 1-indexed row in Google Sheets
  date: string; // วันที่
  time: string; // เวลา
  name: string; // ชื่อวัสดุ
  quantity: number; // จำนวนคงเหลือ
  addedBy: string; // ผู้เพิ่ม (auto admin name)
  category: MaterialCategory; // หมวดหมู่
  unit: string; // หน่วยนับ
  initialQuantity: number; // จำนวนตั้งต้น (used for <20% alert calculation)
  expiryDate: string; // วันหมดอายุ (YYYY-MM-DD optional, important for ยา/วัคซีน)
  location: string; // จุดจัดเก็บ
  note: string; // หมายเหตุ
  code: string; // รหัสวัสดุ
}

export interface DisbursementRecord {
  rowIndex: number; // 1-indexed row in Google Sheets
  requestId: string; // รหัสคำขอ
  requestDate: string; // วันที่ขอ
  requestTime: string; // เวลา
  itemCode: string; // รหัสวัสดุ
  itemName: string; // ชื่อวัสดุ
  category: MaterialCategory; // หมวดหมู่
  quantity: number; // จำนวนที่ขอ
  unit: string; // หน่วยนับ
  requesterName: string; // ผู้ขอเบิก (ชื่อ-นามสกุล)
  requesterUsername: string; // ชื่อผู้ใช้ผู้ขอ
  purpose: string; // วัตถุประสงค์ / สถานที่ใช้งาน
  status: DisbursementStatus; // สถานะ
  approverName: string; // ผู้อนุมัติ
  actionDate: string; // วันที่ดำเนินการ
  approverNote: string; // หมายเหตุผู้อนุมัติ
  stockRowHint?: number; // optional row match reference
}

export interface ActivityLog {
  rowIndex: number;
  date: string;
  time: string;
  actor: string;
  action: string;
  target: string;
  details: string;
}

export interface SheetMetadata {
  spreadsheetId: string;
  title: string;
  tabs: {
    sheetId: number;
    title: string;
  }[];
  resolvedTabs: {
    user: string | null;
    stock: string | null;
    disbursement: string | null;
    logs: string | null;
  };
}

export interface WorkspaceSnapshot {
  metadata: SheetMetadata;
  users: AppUser[];
  stock: StockItem[];
  disbursements: DisbursementRecord[];
  logs: ActivityLog[];
  syncedAt: string;
}

export interface CartItem {
  stockItem: StockItem;
  quantity: number;
}

export type ActiveTab =
  | 'dashboard'
  | 'stock'
  | 'disburse'
  | 'approvals'
  | 'my-requests'
  | 'users'
  | 'logs';

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger' | 'warning';
  onConfirm: () => Promise<void> | void;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
