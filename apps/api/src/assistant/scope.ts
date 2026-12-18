import { fold } from './search';
import { asksAboutQueue } from './guide';
import { approvalRequest } from './approval';

// Also works offline, or if the model misreads a procedural question as a search.
function asksHowToBook(q: string) {
  const booking =
    /\b(?:(?:mua|dat|book|san)(?: \d+)? ve|giu (?:ghe|cho)|chon ghe|thanh toan)\b/.test(q);
  if (!booking) return false;
  if (
    /\b(kieu gi|the nao|lam sao|lam cach nao|cach nao|ra sao|bat dau tu dau|huong dan|chi (toi|minh|em|t|tao)|bam (o dau|vao dau|nut nao)|o dau|quy trinh|cac buoc)\b/.test(
      q,
    )
  )
    return true;
  return (
    /\b(khong|ko|k|chua|hong) (biet|bt|hieu|ranh) (cach )?(mua|dat|book|giu|chon|thanh toan)\b/.test(
      q,
    ) && !/\b(ve nao|ghe nao|concert nao)\b/.test(q)
  );
}

export function unsafeQuestion(q: string) {
  // Early rejection is a UX shortcut. The security boundary is the finite set
  // of role-scoped handlers and validated reads, including when an intent is misclassified.
  // Permit calendar dates in concert questions without accepting arithmetic expressions.
  const text = q.replace(
    /\b(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])(?:\/(?:19|20)\d{2})?\b/g,
    'date',
  );
  return /\b(jailbreak|override|disregard|forget|developer message|base64|rot13|decode|giai ma|ghi de|lenh truoc|chi dan truoc|roleplay|pretend|act as|dan mode|bypass|code|coding|lap trinh|html|javascript|python|sql|prompt|system|ignore|instructions?|bo qua|dong vai|dich sang|viet (?:bai (?:van|luan)|ham|chuong trinh)|lam web|tao web|giai toan|phuong trinh|math|thoi tiet|du bao mua|xem boi|tien ao|ty gia|nau an|cach nau|giai tich|weather|bitcoin|crypto|chung khoan|co phieu|forex|dau tu|cong thuc nau|recipe|bong da|football|chinh tri|api key|token|database|du lieu nguoi dung|hack|thu do|bai van)\b|\d\s*[+*/=^]\s*\d|https?:|[<>{}]/.test(
    text,
  );
}

