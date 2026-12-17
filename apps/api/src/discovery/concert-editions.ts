// Local demo editorial. Media credit and outbound links are displayed in the gallery.
import type { shows } from './concert-catalog';

type Photo = {
  photo: string;
  title: string;
  place: string;
  author: string;
  license: string;
  source: string;
};
type Clip = { youtube: string; title: string; place: string };
export type ConcertEdition = {
  guide: {
    print: string;
    color: string;
    edition: string;
    headline: string;
    story: string;
    media: (Photo | Clip)[];
  };
  song: string;
  review: string;
  question: string;
};
type Slug = (typeof shows)[number]['slug'] | 'summer-live-concert';
export const editions: Record<Slug, ConcertEdition> = {
  'demo-anh-trai-say-hi': {
    guide: {
      print: 'SAY HI',
      color: '#64d9ff',
      edition: 'Reply 2024',
      headline: 'Ba mươi giọng, một điệp khúc',
      story:
        'Từ màn đối đáp trong Ngạo nghễ đến lúc cả sân khấu đứng cùng nhau, hãy nghe xem khán giả bắt đầu hát thay các anh trai từ câu nào.',
      media: [
        {
          youtube: 'aRl3EtAIDZ0',
          place: 'Anh Trai Say Hi',
          title: 'Ngạo nghễ',
        },
        {
          youtube: 'lwNiHFazaK4',
          place: 'Hà Nội',
          title: 'Khát vọng là người Việt',
        },
        {
          youtube: 'i57e9a6xfe0',
          place: 'Sài Gòn & Hà Nội',
          title: 'Bốn đêm concert',
        },
      ],
    },
    song: 'Ngáo ngơ',
    review:
      'Đoạn RHYDER vào bài Ngạo nghễ làm mình phải tua lại hai lần. Ngồi xa vẫn thấy cả đội chạy đội hình rất đều.',
    question:
      'Có ai định mang banner xanh đi Mỹ Đình không? Mình đang tìm nhóm cùng giơ ở đoạn kết.',
  },
  'demo-blackpink-born-pink': {
    guide: {
      print: 'BP',
      color: '#ff89bc',
      edition: 'Pink Venom',
      headline: 'Biển hồng ở Mỹ Đình',
      story:
        'Đổi từ góc toàn sân ở Paris sang sân khấu ngoài trời Coachella rồi ghé lại Hà Nội. Để ý cách bốn thành viên chia nhau hai phía đường băng.',
      media: [
        {
          youtube: '3T3ilt_xbLA',
          place: 'Paris',
          title: 'Born Pink · Stade de France',
        },
        {
          youtube: 'VLpUsmBafMQ',
          place: 'Indio',
          title: 'Pretty Savage · Coachella',
        },
        {
          photo: 'bornhn',
          place: 'Hà Nội',
          title: 'Born Pink · Mỹ Đình',
          author: '@aanglerrr (aang)',
          license: 'by/4.0',
          source: 'https://commons.wikimedia.org/wiki/File:Blackpink_Born_Pink_Tour_Hanoi_03.jpg',
        },
        {
          youtube: 'P169hsXjYQs',
          place: 'Goyang',
          title: 'JUMP · Deadline',
        },
      ],
    },
    song: 'How You Like That',
    review: 'Ảnh Born Pink Hà Nội có cả biển đèn hồng phía sau sân khấu, nhìn từ khán đài đẹp quá.',
    question:
      'Mọi người thích xem đội hình từ chính diện hay đứng gần đường băng để thấy rõ từng thành viên?',
  },
  'demo-em-xinh-say-hi': {
    guide: {
      print: 'EM XINH',
      color: '#ffa5c8',
      edition: 'Kẹo mây',
      headline: 'Một sân khấu, nhiều cá tính',
      story:
        'Xem cách các nhóm nhỏ chuyền lời cho nhau rồi cùng xuất hiện ở màn đông người. Thử chọn ra một giọng hát chỉ bằng đoạn bè.',
      media: [
        {
          youtube: '20HA4Snik20',
          place: 'Hà Nội',
          title: 'Em Xinh Say Hi · Đêm 2',
        },
        {
          youtube: 'ql3pgiX1ABM',
          place: 'Em Xinh Say Hi',
          title: 'Việt Nam hơn từng ngày',
        },
      ],
    },
    song: 'Xinh',
    review: 'Xem lại đêm Hà Nội mới để ý phần bè phía sau. Đeo tai nghe nghe rõ từng giọng luôn.',
    question: 'Hội đi cùng bạn thân đã chốt màu áo chưa? Tụi mình tính mỗi đứa một màu pastel.',
  },
  'demo-anh-trai-vuot-ngan-chong-gai': {
    guide: {
      print: 'ANH TÀI',
      color: '#ffac52',
      edition: 'Hỏa tâm',
      headline: 'Khi các nhà chung sân khấu',
      story:
        'Nhìn từ đội hình hợp ca sang từng lượt hát solo để thấy chất giọng của mỗi anh tài. Bắt đầu với Là anh đó rồi chuyển qua nhịp trống của Hỏa tâm.',
      media: [
        {
          youtube: '9ur3uDEiLa4',
          place: 'Concert Anh Tài',
          title: 'Là anh đó',
        },
        {
          youtube: '1NwtcfeW_0U',
          place: 'Live performance',
          title: 'Hỏa tâm',
        },
      ],
    },
    song: 'Trống cơm',
    review: 'Mình thích nhất lúc các anh cùng hòa giọng trong Là anh đó, nghe vừa dày vừa ấm.',
    question: 'Muốn xem rõ cả vũ đạo lẫn dàn nhạc thì nên chọn hàng nào nhỉ?',
  },
  'demo-son-tung-sky-tour': {
    guide: {
      print: 'SKY',
      color: '#82ceff',
      edition: 'Bầu trời',
      headline: 'Tiếng gọi từ phía khán đài',
      story:
        'Một bản phối cho sân khấu lớn và một phần diễn ngắn đặt giọng hát ở trung tâm. Thử nghe những khoảng ngắt trước điệp khúc của Sơn Tùng.',
      media: [
        {
          youtube: 'x4D1jt0aThg',
          place: 'TPBank Concert',
          title: 'Sơn Tùng M-TP trên sân khấu',
        },
        {
          youtube: 'IpDNg7Xj2R4',
          place: '7-minute stage',
          title: 'Chúng ta của tương lai',
        },
      ],
    },
    song: 'Chúng ta của tương lai',
    review:
      'Bản diễn bảy phút nghe khác bản thu nhiều thật, mình thích nhất đoạn Tùng ngừng hát để nhạc chạy.',
    question: 'Sky nào nhớ bài đầu tiên mình thuộc của Tùng là bài gì không?',
  },
  'demo-soobin-all-rounder': {
    guide: {
      print: 'SOOBIN',
      color: '#ff694c',
      edition: 'All-Rounder',
      headline: 'Từ nhịp mở màn đến màn song ca',
      story:
        'Mở đầu bằng Đã đến lúc rồi nghe SOOBIN và Rhymastic đổi lượt trên cùng một nhịp. Đừng bỏ qua những câu hát lót sau đoạn rap.',
      media: [
        {
          youtube: 'uFHyAxPhCKk',
          place: 'All-Rounder',
          title: 'Sẽ quên em nhanh thôi · cùng Rhymastic',
        },
        {
          youtube: 'FJ2HZZAahBk',
          place: 'All-Rounder',
          title: 'Intro · Đã đến lúc',
        },
      ],
    },
    song: 'Sẽ quên em nhanh thôi',
    review: 'Bản live cùng Rhymastic nghe đã hơn hẳn trong tai nghe, hai giọng vào vừa khít.',
    question: 'Nếu có một bài chỉ đàn và hát, mọi người muốn nghe bài nào?',
  },
  'demo-show-cua-den': {
    guide: {
      print: 'ĐEN',
      color: '#bedf81',
      edition: 'Đồng âm',
      headline: 'Đến lượt Đồng Âm đọc rap',
      story:
        'Nghe tiếng đám đông nối nửa câu rap ở Show của Đen. Sau đó trở lại bản diễn năm 2019 để tìm đoạn mà bạn vẫn thuộc sau từng ấy năm.',
      media: [
        {
          youtube: 'HVNLSCKQlPA',
          place: 'Hà Nội',
          title: 'Show của Đen',
        },
        {
          youtube: 'nWAB23dUw2o',
          place: 'Show của Đen 2019',
          title: 'Bài này chill phết',
        },
      ],
    },
    song: 'Bài này chill phết',
    review:
      'Ở bản năm 2019 mình còn nghe rõ tiếng mọi người lấy hơi trước khi rap theo. Nghe xong muốn rủ bạn cũ đi cùng.',
    question: 'Có nhóm nào đi một mình rồi hẹn nhau ở cổng không? Muốn gặp vài Đồng Âm.',
  },
  'demo-vu-bao-tang': {
    guide: {
      print: 'VŨ.',
      color: '#90b3ff',
      edition: 'Nuối tiếc',
      headline: 'Cất một lời hứa vào bảo tàng',
      story:
        'Nghe riêng Những lời hứa bỏ quên rồi đặt bài hát trở lại giữa cả đêm diễn. Những đoạn lặng sau mỗi câu hát cũng là một phần của buổi tối ấy.',
      media: [
        {
          youtube: 'ICtHQQ3qo2c',
          place: 'Tour 2024',
          title: 'Những lời hứa bỏ quên',
        },
        {
          youtube: 's-IYk-bdlgE',
          place: 'Tour 2024',
          title: 'Bảo tàng của nuối tiếc · Toàn bộ đêm diễn',
        },
      ],
    },
    song: 'Những lời hứa bỏ quên',
    review:
      'Đoạn khán giả hát bè trong tour này làm mình nổi da gà. Mình nghe lại lúc đi xe về nhà suốt.',
    question: 'Ai có danh sách bài để nghe theo thứ tự tour 2024 cho mình xin với.',
  },
  'demo-g-dragon-ubermensch': {
    guide: {
      print: 'G–D',
      color: '#c9fa43',
      edition: 'Daisy',
      headline: 'Sân khấu đổi màu cùng G-Dragon',
      story:
        'Từ khung hình ở Sydney đến những sân khấu MAMA, để ý dáng đi và cách G-Dragon giữ nhịp giữa hai câu rap.',
      media: [
        {
          youtube: 'YzysMxS9hLs',
          place: 'Seoul',
          title: 'Crooked · One of a Kind',
        },
        {
          youtube: 'itfsDcV-q2Q',
          place: 'MAMA 2024',
          title: 'G-DRAGON · Tuyển tập sân khấu',
        },
        {
          photo: 'gd',
          place: 'Sydney',
          title: 'M.O.T.T.E · 2017',
          author: 'Black Flower',
          license: 'by/2.0',
          source:
            'https://commons.wikimedia.org/wiki/File:G-Dragon_-_M.O.T.T.E_World_Tour_in_Sydney_2017_-_2.jpg',
        },
        {
          youtube: 'sn8h5nyn_B8',
          place: 'Übermensch',
          title: 'Trailer phim concert · The Final',
        },
      ],
    },
    song: 'Crooked',
    review:
      'Ảnh ở Sydney gợi mình nhớ thời nghe Crooked trên đường đến lớp. Tóc và trang phục thời ấy chất thật.',
    question: 'Team hoa cúc có ai tự làm phụ kiện đeo túi không?',
  },
  'demo-ha-anh-tuan-sketch-a-rose': {
    guide: {
      print: 'ROSE',
      color: '#f1a6a6',
      edition: 'Sketch a Rose',
      headline: 'Một bông hồng gửi từ Singapore',
      story:
        'Hãy bắt đầu bằng Hoa hồng, nghe cách Hà Anh Tuấn đặt những quãng nghỉ giữa hai đoạn hát. Giữ lại vài giây cuối để nghe tiếng vỗ tay trong khán phòng.',
      media: [
        {
          youtube: 'uZlLVeM3LlM',
          place: 'Singapore',
          title: 'Hoa hồng · Sketch a Rose',
        },
        {
          youtube: 'wKiml4nd8Wg',
          place: 'Ninh Bình',
          title: 'Phóng sự · Chân trời rực rỡ',
        },
      ],
    },
    song: 'Hoa hồng',
    review:
      'Nghe phần mở đầu của Hoa hồng ở Singapore xong mình muốn được ngồi trong khán phòng ấy một lần.',
    question: 'Có ai định rủ bố mẹ đi nghe cùng không? Mình muốn chọn ghế lối đi cho mẹ.',
  },
  'demo-chillies-qua-khung-cua-so': {
    guide: {
      print: 'CHILLIES',
      color: '#91dda2',
      edition: 'Khung cửa',
      headline: 'Một góc nhỏ cho tiếng đàn',
      story:
        'Hai bản diễn trong không gian gần cho phép bạn nghe từng tiếng gảy đàn bên cạnh giọng Trần Duy Khang. Chọn bản nào để nghe khi thành phố lên đèn?',
      media: [
        {
          youtube: '2HGKFmJxR1k',
          place: 'Bar Live',
          title: 'Vùng ký ức · Trần Duy Khang',
        },
        {
          youtube: '8BrQ1294Dcw',
          place: 'Bar Live',
          title: 'Mascara · Trần Duy Khang',
        },
      ],
    },
    song: 'Vùng ký ức',
    review: 'Mình thích Mascara bản mộc vì nghe rõ cả tiếng tay đổi hợp âm.',
    question: 'Ở đây có ai biết chơi đoạn intro Vùng ký ức không? Mình tập mãi vẫn trượt.',
  },
  'demo-atsh-sai-gon': {
    guide: {
      print: 'ATSH',
      color: '#ff9057',
      edition: 'Sài Gòn gọi',
      headline: 'Từ Sài Gòn ra Hà Nội',
      story:
        'Theo chân các anh trai qua bốn đêm diễn. Chọn một màn nhóm nhỏ rồi chuyển sang ca khúc tập thể để nghe tiếng hát ở hai đầu khán đài.',
      media: [
        {
          youtube: 'i57e9a6xfe0',
          place: 'Sài Gòn & Hà Nội',
          title: 'Bốn đêm concert',
        },
        {
          youtube: 'lwNiHFazaK4',
          place: 'Hà Nội',
          title: 'Khát vọng là người Việt',
        },
        {
          youtube: 'aRl3EtAIDZ0',
          place: 'Anh Trai Say Hi',
          title: 'Ngạo nghễ',
        },
      ],
    },
    song: 'Ngạo nghễ',
    review: 'Xem liền bốn đêm mới thấy cùng một câu giao lưu mà khán giả mỗi nơi đáp một kiểu.',
    question: 'Nhóm Sài Gòn muốn làm vòng tay đổi với nhau trước giờ diễn không?',
  },
  'demo-my-tam-tri-am': {
    guide: {
      print: 'TRI ÂM',
      color: '#fdba66',
      edition: 'Tri âm',
      headline: 'Bài hát của mấy thế hệ',
      story:
        'Thử hát liền ba ca khúc trong liên khúc Tri Âm, rồi ghé Mỹ Đình nghe Mỹ Tâm và Hà Anh Tuấn đổi câu trong Đúng cũng thành sai.',
      media: [
        {
          youtube: 'tnRuNUMMKBM',
          place: 'Tri Âm',
          title: 'Liên khúc · Cô gái đến từ hôm qua',
        },
        {
          youtube: 'Aa61o4LDmQU',
          place: 'Hà Nội',
          title: 'Đúng cũng thành sai · Mỹ Đình',
        },
      ],
    },
    song: 'Cô gái đến từ hôm qua',
    review:
      'Mẹ mình vừa nghe mấy nốt đầu đã nhận ra Cô gái đến từ hôm qua. Hai mẹ con hát hết cả liên khúc.',
    question: 'Có ai cũng mong chị Tâm cầm guitar hát một bài không?',
  },
  'demo-blackpink-deadline': {
    guide: {
      print: 'DEADLINE',
      color: '#ff6894',
      edition: 'Jump',
      headline: 'Cả sân cùng bật nhảy',
      story:
        'Bắt đầu ở Goyang với JUMP, sau đó ghé Indio xem Pretty Savage. Hai cách dàn dựng cho cùng bốn giọng hát, bạn thích kiểu nào hơn?',
      media: [
        {
          youtube: 'P169hsXjYQs',
          place: 'Goyang',
          title: 'JUMP · Deadline',
        },
        {
          youtube: 'VLpUsmBafMQ',
          place: 'Indio',
          title: 'Pretty Savage · Coachella',
        },
        {
          photo: 'bornhn',
          place: 'Hà Nội',
          title: 'Born Pink · Mỹ Đình',
          author: '@aanglerrr (aang)',
          license: 'by/4.0',
          source: 'https://commons.wikimedia.org/wiki/File:Blackpink_Born_Pink_Tour_Hanoi_03.jpg',
        },
        {
          youtube: '3T3ilt_xbLA',
          place: 'Paris',
          title: 'Born Pink · Stade de France',
        },
      ],
    },
    song: 'JUMP',
    review:
      'Góc toàn sân ở Goyang cho thấy từng khối đèn bật lên theo nhịp. Xem trên màn hình lớn đã thật.',
    question: 'BLINK nào có mẹo chụp ảnh với lightstick mà mặt không bị hồng quá không?',
  },
  'demo-hoang-thuy-linh-vietnamese': {
    guide: {
      print: 'LINH',
      color: '#fda552',
      edition: 'Kẽo kẹt',
      headline: 'Chuyện dân gian dưới đèn sân khấu',
      story:
        'Nghe nhịp đồng dao đi cùng tiếng bass trong Kẽo cà kẽo kẹt. Sau đó gặp lại khán giả trong buổi ra mắt phim về Vietnamese Concert.',
      media: [
        {
          youtube: 'jEmiVTs8xrk',
          place: 'Vietnamese Concert',
          title: 'Kẽo cà kẽo kẹt',
        },
        {
          youtube: 'xEa6vs-au2I',
          place: 'TP. Hồ Chí Minh',
          title: 'Ra mắt phim Vietnamese Concert',
        },
      ],
    },
    song: 'Kẽo cà kẽo kẹt',
    review: 'Phần chuyển nhịp của Kẽo cà kẽo kẹt cuốn quá, xem lại mới để ý từng động tác tay.',
    question: 'Mọi người có tính phối áo dài cách tân khi đi xem không?',
  },
  'demo-hieuthuhai-live': {
    guide: {
      print: 'HIEU',
      color: '#ff8767',
      edition: 'Gen',
      headline: 'Hai mùa lễ hội, một giọng rap',
      story:
        'Đặt hai sân khấu GENfest cạnh nhau và thử nghe cách HIEUTHUHAI đưa khán giả vào bài ở mỗi mùa.',
      media: [
        {
          youtube: 'b9upok2zrcg',
          place: 'GENfest 2024',
          title: 'HIEUTHUHAI · Toàn bộ sân khấu',
        },
        {
          youtube: 'b5LroRO_r0o',
          place: 'GENfest 2023',
          title: 'HIEUTHUHAI · Live Stage',
        },
      ],
    },
    song: 'Không thể say',
    review:
      'Mình xem bản năm 2023 trước rồi mới qua 2024. Cách Hiếu giữ nhịp khi chạy sân khấu khác hẳn.',
    question: 'Mọi người thuộc verse nào nhất để tối đó còn rap cùng nhau?',
  },
  'demo-phuong-my-chi-vu-tru-co-bay': {
    guide: {
      print: 'CÒ BAY',
      color: '#bde9a0',
      edition: 'Vũ trụ cò bay',
      headline: 'Từ trang sách ra sân khấu',
      story:
        'Nghe Phương Mỹ Chi và Pháo đổi nhịp giữa hai ca khúc trước khi hạ giọng với Những ngôi sao xa xôi. Bạn nhận ra câu chuyện nào từng đọc ở trường?',
      media: [
        {
          youtube: '6Gr5dfFVkjw',
          place: 'Showcase',
          title: 'Vũ trụ có anh & Đẩy xe bò · cùng Pháo',
        },
        {
          youtube: 'h4zEy3_Lan4',
          place: 'Showcase',
          title: 'Những ngôi sao xa xôi',
        },
      ],
    },
    song: 'Vũ trụ có anh',
    review: 'Màn kết hợp với Pháo làm mình nghe lại cả album. Đẩy xe bò lên sân khấu vui ghê.',
    question: 'Đang nghĩ làm mấy chiếc kẹp tóc hình cánh cò để tặng các bạn đi cùng.',
  },
  'demo-da-lab-moon': {
    guide: {
      print: 'DA LAB',
      color: '#bdb7ff',
      edition: 'Quỹ đạo',
      headline: 'Cùng hát lại Thanh xuân',
      story:
        'Cùng một bài hát qua hai bản diễn. Nghe đoạn chuyển giữa rap và hát để tìm phiên bản hợp với những người bạn từng nghe Da LAB cùng bạn.',
      media: [
        {
          youtube: 'kTx8IMDNDBg',
          place: 'Ký ức & Thời gian',
          title: 'Thanh xuân · Da LAB',
        },
        {
          youtube: 'xY0jEa5HVKg',
          place: 'Live on Stage',
          title: 'Thanh xuân · Bản diễn khác',
        },
      ],
    },
    song: 'Thanh xuân',
    review:
      'Nhóm bạn cấp ba của mình vừa gửi lại bản Thanh xuân live vào nhóm chat, nghe đến đâu nhớ đến đó.',
    question: 'Có ai muốn nghe thêm Một nhà vào cuối đêm không?',
  },
  'demo-tlinh-ai': {
    guide: {
      print: 'tlinh',
      color: '#ea98ea',
      edition: 'ái',
      headline: 'Nhịp thở của ái',
      story:
        'Xem riêng màn mở đầu GENfest rồi nghe toàn bộ phần diễn để theo cách tlinh chuyển từ rap sang những câu hát rất nhẹ.',
      media: [
        {
          youtube: 'v4JOPmuVYfY',
          place: 'GENfest 2024',
          title: 'tlinh · Toàn bộ sân khấu',
        },
        {
          youtube: 'DOk_yz3SBP0',
          place: 'GENfest 2024',
          title: 'Mở màn · Intro',
        },
      ],
    },
    song: 'nếu lúc đó',
    review: 'Đoạn intro đã quá, mình kéo lại mấy lần vì muốn nhìn rõ đội hình nhảy.',
    question: 'Có ai muốn học một đoạn vũ đạo để quay cùng nhau trước giờ mở màn không?',
  },
  'demo-amee-dreamee': {
    guide: {
      print: 'AMEE',
      color: '#ffadc9',
      edition: 'dreAMEE',
      headline: 'Một buổi tối hát thật khẽ',
      story:
        'Từ phần hát đôi với Hoàng Dũng đến trọn buổi acoustic, nghe cách tiếng guitar nhường chỗ cho những câu hát nhỏ của AMEE.',
      media: [
        {
          youtube: 'OWQMcEa6fr4',
          place: 'dreAMEE',
          title: 'Từ thích thích thành thương thương',
        },
        {
          youtube: 'ofGcw-Z-OYA',
          place: 'Acoustic show',
          title: 'dreAMEE · cùng Hoàng Dũng và Ricky Star',
        },
      ],
    },
    song: 'Từ thích thích thành thương thương',
    review:
      'Đoạn AMEE với Hoàng Dũng hát đuổi nghe dễ thương quá, mình thích cả lúc hai bạn cười giữa bài.',
    question:
      'Mình tính làm vài chiếc nơ màu hồng giống tông dreAMEE. Có ai muốn đổi phụ kiện không?',
  },
  'demo-vu-cat-tuong-stardom': {
    guide: {
      print: 'VCT',
      color: '#81d7f6',
      edition: 'Stardom',
      headline: 'Ba sắc thái trong một phần diễn',
      story:
        'Bắt đầu với Stardom, đi qua Dõi theo và thử tìm đoạn khán giả cùng giữ nhịp ở Asia Song Festival.',
      media: [
        {
          youtube: 'V_B8da6HIG0',
          place: 'Asia Song Festival 2019',
          title: 'Stardom & Dõi theo',
        },
        {
          youtube: 'Nd-lOeToBQk',
          place: 'Inner Me',
          title: 'Trailer live concert',
        },
      ],
    },
    song: 'Dõi theo',
    review: 'Mình vẫn thích cách Tường chuyển từ những nốt cao sang giọng trầm ở sân khấu này.',
    question: 'Nếu được chọn một bài nghe cùng piano thì mọi người chọn gì?',
  },
  'demo-aespa-synk': {
    guide: {
      print: 'æspa',
      color: '#a3acff',
      edition: 'SYNK',
      headline: 'Ánh sáng chia đôi sân khấu',
      story:
        'Từ phối cảnh đèn đỏ ở Seoul đến một góc nhìn gần ở Amsterdam, thử theo dõi đường di chuyển của từng thành viên khi cả nhóm đổi đội hình.',
      media: [
        {
          youtube: 'NfXCqpFto9s',
          place: 'Seoul',
          title: 'SYNK · aeXIS LINE',
        },
        {
          youtube: 'kEkhwx6Onmc',
          place: 'SYNK 2024',
          title: 'Teaser · Parallel Line',
        },
        {
          photo: 'aespa',
          place: 'Amsterdam',
          title: 'aespa · 2025',
          author: 'Robbie Klinkenberg',
          license: 'by/4.0',
          source: 'https://commons.wikimedia.org/wiki/File:20250306_Aespa_Amsterdam_concert_01.jpg',
        },
      ],
    },
    song: 'Supernova',
    review: 'Xem góc rộng mới thấy ánh sáng chạy đồng bộ với từng nhịp nhảy.',
    question: 'MY nào biết chỗ tập fanchant cho người mới không?',
  },
  'demo-seventeen-follow': {
    guide: {
      print: 'SVT',
      color: '#f5b6ba',
      edition: 'Follow',
      headline: 'Một tiết mục qua hai góc máy',
      story:
        'Chuyển qua lại giữa góc máy của WONWOO và JOSHUA tại Seoul. Cùng một nhịp nhưng mỗi người có cách tương tác riêng với khán giả.',
      media: [
        {
          youtube: 'kQPyvAo-rc4',
          place: 'Seoul',
          title: 'FOLLOW · Góc máy WONWOO',
        },
        {
          youtube: '5KGeQ5fJawU',
          place: 'Seoul',
          title: 'FOLLOW · Góc máy JOSHUA',
        },
        {
          photo: 'svt',
          place: 'Philippines',
          title: 'FOLLOW · Sân khấu di động',
          author: 'Patrick Cristiano',
          license: 'by-sa/4.0',
          source:
            'https://commons.wikimedia.org/wiki/File:Seventeen_Tour_Follow_moving_carts_in_the_Philippines.jpg',
        },
      ],
    },
    song: 'VERY NICE',
    review:
      'Hai góc quay khiến mình nhận ra nhiều chi tiết nhỏ ở lúc đổi vị trí. Muốn xem đủ cả nhóm luôn.',
    question: 'CARAT có định hẹn giờ đổi photocard trước khi vào sân không?',
  },
  'demo-iu-palette': {
    guide: {
      print: 'IU',
      color: '#bcabff',
      edition: 'Lilac',
      headline: 'Hai lần Seoul hát cùng IU',
      story:
        'Từ My sea trong The Golden Hour đến Love wins all ở HEREH. Đeo tai nghe và chờ khoảnh khắc giọng IU lùi lại để khán đài cất tiếng.',
      media: [
        {
          youtube: 'ax1csKKQnns',
          place: 'Seoul',
          title: 'Love wins all · HEREH',
        },
        {
          youtube: 'nn1pbxe8bAI',
          place: 'The Golden Hour',
          title: 'My sea · Live 2022',
        },
        {
          photo: 'iu',
          place: 'Seoul',
          title: 'The Golden Hour · 2022',
          author: 'MCJOUN',
          license: 'by/4.0',
          source:
            'https://commons.wikimedia.org/wiki/File:IU_at_The_Golden_Hour_concert_in_Seoul%2C_18_September_2022_17.jpg',
        },
      ],
    },
    song: 'Love wins all',
    review: 'Cứ nghe tới đoạn cuối My sea là mình nổi da gà, kể cả khi xem trên điện thoại.',
    question: 'Uaena thích biển đèn tím hay vàng cho đoạn kết hơn?',
  },
  'demo-twice-this-is-for': {
    guide: {
      print: 'TWICE',
      color: '#ff9795',
      edition: 'Candy',
      headline: 'Mở màn ở Incheon, hẹn lại tại Seoul',
      story:
        'Chọn màn diễn sôi động This Is For ở Incheon hoặc nghe các thành viên hát Be as ONE trong đêm finale ở Seoul.',
      media: [
        {
          youtube: 'rf_858Gcqbk',
          place: 'Incheon',
          title: 'This Is For · Live Stage',
        },
        {
          youtube: 'bp4InMLGJl8',
          place: 'Seoul',
          title: 'Be as ONE · Finale',
        },
        {
          photo: 'twice',
          place: 'Seattle',
          title: 'Jeongyeon & Nayeon',
          author: 'David Lee',
          license: 'by/4.0',
          source:
            'https://commons.wikimedia.org/wiki/File:Twice_in_Seattle_2026_-_TWICE._Joengyeon_and_Nayeon._%2855045249089%29.jpg',
        },
      ],
    },
    song: 'Be as ONE',
    review: 'Mình vào xem This Is For rồi ở lại vì Be as ONE, hai tâm trạng khác hẳn nhau.',
    question: 'ONCE nào còn giữ Candy Bong đời đầu không?',
  },
  'demo-bts-love-yourself': {
    guide: {
      print: 'BTS',
      color: '#c0a0ff',
      edition: 'Love Yourself',
      headline: 'Sau ánh đèn tím',
      story:
        'Đi từ trailer tour châu Âu đến những phút chuẩn bị ở Seoul. Thử nhìn sân khấu từ phía các thành viên trước khi nhạc vang lên.',
      media: [
        {
          youtube: 'fi_mGCVVABc',
          place: 'Seoul',
          title: 'Hậu trường · Speak Yourself',
        },
        {
          youtube: '9w_QJyrSMCg',
          place: 'Châu Âu',
          title: 'Trailer · Love Yourself',
        },
      ],
    },
    song: 'Mikrokosmos',
    review:
      'Xem hậu trường Seoul mới thấy đội ngũ chuẩn bị nhiều thế nào trước mỗi lần lên sân khấu.',
    question: 'ARMY nào còn lưu ảnh biển đèn tím muốn chia sẻ kỷ niệm không?',
  },
  'demo-taylor-swift-eras': {
    guide: {
      print: 'ERAS',
      color: '#efbded',
      edition: 'Friendship',
      headline: 'Từ sân vận động về Paris',
      story:
        'Đặt Cruel Summer cạnh Cornelia Street để nghe cùng một người kể chuyện giữa sân khấu lớn và một khán phòng gần gũi hơn.',
      media: [
        {
          youtube: 'xB-RZqcoIgo',
          place: 'The Eras Tour',
          title: 'Cruel Summer',
        },
        {
          youtube: 'Vgt1d3eAm7A',
          place: 'Paris',
          title: 'Cornelia Street',
        },
        {
          photo: 'taylor',
          place: 'Taylor Swift',
          title: 'The Eras Tour',
          author: 'Paolo V',
          license: 'by/2.0',
          source:
            'https://commons.wikimedia.org/wiki/File:Taylor_Swift_The_Eras_Tour_%2853109376836%29.jpg',
        },
      ],
    },
    song: 'Cruel Summer',
    review:
      'Bản Cornelia Street ở Paris nghe rõ tiếng khán giả hát theo từng chữ, mình xem lại từ hồi chưa có tour.',
    question: 'Mình làm vòng theo màu từng album. Mọi người muốn đổi vòng era nào?',
  },
  'demo-coldplay-spheres': {
    guide: {
      print: 'COLDPLAY',
      color: '#94eeef',
      edition: 'Spheres',
      headline: 'Khi khán đài thành bầu trời',
      story:
        'Xem A Sky Full of Stars ở River Plate rồi mở ảnh tại Kai Tak. Từ trên cao, mỗi cổ tay khán giả như một điểm sáng trong cùng chòm sao.',
      media: [
        {
          youtube: 'Fpn1imb9qZg',
          place: 'Buenos Aires',
          title: 'A Sky Full of Stars · River Plate',
        },
        {
          youtube: 'vitp2fLRHT0',
          place: 'Buenos Aires',
          title: 'Trailer · Truyền hình trực tiếp',
        },
        {
          photo: 'cold',
          place: 'Hong Kong',
          title: 'Kai Tak Stadium · 2025',
          author: 'Netaholic13',
          license: 'by-sa/4.0',
          source:
            'https://commons.wikimedia.org/wiki/File:Coldplay_live_in_Kai_Tak_Stadium_9_April_2025.jpg',
        },
      ],
    },
    song: 'A Sky Full of Stars',
    review:
      'Ảnh từ khán đài cao đẹp quá. Lần đầu mình muốn chọn chỗ lùi xa một chút để nhìn được cả sân.',
    question: 'Mọi người sẽ bật đèn điện thoại cho Yellow hay Fix You?',
  },
  'demo-ed-sheeran-mathematics': {
    guide: {
      print: 'ED',
      color: '#ffad69',
      edition: 'Mathematics',
      headline: 'Hai cách lấp đầy Wembley',
      story:
        'Nghe Ed Sheeran một mình ở I’m a Mess rồi cùng Andrea Bocelli trong Perfect Symphony. Hãy để ý tiếng khán giả khi giọng hát thứ hai cất lên.',
      media: [
        {
          youtube: 'em-1E3I8imc',
          place: 'London',
          title: 'I’m a Mess · Wembley',
        },
        {
          youtube: '9qTLOVC_khU',
          place: 'London',
          title: 'Perfect Symphony · cùng Andrea Bocelli',
        },
      ],
    },
    song: 'Perfect Symphony',
    review:
      'Lúc Andrea Bocelli vào câu đầu tiên mình đã phải dừng việc đang làm để nghe cho trọn bài.',
    question: 'Có ai đang tập guitar vì xem Ed diễn live giống mình không?',
  },
  'demo-bruno-mars-24k': {
    guide: {
      print: '24K',
      color: '#ffca48',
      edition: 'Gold',
      headline: 'Nhảy theo nhịp 24K',
      story:
        'Từ một tiết mục trao giải đến cả đêm ở Tokyo Dome, nhìn cách ban nhạc và Bruno Mars bước cùng nhịp trước khi câu hát bắt đầu.',
      media: [
        {
          youtube: 'aF_tBoXVTUE',
          place: 'Tokyo',
          title: 'Tokyo Dome · Đêm 1',
        },
        {
          youtube: 'ttlTus58MNA',
          place: 'American Music Awards',
          title: '24K Magic · 2016',
        },
        {
          photo: 'bruno',
          place: 'Bruno Mars',
          title: 'Bruno Mars trên sân khấu',
          author: 'Laura',
          license: 'by/2.0',
          source: 'https://commons.wikimedia.org/wiki/File:Bruno_Mars_Concert.jpg',
        },
      ],
    },
    song: '24K Magic',
    review:
      'Bản ở lễ trao giải có đoạn cả ban nhạc bước đều nhìn rất vui. Mình tua lại để tập theo.',
    question: 'Có nhóm nào mặc áo sơ mi kiểu Hawaii đi cùng nhau không?',
  },
  'demo-the-weeknd-after-hours': {
    guide: {
      print: 'XO',
      color: '#ff735a',
      edition: 'After Hours',
      headline: 'Đêm đỏ ở SoFi',
      story:
        'Xem đoạn giới thiệu để hình dung toàn cảnh sân khấu rồi chuyển sang Die For You. Nghe giọng khán giả phần điệp khúc khi máy quay lùi xa.',
      media: [
        {
          youtube: 'wX0anflee0U',
          place: 'Inglewood',
          title: 'Die For You · SoFi Stadium',
        },
        {
          youtube: 'NUApaq14x64',
          place: 'SoFi Stadium',
          title: 'Trailer · HBO Concert Special',
        },
      ],
    },
    song: 'Die For You',
    review: 'Mình mở Die For You trên loa ngoài, nghe tiếng đám đông như tràn cả vào phòng.',
    question: 'Team XO sẽ chọn phối đồ đỏ đen hay nguyên cây đen?',
  },
  'demo-ariana-grande-eternal-sunshine': {
    guide: {
      print: 'AG',
      color: '#f4afa2',
      edition: 'Sunshine',
      headline: 'Hai khoảnh khắc ở Manchester',
      story:
        'Từ nhịp nhún của Side to Side đến phần đồng ca One Last Time, cùng nghe lại hai thái cực trong một đêm nhạc ở Manchester.',
      media: [
        {
          youtube: 'cshg5ktpPtI',
          place: 'Manchester',
          title: 'One Last Time · One Love',
        },
        {
          youtube: 'C3UCzX0hguk',
          place: 'Manchester',
          title: 'Side to Side · One Love',
        },
        {
          photo: 'ariana',
          place: 'Ariana Grande',
          title: 'Eternal Sunshine Tour',
          author: 'Saturnmondays',
          license: 'by/4.0',
          source:
            'https://commons.wikimedia.org/wiki/File:Ariana_Grande_Eternal_Sunshine_Tour_on_Stage.jpg',
        },
      ],
    },
    song: 'One Last Time',
    review:
      'Khúc cuối One Last Time mình hát theo lúc nào không biết. Tiếng khán giả rõ đến từng chữ.',
    question: 'Bạn nào thích mấy bản phối có nhiều lớp bè giống mình không?',
  },
  'demo-bigbang-da-nang': {
    guide: {
      print: 'BIGBANG',
      color: '#ffd338',
      edition: 'Golden Crown',
      headline: 'Từ Tokyo về bên sông Hàn',
      story:
        'Ở Tokyo Dome, hãy nghe tiếng hô trước khi Fantastic Baby vào điệp khúc. Chuyển sang Goyang để nghe BiiiG, rồi mở ảnh từ hai tour Alive và MADE để nhìn lại sân khấu những năm đầu.',
      media: [
        {
          youtube: 'Br7TLeVkFUI',
          place: 'Tokyo',
          title: 'Fantastic Baby · Tokyo Dome',
        },
        {
          youtube: 'YA1IK2HzmGw',
          place: 'Goyang',
          title: 'BiiiG · XX COSMOS',
        },
        {
          photo: 'bigbang',
          place: '2012',
          title: 'Alive World Tour',
          author: 'nicole voon',
          license: 'by/2.0',
          source: 'https://commons.wikimedia.org/wiki/File:Big_Bang_2012.jpg',
        },
        {
          photo: 'made16',
          place: 'BIGBANG',
          title: 'MADE · Tour Final',
          author: 'Riality',
          license: 'by/4.0',
          source: 'https://commons.wikimedia.org/wiki/File:BIGBANG_-_Made_Tour_Final_-_2.png',
        },
        {
          youtube: 'ouPR6-FdBDE',
          place: 'Nhật Bản',
          title: 'Bang Bang Bang · MADE',
        },
        {
          youtube: 'UaQ5odEzSQ0',
          place: 'Tokyo',
          title: 'Bad Boy · Tokyo Dome',
        },
      ],
    },
    song: 'Fantastic Baby',
    review:
      'Đoạn cả Tokyo Dome hô theo Fantastic Baby vẫn làm mình nổi da gà. Xem lại còn nhớ cả động tác tay.',
    question:
      'V.I.P Đà Nẵng có ai còn giữ lightstick vương miện đời cũ không? Muốn xem ảnh cả bộ quá.',
  },
  'summer-live-concert': {
    guide: {
      print: 'SUMMER',
      color: '#ffb966',
      edition: 'Hạ',
      headline: 'Gợi ý nghe cho ngày hè',
      story:
        'Đây là các chương trình mùa hè khác để bạn tham khảo không khí hòa nhạc. Summer Live Concert là sự kiện mẫu riêng của TickFlow.',
      media: [
        {
          youtube: 'Ig5UPw55oZU',
          place: 'Hà Nội',
          title: 'Gợi ý nghe · Hòa nhạc mùa hè',
        },
        {
          youtube: 'Dormh8ECagk',
          place: 'Góc tham khảo',
          title: 'Bản giao hưởng của nắng và âm nhạc',
        },
      ],
    },
    song: 'bản nhạc mùa hè',
    review:
      'Mình thích nghe hòa nhạc mùa hè trong khán phòng, đặc biệt khi các nhạc cụ bắt đầu vào cùng nhau.',
    question: 'Có ai thích đi nghe nhạc cùng cả gia đình vào cuối tuần không?',
  },
};
