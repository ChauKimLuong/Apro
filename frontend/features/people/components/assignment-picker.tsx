'use client';
import { useState, useId } from 'react';
import { normalizeSearchText } from '@/lib/format/search-text';

type Choice = {
  id: string;
  full_name?: string;
  employeeCode?: string;
  email?: string;
  position_name?: string;
  unit_name?: string;
  isPrimary?: boolean;
};

export function AssignmentPicker({ items, label, value, onChange, required=false, placeholder='Chọn phân công' }: {
  items: Choice[]; label:string; value:string; onChange:(value:string)=>void;
  required?:boolean; placeholder?:string;
}) {
  const id=useId();
  const [query, setQuery] = useState('');
  const term = normalizeSearchText(query.trim());
  const chosen = items.find(item => item.id === value);
  const matches = items.filter(item => normalizeSearchText(
    [item.employeeCode,item.full_name,item.email,item.position_name,item.unit_name].join(' ')
  ).includes(term));
  const description = (item:Choice) => [item.position_name,item.unit_name,
    item.isPrimary == null ? '' : item.isPrimary ? 'Chính' : 'Kiêm nhiệm'].filter(Boolean).join(' · ');
  return <div className="assignment-picker">
    <label className="field-label" htmlFor={id}>{label}</label>
    <input type="search" aria-label={'Tìm ' + label} placeholder={items.some(item=>item.email) ? 'Mã nhân viên, tên, email…' : 'Mã nhân viên, tên, đơn vị…'}
      value={query} onChange={event=>setQuery(event.target.value)} />
      <select id={id} required={required} value={value} onChange={event=>{onChange(event.target.value); setQuery('');}}>
        <option value="">{placeholder}</option>
        {chosen && !matches.includes(chosen) && <option hidden value={value}>{chosen.employeeCode} · {chosen.full_name}</option>}
        {matches.map(item=><option key={item.id} value={item.id}>{item.employeeCode} · {item.full_name} · {description(item)}</option>)}
      </select>
    {term && <small role="status">{matches.length} phân công phù hợp</small>}
    {chosen && <small className="helper">{chosen.full_name} · {description(chosen)}</small>}
  </div>;
}
