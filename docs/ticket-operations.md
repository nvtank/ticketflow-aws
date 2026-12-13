# Vận hành vé và sự kiện

## Phạm vi

Tám nhóm chức năng nối vào luồng thanh toán, vé và phân quyền hiện có:

1. Giờ mở/đóng cổng, nhiều cổng và phân công nhân viên theo cổng/khu vực.
2. Camera liên tục, tự xác nhận tùy chọn, chống đọc lặp, âm thanh/rung.
3. Danh sách khách, tìm kiếm, lịch sử vào cổng và hỗ trợ có ghi lý do.
4. Hoàn đơn vé, hoàn khoản thanh toán bất thường, hoãn/đổi lịch/hủy sự kiện.
5. Thông báo trong tài khoản, email giao dịch và nhắc lịch.
6. Chuyển vé có lời mời, thời hạn và xác nhận người nhận.
7. Báo cáo theo cổng/nhân viên, cao điểm 15 phút, tỷ lệ không đến và CSV.
8. QR động, cấp lại vé và thu hồi cả QR lẫn mã nhập tay cũ.

## Cài đặt

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
```

Migration bổ sung dữ liệu; không xóa đơn/vé hiện có. Vé cũ được gán quyền sở hữu
cho người thanh toán. Tài khoản sở hữu vé được tách khỏi tài khoản thanh toán;
chuyển vé không chuyển quyền xem đơn hàng hoặc quyền nhận tiền hoàn.

Trên NixOS, Prisma cần `PRISMA_SCHEMA_ENGINE_BINARY` trỏ đến schema-engine phiên
bản 7 tương thích hệ điều hành. Dùng Node 24 theo `package.json`. Không lưu đường
dẫn Nix store của một máy vào source hoặc cấu hình triển khai chung.

## Đường dẫn

| Người dùng | Trang                                                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Khách hàng | `/my-tickets`, `/my-tickets/[id]`, `/my-tickets/transfers`, `/refunds`, `/checkout/[id]`, `/notifications`                   |
| Organizer  | `/organizer/operations`, `/organizer/events/[id]/operations`, `/organizer/events/[id]/scan`, `/organizer/refunds`            |
| Admin      | `/admin/operations`, `/admin/events/[id]/operations`, `/admin/events/[id]/scan`, `/admin/refunds`, `/admin/email-deliveries` |
| Staff      | `/staff`, `/staff/events/[eventId]/scan`                                                                                     |

Organizer chỉ quản lý sự kiện của tổ chức mình. ADMIN được quản lý sự kiện toàn
hệ thống. STAFF phải có phân công sự kiện và tuân thủ phạm vi cổng. ADMIN và
organizer có thể quét QR bình thường tại trang sự kiện; mọi lượt vẫn tuân thủ
giờ mở cổng, trạng thái vé và chính sách QR.

## Cổng và check-in

Trong trang vận hành, đặt giờ Việt Nam (UTC+7), tạo cổng, chọn khu vực và cổng
cho từng STAFF. Không chọn khu vực nghĩa là nhận mọi khu; không giới hạn cổng
cho một STAFF nghĩa là người đó được làm tại mọi cổng của sự kiện.

Khi đã tạo cổng, người quét bắt buộc chọn cổng. Cổng tắt, sai khu hoặc ngoài
phân công sẽ bị từ chối ở backend. Cổng được giữ lại khi tắt để bảo toàn lịch sử.
Mặc định khi chưa có cấu hình: mở trước giờ bắt đầu 2 giờ và đóng khi sự kiện kết
thúc. Khoảng thời gian là `[giờ mở, giờ đóng)`; cả verify lẫn confirm đều kiểm tra.
Sự kiện hoãn/hủy hoặc tổ chức chưa được duyệt không cho check-in.

Camera dùng HTTPS hoặc localhost trên chính thiết bị. HTTP qua IP LAN không
đủ điều kiện truy cập camera. Mất mạng không tự xác nhận khách vào cổng.

- Chế độ thủ công: quét → kiểm tra → xác nhận vào cổng → khách tiếp theo.
- Chế độ tự động: vé hợp lệ được xác nhận ngay; camera tiếp tục sau kết quả.
- Giữ cùng QR trước camera không tạo chuỗi yêu cầu đọc lại liên tục.
- Nhập mã dự phòng chỉ hoạt động khi chính sách cho phép và QR động đang tắt.

Khách hết pin hoặc không mở được QR: STAFF tra cứu khách và liên hệ quản lý.
Organizer/ADMIN có thể **Hỗ trợ vào cổng** sau khi đối chiếu thông tin, chọn cổng
và ghi lý do ít nhất 10 ký tự. Quyền hỗ trợ không bỏ qua vé đã dùng, vé hủy,
đang hoàn tiền, sai khu hoặc ngoài giờ cổng. Lịch sử lưu người thao tác, cổng,
giờ, phương thức `QR`/`CODE`/`OVERRIDE` và lý do.

Check-in dùng transaction và khóa hàng Ticket, cập nhật có điều kiện `VALID` →
`USED`, cộng với ràng buộc một CheckIn cho mỗi vé. Thay đổi chủ vé, thu hồi mã,
hoàn tiền, cấu hình cổng và hủy sự kiện được tuần tự hóa với check-in bằng khóa
Event. Verify không tiêu thụ vé; confirm luôn xác minh lại dữ liệu hiện tại.

## QR và chuyển vé

QR phiên bản 1 cũ tiếp tục được xác minh khi còn hợp lệ. Cấp lại/chuyển vé tạo
credential phiên bản 2 gồm ID vé, revision và chữ ký HMAC. Mã ngẫu nhiên `TF-…`
cũng được thay mới. Giữ cố định `TICKET_SIGNING_KEY`; đổi key sẽ ảnh hưởng vé đã cấp.

QR động là tùy chọn từng sự kiện. Mã đổi mỗi 30 giây, backend chấp nhận kỳ hiện
tại và kỳ trước làm khoảng đệm lúc đổi mã. Không có mã ký cho thời gian tương lai.
Trang vé tự lấy dữ liệu mới; hết thời gian mà chưa lấy được mã thì ẩn QR cũ và
yêu cầu kết nối lại. QR động giảm khả năng dùng ảnh chụp cũ, không ngăn một người
khác dùng mã vừa được chia sẻ trong khoảng còn hiệu lực.

Bật QR động bắt buộc tắt nhập mã tay. Trường hợp hỗ trợ dùng quy trình quản lý có
ghi lý do ở trên. Không có check-in offline hoặc tự cho qua khi backend lỗi.

Chuyển vé:

1. Người giữ vé nhập email một tài khoản CUSTOMER đang hoạt động.
2. Lời mời tồn tại tối đa 24 giờ và không vượt quá giờ bắt đầu sự kiện.
3. Người gửi có thể hủy; người nhận có thể từ chối hoặc chấp nhận.
4. Khi chấp nhận, backend kiểm tra lại người gửi còn sở hữu vé, vé chưa dùng,
   sự kiện còn công bố và không có quy trình hoàn đơn đang hoạt động.
5. Vé đổi chủ, tăng revision, đổi mã tay và thu hồi QR cũ trong cùng transaction.

Mỗi vé chỉ có một lời mời đang chờ; database có unique index có điều kiện.
Lời mời hết hạn được hiển thị là hết hạn ngay cả trước khi cập nhật lưu trữ.
Cấp lại vé hủy lời mời đang chờ. Vé đã dùng hoặc sự kiện đã bắt đầu không được chuyển.

## Hoàn tiền và thay đổi sự kiện

Hoàn tiền là quy trình có chứng từ, không gọi API chuyển khoản ngân hàng:

```text
REQUESTED → APPROVED → COMPLETED
          ↘ REJECTED
