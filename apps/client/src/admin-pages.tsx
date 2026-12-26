import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from './api';

type Props = { branches: any[]; services?: any[] };

const money = (value: number) => `${Number(value ?? 0).toLocaleString('vi-VN')} đ`;
const localDate = (value = new Date()) => {
  const date = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return date.toISOString().slice(0, 10);
};
const idOf = (value: any) => String(value?._id ?? value ?? '');
const patientName = (appointment: any) => appointment.patientId?.demographics?.fullName ?? 'Khách chưa có tên';
const statusNames: Record<string, string> = {
  pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', checked_in: 'Đã check-in',
  in_progress: 'Đang khám', completed: 'Hoàn tất', no_show: 'Không đến',
  cancelled: 'Đã hủy', rescheduled: 'Đã đổi lịch'
};

function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const csv = rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

export function printInvoice(invoice: any) {
  const patient = invoice.patientId?.demographics ?? {};
  const lines = (invoice.items ?? []).map((item: any) => `<tr><td>${escapeHtml(item.name)}</td><td>${Number(item.quantity ?? 0)}</td><td>${money(item.unitPrice)}</td><td>${Number(item.taxRatePct ?? 0)}%</td><td>${money(Number(item.amount ?? 0) + Number(item.taxAmount ?? 0))}</td></tr>`).join('');
  const popup = window.open('', '_blank', 'width=760,height=760');
  if (!popup) throw new Error('Trình duyệt đang chặn cửa sổ in. Hãy cho phép pop-up để in phiếu.');
  popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(invoice.receiptNo ?? 'Phiếu thu H2O Skin')}</title><style>body{font:14px Arial,sans-serif;max-width:760px;margin:32px auto;color:#17221f}h1{text-align:center;color:#0f766e}p{text-align:center;color:#475569}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{border-bottom:1px solid #cbd5e1;padding:10px;text-align:left}th{background:#f1f5f9}.total{text-align:right;font-size:18px;font-weight:bold}.foot{margin-top:42px;text-align:center;font-size:12px}</style></head><body><h1>H2O Skin</h1><p>PHIẾU BÁN / XUẤT DƯỢC MỸ PHẨM - CHỨNG TỪ NỘI BỘ</p><p>Mã phiếu: ${escapeHtml(invoice.receiptNo)} · ${new Date(invoice.createdAt ?? Date.now()).toLocaleString('vi-VN')}</p><p>Khách hàng: ${escapeHtml(patient.fullName ?? 'Khách lẻ')} · ${escapeHtml(patient.phone ?? '')}</p><table><thead><tr><th>Mặt hàng</th><th>SL</th><th>Đơn giá</th><th>Thuế</th><th>Thành tiền</th></tr></thead><tbody>${lines}</tbody></table><p class="total">Tiền hàng: ${money(invoice.subtotal)}<br>Thuế: ${money(invoice.taxTotal)}<br>Tổng cộng: ${money(invoice.total)}</p><p>Thanh toán: ${escapeHtml(invoice.paymentMethod === 'unpaid' ? 'Chưa thanh toán' : invoice.paymentMethod ?? 'Chưa cập nhật')}</p><p class="foot">Phiếu bán hàng nội bộ, không thay thế hóa đơn điện tử theo quy định.<br>Cảm ơn Quý khách.</p><script>window.onload=()=>window.print()</script></body></html>`);
  popup.document.close();
}

