# TICKFLOW — Báo cáo Kiểm thử Hiệu năng, Phòng chờ & Tranh chấp Đặt vé (`booking-2000`)

- **Thời điểm xuất báo cáo** 13/12/2026 10:44:31 UTC+7
- **Khu vực / Tài khoản / Cụm AWS** `ap-southeast-1` / `********4773` / `tixflow72`
- **Trạng thái bản xuất** Bản chính thức từ dữ liệu kiểm thử thực tế
- **Tổng số tệp chứng cứ** 53 tệp thuộc 8/8 nhóm

> **Tuyên bố rõ ràng về giới hạn năng lực mua vé (Purchase Capacity Statement)**
> Bộ chứng cứ này **không** khẳng định hạ tầng AWS production hiện tại (`api` 2×0,5 vCPU, RDS `db.t4g.micro` Single-AZ, PayOS thật) đáp ứng 2.000 giao dịch mua vé thật đồng thời. Các kịch bản 2.000 tài khoản (`queue`, `room`, `funnel`) và tranh chấp (`race`) chạy **cục bộ cô lập**. Thanh toán ở `race` và `funnel` dùng **mock payment** (`provider-override-mock`, 0 lời gọi mạng ngoài); bài chạy phân tán công khai trên AWS (`web`) **chỉ tải HTML công khai**; thí nghiệm mở rộng tự động AWS (`scale`) dùng **tải CPU tổng hợp nhân tạo** trên dịch vụ tách biệt `tix-perf-*`.

> Bài web có 1 HTTP 502 trong 5.993 yêu cầu. Tiêu chí không lỗi tuyệt đối chưa đạt. Giới hạn IP của production vẫn được giữ nguyên.

## 1. Phân định phạm vi & ranh giới kiểm thử

| Tầng kiểm thử | Môi trường | Chứng minh được | Không suy diễn sang Production |
| --- | --- | --- | --- |
| Web phân tán (`web`) | ECS Fargate phân tán → HTTPS công khai | Chịu tải HTTP GET cho trang HTML công khai | Không gồm API đặt chỗ, giữ ghế, thanh toán |
| Hàng đợi & Phòng ghế (`queue`, `room`) | Cục bộ đa luồng (`worker_threads`), 2.000 tài khoản riêng biệt | Logic FIFO, admission token, 2.000 phiên Socket.IO & broadcast | Độ trễ loopback cục bộ, `queue` có override throttler `NODE_ENV=test` |
| Tranh chấp & Thanh toán giả lập (`race`) | Cục bộ cô lập + `provider-override-mock` (0 external calls) | Chống bán trùng ghế (100→1), 10×2 ghế, idempotency webhook | Không đo PayOS thật hoặc ghi đồng thời RDS `db.t4g.micro` |
| Mua vé giả lập theo đợt (`funnel`) | PostgreSQL tmpfs và Redis local, mock payment | 2.000 khách qua phòng chờ sức chứa 100, tối đa 10 yêu cầu xử lý | Chưa đo mua vé đồng thời trên AWS |
| Mở rộng tự động AWS (`scale`) | Dịch vụ Fargate độc lập `tix-perf-*`, tải CPU tổng hợp | ECS Target Tracking 55% CPU scale-out 1→2 & scale-in 2→1 | Không phải lưu lượng mua vé production |

## 2. Hiện trạng hạ tầng AWS & CloudWatch (`aws/`)

- **Ảnh chụp nền** 13/12/2026 10:17:21 UTC+7 ([aws/baseline.json](aws/baseline.json))
- **Ảnh chụp sau chạy** 13/12/2026 10:28:21 UTC+7 ([aws/window-web.json](aws/window-web.json))
- **RDS** `tixflow72` (postgres 16.13, `db.t4g.micro`, MultiAZ=Không, 20 GiB)
- **ElastiCache Valkey** `tixflow72` (`cache.t4g.small`, MultiAZ=enabled, AutoFailover=enabled)