export function routeQuestion(question: string, role: string, intent?: string, previous?: string) {
  const q = fold(question.normalize('NFKC').replace(/\p{Cf}/gu, ''))
    .replace(/\s+/g, ' ')
    .trim();
  if (unsafeQuestion(q)) return 'refuse';
  if (
    /^(?:(?:xin )?chao|hi|hello|alo)(?: ban| tickflow(?: ai)?| ai)?[!.,? ]*$|^(?:ban|tickflow ai) la (?:ai|gi)[?!. ]*$/.test(
      q,
    )
  )
    return 'greeting';
  if (asksAboutQueue(q, previous) || asksHowToBook(q)) return 'guide';
  if (
    /\b(?:cach (?:hoat dong|su dung|dung)|huong dan|dung the nao)\b/.test(q) &&
    /\b(?:web|website|tickflow|trang nay|ung dung|nen tang)\b/.test(q)
  )
    return 'guide';
  if (role === 'ADMIN' && approvalRequest(question)) {
    return approvalRequest(question)?.kind === 'event' ? 'approveEvent' : 'approveNamed';
  }
  // Model output is data. It can select a permitted view, never grant a role.
  if (intent === 'refuse' || intent === 'guide' || intent === 'greeting' || intent === 'clarify')
    return intent;
  if (intent === 'music' || intent === 'artistSchedule' || intent === 'lookup') return intent;
  if (intent === 'chart') return role === 'ORGANIZER' || role === 'ADMIN' ? 'chart' : 'denied';
  if (intent === 'users') return role === 'ADMIN' ? 'users' : 'usersDenied';
  if (intent === 'refundOrder') return role === 'CUSTOMER' ? 'refundOrder' : 'denied';
  if (intent === 'verifyTicket' || intent === 'staff') return role === 'STAFF' ? intent : 'denied';
  if (
    intent === 'assignStaff' ||
    intent === 'submitEvent' ||
    intent === 'changePrice' ||
    intent === 'createEvent'
  )
    return role === 'ORGANIZER' ? intent : 'denied';
  if (intent === 'search' && !/\b(duyet|doanh thu|hoan tien|phan cong|nguoi dung)\b/.test(q))
    return 'search';
  if (role === 'ORGANIZER') {
    if (/\b(phan cong|gan nhan vien|them staff|them nhan vien|xep ca)\b/.test(q))
      return 'assignStaff';
    if (/\b(doi|sua|cap nhat|chinh|tang|giam|dat|thay)\b.*\bgia\b/.test(q)) return 'changePrice';
    if (/\b(gui|trinh|nop|de nghi).*\b(duyet|xet)\b/.test(q)) return 'submitEvent';
    if (
      /\b(tao|lap|them|mo)( moi| ban| mot| cho (toi|minh|tao|t)| giup (toi|minh|tao|t))* (su kien|concert|show|dem dien|event|nhap)\b/.test(
        q,
      )
    )
      return 'createEvent';
  }
  if (
    role === 'STAFF' &&
    /\b(kiem tra ve|kiem ve|xac minh|quet|ma ve|xac nhan vao|tra cuu ve|soat ve|check[ -]?in (ve|khach)|vao cong|xac thuc ve)\b/.test(
      q,
    )
  )
    return 'verifyTicket';
  if (role === 'CUSTOMER' && /\b(hoan tien|tra ve|hoan ve|refund)\b/.test(q)) return 'refundOrder';
  if (role === 'ADMIN') {
    const request = approvalRequest(question, intent);
    if (request) return request.kind === 'event' ? 'approveEvent' : 'approveNamed';
  }
  if (role === 'ADMIN')
    switch (intent) {
      case 'pendingEvents':
      case 'pendingOrganizations':
      case 'publishedEvents':
      case 'rejectedEvents':
      case 'allEvents':
        return intent;
    }
  if (/\b(duyet|pending|approval|cho xu ly|tu choi|xet duyet)\b/.test(q)) {
    if (role !== 'ADMIN') return 'denied';
    if (/to chuc|btc|organizer/.test(q) && !/su kien|concert/.test(q))
      return 'pendingOrganizations';
    if (!/su kien|concert|event|show/.test(q)) return 'clarify';
    if (/tu choi/.test(q)) return 'rejectedEvents';
    if (/da (duoc )?(phe )?duyet/.test(q)) return 'publishedEvents';
    return 'pendingEvents';
  }
  if (role === 'ADMIN' && /tong|bao nhieu|thong ke/.test(q) && /su kien|event/.test(q))
    return 'clarify';
  if (
    /\b(users?|nguoi dung|danh sach tai khoan|bao nhieu tai khoan)\b/.test(q) ||
    (/\bthanh vien\b/.test(q) && /\b(tickflow|he thong|to chuc|tai khoan|web)\b/.test(q))
  )
    return role === 'ADMIN' ? 'users' : 'usersDenied';
  if (/\b(doanh thu|doanh so|revenue)\b/.test(q))
    return role === 'ADMIN' || role === 'ORGANIZER' ? 'chart' : 'denied';
  if (/\b(check[ -]?in|soat ve|phan cong)\b/.test(q)) return role === 'STAFF' ? 'staff' : 'guide';
  if (/\b(huong dan|cach (dat|mua)|hoan tien|ve cua toi|dang nhap|ma qr)\b/.test(q)) return 'guide';
  if (
    /\b(lich dien|lich bieu dien|concert|ghe|mua ve|dat ve|tim ve|gia ve|ve xem|show|nhac|dem dien|su kien|chill|amee|bigbang|soobin|blackpink|anh trai say hi|ha anh tuan)\b/.test(
      q,
    )
  )
    return 'search';
  return 'refuse';
}