```

Hoàn đơn vé (`ORDER`): chỉ người thanh toán gửi yêu cầu cho toàn bộ đơn PAID.
Số tiền lấy từ backend. Yêu cầu đang chờ tạm dừng QR/check-in và chuyển vé.
Duyệt sẽ hủy vé; từ chối cho phép dùng lại vé nếu sự kiện/vé còn hợp lệ.
Trước khi sự kiện bị hủy, vé đã sử dụng hoặc hiện thuộc người khác không đủ
điều kiện hoàn cả đơn. Một yêu cầu bị từ chối có thể được gửi lại.

Hoàn thanh toán bất thường (`PAYMENT_EXCEPTION`): callback VND đã xác minh nhưng
không phát hành được vé hoặc có thêm tiền chuyển vào được đưa vào cùng danh sách
xét duyệt. Số tiền lấy từ dữ liệu provider đã xác minh; phân biệt tổng tiền nhận
và số tiền từng giao dịch để tránh tính trùng giữa status query và webhook.
Duyệt loại này giữ nguyên các vé đã phát hành hợp lệ. Không tự quy đổi ngoại tệ;
giao dịch sai loại tiền vẫn giữ trạng thái cần đối soát trong giám sát thanh toán.

Organizer/ADMIN duyệt hoặc từ chối. Chỉ ADMIN ghi nhận `COMPLETED`, bắt buộc nhập
mã chuyển hoàn thực tế duy nhất và ghi chú. Gửi lặp không tạo thêm bút toán hoàn.
Trong kiểm thử, chứng từ luôn có nhãn mô phỏng, không có chuyển tiền thật.

- **Tạm hoãn:** ngừng bán và check-in, giữ vé, gửi thông báo.
- **Công bố lịch mới:** kiểm tra ngày mới, mở lại sự kiện, đặt lại cửa sổ cổng
  và gửi lịch mới; có thể thay địa điểm bằng bản venue riêng.
- **Hủy:** hủy vé chưa sử dụng, hủy lời mời chuyển, tạo yêu cầu hoàn đơn cho người
  thanh toán và thông báo cả người mua lẫn người giữ vé hiện tại.
- **Thông báo:** gửi nội dung và có thể cập nhật địa điểm; thông tin mua vé hiện
  tại lấy từ venue mới. Trang chi tiết vẫn truy cập được khi sự kiện hoãn/hủy.

## Thông báo và email

Thông báo và EmailDelivery được ghi trong transaction nghiệp vụ, có dedupe key.
Worker không gửi email trước commit. Biên nhận sau thanh toán, chuyển vé, cấp lại,
hoàn tiền và thay đổi sự kiện đều tạo thông báo. Nhắc lịch trong vòng 24 giờ trước
sự kiện gửi theo chủ vé hiện tại, một lần cho mỗi lịch diễn được công bố.

```dotenv
EMAIL_PROVIDER=resend
EMAIL_API_KEY=your-private-key
EMAIL_FROM=TixFlow <tickets@your-verified-domain.example>
PAYMENT_RETURN_ORIGIN=https://your-website.example
NOTIFICATION_INTERVAL_MS=5000
```

Mặc định `EMAIL_PROVIDER=disabled`: hộp thông báo hoạt động, email nằm trong hàng
đợi, không giả báo đã gửi. Cần API key và sender/domain đã xác minh để gửi thật.
Email chứa liên kết vào tài khoản, không đính kèm QR động đang hết hạn nhanh.
API theo [tài liệu Resend chính thức](https://resend.com/docs/api-reference/emails/send-email).

Worker claim bằng `FOR UPDATE SKIP LOCKED`, timeout HTTP, idempotency key ổn định,
retry lùi thời gian và dừng sau 5 lần. Claim bị bỏ dở được nhận lại sau 5 phút.
ADMIN xem trạng thái/lỗi và có thể xếp lại email FAILED kèm lý do. Khi trạng thái
gửi trước không rõ ràng, kiểm tra lịch sử provider trước khi gửi lại. `SENT` chỉ
có nghĩa provider đã nhận gửi, chưa xác nhận người nhận nhận/đọc email.

Đặt `NOTIFICATION_INTERVAL_MS=0` cho kiểm thử tách biệt. Đây là worker chạy trong
API với hàng đợi bền vững ở PostgreSQL; chưa có dịch vụ email nhận/bounce webhook.

## Báo cáo

Danh sách khách lọc theo tên/email/điện thoại, mã vé, UUID đơn và trạng thái.
Thông tin là chủ vé hiện tại. STAFF được xem trong phạm vi sự kiện; chỉ quản lý
được xuất CSV. Giới hạn 10.000 vé/lần xuất, quá giới hạn yêu cầu lọc thêm.

Báo cáo hiển thị tổng vé, đã vào, chưa đến, doanh thu gộp, hoàn đơn đã hoàn tất
và doanh thu ròng. Hoàn tiền chuyển dư được tách khỏi doanh thu bán vé. Bảng cổng/
nhân viên và khung giờ 15 phút áp dụng bộ lọc giờ; tổng vé/doanh thu là toàn sự kiện.
Tỷ lệ khách không đến chỉ chốt khi hết giờ cổng hoặc sự kiện kết thúc/hủy.

CSV có BOM UTF-8, quote trường và vô hiệu hóa công thức bảng tính từ dữ liệu
người dùng. Thời điểm chi tiết xuất theo UTC với nhãn rõ; khung giờ tổng hợp theo
Asia/Ho_Chi_Minh.

## API bổ sung

Tiền tố `/api/v1/operations`:

| Endpoint                                                                        | Mục đích                              |
| ------------------------------------------------------------------------------- | ------------------------------------- |
| `GET /events`                                                                   | Danh sách sự kiện trong quyền quản lý |
| `GET/PATCH /events/:id/settings`                                                | Cấu hình vào cổng và QR               |
| `POST /events/:id/gates`, `PATCH /events/:id/gates/:gateId`                     | Tạo/sửa/tắt cổng                      |
| `PATCH /events/:id/staff/:staffId/gates`                                        | Giới hạn cổng nhân viên               |
| `GET /events/:id/guests`, `GET /events/:id/guests/export`                       | Tra cứu và CSV                        |
| `POST /events/:id/manual-admission`                                             | Hỗ trợ có ghi lý do                   |
| `GET /events/:id/report`, `GET /events/:id/report/export`                       | Báo cáo và CSV                        |
| `POST /events/:id/actions`                                                      | Thông báo/hoãn/đổi lịch/hủy           |
| `POST /tickets/:id/reissue`                                                     | Thu hồi và cấp lại mã                 |
| `POST /tickets/:id/transfers`                                                   | Gửi lời mời chuyển vé                 |
| `GET /transfers/me`, `POST /transfers/:id/accept`, `POST /transfers/:id/cancel` | Quản lý lời mời                       |
| `POST /orders/:id/refund`, `GET /refunds`, `POST /refunds/:id/review`           | Quy trình hoàn tiền                   |
| `GET /email-deliveries`, `POST /email-deliveries/:id/retry`                     | Giám sát email                        |

API check-in cũ nhận thêm `gateId`; `GET /check-in/events/:id/config` cung cấp
cửa sổ cổng, chính sách và danh sách cổng được phân công. GET có dữ liệu riêng tư
đặt `Cache-Control: no-store`. QR và dữ liệu người dùng không được ghi vào log scan.

## Kiểm thử

```sh
pnpm test
pnpm test:infra:up
pnpm test:db:prepare
pnpm test:integration
pnpm test:e2e:operations
pnpm test:e2e:checkin
```

Suite mới dùng REST/API và PostgreSQL/Redis thật. Camera trình duyệt nhận video
Y4M được tạo từ QR SVG thật rồi đi qua camera, ZXing/jsQR, verify và confirm. Bộ
giải mã dự phòng xử lý các mẫu QR mà ZXing không đọc được. Không mock REST.
Giao tiếp email provider được thay trong test để chứng minh retry/idempotency mà
không gửi thư ra ngoài. Camera vật lý và chuyển khoản/settlement thật chưa được
kiểm chứng trong lần triển khai này.

Nếu cổng mặc định đang có dịch vụ, có thể build và chạy test riêng:

```sh
NEXT_BUILD_DIR=.next-operations \
API_INTERNAL_URL=http://127.0.0.1:4017 \
NEXT_PUBLIC_REALTIME_URL=http://127.0.0.1:4017 pnpm --filter @tixflow/web build

