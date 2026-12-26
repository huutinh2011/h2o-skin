import { useEffect, useState } from 'react';
import { api } from './api';

const appointmentStatus: Record<string, string> = {
  pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', checked_in: 'Đã check-in',
  in_progress: 'Đang khám', completed: 'Hoàn tất', no_show: 'Không đến',
  cancelled: 'Đã hủy', rescheduled: 'Đã đổi lịch'
};

const money = (value: number) => `${Number(value ?? 0).toLocaleString('vi-VN')} đ`;

export function PatientPortalPage() {
  const [records, setRecords] = useState<any>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    setError('');
    api<any>('/portal/records').then(setRecords).catch((cause: Error) => setError(cause.message));
  }, [refresh]);

  return <section className="mx-auto max-w-5xl space-y-5 px-4 py-8">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-bold uppercase tracking-widest text-teal-700">H2O Skin · Cổng bệnh nhân</p><h1 className="mt-1 text-3xl font-bold">Hồ sơ của tôi</h1><p className="mt-2 text-sm text-slate-500">Lịch hẹn, lần điều trị đã ký, đơn hướng dẫn và phiếu thu của bạn.</p></div><button onClick={() => setRefresh(value => value + 1)} className="rounded-lg border bg-white px-4 py-2 font-semibold">Làm mới</button></header>
    {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {records?.linked === false && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950"><h2 className="font-bold">Tài khoản đang chờ liên kết hồ sơ</h2><p className="mt-2 text-sm leading-6">{records.message} Để bảo vệ thông tin sức khỏe, vui lòng liên hệ hoặc đến H2O Skin để xác minh danh tính.</p></div>}
    {records?.linked && <>
      <div className="rounded-2xl bg-gradient-to-r from-teal-950 to-teal-700 p-5 text-white"><p className="text-sm text-white/70">Mã hồ sơ</p><h2 className="mt-1 text-2xl font-bold">{records.patient.code} · {records.patient.demographics?.fullName}</h2><p className="mt-1 text-sm text-white/75">{records.patient.demographics?.phone}</p></div>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Lịch hẹn</h2><div className="mt-3 space-y-3">{records.appointments.map((item: any) => <article key={item._id} className="rounded-lg bg-slate-50 p-3"><div className="flex justify-between gap-2"><strong>{new Date(item.startAt).toLocaleString('vi-VN')}</strong><span className="text-xs text-teal-800">{appointmentStatus[item.status] ?? item.status}</span></div><p className="mt-1 text-sm text-slate-600">{item.serviceId?.name ?? 'Dịch vụ'} · {item.branchId?.name ?? 'H2O Skin'}</p></article>)}{!records.appointments.length && <p className="text-sm text-slate-500">Chưa có lịch hẹn.</p>}</div></section>
        <section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Lịch sử điều trị đã xác nhận</h2><div className="mt-3 space-y-3">{records.encounters.map((item: any) => <article key={item._id} className="rounded-lg bg-slate-50 p-3"><strong>{new Date(item.signedAt ?? item.createdAt).toLocaleDateString('vi-VN')}</strong>{item.chiefComplaint && <p className="mt-1 text-sm"><span className="font-medium">Lý do khám:</span> {item.chiefComplaint}</p>}{item.diagnosis?.length > 0 && <p className="mt-1 text-sm"><span className="font-medium">Chẩn đoán:</span> {item.diagnosis.join(', ')}</p>}{item.treatmentPlan && <p className="mt-1 whitespace-pre-wrap text-sm"><span className="font-medium">Điều trị:</span> {item.treatmentPlan}</p>}{item.patientInstructions && <p className="mt-1 whitespace-pre-wrap text-sm"><span className="font-medium">Hướng dẫn:</span> {item.patientInstructions}</p>}{item.followUpAt && <p className="mt-1 text-sm text-teal-800">Tái khám: {new Date(item.followUpAt).toLocaleDateString('vi-VN')}</p>}</article>)}{!records.encounters.length && <p className="text-sm text-slate-500">Chưa có hồ sơ điều trị được bác sĩ ký.</p>}</div></section>
        <section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Đơn thuốc / hướng dẫn</h2><div className="mt-3 space-y-3">{records.prescriptions.map((item: any) => <article key={item._id} className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleDateString('vi-VN')} · {item.status === 'dispensed' ? 'Đã cấp phát' : 'Đã ký'}</p><ul className="mt-2 list-inside list-disc text-sm">{item.items.map((line: any, index: number) => <li key={`${item._id}-${index}`}><strong>{line.name}</strong> — {line.instructions} (SL {line.quantity})</li>)}</ul></article>)}{!records.prescriptions.length && <p className="text-sm text-slate-500">Chưa có đơn thuốc.</p>}</div></section>
        <section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Gói liệu trình</h2><div className="mt-3 space-y-3">{records.subscriptions.map((item: any) => <article key={item._id} className="rounded-lg bg-slate-50 p-3"><strong>{item.planId?.name ?? 'Gói điều trị'}</strong><p className="mt-1 text-sm">Còn {item.remainingSessions} / {item.totalSessions} buổi</p><p className="text-xs text-slate-500">Hạn dùng: {item.expiresAt ? new Date(item.expiresAt).toLocaleDateString('vi-VN') : 'Không ghi nhận'}</p></article>)}{!records.subscriptions.length && <p className="text-sm text-slate-500">Chưa có gói liệu trình.</p>}</div></section>
      </div>
      <section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Phiếu thu</h2><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="p-3">Mã phiếu</th><th className="p-3">Ngày</th><th className="p-3">Nội dung</th><th className="p-3">Tổng tiền</th><th className="p-3">Trạng thái</th></tr></thead><tbody className="divide-y">{records.invoices.map((item: any) => <tr key={item._id}><td className="p-3 font-mono">{item.receiptNo}</td><td className="p-3">{new Date(item.createdAt).toLocaleDateString('vi-VN')}</td><td className="p-3">{item.items?.map((line: any) => line.name).join(', ')}</td><td className="p-3">{money(item.total)}</td><td className="p-3">{item.status}</td></tr>)}{!records.invoices.length && <tr><td colSpan={5} className="p-4 text-center text-slate-500">Chưa có phiếu thu.</td></tr>}</tbody></table></div></section>
    </>}
  </section>;
}
