import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Printer,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import {
  downloadCsv,
  formatThaiDate,
  getNowDate,
} from '../lib/sheetsConfig';
import {
  AppUser,
  DisbursementRecord,
  DisbursementStatus,
} from '../types';

interface DisbursementHistoryViewProps {
  mode: 'approvals' | 'my-requests';
  currentUser: AppUser;
  disbursements: DisbursementRecord[];
  onApprove: (record: DisbursementRecord, note: string) => void;
  onReject: (record: DisbursementRecord, note: string) => void;
  onCancel: (record: DisbursementRecord) => void;
  onPrintSlip: (records: DisbursementRecord[]) => void;
}

const STATUS_TABS: ('all' | DisbursementStatus)[] = [
  'all',
  'รออนุมัติ',
  'อนุมัติแล้ว',
  'ไม่อนุมัติ',
  'ยกเลิก',
];

export function DisbursementHistoryView({
  mode,
  currentUser,
  disbursements,
  onApprove,
  onReject,
  onCancel,
  onPrintSlip,
}: DisbursementHistoryViewProps) {
  const isApprovals = mode === 'approvals' && currentUser.role === 'admin';
  const [statusFilter, setStatusFilter] = useState<'all' | DisbursementStatus>(
    isApprovals ? 'รออนุมัติ' : 'all'
  );
  const [query, setQuery] = useState('');

  // Optional note modal for approve/reject
  const [reviewModal, setReviewModal] = useState<{
    action: 'approve' | 'reject';
    record: DisbursementRecord;
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  const scopedRecords = useMemo(() => {
    const base = isApprovals
      ? disbursements
      : disbursements.filter(
          (d) => d.requesterUsername.toLowerCase() === currentUser.username.toLowerCase()
        );
    return [...base].reverse();
  }, [disbursements, isApprovals, currentUser.username]);

  const countsByStatus = useMemo(() => {
    const counts: Record<string, number> = { all: scopedRecords.length };
    for (const r of scopedRecords) {
      counts[r.status] = (counts[r.status] || 0) + 1;
    }
    return counts;
  }, [scopedRecords]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedRecords.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.requestId.toLowerCase().includes(q) ||
        r.itemName.toLowerCase().includes(q) ||
        r.requesterName.toLowerCase().includes(q) ||
        r.purpose.toLowerCase().includes(q)
      );
    });
  }, [scopedRecords, statusFilter, query]);

  const handlePrintGroup = (requestId: string) => {
    const group = disbursements.filter((d) => d.requestId === requestId);
    if (group.length > 0) onPrintSlip(group);
  };

  const handleExportCsv = () => {
    downloadCsv(
      `disbursements-${getNowDate()}.csv`,
      [
        'รหัสคำขอ',
        'วันที่ขอ',
        'เวลา',
        'รหัสวัสดุ',
        'ชื่อวัสดุ',
        'หมวดหมู่',
        'จำนวน',
        'หน่วยนับ',
        'ผู้ขอเบิก',
        'วัตถุประสงค์',
        'สถานะ',
        'ผู้อนุมัติ',
        'วันที่ดำเนินการ',
        'หมายเหตุผู้อนุมัติ',
      ],
      filtered.map((r) => [
        r.requestId,
        r.requestDate,
        r.requestTime,
        r.itemCode,
        r.itemName,
        r.category,
        r.quantity,
        r.unit,
        r.requesterName,
        r.purpose,
        r.status,
        r.approverName,
        r.actionDate,
        r.approverNote,
      ])
    );
  };

  const confirmReview = () => {
    if (!reviewModal) return;
    if (reviewModal.action === 'approve') {
      onApprove(reviewModal.record, reviewNote);
    } else {
      onReject(reviewModal.record, reviewNote);
    }
    setReviewModal(null);
    setReviewNote('');
  };

  const statusTextClass = (status: DisbursementStatus) => {
    if (status === 'อนุมัติแล้ว') return 'text-emerald-700';
    if (status === 'ไม่อนุมัติ') return 'text-red-600';
    if (status === 'ยกเลิก') return 'text-slate-400';
    return 'text-amber-700';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            {isApprovals ? 'อนุมัติคำขอเบิกจ่าย' : 'สถานะการเบิกของฉัน'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {isApprovals
              ? 'เมื่อกดอนุมัติ ระบบจะตัดยอดคงเหลือในแผ่นงาน stock โดยอัตโนมัติ'
              : 'ติดตามผลการพิจารณาคำขอเบิกและพิมพ์ใบเบิกวัสดุราชการ'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="inline-flex h-10 items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:self-auto whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>ส่งออก CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหารหัสคำขอ ชื่อวัสดุ ผู้เบิก หรือวัตถุประสงค์..."
            className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`h-8 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab
                  ? 'bg-[#0f5132] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {tab === 'all' ? 'ทั้งหมด' : tab} ({countsByStatus[tab] || 0})
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-400">
            ไม่มีรายการคำขอเบิกในหมวดนี้
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3">รหัสคำขอ / วันที่</th>
                  <th className="px-4 py-3">รายการวัสดุ</th>
                  <th className="px-3 py-3 text-right">จำนวน</th>
                  <th className="px-3 py-3">ผู้ขอเบิก</th>
                  <th className="px-3 py-3">วัตถุประสงค์</th>
                  <th className="px-3 py-3">สถานะ / ผู้อนุมัติ</th>
                  <th className="px-4 py-3 text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((rec) => (
                  <tr key={`${rec.requestId}-${rec.rowIndex}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-slate-800">
                        {rec.requestId}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {formatThaiDate(rec.requestDate)} · {rec.requestTime}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{rec.itemName}</div>
                      <div className="text-xs text-slate-500">{rec.category}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {rec.quantity.toLocaleString('th-TH')} {rec.unit}
                    </td>
                    <td className="px-3 py-3 text-slate-700 whitespace-nowrap">
                      {rec.requesterName}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 max-w-[200px]">
                      <p className="line-clamp-2">{rec.purpose || '-'}</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className={`text-xs font-semibold ${statusTextClass(rec.status)}`}>
                        {rec.status}
                      </div>
                      {rec.approverName && (
                        <div className="text-[11px] text-slate-400">
                          โดย {rec.approverName}
                        </div>
                      )}
                      {rec.approverNote && (
                        <div className="text-[11px] text-slate-500 italic max-w-[160px] truncate">
                          หมายเหตุ: {rec.approverNote}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {isApprovals && rec.status === 'รออนุมัติ' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNote('');
                                setReviewModal({ action: 'approve', record: rec });
                              }}
                              className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0f5132] px-2.5 text-xs font-semibold text-white hover:bg-[#0a3c24]"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>อนุมัติ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNote('');
                                setReviewModal({ action: 'reject', record: rec });
                              }}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>ไม่อนุมัติ</span>
                            </button>
                          </>
                        )}

                        {!isApprovals && rec.status === 'รออนุมัติ' && (
                          <button
                            type="button"
                            onClick={() => onCancel(rec)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            ยกเลิก
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handlePrintGroup(rec.requestId)}
                          title="พิมพ์ใบเบิกวัสดุ"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mobile stacked cards */}
      <div className="space-y-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-400">
            ไม่มีรายการคำขอเบิกในหมวดนี้
          </div>
        ) : (
          filtered.map((rec) => (
            <article
              key={`${rec.requestId}-mob-${rec.rowIndex}`}
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs text-slate-500">{rec.requestId}</span>
                  <h3 className="text-sm font-semibold text-slate-900">{rec.itemName}</h3>
                </div>
                <span className={`text-xs font-semibold shrink-0 ${statusTextClass(rec.status)}`}>
                  {rec.status}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>ผู้เบิก: {rec.requesterName}</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {rec.quantity} {rec.unit}
                </span>
              </div>

              <p className="text-xs text-slate-500">
                {formatThaiDate(rec.requestDate)} · {rec.purpose || '-'}
              </p>

              {rec.approverNote && (
                <p className="rounded bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
                  หมายเหตุผู้อนุมัติ: {rec.approverNote}
                </p>
              )}

              <div className="flex items-center gap-2 border-t border-slate-100 pt-2.5">
                {isApprovals && rec.status === 'รออนุมัติ' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewNote('');
                        setReviewModal({ action: 'approve', record: rec });
                      }}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-[#0f5132] text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>อนุมัติ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewNote('');
                        setReviewModal({ action: 'reject', record: rec });
                      }}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-600"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>ไม่อนุมัติ</span>
                    </button>
                  </>
                )}
                {!isApprovals && rec.status === 'รออนุมัติ' && (
                  <button
                    type="button"
                    onClick={() => onCancel(rec)}
                    className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700"
                  >
                    ยกเลิกคำขอ
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handlePrintGroup(rec.requestId)}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>ใบเบิก</span>
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Review Note Modal */}
      {reviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {reviewModal.action === 'approve'
                    ? 'ยืนยันการอนุมัติเบิกจ่าย'
                    : 'ปฏิเสธคำขอเบิกวัสดุ'}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {reviewModal.record.requestId} · {reviewModal.record.itemName} (
                  {reviewModal.record.quantity} {reviewModal.record.unit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reviewModal.action === 'approve' && (
              <div className="rounded-lg border border-emerald-200 bg-[#edf7f1] px-3.5 py-2.5 text-xs text-emerald-900">
                เมื่ออนุมัติ ระบบจะตัดจำนวนคงเหลือ <span className="font-semibold">{reviewModal.record.quantity} {reviewModal.record.unit}</span> ออกจากแผ่นงาน <span className="font-mono">stock</span> และบันทึกชื่อคุณ (<span className="font-semibold">{currentUser.fullName}</span>) เป็นผู้อนุมัติอัตโนมัติ
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                หมายเหตุผู้อนุมัติ {reviewModal.action === 'reject' ? '(แนะนำให้ระบุเหตุผล)' : '(ไม่บังคับ)'}
              </label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={
                  reviewModal.action === 'approve'
                    ? 'เช่น มารับของได้ที่ห้องคลังพัสดุ'
                    : 'เช่น สต็อกสำรองไว้สำหรับภารกิจฉุกเฉิน'
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0f5132] focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={confirmReview}
                className={`h-10 rounded-lg px-5 text-sm font-semibold text-white ${
                  reviewModal.action === 'approve'
                    ? 'bg-[#0f5132] hover:bg-[#0a3c24]'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {reviewModal.action === 'approve' ? 'อนุมัติและตัดสต็อก' : 'ยืนยันไม่อนุมัติ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
