import { formatThaiDate } from '../lib/sheetsConfig';
import { ActivityLog } from '../types';

interface LogsViewProps {
  logs: ActivityLog[];
}

export function LogsView({ logs }: LogsViewProps) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-semibold text-slate-900">
          ประวัติการใช้งานระบบ
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          บันทึกการเพิ่มสต็อก การอนุมัติเบิกจ่าย และการจัดการสิทธิ์ย้อนหลังในแผ่นงาน{' '}
          <span className="font-mono text-slate-700">logs</span>
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {logs.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-400">
            ยังไม่มีบันทึกกิจกรรมในระบบ
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3">วันที่ / เวลา</th>
                  <th className="px-3 py-3">ผู้ดำเนินการ</th>
                  <th className="px-3 py-3">กิจกรรม</th>
                  <th className="px-3 py-3">เป้าหมาย</th>
                  <th className="px-4 py-3">รายละเอียด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={`${log.rowIndex}-${log.date}-${log.time}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatThaiDate(log.date)} · {log.time}
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {log.actor}
                    </td>
                    <td className="px-3 py-3 text-xs font-semibold text-[#0f5132] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {log.target}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