| Dịch vụ ECS | Trạng thái | Task Definition | Desired / Running / Pending |
| --- | --- | --- | ---: |
| `api` | ACTIVE | `tixflow72-api:3` | 2 / 2 / 0 |
| `tix-perf-46d29a` | ACTIVE | `tix-perf-46d29a:1` | 2 / 2 / 0 |
| `web` | ACTIVE | `tixflow72-web:2` | 2 / 2 / 0 |
| `worker` | ACTIVE | `tixflow72-worker:3` | 1 / 1 / 0 |
- Đối chiếu CloudWatch ghi nhận 1 ELB 502 trong phút 10:24 UTC+7 và 1 HTTP 502 phía client trong cùng khoảng. Không có target không khỏe. Năm task api/web/worker giữ nguyên, hai task dừng thuộc máy phát tải tạm, task bổ sung thuộc thí nghiệm scaling. Các chuỗi 5xx không có điểm dữ liệu được giữ trạng thái thiếu. Chưa xác định nguyên nhân gốc của lỗi 502.

## 3. Kiểm thử Web phân tán công khai — chỉ HTML (`web/`)

- **Chứng cứ** [web/summary.json](web/summary.json) · Hoàn tất: 13/12/2026 10:26:28 UTC+7 · Nguồn đích: `https://d1umvs3letd44x.cloudfront.net`
- **Trang HTML công khai** `/`, `/artists`, `/events`, `/artists/blackpink`, `/events/demo-anh-trai-say-hi`
- **Tổng quan** 2 generators · 2.000/2.000 VUs · 5.993 req (5.992 OK, 1 lỗi, 0 HTTP 429, tỷ lệ lỗi 0.017%)
- **Độ trễ toàn đợt (p50 / p95 / p99)** 10.0 / 30.0 / 232.0 ms · Tổng các đỉnh in-flight từng máy: 12 (không phải số yêu cầu đồng thời đo cùng thời điểm)
- **Khoảng chồng lấn hai máy phát tải** 111.35 s, 2.000 phiên hoạt động phân biệt. Không dùng số request/phân vị trong cửa sổ chồng lấn vì chuỗi 5 giây ghép các cửa sổ riêng của từng máy.

## 4. Hàng đợi phòng chờ cục bộ 2.000 tài khoản (`queue/`)

- **Chứng cứ** [queue/summary.json](queue/summary.json) · Thời gian: 13/12/2026 10:19:59 UTC+7 → 13/12/2026 10:20:06 UTC+7
- **Kết quả Join** 2.000 tài khoản riêng biệt · Admitted=100 · Waiting=1.900 · Lỗi=0 · Trùng=0
- **Thông lượng & Độ trễ** 289.5 req/s · p50=59.9 ms · p95=94.3 ms · p99=110.4 ms · max=138.1 ms
- **Promotion FIFO** 20/20 thăng hạng thành công · Assertions: 8/8 đạt · Khóa Redis còn lại: 0
- **Lưu ý throttler cục bộ** Ghi đè `ThrottlerStorage.increment` trong `NODE_ENV=test` (2.061 lượt) do 4 worker dùng chung loopback `127.0.0.1`; không thay đổi giới hạn production.

## 5. Phòng chọn ghế Socket.IO cục bộ 2.000 tài khoản (`room/`)

- **Chứng cứ** [room/summary.json](room/summary.json) · Trạng thái: ĐẠT
- **Kết nối & Vào phòng** Đỉnh kết nối=2.000 · Đỉnh đã vào phòng=2.000 · Tỷ lệ lỗi=0.000%
- **Độ trễ Connect (p50/p95/max)** 8.1 / 15.3 / 64.6 ms
- **Độ trễ Join ACK (p50/p95/max)** 6.2 / 10.4 / 20.0 ms
- **Broadcast fan-out** Hold 2.000/2.000 (p95=89.0 ms) · Release 2.000/2.000 (p95=79.0 ms) · Sai lệch=0

