import { Printer, X } from 'lucide-react';
import { formatThaiDateLong, OFFICE_NAME } from '../lib/sheetsConfig';
import { DisbursementRecord } from '../types';
import { OfficeLogo } from './OfficeLogo';

interface RequisitionSlipModalProps {
  records: DisbursementRecord[] | null;
  onClose: () => void;
}

export function RequisitionSlipModal({ records, onClose }: RequisitionSlipModalProps) {
  if (!records || records.length === 0) return null;

  const first = records[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 overflow-y-auto print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
    >
      <div className="print-slip w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl sm:p-10">
        {/* Non-print toolbar */}
        <div className="no-print mb-6 flex items-center justify-between border-b border-slate-200 pb-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            ตัวอย่างใบเบิกวัสดุราชการ
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0f5132] px-4 text-xs font-semibold text-white hover:bg-[#0a3c24]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>พิมพ์เอกสาร</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดตัวอย่าง"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable official form */}
        <div className="space-y-6 text-slate-900">
          <div className="flex flex-col items-center text-center gap-2 border-b-2 border-slate-900 pb-4">
            <OfficeLogo size="lg" />
            <h2 className="font-display text-xl font-bold">ใบเบิกวัสดุ / อุปกรณ์ / ยาและวัคซีน</h2>
            <p className="text-sm font-medium text-slate-700">{OFFICE_NAME}</p>
          </div>

          <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div>
              <span className="text-slate-500">เลขที่ใบเบิก: </span>
              <span className="font-mono font-semibold">{first.requestId}</span>
            </div>
            <div className="sm:text-right">
              <span className="text-slate-500">วันที่ขอเบิก: </span>
              <span className="font-medium">{formatThaiDateLong(first.requestDate)}</span>
            </div>
            <div>
              <span className="text-slate-500">ผู้ขอเบิก: </span>
              <span className="font-semibold">{first.requesterName}</span>
            </div>
            <div className="sm:text-right">
              <span className="text-slate-500">สถานะ: </span>
              <span className="font-semibold">{first.status}</span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-slate-500">วัตถุประสงค์ / สถานที่ใช้งาน: </span>
              <span>{first.purpose || '-'}</span>
            </div>
          </div>

          <table className="w-full border-collapse border border-slate-800 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-800 px-3 py-2 text-center w-12">ลำดับ</th>
                <th className="border border-slate-800 px-3 py-2 text-left">รายการวัสดุ</th>
                <th className="border border-slate-800 px-3 py-2 text-center w-24">หมวดหมู่</th>
                <th className="border border-slate-800 px-3 py-2 text-right w-24">จำนวนเบิก</th>
                <th className="border border-slate-800 px-3 py-2 text-center w-20">หน่วยนับ</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r, idx) => (
                <tr key={`${r.requestId}-${r.rowIndex}`}>
                  <td className="border border-slate-800 px-3 py-2 text-center font-mono">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-800 px-3 py-2">{r.itemName}</td>
                  <td className="border border-slate-800 px-3 py-2 text-center text-xs">
                    {r.category}
                  </td>
                  <td className="border border-slate-800 px-3 py-2 text-right font-mono font-semibold">
                    {r.quantity.toLocaleString('th-TH')}
                  </td>
                  <td className="border border-slate-800 px-3 py-2 text-center">{r.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {first.approverNote && (
            <p className="text-xs text-slate-700">
              <span className="font-semibold">หมายเหตุผู้อนุมัติ: </span>
              {first.approverNote}
            </p>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-1 gap-8 pt-10 text-center text-xs sm:grid-cols-3">
            <div className="space-y-1.5">
              <div className="mx-auto w-40 border-b border-dotted border-slate-700 pt-6" />
              <p>({first.requesterName})</p>
              <p className="font-semibold">ผู้ขอเบิก</p>
            </div>
            <div className="space-y-1.5">
              <div className="mx-auto w-40 border-b border-dotted border-slate-700 pt-6" />
              <p>({first.approverName || '................................'})</p>
              <p className="font-semibold">ผู้อนุมัติจ่าย</p>
            </div>
            <div className="space-y-1.5">
              <div className="mx-auto w-40 border-b border-dotted border-slate-700 pt-6" />
              <p>(................................)</p>
              <p className="font-semibold">ผู้รับของ / ผู้จ่ายพัสดุ</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
