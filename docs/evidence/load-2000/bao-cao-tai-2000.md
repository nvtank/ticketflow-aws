# BÁO CÁO KIỂM THỬ TẢI HỆ THỐNG TICKFLOW TRÊN AWS SINGAPORE

> **Trạng thái:** BÁO CÁO CHÍNH THỨC — SINH TỪ DỮ LIỆU KIỂM THỬ THỰC TẾ (KHÔNG DÙNG SỐ LIỆU GIẢ LẬP)

## Thông tin chung

- **Hệ thống:** TICKFLOW (TixFlow)
- **Môi trường AWS:** Profile `tixflow` · Vùng `ap-southeast-1` · Tài khoản `****4773`
- **Cấu hình ECS Fargate:** 2 `api` (0,5 vCPU/1 GiB), 2 `web` (0,25 vCPU/0,5 GiB), 1 `worker` (0,25 vCPU/0,5 GiB) · CloudFront + ALB + RDS PostgreSQL + ElastiCache Valkey
- **Khung thời gian kiểm thử (UTC+7 (Asia/Ho_Chi_Minh)):** 2026-12-13 09:45:22 (UTC+7) → 2026-12-13 09:58:43 (UTC+7)
- **Thời điểm xuất báo cáo:** 2026-12-13 10:08:01 (UTC+7)
- **Thư mục chứng cứ:** `docs/evidence/load-2000/{cloud,run,sockets,monitor}` (57 tệp)

## 1. Phân biệt loại tải & Giới hạn phạm vi

- **Người dùng ảo HTTP ẩn danh (Anonymous HTTP Virtual Users):** Lưu lượng duyệt trang và API đọc công khai không đăng nhập qua CloudFront từ 1 IP nguồn; không phải phiên WebSocket hay giao dịch mua vé.
- **Phiên Socket.IO sơ đồ ghế đồng thời (Shared Demo Customer):** 2.000 kết nối Socket.IO đã xác thực cùng vào phòng sơ đồ ghế bằng **chung 1 tài khoản demo CUSTOMER duy nhất** (1 lần đăng nhập); không mô phỏng đăng nhập đa tài khoản độc lập.
- **Không khẳng định năng lực mua vé / thanh toán (No Purchase Claims):** Không kiểm thử giữ ghế ghi DB, thanh toán PayOS hay phát hành vé QR.
- **An toàn thông tin:** Không lưu hoặc in bí mật, token, mật khẩu hay PII; mã tài khoản AWS chỉ hiển thị hậu tố `****4773`.

## 2. Điều kiện dừng tự động thực tế của bộ phát tải

- **HTTP driver (`docs/evidence/load-2000/run/summary.json`):** Dừng tự động khi tỷ lệ lỗi trượt 20 giây `> 1,00%` (tối thiểu `100` mẫu) hoặc `p95 > 3.000 ms` duy trì `2` chu kỳ hoặc `2` lần lỗi `/health` liên tiếp. Cấu hình chạy: *think time* `10–15 s`, `max_connections = 400`, `request_timeout = 12 s`, `max_rps = 200`. Thực tế dừng ở bậc `500 VUs` tại **`29/752` mẫu (`3,86% > 1,00%`)**, đỉnh **`14` request song song (in-flight)**, **`460` VUs phân biệt** đã kịp gửi yêu cầu trong `12,2 s` của bậc `plateau_500`.
- **Socket.IO driver (`docs/evidence/load-2000/sockets/summary.json`):** Tăng bậc `100 → 500 → 1.000 → 1.500 → 2.000` phiên (`14 phiên/s`), giữ `45 s` cho 4 bậc đầu và **`150 s`** cho bậc `S5_2000`. Hoàn tất không dừng sớm (`passed = true`), `0` lỗi kết nối/join/auth, `0` ngắt kết nối bất thường, `97/97` health probe đạt.

## 3. Kết quả kiểm thử HTTP Virtual Users (`docs/evidence/load-2000/run/`)

