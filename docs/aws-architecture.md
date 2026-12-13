# TixFlow trên AWS Singapore

**Bản đề xuất ngày 12/12/2026** · Chạy 72 giờ trong một tuần có ngân sách 120 USD · Chưa triển khai hoặc đo tải trên AWS.

![Luồng bán vé, subnet công khai và riêng tư, Prometheus và Grafana](aws-architecture.svg)

[PDF để trình bày](aws-architecture.pdf) · [PNG](aws-architecture.png)

## Khi mở bán

1. Route 53 trỏ tên miền về CloudFront có WAF. Đưa poster và tệp tĩnh lên S3 riêng tư qua OAC. Chỉ cache nội dung tĩnh như `/images/*` và `/_next/static/*`. Các trang động đi qua Application Load Balancer (ALB) tới Next.js cổng 3000.
2. ALB chuyển thẳng `/api/v1/*` và `/socket.io/*` tới NestJS cổng 4000 trên cùng tên miền. Dùng chính sách AWS quản lý để tắt cache cho nội dung động và chuyển tiếp cookie, Authorization, query và [header WebSocket](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/distribution-working-with.websockets.html). Cho phép POST của PayOS tới `/api/v1/payments/webhook`.
3. Khi bật [phòng chờ](waiting-room.md), Valkey chạy [Lua](../apps/api/src/waiting-room/waiting-room.script.ts) để cấp lượt theo thứ tự. Thử giới hạn 50 người chọn ghế đồng thời cho một sự kiện. Khi mất kết nối với Valkey, tạm ngừng cấp lượt mới. Khi mất trạng thái, người chờ có thể phải xếp hàng lại.
4. [API giữ ghế](../apps/api/src/booking/seat-holds.service.ts) kiểm tra quyền trước khi vào giao dịch, [khóa từng ghế theo thứ tự](../apps/api/src/booking/booking-record.ts) và kiểm tra số ghế cập nhật được. PostgreSQL quyết định ai có ghế. Hạn giữ là 5 phút hoặc đến khi đóng bán, tùy mốc nào đến trước.
5. API xác minh kết quả PayOS qua webhook hoặc đối soát trước khi [ghi nhận thanh toán và phát vé](../apps/api/src/payments/payment-finalization.service.ts). Socket.IO dùng Redis adapter để báo thay đổi giữa các task. Khi kết nối lại, trình duyệt đọc lại trạng thái từ API.

## Tự động mở rộng

Dùng ECS Fargate Linux x86, phân bổ web và API qua hai vùng sẵn sàng. Một task là một bản chạy của ứng dụng.

| Dịch vụ | vCPU / GiB mỗi task | Bình thường | Trước mở bán 15 phút | Tối đa |
|---|---:|---:|---:|---:|
| Next.js | 0,25 / 0,5 | 2 | 4 | 4 |
| NestJS | 0,5 / 1 | 2 | 6 | 8 |
| Tác vụ nền dùng lại image API | 0,25 / 0,5 | 1 | 1 | 1 |

Dùng [lịch ECS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-autoscaling-schedulescaling.html) nâng mức tối thiểu trước giờ bán. Khởi đầu với [mục tiêu CPU](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-auto-scaling.html) 55% cho web và API. Sau đợt mở bán, trả mức tối thiểu về 2 và giảm dần khi tải hạ. Theo dõi CloudWatch cho độ trễ p95, 5xx, bộ nhớ, kết nối WebSocket trên mỗi task, thời gian chờ khóa, CPU credit và kết nối RDS. Tăng API có thể làm DB quá tải nếu nhiều lượt cùng cập nhật `Event.inventoryRevision`.

## Phân mạng trong VPC 10.0.0.0/16

| Lớp | AZ A | AZ B | Định tuyến |
|---|---|---|---|
| Public | 10.0.0.0/24 | 10.0.1.0/24 | ALB và một NAT Gateway mỗi AZ, route mặc định tới Internet Gateway |
| Private ứng dụng | 10.0.10.0/24 | 10.0.11.0/24 | ECS không có IP public, ra Internet qua NAT cùng AZ |
| Private dữ liệu | 10.0.20.0/24 | 10.0.21.0/24 | RDS và Valkey, không có route mặc định ra Internet |
| Private giám sát | 10.0.30.0/24 | 10.0.31.0/24 | EC2 tại A, subnet B để trống, ra ngoài qua NAT cùng AZ |

[Giới hạn ALB cho CloudFront](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/restrict-access-to-load-balancer.html) qua HTTPS. Security group của web chỉ nhận 3000 từ ALB, API nhận 4000 từ ALB. Chỉ API và worker được kết nối tới PostgreSQL 5432 và Valkey 6379 qua TLS. Chọn Valkey không chia shard, sử dụng primary endpoint và thử Lua cùng Pub/Sub. Webhook PayOS đi qua CloudFront và ALB. Kết nối do ứng dụng khởi tạo tới PayOS và Resend đi qua [NAT cùng AZ](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html). Dùng [S3 gateway endpoint](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html) để giảm dữ liệu qua NAT.

