import { STAGE_IMAGES, type ImageManifestEntry } from '@/lib/images';

export interface ShowcaseConcert {
  id: string;
  slug: string;
  title: string;
  artist: string;
  category: string;
  city: string;
  venueName: string;
  startsAt: string;
  minPriceVnd: number;
  availableSeats: number;
  statusTag: string;
  poster: ImageManifestEntry;
  accentColor: string;
}

export interface ShowcaseArtist {
  id: string;
  slug: string;
  index: string;
  name: string;
  genre: string;
  dateLabel: string;
  city: string;
  tagline: string;
  portrait: ImageManifestEntry;
}

export interface ScheduleShow {
  id: string;
  date: string;
  month: string;
  city: string;
  title: string;
  venue: string;
  status: 'MỞ BÁN' | 'SẮP CHÁY VÉ' | 'CÒN ÍT VÉ' | 'MỚI CÔNG BỐ';
  slug: string;
  priceVnd: number;
}

export const SHOWCASE_CONCERTS: ShowcaseConcert[] = [
  {
    id: 'ds-01',
    slug: 'anh-sang-ban-ngay-ha-noi',
    title: 'Ánh Sáng Ban Ngày Live',
    artist: 'Vũ Cát Tường · Hoàng Dũng',
    category: 'MUSIC',
    city: 'Hà Nội',
    venueName: 'Cung Điền Kinh Mỹ Đình',
    startsAt: '2026-12-12T19:30:00+07:00',
    minPriceVnd: 890000,
    availableSeats: 42,
    statusTag: 'SẮP CHÁY VÉ',
    poster: STAGE_IMAGES.featuredConcerts[0]!,
    accentColor: '#074FB0',
  },
  {
    id: 'ds-02',
    slug: 'dem-hoa-nhac-giay-kem-sai-gon',
    title: 'Đêm Hòa Nhạc Giấy Kem',
    artist: 'Chillies · Ngọt Band',
    category: 'MUSIC',
    city: 'TP. Hồ Chí Minh',
    venueName: 'Công Viên Bờ Sông Sài Gòn',
    startsAt: '2026-12-19T19:00:00+07:00',
    minPriceVnd: 1150000,
    availableSeats: 168,
    statusTag: 'ĐANG MỞ BÁN',
    poster: STAGE_IMAGES.featuredConcerts[1]!,
    accentColor: '#9A1D8E',
  },
  {
    id: 'ds-03',
    slug: 'nhip-song-am-da-nang',
    title: 'Nhịp Sóng Âm Biển Đông',
    artist: 'Tiên Tiên · Wren Evans',
    category: 'MUSIC',
    city: 'Đà Nẵng',
    venueName: 'Công Viên Biển Đông',
    startsAt: '2027-01-09T18:30:00+07:00',
    minPriceVnd: 750000,
    availableSeats: 290,
    statusTag: 'EARLY BIRD',
    poster: STAGE_IMAGES.featuredConcerts[2]!,
    accentColor: '#A0671E',
  },
  {
    id: 'ds-04',
    slug: 'san-khau-do-ruc-thu-do',
    title: 'Sân Khấu Đỏ Rực Vol. 04',
    artist: 'Bức Tường · Cá Hồi Hoang',
    category: 'MUSIC',
    city: 'Hà Nội',
    venueName: 'Nhà Thi Đấu Quần Ngựa',
    startsAt: '2027-01-24T20:00:00+07:00',
    minPriceVnd: 950000,
    availableSeats: 19,
    statusTag: 'SẮP CHÁY VÉ',
    poster: STAGE_IMAGES.featuredConcerts[3]!,
    accentColor: '#BE1926',
  },
  {
    id: 'ds-05',
    slug: 'kosmik-stage-hcm',
    title: 'Kosmik Sound Collective',
    artist: 'SpaceSpeakers · Binz · Soobin',
    category: 'MUSIC',
    city: 'TP. Hồ Chí Minh',
    venueName: 'Nhà Thi Đấu Quân Khu 7',
    startsAt: '2027-02-07T19:30:00+07:00',
    minPriceVnd: 1650000,
    availableSeats: 64,
    statusTag: 'VIP CÒN ÍT',
    poster: STAGE_IMAGES.featuredConcerts[4]!,
    accentColor: '#BF2436',
  },
  {
    id: 'ds-06',
    slug: 'le-hoi-am-thanh-da-lat',
    title: 'Lễ Hội Âm Thanh Rừng Thông',
    artist: 'Mỹ Anh · Thắng · Vũ.',
    category: 'MUSIC',
    city: 'Đà Lạt',
    venueName: 'Quảng Trường Lâm Viên',
    startsAt: '2027-02-20T17:30:00+07:00',
    minPriceVnd: 680000,
    availableSeats: 310,
    statusTag: 'MỚI CÔNG BỐ',
    poster: STAGE_IMAGES.featuredConcerts[5]!,
    accentColor: '#D22868',
  },
];

