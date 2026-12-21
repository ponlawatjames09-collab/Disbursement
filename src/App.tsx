/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ClipboardList,
  ExternalLink,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  ScrollText,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { DashboardView } from './components/DashboardView';
import { DisbursementHistoryView } from './components/DisbursementHistoryView';
import { DisburseView } from './components/DisburseView';
import { LogsView } from './components/LogsView';
import { OfficeLogo } from './components/OfficeLogo';
import { PinAuthScreen } from './components/PinAuthScreen';
import { RequisitionSlipModal } from './components/RequisitionSlipModal';
import { StockView } from './components/StockView';
import { ToastContainer } from './components/ToastContainer';
import { UsersView } from './components/UsersView';
import {
  ApiError,
  approveDisbursementApi,
  AuthBootstrapStatus,
  cancelDisbursementApi,
  createStockApi,
  deleteStockApi,
  deleteUserApi,
  fetchAuthStatus,
  fetchWorkspace,
  initSheetTabs,
  loginWithPin,
  registerAccount,
  rejectDisbursementApi,
  setSessionToken,
  submitDisbursementsApi,
  updateStockApi,
  updateUserApi,
} from './lib/apiClient';
import {
  isLowStock,
  OFFICE_NAME,
  SPREADSHEET_URL,
} from './lib/sheetsConfig';
import {
  ActiveTab,
  AppUser,
  ConfirmDialogState,
  DisbursementRecord,
  StockItem,
  ToastMessage,
  UserRole,
  WorkspaceSnapshot,
} from './types';

