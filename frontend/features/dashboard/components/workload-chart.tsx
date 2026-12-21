'use client';

import { useState } from 'react';
import { TrendChart } from './trend-chart';
import styles from './dashboard.module.css';

type Activity = {
  byMonth: { month: string; count: number }[];
  byWeek?: { week: string; count: number }[];
  approvalRate: number;
  averageHours: number;
  completedSamples?:number;
};
const number = (value: number) => new Intl.NumberFormat('vi-VN').format(value);
const shortDate = (date: Date) =>
  new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(
    date,
  );

export function WorkloadChart({ activity }: { activity: Activity }) {
  const [period, setPeriod] = useState<'month' | 'week'>('month');
  const buckets =
    period === 'month'
      ? activity.byMonth.map(({ month, count }) => ({
          key: month,
          count,
          label: `T${Number(month.slice(5))}`,
          detail: `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`,
        }))
      : (activity.byWeek ?? []).map(({ week, count }) => {
          const start = new Date(week + 'T00:00:00Z');
          const end = new Date(start.getTime() + 6 * 86_400_000);
          return {
            key: week,
            count,
            label: shortDate(start),
            detail: `${shortDate(start)} – ${shortDate(end)} (${start.getUTCFullYear()})`,
          };
        });
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);

  return (
    <TrendChart
      title="Dòng chảy yêu cầu"
      caption={<>Yêu cầu được gửi · 6 {period === 'week' ? 'tuần gần nhất · Tuần bắt đầu thứ Hai' : 'tháng gần nhất'}</>}
      buckets={buckets}
      unit="yêu cầu"
      emptyText={`Chưa có dữ liệu theo ${period === 'week' ? 'tuần' : 'tháng'}.`}
      controls={
        <div className={styles.segmented} role="group" aria-label="Khoảng thời gian">
          <button type="button" aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>Tuần</button>
          <button type="button" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>Tháng</button>
        </div>
      }
      summary={
        <>
          <span className={styles.eyebrow}>YÊU CẦU ĐƯỢC GỬI</span>
          <strong className={styles.chartTotal} aria-live="polite">
            {number(total)}
          </strong>
          <span className={styles.chartScope}>
            Trong 6 {period === 'week' ? 'tuần' : 'tháng'} gần nhất · Phạm vi truy cập của bạn
          </span>
          <dl className={styles.metrics}>
            <div>
              <dt>Tỷ lệ chấp thuận</dt>
              <dd>{activity.completedSamples===0?'—':activity.approvalRate+'%'}</dd>
            </div>
            <div>
              <dt>Xử lý trung bình</dt>
              <dd>
                {activity.completedSamples===0 ? '—' : activity.averageHours<1
                  ? (activity.averageHours<1/60 ? 'Dưới 1 phút' : number(Math.round(activity.averageHours*60))+' phút')
                  : number(Math.round(activity.averageHours*10)/10)+' giờ'}
              </dd>
            </div>
          </dl>
          <span className={styles.metricScope}>Từ lần gửi gần nhất đến khi duyệt hoặc từ chối · {activity.completedSamples??0} đơn của tôi</span>
        </>
      }
    />
  );
}
