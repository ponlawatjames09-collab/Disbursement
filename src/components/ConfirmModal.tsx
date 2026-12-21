import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react';
import { ConfirmDialogState } from '../types';

interface ConfirmModalProps {
  dialog: ConfirmDialogState | null;
  isBusy: boolean;
  onClose: () => void;
}

export function ConfirmModal({ dialog, isBusy, onClose }: ConfirmModalProps) {
  if (!dialog || !dialog.open) return null;

  const tone = dialog.tone || 'primary';
  const Icon =
    tone === 'danger'
      ? Trash2
      : tone === 'warning'
        ? AlertTriangle
        : CheckCircle2;

  const iconClass =
    tone === 'danger'
      ? 'bg-red-50 text-red-600'
      : tone === 'warning'
        ? 'bg-amber-50 text-amber-600'
        : 'bg-emerald-50 text-emerald-700';

  const confirmBtnClass =
    tone === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white focus-visible:ring-red-500'
      : tone === 'warning'
        ? 'bg-amber-600 hover:bg-amber-700 text-white focus-visible:ring-amber-500'
        : 'bg-[#0f5132] hover:bg-[#0a3c24] text-white focus-visible:ring-emerald-700';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${iconClass}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <h3 id="confirm-modal-title" className="font-display text-lg font-semibold text-slate-900">
                {dialog.title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                {dialog.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="ปิดหน้าต่าง"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {dialog.details && dialog.details.length > 0 && (
          <ul className="mt-4 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            {dialog.details.map((line, i) => (
              <li key={i} className="leading-snug">
                {line}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            {dialog.cancelLabel || 'ยกเลิก'}
          </button>
          <button
            type="button"
            onClick={dialog.onConfirm}
            disabled={isBusy}
            className={`h-10 rounded-lg px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60 whitespace-nowrap ${confirmBtnClass}`}
          >
            {isBusy ? 'กำลังบันทึก...' : dialog.confirmLabel || 'ยืนยันดำเนินการ'}
          </button>
        </div>
      </div>
    </div>
  );
}
