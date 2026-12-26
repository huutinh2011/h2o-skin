# H2O Skin Monorepo

Hệ thống phòng khám Da liễu với một codebase React/Capacitor cho Web, iOS và Android. Khách hàng có thể xem dịch vụ, gửi yêu cầu đặt lịch không cần đăng nhập hoặc tạo tài khoản để theo dõi lịch sử điều trị; chỉ tài khoản chủ cơ sở mới vào được giao diện quản trị.

## Cấu trúc

- `apps/api`: Fastify + MongoDB API
- `apps/client`: React/Vite/Tailwind + Capacitor
- `packages/shared`: Types, constants và schemas dùng chung
- `docker-compose.yml`: MongoDB replica set, Redis và MinIO cho phát triển local
- `docker-compose.demo.yml`: toàn bộ giao diện/API và hạ tầng cho demo Docker

## Chạy toàn bộ demo bằng Docker

Docker demo chạy giao diện, API, MongoDB, Redis và MinIO trong cùng một stack. MongoDB/Redis/MinIO chỉ nằm trong mạng Docker; chỉ giao diện web được publish ra cổng máy chủ.

1. Cài Docker Desktop và bật Linux containers.
2. Tạo `.env` từ `.env.example`, rồi thay `MONGO_ROOT_PASSWORD`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` và `JWT_ACCESS_SECRET` bằng giá trị ngẫu nhiên riêng. Không dùng các giá trị ví dụ cho máy chủ Internet.
3. Chạy:

```powershell
docker compose -f docker-compose.demo.yml up --build -d
```

4. Mở `http://localhost:8080`. Xem trạng thái bằng `docker compose -f docker-compose.demo.yml ps`; xem log bằng `docker compose -f docker-compose.demo.yml logs -f api client`.
5. Tắt stack bằng `docker compose -f docker-compose.demo.yml down`. Dữ liệu còn trong named volumes; chỉ xóa volumes nếu thực sự muốn xóa dữ liệu local.

API được proxy cùng origin qua `/api`, vì vậy không cần publish cổng 4000 ra Internet. Giao diện Docker mặc định có nhãn cảnh báo demo; MongoDB, Redis và MinIO chỉ dùng trong local stack, MinIO được publish loopback để ảnh ký URL dùng được trên máy đó. `docker-compose.demo.yml` là cấu hình chạy thử/self-host, không phải cấu hình production tuân thủ y tế. Chỉ đưa dữ liệu tổng hợp/giả lập vào bản demo; không dùng hồ sơ, ảnh lâm sàng hoặc thông tin bệnh nhân thật. Không commit `.env`, backup MongoDB, ảnh hoặc database dump vào GitHub.

Muốn có URL dùng thử miễn phí qua Cloudflare Pages, Render, MongoDB Atlas và Cloudflare R2, xem [DEPLOY.md](./DEPLOY.md). Cần tự tạo tài khoản/dịch vụ và nhập secrets trong dashboard nhà cung cấp; không gửi secret trong chat.

Để nạp dữ liệu demo vào database trống, đặt `SEED_DEMO=YES` và `SEED_OWNER_PASSWORD` (tối thiểu 12 ký tự) rồi chạy `corepack pnpm --filter @dermacare/api seed` trên máy có thể truy cập MongoDB. Lệnh dừng nếu database có dữ liệu; không xóa collections. Docker demo có thể seed bằng `docker compose -f docker-compose.demo.yml exec -e SEED_DEMO=YES -e SEED_OWNER_PASSWORD="your-unique-long-password" api node apps/api/dist/scripts/seed.js`. Email mặc định của chủ cơ sở demo là `owner@h2oskin.local`; seed script chỉ tạo dữ liệu minh họa.

Để chạy trên domain miễn phí, cần cấu hình hosting HTTPS, MongoDB Atlas và S3-compatible private bucket với endpoint công khai đã xác thực; free tier có thể ngủ, giới hạn tài nguyên hoặc mất dữ liệu/không có SLA. Tạo `JWT_ACCESS_SECRET` riêng dài ít nhất 32 ký tự; production API từ chối khởi động nếu thiếu secret/database và không dùng credential MinIO mặc định.

## Bắt đầu

1. Sao chép `.env.example` thành `.env`.
2. Cài pnpm và chạy `pnpm install`.
3. Chạy `pnpm infra:up`.
4. Chạy `pnpm dev`.

## Scripts build mobile

- `pnpm android:sync`
- `pnpm ios:sync`

## Kho & thiết bị

Sau khi chủ cơ sở đăng nhập, các màn quản trị làm việc với dữ liệu API:

