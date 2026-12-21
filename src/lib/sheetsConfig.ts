import { MaterialCategory, StockItem } from '../types';

export const SPREADSHEET_ID = '1ApwdHGfQmwJ9hDrD9Pw7oY0dBRc-kRRMcx31gdKn9N8';
export const SPREADSHEET_URL = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit?usp=drivesdk`;

export const OFFICE_NAME = 'สำนักงานปศุสัตว์อำเภอบ้านโฮ่ง';
export const OFFICE_SUBTITLE = 'ระบบจัดการคลังและเบิกจ่ายวัสดุ อุปกรณ์ ยา และวัคซีน';
export const OFFICE_LOGO_PATH = '/assets/aistudio/FB_IMG_1797865665146_e9edbf73.jpg';

export const MATERIAL_CATEGORIES: MaterialCategory[] = [
  'วัสดุสำนักงาน',
  'อุปกรณ์',
  'ยา',
  'วัคซีน',
  'อื่นๆ',
];

export const COMMON_UNITS = [
  'ชิ้น',
  'กล่อง',
  'ขวด',
  'โดส',
  'หลอด',
  'ชุด',
  'แพ็ค',
  'รีม',
  'อัน',
  'กระปุก',
  'ซอง',
  'ลัง',
  'ลิตร',
  'มิลลิลิตร',
  'เล่ม',
  'แท่ง',
];

export const LOW_STOCK_RATIO_THRESHOLD = 0.2; // < 20% triggers blinking red alert
export const EXPIRY_WARNING_DAYS = 30;

export function getNowDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getNowTime(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatThaiDate(dateStr: string): string {
  if (!dateStr) return '-';
  const trimmed = dateStr.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const monthIdx = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    const thaiMonths = [
      'ม.ค.',
      'ก.พ.',
      'มี.ค.',
      'เม.ย.',
      'พ.ค.',
      'มิ.ย.',
      'ก.ค.',
      'ส.ค.',
      'ก.ย.',
      'ต.ค.',
      'พ.ย.',
      'ธ.ค.',
    ];
    const buddhistYear = year < 2400 ? year + 543 : year;
    return `${day} ${thaiMonths[monthIdx] || ''} ${buddhistYear}`;
  }
  return trimmed;
}

export function formatThaiDateLong(dateStr: string): string {
  if (!dateStr) return '-';
  const isoMatch = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const monthIdx = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    const thaiMonths = [
      'มกราคม',
      'กุมภาพันธ์',
      'มีนาคม',
      'เมษายน',
      'พฤษภาคม',
      'มิถุนายน',
      'กรกฎาคม',
      'สิงหาคม',
      'กันยายน',
      'ตุลาคม',
      'พฤศจิกายน',
      'ธันวาคม',
    ];
    const buddhistYear = year < 2400 ? year + 543 : year;
    return `${day} ${thaiMonths[monthIdx] || ''} พ.ศ. ${buddhistYear}`;
  }
  return dateStr;
}

export function getStockRatio(item: StockItem): number {
  const base = item.initialQuantity > 0 ? item.initialQuantity : item.quantity;
  if (base <= 0) return 0;
  return Math.max(0, Math.min(1, item.quantity / base));
}

export function getStockPercent(item: StockItem): number {
  return Math.round(getStockRatio(item) * 100);
}

export function isLowStock(item: StockItem): boolean {
  if (item.quantity <= 0) return true;
  if (item.initialQuantity <= 0) return false;
  return item.quantity / item.initialQuantity < LOW_STOCK_RATIO_THRESHOLD;
}

export function isOutOfStock(item: StockItem): boolean {
  return item.quantity <= 0;
}

export function getExpiryStatus(
  expiryDate: string
): 'none' | 'expired' | 'soon' | 'ok' {
  if (!expiryDate || !expiryDate.trim()) return 'none';
  const parsed = new Date(`${expiryDate.trim()}T23:59:59`);
  if (Number.isNaN(parsed.getTime())) return 'none';
  const now = new Date();
  const diffDays = Math.ceil((parsed.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'expired';
  if (diffDays <= EXPIRY_WARNING_DAYS) return 'soon';
  return 'ok';
}

export function getDaysUntilExpiry(expiryDate: string): number | null {
  if (!expiryDate || !expiryDate.trim()) return null;
  const parsed = new Date(`${expiryDate.trim()}T23:59:59`);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.ceil((parsed.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export function generateItemCode(category: MaterialCategory, existingCount: number): string {
  const prefixMap: Record<MaterialCategory, string> = {
    'วัสดุสำนักงาน': 'OFF',
    'อุปกรณ์': 'EQP',
    'ยา': 'MED',
    'วัคซีน': 'VAC',
    'อื่นๆ': 'OTH',
  };
  const prefix = prefixMap[category] || 'MAT';
  const num = String(existingCount + 1).padStart(4, '0');
  return `${prefix}-${num}`;
}

export function generateRequestId(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `REQ-${yy}${mm}${dd}-${rand}`;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes('"') || str.includes(',') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
      '\r\n'
    );
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