## 6. Tranh chấp giữ ghế & Thanh toán giả lập (`race/`)

- **Chứng cứ** [race/race-load-evidence.json](race/race-load-evidence.json) · Hoàn tất: 13/12/2026 10:19:56 UTC+7 · Chế độ thanh toán: `provider-override-mock` (0 external calls)
- **Assertions** 41/41 đạt
- **100 tài khoản tranh 1 ghế** Hold p50/p95/max = 852.8/1215.4/1248.5 ms · Hold counts=`{"201":1,"409":99}` · Vé hợp lệ=1 · Webhook song song=2 + replay=1
- **10 người × 2 ghế đồng thời** Đơn đã thanh toán=10 · Ghế đã bán=20 · Vé duy nhất=20 · Hold/Order/Payment/Webhook p95 = 148.4/159.7/166.3/354.3 ms

### 6.1. Luồng mua vé giả lập 2.000 tài khoản theo đợt
- Hoàn tất **2.000/2.000 giao dịch giả lập**, 20 đợt, sức chứa phòng 100, đỉnh 10 yêu cầu xử lý cùng lúc.
- Thời gian 13/12/2026 10:25:29 UTC+7 → 13/12/2026 10:26:59 UTC+7 (89.71 giây). PostgreSQL tmpfs, Redis local, mock nội bộ, 0 lời gọi mạng ngoài, ngoại lệ giới hạn IP chỉ trong fixture local.
- Đối soát 2.000 đơn PAID, 2.000 vé VALID, 2.000 ghế riêng biệt, bán trùng 0. Assertions 28/28 đạt.
- [Dữ liệu gốc](funnel/funnel-load-evidence.json) · [Chi tiết từng bước](funnel/funnel-load-evidence.md)
- Kết quả xác nhận khả năng xử lý theo đợt trong môi trường local. Chưa đo 2.000 giao dịch mua vé thật cùng xử lý trên AWS.

## 7. Thí nghiệm Auto Scaling dùng tải CPU tổng hợp AWS (`scale/`)

- **Chứng cứ** [scale/summary.json](scale/summary.json) · Dịch vụ tạm: `tix-perf-46d29a` · Kết quả: `success_scale_out_and_in`
- **Quan sát** Task chạy tối đa=2 (Desired max=2) · CPU CloudWatch Min/Max = 0.00% / 99.98% · Hoạt động scaling=2
- **Chi phí & Dọn dẹp** ≤ $0.0185 · Trạng thái dịch vụ sau dọn=`DRAINING` · Target còn lại=0
- ECS polling ghi nhận 2 task chạy lúc 13/12/2026 10:25:04 UTC+7, giảm về 1 lúc 13/12/2026 10:41:03 UTC+7. Tải CPU kết thúc lúc 13/12/2026 10:22:36 UTC+7, trước task thứ hai khoảng 2 phút 28 giây. Có độ trễ metric, alarm và cấp task. Chưa chứng minh khả năng đáp ứng kịp một đợt mua vé ngắn.
- [Kiểm tra cuối](aws/final-status.json) lúc 13/12/2026 10:43:51 UTC+7 xác nhận dịch vụ thử INACTIVE với 0 task. Web 2/2, API 2/2, worker 1/1, không có task pending. DRAINING trong summary là snapshot trước đó.
- [Xác nhận hoạt động muộn hơn](scale/confirmed-activities.json) chứng minh cả scale-out và scale-in Successful. Snapshot scaling-activities.json cũ có thể còn ghi scale-in đang diễn ra. Chi phí chỉ là ước tính riêng thí nghiệm CPU.
- Hoạt động bắt đầu 13/12/2026 10:40:38 UTC+7, hoàn tất 13/12/2026 10:41:12 UTC+7, trạng thái Successful. Successfully set desired count to 1. Change successfully fulfilled by ecs.
- Hoạt động bắt đầu 13/12/2026 10:23:52 UTC+7, hoàn tất 13/12/2026 10:25:29 UTC+7, trạng thái Successful. Successfully set desired count to 2. Change successfully fulfilled by ecs.

