# Danh mục concert mẫu của TickFlow

## Khôi phục từ GitHub

[Bản SQL](../apps/api/prisma/demo-catalog.sql) chứa 46 sự kiện (37 đã công bố, 7 chờ duyệt, 2 bị từ chối), 11 tổ chức, 55 nghệ sĩ, 12.012 ghế trống, 44 bộ tư liệu và 272 bình luận mẫu. Ghế đã bán trong bản riêng được đặt lại thành ghế trống. Tệp không chứa tài khoản, phiên đăng nhập, đơn hàng hay thanh toán. Ngày diễn được giữ nguyên theo bản chụp.

Trỏ `DATABASE_URL` tới PostgreSQL trống, áp dụng các migration rồi nhập bản SQL một lần. Chạy từ thư mục gốc với PowerShell và PostgreSQL client.

```powershell
pnpm --filter @tixflow/api exec prisma migrate deploy
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/prisma/demo-catalog.sql
```

Đây là phương án thay cho việc chạy seed trên database mới. Ảnh sân khấu và ảnh xem trước nằm trong `apps/web/public/catalog`. Tác giả, giấy phép ảnh và ID video YouTube nằm trong [dữ liệu từng concert](../apps/api/src/discovery/concert-editions.ts).

Đây là dữ liệu mô phỏng dùng để kiểm thử trên máy cá nhân. Tên nghệ sĩ có thật. Lịch, giá, địa điểm, đội hình và sơ đồ ghế được đặt cho bản demo. Ảnh bìa có thể là bìa album, đĩa đơn hoặc bản thu trực tiếp. Không dùng lịch này để mua vé thật.

Ảnh thuộc về các chủ thể được ghi tại nguồn. Kiểm tra quyền sử dụng trước khi công bố.

## Bản sao riêng ngày 17/12/2026

Tệp `apps/api/prisma/tickflow-20261217.sql.gz.enc` chứa dữ liệu 26 bảng ứng dụng, gồm cả 2 bản nháp, tài khoản, phiên đăng nhập, lịch sử trò chuyện và giao dịch. Tệp được nén rồi mã hóa bằng AES-256-GCM. Khóa nằm ngoài Git. Giữ bản sao khóa ở nơi an toàn. Không công bố khóa hoặc đưa dữ liệu đã giải mã vào Git.

Để khôi phục trên máy riêng, cài các dependency, đặt `DATABASE_URL` trỏ tới PostgreSQL local trống và đặt `TICKFLOW_KEY_FILE` trỏ tới tệp khóa nếu không dùng đường dẫn mặc định `~/.tickflow/tickflow-20261217.key`. Chỉ chọn một trong hai bản, không nhập SQL công khai trước khi dùng bản riêng.

```powershell
node apps/api/prisma/restore-snapshot.mjs
pnpm --filter @tixflow/api exec prisma migrate deploy
node apps/api/prisma/restore-snapshot.mjs --restore
```

Lệnh đầu kiểm tra giải mã và mã băm, không ghi vào database. Bản sao không chứa biến môi trường, API key cấu hình, Redis hoặc tệp ngoài PostgreSQL. Chỉ dùng trong môi trường riêng biệt, tắt gửi email và tích hợp thanh toán thật khi thử nghiệm.

## Nghệ sĩ