## Prometheus và Grafana

[Controller hiện có](../apps/api/src/monitoring/monitoring.controller.ts) trả JSON theo từng tiến trình và trả 403 ở production. Cần bổ sung các thành phần sau trước khi triển khai.

- Mở riêng `/metrics` ở cổng 9101 trên API và worker theo định dạng Prometheus. Chỉ cho phép security group giám sát truy cập. Giữ endpoint cũ bị chặn ở production. Tránh chạy truy vấn đếm toàn bộ ghế trên từng task cho mỗi lần thu thập.
- Trên EC2, cập nhật danh sách IP riêng của task đang chạy qua ECS ListTasks và DescribeTasks mỗi 30 giây. Dùng [file_sd_configs](https://prometheus.io/docs/guides/file-sd/) cho Prometheus đọc danh sách và lấy mẫu mỗi 15 giây. Truy vấn từng task trực tiếp để tránh trộn bộ đếm qua ALB.
- Grafana đọc Prometheus cục bộ và [CloudWatch](https://grafana.com/docs/grafana/latest/datasources/aws-cloudwatch/) bằng IAM role chỉ đọc. Quản trị viên mở dashboard qua [SSM port forwarding](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-sessions-start.html) và đăng nhập Grafana. Không công khai cổng 22, 3000 hay 9090 của máy này.
- Giữ dữ liệu Prometheus 4 ngày, giới hạn dung lượng, xuất dashboard JSON và kết quả trước khi dọn. Máy giám sát duy nhất là điểm lỗi đơn. ECS vẫn tự điều chỉnh qua CloudWatch khi máy đó ngừng hoạt động.

| Nhóm trên Grafana | Chỉ số cần hiển thị | Dữ liệu |
|---|---|---|
| Tăng tải | Số task mong muốn và thực chạy, CPU, RAM, request mỗi giây, 429, 5xx, p95 | ECS DescribeServices qua bộ thu, CloudWatch, histogram HTTP của API |
| Phòng chờ | Độ dài hàng, số người được vào, p95 thời gian chờ, phiên hết hạn | Worker đọc số liệu tổng một lần mỗi chu kỳ, API ghi thời gian chờ |
| Giao dịch | Giữ ghế thành công, xung đột, hết hạn, thanh toán và phát vé | Mở rộng bộ đếm [booking](../apps/api/src/booking/booking-metrics.ts), đối chiếu DB sau test |
| Sức khỏe hệ thống | Kết nối Socket.IO, số target còn hoạt động, số kết nối DB, bộ nhớ Valkey | Prometheus và CloudWatch |

Tách lỗi 409 do tranh ghế khỏi lỗi 5xx. Không gắn user ID, mã đơn hàng hoặc mã vé làm nhãn. Thử cảnh báo khi 5xx vượt 1% trong 5 phút có tải, p95 giữ ghế vượt 1 giây hoặc API có dưới 2 target khỏe. Đây là ngưỡng thử nghiệm.

## Dự toán cho 72 giờ

Giả sử 68 giờ chạy bình thường và 4 giờ ở số task tối đa. Tính Linux On-Demand tại Singapore, tháng quy đổi 730 giờ. Dự trù trọn một tháng CloudFront Pro. Chưa gồm thuế, mua tên miền, máy phát tải riêng và dịch vụ ngoài AWS.

| Khoản | Cách tính | USD / 3 ngày |
|---|---|---:|
| [Fargate](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/ap-southeast-1/index.csv) | 140 vCPU-giờ × 0,05056 + 280 GiB-giờ × 0,00553 | 8,63 |
| [RDS PostgreSQL](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/ap-southeast-1/index.csv) | db.t4g.medium Multi-AZ × 0,203/giờ + 40 GB gp3 × 0,276/GB-tháng | 15,70 |
| [ElastiCache Valkey](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonElastiCache/current/ap-southeast-1/index.csv) | 2 × cache.t4g.small × 0,0384/giờ | 5,53 |
| [ALB](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSELB/current/ap-southeast-1/index.csv) | 0,0252/giờ + trung bình 1 LCU × 0,008/giờ | 2,39 |
| [NAT Gateway](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/ap-southeast-1/index.csv) | 144 giờ × 0,059 + 20 GB × 0,059 | 9,68 |
| [IPv4](https://aws.amazon.com/vpc/pricing/) | 2 cho ALB + 2 cho NAT, 0,005/IP-giờ | 1,44 |
| [EC2 và EBS](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/ap-southeast-1/index.csv) | t3.medium Linux × 0,0528/giờ + 30 GB gp3 × 0,096/GB-tháng | 4,09 |
| [CloudFront Pro](https://aws.amazon.com/cloudfront/pricing/) | WAF, DNS và 10 triệu yêu cầu/tháng | 15,00 |
| **Tổng trước dự phòng** | Tính trên số chưa làm tròn | **62,45** |
| Dự phòng ước tính | CloudWatch, log, ECR, lưu trữ, lưu lượng và phát sinh | 10–20 |
| **Tổng làm tròn** | **Còn khoảng 38–48 USD nếu dùng cả ngân sách tuần** | **72–82** |

Nếu giữ số task tối đa 72 giờ, riêng Fargate tăng 14,67 USD so với kịch bản trên. Tải thực còn ảnh hưởng đến ALB, log, NAT và [hạn mức CloudFront](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html). Theo dõi ngân sách ở 80 và 100 USD. Cảnh báo không tự dừng tài nguyên.

## Kịch bản nâng cao cho ba ngày

1. **Ngày 1.** Chuẩn bị hạ tầng bằng Terraform, kiểm tra mạng riêng, webhook thử nghiệm, dashboard và đường đi của một lượt mua. Đo mốc ban đầu với 100 người dùng ảo.
2. **Ngày 2.** Dùng k6 tăng lên 500 rồi 1.000 tài khoản thử. So sánh cùng một kịch bản khi tăng task theo CPU và khi tăng trước giờ mở bán. Thử tranh ghế, gửi lại webhook thử nghiệm, ngắt một API task, đo thời gian phục hồi Socket.IO và kiểm tra số vé trong DB. Dùng dữ liệu và thanh toán thử nghiệm tách biệt với giao dịch thật.
3. **Ngày 3.** Trình diễn, lưu biểu đồ và kết quả. Khi kết thúc, rà soát kế hoạch gỡ tài nguyên của riêng môi trường demo. Kiểm tra NAT, Elastic IP, ALB, RDS, snapshot, Valkey, EBS, log và gói CloudFront sau khi dọn để tránh phát sinh phí. Giữ bản sao dữ liệu cần thiết.

## Cần chuẩn bị trước khi triển khai

- **Container.** [API](../apps/api/src/main.ts) và [web](../apps/web/package.json) đang nghe trên loopback. Cho phép bind 0.0.0.0 trong container. Dùng HTTPS cho `NEXT_PUBLIC_REALTIME_URL`, `CORS_ORIGINS` và `PAYMENT_RETURN_ORIGIN`. Cấu hình `API_INTERNAL_URL` lúc build, kiểm tra các URL được Next.js rewrite. Đưa khóa thanh toán, JWT và khóa ký vé vào kho bí mật. Chạy migration riêng một lần.
- **Nhiều bản API.** Bật `SOCKET_REDIS_ADAPTER=true`. Đặt `HOLD_RECONCILE_INTERVAL_MS`, `PAYMENT_RECONCILE_INTERVAL_MS`, `NOTIFICATION_INTERVAL_MS` về 0 ở API và bật trên worker riêng ngoài ALB. Bảo vệ job trước trường hợp hai worker chạy chồng khi cập nhật. Kiểm tra IP thật qua chuỗi proxy tin cậy và chia sẻ bộ đếm giới hạn yêu cầu giữa các task.
- **Kết nối.** [Prisma](../apps/api/src/database/database.service.ts) tối đa 10 và [health](../apps/api/src/health/health.service.ts) thêm 2 kết nối mỗi tiến trình. 8 API và 1 worker có thể dùng tới 108 kết nối trước khi tính rolling deploy. Đo và chỉnh pool theo giới hạn RDS thực tế.
- **Phòng chờ.** [Giao diện](../apps/web/src/components/booking/waiting-gate.tsx) hỏi trạng thái mỗi 2 giây và dữ liệu đặt vé mỗi 10 giây. 1.000 tab hoạt động có thể tạo khoảng 600 yêu cầu/giây, tương đương 2,16 triệu/giờ. [API](../apps/api/src/waiting-room/waiting-room.service.ts) còn đọc và ghi PostgreSQL mỗi lần kiểm tra phiên có hạn dùng. Nên giãn nhịp hỏi theo vị trí, thêm độ trễ ngẫu nhiên, chỉ ghi khi trạng thái đổi và kiểm tra lượt giữ ghế khi vào lại trang thay vì tải liên tục. Với 50 suất giữ đủ 10 phút, chỉ khoảng 150 người vào được trước khi phiên chờ mặc định 30 phút hết hạn. Cần trả suất sớm sau khi giữ ghế thành công và đo lại thời gian chờ.
- **Kiểm thử tải.** Tăng từ 100 lên 500 rồi 1.000 người trong cùng một sự kiện. Đo p95, 429, 5xx, số người hết hạn chờ, thời gian tăng task và tải DB. Cho nhiều tài khoản tranh cùng ghế, gửi lặp webhook, ngắt một task và kiểm tra đồng bộ lại. Tiêu chí bắt buộc là không bán trùng ghế, không phát vé hai lần và không mất đơn đã thanh toán. Đây là kịch bản cần chạy trước khi cam kết sức tải.
