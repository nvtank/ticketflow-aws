import { Prisma } from '../generated/prisma/client';
import { reportNumber } from './reporting-policy';

// Calendar days in Vietnam, including today. Keep days with no activity in the series.
const days = Prisma.sql`
  SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - offset_days AS day
  FROM generate_series(0, 89) AS offset_days
`;

type OrderDay = { date: string; orders: number; revenue: bigint };

export function orderTrend(
  db: Prisma.TransactionClient,
  scope: { admin: true } | { userId: string },
) {
  const access =
    'userId' in scope
      ? Prisma.sql`
    AND EXISTS (
      SELECT 1 FROM "Event" e JOIN "OrganizationMember" m ON m."organizationId" = e."organizationId"
      WHERE e.id = o."eventId" AND m."userId" = ${scope.userId}::uuid
    )`
      : Prisma.empty;

  return db.$queryRaw<OrderDay[]>(Prisma.sql`
    WITH days AS (${days}),
    activity AS (
      SELECT (o."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,
        COUNT(*) AS orders, 0 AS revenue
      FROM "Order" o
      WHERE o."createdAt" >= ((SELECT min(day) FROM days)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
        ${access}
      GROUP BY 1
      UNION ALL
      SELECT (o."paidAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 0, SUM(o."totalVnd")
      FROM "Order" o
      WHERE o.status = 'PAID'
        AND o."paidAt" >= ((SELECT min(day) FROM days)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
        ${access}
      GROUP BY 1
    )
    SELECT to_char(days.day, 'YYYY-MM-DD') AS date,
      COALESCE(SUM(activity.orders),0)::int AS orders,
      COALESCE(SUM(activity.revenue),0)::bigint AS revenue
    FROM days LEFT JOIN activity USING (day)
    GROUP BY days.day ORDER BY days.day
  `);
}

export function salesSeries(rows: OrderDay[]) {
  return rows.map(({ date, orders, revenue }) => ({
    date,
    orders,
    revenueVnd: reportNumber(revenue),
  }));
}

export function attendanceTrend(tx: Prisma.TransactionClient, eventId: string) {
  return tx.$queryRaw<{ date: string; count: number }[]>(Prisma.sql`
    WITH days AS (${days}),
    arrivals AS (
      SELECT (c."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, count(*)::int AS count
      FROM "CheckIn" c JOIN "Ticket" t ON t.id = c."ticketId"
      WHERE t."eventId" = ${eventId}::uuid
        AND c."createdAt" >= ((SELECT min(day) FROM days)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
      GROUP BY 1
    )
    SELECT to_char(days.day,'YYYY-MM-DD') AS date, COALESCE(arrivals.count,0) AS count
    FROM days LEFT JOIN arrivals USING (day) ORDER BY days.day
  `);
}
