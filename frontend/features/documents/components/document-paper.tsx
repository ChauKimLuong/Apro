'use client';

import type { CSSProperties } from 'react';
import type { Field } from '@/features/forms/types';
import type { RequestItem } from '@/features/requests/types';
import { fmtDate } from '@/lib/format';
import { requestDocumentContext, requestApprovalRecords } from '../request-document';
import {
  formatDocumentValue,
  resolvePrintConfig,
  type DocumentContext,
  type PrintConfig,
} from '../types';
import './documents.css';
import { DocumentDecoration } from './document-decoration';
import { useDocumentEconomy } from './document-appearance';

import { requestStatusLabels } from '@/lib/format/labels';
const statusLabels: Readonly<Record<string, string>> = requestStatusLabels;

export function DocumentPaper({
  name,
  code,
  fields,
  values,
  request,
  context,
  printConfig,
  includeHistory = false,
}: {
  name: string;
  code: string;
  description?: string;
  fields: Field[];
  values: Record<string, unknown>;
  request?: RequestItem;
  context?: DocumentContext;
  printConfig?: Partial<PrintConfig>;
  includeHistory?: boolean;
}) {
  const config = resolvePrintConfig(printConfig ?? request?.template_snapshot.print_config);
  const info = context ?? (request ? requestDocumentContext(request) : {});
  const economy = useDocumentEconomy(config.economy);
  const approvals = requestApprovalRecords(request);
  const accent = { navy: '#163d56', terracotta: '#a95140', slate: '#465466' }[config.accent];
  return (
    <>
      <article
        className={`paper print-document document-paper document-${config.layout}${config.density === 'compact' ? ' document-compact' : ''}${economy ? ' document-economy' : ''}`}
        style={{ '--document-accent': accent } as CSSProperties}
        aria-label={name}
      >
        <header className={`document-letterhead document-decoration-${config.decoration}`}>
          <DocumentDecoration variant={config.decoration} />
          <div className="document-organization">
            {config.organization && <strong>{config.organization}</strong>}
            {config.contact && <p>{config.contact}</p>}
          </div>
          <div className="document-reference">
            <b>
              {code}
              {info.templateVersion ? ` · v${info.templateVersion}` : ''}
            </b>
            {info.code && <span>Số: {info.code}</span>}
          </div>
        </header>
        <header className="document-heading">
          <h2>{name || 'Biểu mẫu chưa đặt tên'}</h2>
          <div className="document-heading-meta">
            {info.date && <span>Ngày lập: {fmtDate(info.date)}</span>}
            <span className="document-status">
              {info.status ? (statusLabels[info.status] ?? info.status) : 'Mẫu biểu'}
            </span>
          </div>
        </header>
        {config.recipient && (
          <p className="document-recipient">
            <b>Kính gửi:</b> {config.recipient}
          </p>
        )}
        {(info.requester || info.unit || info.position) && (
          <dl className="document-person">
            {info.requester && (
              <div>
                <dt>Người lập</dt>
                <dd>{info.requester}</dd>
              </div>
            )}
            {info.unit && (
              <div>
                <dt>Đơn vị</dt>
                <dd>{info.unit}</dd>
              </div>
            )}
            {info.position && (
              <div>
                <dt>Chức danh</dt>
                <dd>{info.position}</dd>
              </div>
            )}
          </dl>
        )}
        {config.introduction && <p className="document-introduction">{config.introduction}</p>}
        <div className="document-fields">
          {fields.map((field) => {
            if (field.type === 'SECTION')
              return (
                <h3 className="document-section" key={field.key}>
                  {field.label}
                </h3>
              );
            if (field.type === 'TABLE') {
              const columns = field.columns ?? [];
              const rows = Array.isArray(values[field.key])
                ? (values[field.key] as Record<string, unknown>[])
                : [];
              const blankCount =
                config.layout === 'delivery' ? Math.max(0, 6 - rows.length) : rows.length ? 0 : 3;
              return (
                <section className="document-table-block" key={field.key} aria-label={field.label}>
                  <h3>{field.label}</h3>
                  <table className="document-table">
                    <colgroup>
                      <col style={{ width: '10mm' }} />
                      {columns.map((c) => (
                        <col key={c.key} style={c.width ? { width: `${c.width}mm` } : undefined} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">STT</th>
                        {columns.map((c) => (
                          <th scope="col" key={c.key}>
                            {c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, index) => (
                        <tr key={index}>
                          <td>{index + 1}</td>
                          {columns.map((c) => (
                            <td
                              key={c.key}
                              className={c.type === 'NUMBER' ? 'document-number' : undefined}
                            >
                              {formatDocumentValue(c.type, row?.[c.key]) || '\u00a0'}
                            </td>
                          ))}
                        </tr>
                      ))}
                      {Array.from({ length: blankCount }, (_, index) => (
                        <tr key={`blank-${index}`} aria-hidden="true">
                          <td>&nbsp;</td>
                          {columns.map((c) => (
                            <td key={c.key}>&nbsp;</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              );
            }
            return (
              <div
                className={`document-field ${field.full_width ? 'document-wide' : ''}`}
                key={field.key}
              >
                <b>{field.label}</b>
                <p className={field.type === 'TEXTAREA' ? 'document-long-value' : undefined}>
                  {formatDocumentValue(field.type, values[field.key]) || (
                    <span className="document-blank">&nbsp;</span>
                  )}
                </p>
              </div>
            );
          })}
        </div>
        <div className="document-closing">
          <section
            className="document-signatures"
            data-signature-count={config.signatures.length}
            style={{ gridTemplateColumns: `repeat(${config.signatures.length}, minmax(0, 1fr))` }}
            aria-label="Xác nhận trên chứng từ"
          >
            {config.signatures.map((role, index) => (
              <div key={index}>
                <b>{role}</b>
                <small>(Ký, ghi rõ họ tên)</small>
                <small>Ngày .../.../......</small>
                <div className="document-signature-space" />
              </div>
            ))}
          </section>
          {approvals.length > 0 && (
            <section className="document-online-approvals" aria-label="Kết quả xử lý trên hệ thống">
              <h3>Kết quả xử lý trên hệ thống</h3>
              {approvals.map((task) => (
                <p key={task.id}>
                  {task.name} · {task.step} · {statusLabels[task.status]} ·{' '}
                  {fmtDate(task.occurredAt, true)}
                </p>
              ))}
            </section>
          )}
          <footer className="document-footer">
            {config.footer && <p>{config.footer}</p>}
            <span>
              {info.code || code}
              {info.templateVersion ? ` · Mẫu v${info.templateVersion}` : ''}
            </span>
          </footer>
        </div>
      </article>
      {includeHistory && request && (
        <article
          className={`paper print-document document-paper document-history${economy ? ' document-economy' : ''}`}
        >
          <h2>Phụ lục · Lịch sử xử lý</h2>
          <p>
            {request.request_code || code} · {name}
          </p>
          <table className="document-table">
            <thead>
              <tr>
                <th>Vòng / Bước</th>
                <th>Người xử lý</th>
                <th>Kết quả</th>
                <th>Thời điểm / Ý kiến</th>
              </tr>
            </thead>
            <tbody>
              {(request.tasks ?? []).map((task) => (
                <tr key={task.id}>
                  <td>
                    {task.round} · {task.step_name}
                  </td>
                  <td>
                    {task.assignee_snapshot?.name}
                    <br />
                    {task.assignee_snapshot?.position}
                  </td>
                  <td>{statusLabels[task.status] ?? task.status}</td>
                  <td>
                    {fmtDate(task.decided_at, true)}
                    {task.comment && <p>{task.comment}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!request.tasks?.length && <p>Chưa có lịch sử xử lý.</p>}
        </article>
      )}
    </>
  );
}
