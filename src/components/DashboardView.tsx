import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Package,
  Plus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatThaiDate,
  getDaysUntilExpiry,
  getExpiryStatus,
  getStockPercent,
  isLowStock,
  isOutOfStock,
  MATERIAL_CATEGORIES,
} from '../lib/sheetsConfig';
import {
  ActiveTab,
  AppUser,
  DisbursementRecord,
  StockItem,
} from '../types';

interface DashboardViewProps {
  currentUser: AppUser;
  stock: StockItem[];
  disbursements: DisbursementRecord[];
  isLoading: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onOpenRestock: (item: StockItem) => void;
  onOpenAddStock: () => void;
}

export function DashboardView({
  currentUser,
  stock,
  disbursements,
  isLoading,
  onNavigate,
  onOpenRestock,
  onOpenAddStock,
}: DashboardViewProps) {
  const isAdmin = currentUser.role === 'admin';

  const lowStockItems = useMemo(
    () =>
      stock
        .filter(isLowStock)
        .sort((a, b) => getStockPercent(a) - getStockPercent(b)),
    [stock]
  );

  const expiringItems = useMemo(
    () =>
      stock
        .filter((item) => {
          const st = getExpiryStatus(item.expiryDate);
          return st === 'expired' || st === 'soon';
        })
        .sort((a, b) => {
          const da = getDaysUntilExpiry(a.expiryDate) ?? 9999;
          const db = getDaysUntilExpiry(b.expiryDate) ?? 9999;
          return da - db;
        }),
    [stock]
  );

  const stats = useMemo(() => {
    const totalItems = stock.length;
    const totalRemainingUnits = stock.reduce((acc, s) => acc + s.quantity, 0);
    const totalInitialUnits = stock.reduce(
      (acc, s) => acc + (s.initialQuantity > 0 ? s.initialQuantity : s.quantity),
      0
    );
    const lowCount = lowStockItems.length;
    const normalCount = totalItems - lowCount;
    const pendingRequests = disbursements.filter((d) => d.status === 'รออนุมัติ');
    const approvedRequests = disbursements.filter((d) => d.status === 'อนุมัติแล้ว');
    const totalDisbursedUnits = approvedRequests.reduce((acc, d) => acc + d.quantity, 0);
    const myPendingCount = pendingRequests.filter(
      (d) => d.requesterUsername.toLowerCase() === currentUser.username.toLowerCase()
    ).length;

    return {
      totalItems,
      totalRemainingUnits,
      totalInitialUnits,
      lowCount,
      normalCount,
      pendingCount: pendingRequests.length,
      approvedCount: approvedRequests.length,
      totalDisbursedUnits,
      myPendingCount,
    };
  }, [stock, lowStockItems, disbursements, currentUser.username]);

  const categoryChartData = useMemo(() => {
    return MATERIAL_CATEGORIES.map((category) => {
      const catStock = stock.filter((s) => s.category === category);
      const catOut = disbursements.filter(
        (d) => d.category === category && d.status === 'อนุมัติแล้ว'
      );
      return {
        category,
        คงเหลือ: catStock.reduce((acc, s) => acc + s.quantity, 0),
        เบิกจ่ายแล้ว: catOut.reduce((acc, d) => acc + d.quantity, 0),
      };
    });
  }, [stock, disbursements]);

  const topDisbursedData = useMemo(() => {
    const totals = new Map<string, { name: string; total: number; unit: string }>();
    for (const d of disbursements) {
      if (d.status !== 'อนุมัติแล้ว') continue;
      const key = d.itemName;
      const prev = totals.get(key);
      if (prev) {
        prev.total += d.quantity;
      } else {
        totals.set(key, { name: d.itemName, total: d.quantity, unit: d.unit });
      }
    }
    return Array.from(totals.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
      .map((item) => ({
        name: item.name.length > 18 ? `${item.name.slice(0, 18)}…` : item.name,
        fullName: item.name,
        จำนวนที่เบิก: item.total,
        unit: item.unit,
      }));
  }, [disbursements]);

  const recentDisbursements = useMemo(() => {
    const list = isAdmin
      ? disbursements
      : disbursements.filter(
          (d) => d.requesterUsername.toLowerCase() === currentUser.username.toLowerCase()
        );
    return [...list].reverse().slice(0, 6);
  }, [disbursements, isAdmin, currentUser.username]);

  if (isLoading && stock.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page heading + primary action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            ภาพรวมคลังและเบิกจ่าย
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            ยินดีต้อนรับ {currentUser.fullName}
            {currentUser.nickname ? ` (${currentUser.nickname})` : ''} · สิทธิ์{' '}
            {isAdmin ? 'ผู้ดูแลระบบ (Admin)' : 'ผู้ใช้งานทั่วไป (User)'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin ? (
            <button
              type="button"
              onClick={onOpenAddStock}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0f5132] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0a3c24] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>เพิ่มวัสดุเข้าคลัง</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('disburse')}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0f5132] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0a3c24] whitespace-nowrap"
            >
              <ClipboardList className="h-4 w-4" />
              <span>ขอเบิกวัสดุ</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip — Flat hairline single elevation */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium sm:text-sm">รายการวัสดุทั้งหมด</span>
            <Package className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums sm:text-3xl">
            {stats.totalItems.toLocaleString('th-TH')}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            ปกติ {stats.normalCount} รายการ · รวม {stats.totalRemainingUnits.toLocaleString('th-TH')} หน่วย
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 sm:p-5 ${
            stats.lowCount > 0
              ? 'border-red-300 bg-red-50/40 animate-low-stock-row'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-medium sm:text-sm ${
                stats.lowCount > 0 ? 'font-semibold animate-low-stock-text' : 'text-slate-500'
              }`}
            >
              สต็อกต่ำกว่า 20%
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${
                stats.lowCount > 0 ? 'animate-low-stock-text' : 'text-slate-400'
              }`}
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums sm:text-3xl ${
              stats.lowCount > 0 ? 'animate-low-stock-text' : 'text-slate-900'
            }`}
          >
            {stats.lowCount.toLocaleString('th-TH')}
          </p>
          <p
            className={`mt-1 text-xs ${
              stats.lowCount > 0 ? 'font-medium text-red-700' : 'text-slate-500'
            }`}
          >
            {stats.lowCount > 0 ? 'ต้องเร่งจัดซื้อหรือเติมสต็อก' : 'ทุกหมวดมีสต็อกเพียงพอ'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium sm:text-sm">
              {isAdmin ? 'คำขอรออนุมัติ' : 'คำขอของฉันรออนุมัติ'}
            </span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums sm:text-3xl">
            {(isAdmin ? stats.pendingCount : stats.myPendingCount).toLocaleString('th-TH')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isAdmin ? 'รอการตรวจสอบและอนุมัติ' : 'อยู่ระหว่างรอเจ้าหน้าที่พิจารณา'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium sm:text-sm">เบิกจ่ายสำเร็จ</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums sm:text-3xl">
            {stats.approvedCount.toLocaleString('th-TH')}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            รวม {stats.totalDisbursedUnits.toLocaleString('th-TH')} หน่วยที่จ่ายออก
          </p>
        </div>
      </div>

      {/* CRITICAL < 20% LOW STOCK ALERT SECTION — BLINKING RED */}
      {lowStockItems.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-red-300 bg-white">
          <div className="flex flex-col gap-2 border-b border-red-200 bg-red-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 animate-low-stock-text" />
              <div>
                <h3 className="font-display text-base font-semibold animate-low-stock-text">
                  แจ้งเตือนเร่งด่วน: วัสดุคงเหลือน้อยกว่า 20% ({lowStockItems.length} รายการ)
                </h3>
                <p className="text-xs text-red-700">
                  คำนวณเทียบกับจำนวนที่เพิ่มเข้าคลังครั้งแรก กรุณาวางแผนจัดซื้อหรือเติมสต็อก
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="inline-flex h-8 items-center gap-1 self-start rounded-md border border-red-300 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 sm:self-auto whitespace-nowrap"
            >
              <span>ดูคลังวัสดุทั้งหมด</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-red-100 bg-red-50/40 text-xs font-medium text-red-900">
                <tr>
                  <th className="px-5 py-2.5">รายการวัสดุ</th>
                  <th className="px-4 py-2.5">หมวดหมู่</th>
                  <th className="px-4 py-2.5 text-right">จำนวนตั้งต้น</th>
                  <th className="px-4 py-2.5 text-right">คงเหลือ</th>
                  <th className="px-4 py-2.5 text-right">สัดส่วน</th>
                  <th className="px-4 py-2.5">สถานะ</th>
                  {isAdmin && <th className="px-5 py-2.5 text-right">จัดการ</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-red-100">
                {lowStockItems.map((item) => {
                  const pct = getStockPercent(item);
                  const out = isOutOfStock(item);
                  return (
                    <tr key={`${item.code}-${item.rowIndex}`} className="animate-low-stock-row">
                      <td className="px-5 py-3 font-semibold animate-low-stock-text">
                        <div>{item.name}</div>
                        <div className="font-mono text-xs font-normal text-red-600">
                          {item.code}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-red-800">{item.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-red-800">
                        {item.initialQuantity.toLocaleString('th-TH')} {item.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums animate-low-stock-text">
                        {item.quantity.toLocaleString('th-TH')} {item.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums animate-low-stock-text">
                        {pct}%
                      </td>
                      <td className="px-4 py-3 text-xs font-bold animate-low-stock-text whitespace-nowrap">
                        {out ? 'หมดสต็อก (0%)' : 'วิกฤต (< 20%)'}
                      </td>
                      {isAdmin && (
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenRestock(item)}
                            className="h-8 rounded-md bg-red-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
                          >
                            เติมสต็อก
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Expiry warning for ยา / วัคซีน */}
      {expiringItems.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-amber-200 bg-white">
          <div className="flex items-center gap-2.5 border-b border-amber-200 bg-amber-50 px-5 py-3.5">
            <CalendarClock className="h-4 w-4 text-amber-700" />
            <h3 className="font-display text-sm font-semibold text-amber-900">
              แจ้งเตือนวันหมดอายุยาและวัคซีน ({expiringItems.length} รายการ)
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {expiringItems.slice(0, 5).map((item) => {
              const days = getDaysUntilExpiry(item.expiryDate);
              const expired = days !== null && days < 0;
              return (
                <div
                  key={`${item.code}-exp-${item.rowIndex}`}
                  className="flex flex-col gap-1 px-5 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <span className="font-medium text-slate-900">{item.name}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {item.category} · คงเหลือ {item.quantity} {item.unit}
                    </span>
                  </div>
                  <div
                    className={`text-xs font-semibold tabular-nums ${
                      expired ? 'text-red-600' : 'text-amber-700'
                    }`}
                  >
                    {expired
                      ? `หมดอายุแล้ว (${formatThaiDate(item.expiryDate)})`
                      : `เหลืออีก ${days} วัน (${formatThaiDate(item.expiryDate)})`}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              เปรียบเทียบสต็อกคงเหลือและการเบิกจ่ายตามหมวดหมู่
            </h3>
            <p className="text-xs text-slate-500">
              หน่วยนับรวมแยกตามประเภทวัสดุ ยา และวัคซีน
            </p>
          </div>
          {stock.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-400">
              ยังไม่มีข้อมูลในคลังวัสดุ
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryChartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="คงเหลือ" fill="#0f5132" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="เบิกจ่ายแล้ว" fill="#b4861e" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              รายการที่มีการเบิกจ่ายสูงสุด
            </h3>
            <p className="text-xs text-slate-500">
              จัดอันดับ 6 รายการแรกจากคำขอที่อนุมัติแล้ว
            </p>
          </div>
          {topDisbursedData.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-400">
              ยังไม่มีประวัติการอนุมัติเบิกจ่าย
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topDisbursedData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: any, _name: any, props: any) => [
                      `${Number(val).toLocaleString('th-TH')} ${props?.payload?.unit || ''}`,
                      props?.payload?.fullName || 'จำนวน',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="จำนวนที่เบิก" fill="#0f5132" radius={[0, 4, 4, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Recent Disbursements table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              {isAdmin ? 'คำขอเบิกจ่ายล่าสุด' : 'ประวัติการขอเบิกล่าสุดของฉัน'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(isAdmin ? 'approvals' : 'my-requests')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f5132] hover:underline whitespace-nowrap"
          >
            <span>ดูทั้งหมด</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentDisbursements.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-400">
            ยังไม่มีรายการเบิกจ่ายในระบบ
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">รหัสคำขอ</th>
                  <th className="px-4 py-2.5">วันที่</th>
                  <th className="px-4 py-2.5">รายการวัสดุ</th>
                  <th className="px-4 py-2.5 text-right">จำนวน</th>
                  <th className="px-4 py-2.5">ผู้ขอเบิก</th>
                  <th className="px-5 py-2.5">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentDisbursements.map((rec) => {
                  const statusColor =
                    rec.status === 'อนุมัติแล้ว'
                      ? 'text-emerald-700'
                      : rec.status === 'ไม่อนุมัติ'
                        ? 'text-red-600'
                        : rec.status === 'ยกเลิก'
                          ? 'text-slate-400'
                          : 'text-amber-700';
                  return (
                    <tr key={`${rec.requestId}-${rec.rowIndex}`} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {rec.requestId}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {formatThaiDate(rec.requestDate)} · {rec.requestTime}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {rec.itemName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {rec.quantity.toLocaleString('th-TH')} {rec.unit}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {rec.requesterName}
                      </td>
                      <td className={`px-5 py-3 text-xs font-semibold whitespace-nowrap ${statusColor}`}>
                        {rec.status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
