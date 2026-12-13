# TICKFLOW — Trình sinh Báo cáo Kiểm thử Tải A4 PDF & Markdown

Tập lệnh này sinh báo cáo kiểm thử tải bằng tiếng Việt (PDF khổ A4 + tóm tắt Markdown) cho báo cáo đồ án/môn học đại học, dựa hoàn toàn trên dữ liệu chứng cứ thực tế dưới `docs/evidence/load-2000/{cloud,run,sockets,monitor}`.

## Thành phần (`scripts/perf/report*`)

- `scripts/perf/report-generate.mjs`: CLI chính xuất HTML trung gian (trong `/dev/shm/tick-preview/`), A4 PDF qua Playwright Chromium cục bộ, và tóm tắt Markdown (`docs/evidence/load-2000/bao-cao-tai-2000.md`).
- `scripts/perf/report-evidence.mjs`: Quét, chuẩn hóa và ẩn thông tin nhạy cảm/PII từ `cloud/`, `run/` (k6, Artillery, autocannon, JSON tùy chỉnh), `sockets/` (JSON/JSONL phiên Socket.IO), `monitor/` (CloudWatch, Prometheus, JSON/CSV) và ảnh chụp màn hình gốc (`.png`, `.jpg`, `.jpeg`, `.webp`).
- `scripts/perf/report-charts.mjs`: Dựng biểu đồ vector SVG trực tiếp từ số liệu thực (phân vị độ trễ HTTP, phiên Socket.IO đồng thời, chuỗi thời gian/đỉnh giám sát hạ tầng). Không dùng số liệu giả lập.
- `scripts/perf/report-template.mjs`: Mẫu HTML A4 tiếng Việt và mẫu Markdown tóm tắt.

## Cách chạy

### 1. Xem trước bản mẫu (chưa có dữ liệu thực, ghi PDF vào `/dev/shm/tick-preview`)
```bash
node scripts/perf/report-generate.mjs --mode template --preview
```

### 2. Xuất bản chính thức sau khi có dữ liệu thực dưới `docs/evidence/load-2000/{cloud,run,sockets,monitor}`
```bash
node scripts/perf/report-generate.mjs --mode final
```
Chế độ `--mode final` tự động từ chối chạy nếu chưa có dữ liệu thực, và xuất:
- `docs/evidence/load-2000/bao-cao-tai-2000.pdf`
- `docs/evidence/load-2000/bao-cao-tai-2000.md`

### 3. Tùy chỉnh thông tin đồ án / chú thích ảnh (tùy chọn)
Có thể tạo tệp `docs/evidence/load-2000/bao-cao-config.json` (không chứa bí mật/PII):
```json
{
  "institution": "Trường Đại học ...",
  "course": "Tên môn học / Đồ án",
  "instructor": "Tên giảng viên hướng dẫn",
  "authors": "Tên nhóm sinh viên",
  "captions": {
    "grafana-ecs.png": "Biểu đồ CPU/RAM ECS Fargate trong đợt chạy tải 2.000 VUs"
  }
}
```