export const SHOWCASE_ARTISTS: ShowcaseArtist[] = [
  {
    id: 'ar-01',
    slug: 'soobin-hoang-son',
    index: '01',
    name: 'Soobin Hoàng Sơn',
    genre: 'R&B / Live Band',
    dateLabel: '12.12 · HÀ NỘI',
    city: 'Hà Nội',
    tagline: 'Chất giọng mượt mà kết hợp dàn kèn đồng sân khấu lớn.',
    portrait: STAGE_IMAGES.lineupPortraits[0]!,
  },
  {
    id: 'ar-02',
    slug: 'hoa-minzy',
    index: '02',
    name: 'Hòa Minzy',
    genre: 'Pop / Ballad',
    dateLabel: '19.12 · TP.HCM',
    city: 'TP. Hồ Chí Minh',
    tagline: 'Năng lượng bùng nổ cùng những bản hòa âm giàu cảm xúc.',
    portrait: STAGE_IMAGES.lineupPortraits[1]!,
  },
  {
    id: 'ar-03',
    slug: 'chillies',
    index: '03',
    name: 'Chillies',
    genre: 'Indie Pop / Alternative',
    dateLabel: '09.01 · ĐÀ NẴNG',
    city: 'Đà Nẵng',
    tagline: 'Giai điệu hoài niệm giữa không gian ánh đèn sân khấu ban ngày.',
    portrait: STAGE_IMAGES.lineupPortraits[2]!,
  },
  {
    id: 'ar-04',
    slug: 'slimv-collective',
    index: '04',
    name: 'SlimV & Orchestra',
    genre: 'Electronic / Symphonic',
    dateLabel: '24.01 · HÀ NỘI',
    city: 'Hà Nội',
    tagline: 'Giao hưởng điện tử với thiết kế âm thanh đa hướng 360 độ.',
    portrait: STAGE_IMAGES.lineupPortraits[3]!,
  },
  {
    id: 'ar-05',
    slug: 'vu-cat-tuong',
    index: '05',
    name: 'Vũ Cát Tường',
    genre: 'Neo-Soul / Indie',
    dateLabel: '07.02 · TP.HCM',
    city: 'TP. Hồ Chí Minh',
    tagline: 'Tự sự tinh tế bằng piano sống và hiệu ứng ánh sáng tối giản.',
    portrait: STAGE_IMAGES.lineupPortraits[4]!,
  },
  {
    id: 'ar-06',
    slug: 'my-anh',
    index: '06',
    name: 'Mỹ Anh',
    genre: 'Alt-R&B / Dream Pop',
    dateLabel: '20.02 · ĐÀ LẠT',
    city: 'Đà Lạt',
    tagline: 'Thanh âm trong trẻo ngân vang giữa cao nguyên sương sớm.',
    portrait: STAGE_IMAGES.lineupPortraits[5]!,
  },
];

