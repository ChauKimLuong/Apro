'use client';

import { useRef } from 'react';
import type { ComponentPropsWithoutRef } from 'react';
import type { IconType } from 'react-icons';
import { TbChevronDown, TbFilter, TbSearch, TbX } from 'react-icons/tb';
import './filter-controls.css';

type ControlSize = 'compact' | 'default' | 'large';

export function Search({
  value,
  onChange,
  placeholder = 'Tìm kiếm…',
  label = placeholder,
  size = 'default',
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  size?: ControlSize;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className={`search filter-search ${className}`} data-size={size}>
      <TbSearch size={19} aria-hidden="true" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          className="icon-button filter-search-clear"
          aria-label="Xóa từ khóa tìm kiếm"
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
        >
          <TbX size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function FilterSelect({
  label,
  icon: Icon = TbFilter,
  size = 'default',
  className = '',
  children,
  ...props
}: Omit<ComponentPropsWithoutRef<'select'>, 'size'> & {
  label: string;
  icon?: IconType;
  size?: ControlSize;
}) {
  return (
    <div className={`filter-select ${className}`} data-size={size}>
      <Icon size={17} className="filter-select-leading" aria-hidden="true" />
      <select {...props} aria-label={label}>
        {children}
      </select>
      <TbChevronDown size={16} className="filter-select-trailing" aria-hidden="true" />
    </div>
  );
}
