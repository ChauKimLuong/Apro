'use client';

import { useState } from 'react';
import { TrendChart, type TrendBucket } from '@/features/dashboard/components/workload-chart';
import styles from '@/features/dashboard/components/dashboard.module.css';

type DailyUsage = {day: string; count: number};
const dateLabel = (iso: string) => iso.slice(5).split('-').reverse().join('/');

// The API already groups days in Vietnam time. Use UTC only for calendar arithmetic.
function aggregate(days: DailyUsage[], period: 'month' | 'week') {
  const groups = new Map<string, TrendBucket>();
  for (const {day, count} of days) {
    const monday = new Date(day + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const key = period === 'week' ? monday.toISOString().slice(0,10) : day.slice(0,7);
    const previous = groups.get(key);
    const label = previous?.label ?? (period === 'week' ? dateLabel(day) : 'T' + Number(day.slice(5)));
    const detail = period === 'week'
      ? label + ' – ' + dateLabel(day)
      : 'Tháng ' + Number(day.slice(5)) + '/' + day.slice(0,4);
    groups.set(key, {key, label, detail, count: (previous?.count ?? 0) + count});
  }
  return [...groups.values()];
}

export function TokenChart({timeline, input, output, calls}: {
  timeline: DailyUsage[];
  input: number;
  output: number;
  calls: number;
}) {
  const [period, setPeriod] = useState<'month' | 'week'>('week');
  const caption = timeline.length === 1 ? 'Hôm nay' : timeline.length + ' ngày qua';
  return (
    <div className={styles.tokenTrend}>
      <TrendChart
        title="Số token đã sử dụng"
        caption={caption}
        scope={caption + ' · Toàn công ty'}
        unit="token"
        totalLabel="TỔNG TOKEN"
        buckets={aggregate(timeline, period)}
        period={period}
        onPeriod={setPeriod}
      >
        <dl className={styles.metrics}>
          <div><dt>Token đầu vào</dt><dd>{input.toLocaleString('vi-VN')}</dd></div>
          <div><dt>Token đầu ra</dt><dd>{output.toLocaleString('vi-VN')}</dd></div>
        </dl>
        <span className={styles.metricScope}>{calls ? calls.toLocaleString('vi-VN') + ' lượt gọi mô hình' : 'Chưa có lượt gọi trong kỳ'}</span>
      </TrendChart>
    </div>
  );
}
