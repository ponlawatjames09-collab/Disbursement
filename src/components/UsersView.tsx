import { useState } from 'react';
import {
  KeyRound,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { AppUser, UserRole } from '../types';

interface UsersViewProps {
  currentUser: AppUser;
  users: AppUser[];
  onUpdateUser: (user: AppUser, payload: { role?: UserRole; status?: 'active' | 'inactive'; pin?: string; detail: string }) => void;
  onDeleteUser: (user: AppUser) => void;
}

export function UsersView({
  currentUser,
  users,
  onUpdateUser,
  onDeleteUser,
}: UsersViewProps) {
  const [pinModalUser, setPinModalUser] = useState<AppUser | null>(null);
  const [newPin, setNewPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const handleToggleRole = (target: AppUser) => {
    const nextRole: UserRole = target.role === 'admin' ? 'user' : 'admin';
    onUpdateUser(target, {
      role: nextRole,
      detail: `เปลี่ยนสิทธิ์ของ ${target.username} เป็น ${nextRole === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'ผู้ใช้งาน (User)'}`,
    });
  };

  const handleToggleStatus = (target: AppUser) => {
    const nextStatus = target.status === 'active' ? 'inactive' : 'active';
    onUpdateUser(target, {
      status: nextStatus,
      detail: `${nextStatus === 'active' ? 'เปิดใช้งาน' : 'ระงับใช้งาน'}บัญชี ${target.username}`,
    });
  };

  const submitPinReset = () => {
    if (!pinModalUser) return;
    if (!/^\d{4}$/.test(newPin)) {
      setPinError('กรุณากรอก PIN เป็นตัวเลข 4 หลักเท่านั้น');
      return;
    }
    onUpdateUser(pinModalUser, {
      pin: newPin,
      detail: `รีเซ็ตรหัส PIN 4 หลักของบัญชี ${pinModalUser.username}`,
    });
    setPinModalUser(null);
    setNewPin('');
    setPinError(null);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-semibold text-slate-900">
          จัดการสิทธิ์ผู้ใช้งาน
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          กำหนดระดับการเข้าถึง Admin / User และจัดการบัญชีจากแผ่นงาน{' '}
          <span className="font-mono text-slate-700">user</span> (รหัส PIN ถูกเข้ารหัสปลอดภัยฝั่งเซิร์ฟเวอร์)
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-3">ชื่อ-นามสกุล / ชื่อเล่น</th>
                <th className="px-3 py-3">เบอร์โทร</th>
                <th className="px-3 py-3">user</th>
                <th className="px-3 py-3">รหัส PIN</th>
                <th className="px-3 py-3">สิทธิ์</th>
                <th className="px-3 py-3">สถานะ</th>
                <th className="px-4 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = u.username.toLowerCase() === currentUser.username.toLowerCase();
                return (
                  <tr key={`${u.username}-${u.rowIndex}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {u.fullName}
                        {isSelf && (
                          <span className="ml-2 text-xs font-normal text-[#0f5132]">(คุณ)</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {u.nickname ? `ชื่อเล่น: ${u.nickname}` : '-'}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {u.phone || '-'}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs font-medium text-slate-900">
                      {u.username}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      ••••
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          u.role === 'admin' ? 'text-[#0f5132]' : 'text-slate-600'
                        }`}
                      >
                        {u.role === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'ผู้ใช้งาน (User)'}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          u.status === 'active' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {u.status === 'active' ? 'ใช้งานปกติ' : 'ระงับใช้งาน'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleToggleRole(u)}
                            title="สลับสิทธิ์ Admin / User"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Shield className="h-3.5 w-3.5" />
                            <span>{u.role === 'admin' ? 'ลดเป็น User' : 'ตั้งเป็น Admin'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setPinModalUser(u);
                            setNewPin('');
                            setPinError(null);
                          }}
                          title="ตั้งรหัส PIN ใหม่"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                        {!isSelf && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(u)}
                              title={u.status === 'active' ? 'ระงับบัญชี' : 'เปิดใช้งานบัญชี'}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            >
                              {u.status === 'active' ? (
                                <UserX className="h-3.5 w-3.5 text-amber-600" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteUser(u)}
                              title="ลบบัญชี"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-red-200 bg-white text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reset PIN modal */}
      {pinModalUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  ตั้งรหัส PIN ใหม่
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  บัญชี: {pinModalUser.fullName} ({pinModalUser.username})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPinModalUser(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                รหัส PIN ใหม่ (ตัวเลข 4 หลัก)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => {
                  setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setPinError(null);
                }}
                placeholder="••••"
                className="h-12 w-full rounded-lg border border-slate-300 text-center font-mono text-xl tracking-[0.5em] focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            {pinError && <p className="text-xs text-red-600">{pinError}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPinModalUser(null)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={submitPinReset}
                className="h-9 rounded-lg bg-[#0f5132] px-4 text-xs font-semibold text-white hover:bg-[#0a3c24]"
              >
                บันทึก PIN ใหม่
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
