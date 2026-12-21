import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  COMMON_UNITS,
  downloadCsv,
  formatThaiDate,
  generateItemCode,
  getExpiryStatus,
  getNowDate,
  getNowTime,
  getStockPercent,
  isLowStock,
  isOutOfStock,
  MATERIAL_CATEGORIES,
} from '../lib/sheetsConfig';
import { AppUser, MaterialCategory, StockItem } from '../types';

interface StockViewProps {
  currentUser: AppUser;
  stock: StockItem[];
  externalAction: { type: 'add' } | { type: 'restock'; item: StockItem } | null;
  onClearExternalAction: () => void;
  onAddStock: (item: Omit<StockItem, 'rowIndex'>) => void;
  onUpdateStock: (item: StockItem, actionLabel?: string, detail?: string) => void;
  onDeleteStock: (item: StockItem) => void;
}

export function StockView({
  currentUser,
  stock,
  externalAction,
  onClearExternalAction,
  onAddStock,
  onUpdateStock,
  onDeleteStock,
}: StockViewProps) {
  const isAdmin = currentUser.role === 'admin';

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MaterialCategory>('all');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // Modal state
  const [modalMode, setModalMode] = useState<'add' | 'edit' | 'restock' | null>(null);
  const [activeItem, setActiveItem] = useState<StockItem | null>(null);

  // Form fields
  const [formDate, setFormDate] = useState(getNowDate());
  const [formTime, setFormTime] = useState(getNowTime());
  const [formName, setFormName] = useState('');
  const [formQty, setFormQty] = useState('');
  const [formInitQty, setFormInitQty] = useState('');
  const [formCategory, setFormCategory] = useState<MaterialCategory>('วัสดุสำนักงาน');
  const [formUnit, setFormUnit] = useState('ชิ้น');
  const [formExpiry, setFormExpiry] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const openAddModal = () => {
    setModalMode('add');
    setActiveItem(null);
    setFormDate(getNowDate());
    setFormTime(getNowTime());
    setFormName('');
    setFormQty('');
    setFormInitQty('');
    setFormCategory('วัสดุสำนักงาน');
    setFormUnit('ชิ้น');
    setFormExpiry('');
    setFormLocation('');
    setFormNote('');
    setFormError(null);
  };

  const openEditModal = (item: StockItem) => {
    setModalMode('edit');
    setActiveItem(item);
    setFormDate(item.date || getNowDate());
    setFormTime(item.time || getNowTime());
    setFormName(item.name);
    setFormQty(String(item.quantity));
    setFormInitQty(String(item.initialQuantity));
    setFormCategory(item.category);
    setFormUnit(item.unit);
    setFormExpiry(item.expiryDate);
    setFormLocation(item.location);
    setFormNote(item.note);
    setFormError(null);
  };

  const openRestockModal = (item: StockItem) => {
    setModalMode('restock');
    setActiveItem(item);
    setFormDate(getNowDate());
    setFormTime(getNowTime());
    setFormName(item.name);
    setFormQty('');
    setFormInitQty(String(item.initialQuantity));
    setFormCategory(item.category);
    setFormUnit(item.unit);
    setFormExpiry(item.expiryDate);
    setFormLocation(item.location);
    setFormNote('');
    setFormError(null);
  };

  useEffect(() => {
    if (!externalAction || !isAdmin) return;
    if (externalAction.type === 'add') {
      openAddModal();
    } else if (externalAction.type === 'restock') {
      openRestockModal(externalAction.item);
    }
    onClearExternalAction();
  }, [externalAction, isAdmin, onClearExternalAction]);

  const filteredStock = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stock.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (onlyLowStock && !isLowStock(item)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.addedBy.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q)
      );
    });
  }, [stock, query, categoryFilter, onlyLowStock]);

  const lowCount = useMemo(() => stock.filter(isLowStock).length, [stock]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (modalMode === 'add') {
      const qtyNum = Number(formQty);
      if (!formName.trim()) {
        setFormError('กรุณากรอกชื่อวัสดุ');
        return;
      }
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        setFormError('กรุณากรอกจำนวนที่มากกว่า 0');
        return;
      }
      const newItem: Omit<StockItem, 'rowIndex'> = {
        date: getNowDate(),
        time: getNowTime(),
        name: formName.trim(),
        quantity: qtyNum,
        addedBy: currentUser.fullName, // Auto-filled logged-in Admin name
        category: formCategory,
        unit: formUnit.trim() || 'ชิ้น',
        initialQuantity: qtyNum,
        expiryDate: formExpiry.trim(),
        location: formLocation.trim(),
        note: formNote.trim(),
        code: generateItemCode(formCategory, stock.length),
      };
      onAddStock(newItem);
      setModalMode(null);
      return;
    }

    if (modalMode === 'edit' && activeItem) {
      const qtyNum = Number(formQty);
      const initNum = Number(formInitQty);
      if (!formName.trim()) {
        setFormError('กรุณากรอกชื่อวัสดุ');
        return;
      }
      if (!Number.isFinite(qtyNum) || qtyNum < 0) {
        setFormError('จำนวนคงเหลือต้องไม่ติดลบ');
        return;
      }
      if (!Number.isFinite(initNum) || initNum <= 0) {
        setFormError('จำนวนตั้งต้นต้องมากกว่า 0');
        return;
      }
      onUpdateStock(
        {
          ...activeItem,
          name: formName.trim(),
          quantity: qtyNum,
          initialQuantity: Math.max(initNum, qtyNum),
          category: formCategory,
          unit: formUnit.trim() || 'ชิ้น',
          expiryDate: formExpiry.trim(),
          location: formLocation.trim(),
          note: formNote.trim(),
        },
        'แก้ไขรายการวัสดุ',
        `ปรับปรุงข้อมูล ${formName.trim()} (คงเหลือ ${qtyNum}/${Math.max(initNum, qtyNum)} ${formUnit.trim() || 'ชิ้น'})`
      );
      setModalMode(null);
      return;
    }

    if (modalMode === 'restock' && activeItem) {
      const addQty = Number(formQty);
      if (!Number.isFinite(addQty) || addQty <= 0) {
        setFormError('กรุณากรอกจำนวนที่รับเข้าเพิ่มมากกว่า 0');
        return;
      }
      const nextQty = activeItem.quantity + addQty;
      const nextInit = Math.max(activeItem.initialQuantity + addQty, nextQty);
      onUpdateStock(
        {
          ...activeItem,
          date: getNowDate(),
          time: getNowTime(),
          quantity: nextQty,
          initialQuantity: nextInit,
          addedBy: currentUser.fullName,
          expiryDate: formExpiry.trim() || activeItem.expiryDate,
          note: formNote.trim() || activeItem.note,
        },
        'เติมสต็อกเข้าคลัง',
        `รับเข้าเพิ่ม +${addQty} ${activeItem.unit} (คงเหลือใหม่ ${nextQty}/${nextInit})`
      );
      setModalMode(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `stock-banhong-${getNowDate()}.csv`,
      [
        'รหัสวัสดุ',
        'วันที่',
        'เวลา',
        'ชื่อวัสดุ',
        'หมวดหมู่',
        'คงเหลือ',
        'จำนวนตั้งต้น',
        'สัดส่วน (%)',
        'หน่วยนับ',
        'วันหมดอายุ',
        'จุดจัดเก็บ',
        'ผู้เพิ่ม',
        'หมายเหตุ',
      ],
      filteredStock.map((s) => [
        s.code,
        s.date,
        s.time,
        s.name,
        s.category,
        s.quantity,
        s.initialQuantity,
        getStockPercent(s),
        s.unit,
        s.expiryDate,
        s.location,
        s.addedBy,
        s.note,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            คลังวัสดุและครุภัณฑ์
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            ข้อมูลซิงค์ตรงจากแผ่นงาน <span className="font-mono text-slate-700">stock</span> ·
            แจ้งเตือนสีแดงกระพริบเมื่อคงเหลือน้อยกว่า 20%
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredStock.length === 0}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>ส่งออก CSV</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0f5132] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0a3c24] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>เพิ่มวัสดุใหม่</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อวัสดุ รหัส จุดจัดเก็บ หรือชื่อผู้เพิ่ม..."
              className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>

          <button
            type="button"
            onClick={() => setOnlyLowStock((prev) => !prev)}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              onlyLowStock
                ? 'border-red-500 bg-red-600 text-white'
                : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>แสดงเฉพาะใกล้หมด &lt; 20% ({lowCount})</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(['all', ...MATERIAL_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`h-8 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[#0f5132] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {cat === 'all' ? 'ทั้งหมด' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block">
        {filteredStock.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              {stock.length === 0 ? 'ยังไม่มีรายการวัสดุในคลัง' : 'ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา'}
            </p>
            {isAdmin && stock.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0f5132] px-4 text-xs font-semibold text-white hover:bg-[#0a3c24]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>เพิ่มรายการแรก</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3">วันที่/เวลา</th>
                  <th className="px-4 py-3">ชื่อวัสดุ</th>
                  <th className="px-3 py-3">หมวดหมู่</th>
                  <th className="px-3 py-3 text-right">คงเหลือ</th>
                  <th className="px-3 py-3 text-right">ตั้งต้น</th>
                  <th className="px-3 py-3 text-right">ร้อยละ</th>
                  <th className="px-3 py-3">ผู้เพิ่ม</th>
                  <th className="px-3 py-3">วันหมดอายุ</th>
                  {isAdmin && <th className="px-4 py-3 text-right">จัดการ</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStock.map((item) => {
                  const low = isLowStock(item);
                  const out = isOutOfStock(item);
                  const pct = getStockPercent(item);
                  const expStatus = getExpiryStatus(item.expiryDate);

                  return (
                    <tr
                      key={`${item.code}-${item.rowIndex}`}
                      className={
                        low ? 'animate-low-stock-row' : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        <div>{formatThaiDate(item.date)}</div>
                        <div className="text-slate-400">{item.time || '-'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className={`font-semibold ${low ? 'animate-low-stock-text' : 'text-slate-900'}`}>
                          {item.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          <span className="font-mono">{item.code}</span>
                          {item.location ? ` · ${item.location}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {item.category}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                          low ? 'font-bold animate-low-stock-text' : 'font-semibold text-slate-900'
                        }`}
                      >
                        {item.quantity.toLocaleString('th-TH')} {item.unit}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {item.initialQuantity.toLocaleString('th-TH')}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div
                          className={`font-mono text-xs font-bold tabular-nums ${
                            low ? 'animate-low-stock-text' : 'text-emerald-700'
                          }`}
                        >
                          {pct}% {out ? 'หมด' : low ? 'วิกฤต' : ''}
                        </div>
                        <div className="mt-1 h-1.5 w-16 ml-auto overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${
                              low ? 'bg-red-600' : 'bg-[#0f5132]'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {item.addedBy || '-'}
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap tabular-nums">
                        {item.expiryDate ? (
                          <span
                            className={
                              expStatus === 'expired'
                                ? 'font-semibold text-red-600'
                                : expStatus === 'soon'
                                  ? 'font-semibold text-amber-700'
                                  : 'text-slate-600'
                            }
                          >
                            {formatThaiDate(item.expiryDate)}
                            {expStatus === 'expired'
                              ? ' (หมดอายุ)'
                              : expStatus === 'soon'
                                ? ' (ใกล้หมดอายุ)'
                                : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openRestockModal(item)}
                              title="เติมสต็อก"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-emerald-700 hover:bg-emerald-50"
                            >
                              <PackagePlus className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              title="แก้ไขรายการ"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteStock(item)}
                              title="ลบรายการ"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mobile stacked cards */}
      <div className="space-y-3 md:hidden">
        {filteredStock.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
            {stock.length === 0 ? 'ยังไม่มีรายการวัสดุในคลัง' : 'ไม่พบรายการที่ค้นหา'}
          </div>
        ) : (
          filteredStock.map((item) => {
            const low = isLowStock(item);
            const out = isOutOfStock(item);
            const pct = getStockPercent(item);
            return (
              <article
                key={`${item.code}-mob-${item.rowIndex}`}
                className={`rounded-xl border p-4 ${
                  low
                    ? 'border-red-300 animate-low-stock-row'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className={`text-sm font-semibold ${low ? 'animate-low-stock-text' : 'text-slate-900'}`}>
                      {item.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span className="font-mono">{item.code}</span> · {item.category}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-mono text-base font-bold tabular-nums ${low ? 'animate-low-stock-text' : 'text-slate-900'}`}>
                      {item.quantity.toLocaleString('th-TH')} {item.unit}
                    </div>
                    <div className={`text-xs font-semibold tabular-nums ${low ? 'animate-low-stock-text' : 'text-emerald-700'}`}>
                      {pct}% {out ? 'หมดสต็อก' : low ? 'ต่ำกว่า 20%' : 'ปกติ'}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>ตั้งต้น {item.initialQuantity} {item.unit}</span>
                  <span>·</span>
                  <span>ผู้เพิ่ม: {item.addedBy || '-'}</span>
                  <span>·</span>
                  <span>{formatThaiDate(item.date)}</span>
                </div>

                {isAdmin && (
                  <div className="mt-3 flex items-center gap-2 border-t border-slate-200/70 pt-3">
                    <button
                      type="button"
                      onClick={() => openRestockModal(item)}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0f5132] text-xs font-semibold text-white"
                    >
                      <PackagePlus className="h-3.5 w-3.5" />
                      <span>เติมสต็อก</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>แก้ไข</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteStock(item)}
                      aria-label="ลบรายการ"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Add / Edit / Restock Modal (Admin only) */}
      {modalMode && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {modalMode === 'add'
                    ? 'เพิ่มวัสดุเข้าคลัง'
                    : modalMode === 'restock'
                      ? `เติมสต็อก: ${activeItem?.name}`
                      : `แก้ไขรายการวัสดุ: ${activeItem?.code}`}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  บันทึกข้อมูลลงแผ่นงาน <span className="font-mono">stock</span> ใน Google Sheets
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4">
              {/* Auto-filled immutable metadata row */}
              <div className="grid grid-cols-3 gap-2 rounded-lg border border-emerald-200 bg-[#edf7f1] p-3 text-xs">
                <div>
                  <span className="block text-emerald-800">วันที่</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatThaiDate(formDate)}
                  </span>
                </div>
                <div>
                  <span className="block text-emerald-800">เวลา</span>
                  <span className="font-mono font-semibold text-slate-900">{formTime}</span>
                </div>
                <div>
                  <span className="block text-emerald-800">ผู้เพิ่ม (อัตโนมัติ)</span>
                  <span className="font-semibold text-slate-900 truncate block">
                    {currentUser.fullName}
                  </span>
                </div>
              </div>

              {modalMode === 'restock' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
                    <span className="text-slate-600">จำนวนคงเหลือปัจจุบัน</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {activeItem?.quantity.toLocaleString('th-TH')} {activeItem?.unit}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">
                      จำนวนที่รับเข้าเพิ่ม ({activeItem?.unit}) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={formQty}
                      onChange={(e) => setFormQty(e.target.value)}
                      placeholder="เช่น 50"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">
                      วันหมดอายุล็อตใหม่ (ถ้ามี)
                    </label>
                    <input
                      type="date"
                      value={formExpiry}
                      onChange={(e) => setFormExpiry(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">หมายเหตุ</label>
                    <input
                      type="text"
                      value={formNote}
                      onChange={(e) => setFormNote(e.target.value)}
                      placeholder="เช่น เลขที่ใบส่งของ หรือล็อตวัคซีน"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      ชื่อวัสดุ <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="เช่น วัคซีนป้องกันโรคปากและเท้าเปื่อย / กระดาษ A4"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">หมวดหมู่</label>
                    <select
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value as MaterialCategory)}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    >
                      {MATERIAL_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">หน่วยนับ</label>
                    <input
                      list="common-units-list"
                      type="text"
                      value={formUnit}
                      onChange={(e) => setFormUnit(e.target.value)}
                      placeholder="ชิ้น / ขวด / โดส"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                    <datalist id="common-units-list">
                      {COMMON_UNITS.map((u) => (
                        <option key={u} value={u} />
                      ))}
                    </datalist>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">
                      {modalMode === 'add' ? 'จำนวนที่เพิ่ม' : 'จำนวนคงเหลือ'}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min={modalMode === 'add' ? '1' : '0'}
                      step="1"
                      value={formQty}
                      onChange={(e) => setFormQty(e.target.value)}
                      placeholder="เช่น 100"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>

                  {modalMode === 'edit' && (
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        จำนวนตั้งต้น (ฐานคิด 20%)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={formInitQty}
                        onChange={(e) => setFormInitQty(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">
                      วันหมดอายุ (แนะนำสำหรับยา/วัคซีน)
                    </label>
                    <input
                      type="date"
                      value={formExpiry}
                      onChange={(e) => setFormExpiry(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>

                  <div className={`space-y-1 ${modalMode === 'add' ? 'sm:col-span-2' : ''}`}>
                    <label className="block text-xs font-medium text-slate-700">จุดจัดเก็บ</label>
                    <input
                      type="text"
                      value={formLocation}
                      onChange={(e) => setFormLocation(e.target.value)}
                      placeholder="เช่น ตู้เย็นวัคซีน 1 / ชั้นวางวัสดุสำนักงาน"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">หมายเหตุ</label>
                    <input
                      type="text"
                      value={formNote}
                      onChange={(e) => setFormNote(e.target.value)}
                      placeholder="รายละเอียดเพิ่มเติม เช่น เลขล็อตหรือขนาดบรรจุ"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>
                </div>
              )}

              {formError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="h-10 rounded-lg bg-[#0f5132] px-5 text-sm font-semibold text-white hover:bg-[#0a3c24]"
                >
                  {modalMode === 'add'
                    ? 'บันทึกเข้าคลัง'
                    : modalMode === 'restock'
                      ? 'ยืนยันการเติมสต็อก'
                      : 'บันทึกการแก้ไข'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
