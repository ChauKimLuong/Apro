'use client';

import { useId, useState, type ReactNode } from 'react';
import { TbChartBar, TbChartLine } from 'react-icons/tb';
import styles from './dashboard.module.css';

export type TrendBucket = {
  key: string;
  label: string;
  detail: string;
  count: number;
};

const number = new Intl.NumberFormat('vi-VN').format;
const compactNumber = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format;

export function TrendChart({
  title,
  caption,
  buckets,
  unit,
  controls,
  summary,
  emptyText = 'Chưa có dữ liệu',
}: {
  title: string;
  caption: ReactNode;
  buckets: TrendBucket[];
  unit: string;
  controls?: ReactNode;
  summary: ReactNode;
  emptyText?: string;
}) {
  const [mode, setMode] = useState<'line' | 'bar'>('line');
  const titleId = useId();
  return (
    <section className={styles.rhythm} aria-labelledby={titleId}>
      <div className={styles.chartHeading}>
        <div>
          <h2 id={titleId}>{title}</h2>
          <div className={styles.chartCaption}>
            <span className={styles.legendDot} aria-hidden="true" />
            {caption}
          </div>
        </div>
        <div className={styles.chartControls}>
          <div className={styles.segmented} role="group" aria-label="Loại biểu đồ">
            <button type="button" aria-pressed={mode === 'line'} onClick={() => setMode('line')}>
              <TbChartLine size={17} aria-hidden="true" /> Đường
            </button>
            <button type="button" aria-pressed={mode === 'bar'} onClick={() => setMode('bar')}>
              <TbChartBar size={17} aria-hidden="true" /> Cột
            </button>
          </div>
          {controls}
        </div>
      </div>
      <div className={styles.chartLayout}>
        <TrendPlot key={buckets.map(({ key }) => key).join(',')} buckets={buckets} unit={unit} mode={mode} emptyText={emptyText} />
        <div className={styles.chartFacts}>{summary}</div>
      </div>
    </section>
  );
}

export function TrendPlot({ buckets, unit, mode, emptyText = 'Chưa có dữ liệu' }: {
  buckets: TrendBucket[];
  unit: string;
  mode: 'line' | 'bar';
  emptyText?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const gradient = useId().replaceAll(':', '');
  const step = Math.max(1, Math.ceil(Math.max(1, ...buckets.map((b) => b.count)) / 4));
  const ceiling = step * 4;
  const labelStep = Math.max(1, Math.ceil(buckets.length / 6));
  const points = buckets.map((bucket, index) => ({
    x: ((index + 0.5) / buckets.length) * 600,
    y: 240 - (bucket.count / ceiling) * 240,
  }));
  const line = points
    .map((point, index) => {
      if (!index) return `M ${point.x} ${point.y}`;
      const previous = points[index - 1];
      const mid = (previous.x + point.x) / 2;
      return `C ${mid} ${previous.y}, ${mid} ${point.y}, ${point.x} ${point.y}`;
    })
    .join(' ');
  const area = points.length ? `${line} L ${points.at(-1)!.x} 240 L ${points[0].x} 240 Z` : '';

  const formatTick = ceiling >= 1000 ? compactNumber : number;

  return (
    <div className={styles.plot}>
      <div className={`${styles.chartGrid} ${ceiling >= 1000 ? styles.compactScale : ''}`} aria-hidden="true">
        {[4, 3, 2, 1, 0].map((tick) => (
          <div key={tick}>
            <span>{formatTick(tick * step)}</span>
            <i />
          </div>
        ))}
      </div>
      <div className={styles.interactivePlot}>
        <svg
          className={styles.chartSvg}
          viewBox="0 0 600 240"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${gradient}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity=".22" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity=".025" />
            </linearGradient>
            <linearGradient id={`${gradient}-bar`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity=".38" />
            </linearGradient>
          </defs>
          {mode === 'line' ? (
            <>
              <path d={area} fill={`url(#${gradient}-area)`} />
              <path
                d={line}
                fill="none"
                stroke="var(--primary)"
                strokeWidth="3"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              {points.map((point, index) => (
                (points.length <= 18 || active === index || index === points.length - 1) && (
                  <g key={buckets[index].key}>
                    {(active === index || index === points.length - 1) && (
                      <ellipse
                        cx={point.x}
                        cy={point.y}
                        rx="10"
                        ry="10"
                        fill="var(--primary)"
                        opacity=".12"
                      />
                    )}
                    <ellipse
                      cx={point.x}
                      cy={point.y}
                      rx={active === index ? 5 : 4}
                      ry={active === index ? 5 : 4}
                      fill="var(--cloud-panel)"
                      stroke="var(--primary)"
                      strokeWidth="2.5"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                )
              ))}
            </>
          ) : (
            points.map((point, index) => {
              const width = Math.min(58, (600 / points.length) * 0.62);
              return (
                <rect
                  key={buckets[index].key}
                  x={point.x - width / 2}
                  y={point.y}
                  width={width}
                  height={240 - point.y}
                  rx="8"
                  fill={`url(#${gradient}-bar)`}
                  opacity={active === null || active === index ? 1 : 0.55}
                />
              );
            })
          )}
          {active !== null && points[active] && (
            <line
              x1={points[active].x}
              y1="0"
              x2={points[active].x}
              y2="240"
              stroke="var(--primary)"
              strokeOpacity=".24"
              strokeDasharray="4 5"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        <div
          className={styles.plotTargets}
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, buckets.length)}, minmax(0, 1fr))`,
          }}
        >
          {buckets.map((bucket, index) => (
            <button
              type="button"
              key={bucket.key}
              className={styles.plotTarget}
              aria-label={`${bucket.detail}: ${number(bucket.count)} ${unit}`}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(index)}
            >
              {buckets.length <= 6 && (
                <span
                  className={styles.pointValue}
                  style={{ bottom: `calc(${(bucket.count / ceiling) * 100}% + 12px)` }}
                >
                  {formatTick(bucket.count)}
                </span>
              )}
              {(buckets.length <= 6 || index === 0 || index === buckets.length - 1 ||
                (index % labelStep === 0 && index + labelStep < buckets.length)) && (
                <span className={styles.axisLabel}>{bucket.label}</span>
              )}
            </button>
          ))}
        </div>
        {active !== null && buckets[active] && (
          <div
            className={styles.chartTooltip}
            role="status"
            style={{
              left: `${Math.max(25, Math.min(75, ((active + 0.5) / buckets.length) * 100))}%`,
            }}
          >
            <span>{buckets[active].detail}</span>
            <strong>{number(buckets[active].count)} {unit}</strong>
          </div>
        )}
        {buckets.length === 0 && (
          <p className={styles.chartEmpty}>
            {emptyText}
          </p>
        )}
      </div>
    </div>
  );
}
