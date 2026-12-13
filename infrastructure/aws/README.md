# TixFlow trên AWS Singapore

Môi trường demo 72 giờ. Cấu hình Terraform dùng state cục bộ. Bảo vệ thư mục này và sao lưu state cùng file khóa vào nơi mã hóa trước khi chuyển máy. Không đưa state, plan, `keys.auto.tfvars.json` hay `.local` lên Git. Hạ tầng tiếp tục tính phí đến khi được gỡ.

## Chuẩn bị

Dùng AWS CLI đã đăng nhập, Terraform, Python 3, Bash và curl. Chọn đúng tài khoản còn ngân sách. Chạy từ thư mục này. Thay hai giá trị mẫu bằng profile và số tài khoản đã được xác nhận độc lập.

```bash
export AWS_PROFILE='ten-profile'
export EXPECTED_ACCOUNT='000000000000'
aws sts get-caller-identity
./deploy.sh plan
```

Kiểm tra tài nguyên và chi phí trước khi tạo. Với 111 USD, theo dõi chi phí thực tế trong Billing, nhất là NAT, RDS, WAF, CodeBuild, lưu lượng và log. Chưa đặt giới hạn chi tiêu tự động. Dự toán trong sơ đồ dùng CloudFront Pro. Terraform dùng CloudFront theo lưu lượng, WAF Regional tại ALB và cache ảnh từ Next.js. S3 riêng tư chỉ lưu gói nguồn CodeBuild. Cấu hình này cần được tính lại theo tải.

## Trình tự cho lần chạy đầu

```bash
./deploy.sh bootstrap
./deploy.sh build
./deploy.sh migrate
./deploy.sh serve
```

Bootstrap tạo hạ tầng tính phí. Build gửi mã đã đóng gói lên CodeBuild qua bucket tạo ở bước bootstrap và đẩy image vào ECR. Giữ nguyên nguồn giữa các bước. Migrate chạy một ECS task cho Prisma và dữ liệu mẫu trên DB mới của demo. Mật khẩu demo ngẫu nhiên được lưu trong SSM SecureString tại `/tixflow72/DEMO_PASSWORD`. Serve bật dịch vụ, đợi ổn định và kiểm tra trang chủ cùng readiness. Kiểm tra thêm đăng nhập, giữ ghế, Socket.IO và dashboard trước khi cho người dùng thử.

Tên miền mặc định CloudFront dùng HTTPS phía trình duyệt. Đoạn CloudFront đến ALB dùng HTTP với prefix list và header kiểm tra origin. Chỉ dùng dữ liệu giả. Trước khi dùng tài khoản thật cần cấu hình domain, ACM và HTTPS đến origin. Không nhập khóa PayOS thật vào mã nguồn. Thanh toán thật chỉ bật khi có cấu hình PayOS bên dưới. Google OAuth và gửi mail chưa bật. Chỉ có scaling theo CPU, chưa có lịch mở bán.

## Giám sát và kết thúc

```bash
aws ssm start-session --target "$(terraform output -raw monitor)" --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["3000"],"localPortNumber":["3300"]}'
```

Dùng Session Manager Plugin, mở http://localhost:3300/d/tixflow và dùng tài khoản admin của Grafana. Mật khẩu sinh trên EC2 trong /root/grafana.env, đọc riêng qua SSM. Dashboard có số target, HTTP theo mã, giữ ghế và socket. Xác minh máy giám sát thu được dữ liệu sau khi ECS scale.

Sau demo, xuất báo cáo và dữ liệu cần giữ. Xem xét `terraform plan -destroy` trong đúng profile trước khi quyết định gỡ. Khi gỡ, ECR của demo sẽ xóa cả image và RDS tạo snapshot cuối có thể tiếp tục tính phí. Kiểm tra Billing và tài nguyên còn lại. Không có lịch tự hủy.

## Cấu hình phù hợp tài khoản Free Plan

- Singapore, 2 AZ cho ECS, ALB và Valkey. RDS PostgreSQL db.t4g.micro Single-AZ 20 GB, không có bản dự phòng nóng. Máy giám sát t3.small.
- API và web mỗi dịch vụ 2–4 task, worker 1 task. Kiểm tra giới hạn kết nối DB trước khi nâng mức tối đa. Dùng kịch bản tăng tải từng bước. Không áp mức 1.000 người như một cam kết.
- Để đăng nhập CLI từ cùng máy, chạy `aws login --profile tixflow --region ap-southeast-1`. Trên máy khác, thêm `--remote` và chỉ nhập mã vào terminal đã yêu cầu mã đó.
- Đối chiếu số dư qua `aws freetier get-account-plan-state --region us-east-1`. Số dư cập nhật có độ trễ.

## PayOS

Trong môi trường đang chạy, `payos.auto.tfvars` đặt `payos_enabled = true`. File này được Git bỏ qua. Nếu chuyển máy phải khôi phục cấu hình cùng state. Mặc định môi trường mới tắt thanh toán. Chỉ API và worker nhận tham số kênh từ SSM. Frontend lấy trạng thái qua `GET /api/v1/payments/config`.

- Khởi tạo tham số trên Linux bằng `node payos-secrets.mjs` sau khi đặt AWS_PROFILE và EXPECTED_ACCOUNT. Lệnh đọc ba biến PAYOS từ .env tại gốc, không đưa giá trị vào state hay plan. Dùng `--rotate` chỉ khi cần thay khóa, sau đó triển khai lại API và worker để nạp phiên bản mới.
- Kiểm tra kế hoạch trước khi áp dụng. Khi bật hoặc tắt thanh toán, hai task definition được thay phiên bản. Các dịch vụ ECS được cập nhật tại chỗ. Worker kiểm tra giao dịch đang chờ mỗi 15 giây. Cấu hình webhook trên kênh là thao tác riêng và có thể thay URL của một ứng dụng khác.
- Khi gỡ hạ tầng, xử lý giao dịch còn mở và chuyển webhook trước. Ba SecureString PayOS do script tạo nằm ngoài Terraform, cần kiểm tra và thu hồi riêng khi ngừng dùng. Không chia sẻ tài khoản demo có quyền quản trị.
- CloudFront đến ALB hiện dùng HTTP. Cần domain gốc với chứng chỉ ACM để bật HTTPS cho đoạn này trước khi nhận dữ liệu khách thật.
