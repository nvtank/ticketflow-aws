'use client';

import { useState } from 'react';
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/utils';
import styles from './charts.module.css';

const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('vi-VN');
const ranges = [7, 30, 90] as const;
type Period = 1 | (typeof ranges)[number];
type Sales = { date: string; orders: number; revenueVnd: number }[];
type Traffic = {
  daily: { date: string; count: number }[];
  hourly: { label: string; count: number }[];
  serverTime: string;
};

function hourlySeries(stats: Traffic) {
  // Match the API's rolling 24h window, including the partial first and last clock hours.
  const end = Date.parse(stats.serverTime) + 7 * 3600000;
  const counts = new Map(stats.hourly.map((row) => [row.label, row.count]));
  return Array.from({ length: 25 }, (_, index) => {
    const date =
      new Date(end - (24 - index) * 3600000).toISOString().slice(0, 13).replace('T', ' ') + ':00';
    return { date, value: counts.get(date) ?? 0 };
  });
}

function dateLabel(date: string) {
  return date.slice(8, 10) + '/' + date.slice(5, 7);
}

export function TrendChart(
  props: { sales: Sales; defaultMetric: 'orders' | 'revenueVnd' } | { attendance: Traffic },
) {
  const [period, setPeriod] = useState<Period>(90);
  const [metric, setMetric] = useState('sales' in props ? props.defaultMetric : 'orders');
  const staff = 'attendance' in props;
  const money = !staff && metric === 'revenueVnd';
  const unit = staff ? 'Lượt vào' : money ? 'Doanh thu' : 'Đơn mới';
  const points = staff
    ? period === 1
      ? hourlySeries(props.attendance)
      : props.attendance.daily
          .slice(-period)
          .map((item) => ({ date: item.date, value: item.count }))
    : props.sales.slice(-period).map((item) => ({ date: item.date, value: item[metric] }));
  const total = points.reduce((sum, item) => sum + item.value, 0);
  const format = (n: number) => (money ? formatCurrency(n) : integer.format(n));
  const periods: Period[] = staff ? [1, ...ranges] : [...ranges];
  const title = staff ? 'Lượt check-in' : money ? 'Doanh thu đã thanh toán' : 'Đơn hàng mới';
  const label = (date: string) => (period === 1 ? date.slice(11) : dateLabel(date));

  return (
    <Card className={styles.plot}>
      <div className={styles.head}>
        <h2>{title}</h2>
        <div className={styles.switch} role="group" aria-label="Khoảng thời gian">
          {periods.map((n) => (
            <button type="button" key={n} aria-pressed={period === n} onClick={() => setPeriod(n)}>
              {n === 1 ? '24 giờ' : n + ' ngày'}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.summary}>
        <strong>{format(total)}</strong>
        {!staff && (
          <select
            aria-label="Chỉ số theo ngày"
            value={metric}
            onChange={(e) => setMetric(e.target.value === 'orders' ? 'orders' : 'revenueVnd')}
          >
            <option value="orders">Đơn mới</option>
            <option value="revenueVnd">Doanh thu</option>
          </select>
        )}
      </div>
      <div
        className={styles.line}
        role="group"
        aria-label={title + ' trong ' + (period === 1 ? '24 giờ' : period + ' ngày')}
      >
        <LineChart
          responsive
          style={{ width: '100%', height: 215 }}
          data={points}
          margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
          accessibilityLayer
        >
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 4" />
          <XAxis
            dataKey="date"
            axisLine={false}
            tickLine={false}
            minTickGap={18}
            tickMargin={8}
            tickFormatter={label}
            interval="preserveStartEnd"
          />
          <YAxis
            width={money ? 62 : 30}
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            domain={[0, total ? 'auto' : 1]}
            tickFormatter={(n) => compact.format(Number(n))}
          />
          <Tooltip
            isAnimationActive={false}
            cursor={{ stroke: 'var(--ink-soft)', strokeDasharray: '3 3' }}
            contentStyle={{
              background: 'var(--paper)',
              borderRadius: 12,
              borderColor: 'var(--line-strong)',
            }}
            labelFormatter={(date) =>
              dateLabel(String(date)) +
              '/' +
              String(date).slice(0, 4) +
              (period === 1 ? ' · ' + String(date).slice(11) : '')
            }
            formatter={(value) => [format(Number(value)), unit]}
          />
          <Line
            dataKey="value"
            type="linear"
            name={unit}
            stroke="#d83d16"
            strokeWidth={2.5}
            isAnimationActive={false}
            dot={period === 7 ? { r: 3, fill: 'var(--paper)' } : false}
            activeDot={{ r: 5, fill: 'var(--ink)', stroke: 'var(--paper)' }}
          />
        </LineChart>
      </div>
      <p className={styles.note}>
        {total === 0 ? 'Chưa có ' + unit.toLowerCase() + ' trong khoảng này. ' : ''}
        {staff
          ? period === 1
            ? 'Theo giờ quét'
            : 'Theo ngày quét'
          : money
            ? 'Theo ngày thanh toán thành công'
            : 'Theo ngày tạo đơn, gồm mọi trạng thái'}{' '}
        · Giờ Việt Nam
      </p>
    </Card>
  );
}