NEXT_BUILD_DIR=.next-operations \
TIXFLOW_E2E_API_ORIGIN=http://127.0.0.1:4017 \
TIXFLOW_E2E_WEB_ORIGIN=http://127.0.0.1:3017 \
node scripts/run-browser-regression.mjs operations
```

`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` tùy chọn cho môi trường có Chrome hệ thống.
Mặc định dùng Chromium của Playwright. Thư mục build/test sinh tự động được ignore.
Không có tuyên bố tải production hoặc check-in offline.

## Kết quả kiểm chứng 28/10/2026

- Unit/HTTP: 144/144, gồm giải mã 32 payload QR có chữ ký ở kích thước vé thực.
- PostgreSQL/Redis integration: 123/123 qua 10 file, gồm xử lý đồng thời,
  phân quyền, thu hồi mã, chuyển vé, hoàn tiền, vé miễn phí và email retry.
- Trình duyệt: 8/8 trường hợp vận hành mới trên desktop/mobile, cùng 2/2 hồi quy
  khách mua vé → STAFF check-in đúng một lần → organizer xem số liệu.
- API build, Next production build, strict typecheck và ESLint đã qua.
- Camera dùng video giả lập từ QR render thật; không tuyên bố đã kiểm tra camera
  vật lý, chuyển tiền thật hoặc gửi email qua tài khoản provider thật.

Ảnh kiểm chứng local: `test-results/operations-verified/` và
`test-results/checkin-verified/` (Git ignore). Preview local sử dụng dữ liệu test
và mock payment; không thay cấu hình hoặc khởi động lại dịch vụ đang giữ cổng
3000/4000.