export function SchedulerPage({ branches, services = [] }: Props) {
  const [branchId, setBranchId] = useState('');
  const [date, setDate] = useState(localDate());
  const [appointments, setAppointments] = useState<any[]>([]);
  const [reminderAppointments, setReminderAppointments] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [serviceId, setServiceId] = useState('');
  const [bookingDate, setBookingDate] = useState(localDate());
  const [slots, setSlots] = useState<any[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState('');

  useEffect(() => {
    if (!branchId && branches.length) setBranchId(idOf(branches[0]));
  }, [branches, branchId]);

  useEffect(() => {
    if (!branchId || !date) return;
    const from = new Date(`${date}T00:00:00+07:00`).toISOString();
    const to = new Date(new Date(`${date}T00:00:00+07:00`).getTime() + 86_400_000).toISOString();
    api<any[]>(`/appointments?branchId=${encodeURIComponent(branchId)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then(setAppointments).catch((cause: Error) => setError(cause.message));
  }, [branchId, date, refresh]);

  useEffect(() => {
    if (!branchId) return;
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    api<any[]>(`/appointments?branchId=${encodeURIComponent(branchId)}&from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(tomorrow.toISOString())}`)
      .then(setReminderAppointments).catch((cause: Error) => setError(cause.message));
  }, [branchId, refresh]);

  useEffect(() => {
    if (!branchId) { setDoctors([]); return; }
    api<any[]>(`/staff/doctors?branchId=${encodeURIComponent(branchId)}`)
      .then(setDoctors).catch((cause: Error) => setError(cause.message));
  }, [branchId]);

  useEffect(() => {
    if (!branchId || !serviceId || !bookingDate) { setSlots([]); setSelectedSlot(''); return; }
    api<any[]>(`/appointments/availability?branchId=${encodeURIComponent(branchId)}&serviceId=${encodeURIComponent(serviceId)}&date=${encodeURIComponent(bookingDate)}`)
      .then(setSlots).catch((cause: Error) => { setSlots([]); setError(cause.message); });
  }, [branchId, serviceId, bookingDate, refresh]);

  async function createBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (!selectedSlot) return;
    setBookingBusy(true);
    setError('');
    try {
      await api('/appointments/public-booking', {
        method: 'POST',
        body: JSON.stringify({
          branchId, serviceId, date: bookingDate, startAt: selectedSlot,
          fullName: values.get('fullName'), phone: values.get('phone')
        })
      });
      event.currentTarget.reset();
      setSelectedSlot('');
      setRefresh(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể tạo lịch hẹn');
    } finally {
      setBookingBusy(false);
    }
  }

  async function changeStatus(appointment: any, status: string) {
    setError('');
    setStatusBusyId(idOf(appointment));
    try {
      await api(`/appointments/${appointment._id}/status`, {
        method: 'PATCH', body: JSON.stringify({ status, branchId })
      });
      setRefresh(value => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể cập nhật lịch'); }
    finally { setStatusBusyId(''); }
  }

  async function updateCoordination(event: FormEvent<HTMLFormElement>, appointment: any) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const startAt = new Date(`${date}T${values.get('startTime')}:00+07:00`);
    const duration = Number(appointment.serviceId?.durationMin ?? 30);
    setError('');
    try {
      await api(`/appointments/${appointment._id}/coordination`, {
        method: 'PATCH', body: JSON.stringify({
          branchId, startAt: startAt.toISOString(), endAt: new Date(startAt.getTime() + duration * 60_000).toISOString(),
          doctorId: values.get('doctorId') || undefined,
          roomId: values.get('roomId') || undefined, deviceId: values.get('deviceId') || undefined
        })
      });
      setRefresh(value => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể điều phối lịch'); }
  }

  async function recordReminder(appointment: any, channel: string) {
    setError('');
    try {
      await api(`/appointments/${appointment._id}/reminders`, {
        method: 'POST', body: JSON.stringify({ channel, note: 'Nhắc lịch được thực hiện thủ công bởi lễ tân/chủ cơ sở' })
      });
      setRefresh(value => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể ghi nhận nhắc lịch'); }
  }

  const dueReminders = reminderAppointments.filter(item => ['pending','confirmed'].includes(item.status));
  const roomOptions = branches.find(branch => idOf(branch) === branchId)?.rooms ?? [];

  return <section className="space-y-5">
    <header><p className="text-sm font-bold uppercase tracking-widest text-teal-700">Điều phối vận hành</p><h1 className="mt-1 text-2xl font-bold">Lịch khám & nhắc hẹn</h1><p className="mt-1 text-sm text-slate-500">Chọn ngày để xem lịch, check-in/cập nhật trạng thái và điều phối phòng/thiết bị.</p></header>
    {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
      <label className="text-sm font-medium">Cơ sở<select value={branchId} onChange={event => setBranchId(event.target.value)} className="input mt-1">{branches.map(branch => <option key={idOf(branch)} value={idOf(branch)}>{branch.name}</option>)}</select></label>
      <label className="text-sm font-medium">Ngày khám<input type="date" value={date} onChange={event => setDate(event.target.value)} className="input mt-1" /></label>
      <button onClick={() => setRefresh(value => value + 1)} className="self-end rounded-lg border px-4 py-2.5 font-semibold hover:bg-slate-50">Làm mới</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">Tổng lịch trong ngày</p><p className="mt-1 text-2xl font-bold">{appointments.length}</p></div>
      <div className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">Chờ xác nhận</p><p className="mt-1 text-2xl font-bold">{appointments.filter(item => item.status === 'pending').length}</p></div>
      <div className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">Nhắc trong 24 giờ</p><p className="mt-1 text-2xl font-bold">{dueReminders.length}</p></div>
    </div>
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><strong>Quy tắc nhắc lịch:</strong> danh sách này hiển thị các lịch chờ/đã xác nhận trong 24 giờ tới. Hệ thống chưa kết nối SMS/Zalo tự động; dùng liên kết SMS để mở ứng dụng nhắn tin hoặc gọi khách, rồi ghi nhận kênh đã nhắc để lưu dấu vết.</div>
    <div className="rounded-xl border bg-white p-4"><h2 className="font-bold">Danh sách cần nhắc trong 24 giờ</h2><div className="mt-3 space-y-2">{dueReminders.map(item => <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3"><div><strong>{new Date(item.startAt).toLocaleString('vi-VN')} · {patientName(item)}</strong><p className="text-sm text-slate-500">{item.patientId?.demographics?.phone ?? 'Chưa có số điện thoại'} · {item.serviceId?.name}</p>{item.lastReminder && <p className="mt-1 text-xs font-medium text-emerald-800">Đã ghi nhận {item.lastReminder.channel} lúc {new Date(item.lastReminder.sentAt).toLocaleString('vi-VN')}</p>}</div><div className="flex gap-2">{item.patientId?.demographics?.phone && <a className="rounded-md border bg-white px-3 py-2 text-xs" href={`sms:${encodeURIComponent(item.patientId.demographics.phone)}?body=${encodeURIComponent(`H2O Skin nhắc lịch khám của Quý khách lúc ${new Date(item.startAt).toLocaleString('vi-VN')}.`)}`}>Mở SMS</a>}<button onClick={() => recordReminder(item,'sms')} className="rounded-md border bg-white px-3 py-2 text-xs">Ghi SMS/Zalo</button><button onClick={() => recordReminder(item,'phone')} className="rounded-md border bg-white px-3 py-2 text-xs">Ghi đã gọi</button></div></div>)}{!dueReminders.length && <p className="text-sm text-slate-500">Không có lịch pending/confirmed trong 24 giờ tới.</p>}</div></div>
    <form onSubmit={createBooking} className="grid gap-3 rounded-xl border bg-white p-4 md:grid-cols-3">
      <h2 className="font-bold md:col-span-3">Đặt lịch tại quầy</h2>
      <label className="text-sm">Dịch vụ<select required className="input mt-1" value={serviceId} onChange={event => setServiceId(event.target.value)}><option value="">Chọn dịch vụ</option>{services.map(service => <option key={idOf(service)} value={idOf(service)}>{service.name}</option>)}</select></label>
      <label className="text-sm">Ngày<input required type="date" min={localDate()} value={bookingDate} onChange={event => setBookingDate(event.target.value)} className="input mt-1" /></label>
      <label className="text-sm">Khách hàng<input required name="fullName" minLength={2} className="input mt-1" placeholder="Họ tên" /></label>
      <label className="text-sm">Điện thoại<input required name="phone" minLength={8} className="input mt-1" placeholder="Số điện thoại" /></label>
      <div className="md:col-span-2"><p className="text-sm">Giờ còn trống</p><div className="mt-1 flex flex-wrap gap-2">{slots.map(slot => <button key={slot.startAt} type="button" onClick={() => setSelectedSlot(slot.startAt)} className={`rounded-lg border px-3 py-2 text-sm ${selectedSlot === slot.startAt ? 'border-teal-800 bg-teal-800 text-white' : 'bg-white'}`}>{slot.time}</button>)}{serviceId && !slots.length && <span className="text-sm text-slate-500">Không còn slot hoặc chưa cấu hình lịch bác sĩ.</span>}</div></div>
      <button disabled={bookingBusy || !selectedSlot} className="rounded-lg bg-teal-800 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{bookingBusy ? 'Đang lưu…' : 'Tạo lịch chờ xác nhận'}</button>
    </form>
    <div className="overflow-hidden rounded-xl border bg-white">
      <h2 className="border-b p-4 font-bold">Danh sách lịch trong ngày · điều phối & check-in</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="sticky top-0 z-10 bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="p-3">Giờ</th><th className="p-3">Khách hàng</th><th className="p-3">Dịch vụ</th><th className="p-3">Bác sĩ / phòng</th><th className="p-3">Trạng thái</th><th className="p-3">Thao tác</th></tr></thead><tbody className="divide-y">
        {appointments.map(item => <tr key={item._id} className="align-top"><td className="p-3 font-semibold">{new Date(item.startAt).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}–{new Date(item.endAt).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}</td><td className="p-3"><strong>{patientName(item)}</strong><p className="text-xs text-slate-500">{item.patientId?.demographics?.phone ?? '—'}</p></td><td className="p-3">{item.serviceId?.name ?? 'Dịch vụ'}</td><td className="p-3">{item.doctorId?.email ?? 'Chưa phân bác sĩ'}<p className="text-xs text-slate-500">Phòng {item.roomId ?? '—'} · Máy {item.deviceId ?? '—'}</p></td><td className="p-3"><select className="input min-w-36" value={item.status} disabled={statusBusyId === idOf(item)} onChange={event => changeStatus(item,event.target.value)}>{Object.entries(statusNames).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></td><td className="min-w-72 p-3">
          {item.status === 'pending' && <button disabled={statusBusyId === idOf(item)} onClick={() => changeStatus(item,'confirmed')} className="mb-2 rounded-md bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{statusBusyId === idOf(item) ? 'Đang xác nhận…' : 'Xác nhận lịch'}</button>}
          <form onSubmit={event => updateCoordination(event,item)} className="flex flex-wrap gap-2"><input name="startTime" type="time" required defaultValue={new Date(new Date(item.startAt).getTime()+7*3600000).toISOString().slice(11,16)} className="input !w-28 !py-1" aria-label="Giờ bắt đầu" /><select name="doctorId" defaultValue={idOf(item.doctorId)} className="input !w-40 !py-1"><option value="">Chưa phân bác sĩ</option>{doctors.map(doctor => <option key={doctor._id} value={doctor._id}>{doctor.email}</option>)}</select><select name="roomId" defaultValue={item.roomId ?? ''} className="input !w-28 !py-1"><option value="">Không đổi phòng</option>{roomOptions.map((room: any) => <option key={room.code} value={room.code}>{room.name}</option>)}</select><input name="deviceId" defaultValue={item.deviceId ?? ''} className="input !w-28 !py-1" placeholder="Mã máy" /><button className="rounded-md border px-2 text-xs font-semibold">Lưu điều phối</button></form>
          {item.patientId?.demographics?.phone && <div className="mt-2 flex gap-2"><a className="rounded-md border px-2 py-1 text-xs" href={`sms:${encodeURIComponent(item.patientId.demographics.phone)}?body=${encodeURIComponent(`H2O Skin nhắc lịch khám của Quý khách lúc ${new Date(item.startAt).toLocaleString('vi-VN')}.`)}`}>Mở SMS</a><button onClick={() => recordReminder(item,'sms')} className="rounded-md border px-2 py-1 text-xs">Ghi đã nhắc</button><button onClick={() => recordReminder(item,'phone')} className="rounded-md border px-2 py-1 text-xs">Ghi đã gọi</button></div>}
        </td></tr>)}
        {!appointments.length && <tr><td colSpan={6} className="p-8 text-center text-slate-500">Không có lịch khám trong ngày đã chọn.</td></tr>}
      </tbody></table></div>
    </div>
  </section>;
}

export function CustomersPage({ branches }: Props) {
  const [branchId, setBranchId] = useState('');
  const [search, setSearch] = useState('');
  const [customers, setCustomers] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!branchId && branches.length) setBranchId(idOf(branches[0]));
  }, [branches, branchId]);

  useEffect(() => {
    if (!branchId) return;
    const query = new URLSearchParams({ branchId });
    if (search.trim()) query.set('search', search.trim());
    api<any[]>(`/patients?${query.toString()}`)
      .then(setCustomers)
      .catch((cause: Error) => setError(cause.message));
  }, [branchId, search, refresh]);

  async function linkAccount(customer: any) {
    if (!customer.matchingAccountId) return;
    const verified = window.confirm('Chỉ tiếp tục nếu nhân viên đã trực tiếp xác minh danh tính khách hàng. Liên kết sẽ cho tài khoản này xem lịch sử điều trị.');
    if (!verified) return;
    setBusyId(idOf(customer));
    setError('');
    setNotice('');
    try {
      await api(`/patients/${customer._id}/link-account`, {
        method: 'POST',
        body: JSON.stringify({ branchId, userId: customer.matchingAccountId })
      });
      setNotice(`Đã liên kết tài khoản với hồ sơ ${customer.code}.`);
      setRefresh(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể liên kết tài khoản');
    } finally {
      setBusyId('');
    }
  }

  return <section className="space-y-5">
    <header><p className="text-sm font-bold uppercase tracking-widest text-teal-700">Quan hệ khách hàng</p><h1 className="mt-1 text-2xl font-bold">Khách hàng & hồ sơ tài khoản</h1><p className="mt-1 text-sm text-slate-500">Tra cứu khách đã đặt/điều trị và liên kết tài khoản sau khi xác minh danh tính trực tiếp.</p></header>
    {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">{notice}</p>}
    <div className="flex flex-wrap gap-3 rounded-xl border bg-white p-4">
      <label className="min-w-52 flex-1 text-sm font-medium">Tìm tên, số điện thoại hoặc mã hồ sơ<input value={search} onChange={event => setSearch(event.target.value)} className="input mt-1" placeholder="Ví dụ: Nguyễn An hoặc 09..." /></label>
      <label className="min-w-48 text-sm font-medium">Cơ sở<select value={branchId} onChange={event => setBranchId(event.target.value)} className="input mt-1">{branches.map(branch => <option key={idOf(branch)} value={idOf(branch)}>{branch.name}</option>)}</select></label>
      <button onClick={() => setRefresh(value => value + 1)} className="self-end rounded-lg border px-4 py-2.5 font-semibold hover:bg-slate-50">Làm mới</button>
    </div>
    <div className="overflow-hidden rounded-xl border bg-white">
      <div className="border-b p-4 font-bold">Danh sách khách hàng · {customers.length}</div>
      <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="sticky top-0 bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="p-3">Khách hàng</th><th className="p-3">Mã hồ sơ</th><th className="p-3">Lịch</th><th className="p-3">Lần điều trị gần nhất</th><th className="p-3">Tài khoản</th><th className="p-3">Thao tác</th></tr></thead><tbody className="divide-y">
        {customers.map(customer => <tr key={customer._id}><td className="p-3"><strong>{customer.demographics?.fullName ?? 'Chưa có tên'}</strong><p className="text-xs text-slate-500">{customer.demographics?.phone ?? '—'} · {customer.demographics?.email ?? ''}</p></td><td className="p-3 font-mono text-xs">{customer.code}</td><td className="p-3">{customer.appointmentCount}</td><td className="p-3">{customer.lastVisitAt ? new Date(customer.lastVisitAt).toLocaleDateString('vi-VN') : 'Chưa hoàn tất lượt khám'}</td><td className="p-3">{customer.account ? <><span className="font-medium text-emerald-800">Đã liên kết</span><p className="text-xs text-slate-500">{customer.account.email}</p></> : customer.matchingAccountId ? <span className="text-amber-800">Có tài khoản chờ liên kết</span> : <span className="text-slate-500">Chưa có tài khoản</span>}</td><td className="p-3">{customer.matchingAccountId && <button disabled={busyId === idOf(customer)} onClick={() => linkAccount(customer)} className="rounded-md border border-teal-800 px-3 py-1.5 text-xs font-semibold text-teal-900 disabled:opacity-50">{busyId === idOf(customer) ? 'Đang liên kết…' : 'Liên kết sau xác minh'}</button>}</td></tr>)}
        {!customers.length && <tr><td colSpan={6} className="p-8 text-center text-slate-500">Chưa tìm thấy hồ sơ khách hàng.</td></tr>}
      </tbody></table></div>
    </div>
  </section>;
}

const emptyEncounter = {
  chiefComplaint: '', skinType: '', fitzpatrickType: '', allergiesReviewed: false, relevantHistory: '',
  examination: '', vitals: { bloodPressure: '', pulse: '', temperatureC: '', weightKg: '', heightCm: '' },
  lesions: [] as any[], diagnosisText: '', assessment: '', treatmentPlan: '',
  patientInstructions: '', followUpAt: '', adverseReactions: '', photos: [] as any[]
};

export function EmrPage({ branches }: Props) {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [appointmentId, setAppointmentId] = useState('');
  const [encounter, setEncounter] = useState<any>(null);
  const [form, setForm] = useState<any>(emptyEncounter);
  const [products, setProducts] = useState<any[]>([]);
  const [prescriptionLines, setPrescriptionLines] = useState<Array<{ productId: string; name: string; instructions: string; quantity: number }>>([]);
  const [rxProductId, setRxProductId] = useState('');
  const [rxInstructions, setRxInstructions] = useState('');
  const [rxQuantity, setRxQuantity] = useState(1);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const from = new Date(Date.now() - 365 * 86_400_000).toISOString();
    api<any[]>(`/appointments?from=${encodeURIComponent(from)}`).then(setAppointments).catch((cause: Error) => setError(cause.message));
    api<any[]>('/inventory/products').then(setProducts).catch((cause: Error) => setError(cause.message));
  }, []);

  useEffect(() => {
    if (!appointmentId) { setEncounter(null); setForm(emptyEncounter); return; }
    api<any[]>(`/encounters?appointmentId=${encodeURIComponent(appointmentId)}`)
      .then(records => {
        const found = records[0];
        setEncounter(found ?? null);
        setForm({
          ...emptyEncounter, ...found,
          diagnosisText: (found?.diagnosis ?? []).join('\n'),
          vitals: { ...emptyEncounter.vitals, ...found?.vitals },
          lesions: found?.lesions ?? [],
          followUpAt: found?.followUpAt ? localDate(new Date(found.followUpAt)) : ''
        });
      }).catch((cause: Error) => setError(cause.message));
  }, [appointmentId]);

  const selectedAppointment = appointments.find(item => idOf(item) === appointmentId);
  const isSigned = Boolean(encounter?.signedAt);
  function setField(key: string, value: any) { setForm((current: any) => ({ ...current, [key]: value })); }

  async function saveEncounter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAppointment) return;
    setBusy(true); setError(''); setNotice('');
    const payload = {
      appointmentId, patientId: idOf(selectedAppointment.patientId),
      chiefComplaint: form.chiefComplaint, skinType: form.skinType, fitzpatrickType: form.fitzpatrickType,
      vitals: {
        bloodPressure: form.vitals.bloodPressure || undefined,
        pulse: Number(form.vitals.pulse) || undefined,
        temperatureC: Number(form.vitals.temperatureC) || undefined,
        weightKg: Number(form.vitals.weightKg) || undefined,
        heightCm: Number(form.vitals.heightCm) || undefined
      },
      allergiesReviewed: form.allergiesReviewed, relevantHistory: form.relevantHistory,
      examination: form.examination,
      lesions: form.lesions.filter((lesion: any) => lesion.location?.trim()).map((lesion: any) => ({
        location: lesion.location.trim(), morphology: lesion.morphology || undefined,
        severity: lesion.severity || undefined, notes: lesion.notes || undefined
      })),
      diagnosis: form.diagnosisText.split('\n').map((item: string) => item.trim()).filter(Boolean),
      assessment: form.assessment, treatmentPlan: form.treatmentPlan, patientInstructions: form.patientInstructions,
      followUpAt: form.followUpAt ? new Date(`${form.followUpAt}T00:00:00+07:00`).toISOString() : undefined,
      adverseReactions: form.adverseReactions, photos: form.photos
    };
    try {
      const saved = await api<any>(encounter ? `/encounters/${encounter._id}` : '/encounters', {
        method: encounter ? 'PATCH' : 'POST', body: JSON.stringify(payload)
      });
      setEncounter(saved); setNotice('Hồ sơ khám đã lưu ở trạng thái nháp.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể lưu hồ sơ khám'); }
    finally { setBusy(false); }
  }

  async function uploadPhoto(file?: File) {
    if (!file || !selectedAppointment) return;
    setBusy(true); setError('');
    try {
      const patientId = idOf(selectedAppointment.patientId);
      const signed = await api<{ objectKey: string; uploadUrl: string }>('/storage/upload-url', {
        method: 'POST', body: JSON.stringify({ patientId, fileName: file.name, contentType: file.type })
      });
      const response = await fetch(signed.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!response.ok) throw new Error(`Tải ảnh thất bại (${response.status})`);
      setField('photos', [...form.photos, { objectKey: signed.objectKey, capturedAt: new Date().toISOString(), caption: file.name }]);
      setNotice('Ảnh đã tải lên kho riêng. Hãy lưu hồ sơ để gắn ảnh vào ca khám.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tải ảnh lâm sàng'); }
    finally { setBusy(false); }
  }

  async function viewPhoto(photo: any) {
    setError('');
    try {
      const result = await api<{ url: string }>('/storage/read-url', {
        method: 'POST', body: JSON.stringify({ objectKey: photo.objectKey })
      });
      window.open(result.url, '_blank', 'noopener,noreferrer');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể mở ảnh lâm sàng'); }
  }

  async function signEncounter() {
    if (!encounter) return setError('Hãy lưu hồ sơ trước khi ký.');
    setBusy(true); setError('');
    try {
      const signed = await api<any>(`/encounters/${encounter._id}/sign`, { method: 'POST', body: '{}' });
      setEncounter(signed); setNotice('Hồ sơ đã được ký và khóa chỉnh sửa.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể ký hồ sơ'); }
    finally { setBusy(false); }
  }

  function addPrescriptionLine() {
    const product = products.find(item => idOf(item) === rxProductId);
    if (!product) return;
    setPrescriptionLines(current => [...current, { productId: rxProductId, name: product.name, instructions: rxInstructions, quantity: rxQuantity }]);
    setRxProductId(''); setRxInstructions(''); setRxQuantity(1);
  }

  async function savePrescription() {
    if (!encounter || !prescriptionLines.length) { setError('Cần lưu hồ sơ và thêm ít nhất một thuốc/vật tư vào đơn.'); return; }
    setBusy(true); setError('');
    try {
      await api('/prescriptions', { method: 'POST', body: JSON.stringify({
        encounterId: encounter._id, patientId: idOf(encounter.patientId),
        doctorId: idOf(encounter.doctorId), items: prescriptionLines
      }) });
      setPrescriptionLines([]); setNotice('Đơn thuốc đã được lưu. Có thể xuất nhiều mặt hàng trong mục Kho dược/vật tư.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể lưu đơn thuốc'); }
    finally { setBusy(false); }
  }

  const patient = selectedAppointment?.patientId;
  const branchName = (id: string) => branches.find(branch => idOf(branch) === id)?.name;

  return <section className="space-y-5">
    <header><p className="text-sm font-bold uppercase tracking-widest text-teal-700">Hồ sơ y khoa</p><h1 className="mt-1 text-2xl font-bold">EMR Da liễu</h1><p className="mt-1 text-sm text-slate-500">Hồ sơ theo từng lần khám, tổn thương, chẩn đoán, ảnh riêng tư, kế hoạch điều trị và đơn thuốc.</p></header>
    {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">{notice}</p>}
    <label className="block max-w-3xl text-sm font-medium">Chọn lịch/ca khám<select className="input mt-1" value={appointmentId} onChange={event => setAppointmentId(event.target.value)}><option value="">Chọn lịch hẹn</option>{appointments.map(item => <option key={item._id} value={item._id}>{new Date(item.startAt).toLocaleString('vi-VN')} · {patientName(item)} · {item.serviceId?.name} · {statusNames[item.status]}</option>)}</select></label>
    {!selectedAppointment ? <div className="rounded-xl border bg-white p-8 text-slate-500">Chọn ca khám để mở hồ sơ điện tử.</div> : <>
      <div className="grid gap-3 rounded-xl border bg-white p-4 md:grid-cols-4">
        <p><span className="text-xs text-slate-500">Bệnh nhân</span><strong className="block">{patientName(selectedAppointment)}</strong></p>
        <p><span className="text-xs text-slate-500">Mã hồ sơ</span><strong className="block">{patient?.code ?? '—'}</strong></p>
        <p><span className="text-xs text-slate-500">Điện thoại</span><strong className="block">{patient?.demographics?.phone ?? '—'}</strong></p>
        <p><span className="text-xs text-slate-500">Cơ sở</span><strong className="block">{branchName(idOf(selectedAppointment.branchId)) ?? selectedAppointment.branchId?.name ?? '—'}</strong></p>
        <div className="md:col-span-4"><span className="text-xs text-slate-500">Dị ứng/tiền sử đã khai báo</span><p className="font-medium">{patient?.allergies?.map((item: any) => `${item.name} (${item.type})`).join(', ') || 'Chưa khai báo dị ứng'} · {patient?.medicalHistory?.map((item: any) => item.condition).join(', ')}</p></div>
      </div>
      <form onSubmit={saveEncounter} className="space-y-5 rounded-xl border bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Phiếu khám da liễu {isSigned && <span className="text-sm text-emerald-700">· Đã ký, chỉ đọc</span>}</h2><p className="text-xs text-slate-500">Ảnh được tải vào kho riêng; quyền truy cập cần được kiểm soát.</p></div>
        <fieldset disabled={isSigned || busy} className="space-y-5 disabled:opacity-70">
          <div className="grid gap-4 md:grid-cols-3">
            <label className="text-sm">Lý do đến khám<textarea value={form.chiefComplaint} onChange={event => setField('chiefComplaint',event.target.value)} className="input mt-1 min-h-24" /></label>
            <label className="text-sm">Loại da<select value={form.skinType} onChange={event => setField('skinType',event.target.value)} className="input mt-1"><option value="">Chưa đánh giá</option>{['Da dầu','Da khô','Da hỗn hợp','Da thường','Da nhạy cảm'].map(item => <option key={item}>{item}</option>)}</select></label>
            <label className="text-sm">Fitzpatrick<select value={form.fitzpatrickType} onChange={event => setField('fitzpatrickType',event.target.value)} className="input mt-1"><option value="">Chưa đánh giá</option>{['I','II','III','IV','V','VI'].map(item => <option key={item} value={item}>Type {item}</option>)}</select></label>
          </div>
          <fieldset className="rounded-lg border p-4"><legend className="px-2 font-semibold">Dấu hiệu sinh tồn / chỉ số cơ thể</legend><div className="grid gap-3 md:grid-cols-5"><label className="text-xs">Huyết áp<input value={form.vitals.bloodPressure} onChange={event => setField('vitals',{...form.vitals,bloodPressure:event.target.value})} className="input mt-1" placeholder="120/80" /></label><label className="text-xs">Mạch (lần/phút)<input type="number" min="0" value={form.vitals.pulse} onChange={event => setField('vitals',{...form.vitals,pulse:event.target.value})} className="input mt-1" /></label><label className="text-xs">Nhiệt độ (°C)<input type="number" min="0" step="0.1" value={form.vitals.temperatureC} onChange={event => setField('vitals',{...form.vitals,temperatureC:event.target.value})} className="input mt-1" /></label><label className="text-xs">Cân nặng (kg)<input type="number" min="0" step="0.1" value={form.vitals.weightKg} onChange={event => setField('vitals',{...form.vitals,weightKg:event.target.value})} className="input mt-1" /></label><label className="text-xs">Chiều cao (cm)<input type="number" min="0" step="0.1" value={form.vitals.heightCm} onChange={event => setField('vitals',{...form.vitals,heightCm:event.target.value})} className="input mt-1" /></label></div></fieldset>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.allergiesReviewed)} onChange={event => setField('allergiesReviewed',event.target.checked)} />Đã rà soát dị ứng/thuốc đang dùng với bệnh nhân</label>
          <label className="block text-sm">Bệnh sử liên quan, thuốc/dược mỹ phẩm đang dùng, thai kỳ/cho con bú<textarea value={form.relevantHistory} onChange={event => setField('relevantHistory',event.target.value)} className="input mt-1 min-h-24" /></label>
          <label className="block text-sm">Khám lâm sàng<textarea value={form.examination} onChange={event => setField('examination',event.target.value)} className="input mt-1 min-h-28" placeholder="Diễn tiến, triệu chứng, vị trí, hình thái, mức độ..." /></label>
          <fieldset className="space-y-3 rounded-lg border p-4"><legend className="px-2 font-semibold">Tổn thương da</legend>{form.lesions.map((lesion: any,index: number) => <div key={index} className="grid gap-2 rounded-lg bg-slate-50 p-3 md:grid-cols-[1fr_1fr_1fr_2fr_auto]"><input value={lesion.location} onChange={event => setField('lesions',form.lesions.map((item: any,i: number) => i===index?{...item,location:event.target.value}:item))} className="input" placeholder="Vị trí giải phẫu" /><input value={lesion.morphology ?? ''} onChange={event => setField('lesions',form.lesions.map((item: any,i: number) => i===index?{...item,morphology:event.target.value}:item))} className="input" placeholder="Hình thái" /><input value={lesion.severity ?? ''} onChange={event => setField('lesions',form.lesions.map((item: any,i: number) => i===index?{...item,severity:event.target.value}:item))} className="input" placeholder="Mức độ" /><input value={lesion.notes ?? ''} onChange={event => setField('lesions',form.lesions.map((item: any,i: number) => i===index?{...item,notes:event.target.value}:item))} className="input" placeholder="Ghi chú" /><button type="button" onClick={() => setField('lesions',form.lesions.filter((_: any,i: number) => i!==index))} className="px-2 text-rose-700">Xóa</button></div>)}<button type="button" onClick={() => setField('lesions',[...form.lesions,{location:'',morphology:'',severity:'',notes:''}])} className="rounded-lg border px-3 py-2 text-sm font-semibold">Thêm vị trí tổn thương</button></fieldset>
          <div className="grid gap-4 md:grid-cols-2"><label className="text-sm">Chẩn đoán (mỗi dòng một chẩn đoán)<textarea value={form.diagnosisText} onChange={event => setField('diagnosisText',event.target.value)} className="input mt-1 min-h-24" /></label><label className="text-sm">Đánh giá của bác sĩ<textarea value={form.assessment} onChange={event => setField('assessment',event.target.value)} className="input mt-1 min-h-24" /></label></div>
          <div className="grid gap-4 md:grid-cols-2"><label className="text-sm">Kế hoạch/phác đồ điều trị<textarea value={form.treatmentPlan} onChange={event => setField('treatmentPlan',event.target.value)} className="input mt-1 min-h-24" /></label><label className="text-sm">Hướng dẫn chăm sóc tại nhà<textarea value={form.patientInstructions} onChange={event => setField('patientInstructions',event.target.value)} className="input mt-1 min-h-24" /></label></div>
          <div className="grid gap-4 md:grid-cols-2"><label className="text-sm">Tái khám dự kiến<input type="date" value={form.followUpAt} onChange={event => setField('followUpAt',event.target.value)} className="input mt-1" /></label><label className="text-sm">Phản ứng phụ / biến cố<textarea value={form.adverseReactions} onChange={event => setField('adverseReactions',event.target.value)} className="input mt-1 min-h-20" /></label></div>
          <label className="block text-sm">Tải ảnh lâm sàng lên kho riêng<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => void uploadPhoto(event.target.files?.[0])} className="input mt-1" /></label>
        </fieldset>
        {form.photos.length > 0 && <div className="flex flex-wrap gap-2">{form.photos.map((photo: any,index: number) => <button key={`${photo.objectKey}-${index}`} type="button" onClick={() => void viewPhoto(photo)} className="rounded border px-2 py-1 text-xs text-teal-800">Mở ảnh {index + 1} · signed URL</button>)}</div>}
        <div className="flex flex-wrap gap-2"><button disabled={busy || isSigned} className="rounded-lg bg-teal-800 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{busy ? 'Đang lưu…' : 'Lưu bản nháp'}</button><button type="button" disabled={busy || isSigned || !encounter} onClick={() => void signEncounter()} className="rounded-lg border border-teal-800 px-4 py-2.5 font-semibold text-teal-900 disabled:opacity-50">Ký & khóa hồ sơ</button></div>
      </form>
      <section className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Đơn thuốc / dược mỹ phẩm</h2><p className="text-sm text-slate-500">Chọn nhiều mặt hàng vào một đơn. Việc xuất kho theo đơn và lập phiếu bán thực hiện tại Kho dược/vật tư.</p><div className="grid gap-2 md:grid-cols-[2fr_2fr_100px_auto]"><select value={rxProductId} onChange={event => setRxProductId(event.target.value)} className="input"><option value="">Chọn hàng hóa</option>{products.map(product => <option key={product._id} value={product._id}>{product.code} · {product.name}</option>)}</select><input value={rxInstructions} onChange={event => setRxInstructions(event.target.value)} className="input" placeholder="Liều dùng / hướng dẫn" /><input type="number" min="1" value={rxQuantity} onChange={event => setRxQuantity(Number(event.target.value))} className="input" /><button type="button" onClick={addPrescriptionLine} className="rounded-lg border px-3 font-semibold">Thêm</button></div><ul className="space-y-2">{prescriptionLines.map((line,index) => <li key={`${line.productId}-${index}`} className="flex justify-between rounded-lg bg-slate-50 p-3 text-sm"><span>{line.name} · SL {line.quantity} · {line.instructions}</span><button type="button" onClick={() => setPrescriptionLines(current => current.filter((_,i) => i !== index))} className="text-rose-700">Xóa</button></li>)}</ul><button disabled={busy || !encounter || isSigned || !prescriptionLines.length} onClick={() => void savePrescription()} className="rounded-lg bg-emerald-700 px-4 py-2.5 font-semibold text-white disabled:opacity-50">Lưu đơn thuốc</button></section>
    </>}
  </section>;
}

export function CashierPage({ branches, services = [] }: Props) {
  const [branchId, setBranchId] = useState('');
  const [invoices, setInvoices] = useState<any[]>([]);
  const [serviceItems, setServiceItems] = useState<any[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busyId, setBusyId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdInvoice, setCreatedInvoice] = useState<any>(null);

  useEffect(() => {
    const query = new URLSearchParams();
    if (branchId) query.set('branchId',branchId);
    if (status) query.set('status',status);
    api<any[]>(`/invoices?${query.toString()}`).then(setInvoices).catch((cause: Error) => setError(cause.message));
  }, [branchId,status,refresh]);

  const totals = useMemo(() => ({
    paid: invoices.filter(item => item.status === 'paid').reduce((sum,item) => sum + Number(item.total ?? 0),0),
    unpaid: invoices.filter(item => ['issued','partially_paid'].includes(item.status)).reduce((sum,item) => sum + Number(item.total ?? 0),0)
  }), [invoices]);

  async function collect(invoice: any) {
    setBusyId(invoice._id); setError('');
    try {
      await api(`/invoices/${invoice._id}/payment`, { method:'POST', body: JSON.stringify({
        idempotencyKey: crypto.randomUUID(), paymentMethod: 'cash'
      }) });
      setRefresh(value => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể ghi nhận thanh toán'); }
    finally { setBusyId(''); }
  }

  function addService() {
    const service = services.find(item => idOf(item) === selectedServiceId);
    if (!service) return;
    setServiceItems(items => [...items, {
      code: service.code, name: service.name, quantity: 1,
      unitPrice: Number(service.referencePrice ?? 0), taxRatePct: 0
    }]);
    setSelectedServiceId('');
  }

  async function createServiceInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (!branchId || !serviceItems.length) { setError('Chọn cơ sở và ít nhất một dịch vụ.'); return; }
    setCreating(true); setError('');
    try {
      const result = await api<any>('/invoices', { method:'POST', body: JSON.stringify({
        branchId, idempotencyKey: crypto.randomUUID(),
        patient: { fullName: values.get('fullName'), phone: values.get('phone') },
        paymentMethod: values.get('paymentMethod'),
        items: serviceItems
      }) });
      setServiceItems([]);
      event.currentTarget.reset();
      setCreatedInvoice(result.invoice);
      setRefresh(value => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tạo phiếu thu'); }
    finally { setCreating(false); }
  }

  function exportRows() {
    downloadCsv(`h2o-skin-thu-ngan-${localDate()}.csv`, [
      ['Mã phiếu','Thời gian','Khách hàng','Điện thoại','Loại','Tiền hàng','Thuế','Tổng','Thanh toán','Trạng thái'],
      ...invoices.map(item => [item.receiptNo ?? item._id,new Date(item.createdAt).toLocaleString('vi-VN'),item.patientId?.demographics?.fullName ?? '',item.patientId?.demographics?.phone ?? '',item.kind,item.subtotal ?? item.total,item.taxTotal ?? 0,item.total,item.paymentMethod ?? '',item.status])
    ]);
  }

  return <section className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-bold uppercase tracking-widest text-teal-700">Tài chính</p><h1 className="mt-1 text-2xl font-bold">Thu ngân & công nợ</h1><p className="mt-1 text-sm text-slate-500">Phiếu dịch vụ/thuốc, thu tiền, in chứng từ nội bộ và tải bảng kê CSV.</p></div><button onClick={exportRows} disabled={!invoices.length} className="rounded-lg border bg-white px-4 py-2.5 font-semibold disabled:opacity-50">Xuất CSV</button></header>
    {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {createdInvoice && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4"><div><strong>Đã lập phiếu {createdInvoice.receiptNo}</strong><p className="text-sm">Tổng {money(createdInvoice.total)} · Thuế {money(createdInvoice.taxTotal)}</p></div><button type="button" onClick={() => printInvoice(createdInvoice)} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">In phiếu</button></div>}
    <div className="grid gap-3 md:grid-cols-4"><label className="text-sm">Chi nhánh<select className="input mt-1" value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">Tất cả cơ sở</option>{branches.map(branch => <option key={idOf(branch)} value={idOf(branch)}>{branch.name}</option>)}</select></label><label className="text-sm">Lọc trạng thái<select className="input mt-1" value={status} onChange={event => setStatus(event.target.value)}><option value="">Tất cả</option><option value="paid">Đã thanh toán</option><option value="issued">Chưa thanh toán</option><option value="refunded">Đã hoàn</option></select></label><div className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">Đã thu trong danh sách</p><strong>{money(totals.paid)}</strong></div><div className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">Công nợ trong danh sách</p><strong>{money(totals.unpaid)}</strong></div></div>
    <form onSubmit={createServiceInvoice} className="space-y-4 rounded-xl border bg-white p-5"><div><h2 className="font-bold">Thu dịch vụ / tạo phiếu tại quầy</h2><p className="text-sm text-slate-500">Chọn nhiều dịch vụ, nhập khách và hình thức thanh toán để lập phiếu.</p></div><div className="grid gap-3 md:grid-cols-4"><label className="text-sm">Cơ sở<select required className="input mt-1" value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">Chọn cơ sở</option>{branches.map(branch => <option key={idOf(branch)} value={idOf(branch)}>{branch.name}</option>)}</select></label><label className="text-sm">Khách hàng<input required name="fullName" minLength={2} className="input mt-1" /></label><label className="text-sm">Điện thoại<input required name="phone" minLength={8} className="input mt-1" /></label><label className="text-sm">Thanh toán<select name="paymentMethod" className="input mt-1"><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="unpaid">Chưa thu / công nợ</option></select></label></div><div className="flex flex-wrap gap-2"><select value={selectedServiceId} onChange={event => setSelectedServiceId(event.target.value)} className="input max-w-xl"><option value="">Chọn dịch vụ</option>{services.map(service => <option key={idOf(service)} value={idOf(service)}>{service.name} · giá tham khảo {money(service.referencePrice)}</option>)}</select><button type="button" onClick={addService} className="rounded-lg border px-4 font-semibold">Thêm dịch vụ</button></div>{serviceItems.map((item,index) => <div key={`${item.code}-${index}`} className="grid gap-2 rounded-lg bg-slate-50 p-3 md:grid-cols-[2fr_100px_1fr_100px_auto]"><strong className="self-center">{item.name}</strong><input aria-label={`Số lượng dịch vụ ${item.name}`} type="number" min="0.01" step="0.01" value={item.quantity} onChange={event => setServiceItems(lines => lines.map((line,lineIndex) => lineIndex===index?{...line,quantity:Number(event.target.value)}:line))} className="input" /><input aria-label={`Đơn giá dịch vụ ${item.name}`} type="number" min="0" value={item.unitPrice} onChange={event => setServiceItems(lines => lines.map((line,lineIndex) => lineIndex===index?{...line,unitPrice:Number(event.target.value)}:line))} className="input" /><input aria-label={`Thuế dịch vụ ${item.name}`} type="number" min="0" max="100" step="0.1" value={item.taxRatePct} onChange={event => setServiceItems(lines => lines.map((line,lineIndex) => lineIndex===index?{...line,taxRatePct:Number(event.target.value)}:line))} className="input" /><button type="button" onClick={() => setServiceItems(lines => lines.filter((_,lineIndex)=>lineIndex!==index))} className="text-sm text-rose-700">Xóa</button></div>)}<button disabled={creating || !serviceItems.length} className="rounded-lg bg-teal-800 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{creating?'Đang tạo phiếu…':'Tạo phiếu dịch vụ & in'}</button></form>
    <div className="overflow-hidden rounded-xl border bg-white"><h2 className="border-b p-4 font-bold">Sổ phiếu thu / bán hàng</h2><div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="sticky top-0 z-10 bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="p-3">Mã phiếu</th><th className="p-3">Ngày giờ</th><th className="p-3">Khách hàng</th><th className="p-3">Loại</th><th className="p-3">Tiền hàng / thuế</th><th className="p-3">Tổng cộng</th><th className="p-3">Trạng thái</th><th className="p-3">Tác vụ</th></tr></thead><tbody className="divide-y">
      {invoices.map(invoice => <tr key={invoice._id}><td className="p-3 font-semibold">{invoice.receiptNo ?? String(invoice._id).slice(-8)}</td><td className="p-3">{new Date(invoice.createdAt).toLocaleString('vi-VN')}</td><td className="p-3">{invoice.patientId?.demographics?.fullName ?? '—'}<p className="text-xs text-slate-500">{invoice.patientId?.demographics?.phone}</p></td><td className="p-3">{invoice.kind === 'pharmacy' ? 'Thuốc/vật tư' : 'Dịch vụ'}</td><td className="p-3">{money(invoice.subtotal ?? invoice.total)}<p className="text-xs text-slate-500">Thuế: {money(invoice.taxTotal ?? 0)}</p></td><td className="p-3 font-bold">{money(invoice.total)}</td><td className="p-3">{invoice.status === 'paid' ? 'Đã thanh toán' : invoice.status === 'refunded' ? 'Đã hoàn tiền' : 'Chưa thanh toán'}</td><td className="p-3"><div className="flex gap-2"><button onClick={() => printInvoice(invoice)} className="rounded border px-2 py-1 text-xs">In phiếu</button>{invoice.status === 'issued' && <button disabled={busyId === invoice._id} onClick={() => void collect(invoice)} className="rounded bg-teal-800 px-2 py-1 text-xs text-white">Thu tiền</button>}</div></td></tr>)}
      {!invoices.length && <tr><td colSpan={8} className="p-8 text-center text-slate-500">Chưa có phiếu. Tạo phiếu bán nhiều mặt hàng từ Kho dược/vật tư.</td></tr>}
    </tbody></table></div></div>
    <p className="text-xs text-slate-500">Tải CSV để đối soát với bảng tính. Phiếu in từ ứng dụng là chứng từ nội bộ, không thay thế hóa đơn điện tử theo quy định.</p>
  </section>;
}