## 8. Ảnh chụp giám sát thực tế Grafana & Prometheus (`monitor/`)

### Bảng điều khiển Grafana booking-2000 — giai đoạn funnel (10:25:20–10:27:20 UTC+7)
- Tệp: [monitor/funnel-grafana-booking-2000.png](monitor/funnel-grafana-booking-2000.png) · Chụp lúc: 13/12/2026 10:29:16 UTC+7 · Kích thước: 76.3 KB

![Bảng điều khiển Grafana booking-2000 — giai đoạn funnel (10:25:20–10:27:20 UTC+7)](monitor/funnel-grafana-booking-2000.png)

### Biểu đồ Prometheus workload — giai đoạn funnel (10:25:20–10:27:20 UTC+7)
- Tệp: [monitor/funnel-prometheus-funnel.png](monitor/funnel-prometheus-funnel.png) · Chụp lúc: 13/12/2026 10:29:16 UTC+7 · Kích thước: 173.8 KB

![Biểu đồ Prometheus workload — giai đoạn funnel (10:25:20–10:27:20 UTC+7)](monitor/funnel-prometheus-funnel.png)

### Prometheus — trạng thái exporter & số sự kiện ingest (funnel) (10:25:20–10:27:20 UTC+7)
- Tệp: [monitor/funnel-prometheus-targets-ingest.png](monitor/funnel-prometheus-targets-ingest.png) · Chụp lúc: 13/12/2026 10:29:16 UTC+7 · Kích thước: 132.1 KB

![Prometheus — trạng thái exporter & số sự kiện ingest (funnel) (10:25:20–10:27:20 UTC+7)](monitor/funnel-prometheus-targets-ingest.png)

### Bảng điều khiển Grafana booking-2000 — giai đoạn queue (10:19:58–10:20:14 UTC+7)
- Tệp: [monitor/queue-grafana-booking-2000.png](monitor/queue-grafana-booking-2000.png) · Chụp lúc: 13/12/2026 10:29:45 UTC+7 · Kích thước: 87.6 KB

![Bảng điều khiển Grafana booking-2000 — giai đoạn queue (10:19:58–10:20:14 UTC+7)](monitor/queue-grafana-booking-2000.png)

### Biểu đồ Prometheus workload — giai đoạn queue (10:19:58–10:20:14 UTC+7)
- Tệp: [monitor/queue-prometheus-queue.png](monitor/queue-prometheus-queue.png) · Chụp lúc: 13/12/2026 10:29:45 UTC+7 · Kích thước: 311.3 KB

![Biểu đồ Prometheus workload — giai đoạn queue (10:19:58–10:20:14 UTC+7)](monitor/queue-prometheus-queue.png)

### Prometheus — trạng thái exporter & số sự kiện ingest (queue) (10:19:58–10:20:14 UTC+7)
- Tệp: [monitor/queue-prometheus-targets-ingest.png](monitor/queue-prometheus-targets-ingest.png) · Chụp lúc: 13/12/2026 10:29:45 UTC+7 · Kích thước: 109.8 KB

![Prometheus — trạng thái exporter & số sự kiện ingest (queue) (10:19:58–10:20:14 UTC+7)](monitor/queue-prometheus-targets-ingest.png)

### Bảng điều khiển Grafana booking-2000 — giai đoạn race (10:19:51–10:19:59 UTC+7)
- Tệp: [monitor/race-grafana-booking-2000.png](monitor/race-grafana-booking-2000.png) · Chụp lúc: 13/12/2026 10:29:58 UTC+7 · Kích thước: 87.7 KB

![Bảng điều khiển Grafana booking-2000 — giai đoạn race (10:19:51–10:19:59 UTC+7)](monitor/race-grafana-booking-2000.png)

