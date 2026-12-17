import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { DEMO_CONCERT_POLICY } from './concert-catalog';
import { editions, type ConcertEdition } from './concert-editions';
import { canSeedConcerts } from './seed-concerts';

const fans = [
  'Như Ý',
  'Bảo An',
  'Mộc Trà',
  'Minh Khôi',
  'Yến Nhi',
  'Gia Hân',
  'Hải Đăng',
  'Thanh Mai',
  'Quang Vũ',
  'Khánh Ly',
  'Ngọc Diệp',
  'Mạnh Khang',
  'Bảo Ngọc',
  'Hà Phương',
  'Duy Anh',
  'Bích Vân',
  'Tuấn Kiệt',
  'Linh Đan',
  'Hoàng Nam',
  'An Nhiên',
  'Phúc Lâm',
  'Gia Linh',
  'An Vy',
  'Minh Châu',
  'Anh Khoa',
  'Quỳnh Chi',
  'Hải My',
  'Nhật Hạ',
  'Hoài Nam',
  'Thùy Dương',
  'Thành Đạt',
  'Bảo Hân',
  'Tùng Lâm',
  'Kim Ngân',
  'Thiên Hà',
  'Văn Minh',
];

export function sampleComments(
  { guide, song, review, question }: ConcertEdition,
  city: string,
  venue: string,
  i: number,
) {
  const { edition, media } = guide;
  if (!media[0] || !media[1]) throw new Error('Missing concert archive for ' + edition);
  const first = media[0].title;
  const second = media[1].title;
  const pick = (options: string[]) => options[i % options.length]!;
  return [
    { message: review, rating: 5 },
    { message: question },
    {
      message: pick([
        'Mình thích mẫu bình ' +
          edition +
          ' có tên thành phố. Nếu có thêm dây đeo nữa là tiện đi concert luôn.',
        'Nhìn màu bình ' +
          edition +
          ' là nhận ra ngay chủ đề của show. Mình sẽ giữ cả vé giấy bên cạnh.',
        'Ước gì có thể in thêm số ghế lên bình ' + edition + ' để làm kỷ niệm.',
        'Mẫu ' + edition + ' mà có thêm bản nhỏ cho túi đeo chéo thì hợp quá.',
        'Mình chọn bình ' + edition + ' làm kỷ niệm. Thích kiểu in chữ lớn, nhìn từ xa vẫn rõ.',
      ]),
      rating: 4,
    },
    {
      message: pick([
        'Nhà mình ở gần ' + venue + '. Có bạn nào muốn hẹn chụp ảnh chung trước giờ vào không?',
        'Có ai từng đi xe buýt tới ' + venue + ' chưa? Tan buổi tối về có dễ bắt xe không?',
        'Tìm bạn ở ' + city + ' đi cùng, mình muốn đến sớm chụp vài tấm ảnh trước sân.',
        'Mình lần đầu tới ' + venue + ', nên hẹn bạn ở đâu cho dễ tìm nhau nhỉ?',
        'Team ' + city + ' ơi, đi một mình có nhóm nào cho mình nhập hội không?',
        'Gần ' + venue + ' có quán nào tiện ngồi chờ trước giờ mở cửa không mọi người?',
        'Ai từ tỉnh khác tới ' + city + ' xem nhạc thì thường ở lại một đêm hay về ngay vậy?',
      ]),
    },
    {
      message: pick([
        'Nếu chỉ có thời gian xem một clip, mình chọn “' +
          first +
          '”. Rất thích góc máy ở đoạn đầu.',
        'Mình thích “' + second + '” hơn clip mở đầu, nhất là lúc chuyển cảnh.',
        'Tìm lại được “' + first + '” ở đây vui ghê. Gửi ngay cho bạn cùng phòng xem.',
        'Đang xem “' + second + '” bằng tai nghe, cảm giác gần sân khấu hẳn.',
      ]),
      rating: i % 3 === 0 ? 4 : 5,
    },
    {
      message: pick([
        'Ai cũng muốn nghe ' + song + ' bản phối chậm thử một lần giống mình không?',
        'Mình sẽ để dành giọng cho ' + song + '. Có ai hát cùng không?',
        'Cho mình xin gợi ý vài bài nghe sau ' + song + ' với, đang làm playlist đi đường.',
        'Chỉ cần nghe mấy nốt đầu ' + song + ' là cả nhóm mình hát theo được rồi.',
        'Có ai cũng để ' + song + ' làm nhạc chuông một thời gian dài không?',
        'Nếu được bình chọn bài kết, mình dành một phiếu cho ' + song + '.',
      ]),
    },
    {
      message:
        'Mình đang phân vân giữa “' +
        first +
        '” và “' +
        second +
        '”. Mọi người hay xem lại bản nào hơn?',
    },
    {
      message: pick([
        'Định làm postcard chủ đề ' +
          edition +
          ' để đổi ở ' +
          city +
          '. Mọi người thích khổ vuông hay khổ dọc?',
        'Nhóm mình đang phối đồ theo tông màu ' +
          edition +
          '. Tìm thêm vài bạn ở ' +
          city +
          ' chụp ảnh chung.',
        'Đang thử vẽ sticker ' +
          edition +
          ' làm quà cho nhóm bạn cùng đi ở ' +
          city +
          '. Có ai cũng thích sưu tầm không?',
      ]),
    },
  ];
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (
    !connectionString ||
    !canSeedConcerts(process.env) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname)
  )
    throw new Error('Only seed the local development or test database.');
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 2 }) });
  try {
    await db.$transaction(
      async (tx) => {
        let guides = 0,
          comments = 0;
        for (const [i, [slug, edition]] of Object.entries(editions).entries()) {
          const event = await tx.event.findUnique({
            where: { slug },
            select: {
              id: true,
              ticketPolicy: true,
              organization: { select: { slug: true } },
              venue: { select: { city: true, name: true } },
            },
          });
          if (!event && slug === 'summer-live-concert') continue;
          const policy =
            slug === 'summer-live-concert'
              ? 'Dữ liệu demo local. Chưa hỗ trợ thanh toán hoặc hoàn tiền thật.'
              : DEMO_CONCERT_POLICY;
          if (!event || event.ticketPolicy !== policy || event.organization.slug !== 'tixflow-live')
            throw new Error('Missing or non-demo event: ' + slug);
          const eventId = event.id,
            content = edition.guide;
          await tx.concertGuide.upsert({
            where: { eventId },
            update: { content },
            create: { eventId, content },
          });
          guides++;
          const samples = sampleComments(edition, event.venue.city, event.venue.name, i);
          for (const [j, sample] of samples.entries()) {
            const sampleKey = slug + '-' + j;
            const data = {
              sampleName: fans[(i * 7 + j * 5) % fans.length]!,
              message: sample.message,
              sampleRating: sample.rating ?? null,
            };
            const createdAt = new Date(Date.now() - (i * 11 + j * 283 + 35) * 60000);
            await tx.eventComment.upsert({
              where: { sampleKey },
              update: data,
              create: { ...data, sampleKey, eventId, createdAt, updatedAt: createdAt },
            });
            comments++;
          }
        }
        console.log({ guides, comments });
      },
      { timeout: 60_000 },
    );
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  void main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Seed failed');
    process.exitCode = 1;
  });