export const SCHEDULE_SHOWS: ScheduleShow[] = [
  {
    id: 'sc-1',
    date: '12.12.2026',
    month: 'Tháng 12',
    city: 'Hà Nội',
    title: 'Ánh Sáng Ban Ngày Live',
    venue: 'Cung Điền Kinh Mỹ Đình',
    status: 'SẮP CHÁY VÉ',
    slug: 'anh-sang-ban-ngay-ha-noi',
    priceVnd: 890000,
  },
  {
    id: 'sc-2',
    date: '19.12.2026',
    month: 'Tháng 12',
    city: 'TP. Hồ Chí Minh',
    title: 'Đêm Hòa Nhạc Giấy Kem',
    venue: 'Công Viên Bờ Sông Sài Gòn',
    status: 'MỞ BÁN',
    slug: 'dem-hoa-nhac-giay-kem-sai-gon',
    priceVnd: 1150000,
  },
  {
    id: 'sc-3',
    date: '27.12.2026',
    month: 'Tháng 12',
    city: 'Đà Nẵng',
    title: 'Acoustic Hoàng Hôn Sông Hàn',
    venue: 'Nhà Hát Trưng Vương',
    status: 'CÒN ÍT VÉ',
    slug: 'nhip-song-am-da-nang',
    priceVnd: 650000,
  },
  {
    id: 'sc-4',
    date: '09.01.2027',
    month: 'Tháng 01',
    city: 'Đà Nẵng',
    title: 'Nhịp Sóng Âm Biển Đông',
    venue: 'Công Viên Biển Đông',
    status: 'MỞ BÁN',
    slug: 'nhip-song-am-da-nang',
    priceVnd: 750000,
  },
  {
    id: 'sc-5',
    date: '24.01.2027',
    month: 'Tháng 01',
    city: 'Hà Nội',
    title: 'Sân Khấu Đỏ Rực Vol. 04',
    venue: 'Nhà Thi Đấu Quần Ngựa',
    status: 'SẮP CHÁY VÉ',
    slug: 'san-khau-do-ruc-thu-do',
    priceVnd: 950000,
  },
  {
    id: 'sc-6',
    date: '07.02.2027',
    month: 'Tháng 02',
    city: 'TP. Hồ Chí Minh',
    title: 'Kosmik Sound Collective',
    venue: 'Nhà Thi Đấu Quân Khu 7',
    status: 'CÒN ÍT VÉ',
    slug: 'kosmik-stage-hcm',
    priceVnd: 1650000,
  },
  {
    id: 'sc-7',
    date: '20.02.2027',
    month: 'Tháng 02',
    city: 'Đà Lạt',
    title: 'Lễ Hội Âm Thanh Rừng Thông',
    venue: 'Quảng Trường Lâm Viên',
    status: 'MỚI CÔNG BỐ',
    slug: 'le-hoi-am-thanh-da-lat',
    priceVnd: 680000,
  },
];

export const STAGE_FAQS = [
  {
    id: 'faq-01',
    code: 'Q.01',
    question: 'Mỗi concert trên TickFlow có tự tạo thiết kế vé riêng không?',
    answer:
      'Có. Ngay khi ban tổ chức khởi tạo concert, TickFlow tự động trích xuất màu ánh sáng chủ đạo từ poster, kết hợp cùng 4 mẫu vé nghệ thuật (Classic Offset, Festival Holo, Swiss Minimal, Poster Cut) để sinh ra tấm vé mang số serial, mã vạch Code-128 và QR định danh riêng cho từng ghế.',
  },
  {
    id: 'faq-02',
    code: 'Q.02',
    question: 'Ghế được giữ trong bao lâu khi tôi chọn trên sơ đồ?',
    answer:
      'Hệ thống giữ ghế đồng thời theo thời gian thực qua máy chủ trong 5 phút kể từ khi bạn xác nhận giữ chỗ. Trạng thái ghế cập nhật tức thì qua kết nối WebSocket để tránh trùng ghế tuyệt đối.',
  },
  {
    id: 'faq-03',
    code: 'Q.03',
    question: 'Tôi có thể tải tấm vé làm kỷ niệm hoặc thêm vào lịch điện thoại?',
    answer:
      'Ngay sau khi thanh toán xác nhận, máy in vé số của TickFlow sẽ phát hành vé với con dấu PAID. Bạn có thể tải ảnh vé PNG độ phân giải 2x, xuất file lịch (.ics) hoặc mở bản 3D bất cứ lúc nào trong mục "Vé của tôi".',
  },
  {
    id: 'faq-04',
    code: 'Q.04',
    question: 'Quy trình check-in, chuyển nhượng và hoàn vé hoạt động như thế nào?',
    answer:
      'Mỗi vé hỗ trợ mã QR động chống chụp màn hình khi ban tổ chức bật bảo mật nâng cao. Bạn cũng có thể chuyển nhượng vé trực tiếp cho bạn bè hoặc gửi yêu cầu hoàn tiền theo chính sách sự kiện ngay trong tài khoản.',
  },
  {
    id: 'faq-05',
    code: 'Q.05',
    question: 'Nhà tổ chức cần chuẩn bị gì để tạo concert và thiết kế sơ đồ ghế?',
    answer:
      'Chỉ cần đăng ký tài khoản Nhà tổ chức, điền thông tin concert, chọn ảnh artwork từ thư viện hoặc URL, xem trước vé trực tiếp theo thời gian thực và kéo-thả các khu ghế trên Studio mặt bằng sân khấu.',
  },
];