### Biểu đồ Prometheus workload — giai đoạn race (10:19:51–10:19:59 UTC+7)
- Tệp: [monitor/race-prometheus-race.png](monitor/race-prometheus-race.png) · Chụp lúc: 13/12/2026 10:29:58 UTC+7 · Kích thước: 402.5 KB

![Biểu đồ Prometheus workload — giai đoạn race (10:19:51–10:19:59 UTC+7)](monitor/race-prometheus-race.png)

### Prometheus — trạng thái exporter & số sự kiện ingest (race) (10:19:51–10:19:59 UTC+7)
- Tệp: [monitor/race-prometheus-targets-ingest.png](monitor/race-prometheus-targets-ingest.png) · Chụp lúc: 13/12/2026 10:29:58 UTC+7 · Kích thước: 106.6 KB

![Prometheus — trạng thái exporter & số sự kiện ingest (race) (10:19:51–10:19:59 UTC+7)](monitor/race-prometheus-targets-ingest.png)

### Bảng điều khiển Grafana booking-2000 — giai đoạn room (10:20:20–10:23:50 UTC+7)
- Tệp: [monitor/room-grafana-booking-2000.png](monitor/room-grafana-booking-2000.png) · Chụp lúc: 13/12/2026 10:30:11 UTC+7 · Kích thước: 84.8 KB

![Bảng điều khiển Grafana booking-2000 — giai đoạn room (10:20:20–10:23:50 UTC+7)](monitor/room-grafana-booking-2000.png)

### Biểu đồ Prometheus workload — giai đoạn room (10:20:20–10:23:50 UTC+7)
- Tệp: [monitor/room-prometheus-room.png](monitor/room-prometheus-room.png) · Chụp lúc: 13/12/2026 10:30:11 UTC+7 · Kích thước: 336.7 KB

![Biểu đồ Prometheus workload — giai đoạn room (10:20:20–10:23:50 UTC+7)](monitor/room-prometheus-room.png)

### Prometheus — trạng thái exporter & số sự kiện ingest (room) (10:20:20–10:23:50 UTC+7)
- Tệp: [monitor/room-prometheus-targets-ingest.png](monitor/room-prometheus-targets-ingest.png) · Chụp lúc: 13/12/2026 10:30:11 UTC+7 · Kích thước: 115.0 KB

![Prometheus — trạng thái exporter & số sự kiện ingest (room) (10:20:20–10:23:50 UTC+7)](monitor/room-prometheus-targets-ingest.png)

### CloudWatch AWS — scaling-cloudwatch.png
- Tệp: [aws/scaling-cloudwatch.png](aws/scaling-cloudwatch.png) · Chụp lúc: 13/12/2026 10:41:18 UTC+7 · Kích thước: 39.4 KB

![CloudWatch AWS — scaling-cloudwatch.png](aws/scaling-cloudwatch.png)

### CloudWatch AWS — web-cloudwatch.png
- Tệp: [aws/web-cloudwatch.png](aws/web-cloudwatch.png) · Chụp lúc: 13/12/2026 10:28:20 UTC+7 · Kích thước: 37.6 KB

![CloudWatch AWS — web-cloudwatch.png](aws/web-cloudwatch.png)

## 9. Hạn chế kỹ thuật & Danh mục chứng cứ

- Không khẳng định năng lực xử lý 2.000 giao dịch mua vé thật đồng thời trên AWS production (RDS `db.t4g.micro` Single-AZ & cổng PayOS thật chưa được kiểm thử tải ghi đồng thời).
- Thanh toán trong `race/` và `funnel/` là giả lập cục bộ (`provider-override-mock`, 0 external calls), `queue/` và `room/` chạy cục bộ trên loopback `127.0.0.1`, `scale/` là tải CPU tổng hợp nhân tạo.
- Gói chứng cứ được quét theo mẫu nhạy cảm và chỉ lưu số liệu tổng hợp, tài khoản AWS đã che.

