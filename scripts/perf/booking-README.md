# Kiểm thử đặt vé TickFlow

Bộ kết quả ngày 13/12/2026 nằm trong [booking-2000](../../docs/evidence/booking-2000/). Các bài local ghi lại các tệp cùng tên khi chạy lần nữa. Để tái lập mà vẫn giữ số liệu gốc, dùng bản sao repo hoặc sao lưu thư mục kết quả trước khi chạy.

## Kiểm thử local

Dùng Node 24, pnpm, Docker Compose, Linux có /dev/shm và Chromium của Playwright. PostgreSQL và Redis kiểm thử dùng cổng 55432 và 56379 trên loopback. Chạy từ thư mục gốc với dependencies đã cài.

```bash
docker compose -f infrastructure/docker-compose.test.yml up --wait -d
pnpm --filter @tixflow/shared build
pnpm --filter @tixflow/api build
if [ -x "$PWD/.local/schema-engine" ]; then
  export PRISMA_SCHEMA_ENGINE_BINARY="$PWD/.local/schema-engine"
fi
(cd apps/api && node ../../scripts/prepare-test-db.mjs)
bash scripts/perf/booking-monitor/stack.sh start
export TIXFLOW_PERF=1 ISOLATED_TEST_TIMEOUT_MS=600000 ISOLATED_HOOK_TIMEOUT_MS=180000
scripts/perf/isolated.sh --fixture-mock-payment apps/api/test/race-load.integration.test.ts
scripts/perf/isolated.sh apps/api/test/queue-load.integration.test.ts
scripts/perf/isolated.sh apps/api/test/room-load.integration.test.ts
scripts/perf/isolated.sh --fixture-mock-payment apps/api/test/funnel-load.integration.test.ts
```

Chạy tuần tự. Mỗi bài tự tạo tài khoản, phiên và sự kiện tạm. Phòng chờ và bài đặt vé theo đợt thay bộ đếm giới hạn IP trong tiến trình kiểm thử ở localhost vì mọi yêu cầu đến từ cùng một địa chỉ. Các phiên được cấp trong fixture nên không đo thời gian đăng ký, đăng nhập hoặc gửi email. Bài thanh toán dùng nhà cung cấp giả lập và kiểm tra số bản ghi trong database sau giao dịch.

Mở Grafana ở http://127.0.0.1:13300 và Prometheus ở http://127.0.0.1:19090. Chọn khoảng UTC từ kết quả từng lần chạy. Thêm vài giây ở hai đầu để bao gồm mẫu cuối. Ví dụ với biến FROM và TO ở dạng ISO 8601 UTC và WORKLOAD là room, race, queue hoặc funnel.

```bash
node scripts/perf/booking-monitor/capture-monitor.cjs \
  --label "$WORKLOAD" --workload "$WORKLOAD" --dashboard "booking-$WORKLOAD" \
  --from "$FROM" --to "$TO" --step 2s
```

Dừng các container riêng sau khi xuất dữ liệu.

```bash
bash scripts/perf/booking-monitor/stack.sh stop
docker compose -f infrastructure/docker-compose.test.yml down
```

## Bằng chứng trên AWS

- `web/` ghi số lượt mở HTML từ hai task Fargate trong hai AZ. Từng người dùng ảo có thời gian đọc 55–75 giây. Máy phát tải không thực thi JavaScript của trình duyệt. Các phân vị toàn bài lấy từ histogram của cả hai máy. Các trường thống kê plateau được cộng từ từng cửa sổ riêng, chỉ thời lượng giao nhau được tính theo hai mốc thời gian chung. Tổng hai đỉnh yêu cầu trong mỗi ô 5 giây là cận trên, không phải phép đếm đồng thời tại cùng một thời điểm.
- `aws/` chứa bằng chứng CloudWatch cho cụm dùng chung. Phân biệt task web, api, worker với máy phát tải và dịch vụ thử nghiệm. Số liệu 502 do ALB ghi nhận được lưu riêng tại `elb-502.json`. Dữ liệu thưa được giữ nguyên.
- `scale/` là bài CPU tổng hợp trên một dịch vụ tạm trong cùng cluster, không nhận truy cập website. Đối chiếu các mốc yêu cầu và thực chạy khi đọc kết quả. Thời gian phát hiện bị giới hạn bởi chu kỳ lấy mẫu. Giảm số task trong bước dọn dẹp không được tính là tự động giảm tải.
- `distributed-web.py` mặc định chỉ kiểm tra điều kiện AWS. Chế độ phát tải cần `--mode run --go`. `scale-test.py` yêu cầu `EXPECTED_ACCOUNT` và `--go`. Các lần chạy thật sử dụng tài nguyên tính phí. Xác nhận đúng môi trường, quota, phạm vi thử và chọn thư mục đầu ra mới bằng `--out-dir` trước mỗi lần chạy.
- AWS khuyến nghị [phân tán theo vùng địa lý và DNS khi đo CloudFront](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/load-testing.html). Hai AZ Singapore chỉ mô phỏng hai nguồn trong cùng vùng. [Hướng dẫn chẩn đoán lỗi ALB 502](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-troubleshooting.html) liệt kê nhiều nguyên nhân, trong đó có sai khác giữa thời gian giữ kết nối của ứng dụng và thời gian chờ của ALB.

## Xuất lại báo cáo

Chỉ chạy khi tất cả tệp thuộc cùng đợt đo. Giữ tệp dữ liệu gốc vì ảnh dashboard có thể không còn sau khi dừng môi trường.

```bash
node scripts/perf/booking-report-generate.mjs --mode final
python3 scripts/perf/booking-report-package.py --package --confirm-package
```