- [HIEUTHUHAI](https://music.apple.com/vn/artist/hieuthuhai/1502299577) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/a5/dc/2a/a5dc2a23-f918-dc1d-707c-249bd7232eab/ami-identity-8f18be082ece9dd910fcb2474660b467-2026-03-09T04-13-08.405Z_cropped.png/720x720bb.jpg)
- [RHYDER](https://music.apple.com/vn/artist/rhyder/1472179924) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features211/v4/e4/36/ac/e436ac3f-b96a-746c-1347-b89f7afc1351/mzl.cjbmywtn.jpg/720x720bb.jpg)
- [Quang Hùng MasterD](https://music.apple.com/vn/artist/quang-h%C3%B9ng-masterd/1483574844) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features221/v4/d6/04/a3/d604a3f7-ceba-d601-5db8-2506b14aa748/mzl.fecdosac.png/720x720bb.jpg)
- [Đức Phúc](https://music.apple.com/vn/artist/%C4%91%E1%BB%A9c-ph%C3%BAc/1292307210) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/6f/54/e4/6f54e42d-2eb8-9fa1-555a-02b5fa48e31f/6ae8faab-9f26-490c-b02f-0481813ff034_ami-identity-e7b8c100fdd3cfb3ca990a89e18239e2-2024-06-21T09-55-09.697Z_cropped.png/720x720bb.jpg)
- [Isaac](https://hometoday.vn/dan-anh-trai-say-hi-isaac-erik-quan-ap-gop-mat-trong-dai-nhac-hoi-lon-nhat-tai-tay-ninh-d4259.html) · [Ảnh](https://t.cmx-cdn.com/hometoday.vn/files/mrco/2025/08/03/isaac1-145626.jpg)
- [Dương Domic](https://commons.wikimedia.org/wiki/File:D%C6%B0%C6%A1ng_Domic.png) · [Ảnh](https://upload.wikimedia.org/wikipedia/commons/8/8b/D%C6%B0%C6%A1ng_Domic.png)
- [ERIK](https://commons.wikimedia.org/wiki/File:Erik_t%E1%BA%A1i_s%E1%BB%B1_ki%E1%BB%87n%2C_2020-03-21.png) · [Ảnh](https://upload.wikimedia.org/wikipedia/commons/8/83/Erik_t%E1%BA%A1i_s%E1%BB%B1_ki%E1%BB%87n%2C_2020-03-21.png)
- [JSOL](https://music.apple.com/vn/artist/jsol/1523666851) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features221/v4/58/f6/ee/58f6eeed-bef7-c3f3-1cac-5749dafdb231/mzl.sdquroam.jpg/720x720bb.jpg)
- [Quân A.P](https://music.apple.com/vn/artist/qu%C3%A2n-a-p/1463517736) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features211/v4/2b/38/36/2b3836b3-758b-1bfe-d1d5-fd0575c96066/mzl.osjqojcu.jpg/720x720bb.jpg)
- [Anh Tú Atus](https://tienphong.vn/sau-tran-thanh-ninh-duong-lan-ngoc-den-luot-anh-tu-atus-tham-gia-running-man-post1754698.tpo) · [Ảnh](https://cdn.tienphong.vn/images/814b5533c866dc3540018a126103e935edf238dc5fe842100151164d2dd56f9f29be36843dbb8497ef2ae0d254977f6491664792ebf1649827cee4cdfedbcf29/dsc-7483-7910-1455.jpeg)
- [Song Luân](https://music.apple.com/vn/artist/song-lu%C3%A2n/1558136438) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features211/v4/9d/3c/e6/9d3ce6e5-d4c1-bc99-0fb0-943a9102de40/mzl.emonzesv.jpg/720x720bb.jpg)
- [HURRYKNG](https://music.apple.com/vn/artist/hurrykng/1522264297) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features116/v4/57/dc/4b/57dc4b6c-9407-8aae-9eee-dcb502d634a0/mzl.yrqklftv.jpeg/720x720bb.jpg)
- [SOOBIN](https://music.apple.com/vn/artist/soobin/1089399411) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/89/af/72/89af72aa-33a1-92b7-1fc8-bca68a42d588/ami-identity-1b1dc6f632571aa0fd556be51907d210-2025-03-20T08-24-47.162Z_cropped.png/720x720bb.jpg)
- [Cường Seven](https://commons.wikimedia.org/wiki/File:C%C6%B0%E1%BB%9Dng_7.png) · [Ảnh](https://upload.wikimedia.org/wikipedia/commons/1/12/C%C6%B0%E1%BB%9Dng_7.png)
- [Kay Trần](https://commons.wikimedia.org/wiki/File:Kay_Tr%E1%BA%A7n_CD5_ATVNCG.png) · [Ảnh](https://upload.wikimedia.org/wikipedia/commons/7/7d/Kay_Tr%E1%BA%A7n_CD5_ATVNCG.png)
- [Tuấn Hưng](https://commons.wikimedia.org/wiki/File:Tu%E1%BA%A5n_H%C6%B0ng_ATVNCG2024_%28cropped%29.jpg) · [Ảnh](https://upload.wikimedia.org/wikipedia/commons/6/6e/Tu%E1%BA%A5n_H%C6%B0ng_ATVNCG2024_%28cropped%29.jpg)
- [Bằng Kiều](https://music.apple.com/vn/artist/b%E1%BA%B1ng-ki%E1%BB%81u/320465636) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features124/v4/c5/e3/da/c5e3dafa-c60b-0ffb-a82c-abcc91a81dc0/pr_source.png/720x720bb.jpg)
- [Binz](https://music.apple.com/vn/artist/binz/1448933762) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/5d/54/49/5d5449a2-dca6-971d-931e-27779c2a8e91/ami-identity-ae9ca0807c096a0c7040102edac71a8b-2024-11-28T08-38-41.670Z_cropped.png/720x720bb.jpg)
- [Bích Phương](https://music.apple.com/vn/artist/b%C3%ADch-ph%C6%B0%C6%A1ng/321704711) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages112/v4/15/78/50/15785062-8b43-6f5f-7c6b-c7685dc16221/d542f42e-7bb2-45a8-8cea-51e80ad2428c_ami-identity-e14df848958f072775ea41ef7ea9b130-2024-03-28T10-03-35.561Z_cropped.png/720x720bb.jpg)
- [Phương Mỹ Chi](https://music.apple.com/vn/artist/ph%C6%B0%C6%A1ng-m%E1%BB%B9-chi/1477161468) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features124/v4/c3/f3/1a/c3f31a0d-3fdc-27cb-fe74-33234d328147/pr_source.png/720x720bb.jpg)
- [Orange](https://commons.wikimedia.org/wiki/File:ORANGE_2023.08.29_P3.jpg) · [Ảnh](https://thumb.wikimedia.org/wikipedia/commons/thumb/0/07/ORANGE_2023.08.29_P3.jpg/960px-ORANGE_2023.08.29_P3.jpg)
- [AMEE](https://music.apple.com/vn/artist/amee/1474978207) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/bb/63/c2/bb63c2b4-17b7-e48d-1463-1213ad9915d5/3d5116f7-1ad3-41ec-b1c4-49f1a5356138_ami-identity-068f23c514ec11d786364d9b6aded2cf-2024-08-07T07-33-20.885Z_cropped.png/720x720bb.jpg)
- [LyLy](https://music.apple.com/vn/artist/lyly/1507756096) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features116/v4/07/8e/02/078e0275-7986-5f2b-14f4-c5a9dc36dfb1/mzl.uyagjaju.jpg/720x720bb.jpg)
- [tlinh](https://commons.wikimedia.org/wiki/File:TLINH_%E2%80%93_CF%26Y_2023_%E2%80%93_OFFICIAL_PORTRAIT_PHOTO.png) · [Ảnh](https://upload.wikimedia.org/wikipedia/commons/4/49/TLINH_%E2%80%93_CF%26Y_2023_%E2%80%93_OFFICIAL_PORTRAIT_PHOTO.png)
- [Sơn Tùng M-TP](https://commons.wikimedia.org/wiki/File:Son_Tung_M-TP_1_%282021%29.png) · [Ảnh](https://upload.wikimedia.org/wikipedia/commons/4/41/Son_Tung_M-TP_1_%282021%29.png)
- [Hà Anh Tuấn](https://music.apple.com/vn/artist/h%C3%A0-anh-tu%E1%BA%A5n/320110262) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Features112/v4/e7/17/20/e717209d-75bc-a905-5d28-ebcce95c601f/mzl.vomgjteq.jpg/720x720bb.jpg)
- [Mỹ Tâm](https://music.apple.com/vn/artist/m%E1%BB%B9-t%C3%A2m/1492507625) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages126/v4/6a/81/86/6a818672-77bb-27eb-9eef-31d4b91a3944/6b812141-fda6-4db8-866f-b57d3dc682c9_ami-identity-ddb84d4df355787010c520bd6fa1f59a-2023-11-08T12-55-55.036Z_cropped.png/720x720bb.jpg)
- [Vũ.](https://music.apple.com/vn/artist/v%C5%A9/1369025793) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/b1/45/5e/b1455eb1-66cb-36b2-f86f-16e9c2a437e4/7e12b5a3-8f6a-4feb-a74e-ed60372c6006_ami-identity-78b28da4b7c7ff51cef6d2cf9e96283a-2024-08-14T15-13-26.008Z_cropped.png/720x720bb.jpg)
- [Đen](https://music.apple.com/vn/artist/%C4%91en/1437864176) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages116/v4/6a/1f/84/6a1f84b5-736f-9ad1-d574-dc4924ae309f/2995d374-6196-4293-80fe-64265feb8e28_ami-identity-7b4997adc22440d41667c8804517606b-2023-05-14T09-36-54.996Z_cropped.png/720x720bb.jpg)
- [Chillies](https://music.apple.com/vn/artist/chillies/1464851290) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/a7/c2/1e/a7c21e3f-669e-2be6-0e2a-aa863ce383b2/file_cropped.png/720x720bb.jpg)
- [Da LAB](https://music.apple.com/vn/artist/da-lab/1377214281) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/b7/d1/10/b7d110e6-ce3d-667d-8cc8-6928bb8f5ed7/ami-identity-34c2851324fbeb7a9697d44059d8bcd7-2024-10-09T04-21-48.879Z_cropped.png/720x720bb.jpg)
- [Vũ Cát Tường](https://music.apple.com/vn/artist/v%C5%A9-c%C3%A1t-t%C6%B0%E1%BB%9Dng/874806604) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/84/7e/8e/847e8efe-5478-4b04-fb79-bfb15f024de2/1445e597-434c-4e8f-8379-630b7de1503d_file_cropped.png/720x720bb.jpg)
- [Hoàng Thùy Linh](https://music.apple.com/vn/artist/ho%C3%A0ng-th%C3%B9y-linh/385693827) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/c5/b9/ba/c5b9ba88-c294-925d-aeec-22043021b956/file_cropped.png/720x720bb.jpg)
- [BLACKPINK](https://music.apple.com/vn/artist/blackpink/1141774019) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/72/0c/7d/720c7d75-dff0-97ac-ec79-6639c616412c/ami-identity-2d9111efdb30d9928ef6b549bcef0daf-2026-02-27T04-58-11.825Z_cropped.png/720x720bb.jpg)
- [JENNIE](https://music.apple.com/vn/artist/jennie/913944) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/f6/80/10/f680109c-b757-86ae-7254-67b5c5890982/ami-identity-fd6c71bb39caaa510d9e9f47a8921a43-2026-08-27T17-57-11.001Z_cropped.png/720x720bb.jpg)
- [JISOO](https://music.apple.com/vn/artist/jisoo/1548008317) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/39/2a/4d/392a4dba-8c78-2baf-691a-a6b5ca4cdb70/ami_U003aidentity_U003a27ce329449e330082219af194269e317-2026-10-29T22-54-33.185Z_cropped.png/720x720bb.jpg)
- [ROSÉ](https://music.apple.com/vn/artist/ros%C3%A9/1406242696) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/b9/b2/ca/b9b2ca95-b440-db99-675d-225c2721da72/ami_U003aidentity_U003a02caae62a4b6b93e74586343e6cf896e-2026-09-18T00-31-46.974Z_cropped.png/720x720bb.jpg)
- [LISA](https://music.apple.com/vn/artist/lisa/1583908668) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/97/a0/06/97a006c3-7d48-ede6-cd14-2a70d00eabee/ami-identity-12f909ec81863daf22cc5f6d3c33db3d-2026-08-24T13-04-46.196Z_cropped.png/720x720bb.jpg)
- [G-DRAGON](https://music.apple.com/vn/artist/g-dragon/320373708) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/d7/ad/04/d7ad0465-31c7-8e88-c79a-fb77b0d9d73a/ami-identity-e3922a1ff16fb44fe1a6e3bfba76bf7a-2025-02-25T04-52-00.145Z_cropped.png/720x720bb.jpg)
- [aespa](https://music.apple.com/vn/artist/aespa/1540251304) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/26/f4/6e/26f46e24-d7c4-8668-d735-5c81e75b496f/ami_U003aidentity_U003aa7ba7a1dcf176f3a97d5a241459fcb51-2026-11-25T03-42-55.884Z_cropped.png/720x720bb.jpg)
- [SEVENTEEN](https://commons.wikimedia.org/wiki/File:Seventeen_Caratland_2024.png) · [Ảnh](https://upload.wikimedia.org/wikipedia/commons/e/e7/Seventeen_Caratland_2024.png)
- [BTS](https://music.apple.com/vn/artist/bts/883131348) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/3c/8d/87/3c8d8721-24fa-0250-7e00-3f1990ccc0c0/ami-identity-5644914dae79e9896405d9b5b7ac9e89-2026-03-20T04-09-55.932Z_cropped.png/720x720bb.jpg)
- [IU](https://music.apple.com/vn/artist/iu/409076743) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/c9/ec/1d/c9ec1d3f-4b75-469b-da2b-5b8acce66f4e/ami-identity-33541f0e634229db48e2878920a94545-2026-09-10T03-16-42.511Z_cropped.png/720x720bb.jpg)
- [TWICE](https://music.apple.com/vn/artist/twice/1203816887) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/28/ae/dd/28aedd23-e6b2-a098-7de9-0bb61d39c1e9/ami-identity-cd0f1d20c8c852a423f4fcf92fac6ef7-2025-10-01T01-27-03.056Z_cropped.png/720x720bb.jpg)
- [Taylor Swift](https://music.apple.com/vn/artist/taylor-swift/159260351) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/6d/67/88/6d67888b-9e7f-53af-7853-0f91d6fd2332/ami_U003aidentity_U003a994af5c375f4c3aa96cd6ced4a700799-2026-09-25T04-00-05.358Z_cropped.png/720x720bb.jpg)
- [Coldplay](https://music.apple.com/vn/artist/coldplay/471744) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/63/94/ac/6394acdd-a223-049c-e373-5a3597c3858e/9947797f-59c5-420d-9c1d-81be5a7b5889_ami-identity-627a3a5a7feb2fd65e55602f252c9aa8-2024-06-17T12-11-33.334Z_cropped.png/720x720bb.jpg)
- [Ed Sheeran](https://music.apple.com/vn/artist/ed-sheeran/183313439) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/04/fe/72/04fe7255-8298-6ea3-a842-489161a0afeb/ami-identity-759967e43150fe52efc34501d7c47ce8-2025-08-28T09-47-05.244Z_cropped.png/720x720bb.jpg)
- [Bruno Mars](https://music.apple.com/vn/artist/bruno-mars/278873078) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/75/7e/dd/757edd95-3276-ff15-7de3-5c8e8ec87b4c/ami-identity-865f12490d8b5356071cd06a025b5b6a-2026-01-09T05-04-02.540Z_cropped.png/720x720bb.jpg)
- [The Weeknd](https://music.apple.com/vn/artist/the-weeknd/479756766) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/5a/56/a4/5a56a4df-e9bf-8388-3bd3-72fdb1570d18/ami-identity-777ad796f94973f081f3e54e4b81fcb1-2026-04-16T21-49-06.937Z_cropped.png/720x720bb.jpg)
- [Ariana Grande](https://music.apple.com/vn/artist/ariana-grande/412778295) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages211/v4/06/f0/41/06f0418f-97d3-34f8-f0a3-3acc37964d89/ami-identity-b7ce039aac2c803c4620ff4ff18920ca-2026-08-06T15-12-54.044Z_cropped.png/720x720bb.jpg)

## Bìa concert

- [Anh Trai Say Hi (ATSH) · Reply 2024](https://music.apple.com/vn/album/anh-trai-say-hi-day-9-reply-2024-single/1894225256) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/d5/81/39/d58139bc-e30d-0fd1-2c78-a148cd8bd9b8/8718521179885.jpg/760x760bb.jpg)
- [BLACKPINK · BORN PINK in Hanoi](https://music.apple.com/vn/album/born-pink/1644021013) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/3b/ae/06/3bae0630-b358-1675-45bf-404087ac2624/BLACKPINK_BORN_PINK.jpg/760x760bb.jpg)
- [Em Xinh Say Hi (EXSH) · Concert](https://music.apple.com/vn/album/em-xinh-say-hi-concert-hanoi-version-live/1896394166) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/5c/f3/f7/5cf3f716-d695-47f8-80a2-2718a4d3f256/cover.jpg/760x760bb.jpg)
- [Anh Trai Vượt Ngàn Chông Gai (ATVNCG)](https://music.apple.com/vn/album/anh-trai-v%C6%B0%E1%BB%A3t-ng%C3%A0n-ch%C3%B4ng-gai-2024-v%C3%B2ng-concert/1755367696) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/b6/c9/c9/b6c9c926-a521-fd99-39ef-cd535d11292e/24UMGIM73081.rgb.jpg/760x760bb.jpg)
- [Sơn Tùng M-TP · Sky Tour](https://music.apple.com/vn/album/sky-tour-original-motion-picture-soundtrack/1708741334) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/98/cf/4a/98cf4a6d-6542-5944-f645-041fd66f542c/23UM1IM12207.rgb.jpg/760x760bb.jpg)
- [SOOBIN · All-Rounder](https://music.apple.com/vn/album/b%E1%BA%ADt-n%C3%B3-l%C3%AAn/1849870786) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/0b/db/67/0bdb67ba-4e23-30d2-4b9c-87f1ded1b5e8/5026854189833.jpg/760x760bb.jpg)
- [Show Của Đen](https://music.apple.com/vn/album/show-c%E1%BB%A7a-%C4%91en/1587143223) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/7c/c5/74/7cc5748c-dd7e-ade6-c6ea-33b928f928d1/cover.jpg/760x760bb.jpg)
- [Vũ. · Bảo Tàng Của Nuối Tiếc](https://music.apple.com/vn/album/b%E1%BA%A3o-t%C3%A0ng-c%E1%BB%A7a-nu%E1%BB%91i-ti%E1%BA%BFc/1770496699) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/21/2d/f4/212df4ab-0f11-2233-5c0e-721de3cc8f1b/5021732505477.jpg/760x760bb.jpg)
- [G-DRAGON · Übermensch](https://music.apple.com/vn/album/%C3%BCbermensch/1794882375) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/99/9b/ef/999bef4b-91ba-8724-ee22-251396b48cd6/197342954327_cover.jpg/760x760bb.jpg)
- [Hà Anh Tuấn · Sketch A Rose](https://music.apple.com/vn/album/sketch-a-rose/1876458566) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/e2/87/d5/e287d5db-7b05-200e-23fd-fce4ec8ea545/5026854690773.jpg/760x760bb.jpg)
- [Chillies · Qua Khung Cửa Sổ](https://music.apple.com/vn/album/qua-khung-c%E1%BB%ADa-s%E1%BB%95/1565122644) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/f1/2b/89/f12b89ae-8b94-b62a-7f5f-675cc4bbd1fb/190296692123.jpg/760x760bb.jpg)
- [Anh Trai Say Hi (ATSH) · Đêm Sài Gòn](https://music.apple.com/vn/album/anh-trai-say-hi-live-stage-3/1765244094) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/4b/72/d5/4b72d5e9-1d03-37e6-f091-fb656b97e7ab/5034644016900.jpg/760x760bb.jpg)
- [Mỹ Tâm · Tri Âm](https://music.apple.com/vn/album/t%C3%A2m-9/1492508169) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/e4/f6/3d/e4f63ddb-fc79-696e-a673-bf642e8e7d58/cover.jpg/760x760bb.jpg)
- [BLACKPINK · DEADLINE](https://music.apple.com/vn/album/deadline-ep/1870067304) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/c3/ee/be/c3eebebf-5dd1-b96c-b586-32df3ae454a3/8809519881153.jpg/760x760bb.jpg)
- [Hoàng Thùy Linh · Vietnamese Concert](https://music.apple.com/vn/album/link/1637486476) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/47/95/92/4795925a-bee3-79c3-3900-7e89f831af48/196589364418.jpg/760x760bb.jpg)
- [HIEUTHUHAI · Ai Cũng Phải Bắt Đầu Từ Đâu Đó](https://music.apple.com/vn/album/ai-c%C5%A9ng-ph%E1%BA%A3i-b%E1%BA%AFt-%C4%91%E1%BA%A7u-t%E1%BB%AB-%C4%91%C3%A2u-%C4%91%C3%B3/1728885950) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/9a/80/e5/9a80e53a-197d-6d4d-2799-ac0a68427d12/602458735987_Cover.jpg/760x760bb.jpg)
- [Phương Mỹ Chi · Vũ Trụ Cò Bay](https://music.apple.com/vn/album/v%C5%A9-tr%E1%BB%A5-c%C3%B2-bay/1706465197) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/92/92/12/92921232-a921-5e74-e36d-cd9bc5db08a7/5054197811159.jpg/760x760bb.jpg)
- [Da LAB · M∞N](https://music.apple.com/vn/album/m-n-moon/1771375594) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/64/14/c7/6414c76c-bf0d-7f39-7a50-deb573a51c4d/24UM1IM03810.rgb.jpg/760x760bb.jpg)
- [tlinh · ái](https://music.apple.com/vn/album/%C3%A1i/1819687165) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/d8/87/d7/d887d7f7-6568-c81c-2bc5-24f9285d0690/00602458392609_Cover.jpg/760x760bb.jpg)
- [AMEE · dreAMEE](https://music.apple.com/vn/album/dreaamee/1752119649) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/e1/19/d7/e119d765-bf03-034d-e05c-faad4ed0ed22/3616406757225.jpg/760x760bb.jpg)
- [Vũ Cát Tường · Stardom](https://music.apple.com/vn/album/stardom/1438372562) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music118/v4/da/e9/0e/dae90ec8-90bf-fcc4-e48a-70aa01be1fcf/00602577190285.rgb.jpg/760x760bb.jpg)
- [aespa · SYNK Parallel Line](https://music.apple.com/vn/album/armageddon-the-1st-album/1745285216) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/cf/97/05/cf970525-a2fd-a7e3-2812-0f9c3f3d2c33/888735947551.png/760x760bb.jpg)
- [SEVENTEEN · FOLLOW](https://music.apple.com/vn/album/seventeenth-heaven/1711288571) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/e3/76/df/e376df28-c05b-00fd-72de-9d42377a306b/196922628580_Cover.jpg/760x760bb.jpg)
- [IU · Palette Live](https://music.apple.com/vn/album/palette/1229073300) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/94/ec/24/94ec2442-5add-d1ca-5eba-37f1298abfbc/cover_KM0005225_1.jpg/760x760bb.jpg)
- [TWICE · THIS IS FOR](https://music.apple.com/vn/album/this-is-for-world-tour-finale-in-seoul-live/6812503580) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/23/27/0a/23270ab6-7191-9864-0228-0413879f45a4/8809928956664_Cover.jpg/760x760bb.jpg)
- [BTS · Love Yourself](https://music.apple.com/vn/album/love-yourself-%E6%89%BF-her/1596529064) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/34/a5/93/34a59372-3ebd-ae5f-269d-4c9506864d3f/8804775083280_Cover.jpg/760x760bb.jpg)
- [Taylor Swift · The Eras Tour](https://music.apple.com/vn/album/1989/1445888258) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/32/1d/8e/321d8e9e-d806-b545-fd30-5c7aef575abc/14UMGIM34829.rgb.jpg/760x760bb.jpg)
- [Coldplay · Music of the Spheres](https://music.apple.com/vn/album/music-of-the-spheres/1576349937) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/df/60/00/df600071-c5c7-24e7-e4d7-1a6b71fa44e7/190296529818.jpg/760x760bb.jpg)
- [Ed Sheeran · Mathematics Tour](https://music.apple.com/vn/album/deluxe/1673804537) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/c2/4c/36/c24c3631-08b8-b576-345a-259b395f8dbd/5054197591464.jpg/760x760bb.jpg)
- [Bruno Mars · 24K Magic](https://music.apple.com/vn/album/24k-magic/1161503945) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/e3/47/a0/e347a0cc-87ce-5d05-d560-176c7d48f66e/075679904119.jpg/760x760bb.jpg)
- [The Weeknd · After Hours Til Dawn](https://music.apple.com/vn/album/after-hours/1499385848) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/2b/b9/fe/2bb9fef5-d7f3-8345-25a9-db0e79fde4e4/20UMGIM11048.rgb.jpg/760x760bb.jpg)
- [Ariana Grande · Eternal Sunshine](https://music.apple.com/vn/album/the-eternal-sunshine-tour-live/6839351321) · [Ảnh](https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/5d/4e/8f/5d4e8f4e-8567-d4ff-ca01-320480dad109/26UM1IM51134.rgb.jpg/760x760bb.jpg)
