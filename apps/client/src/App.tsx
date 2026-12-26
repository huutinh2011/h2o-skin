import { FormEvent, useEffect, useState } from 'react';
import { api, setAccessToken } from './api';
import { pushAdapter, secureStorageAdapter } from './native/native-adapters';
import { CashierPage, CustomersPage, EmrPage, SchedulerPage, printInvoice } from './admin-pages';
import { PatientPortalPage } from './patient-pages';

type Module = 'public' | 'scheduler' | 'emr' | 'cashier' | 'inventory' | 'equipment' | 'customers' | 'ownerLogin' | 'patientLogin' | 'patientRegister' | 'patientPortal';

const nav: { id: Module; label: string }[] = [
  { id: 'scheduler', label: 'Lịch khám' },
  { id: 'emr', label: 'EMR Da liễu' },
  { id: 'cashier', label: 'Thu ngân' },
  { id: 'inventory', label: 'Kho dược/vật tư' },
  { id: 'equipment', label: 'Máy móc' },
  { id: 'customers', label: 'Khách hàng' }
];

export default function App() {
  const [module, setModule] = useState<Module>('public');
  const [services, setServices] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [message, setMessage] = useState('');
  const [isOwner, setIsOwner] = useState(false);
  const [isPatient, setIsPatient] = useState(false);
  const isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true';

  useEffect(() => {
    void pushAdapter.register();
    void api<any[]>('/catalog/services').then(setServices).catch((error: Error) => setMessage(error.message));
    void api<any[]>('/catalog/branches').then(setBranches).catch((error: Error) => setMessage(error.message));
    void secureStorageAdapter.getRefreshToken().then(async (refreshToken) => {
      if (!refreshToken) return;
      try {
        const result = await api<any>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }) });
        setAccessToken(result.accessToken);
        await secureStorageAdapter.setRefreshToken(result.refreshToken);
        if (result.roles?.includes('super_admin')) {
          setIsOwner(true);
          setModule('scheduler');
        } else if (result.roles?.includes('patient')) {
          setIsPatient(true);
          setModule('patientPortal');
        } else {
          await secureStorageAdapter.clearRefreshToken();
          setAccessToken(null);
        }
      } catch {
        await secureStorageAdapter.clearRefreshToken();
      }
    }).catch((error: Error) => setMessage(error.message));
  }, []);

  async function login(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const data = new FormData(form.currentTarget);
    try {
      const result = await api<any>('/auth/login', { method: 'POST', body: JSON.stringify({ email: data.get('email'), password: data.get('password') }) });
      setAccessToken(result.accessToken);
      await secureStorageAdapter.setRefreshToken(result.refreshToken);
      setIsOwner(result.roles?.includes('super_admin') ?? false);
      setIsPatient(false);
      setMessage('Đăng nhập thành công. Chào mừng đến H2O Skin.');
      setModule('scheduler');
    } catch (error: any) { setMessage(error.message); }
  }

  async function patientLogin(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const data = new FormData(form.currentTarget);
    try {
      const result = await api<any>('/auth/patient/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: data.get('identifier'), password: data.get('password') })
      });
      setAccessToken(result.accessToken);
      await secureStorageAdapter.setRefreshToken(result.refreshToken);
      setIsOwner(false);
      setIsPatient(true);
      setMessage('Đăng nhập cổng bệnh nhân thành công.');
      setModule('patientPortal');
    } catch (error: any) { setMessage(error.message); }
  }

  async function patientRegister(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const data = new FormData(form.currentTarget);
    try {
      const result = await api<any>('/auth/patient/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: data.get('fullName'), email: data.get('email'),
          phone: data.get('phone'), password: data.get('password')
        })
      });
      if (result.accessToken) {
        setAccessToken(result.accessToken);
        await secureStorageAdapter.setRefreshToken(result.refreshToken);
        setIsPatient(true);
        setModule('patientPortal');
      } else {
        setModule('patientLogin');
      }
      setMessage(result.message);
    } catch (error: any) { setMessage(error.message); }
  }

  async function book(booking: { branchId: string; serviceId: string; date: string; fullName: string; phone: string; startAt: string }) {
    try {
      const result = await api<any>('/appointments/public-booking', { method: 'POST', body: JSON.stringify(booking) });
      setMessage(`${result.message} Mã lịch: ${result.appointmentId}`);
    } catch (error: any) {
      setMessage(error.message);
    }
  }

  async function logout() {
    try {
      const refreshToken = await secureStorageAdapter.getRefreshToken();
      if (refreshToken) await api('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
      await secureStorageAdapter.clearRefreshToken();
    } finally {
      setAccessToken(null);
      setIsOwner(false);
      setIsPatient(false);
      setModule('public');
      setMessage('Đã đăng xuất.');
    }
  }

  return <div className="min-h-screen bg-[#f5f7f4] text-slate-900">
    <header className="sticky top-0 z-20 border-b border-white/70 bg-white/75 px-4 py-3 shadow-sm backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
        <button onClick={() => setModule(isOwner ? 'scheduler' : 'public')} className="flex items-center gap-3 text-left">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-800 text-sm font-black text-white shadow-lg shadow-teal-900/15">H2O</span>
          <span><span className="block text-lg font-bold tracking-tight">H2O Skin</span><span className="block text-xs text-slate-500">{isOwner ? 'Quản trị cơ sở' : 'Phòng khám Da liễu'}</span></span>
        </button>
        {isOwner ? <nav className="flex max-w-full items-center gap-1 overflow-x-auto" aria-label="Menu quản trị">
          {nav.map(item => <button key={item.id} onClick={() => setModule(item.id)} className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium ${module === item.id ? 'bg-teal-800 text-white shadow-sm' : 'text-slate-600 hover:bg-teal-50 hover:text-teal-900'}`}>{item.label}</button>)}
          <button onClick={logout} className="whitespace-nowrap rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:border-rose-200 hover:text-rose-700">Đăng xuất</button>
        </nav> : isPatient ? <nav className="flex items-center gap-2"><button onClick={() => setModule('patientPortal')} className="rounded-full border px-4 py-2 text-sm font-semibold">Hồ sơ của tôi</button><button onClick={() => setModule('public')} className="rounded-full bg-teal-800 px-4 py-2 text-sm font-semibold text-white">Đặt lịch</button><button onClick={logout} className="rounded-full border px-4 py-2 text-sm">Đăng xuất</button></nav> : <div className="flex flex-wrap gap-2"><button onClick={() => { setMessage(''); setModule('patientLogin'); }} className="rounded-full border border-white/80 bg-white/70 px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm backdrop-blur hover:bg-white">Đăng nhập khách hàng</button><button onClick={() => { setMessage(''); setModule('patientRegister'); }} className="rounded-full bg-teal-800 px-4 py-2 text-sm font-semibold text-white">Tạo tài khoản</button><button onClick={() => { setMessage(''); setModule('ownerLogin'); }} className="rounded-full border border-white/80 bg-white/70 px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm backdrop-blur hover:bg-white">Đăng nhập cơ sở</button></div>}
      </div>
    </header>
    <main className={isOwner ? 'mx-auto max-w-[1440px] p-4 md:p-6' : 'pb-16'}>
      {message && <div className={`mx-auto mb-4 max-w-7xl rounded-xl border px-4 py-3 text-sm ${message.includes('401:') || message.includes('403:') || message.includes('409:') ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-teal-200 bg-teal-50 text-teal-900'} ${isOwner || module === 'ownerLogin' ? 'mx-4 md:mx-auto' : 'mt-4'}`}>{message}</div>}
      {isOwner ? <>
        {module === 'scheduler' && <SchedulerPage branches={branches} services={services} />}
        {module === 'emr' && <EmrPage branches={branches} services={services} />}
        {module === 'cashier' && <CashierPage branches={branches} />}
        {module === 'customers' && <CustomersPage branches={branches} />}
        {module === 'inventory' && <Inventory branches={branches} isSuperAdmin={isOwner} onRequestLogin={() => setModule('ownerLogin')} />}
        {module === 'equipment' && <Equipment branches={branches} isSuperAdmin={isOwner} onRequestLogin={() => setModule('ownerLogin')} />}
      </> : isPatient && module === 'patientPortal' ? <PatientPortalPage /> : module === 'ownerLogin' ? <OwnerLogin onLogin={login} /> : module === 'patientLogin' ? <PatientAuth mode="login" onLogin={patientLogin} onNavigateToRegister={() => setModule('patientRegister')} /> : module === 'patientRegister' ? <PatientAuth mode="register" onLogin={patientLogin} onRegister={patientRegister} onNavigateToLogin={() => setModule('patientLogin')} /> : <PublicHome branches={branches} services={services} onBook={book} />}
    </main>
    {!isOwner && <footer className="mx-auto max-w-7xl space-y-2 px-5 pb-10 text-sm text-slate-500">{isDemoMode && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">Bản dùng thử H2O Skin · Chỉ dùng dữ liệu giả lập. Không nhập thông tin bệnh nhân, liên hệ hoặc ảnh lâm sàng thật.</p>}<p>H2O Skin · Giá dịch vụ hiển thị để tham khảo, vui lòng xác nhận với phòng khám.</p></footer>}
  </div>;
}

function OwnerLogin({ onLogin }: { onLogin: (event: FormEvent<HTMLFormElement>) => void }) {
  return <section className="login-scene grid min-h-[calc(100vh-74px)] place-items-center overflow-hidden px-4 py-12">
    <div className="glass-panel grid w-full max-w-5xl overflow-hidden rounded-[2rem] md:grid-cols-[1.05fr_.95fr]">
      <div className="relative flex min-h-72 flex-col justify-between overflow-hidden bg-gradient-to-br from-teal-950/95 via-teal-800/90 to-emerald-700/80 p-8 text-white md:p-12">
        <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full border border-white/20" /><div className="absolute -right-8 -top-8 h-48 w-48 rounded-full border border-white/20" />
        <div className="relative"><p className="text-sm font-semibold uppercase tracking-[.25em] text-teal-100">H2O Skin · Management</p><h1 className="mt-7 max-w-md text-4xl font-semibold leading-tight md:text-5xl">Một nơi cho mọi hoạt động phòng khám.</h1><p className="mt-5 max-w-md leading-7 text-white/75">Không gian quản trị riêng dành cho chủ cơ sở. Khách hàng vẫn đặt lịch và xem giờ trống mà không cần tài khoản.</p></div>
        <p className="relative mt-8 text-sm text-white/60">Chăm sóc da, bắt đầu từ sự thấu hiểu.</p>
      </div>
      <form onSubmit={onLogin} className="space-y-5 bg-white/65 p-8 backdrop-blur-2xl md:p-12">
        <div><p className="text-sm font-semibold uppercase tracking-widest text-teal-800">Chào mừng trở lại</p><h2 className="mt-2 text-2xl font-bold">Đăng nhập chủ cơ sở</h2></div>
        <Field label="Email quản trị"><input required name="email" type="email" autoComplete="username" className="input glass-input" placeholder="Email chủ phòng khám" /></Field>
        <Field label="Mật khẩu"><input required name="password" type="password" autoComplete="current-password" className="input glass-input" placeholder="Nhập mật khẩu" /></Field>
        <button className="w-full rounded-xl bg-gradient-to-r from-teal-800 to-emerald-700 px-5 py-3.5 font-semibold text-white shadow-lg shadow-teal-900/20 transition hover:-translate-y-0.5">Vào trang quản trị</button>
        <button type="button" onClick={() => window.location.reload()} className="w-full py-2 text-sm text-slate-500 hover:text-teal-800">Quay về trang khách hàng</button>
      </form>
    </div>
  </section>;
}

function PatientAuth({
  mode, onLogin, onRegister, onNavigateToLogin, onNavigateToRegister
}: {
  mode: 'login' | 'register';
  onLogin: (event: FormEvent<HTMLFormElement>) => void;
  onRegister?: (event: FormEvent<HTMLFormElement>) => void;
  onNavigateToLogin?: () => void;
  onNavigateToRegister?: () => void;
}) {
  const registering = mode === 'register';
  return <section className="mx-auto grid min-h-[calc(100vh-90px)] max-w-3xl place-items-center px-4 py-10">
    <form onSubmit={registering ? onRegister : onLogin} className="w-full space-y-5 rounded-3xl border border-white bg-white/80 p-6 shadow-xl shadow-teal-950/5 backdrop-blur-xl md:p-10">
      <div><p className="text-sm font-bold uppercase tracking-widest text-teal-800">H2O Skin · Cổng bệnh nhân</p><h1 className="mt-2 text-3xl font-bold">{registering ? 'Tạo tài khoản khách hàng' : 'Đăng nhập khách hàng'}</h1><p className="mt-2 text-sm leading-6 text-slate-600">Theo dõi lịch hẹn, hồ sơ điều trị đã được bác sĩ ký, đơn hướng dẫn và phiếu thu.</p></div>
      {registering ? <>
        <Field label="Họ và tên"><input required name="fullName" minLength={2} maxLength={120} autoComplete="name" className="input" /></Field>
        <Field label="Email"><input required name="email" type="email" autoComplete="email" className="input" /></Field>
        <Field label="Số điện thoại"><input required name="phone" type="tel" minLength={8} maxLength={30} autoComplete="tel" className="input" /></Field>
        <Field label="Mật khẩu (ít nhất 8 ký tự)"><input required name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" className="input" /></Field>
        <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">Nếu bạn đã từng khám/đặt lịch, H2O Skin sẽ xác minh danh tính trước khi liên kết hồ sơ cũ vào tài khoản để bảo vệ thông tin sức khỏe.</p>
        <button className="w-full rounded-xl bg-teal-800 px-4 py-3 font-semibold text-white">Tạo tài khoản</button>
        <p className="text-center text-sm text-slate-600">Đã có tài khoản? <button type="button" onClick={onNavigateToLogin} className="font-semibold text-teal-800">Đăng nhập</button></p>
      </> : <>
        <Field label="Email hoặc số điện thoại"><input required name="identifier" autoComplete="username" className="input" /></Field>
        <Field label="Mật khẩu"><input required name="password" type="password" minLength={8} autoComplete="current-password" className="input" /></Field>
        <button className="w-full rounded-xl bg-teal-800 px-4 py-3 font-semibold text-white">Đăng nhập</button>
        <p className="text-center text-sm text-slate-600">Chưa có tài khoản? <button type="button" onClick={onNavigateToRegister} className="font-semibold text-teal-800">Đăng ký</button></p>
      </>}
    </form>
  </section>;
}

function PublicHome({ branches, services, onBook }: { branches: any[]; services: any[]; onBook: (booking: any) => Promise<void> }) {
  const [branchId, setBranchId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [date, setDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const [slots, setSlots] = useState<any[]>([]);
  const [selectedStartAt, setSelectedStartAt] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState('');
  const [search, setSearch] = useState('');
  const [today] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });

  useEffect(() => {
    if (!branchId || !serviceId || !date) { setSlots([]); setSelectedStartAt(''); return; }
    setLoadingSlots(true);
    setSlotError('');
    setSelectedStartAt('');
    api<any[]>(`/appointments/availability?branchId=${encodeURIComponent(branchId)}&serviceId=${encodeURIComponent(serviceId)}&date=${encodeURIComponent(date)}`)
      .then(setSlots)
      .catch((error: Error) => { setSlots([]); setSlotError(error.message); })
      .finally(() => setLoadingSlots(false));
  }, [branchId, serviceId, date]);

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStartAt) return;
    const formData = new FormData(event.currentTarget);
    await onBook({
      branchId, serviceId, date, startAt: selectedStartAt,
      fullName: String(formData.get('fullName') ?? ''),
      phone: String(formData.get('phone') ?? '')
    });
  }

  const filteredServices = services.filter(service => `${service.name} ${service.description ?? ''}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')));
  const selectedService = services.find(service => service._id === serviceId);

  return <div className="site-background">
    <section className="relative isolate overflow-hidden bg-gradient-to-br from-[#082f2b] via-[#0d665b] to-[#b4d9c8] px-5 pb-20 pt-16 text-white md:px-10 md:pb-28 md:pt-24">
      <div className="absolute -right-24 top-0 -z-10 h-[35rem] w-[35rem] rounded-full border border-white/15" /><div className="absolute right-8 top-16 -z-10 h-[23rem] w-[23rem] rounded-full border border-white/15" />
      <div className="mx-auto grid max-w-7xl items-center gap-10 lg:grid-cols-[1.1fr_.9fr]">
        <div><p className="inline-flex rounded-full border border-white/25 bg-white/10 px-4 py-2 text-sm text-white/85 backdrop-blur">Phòng khám chuyên khoa Da liễu</p><h1 className="mt-6 max-w-3xl text-5xl font-semibold leading-[1.05] tracking-tight md:text-7xl">Làn da khỏe, bắt đầu từ sự thấu hiểu.</h1><p className="mt-6 max-w-xl text-lg leading-8 text-white/75">Đội ngũ chuyên môn đồng hành cùng bạn từ thăm khám đến chăm sóc da. Chọn dịch vụ, xem giờ trống và gửi yêu cầu đặt lịch — không cần tạo tài khoản.</p><a href="#services" className="mt-8 inline-flex rounded-full bg-white px-6 py-3 font-semibold text-teal-950 shadow-xl shadow-black/10 transition hover:-translate-y-0.5">Khám phá dịch vụ <span className="ml-3">↓</span></a></div>
        <form onSubmit={submitBooking} className="glass-panel rounded-[2rem] p-5 text-slate-900 md:p-7">
          <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-teal-800">Đặt lịch trực tuyến</p><h2 className="mt-2 text-2xl font-bold">Tìm giờ khám phù hợp</h2></div><span className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-800 text-xl text-white">✦</span></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Field label="Chi nhánh"><select required className="input glass-input" value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">Chọn cơ sở</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></Field>
            <Field label="Dịch vụ"><select required className="input glass-input" value={serviceId} onChange={event => setServiceId(event.target.value)}><option value="">Chọn dịch vụ</option>{services.map(service => <option key={service._id} value={service._id}>{service.name}</option>)}</select></Field>
            <Field label="Ngày mong muốn"><input required type="date" min={today} value={date} onChange={event => setDate(event.target.value)} className="input glass-input" /></Field>
            <Field label="Họ và tên"><input required name="fullName" minLength={2} className="input glass-input" placeholder="Tên của bạn" /></Field>
            <Field label="Số điện thoại"><input required name="phone" type="tel" minLength={8} className="input glass-input" placeholder="Số điện thoại liên hệ" /></Field>
          </div>
          <div className="mt-4">
            <p className="text-sm font-semibold">Giờ còn trống</p>
            {!branchId || !serviceId ? <p className="mt-2 text-sm text-slate-500">Chọn chi nhánh và dịch vụ để xem lịch trống.</p> : loadingSlots ? <p className="mt-2 text-sm text-slate-500">Đang kiểm tra lịch...</p> : slotError ? <p role="alert" className="mt-2 text-sm text-rose-700">{slotError}</p> : slots.length ? <div className="mt-2 flex flex-wrap gap-2">{slots.map(slot => <button key={slot.startAt} type="button" onClick={() => setSelectedStartAt(slot.startAt)} className={`rounded-xl border px-3 py-2 text-sm font-semibold ${selectedStartAt === slot.startAt ? 'border-teal-800 bg-teal-800 text-white' : 'border-teal-900/10 bg-white/60 text-teal-950 hover:border-teal-700'}`}>{slot.time}</button>)}</div> : <p className="mt-2 text-sm text-slate-500">Ngày này chưa có giờ trống. Vui lòng chọn ngày khác hoặc liên hệ phòng khám.</p>}
          </div>
          {selectedService && <p className="mt-3 text-xs text-slate-500">Thời lượng dự kiến {selectedService.durationMin ?? 30} phút · Giá tham khảo {Number(selectedService.referencePrice ?? 0).toLocaleString('vi-VN')} đ</p>}
          <button disabled={!selectedStartAt || loadingSlots} className="mt-5 w-full rounded-xl bg-gradient-to-r from-teal-800 to-emerald-700 px-5 py-3.5 font-semibold text-white shadow-lg shadow-teal-900/20 disabled:cursor-not-allowed disabled:opacity-45">Gửi yêu cầu đặt lịch</button>
          <p className="mt-3 text-center text-xs text-slate-500">Lịch ở trạng thái chờ xác nhận; H2O Skin sẽ liên hệ bạn.</p>
        </form>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-5 py-16 md:px-10 md:py-20" id="services">
      <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end"><div><p className="text-sm font-bold uppercase tracking-[.2em] text-teal-800">H2O Skin · Chăm sóc theo chuyên môn</p><h2 className="mt-3 text-3xl font-semibold tracking-tight md:text-5xl">Dịch vụ dành cho làn da của bạn</h2><p className="mt-3 max-w-2xl text-slate-600">Từ khám bệnh lý da đến chăm sóc thẩm mỹ và thủ thuật. Bác sĩ sẽ tư vấn chỉ định phù hợp sau khi thăm khám.</p></div><input value={search} onChange={event => setSearch(event.target.value)} className="input max-w-sm bg-white" placeholder="Tìm dịch vụ..." aria-label="Tìm dịch vụ" /></div>
      <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredServices.map((service, index) => <article key={service._id} className="service-card group rounded-2xl border border-white bg-white/75 p-5 shadow-sm backdrop-blur transition hover:-translate-y-1 hover:shadow-xl"><div className="flex items-center justify-between"><span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 font-semibold text-teal-800">{String(index + 1).padStart(2, '0')}</span><span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">{service.categoryId?.name ?? 'Dịch vụ da liễu'}</span></div><h3 className="mt-4 text-lg font-bold">{service.name}</h3><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{service.description}</p><div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4"><span className="text-xs text-slate-500">Từ {Number(service.referencePrice ?? 0).toLocaleString('vi-VN')} đ · khoảng {service.durationMin ?? 30} phút</span><button onClick={() => { setServiceId(service._id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="text-sm font-semibold text-teal-800 hover:text-teal-950">Đặt lịch →</button></div></article>)}
        {!filteredServices.length && <p className="rounded-2xl bg-white p-6 text-slate-500 sm:col-span-2 lg:col-span-3">Không tìm thấy dịch vụ phù hợp.</p>}
      </div>
      <p className="mt-6 text-xs leading-5 text-slate-500">Danh sách/giá là dữ liệu tham khảo ban đầu, không thay thế tư vấn y khoa. H2O Skin cần xác nhận danh mục, chỉ định và bảng giá chính thức trước khi công bố.</p>
    </section>
  </div>;
}

function Inventory({ branches, isSuperAdmin, onRequestLogin }: { branches: any[]; isSuperAdmin: boolean; onRequestLogin: () => void }) {
  const [branchId, setBranchId] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [movementProductId, setMovementProductId] = useState('');
  const [saleProductId, setSaleProductId] = useState('');
  const [saleQty, setSaleQty] = useState(1);
  const [saleItems, setSaleItems] = useState<any[]>([]);
  const [lastInvoice, setLastInvoice] = useState<any>(null);
  const [productSearch, setProductSearch] = useState('');
  const [productNotice, setProductNotice] = useState('');

  useEffect(() => {
    if (!isSuperAdmin && !branchId && branches.length) setBranchId(branches[0]._id);
  }, [branches, branchId, isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin && !branchId) return;
    const query = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    setError('');
    Promise.all([
      api<any[]>(`/inventory/products${query}`),
      api<any[]>(`/inventory/movements${query}`),
      api<any>(`/inventory/summary${query}`)
    ]).then(([nextProducts, nextMovements, nextSummary]) => {
      setProducts(nextProducts);
      setMovements(nextMovements);
      setSummary(nextSummary);
    }).catch((cause: Error) => setError(cause.message));
  }, [branchId, isSuperAdmin, refresh]);

  async function recordMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const selectedBranchId = branchId || String(values.get('branchId') ?? '');
    const product = products.find(item => item._id === values.get('productId'));
    const type = String(values.get('type') ?? 'in');
    const quantity = Number(values.get('qty'));
    const purchasePrice = Number(product?.purchasePrice ?? 0);
    const sellingPrice = Number(product?.sellingPrice ?? purchasePrice);
    const enteredUnitPrice = String(values.get('unitPrice') ?? '');
    const unitPrice = enteredUnitPrice ? Number(enteredUnitPrice) : (type === 'out' || type === 'dispense' ? sellingPrice : purchasePrice);
    const taxRatePct = Number(values.get('taxRatePct') ?? 0);
    setBusy(true);
    setError('');
    try {
      await api('/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          productId: values.get('productId'),
          branchId: selectedBranchId,
          type: values.get('type'),
          qty: quantity,
          unitCost: purchasePrice,
          unitPrice,
          taxRatePct,
          note: values.get('note') || undefined
        })
      });
      form.reset();
      setMovementProductId('');
      setRefresh(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật kho');
    } finally {
      setBusy(false);
    }
  }

  function addSaleItem() {
    const product = products.find(item => item._id === saleProductId);
    if (!product || !branchId) {
      setError('Chọn chi nhánh và mặt hàng trước khi thêm vào phiếu.');
      return;
    }
    if (saleItems.some(item => item.productId === product._id)) {
      setError('Mặt hàng này đã có trong phiếu; hãy xóa dòng cũ nếu muốn thay đổi số lượng.');
      return;
    }
    const stock = product.branches?.find((item: any) => String(item.branchId) === branchId);
    if (!stock || stock.quantity < saleQty) {
      setError(`Tồn kho ${product.name} không đủ.`);
      return;
    }
    setSaleItems(items => [...items, {
      productId: product._id, code: product.code, name: product.name,
      qty: saleQty, unitPrice: Number(product.sellingPrice ?? 0),
      taxRatePct: Number(product.taxRatePct ?? 0), available: Number(stock.quantity ?? 0)
    }]);
    setSaleProductId('');
    setSaleQty(1);
    setError('');
  }

  async function dispenseSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (!branchId || !saleItems.length) {
      setError('Chọn chi nhánh và thêm ít nhất một mặt hàng.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<any>('/inventory/dispense', {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          idempotencyKey: crypto.randomUUID(),
          patient: { fullName: values.get('customerName'), phone: values.get('customerPhone') },
          paymentMethod: values.get('paymentMethod'),
          items: saleItems.map(item => ({ productId: item.productId, qty: item.qty, unitPrice: item.unitPrice, taxRatePct: item.taxRatePct }))
        })
      });
      setLastInvoice(result.invoice);
      setSaleItems([]);
      event.currentTarget.reset();
      setRefresh(value => value + 1);
      setError(result.replayed ? 'Phiếu đã được ghi nhận trước đó; không xuất kho lần nữa.' : '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể xuất kho/lập phiếu bán');
    } finally { setBusy(false); }
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true); setError(''); setProductNotice('');
    try {
      await api('/inventory/products', { method: 'POST', body: JSON.stringify({
        branchId,
        code: values.get('code'), name: values.get('name'),
        inventoryCategory: values.get('inventoryCategory'), unit: values.get('unit'),
        volume: values.get('volume') || undefined,
        activeIngredients: String(values.get('activeIngredients') ?? '').split(',').map(value => value.trim()).filter(Boolean),
        purchasePrice: Number(values.get('purchasePrice')), sellingPrice: Number(values.get('sellingPrice')),
        taxRatePct: Number(values.get('taxRatePct')), reorderLevel: Number(values.get('reorderLevel') ?? 0)
      }) });
      form.reset();
      setProductNotice('Đã thêm mặt hàng vào danh mục; tồn kho ban đầu bằng 0.');
      setRefresh(value => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể thêm mặt hàng'); }
    finally { setBusy(false); }
  }

  function exportInventory() {
    const rows: Array<Array<string | number>> = [
      ['Mã hàng','Tên hàng','Nhóm','Chi nhánh','Tồn','Giá nhập','Giá bán','Thuế mặc định (%)','Mức cảnh báo'],
      ...products.flatMap(product => (product.branches ?? [])
        .filter((stock: any) => !branchId || String(stock.branchId) === branchId)
        .map((stock: any) => [product.code,product.name,product.inventoryCategory ?? '',branchName(stock.branchId),stock.quantity,product.purchasePrice,product.sellingPrice,product.taxRatePct ?? 0,stock.reorderLevel ?? 0]))
    ];
    const content = rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"','""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${content}`],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href = url; link.download = `h2o-skin-ton-kho-${new Date().toISOString().slice(0,10)}.csv`; link.click(); URL.revokeObjectURL(url);
  }

  const branchName = (id: string) => branches.find(branch => branch._id === String(id))?.name ?? '—';
  const money = (value: number) => `${Number(value ?? 0).toLocaleString('vi-VN')} đ`;
  const movementLabel: Record<string, string> = { in: 'Nhập kho', out: 'Xuất kho', dispense: 'Xuất bán/cấp phát', return: 'Trả kho', adjust: 'Số dư tồn đầu kỳ' };

  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm font-semibold uppercase tracking-widest text-teal-700">Vận hành</p><h1 className="mt-1 text-2xl font-bold">Kho dược mỹ phẩm & vật tư</h1><p className="mt-1 text-sm text-slate-500">Tồn hiện tại, giá vốn, giá bán và nhật ký nhập-xuất theo chi nhánh.</p></div>
      <label className="min-w-60 text-sm font-medium">Chi nhánh<select className="input mt-1" value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">Tất cả chi nhánh</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></label>
    </div>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}{(error.includes('401') || error.includes('403')) && <> — cần đăng nhập bằng tài khoản có quyền kho. <button onClick={onRequestLogin} className="ml-1 font-bold underline">Đăng nhập quản trị</button></>}</div>}
    {productNotice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{productNotice}</p>}
    <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Các mặt hàng, số dư đầu kỳ và giá đang hiển thị là dữ liệu demo để thử giao diện; hãy thay bằng tồn kho và giá theo chứng từ thực tế.</p>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <Card title="Số lượng đang còn" value={`${summary?.quantityOnHand ?? '—'} đơn vị`} />
      <Card title="Giá trị tồn theo giá nhập" value={summary ? money(summary.inventoryCostValue) : '—'} />
      <Card title="Giá trị bán dự kiến" value={summary ? money(summary.retailValue) : '—'} />
      <Card title="Đã nhập / nhận trả" value={`${summary?.receivedQuantity ?? '—'} đơn vị`} />
      <Card title="Đã xuất / cấp phát" value={`${summary?.issuedQuantity ?? '—'} đơn vị`} />
    </div>
    <details className="rounded-xl border bg-white p-4">
      <summary className="cursor-pointer font-bold">Thêm mặt hàng dược/vật tư</summary>
      <p className="mt-2 text-sm text-slate-500">Nhập mã hàng, giá theo chứng từ và mức thuế phù hợp. Mặt hàng mới không tự tạo tồn kho.</p>
      <form onSubmit={createProduct} className="mt-4 grid gap-3 md:grid-cols-4">
        <Field label="Mã hàng"><input required name="code" className="input" /></Field><Field label="Tên hàng"><input required name="name" className="input" /></Field><Field label="Nhóm hàng"><input required name="inventoryCategory" className="input" /></Field><Field label="Đơn vị"><input required name="unit" placeholder="hộp/chai/tuýp" className="input" /></Field>
        <Field label="Quy cách"><input name="volume" className="input" /></Field><Field label="Hoạt chất"><input name="activeIngredients" placeholder="Phân tách bằng dấu phẩy" className="input" /></Field><Field label="Giá nhập"><input required type="number" min="0" name="purchasePrice" className="input" /></Field><Field label="Giá bán"><input required type="number" min="0" name="sellingPrice" className="input" /></Field>
        <Field label="Thuế mặc định (%)"><input type="number" min="0" max="100" step="0.1" name="taxRatePct" defaultValue="0" className="input" /></Field><Field label="Cảnh báo tồn dưới"><input type="number" min="0" name="reorderLevel" defaultValue="0" className="input" /></Field><button disabled={busy || !branchId} className="self-end rounded-lg bg-teal-800 px-4 py-2.5 font-semibold text-white disabled:opacity-50">Thêm mặt hàng</button>
      </form>
    </details>
    <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
      <div className="overflow-hidden rounded-xl border bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4"><h2 className="font-bold">Danh mục tồn kho</h2><div className="flex items-center gap-2"><input value={productSearch} onChange={event => setProductSearch(event.target.value)} className="input !w-52 !py-1.5" placeholder="Tìm mã/tên/hoạt chất" /><button onClick={exportInventory} className="rounded-md border px-3 py-1.5 text-xs font-semibold">Xuất CSV tồn kho</button><span className="text-sm text-amber-700">{summary?.lowStockCount ?? 0} mặt hàng tồn thấp</span></div></div>
        <div className="max-h-[70vh] overflow-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="sticky top-0 z-10 bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="p-3">Mã / mặt hàng</th><th className="p-3">Chi nhánh</th><th className="p-3">Tồn</th><th className="p-3">Giá nhập / giá bán</th><th className="p-3">Mức cảnh báo</th></tr></thead><tbody className="divide-y">
          {products.filter(product => `${product.code} ${product.name} ${product.inventoryCategory} ${(product.activeIngredients ?? []).join(' ')}`.toLocaleLowerCase('vi').includes(productSearch.toLocaleLowerCase('vi'))).flatMap(product => (product.branches ?? []).filter((stock: any) => !branchId || String(stock.branchId) === branchId).map((stock: any, index: number) => <tr key={`${product._id}-${stock.branchId}-${index}`}><td className="p-3"><p className="font-semibold">{product.name}</p><p className="text-xs text-slate-500">{product.inventoryCategory ?? 'Kho'} · {product.code} · {product.unit ?? 'đơn vị'}{product.volume ? ` · ${product.volume}` : ''}</p></td><td className="p-3">{branchName(stock.branchId)}</td><td className={`p-3 font-bold ${stock.quantity <= stock.reorderLevel ? 'text-amber-700' : ''}`}>{stock.quantity}</td><td className="p-3"><PriceEditor product={product} branchId={String(stock.branchId)} onSaved={() => setRefresh(value => value + 1)} onError={setError} /></td><td className="p-3">{stock.reorderLevel ?? 0}</td></tr>))}
          {!products.length && <tr><td className="p-6 text-center text-slate-500" colSpan={5}>Chưa có mặt hàng kho hoặc chưa tải được dữ liệu.</td></tr>}
        </tbody></table></div>
      </div>
      <form onSubmit={recordMovement} className="space-y-3 rounded-xl border bg-white p-4">
        <h2 className="font-bold">Ghi nhận nhập / xuất kho</h2>
        {!branchId && <Field label="Chi nhánh"><select required name="branchId" className="input"><option value="">Chọn chi nhánh</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></Field>}
        <Field label="Mặt hàng"><select required name="productId" value={movementProductId} onChange={event => setMovementProductId(event.target.value)} className="input"><option value="">Chọn mặt hàng</option>{products.map(product => <option key={product._id} value={product._id}>{product.code} — {product.name}</option>)}</select></Field>
        <Field label="Loại giao dịch"><select name="type" className="input"><option value="in">Nhập hàng</option><option value="out">Xuất kho</option><option value="dispense">Xuất bán / cấp phát</option><option value="return">Trả hàng vào kho</option></select></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Số lượng"><input required min="0.01" step="0.01" type="number" name="qty" className="input" /></Field><Field label="Giá giao dịch chưa thuế / đơn vị"><input min="0" step="1000" type="number" name="unitPrice" className="input" placeholder={movementProductId ? `Mặc định ${money(products.find(product => product._id === movementProductId)?.purchasePrice ?? 0)}` : 'Tự lấy giá mặt hàng'} /></Field></div>
        <Field label="Thuế (%) — áp dụng cho giao dịch này"><input min="0" max="100" step="0.1" type="number" name="taxRatePct" className="input" defaultValue="0" /></Field>
        {movementProductId && <p className="text-xs text-slate-500">Giá mặc định nhập: {money(products.find(product => product._id === movementProductId)?.purchasePrice ?? 0)} · giá mặc định xuất: {money(products.find(product => product._id === movementProductId)?.sellingPrice ?? 0)}. Thuế được tính trên giá giao dịch chưa thuế; vui lòng chọn đúng mức theo chứng từ/quy định áp dụng.</p>}
        <Field label="Ghi chú"><input name="note" className="input" placeholder="Nhà cung cấp, lý do xuất..." /></Field>
        <button disabled={busy || !products.length || !movementProductId} className="w-full rounded-lg bg-teal-700 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{busy ? 'Đang ghi...' : 'Ghi nhận giao dịch'}</button>
      </form>
    </div>
    <form onSubmit={dispenseSale} className="space-y-4 rounded-xl border bg-white p-5">
      <div><h2 className="text-lg font-bold">Xuất nhiều thuốc/vật tư và lập phiếu bán</h2><p className="mt-1 text-sm text-slate-500">Thêm nhiều mặt hàng vào cùng một phiếu; tồn chỉ trừ khi lưu thành công. Giá và thuế theo thiết lập từng mặt hàng.</p></div>
      {!branchId ? <label className="block max-w-sm text-sm font-medium">Chọn chi nhánh xuất hàng<select required className="input mt-1" value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">Chọn chi nhánh</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></label> : <p className="text-sm font-semibold">Xuất tại: {branchName(branchId)}</p>}
      <div className="grid gap-2 md:grid-cols-[2fr_120px_auto]"><select value={saleProductId} onChange={event => setSaleProductId(event.target.value)} className="input"><option value="">Chọn mặt hàng</option>{products.map(product => { const stock = product.branches?.find((item: any) => String(item.branchId) === branchId); return <option key={product._id} value={product._id} disabled={!stock || stock.quantity <= 0}>{product.code} · {product.name} · Tồn {stock?.quantity ?? 0} · {money(product.sellingPrice)}</option>; })}</select><input aria-label="Số lượng xuất" type="number" min="0.01" step="0.01" value={saleQty} onChange={event => setSaleQty(Number(event.target.value))} className="input" /><button type="button" onClick={addSaleItem} className="rounded-lg border px-4 font-semibold">Thêm hàng</button></div>
      {saleItems.length > 0 && <div className="max-h-72 overflow-auto rounded-lg border"><table className="w-full min-w-[700px] text-sm"><thead className="sticky top-0 bg-slate-100"><tr><th className="p-2 text-left">Mặt hàng</th><th className="p-2">Tồn / SL</th><th className="p-2">Đơn giá</th><th className="p-2">Thuế</th><th className="p-2">Thành tiền</th><th className="p-2"></th></tr></thead><tbody className="divide-y">{saleItems.map((item,index) => <tr key={item.productId}><td className="p-2">{item.name}<p className="text-xs text-slate-500">{item.code}</p></td><td className="p-2 text-center">{item.available} / <input aria-label={`Số lượng ${item.name}`} type="number" min="0.01" max={item.available} step="0.01" value={item.qty} onChange={event => setSaleItems(lines => lines.map((line,lineIndex) => lineIndex === index ? {...line,qty:Number(event.target.value)} : line))} className="input inline-block !w-20 !py-1" /></td><td className="p-2"><input aria-label={`Giá bán ${item.name}`} type="number" min="0" step="1000" value={item.unitPrice} onChange={event => setSaleItems(lines => lines.map((line,lineIndex) => lineIndex === index ? {...line,unitPrice:Number(event.target.value)} : line))} className="input !w-32 !py-1" /></td><td className="p-2"><input aria-label={`Thuế ${item.name}`} type="number" min="0" max="100" step="0.1" value={item.taxRatePct} onChange={event => setSaleItems(lines => lines.map((line,lineIndex) => lineIndex === index ? {...line,taxRatePct:Number(event.target.value)} : line))} className="input !w-20 !py-1" />%</td><td className="p-2 text-right">{money(item.qty * item.unitPrice * (1 + item.taxRatePct / 100))}</td><td className="p-2"><button type="button" onClick={() => setSaleItems(lines => lines.filter((_,lineIndex) => lineIndex !== index))} className="text-rose-700">Xóa</button></td></tr>)}</tbody></table></div>}
      <div className="grid gap-3 md:grid-cols-4"><Field label="Tên khách hàng"><input required minLength={2} name="customerName" className="input" /></Field><Field label="Số điện thoại"><input required minLength={8} name="customerPhone" className="input" /></Field><Field label="Thanh toán"><select name="paymentMethod" className="input"><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="unpaid">Ghi công nợ / chưa thu</option></select></Field><button disabled={busy || !saleItems.length} className="self-end rounded-lg bg-teal-800 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{busy ? 'Đang xuất…' : 'Xuất kho & tạo phiếu'}</button></div>
      {lastInvoice && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4"><div><strong>Đã tạo phiếu {lastInvoice.receiptNo}</strong><p className="text-sm">Tổng {money(lastInvoice.total)} · Thuế {money(lastInvoice.taxTotal)}</p></div><button type="button" onClick={() => printInvoice(lastInvoice)} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">In phiếu bán thuốc</button></div>}
    </form>
    <div className="overflow-hidden rounded-xl border bg-white">
      <div className="border-b p-4"><h2 className="font-bold">Nhật ký nhập-xuất gần nhất</h2></div>
      <div className="max-h-[70vh] overflow-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="sticky top-0 z-10 bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="p-3">Thời gian</th><th className="p-3">Mặt hàng</th><th className="p-3">Chi nhánh</th><th className="p-3">Loại</th><th className="p-3">SL</th><th className="p-3">Giá giao dịch</th><th className="p-3">Thuế</th><th className="p-3">Ghi chú</th></tr></thead><tbody className="divide-y">
        {movements.map(movement => <tr key={movement._id}><td className="p-3">{new Date(movement.createdAt).toLocaleString('vi-VN')}</td><td className="p-3">{movement.productId?.name ?? '—'}</td><td className="p-3">{movement.branchId?.name ?? branchName(movement.branchId)}</td><td className="p-3">{movementLabel[movement.type] ?? movement.type}</td><td className="p-3">{movement.qty}</td><td className="p-3">{movement.unitPrice == null ? (movement.unitCost == null ? '—' : money(movement.unitCost)) : money(movement.unitPrice)}</td><td className="p-3">{Number(movement.taxRatePct ?? 0)}% · {money(movement.taxAmount ?? 0)}</td><td className="p-3">{movement.note ?? '—'}</td></tr>)}
        {!movements.length && <tr><td className="p-6 text-center text-slate-500" colSpan={8}>Chưa có giao dịch kho.</td></tr>}
      </tbody></table></div>
    </div>
  </section>;
}

function Equipment({ branches, isSuperAdmin, onRequestLogin }: { branches: any[]; isSuperAdmin: boolean; onRequestLogin: () => void }) {
  const [branchId, setBranchId] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState('');

  useEffect(() => {
    if (!isSuperAdmin && !branchId && branches.length) setBranchId(branches[0]._id);
  }, [branches, branchId, isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin && !branchId) return;
    const query = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    api<any[]>(`/equipment${query}`).then(setItems).catch((cause: Error) => setError(cause.message));
  }, [branchId, isSuperAdmin]);

  async function updateStatus(item: any, status: string) {
    setSavingId(item._id);
    setError('');
    try {
      const saved = await api<any>(`/equipment/${item._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ branchId: String(item.branchId?._id ?? item.branchId), status })
      });
      setItems(current => current.map(existing => existing._id === item._id ? { ...existing, ...saved } : existing));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật thiết bị');
    } finally {
      setSavingId('');
    }
  }

  const statusLabel: Record<string, string> = { operational: 'Đang hoạt động', maintenance: 'Đang bảo trì', inactive: 'Ngừng sử dụng' };
  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold uppercase tracking-widest text-teal-700">Cơ sở vật chất</p><h1 className="mt-1 text-2xl font-bold">Thiết bị & máy móc</h1><p className="mt-1 text-sm text-slate-500">Theo dõi thiết bị theo chi nhánh và tình trạng bảo trì.</p></div>
      <label className="min-w-60 text-sm font-medium">Chi nhánh<select className="input mt-1" value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">Tất cả chi nhánh</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></label>
    </div>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}{(error.includes('401') || error.includes('403')) && <> — cần đăng nhập bằng tài khoản quản trị. <button onClick={onRequestLogin} className="ml-1 font-bold underline">Đăng nhập quản trị</button></>}</div>}
    <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Thông tin mẫu được lấy từ danh mục thiết bị chi nhánh; xuất xứ, chỉ định và lịch bảo trì cần được xác nhận/cập nhật theo hồ sơ máy thực tế.</p>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{items.map(item => <article key={item._id} className="rounded-xl border bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-teal-700">{item.code} · {item.category ?? 'Thiết bị'}</p><h2 className="mt-1 text-lg font-bold">{item.name}</h2><p className="mt-1 text-sm text-slate-500">{item.branchId?.name ?? branches.find(branch => branch._id === String(item.branchId))?.name ?? '—'}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.status === 'operational' ? 'bg-emerald-100 text-emerald-800' : item.status === 'maintenance' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>{statusLabel[item.status] ?? item.status}</span></div>
      <dl className="mt-4 space-y-2 text-sm"><div><dt className="inline text-slate-500">Xuất xứ: </dt><dd className="inline">{item.origin ?? 'Chưa cập nhật'}</dd></div><div><dt className="inline text-slate-500">Bảo trì kế tiếp: </dt><dd className="inline">{item.nextMaintenanceAt ? new Date(item.nextMaintenanceAt).toLocaleDateString('vi-VN') : 'Chưa lên lịch'}</dd></div><div><dt className="inline text-slate-500">Chỉ định: </dt><dd className="inline">{item.indications?.join(', ') || 'Chưa cập nhật'}</dd></div></dl>
      <label className="mt-4 block text-sm font-medium">Cập nhật tình trạng<select className="input mt-1" value={item.status} disabled={savingId === item._id} onChange={event => updateStatus(item, event.target.value)}>{Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </article>)}
    {!items.length && !error && <div className="rounded-xl border bg-white p-8 text-center text-slate-500 md:col-span-2 xl:col-span-3">Chưa có thiết bị được đăng ký.</div>}</div>
  </section>;
}

function PriceEditor({ product, branchId, onSaved, onError }: { product: any; branchId: string; onSaved: () => void; onError: (message: string) => void }) {
  const [saving, setSaving] = useState(false);
  async function savePrices(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setSaving(true);
    onError('');
    try {
      await api(`/inventory/products/${product._id}/prices`, {
        method: 'PATCH',
        body: JSON.stringify({
          branchId,
          purchasePrice: Number(values.get('purchasePrice')),
          sellingPrice: Number(values.get('sellingPrice')),
          taxRatePct: Number(values.get('taxRatePct'))
        })
      });
      onSaved();
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Không thể cập nhật giá');
    } finally {
      setSaving(false);
    }
  }
  return <form onSubmit={savePrices} className="flex min-w-[450px] items-center gap-2">
    <label className="text-xs text-slate-500">Nhập<input aria-label={`Giá nhập ${product.name}`} name="purchasePrice" type="number" min="0" step="1000" defaultValue={product.purchasePrice ?? 0} className="input mt-1 !w-32 !py-1.5" /></label>
    <label className="text-xs text-slate-500">Bán<input aria-label={`Giá bán ${product.name}`} name="sellingPrice" type="number" min="0" step="1000" defaultValue={product.sellingPrice ?? 0} className="input mt-1 !w-32 !py-1.5" /></label>
    <label className="text-xs text-slate-500">Thuế %<input aria-label={`Thuế ${product.name}`} name="taxRatePct" type="number" min="0" max="100" step="0.1" defaultValue={product.taxRatePct ?? 0} className="input mt-1 !w-20 !py-1.5" /></label>
    <button disabled={saving} className="mt-4 rounded-md border px-2 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">{saving ? '...' : 'Lưu giá'}</button>
  </form>;
}

function Field({ label, children }: any) { return <label className="block text-sm font-medium text-slate-700">{label}<div className="mt-1">{children}</div></label>; }
function Card({ title, value }: { title: string; value: string }) { return <div className="rounded-xl border bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{title}</p><p className="mt-2 text-xl font-bold">{value}</p></div>; }
