import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  generateRequestId,
  getNowDate,
  getNowTime,
  isLowStock,
  MATERIAL_CATEGORIES,
} from '../lib/sheetsConfig';
import {
  AppUser,
  CartItem,
  DisbursementRecord,
  MaterialCategory,
  StockItem,
} from '../types';

interface DisburseViewProps {
  currentUser: AppUser;
  stock: StockItem[];
  disbursements: DisbursementRecord[];
  onSubmitBatch: (records: Omit<DisbursementRecord, 'rowIndex'>[]) => void;
}

export function DisburseView({
  currentUser,
  stock,
  disbursements,
  onSubmitBatch,
}: DisburseViewProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MaterialCategory>('all');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [purpose, setPurpose] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Sum pending requested quantities per item so user sees accurate warning
  const pendingQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of disbursements) {
      if (d.status !== 'รออนุมัติ') continue;
      const key = d.itemCode || d.itemName.toLowerCase();
      map.set(key, (map.get(key) || 0) + d.quantity);
    }
    return map;
  }, [disbursements]);

  const filteredStock = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stock.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [stock, query, categoryFilter]);

  const getCartQty = (item: StockItem) =>
    cart.find((c) => c.stockItem.code === item.code && c.stockItem.rowIndex === item.rowIndex)
      ?.quantity || 0;

  const addToCart = (item: StockItem) => {
    setFormError(null);
    if (item.quantity <= 0) return;
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.stockItem.code === item.code && c.stockItem.rowIndex === item.rowIndex
      );
      if (idx >= 0) {
        const next = [...prev];
        if (next[idx].quantity < item.quantity) {
          next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        }
        return next;
      }
      return [...prev, { stockItem: item, quantity: 1 }];
    });
  };

  const updateCartQty = (item: StockItem, nextQty: number) => {
    setFormError(null);
    if (nextQty <= 0) {
      setCart((prev) =>
        prev.filter(
          (c) => !(c.stockItem.code === item.code && c.stockItem.rowIndex === item.rowIndex)
        )
      );
      return;
    }
    const clamped = Math.min(item.quantity, nextQty);
    setCart((prev) =>
      prev.map((c) =>
        c.stockItem.code === item.code && c.stockItem.rowIndex === item.rowIndex
          ? { ...c, quantity: clamped }
          : c
      )
    );
  };

  const removeFromCart = (item: StockItem) => {
    setCart((prev) =>
      prev.filter(
        (c) => !(c.stockItem.code === item.code && c.stockItem.rowIndex === item.rowIndex)
      )
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (cart.length === 0) {
      setFormError('กรุณาเลือกวัสดุอย่างน้อย 1 รายการก่อนส่งคำขอเบิก');
      return;
    }
    if (!purpose.trim()) {
      setFormError('กรุณาระบุวัตถุประสงค์หรือสถานที่ใช้งาน');
      return;
    }

    const requestId = generateRequestId();
    const requestDate = getNowDate();
    const requestTime = getNowTime();

    const records: Omit<DisbursementRecord, 'rowIndex'>[] = cart.map((c) => ({
      requestId,
      requestDate,
      requestTime,
      itemCode: c.stockItem.code,
      itemName: c.stockItem.name,
      category: c.stockItem.category,
      quantity: c.quantity,
      unit: c.stockItem.unit,
      requesterName: currentUser.fullName,
      requesterUsername: currentUser.username,
      purpose: purpose.trim(),
      status: 'รออนุมัติ',
      approverName: '',
      actionDate: '',
      approverNote: '',
    }));

    onSubmitBatch(records);
    setCart([]);
    setPurpose('');
  };

  const totalUnitsInCart = cart.reduce((acc, c) => acc + c.quantity, 0);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-semibold text-slate-900">
          ขอเบิกวัสดุและเวชภัณฑ์
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          เลือกได้หลายรายการพร้อมกันในใบขอเบิกเดียว ระบบจะส่งคำขอให้ผู้ดูแลระบบ (Admin) ตรวจสอบและอนุมัติ
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Left: Item catalog */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหาชื่อวัสดุ ยา วัคซีน หรือรหัส..."
                className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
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

          {filteredStock.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500">
              {stock.length === 0 ? 'ยังไม่มีรายการวัสดุให้เบิกในคลัง' : 'ไม่พบรายการวัสดุที่ค้นหา'}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredStock.map((item) => {
                const inCartQty = getCartQty(item);
                const low = isLowStock(item);
                const out = item.quantity <= 0;
                const pendingQty =
                  pendingQtyMap.get(item.code) ??
                  pendingQtyMap.get(item.name.toLowerCase()) ??
                  0;

                return (
                  <article
                    key={`${item.code}-${item.rowIndex}`}
                    className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                      out
                        ? 'border-slate-200 bg-slate-50 opacity-75'
                        : inCartQty > 0
                          ? 'border-[#0f5132] bg-[#edf7f1]/40'
                          : low
                            ? 'border-red-300 bg-white'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className={`text-sm font-semibold leading-snug ${low && !out ? 'animate-low-stock-text' : 'text-slate-900'}`}>
                          {item.name}
                        </h3>
                        <span className="font-mono text-xs text-slate-400 shrink-0">
                          {item.code}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.category}
                        {item.location ? ` · ${item.location}` : ''}
                      </p>

                      <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-2.5">
                        <span className="text-xs text-slate-500">คงเหลือในคลัง</span>
                        <span
                          className={`font-mono text-sm font-bold tabular-nums ${
                            out || low ? 'animate-low-stock-text' : 'text-slate-900'
                          }`}
                        >
                          {item.quantity.toLocaleString('th-TH')} {item.unit}
                        </span>
                      </div>

                      {pendingQty > 0 && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>มีคำขอรออนุมัติอยู่แล้ว {pendingQty} {item.unit}</span>
                        </p>
                      )}
                    </div>

                    <div className="mt-4">
                      {out ? (
                        <button
                          type="button"
                          disabled
                          className="h-9 w-full rounded-lg border border-slate-200 bg-slate-100 text-xs font-medium text-slate-500 cursor-not-allowed"
                        >
                          สินค้าหมดสต็อก
                        </button>
                      ) : inCartQty > 0 ? (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item, inCartQty - 1)}
                            aria-label="ลดจำนวน"
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={item.quantity}
                            value={inCartQty}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10);
                              if (!Number.isNaN(parsed)) updateCartQty(item, parsed);
                            }}
                            className="h-9 w-20 rounded-lg border border-slate-300 bg-white text-center font-mono text-sm font-semibold tabular-nums focus:border-[#0f5132] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => updateCartQty(item, inCartQty + 1)}
                            disabled={inCartQty >= item.quantity}
                            aria-label="เพิ่มจำนวน"
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addToCart(item)}
                          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#0f5132] bg-white text-xs font-semibold text-[#0f5132] transition-colors hover:bg-[#edf7f1]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>เพิ่มลงรายการเบิก</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Requisition Cart */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20">
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#0f5132]" />
                <h3 className="font-display text-base font-semibold text-slate-900">
                  รายการที่เลือกเบิก
                </h3>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                {cart.length} รายการ · {totalUnitsInCart} หน่วย
              </span>
            </div>

            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              ผู้ขอเบิก: <span className="font-semibold text-slate-900">{currentUser.fullName}</span>
              {currentUser.nickname ? ` (${currentUser.nickname})` : ''}
            </div>

            {cart.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-400">
                ยังไม่ได้เลือกรายการวัสดุ กดปุ่ม &ldquo;เพิ่มลงรายการเบิก&rdquo; ทางด้านซ้าย
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                {cart.map((c) => (
                  <li
                    key={`${c.stockItem.code}-${c.stockItem.rowIndex}`}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{c.stockItem.name}</p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        {c.quantity} {c.stockItem.unit} (คงเหลือ {c.stockItem.quantity})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(c.stockItem)}
                      aria-label={`ลบ ${c.stockItem.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-1.5">
              <label htmlFor="disburse-purpose" className="block text-xs font-medium text-slate-700">
                วัตถุประสงค์ / สถานที่ใช้งาน <span className="text-red-500">*</span>
              </label>
              <textarea
                id="disburse-purpose"
                rows={3}
                value={purpose}
                onChange={(e) => {
                  setPurpose(e.target.value);
                  setFormError(null);
                }}
                placeholder="เช่น ออกหน่วยฉีดวัคซีนป้องกันโรคพิษสุนัขบ้า ต.บ้านโฮ่ง หรือใช้ภายในสำนักงาน"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            {formError && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={cart.length === 0}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0f5132] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0a3c24] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>ส่งคำขอเบิกวัสดุ</span>
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
