'use client';
import {useState} from 'react';
import {api} from '@/lib/api/client';
import { initials } from '@/lib/format';
import { statusLabels } from '@/lib/format/labels';
import {
  TbCircleCheckFilled as CheckCircle,
  TbClock as Clock,
  TbFileDescription as FileText,
  TbAlertCircle as WarningCircle,
  TbX as X,
} from 'react-icons/tb';
import { ReactNode, useEffect, useId, useRef } from 'react';
import { Pagination as PageNavigation } from './pagination';
import type { PaginationProps } from './pagination';
import './page-header.css';
export { Pagination as PageNavigation } from './pagination';
export type { PaginationProps } from './pagination';
export { Toast, resolveToastAppearance } from './toast';
export type { ToastProps, ToastTone } from './toast';
export function Badge({ status, label }: { status: string; label?: string }) {
  return (
    <span className={'badge ' + status.toLowerCase()}>
      <span className="status-dot" />
      {label ?? (statusLabels[status] || status)}
    </span>
  );
}
const photoReads = new Map<string,Promise<{url:string|null}>>();
function loadPhoto(id:string) {
 const pending=photoReads.get(id);
 if(pending)return pending;
 const request=api<{url:string|null}>('profile/photo/'+id).finally(()=>{
   if(photoReads.get(id)===request)photoReads.delete(id);
 });
 photoReads.set(id,request);
 return request;
}
export function Avatar({ name, id, small=false }: { name:string;id?:string; small?:boolean }){
 const [photo,set]=useState<{id:string;url:string|null}|null>(null);
 useEffect(()=>{
   if(!id)return;
   let sequence=0;
   const load=()=>{
     const version=++sequence;
     void loadPhoto(id).then(({url})=>{if(sequence===version)set({id,url})})
       .catch(()=>{if(sequence===version)set(null)});
   };
   load();
   window.addEventListener('apro-photo',load);
   return ()=>{sequence++;window.removeEventListener('apro-photo',load)};
 },[id]);
 return <span className={'avatar '+(small?'small':'')}>{photo&&photo.id===id&&photo.url?<img alt="" src={photo.url} onError={()=>set(null)}/>:initials(name)}</span>
}
export function Empty({
  title = 'Chưa có dữ liệu',
  description = 'Dữ liệu sẽ xuất hiện tại đây khi có hoạt động mới.',
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <FileText size={28} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function ErrorBox({ message }: { message?: string }) {
  return message ? (
    <div className="error-box" role="alert">
      <WarningCircle size={20} />
      <span>{message}</span>
    </div>
  ) : null;
}
export { DataLoading as Loading } from './loading-state';
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  hideTitle = false,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  hideTitle?: boolean;
}) {
  return (
    <div
      className={
        'page-heading' +
        (hideTitle ? ' page-heading-compact' : '') +
        (hideTitle && !actions ? ' page-heading-empty' : '')
      }
    >
      <div className={hideTitle ? 'page-heading-title-hidden' : undefined}>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="actions">{actions}</div>
    </div>
  );
}
export { Search } from './filter-controls';
export function Pagination(
  props:
    | PaginationProps
    | {
        page: number;
        total: number;
        pageSize: number;
        onChange: (n: number) => void;
      },
) {
  if ('totalPages' in props) return <PageNavigation {...props} />;
  const { page, total, pageSize, onChange } = props;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));
  return (
    <div className="pagination pagination-footer">
      <span>
        {total
          ? (currentPage - 1) * pageSize + 1 + '–' + Math.min(currentPage * pageSize, total)
          : 0}{' '}
        trên {total} kết quả
      </span>
      <PageNavigation totalPages={totalPages} currentPage={currentPage} onPageChange={onChange} />
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  headerActions,
  wide = false,
  className = '',
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  headerActions?: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
  useEffect(() => {
    ref.current?.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal${wide ? ' wide' : ''}${className ? ' ' + className : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <div className="modal-header-actions">
          {headerActions}
          <button type="button" className="icon-button" aria-label="Đóng" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
      </header>
      {children}
    </dialog>
  );
}
export function Stat({
  label,
  value,
  note,
  icon,
  tone = 'blue',
}: {
  label: string;
  value: ReactNode;
  note: string;
  icon: ReactNode;
  tone?: string;
}) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className={'stat-icon ' + tone}>{icon}</span>
      </div>
      <strong>{value}</strong>
      <p>{note}</p>
    </article>
  );
}
export function Step({
  title,
  description,
  done,
  active,
}: {
  title: string;
  description?: string;
  done?: boolean;
  active?: boolean;
}) {
  return (
    <div className={'flow-step ' + (done ? 'done' : active ? 'active' : '')}>
      <span>{done ? <CheckCircle size={23} /> : <Clock size={22} />}</span>
      <div>
        <b>{title}</b>
        {description && <p>{description}</p>}
      </div>
    </div>
  );
}
