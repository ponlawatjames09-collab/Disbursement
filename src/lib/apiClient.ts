import type {
  AppUser,
  MaterialCategory,
  UserAccountStatus,
  UserRole,
  WorkspaceSnapshot,
} from '../types';

export interface AuthBootstrapStatus {
  configured: boolean;
  mode: 'service_account' | 'apps_script' | 'unconfigured';
  spreadsheetId: string;
  sheetTitle: string;
  hasUsers: boolean;
  hasAdmin: boolean;
  missingTabs: string[];
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Bearer session token is kept strictly in memory (never localStorage/sessionStorage).
let sessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  sessionToken = token;
}

export function getSessionToken(): string | null {
  return sessionToken;
}

async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // ignore non-JSON body
  }

  if (!res.ok) {
    throw new ApiError(
      data?.error || `เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์ (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export async function fetchAuthStatus(): Promise<AuthBootstrapStatus> {
  return apiFetch<AuthBootstrapStatus>('/auth/status');
}

export async function initSheetTabs(): Promise<void> {
  await apiFetch('/sheets/init', { method: 'POST' });
}

export async function loginWithPin(
  username: string,
  pin: string
): Promise<{ token: string; user: AppUser }> {
  const data = await apiFetch<{ token: string; user: AppUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, pin }),
  });
  setSessionToken(data.token);
  return data;
}

export async function registerAccount(payload: {
  fullName: string;
  nickname: string;
  phone: string;
  username: string;
  pin: string;
  role: UserRole;
}): Promise<{ token: string; user: AppUser }> {
  const data = await apiFetch<{ token: string; user: AppUser }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setSessionToken(data.token);
  return data;
}

export async function fetchWorkspace(): Promise<{
  currentUser: AppUser;
  snapshot: WorkspaceSnapshot;
}> {
  return apiFetch('/workspace');
}

export async function createStockApi(item: {
  name: string;
  quantity: number;
  category: MaterialCategory;
  unit: string;
  expiryDate: string;
  location: string;
  note: string;
}): Promise<void> {
  await apiFetch('/stock', {
    method: 'POST',
    body: JSON.stringify(item),
  });
}

export async function updateStockApi(
  rowIndex: number,
  payload: {
    name: string;
    quantity: number;
    initialQuantity: number;
    category: MaterialCategory;
    unit: string;
    expiryDate: string;
    location: string;
    note: string;
    actionLabel?: string;
    detail?: string;
  }
): Promise<void> {
  await apiFetch(`/stock/${rowIndex}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteStockApi(rowIndex: number): Promise<void> {
  await apiFetch(`/stock/${rowIndex}`, { method: 'DELETE' });
}

export async function submitDisbursementsApi(payload: {
  purpose: string;
  items: { itemCode: string; itemName: string; quantity: number }[];
}): Promise<{ requestId: string }> {
  return apiFetch('/disbursements', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function approveDisbursementApi(rowIndex: number, note: string): Promise<void> {
  await apiFetch(`/disbursements/${rowIndex}/approve`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
}

export async function rejectDisbursementApi(rowIndex: number, note: string): Promise<void> {
  await apiFetch(`/disbursements/${rowIndex}/reject`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
}

export async function cancelDisbursementApi(rowIndex: number): Promise<void> {
  await apiFetch(`/disbursements/${rowIndex}/cancel`, { method: 'POST' });
}

export async function updateUserApi(
  rowIndex: number,
  payload: {
    role?: UserRole;
    status?: UserAccountStatus;
    pin?: string;
    detail?: string;
  }
): Promise<void> {
  await apiFetch(`/users/${rowIndex}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteUserApi(rowIndex: number): Promise<void> {
  await apiFetch(`/users/${rowIndex}`, { method: 'DELETE' });
}
