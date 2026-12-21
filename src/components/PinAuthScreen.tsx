import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Delete,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Table2,
  UserPlus,
  X,
} from 'lucide-react';
import type { AuthBootstrapStatus } from '../lib/apiClient';
import {
  OFFICE_NAME,
  OFFICE_SUBTITLE,
  SPREADSHEET_URL,
} from '../lib/sheetsConfig';
import type { UserRole } from '../types';
import { OfficeLogo } from './OfficeLogo';

interface PinAuthScreenProps {
  status: AuthBootstrapStatus | null;
  isLoading: boolean;
  isSubmitting: boolean;
  externalError: string | null;
  onRefresh: () => void;
  onInitializeSheets: () => void;
  onLoginSubmit: (username: string, pin: string) => Promise<void>;
  onRegisterRequest: (payload: {
    fullName: string;
    nickname: string;
    phone: string;
    username: string;
    pin: string;
    role: UserRole;
  }) => void;
}

export function PinAuthScreen({
  status,
  isLoading,
  isSubmitting,
  externalError,
  onRefresh,
  onInitializeSheets,
  onLoginSubmit,
  onRegisterRequest,
}: PinAuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  // Login form state
  const [loginUser, setLoginUser] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  // Register form state
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  const [regUser, setRegUser] = useState('');
  const [regPin, setRegPin] = useState('');
  const [regPinConfirm, setRegPinConfirm] = useState('');
  const hasAnyAdmin = Boolean(status?.hasAdmin);
  const [regRole, setRegRole] = useState<UserRole>(hasAnyAdmin ? 'user' : 'admin');
  const [regError, setRegError] = useState<string | null>(null);

  const isConfigured = status ? status.configured : true;
  const missingTabs = status?.missingTabs || [];

  const handleLoginForm = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const uname = loginUser.trim();
    const pin = loginPin.trim();

    if (!isConfigured) {
      setLoginError('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Google Sheets บนเซิร์ฟเวอร์');
      return;
    }
    if (!uname) {
      setLoginError('กรุณากรอกชื่อผู้ใช้ (user)');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setLoginError('กรุณากรอกรหัส PIN เป็นตัวเลข 4 หลัก');
      return;
    }

    try {
      await onLoginSubmit(uname, pin);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่'
      );
      setLoginPin('');
    }
  };

  const handleRegisterForm = (e: FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (!isConfigured) {
      setRegError('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Google Sheets บนเซิร์ฟเวอร์');
      return;
    }

    const cleanFullName = fullName.trim();
    const cleanNickname = nickname.trim();
    const cleanPhone = phone.trim().replace(/\s+/g, '');
    const cleanUsername = regUser.trim();
    const cleanPin = regPin.trim();

    if (!cleanFullName) {
      setRegError('กรุณากรอกชื่อ-นามสกุล');
      return;
    }
    if (!cleanNickname) {
      setRegError('กรุณากรอกชื่อเล่น');
      return;
    }
    if (!cleanPhone || cleanPhone.length < 9) {
      setRegError('กรุณากรอกเบอร์โทรศัพท์ที่ถูกต้อง');
      return;
    }
    if (!cleanUsername || cleanUsername.length < 3) {
      setRegError('กรุณากรอกชื่อผู้ใช้ (user) อย่างน้อย 3 ตัวอักษร');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setRegError('กรุณากำหนดรหัส PIN เป็นตัวเลข 4 หลักเท่านั้น');
      return;
    }
    if (cleanPin !== regPinConfirm.trim()) {
      setRegError('รหัส PIN ทั้งสองช่องไม่ตรงกัน');
      return;
    }

    onRegisterRequest({
      fullName: cleanFullName,
      nickname: cleanNickname,
      phone: cleanPhone,
      username: cleanUsername,
      pin: cleanPin,
      role: hasAnyAdmin ? 'user' : regRole,
    });
  };

  const appendPinDigit = (digit: string) => {
    if (loginPin.length < 4) {
      setLoginPin((prev) => prev + digit);
      setLoginError(null);
    }
  };

  const removePinDigit = () => {
    setLoginPin((prev) => prev.slice(0, -1));
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <div className="h-1 w-full bg-gradient-to-r from-[#0f5132] via-[#b4861e] to-[#0f5132]" />

      {/* Minimal top bar — no Google account login */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <OfficeLogo size="sm" />
            <span className="truncate font-display text-sm font-semibold text-slate-900 sm:text-base">
              {OFFICE_NAME}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSetupGuide(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">คู่มือเชื่อมต่อ</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              title="ตรวจสอบสถานะการเชื่อมต่อ"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">รีเฟรช</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-4xl space-y-4">
          {status && !status.configured && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div>
                  <p className="text-sm font-semibold text-amber-900">
                    รอตั้งค่าการเชื่อมต่อ Google Sheets ใน Environment Variables
                  </p>
                  <p className="mt-0.5 text-xs text-amber-800 leading-relaxed">
                    ตั้งค่า <span className="font-mono font-semibold">GOOGLE_APPS_SCRIPT_URL</span> (แนะนำ) หรือ Service Account บน Vercel / AI Studio Secrets เพื่อเปิดใช้งานการบันทึกข้อมูลจริง
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupGuide(true)}
                className="h-9 rounded-lg bg-amber-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap shrink-0"
              >
                ดูวิธีตั้งค่า
              </button>
            </div>
          )}

          {status?.configured && missingTabs.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Table2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div>
                  <p className="text-sm font-semibold text-amber-900">
                    ยังไม่พบแผ่นงานที่จำเป็นใน Google Sheets
                  </p>
                  <p className="mt-0.5 text-xs text-amber-800">
                    ไม่พบแผ่นงาน: {missingTabs.join(', ')} — กดปุ่มเพื่อให้ระบบสร้างแผ่นงานและหัวตารางให้อัตโนมัติ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onInitializeSheets}
                disabled={isLoading || isSubmitting}
                className="h-9 rounded-lg bg-amber-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-amber-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                เตรียมแผ่นงานอัตโนมัติ
              </button>
            </div>
          )}

          {externalError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{externalError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
            {/* Brand column */}
            <div className="lg:col-span-5 bg-[#0f5132] text-white p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="flex items-center gap-4 lg:flex-col lg:items-start">
                <div className="rounded-full bg-white p-1.5 shrink-0">
                  <OfficeLogo size="lg" className="ring-0 lg:h-20 lg:w-20" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="font-display text-xl font-bold leading-snug lg:text-2xl [text-wrap:balance]">
                    {OFFICE_NAME}
                  </h1>
                  <p className="text-xs leading-relaxed text-emerald-100 sm:text-sm">
                    {OFFICE_SUBTITLE}
                  </p>
                </div>
              </div>

              <div className="hidden lg:block space-y-3 border-t border-emerald-700/80 pt-5 text-xs text-emerald-100">
                <div className="flex items-center justify-between">
                  <span>ฐานข้อมูล</span>
                  <span className="font-medium text-white">
                    {status?.sheetTitle || 'Disbursement'} (Google Sheets)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>การเข้าใช้งาน</span>
                  <span className="font-medium text-white">user + PIN 4 หลัก</span>
                </div>
                <a
                  href={SPREADSHEET_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 pt-2 text-[#f0d386] hover:underline"
                >
                  <span>เปิดไฟล์ Google Sheets</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {/* Auth form column */}
            <div className="lg:col-span-7 p-6 sm:p-8">
              <div className="mb-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setLoginError(null);
                  }}
                  className={`h-10 rounded-md text-sm font-semibold transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  เข้าสู่ระบบ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setRegError(null);
                    if (!hasAnyAdmin) setRegRole('admin');
                  }}
                  className={`h-10 rounded-md text-sm font-semibold transition-colors whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  สมัครสมาชิกใหม่
                </button>
              </div>

              {mode === 'login' ? (
                <form onSubmit={handleLoginForm} className="space-y-4">
                  <div className="space-y-1">
                    <label htmlFor="login-user" className="block text-sm font-medium text-slate-700">
                      ชื่อผู้ใช้ (user)
                    </label>
                    <input
                      id="login-user"
                      type="text"
                      autoComplete="username"
                      value={loginUser}
                      onChange={(e) => {
                        setLoginUser(e.target.value);
                        setLoginError(null);
                      }}
                      placeholder="เช่น somchai หรือ admin"
                      className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="login-pin" className="block text-sm font-medium text-slate-700">
                      รหัสผ่าน PIN (4 หลัก)
                    </label>
                    <input
                      id="login-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      autoComplete="current-password"
                      value={loginPin}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                        setLoginPin(digits);
                        setLoginError(null);
                      }}
                      placeholder="••••"
                      className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-center font-mono text-2xl tracking-[0.65em] text-slate-900 placeholder:tracking-[0.4em] placeholder:text-slate-300 focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                    <div className="flex items-center justify-center gap-3 pt-1">
                      {[0, 1, 2, 3].map((idx) => (
                        <span
                          key={idx}
                          className={`h-2.5 w-2.5 rounded-full transition-colors ${
                            idx < loginPin.length ? 'bg-[#0f5132]' : 'bg-slate-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Touch-friendly keypad */}
                  <div className="grid grid-cols-3 gap-2 pt-1 max-w-[264px] mx-auto">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() => appendPinDigit(digit)}
                        className="h-11 rounded-lg border border-slate-200 bg-slate-50 font-mono text-lg font-medium text-slate-800 transition-colors hover:bg-slate-100 active:bg-slate-200"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setLoginPin('')}
                      className="h-11 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100"
                    >
                      ล้าง
                    </button>
                    <button
                      type="button"
                      onClick={() => appendPinDigit('0')}
                      className="h-11 rounded-lg border border-slate-200 bg-slate-50 font-mono text-lg font-medium text-slate-800 transition-colors hover:bg-slate-100 active:bg-slate-200"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={removePinDigit}
                      aria-label="ลบตัวเลขสุดท้าย"
                      className="flex h-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100"
                    >
                      <Delete className="h-4 w-4" />
                    </button>
                  </div>

                  {loginError && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{loginError}</span>
                    </div>
                  )}

                  {status?.configured && !status.hasUsers && !isLoading && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900">
                      ยังไม่มีบัญชีผู้ใช้งานในแผ่นงาน <span className="font-mono font-semibold">user</span> กรุณาสลับไปที่แท็บ{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('register');
                          setRegRole('admin');
                        }}
                        className="font-semibold underline underline-offset-2"
                      >
                        สมัครสมาชิกใหม่
                      </button>{' '}
                      เพื่อสร้างบัญชีผู้ดูแลระบบคนแรก
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoading || isSubmitting}
                    className="h-11 w-full rounded-lg bg-[#0f5132] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0a3c24] disabled:opacity-50"
                  >
                    {isSubmitting ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegisterForm} className="space-y-3.5">
                  {status?.configured && !hasAnyAdmin && (
                    <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                      <span>
                        ยังไม่พบบัญชีผู้ดูแลระบบ (Admin) ในตาราง ระบบจึงเปิดให้คุณตั้งค่าบัญชีแรกเป็นผู้ดูแลระบบได้ทันที
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1 sm:col-span-2">
                      <label htmlFor="reg-fullname" className="block text-xs font-medium text-slate-700">
                        ชื่อ-นามสกุล <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-fullname"
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="เช่น นายสมชาย ใจดี"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="reg-nickname" className="block text-xs font-medium text-slate-700">
                        ชื่อเล่น <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-nickname"
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder="เช่น ชาย"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="reg-phone" className="block text-xs font-medium text-slate-700">
                        เบอร์โทรศัพท์ <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-phone"
                        type="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/[^\d-]/g, ''))}
                        placeholder="0812345678"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <label htmlFor="reg-user" className="block text-xs font-medium text-slate-700">
                        ชื่อผู้ใช้สำหรับเข้าสู่ระบบ (user) <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-user"
                        type="text"
                        value={regUser}
                        onChange={(e) => setRegUser(e.target.value.replace(/\s/g, ''))}
                        placeholder="ภาษาอังกฤษหรือตัวเลข เช่น somchai01"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="reg-pin" className="block text-xs font-medium text-slate-700">
                        รหัส PIN 4 หลัก <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={regPin}
                        onChange={(e) => setRegPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="ตัวเลข 4 หลัก"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 text-center font-mono text-base tracking-[0.4em] focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="reg-pin-confirm" className="block text-xs font-medium text-slate-700">
                        ยืนยันรหัส PIN <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-pin-confirm"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={regPinConfirm}
                        onChange={(e) => setRegPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="กรอกซ้ำ 4 หลัก"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 text-center font-mono text-base tracking-[0.4em] focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                      />
                    </div>

                    {!hasAnyAdmin && (
                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700">
                          ระดับสิทธิ์เริ่มต้น
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setRegRole('admin')}
                            className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                              regRole === 'admin'
                                ? 'border-[#0f5132] bg-[#edf7f1] text-[#0f5132]'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            ผู้ดูแลระบบ (Admin)
                          </button>
                          <button
                            type="button"
                            onClick={() => setRegRole('user')}
                            className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                              regRole === 'user'
                                ? 'border-[#0f5132] bg-[#edf7f1] text-[#0f5132]'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            ผู้ใช้งานทั่วไป (User)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {regError && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{regError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoading || isSubmitting}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0f5132] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0a3c24] disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>{isSubmitting ? 'กำลังบันทึก...' : 'บันทึกการสมัครสมาชิก'}</span>
                  </button>
                  <p className="text-center text-xs text-slate-500">
                    ข้อมูลจะถูกบันทึกลงแผ่นงาน <span className="font-mono text-slate-700">user</span> ใน Google Sheets โดยอัตโนมัติ
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Setup guide modal for GitHub + Vercel + Google Sheets */}
      {showSetupGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  วิธีเชื่อมต่อ Google Sheets และ Deploy บน Vercel
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  ตั้งค่าเพียงครั้งเดียว เพื่อให้ทุกคนเข้าใช้งานด้วย PIN ได้โดยไม่ต้องล็อกอิน Google
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupGuide(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
              <li>
                เปิดไฟล์ Google Sheets ของสำนักงาน แล้วเลือกเมนู{' '}
                <span className="font-semibold">ส่วนขยาย &gt; Apps Script</span>
              </li>
              <li>
                นำโค้ดจากไฟล์ <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">google-apps-script/Code.gs</span> ในโปรเจกต์ไปวาง แล้วกดบันทึก
              </li>
              <li>
                กด <span className="font-semibold">Deploy &gt; New deployment &gt; Web app</span> ตั้งค่า Execute as:{' '}
                <span className="font-semibold">Me</span> และ Who has access:{' '}
                <span className="font-semibold">Anyone</span>
              </li>
              <li>
                คัดลอก Web App URL ไปตั้งใน Environment Variables บน{' '}
                <span className="font-semibold">Vercel</span> หรือ{' '}
                <span className="font-semibold">Settings &gt; Secrets</span> ของโปรเจกต์นี้:
                <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 space-y-1">
                  <div>GOOGLE_SPREADSHEET_ID=1ApwdHGfQmwJ9hDrD9Pw7oY0dBRc-kRRMcx31gdKn9N8</div>
                  <div>GOOGLE_APPS_SCRIPT_URL=https://script.google.com/macros/s/.../exec</div>
                  <div>SESSION_SECRET=&lt;ข้อความสุ่มอย่างน้อย 16 ตัวอักษร&gt;</div>
                </div>
              </li>
            </ol>

            <p className="text-xs text-slate-500">
              ดูรายละเอียดเพิ่มเติมและวิธีใช้ Service Account ได้ในไฟล์ <span className="font-mono">README.md</span>
            </p>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowSetupGuide(false)}
                className="h-9 rounded-lg bg-[#0f5132] px-4 text-xs font-semibold text-white hover:bg-[#0a3c24]"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
