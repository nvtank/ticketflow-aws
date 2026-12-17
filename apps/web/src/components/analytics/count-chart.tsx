'use client';

import { useState } from 'react';
import { ChartPie, ChartBar } from 'lucide-react';
import { PieChart, Pie, Tooltip } from 'recharts';
import styles from './charts.module.css';
import { Card } from '@/components/ui/card';

const number = new Intl.NumberFormat('vi-VN');

export function CountChart({
  title,
  data,
  labels = {},
  initialView = 'bars',
}: {
  title: string;
  data: { key: string; count: number }[];
  labels?: Record<string, string>;
  initialView?: 'pie' | 'bars';
}) {
  const [view, setView] = useState(initialView);
  const rows = [...data].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  const peak = rows[0]?.count ?? 0;
  const total = rows.reduce((sum, row) => sum + row.count, 0);

  const colors = ['#f45125', '#1d3935', '#5554d5', '#e3a025', '#117c78', '#ad4b8e', '#6a6057'];
  const slices = rows.map(({ key, count }, index) => ({
    name: labels[key] ?? key,
    count,
    fill: colors[index % colors.length],
  }));

  return (
    <Card className={styles.plot}>
      <div className={styles.head}>
        <h2>{title}</h2>
        <div className={styles.switch} role="group" aria-label={'Kiểu biểu đồ · ' + title}>
          <button
            type="button"
            title="Biểu đồ tròn"
            aria-label="Biểu đồ tròn"
            aria-pressed={view === 'pie'}
            onClick={() => setView('pie')}
          >
            <ChartPie size={17} />
          </button>
          <button
            type="button"
            title="Biểu đồ thanh"
            aria-label="Biểu đồ thanh"
            aria-pressed={view === 'bars'}
            onClick={() => setView('bars')}
          >
            <ChartBar size={17} />
          </button>
        </div>
      </div>
      {peak && view === 'pie' ? (
        <div className={styles.piePanel}>
          <div className={styles.ring}>
            <PieChart responsive style={{ width: '100%', height: '100%' }} accessibilityLayer>
              <Pie
                data={slices.filter((s) => s.count > 0)}
                dataKey="count"
                nameKey="name"
                innerRadius="68%"
                outerRadius="98%"
                stroke="none"
                startAngle={90}
                endAngle={-270}
                isAnimationActive={false}
              />
              <Tooltip
                wrapperStyle={{ zIndex: 1 }}
                isAnimationActive={false}
                contentStyle={{ background: 'var(--paper)', borderRadius: 10, fontSize: 13 }}
              />
            </PieChart>
            <div className={styles.center}>
              <strong>{number.format(total)}</strong>
              <span>Tổng</span>
            </div>
          </div>
          <ul className={styles.legend}>
            {slices.map(({ name, count, fill }) => (
              <li key={name}>
                <i style={{ background: fill }} />
                <span>{name}</span>
                <strong>
                  {number.format(count)}
                  <small>
                    {(count / total).toLocaleString('vi-VN', {
                      style: 'percent',
                      maximumFractionDigits: 2,
                    })}
                  </small>
                </strong>
              </li>
            ))}
          </ul>
        </div>
      ) : peak ? (
        <ul className="mt-6 space-y-3.5">
          {rows.map(({ key, count }, index) => (
            <li key={key}>
              <div className="mb-1.5 flex justify-between gap-3 text-sm">
                <span>{labels[key] ?? key}</span>
                <span className="shrink-0 font-mono font-bold">{number.format(count)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-paper-2" aria-hidden="true">
                <div
                  className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                  style={{
                    width: (count / peak) * 100 + '%',
                    background: index === 0 ? 'var(--accent)' : 'var(--ink)',
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Chưa có dữ liệu cho chỉ số này.
        </p>
      )}
      {view === 'bars' && total > 0 && (
        <p className={styles.note}>Tổng cộng {number.format(total)}</p>
      )}
    </Card>
  );
}

export const eventLabels = {
  DRAFT: 'Bản nháp',
  PENDING_APPROVAL: 'Chờ duyệt',
  PUBLISHED: 'Đã công bố',
  REJECTED: 'Bị từ chối',
  CANCELLED: 'Đã hủy',
  COMPLETED: 'Đã kết thúc',
  POSTPONED: 'Hoãn',
};