export default function App() {
  // Bootstrap connection status (no Google Mail login required!)
  const [authStatus, setAuthStatus] = useState<AuthBootstrapStatus | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
  const [authScreenError, setAuthScreenError] = useState<string | null>(null);

  // Logged-in app user (in memory Bearer token)
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // UI Navigation & Overlays
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [stockExternalAction, setStockExternalAction] = useState<
    { type: 'add' } | { type: 'restock'; item: StockItem } | null
  >(null);
  const [slipRecords, setSlipRecords] = useState<DisbursementRecord[] | null>(null);

  // Confirm Dialog & Toasts
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    setAuthScreenError(null);
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      setAuthScreenError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถตรวจสอบการเชื่อมต่อฐานข้อมูล Google Sheets ได้'
      );
    } finally {
      setIsLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleLogout = useCallback(() => {
    setSessionToken(null);
    setCurrentUser(null);
    setSnapshot(null);
    setDataError(null);
    loadStatus();
  }, [loadStatus]);

  const handleApiError = useCallback(
    (err: unknown, fallback = 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์') => {
      const msg = err instanceof Error ? err.message : fallback;
      if (err instanceof ApiError && err.status === 401) {
        addToast('error', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
        handleLogout();
      } else {
        setDataError(msg);
        addToast('error', msg);
      }
    },
    [addToast, handleLogout]
  );

  const syncWorkspace = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoadingData(true);
      setDataError(null);
      try {
        const res = await fetchWorkspace();
        setCurrentUser(res.currentUser);
        setSnapshot(res.snapshot);
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingData(false);
      }
    },
    [handleApiError]
  );

  const runConfirmedAction = useCallback(
    (config: Omit<ConfirmDialogState, 'open'>) => {
      setConfirmDialog({
        ...config,
        open: true,
        onConfirm: async () => {
          setIsMutating(true);
          try {
            await config.onConfirm();
            setConfirmDialog(null);
          } catch (err) {
            handleApiError(err);
          } finally {
            setIsMutating(false);
          }
        },
      });
    },
    [handleApiError]
  );

  // ===== Sheet Initialization =====
  const handleInitializeSheets = () => {
    runConfirmedAction({
      title: 'สร้างโครงสร้างแผ่นงานอัตโนมัติ',
      description:
        'ระบบจะตรวจสอบและเพิ่มแผ่นงานที่ขาดหายพร้อมหัวตารางมาตรฐานลงในไฟล์ Google Sheets (Disbursement)',
      details: [
        'user: ชื่อ-นามสกุล, ชื่อเล่น, เบอร์โทร, user, pin, สิทธิ์, วันที่สมัคร, สถานะ',
        'stock: วันที่, เวลา, ชื่อวัสดุ, จำนวน, ผู้เพิ่ม, หมวดหมู่, หน่วยนับ, จำนวนตั้งต้น, ...',
        'disbursement: บันทึกคำขอเบิกและการอนุมัติ',
        'logs: ประวัติการใช้งานระบบ',
      ],
      confirmLabel: 'สร้างแผ่นงานและหัวตาราง',
      onConfirm: async () => {
        await initSheetTabs();
        await loadStatus();
        addToast('success', 'เตรียมโครงสร้างแผ่นงานใน Google Sheets เรียบร้อยแล้ว');
      },
    });
  };

  // ===== Direct PIN Login & Registration =====
  const handleLoginSubmit = async (username: string, pin: string) => {
    setIsSubmittingAuth(true);
    try {
      const res = await loginWithPin(username, pin);
      setCurrentUser(res.user);
      setActiveTab('dashboard');
      addToast('success', `ยินดีต้อนรับ ${res.user.fullName}`);
      await syncWorkspace();
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleRegisterRequest = (payload: {
    fullName: string;
    nickname: string;
    phone: string;
    username: string;
    pin: string;
    role: UserRole;
  }) => {
    runConfirmedAction({
      title: 'ยืนยันการสมัครสมาชิก',
      description:
        'ข้อมูลจะถูกบันทึกลงในแผ่นงาน user ของ Google Sheets เพื่อใช้เข้าสู่ระบบด้วยชื่อผู้ใช้และรหัส PIN',
      details: [
        `ชื่อ-นามสกุล: ${payload.fullName} (${payload.nickname})`,
        `เบอร์โทรศัพท์: ${payload.phone}`,
        `ชื่อผู้ใช้ (user): ${payload.username}`,
        `ระดับสิทธิ์: ${payload.role === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'ผู้ใช้งานทั่วไป (User)'}`,
      ],
      confirmLabel: 'ยืนยันบันทึกข้อมูล',
      onConfirm: async () => {
        setIsSubmittingAuth(true);
        try {
          const res = await registerAccount(payload);
          setCurrentUser(res.user);
          setActiveTab('dashboard');
          addToast('success', 'สมัครสมาชิกและเข้าสู่ระบบเรียบร้อยแล้ว');
          await syncWorkspace();
        } finally {
          setIsSubmittingAuth(false);
        }
      },
    });
  };

  // ===== Stock CRUD (Admin only) =====
  const handleAddStock = (item: Omit<StockItem, 'rowIndex'>) => {
    runConfirmedAction({
      title: 'ยืนยันเพิ่มรายการวัสดุเข้าคลัง',
      description: 'ระบบจะเพิ่มแถวข้อมูลใหม่ลงในแผ่นงาน stock ของ Google Sheets',
      details: [
        `ชื่อวัสดุ: ${item.name} (${item.category})`,
        `จำนวนที่เพิ่ม: ${item.quantity.toLocaleString('th-TH')} ${item.unit}`,
        `ผู้เพิ่ม (อัตโนมัติ): ${currentUser?.fullName || item.addedBy}`,
      ],
      confirmLabel: 'บันทึกเข้าคลัง',
      onConfirm: async () => {
        await createStockApi({
          name: item.name,
          quantity: item.quantity,
          category: item.category,
          unit: item.unit,
          expiryDate: item.expiryDate,
          location: item.location,
          note: item.note,
        });
        await syncWorkspace();
        addToast('success', `เพิ่ม "${item.name}" ลงคลังวัสดุเรียบร้อยแล้ว`);
      },
    });
  };

  const handleUpdateStock = (
    item: StockItem,
    actionLabel = 'แก้ไขรายการวัสดุ',
    detail?: string
  ) => {
    runConfirmedAction({
      title: actionLabel === 'เติมสต็อกเข้าคลัง' ? 'ยืนยันเติมสต็อกเข้าคลัง' : 'ยืนยันแก้ไขข้อมูลวัสดุ',
      description: `ระบบจะอัปเดตแถวที่ ${item.rowIndex} ในแผ่นงาน stock ของ Google Sheets`,
      details: [
        `รายการ: ${item.name} (${item.code})`,
        `คงเหลือใหม่: ${item.quantity.toLocaleString('th-TH')} ${item.unit}`,
        `จำนวนตั้งต้น (ฐานคิด 20%): ${item.initialQuantity.toLocaleString('th-TH')} ${item.unit}`,
        detail || '',
      ].filter(Boolean),
      confirmLabel: 'ยืนยันบันทึก',
      onConfirm: async () => {
        await updateStockApi(item.rowIndex, {
          name: item.name,
          quantity: item.quantity,
          initialQuantity: item.initialQuantity,
          category: item.category,
          unit: item.unit,
          expiryDate: item.expiryDate,
          location: item.location,
          note: item.note,
          actionLabel,
          detail,
        });
        await syncWorkspace();
        addToast('success', `อัปเดตข้อมูล "${item.name}" เรียบร้อยแล้ว`);
      },
    });
  };

  const handleDeleteStock = (item: StockItem) => {
    runConfirmedAction({
      title: 'ยืนยันลบรายการวัสดุ',
      description: `ต้องการลบ "${item.name}" ออกจากแผ่นงาน stock ใน Google Sheets หรือไม่? การลบนี้ไม่สามารถย้อนกลับได้`,
      details: [
        `รหัสวัสดุ: ${item.code}`,
        `คงเหลือปัจจุบัน: ${item.quantity.toLocaleString('th-TH')} ${item.unit}`,
      ],
      confirmLabel: 'ลบรายการ',
      tone: 'danger',
      onConfirm: async () => {
        await deleteStockApi(item.rowIndex);
        await syncWorkspace();
        addToast('success', `ลบ "${item.name}" ออกจากคลังเรียบร้อยแล้ว`);
      },
    });
  };

  // ===== Disbursement Operations =====
  const handleSubmitDisbursement = (records: Omit<DisbursementRecord, 'rowIndex'>[]) => {
    runConfirmedAction({
      title: 'ยืนยันส่งคำขอเบิกวัสดุ',
      description: `ระบบจะบันทึกคำขอเบิกจำนวน ${records.length} รายการลงในแผ่นงาน disbursement`,
      details: [
        `ผู้ขอเบิก: ${currentUser?.fullName || ''}`,
        ...records.slice(0, 5).map((r) => `• ${r.itemName}: ${r.quantity} ${r.unit}`),
        records.length > 5 ? `...และอีก ${records.length - 5} รายการ` : '',
      ].filter(Boolean),
      confirmLabel: 'ส่งคำขอเบิก',
      onConfirm: async () => {
        const res = await submitDisbursementsApi({
          purpose: records[0]?.purpose || '',
          items: records.map((r) => ({
            itemCode: r.itemCode,
            itemName: r.itemName,
            quantity: r.quantity,
          })),
        });
        await syncWorkspace();
        setActiveTab(currentUser?.role === 'admin' ? 'approvals' : 'my-requests');
        addToast('success', `ส่งคำขอเบิก ${res.requestId} เรียบร้อยแล้ว`);
      },
    });
  };

  const handleApproveDisbursement = (record: DisbursementRecord, note: string) => {
    runConfirmedAction({
      title: 'ยืนยันอนุมัติและตัดสต็อกอัตโนมัติ',
      description:
        'ระบบจะอัปเดตสถานะคำขอเป็น "อนุมัติแล้ว" และตัดจำนวนคงเหลือในแผ่นงาน stock ทันที',
      details: [
        `รหัสคำขอ: ${record.requestId}`,
        `รายการ: ${record.itemName}`,
        `จำนวนจ่ายออก: ${record.quantity.toLocaleString('th-TH')} ${record.unit}`,
        `ผู้รับ: ${record.requesterName}`,
        `ผู้อนุมัติ: ${currentUser?.fullName || ''}`,
      ],
      confirmLabel: 'อนุมัติและตัดสต็อก',
      onConfirm: async () => {
        await approveDisbursementApi(record.rowIndex, note);
        await syncWorkspace();
        addToast('success', `อนุมัติคำขอ ${record.requestId} และตัดสต็อกเรียบร้อยแล้ว`);
      },
    });
  };

  const handleRejectDisbursement = (record: DisbursementRecord, note: string) => {
    runConfirmedAction({
      title: 'ยืนยันปฏิเสธคำขอเบิก',
      description: 'คำขอนี้จะถูกเปลี่ยนสถานะเป็น "ไม่อนุมัติ" โดยไม่ตัดสต็อก',
      details: [
        `รหัสคำขอ: ${record.requestId} · ${record.itemName}`,
        `หมายเหตุ: ${note || '-'}`,
      ],
      confirmLabel: 'ยืนยันไม่อนุมัติ',
      tone: 'warning',
      onConfirm: async () => {
        await rejectDisbursementApi(record.rowIndex, note);
        await syncWorkspace();
        addToast('info', `บันทึกสถานะไม่อนุมัติสำหรับ ${record.requestId} แล้ว`);
      },
    });
  };

  const handleCancelDisbursement = (record: DisbursementRecord) => {
    runConfirmedAction({
      title: 'ยืนยันยกเลิกคำขอเบิก',
      description: `ต้องการยกเลิกคำขอ "${record.itemName}" (${record.requestId}) หรือไม่?`,
      confirmLabel: 'ยกเลิกคำขอ',
      tone: 'warning',
      onConfirm: async () => {
        await cancelDisbursementApi(record.rowIndex);
        await syncWorkspace();
        addToast('info', `ยกเลิกคำขอ ${record.requestId} แล้ว`);
      },
    });
  };

  // ===== User Management (Admin only) =====
  const handleUpdateUser = (
    user: AppUser,
    payload: { role?: UserRole; status?: 'active' | 'inactive'; pin?: string; detail: string }
  ) => {
    runConfirmedAction({
      title: 'ยืนยันแก้ไขข้อมูลผู้ใช้งาน',
      description: `ระบบจะอัปเดตข้อมูลบัญชี "${user.username}" ในแผ่นงาน user`,
      details: [payload.detail],
      confirmLabel: 'บันทึกการเปลี่ยนแปลง',
      onConfirm: async () => {
        await updateUserApi(user.rowIndex, payload);
        await syncWorkspace();
        addToast('success', `อัปเดตบัญชี "${user.username}" เรียบร้อยแล้ว`);
      },
    });
  };

  const handleDeleteUser = (user: AppUser) => {
    runConfirmedAction({
      title: 'ยืนยันลบบัญชีผู้ใช้งาน',
      description: `ต้องการลบบัญชี "${user.fullName}" (${user.username}) ออกจากแผ่นงาน user หรือไม่?`,
      confirmLabel: 'ลบบัญชี',
      tone: 'danger',
      onConfirm: async () => {
        await deleteUserApi(user.rowIndex);
        await syncWorkspace();
        addToast('success', `ลบบัญชี "${user.username}" แล้ว`);
      },
    });
  };

  const pendingCount = useMemo(
    () => (snapshot?.disbursements || []).filter((d) => d.status === 'รออนุมัติ').length,
    [snapshot?.disbursements]
  );

  const lowStockCount = useMemo(
    () => (snapshot?.stock || []).filter(isLowStock).length,
    [snapshot?.stock]
  );

  // Direct Entry Screen: Login & Registration with user + 4-digit PIN (NO Google Mail Login!)
  if (!currentUser) {
    return (
      <>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <ConfirmModal
          dialog={confirmDialog}
          isBusy={isMutating}
          onClose={() => !isMutating && setConfirmDialog(null)}
        />
        <PinAuthScreen
          status={authStatus}
          isLoading={isLoadingStatus}
          isSubmitting={isSubmittingAuth}
          externalError={authScreenError}
          onRefresh={loadStatus}
          onInitializeSheets={handleInitializeSheets}
          onLoginSubmit={handleLoginSubmit}
          onRegisterRequest={handleRegisterRequest}
        />
      </>
    );
  }

  const isAdmin = currentUser.role === 'admin';

  const navItems: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
    alertCount?: number;
    isDangerAlert?: boolean;
  }[] = [
    {
      id: 'dashboard',
      label: 'แดชบอร์ดภาพรวม',
      shortLabel: 'หน้าหลัก',
      icon: LayoutDashboard,
    },
    {
      id: 'stock',
      label: 'คลังวัสดุและครุภัณฑ์',
      shortLabel: 'คลังวัสดุ',
      icon: Package,
      alertCount: lowStockCount,
      isDangerAlert: true,
    },
    {
      id: 'disburse',
      label: 'ขอเบิกวัสดุ',
      shortLabel: 'ขอเบิก',
      icon: ClipboardList,
    },
    ...(isAdmin
      ? [
          {
            id: 'approvals' as ActiveTab,
            label: 'อนุมัติคำขอเบิก',
            shortLabel: 'อนุมัติ',
            icon: CheckSquare,
            alertCount: pendingCount,
          },
        ]
      : []),
    {
      id: 'my-requests',
      label: isAdmin ? 'ประวัติการเบิกทั้งหมด' : 'สถานะการเบิกของฉัน',
      shortLabel: 'สถานะ',
      icon: History,
    },
    ...(isAdmin
      ? [
          {
            id: 'users' as ActiveTab,
            label: 'จัดการสิทธิ์ผู้ใช้',
            shortLabel: 'ผู้ใช้',
            icon: Users,
          },
          {
            id: 'logs' as ActiveTab,
            label: 'ประวัติการทำงาน',
            shortLabel: 'ประวัติ',
            icon: ScrollText,
          },
        ]
      : []),
  ];

  const mobileBottomNav = navItems.slice(0, 4);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <ConfirmModal
        dialog={confirmDialog}
        isBusy={isMutating}
        onClose={() => !isMutating && setConfirmDialog(null)}
      />
      <RequisitionSlipModal
        records={slipRecords}
        onClose={() => setSlipRecords(null)}
      />

      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
          <OfficeLogo size="md" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-sm font-bold text-slate-900">
              ปศุสัตว์อำเภอบ้านโฮ่ง
            </h1>
            <p className="truncate text-[11px] text-slate-500">
              ระบบจัดการเบิกจ่ายวัสดุ
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#edf7f1] text-[#0f5132]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#0f5132]' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.alertCount && item.alertCount > 0 ? (
                  <span
                    className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                      item.isDangerAlert ? 'animate-low-stock-text' : 'text-amber-700'
                    }`}
                  >
                    {item.alertCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 space-y-2">
          <a
            href={SPREADSHEET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <span>เปิด Google Sheets</span>
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          </a>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <UserCircle2 className="h-5 w-5 shrink-0 text-[#0f5132]" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {currentUser.fullName}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {isAdmin ? 'Admin' : 'User'} · {currentUser.username}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <OfficeLogo size="sm" />
                <span className="truncate font-display text-sm font-bold text-slate-900">
                  {OFFICE_NAME}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="ปิดเมนู"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-[#edf7f1] text-[#0f5132]'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.alertCount && item.alertCount > 0 ? (
                      <span
                        className={`font-mono text-xs font-bold ${
                          item.isDangerAlert ? 'animate-low-stock-text' : 'text-amber-700'
                        }`}
                      >
                        {item.alertCount}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-200 p-3 space-y-2">
              <div className="text-xs text-slate-600 px-1">
                <p className="font-semibold text-slate-900">{currentUser.fullName}</p>
                <p className="text-[11px] text-slate-500">
                  {isAdmin ? 'Admin' : 'User'} · {currentUser.username}
                </p>
              </div>
              <a
                href={SPREADSHEET_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
              >
                <span>เปิด Google Sheets</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-slate-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        <header className="no-print sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
          <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="เปิดเมนูนำทาง"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden shrink-0"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 lg:hidden min-w-0">
                <OfficeLogo size="sm" className="h-8 w-8" />
                <span className="truncate font-display text-sm font-bold text-slate-900">
                  ปศุสัตว์บ้านโฮ่ง
                </span>
              </div>
              <span className="hidden lg:inline text-sm font-medium text-slate-500 whitespace-nowrap">
                {OFFICE_NAME}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {snapshot?.syncedAt && (
                <span className="hidden sm:inline font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                  ซิงค์ล่าสุด {snapshot.syncedAt.slice(11)}
                </span>
              )}
              <button
                type="button"
                onClick={() => syncWorkspace()}
                disabled={isLoadingData}
                title="ซิงค์ข้อมูลจาก Google Sheets ล่าสุด"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">ซิงค์ข้อมูล</span>
              </button>
            </div>
          </div>
        </header>

        <main className="no-print flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-8 lg:py-7 lg:pb-10 max-w-[1360px] w-full mx-auto space-y-5">
          {dataError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div className="flex-1">{dataError}</div>
              <button
                type="button"
                onClick={() => syncWorkspace()}
                className="text-xs font-semibold text-red-700 underline whitespace-nowrap"
              >
                ลองใหม่
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              currentUser={currentUser}
              stock={snapshot?.stock || []}
              disbursements={snapshot?.disbursements || []}
              isLoading={isLoadingData}
              onNavigate={(tab) => setActiveTab(tab)}
              onOpenAddStock={() => {
                setActiveTab('stock');
                setStockExternalAction({ type: 'add' });
              }}
              onOpenRestock={(item) => {
                setActiveTab('stock');
                setStockExternalAction({ type: 'restock', item });
              }}
            />
          )}

          {activeTab === 'stock' && (
            <StockView
              currentUser={currentUser}
              stock={snapshot?.stock || []}
              externalAction={stockExternalAction}
              onClearExternalAction={() => setStockExternalAction(null)}
              onAddStock={handleAddStock}
              onUpdateStock={handleUpdateStock}
              onDeleteStock={handleDeleteStock}
            />
          )}

          {activeTab === 'disburse' && (
            <DisburseView
              currentUser={currentUser}
              stock={snapshot?.stock || []}
              disbursements={snapshot?.disbursements || []}
              onSubmitBatch={handleSubmitDisbursement}
            />
          )}

          {activeTab === 'approvals' && isAdmin && (
            <DisbursementHistoryView
              mode="approvals"
              currentUser={currentUser}
              disbursements={snapshot?.disbursements || []}
              onApprove={handleApproveDisbursement}
              onReject={handleRejectDisbursement}
              onCancel={handleCancelDisbursement}
              onPrintSlip={(records) => setSlipRecords(records)}
            />
          )}

          {activeTab === 'my-requests' && (
            <DisbursementHistoryView
              mode="my-requests"
              currentUser={currentUser}
              disbursements={snapshot?.disbursements || []}
              onApprove={handleApproveDisbursement}
              onReject={handleRejectDisbursement}
              onCancel={handleCancelDisbursement}
              onPrintSlip={(records) => setSlipRecords(records)}
            />
          )}

          {activeTab === 'users' && isAdmin && (
            <UsersView
              currentUser={currentUser}
              users={snapshot?.users || []}
              onUpdateUser={handleUpdateUser}
              onDeleteUser={handleDeleteUser}
            />
          )}

          {activeTab === 'logs' && isAdmin && (
            <LogsView logs={snapshot?.logs || []} />
          )}
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="เมนูหลักบนมือถือ"
        className="no-print fixed bottom-0 inset-x-0 z-30 flex h-14 items-stretch border-t border-slate-200 bg-white lg:hidden"
      >
        {mobileBottomNav.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-[#0f5132]' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-full px-1">{item.shortLabel}</span>
              {item.alertCount && item.alertCount > 0 ? (
                <span
                  className={`absolute right-[22%] top-1.5 font-mono text-[10px] font-bold leading-none ${
                    item.isDangerAlert ? 'animate-low-stock-text' : 'text-amber-700'
                  }`}
                >
                  {item.alertCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
