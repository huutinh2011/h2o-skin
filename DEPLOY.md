# Triển khai demo miễn phí

Phương án này dùng Cloudflare Pages cho giao diện, Render cho API, MongoDB Atlas cho database và Cloudflare R2 cho ảnh private. Cloudflare Pages có URL `*.pages.dev`; Render cấp URL `*.onrender.com`. Tên URL thực tế được chọn khi tạo dịch vụ.

> Đây là môi trường demo để thử với dữ liệu giả lập, không phải hệ thống production y tế. Render free có thể sleep khi không có truy cập và khởi động lại chậm. Không nhập hồ sơ, ảnh lâm sàng hoặc thông tin bệnh nhân thật. Không bật nhiều API instance: cơ chế khóa lịch hiện tại chỉ nằm trong bộ nhớ của một tiến trình.

## 1. Chuẩn bị MongoDB Atlas

1. Tạo cluster MongoDB Atlas miễn phí và database `dermacare`.
2. Tạo database user riêng có quyền đọc/ghi vào database này; dùng mật khẩu mạnh.
3. Trong Network Access, chỉ thêm outbound IP/CIDR mà dịch vụ Render của bạn cần, nếu dashboard Render cung cấp. Nếu không thể giới hạn nguồn kết nối, chỉ sử dụng database này cho dữ liệu demo và mật khẩu riêng.
4. Lấy connection string dạng `mongodb+srv://.../dermacare?...`; giữ nó ở nơi riêng, không commit vào Git.

## 2. Tạo API trên Render

Tạo **Web Service** từ repository `huutinh2011/h2o-skin`, branch `main`, runtime **Node** và root directory để trống. Cấu hình:

- Build command:

  ```sh
  corepack enable && corepack pnpm install --frozen-lockfile --prod=false && corepack pnpm --filter @dermacare/shared build && corepack pnpm --filter @dermacare/api build
  ```

- Start command:

  ```sh
  corepack pnpm --filter @dermacare/api start
  ```

- Health check path: `/health`
- Node version: `22`
- Instance: một instance duy nhất cho demo.

Thêm các environment variables trong Render Dashboard (không đưa giá trị secret vào Git):

| Key | Giá trị |
|---|---|
| `NODE_ENV` | `production` |
| `MONGO_URI` | MongoDB Atlas connection string |
| `JWT_ACCESS_SECRET` | Secret ngẫu nhiên riêng, tối thiểu 32 ký tự |
| `CORS_ORIGINS` | URL production của Cloudflare Pages, ví dụ `https://<ten-site>.pages.dev` |
| `S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `S3_PUBLIC_ENDPOINT` | Cùng endpoint R2 ở trên; đây là endpoint dùng trong signed URL |
| `S3_REGION` | `auto` |
| `S3_ACCESS_KEY` | Access key của R2 API token |
| `S3_SECRET_KEY` | Secret key của R2 API token |
| `S3_BUCKET_CLINICAL` | Tên bucket R2 riêng tư |
| `S3_FORCE_PATH_STYLE` | `true` |
| `SIGNED_URL_TTL_SECONDS` | `300` |

Render tự cấp `PORT`; không đặt `PORT` thủ công. Tạo JWT secret bằng Node trên máy của bạn:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Sau khi deploy, ghi lại URL API, ví dụ `https://<ten-api>.onrender.com`.

## 3. Tạo bucket ảnh private trên Cloudflare R2

1. Tạo bucket riêng cho demo, không bật public access.
2. Tạo R2 API token chỉ có quyền đọc/ghi object trong bucket demo đó; đặt Access Key/Secret Key vào Render Dashboard.
3. Cấu hình CORS của bucket cho phép origin chính xác của Pages site, method `GET` và `PUT`, header `Content-Type`. Signed URL có thời hạn ngắn; không tạo public URL cho object.
4. Đặt `S3_ENDPOINT` và `S3_PUBLIC_ENDPOINT` bằng R2 S3 API endpoint `https://<account-id>.r2.cloudflarestorage.com`, không thêm tên bucket vào endpoint.

## 4. Tạo website trên Cloudflare Pages

Kết nối repository `huutinh2011/h2o-skin`, branch `main`. Dùng các cấu hình build:

- Root directory: `/`
- Build command:

  ```sh
  corepack pnpm install --frozen-lockfile && corepack pnpm --filter @dermacare/shared build && corepack pnpm --filter @dermacare/client build
  ```

- Build output directory: `apps/client/dist`
- Environment variables:
  - `NODE_VERSION=22`
  - `PNPM_VERSION=9.15.4`
  - `VITE_API_URL=https://<ten-api>.onrender.com`
  - `VITE_DEMO_MODE=true`

Sau lần deploy Pages đầu tiên, lấy URL `https://<ten-site>.pages.dev`, cập nhật chính xác URL đó vào `CORS_ORIGINS` trên Render, rồi redeploy API. Nếu đổi URL Pages, cập nhật CORS và build lại client nếu URL API thay đổi.

## 5. Nạp dữ liệu demo và kiểm tra

Chỉ chạy seed trên database demo mới, đang trống. Từ máy phát triển, dùng connection string Atlas trong terminal PowerShell; không lưu secret vào repository:

```powershell
$env:MONGO_URI = "<MongoDB Atlas connection string>"
$env:SEED_DEMO = "YES"
$env:SEED_OWNER_PASSWORD = "<mat-khau-demo-rieng-toi-thieu-12-ky-tu>"
corepack pnpm --filter @dermacare/api seed
Remove-Item Env:SEED_DEMO
Remove-Item Env:SEED_OWNER_PASSWORD
```

Nếu cần đổi email chủ cơ sở demo, đặt thêm `SEED_OWNER_EMAIL` trước khi chạy seed. Email mặc định là `owner@h2oskin.local`. Seed từ chối database đã có dữ liệu; không chạy trên database phòng khám đang sử dụng.

Kiểm tra `https://<ten-api>.onrender.com/health`, mở URL Pages, thử đặt lịch công khai và đăng nhập chủ cơ sở bằng email cùng mật khẩu đã seed. Render free có thể cần thời gian wake-up ở request đầu tiên.

## Cấu hình Docker chạy trên máy khác

Để chạy toàn stack local thay vì hosting, xem hướng dẫn Docker trong [README.md](./README.md). Cần bật Docker Desktop Linux engine và tạo `.env` từ `.env.example`; không chép `.env` thật lên GitHub.