| Kịch bản | Công cụ | VUs đỉnh | Tổng req | Req/s | Lỗi (%) | p50 / p95 / p99 (ms) | Đánh giá | Chứng cứ |
|---|---|---:|---:|---:|---:|---:|---|---|
| HTTP smoke (6 VUs) | TICKFLOW HTTP Runner | 6 | 12 | 0.5 | 0.00% | 156.6 / 441.3 / 445.2 | **ĐẠT** | `docs/evidence/load-2000/run/smoke/summary.json` |
| HTTP full (500 VUs) | TICKFLOW HTTP Runner | 500 | 1.570 | 11.3 | 1.85% | 78.6 / 197.6 / 309.0 | **DỪNG TẠI 500 VUs (HTTP 429)** | `docs/evidence/load-2000/run/summary.json` |

### Chi tiết bậc tải (Plateau) — `docs/evidence/load-2000/run/summary.json`

| Bậc tải | Mục tiêu VUs | Thời lượng | Tổng req | Req/s | HTTP 200 / 429 | Lỗi (%) | p50 / p95 / p99 (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `plateau_100` | 100 | 60.0 s | 488 | 8.13 | 488 / 0 | 0.00% | 79.6 / 177.3 / 248.0 |
| `plateau_500` | 500 | 12.2 s | 477 | 39.08 | 448 / 29 | 6.08% | 76.5 / 247.3 / 367.1 |

> **Diễn giải HTTP 429:** Toàn bộ 29 lỗi đều là `HTTP 429` trên `api_events_catalog` (0 lỗi 5xx). Trong `plateau_500` bị ngắt sau 12,2 s có **460 VUs phân biệt** đã gửi yêu cầu (đỉnh **14 in-flight**, *think time* **10–15 s**). Hiện tượng 429 **nhất quán với giới hạn tần suất theo IP đơn** qua CloudFront khi ECS `main.ts` bật `trust proxy = 2`, nhưng chưa kiểm chứng tách biệt đa IP để khẳng định là nguyên nhân duy nhất.

## 4. Kết quả kiểm thử Socket.IO sơ đồ ghế đồng thời (`docs/evidence/load-2000/sockets/`)

| Kịch bản | Mục tiêu | Kết nối đỉnh | Vào sơ đồ | Lỗi / Ngắt | Thành công | Connect p50 / p95 | Đánh giá | Chứng cứ |
|---|---:|---:|---:|---:|---:|---:|---|---|
| Socket.IO readiness (1 phiên) | 1 | 1 | 1 | 0 / 0 | 100.00% | 219 / 219 ms | **ĐẠT** | `docs/evidence/load-2000/sockets/readiness-summary.json` |
| Socket.IO load (2000 phiên, giữ 150s) | 2.000 | 2.000 | 2.000 | 0 / 0 | 100.00% | 202 / 273 ms | **ĐẠT** | `docs/evidence/load-2000/sockets/summary.json` |

### Chi tiết từng bậc tải Socket.IO (`docs/evidence/load-2000/sockets/stage-summary.csv`)

| Bậc tải | Mục tiêu | Giữ tải | Kết nối / Vào phòng | Lỗi / Ngắt bất thường | Connect p50 / p95 | Join p50 / p95 |
|---|---:|---:|---:|---:|---:|---:|
| `S1_100` | 100 | 45 s | 100 / 100 | 0 / 0 | 219.0 / 263.7 ms | 62.0 / 79.3 ms |
| `S2_500` | 500 | 45 s | 500 / 500 | 0 / 0 | 202.5 / 239.5 ms | 59.5 / 71.2 ms |
| `S3_1000` | 1.000 | 45 s | 1.000 / 1.000 | 0 / 0 | 201.9 / 371.4 ms | 59.6 / 77.8 ms |
| `S4_1500` | 1.500 | 45 s | 1.500 / 1.500 | 0 / 0 | 199.7 / 244.0 ms | 59.4 / 74.4 ms |
| `S5_2000` | 2.000 | 150 s | 2.000 / 2.000 | 0 / 0 | 203.2 / 296.9 ms | 60.5 / 90.5 ms |

> **Kết quả Socket.IO 2.000 phiên:** ĐẠT **2.000/2.000 phiên vào sơ đồ ghế (100%)**, giữ ổn định **150 giây** ở bậc `S5_2000`, **0 ngắt kết nối bất thường**, **97/97** health check đạt 100%.

## 4B. Kiểm tra khả dụng liên tục (Availability Probes)

- Nguồn: `docs/evidence/load-2000/run/availability.csv` (2026-12-13 09:51:12 (UTC+7) → 2026-12-13 10:01:12 (UTC+7)) · **123/123 (100.00%)** probe đạt HTTP 200.

| Probe | Đường dẫn | Đạt / Tổng | Lỗi | p50 (ms) | p95 (ms) | Max (ms) |
|---|---|---:|---:|---:|---:|---:|
| `web_home` | `/` | 41 / 41 | 0 | 138.2 | 175.5 | 228.4 |
| `api_atsh` | `/api/v1/events/demo-anh-trai-say-hi` | 41 / 41 | 0 | 151.3 | 289.5 | 360.6 |
| `api_health` | `/api/v1/health` | 41 / 41 | 0 | 119.3 | 168.3 | 312.6 |

## 5. Quan sát hạ tầng AWS sau kiểm thử (`docs/evidence/load-2000/cloud/window-20261213-0246Z-0300Z.md`)

- **Cửa sổ CloudWatch:** 2026-12-13 09:46:00 (UTC+7) → 2026-12-13 10:00:00 (UTC+7) (14 chu kỳ 60 s; thu thập lúc 2026-12-13 10:02:02 (UTC+7)).
- **Độ phủ dữ liệu:** `complete=73`, `partial=7`, `no_datapoints=8` (`alb_elb_5xx, alb_elb_4xx, alb_target_5xx, alb_target_conn_err, alb_rejected_conn, tg_tixflow72_api_5xx, tg_tixflow72_web_5xx, tg_tixflow72_web_4xx`). **Lưu ý:** `no_datapoints` / `partial` phản ánh CloudWatch không phát mẫu, **không đồng nghĩa với giá trị 0 tường minh**.
- **ECS & Auto Scaling:** 5 task chạy ổn định không thay đổi (2 `api`, 2 `web`, 1 `worker`), `0` task dừng, `0` lần mở rộng, `0` cảnh báo.

| Chỉ số CloudWatch (60 s) | Độ phủ | Min | Avg | Max | Sum |
|---|---|---:|---:|---:|---:|
| ECS api CPU Avg (%) | `complete` (14/14) | 0.35 | 5.65 | 21.88 | 79.2 |
| ECS api CPU Max (%) | `complete` (14/14) | 1.30 | 13.76 | 43.23 | 192.6 |
| ECS api Mem Max (%) | `complete` (14/14) | 14.45 | 19.47 | 31.05 | 272.6 |
| ECS web CPU Max (%) | `complete` (14/14) | 0.87 | 2.74 | 10.19 | 38.3 |
| ECS web Mem Max (%) | `complete` (14/14) | 26.17 | 27.34 | 27.54 | 382.7 |
| ECS worker CPU Max (%) | `complete` (14/14) | 0.13 | 0.17 | 0.27 | 2.3 |
| ALB RequestCount Sum | `complete` (14/14) | 8.00 | 273.50 | 2022.00 | 3829.0 |
| ALB Target 2XX Sum | `complete` (14/14) | 8.00 | 128.50 | 1155.00 | 1799.0 |
| ALB Target 4XX Sum | `partial` (2/14) | 12.00 | 15.00 | 18.00 | 30.0 |
| ALB Target 5XX Sum | `no_datapoints` (0/14) | n/a | n/a | n/a | n/a |
| ALB TargetResponseTime p95 (s) | `complete` (14/14) | 0.00 | 0.15 | 0.79 | 2.0 |
| ALB ActiveConnectionCount Avg | `complete` (14/14) | 4.00 | 422.36 | 1004.25 | 5913.1 |
| RDS CPUUtilization Max (%) | `complete` (14/14) | 4.29 | 6.03 | 11.82 | 84.5 |
| RDS DatabaseConnections Max | `complete` (14/14) | 1.00 | 3.71 | 14.00 | 52.0 |
| RDS CPUCreditBalance Min | `partial` (2/14) | 3.21 | 3.44 | 3.68 | 6.9 |
| Valkey tixflow72-001 CPU Max (%) | `complete` (14/14) | 3.27 | 4.78 | 12.20 | 67.0 |
| Valkey tixflow72-001 MemUsage Max (%) | `complete` (14/14) | 0.92 | 0.92 | 0.92 | 12.9 |
| Valkey tixflow72-001 CurrConnections Max | `complete` (14/14) | 16.00 | 16.07 | 17.00 | 225.0 |

## 6. Kết luận theo từng bài kiểm thử

- **[HTTP · ĐẠT] HTTP smoke (6 VUs)** (2026-12-13 09:45:46 (UTC+7)): Hoàn thành không lỗi (12 yêu cầu HTTP 200, 0% lỗi, p95 441.3 ms). (`docs/evidence/load-2000/run/smoke/summary.json`)
- **[HTTP · DỪNG TẠI 500 VUs (HTTP 429)] HTTP full (500 VUs)** (2026-12-13 09:47:09 (UTC+7)): Bậc 100 VUs (0% lỗi, p95 177.3 ms) ĐẠT. Dừng tự động tại bậc 500 VUs (29/477 lỗi, 6.08%, 460 VUs phân biệt đã gửi yêu cầu trong 12.2 s, p95 247.3 ms) theo điều kiện cắt của driver (rolling_20s_error_rate 3.86% > 1.00% (29/752 samples)). Toàn bộ 29 lỗi đều là HTTP 429 trên api_events_catalog (0 lỗi 5xx), nhất quán với giới hạn tần suất theo IP đơn qua CloudFront khi ECS main.ts bật trust proxy = 2 (chưa kiểm chứng tách biệt đa IP để khẳng định là nguyên nhân duy nhất). (`docs/evidence/load-2000/run/summary.json`)
- **[Socket.IO · ĐẠT] Socket.IO readiness (1 phiên)** (2026-12-13 09:45:22 (UTC+7)): Đạt 1/1 phiên vào sơ đồ ghế (100%), 0 lỗi kết nối/join, 0 ngắt kết nối bất thường (dùng chung 1 tài khoản demo CUSTOMER, không mua vé). (`docs/evidence/load-2000/sockets/readiness-summary.json`)
- **[Socket.IO · ĐẠT] Socket.IO load (2000 phiên, giữ 150s)** (2026-12-13 09:50:35 (UTC+7)): Đạt 2.000/2.000 phiên vào sơ đồ ghế (100%), giữ ổn định 150 s ở bậc đỉnh, 0 lỗi kết nối/join, 0 ngắt kết nối bất thường, 97/97 health probe đạt (dùng chung 1 tài khoản demo CUSTOMER, không mua vé). (`docs/evidence/load-2000/sockets/summary.json`)
- **[Availability Probes · ĐẠT]** `123/123` (100.00%) probe trong `docs/evidence/load-2000/run/availability.csv` đạt HTTP 200; `97/97` health probe trong đợt Socket.IO đạt 100%.

## 7. Ảnh chụp màn hình gốc chính

- **Hình 1:** `docs/evidence/load-2000/monitor/recovery-grafana-tixflow.png` (2026-12-13 10:01:07 (UTC+7))
  ![recovery-grafana-tixflow.png](./monitor/recovery-grafana-tixflow.png)
- **Hình 2:** `docs/evidence/load-2000/monitor/http-grafana-tixflow.png` (2026-12-13 09:50:52 (UTC+7))
  ![http-grafana-tixflow.png](./monitor/http-grafana-tixflow.png)
- **Hình 3:** `docs/evidence/load-2000/monitor/http-prometheus-http-holds.png` (2026-12-13 09:51:00 (UTC+7))
  ![http-prometheus-http-holds.png](./monitor/http-prometheus-http-holds.png)
- **Hình 4:** `docs/evidence/load-2000/monitor/milestone-2000-grafana-tixflow.png` (2026-12-13 09:56:53 (UTC+7))
  ![milestone-2000-grafana-tixflow.png](./monitor/milestone-2000-grafana-tixflow.png)
- **Hình 5:** `docs/evidence/load-2000/monitor/milestone-2000-prometheus-targets-sockets.png` (2026-12-13 09:57:00 (UTC+7))
  ![milestone-2000-prometheus-targets-sockets.png](./monitor/milestone-2000-prometheus-targets-sockets.png)