| Tệp chứng cứ | Kích thước | Cập nhật (UTC+7) |
| --- | ---: | --- |
| [aws/baseline.json](aws/baseline.json) | 199.5 KB | 13/12/2026 10:17:41 UTC+7 |
| [aws/baseline.md](aws/baseline.md) | 9.0 KB | 13/12/2026 10:17:41 UTC+7 |
| [aws/elb-502.json](aws/elb-502.json) | 195 B | 13/12/2026 10:29:39 UTC+7 |
| [aws/elb-attributes.json](aws/elb-attributes.json) | 165 B | 13/12/2026 10:29:41 UTC+7 |
| [aws/final-status.json](aws/final-status.json) | 568 B | 13/12/2026 10:43:51 UTC+7 |
| [aws/scaling-cloudwatch.png](aws/scaling-cloudwatch.png) | 39.4 KB | 13/12/2026 10:41:18 UTC+7 |
| [aws/web-cloudwatch.png](aws/web-cloudwatch.png) | 37.6 KB | 13/12/2026 10:28:20 UTC+7 |
| [aws/window-web.json](aws/window-web.json) | 146.8 KB | 13/12/2026 10:28:48 UTC+7 |
| [aws/window-web.md](aws/window-web.md) | 19.8 KB | 13/12/2026 10:28:48 UTC+7 |
| [web/generators/gen-a.json](web/generators/gen-a.json) | 1.3 KB | 13/12/2026 10:26:26 UTC+7 |
| [web/generators/gen-b.json](web/generators/gen-b.json) | 1.2 KB | 13/12/2026 10:26:28 UTC+7 |
| [web/health_probes.json](web/health_probes.json) | 10.8 KB | 13/12/2026 10:26:28 UTC+7 |
| [web/preflight.json](web/preflight.json) | 2.0 KB | 13/12/2026 10:19:41 UTC+7 |
| [web/summary.json](web/summary.json) | 4.0 KB | 13/12/2026 10:26:28 UTC+7 |
| [web/timeseries_5s.csv](web/timeseries_5s.csv) | 3.1 KB | 13/12/2026 10:26:28 UTC+7 |
| [web/timeseries_5s.json](web/timeseries_5s.json) | 14.9 KB | 13/12/2026 10:26:28 UTC+7 |
| [queue/report.md](queue/report.md) | 3.8 KB | 13/12/2026 10:20:06 UTC+7 |
| [queue/stages.json](queue/stages.json) | 8.2 KB | 13/12/2026 10:20:06 UTC+7 |
| [queue/summary.json](queue/summary.json) | 4.2 KB | 13/12/2026 10:20:06 UTC+7 |
| [room/broadcast-verification.json](room/broadcast-verification.json) | 1007 B | 13/12/2026 10:23:25 UTC+7 |
| [room/stages.csv](room/stages.csv) | 867 B | 13/12/2026 10:23:25 UTC+7 |
| [room/summary.json](room/summary.json) | 5.3 KB | 13/12/2026 10:23:25 UTC+7 |
| [room/timeseries-5s.csv](room/timeseries-5s.csv) | 4.5 KB | 13/12/2026 10:23:25 UTC+7 |
| [race/race-load-evidence.json](race/race-load-evidence.json) | 10.6 KB | 13/12/2026 10:19:56 UTC+7 |
| [race/race-load-evidence.md](race/race-load-evidence.md) | 5.4 KB | 13/12/2026 10:19:56 UTC+7 |
| [funnel/funnel-load-evidence.json](funnel/funnel-load-evidence.json) | 16.8 KB | 13/12/2026 10:26:59 UTC+7 |
| [funnel/funnel-load-evidence.md](funnel/funnel-load-evidence.md) | 4.9 KB | 13/12/2026 10:26:59 UTC+7 |
| [scale/cloudwatch-cpu.json](scale/cloudwatch-cpu.json) | 3.3 KB | 13/12/2026 10:42:15 UTC+7 |
| [scale/confirmed-activities.json](scale/confirmed-activities.json) | 529 B | 13/12/2026 10:42:27 UTC+7 |
| [scale/scale-timeline.csv](scale/scale-timeline.csv) | 3.7 KB | 13/12/2026 10:41:58 UTC+7 |
| [scale/scale-timeline.json](scale/scale-timeline.json) | 14.1 KB | 13/12/2026 10:42:15 UTC+7 |
| [scale/scaling-activities.json](scale/scaling-activities.json) | 1.3 KB | 13/12/2026 10:42:15 UTC+7 |
| [scale/summary.json](scale/summary.json) | 1.6 KB | 13/12/2026 10:42:15 UTC+7 |
| [monitor/funnel-grafana-booking-2000.png](monitor/funnel-grafana-booking-2000.png) | 76.3 KB | 13/12/2026 10:29:09 UTC+7 |
| [monitor/funnel-prometheus-funnel.png](monitor/funnel-prometheus-funnel.png) | 173.8 KB | 13/12/2026 10:29:13 UTC+7 |
| [monitor/funnel-prometheus-range.json](monitor/funnel-prometheus-range.json) | 594.0 KB | 13/12/2026 10:29:02 UTC+7 |
| [monitor/funnel-prometheus-targets-ingest.png](monitor/funnel-prometheus-targets-ingest.png) | 132.1 KB | 13/12/2026 10:29:16 UTC+7 |
| [monitor/funnel-summary.json](monitor/funnel-summary.json) | 67.7 KB | 13/12/2026 10:29:16 UTC+7 |
| [monitor/queue-grafana-booking-2000.png](monitor/queue-grafana-booking-2000.png) | 87.6 KB | 13/12/2026 10:29:39 UTC+7 |
| [monitor/queue-prometheus-queue.png](monitor/queue-prometheus-queue.png) | 311.3 KB | 13/12/2026 10:29:42 UTC+7 |
| [monitor/queue-prometheus-range.json](monitor/queue-prometheus-range.json) | 98.4 KB | 13/12/2026 10:29:32 UTC+7 |
| [monitor/queue-prometheus-targets-ingest.png](monitor/queue-prometheus-targets-ingest.png) | 109.8 KB | 13/12/2026 10:29:45 UTC+7 |
| [monitor/queue-summary.json](monitor/queue-summary.json) | 53.7 KB | 13/12/2026 10:29:45 UTC+7 |
| [monitor/race-grafana-booking-2000.png](monitor/race-grafana-booking-2000.png) | 87.7 KB | 13/12/2026 10:29:51 UTC+7 |
| [monitor/race-prometheus-race.png](monitor/race-prometheus-race.png) | 402.5 KB | 13/12/2026 10:29:55 UTC+7 |
| [monitor/race-prometheus-range.json](monitor/race-prometheus-range.json) | 71.6 KB | 13/12/2026 10:29:46 UTC+7 |
| [monitor/race-prometheus-targets-ingest.png](monitor/race-prometheus-targets-ingest.png) | 106.6 KB | 13/12/2026 10:29:58 UTC+7 |
| [monitor/race-summary.json](monitor/race-summary.json) | 50.1 KB | 13/12/2026 10:29:58 UTC+7 |
| [monitor/room-grafana-booking-2000.png](monitor/room-grafana-booking-2000.png) | 84.8 KB | 13/12/2026 10:30:05 UTC+7 |
| [monitor/room-prometheus-range.json](monitor/room-prometheus-range.json) | 960.4 KB | 13/12/2026 10:29:59 UTC+7 |
| [monitor/room-prometheus-room.png](monitor/room-prometheus-room.png) | 336.7 KB | 13/12/2026 10:30:08 UTC+7 |
| [monitor/room-prometheus-targets-ingest.png](monitor/room-prometheus-targets-ingest.png) | 115.0 KB | 13/12/2026 10:30:11 UTC+7 |
| [monitor/room-summary.json](monitor/room-summary.json) | 73.2 KB | 13/12/2026 10:30:11 UTC+7 |