- **Lịch khám:** chọn ngày/cơ sở, tạo lịch tại quầy từ slot trống, check-in/cập nhật trạng thái, phân bác sĩ/phòng/thiết bị; lưu kiểm tra xung đột.
- **Xác nhận lịch:** lịch mới ở trạng thái chờ xác nhận; chủ cơ sở có nút **Xác nhận lịch** ngay trong danh sách lịch ngày. Thay đổi trạng thái được ghi vào audit log.
- **Khách hàng:** tra cứu hồ sơ, số điện thoại, số lượt hẹn và lần điều trị gần nhất; liên kết tài khoản tự đăng ký sau khi nhân viên xác minh danh tính trực tiếp.
- **Tài khoản bệnh nhân:** khách hàng đăng ký bằng họ tên, email, số điện thoại và mật khẩu; đăng nhập bằng email hoặc số điện thoại. Cổng bệnh nhân hiển thị lịch hẹn, hồ sơ EMR đã được bác sĩ ký, đơn đã ký/cấp phát, gói liệu trình và phiếu thu của chính tài khoản đó.
- **Bảo vệ hồ sơ:** hồ sơ cũ không tự động gắn chỉ dựa trên số điện thoại. Nhân viên chọn **Liên kết sau xác minh** trong menu Khách hàng sau khi kiểm tra danh tính; thao tác được audit. Hệ thống hiện chưa cấu hình OTP/email verification nên cần triển khai nhà cung cấp xác minh trước khi mở đăng ký công khai cho môi trường production.
- **Nhắc lịch:** hiển thị lịch pending/confirmed trong 24 giờ tới. Chủ cơ sở/lễ tân mở SMS hoặc gọi và ghi nhận kênh đã dùng. Chưa có SMS/Zalo tự động vì chưa cấu hình nhà cung cấp/khoá dịch vụ.
- **EMR Da liễu:** bệnh sử, rà dị ứng, loại da/Fitzpatrick, khám lâm sàng, tổn thương, chẩn đoán, đánh giá, phác đồ, hướng dẫn, tái khám, phản ứng phụ, ảnh lâm sàng riêng tư; lưu nháp/ký khóa hồ sơ, soạn đơn nhiều thuốc.
- **Thu ngân:** lập phiếu dịch vụ, danh sách phiếu thuốc/dịch vụ, thu công nợ, in chứng từ nội bộ và xuất CSV.
- **Kho dược/vật tư:** thêm mặt hàng, sửa giá nhập/bán/thuế mặc định, tìm kiếm, theo dõi tồn, nhập-xuất, xuất nhiều thuốc/vật tư một lần để trừ kho/lập phiếu, in phiếu và xuất CSV. Các tiêu đề bảng giữ cố định khi cuộn.
- **Máy móc:** xem thiết bị và cập nhật trạng thái.

API trọng tâm:

- `GET/PATCH /appointments`, `PATCH /appointments/:id/coordination`, `POST /appointments/:id/reminders`
- `POST /auth/patient/register`, `POST /auth/patient/login`, `GET /portal/records`, `GET/POST /patients`
- `GET/POST/PATCH /encounters`, `POST /encounters/:id/sign`, `GET/POST /prescriptions`
- `GET/POST /invoices`, `POST /invoices/:id/payment`
- `GET/POST /inventory/products`, `POST /inventory/movements`, `POST /inventory/dispense`, `PATCH /inventory/products/:id/prices`

Với MongoDB local và database dev đã có dữ liệu cơ sở, có thể thêm dữ liệu minh họa kho/thiết bị mà không xóa dữ liệu hiện có:

```powershell
$env:MONGO_URI = "mongodb://127.0.0.1:27017/dermacare"
corepack pnpm --filter @dermacare/api seed:inventory-demo
```

## Nạp danh mục H2O Skin

Với MongoDB local có sẵn các chi nhánh, chạy lệnh sau để thêm 200 SKU gợi ý và 30 dịch vụ tham khảo:

```powershell
$env:MONGO_URI = "mongodb://127.0.0.1:27017/dermacare"
corepack pnpm --filter @dermacare/api seed:h2oskin-catalog
```

Để giữ duy nhất cơ sở H2O Skin `QN-BTX` và chuyển tồn kho/lịch sử, dịch vụ, nhân sự, quyền truy cập, thiết bị sang đó (các chi nhánh khác sẽ bị xóa sau khi xác minh hết tham chiếu), dùng:

```powershell
$env:MONGO_URI = "mongodb://127.0.0.1:27017/dermacare"
$env:TARGET_BRANCH_CODE = "QN-BTX"
$env:CONFIRM_BRANCH_MERGE = "YES"
corepack pnpm --filter @dermacare/api db:consolidate-branches
Remove-Item Env:CONFIRM_BRANCH_MERGE
```

Chỉ chạy sau khi đã chọn đúng cơ sở giữ lại và có bản sao lưu MongoDB.

Lệnh này không xóa mặt hàng/dịch vụ hiện có; mặt hàng mới bắt đầu với tồn kho 0. Giá sản phẩm và dịch vụ chỉ là ước tính để nhập liệu ban đầu, không phải báo giá nhà cung cấp hay bảng giá chính thức. Hãy xác minh tên hàng, quy cách, nguồn cung, giá và mức thuế với chứng từ thực tế trước khi sử dụng. Giao dịch kho cho phép nhập giá và tỷ lệ thuế; hệ thống lưu số tiền thuế tính theo giá giao dịch.

Giá, mặt hàng mẫu và số dư đầu kỳ chỉ dùng để thử giao diện; cần thay bằng giá mua/bán, tồn thực tế và chứng từ của phòng khám. Số dư đầu kỳ được ghi là `adjust`, không tính thành số lượng nhập hoặc xuất.
