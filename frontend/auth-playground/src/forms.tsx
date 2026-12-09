import {
  useId,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import type { AuthError, Payload, ProvisioningOption } from './api';

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
};

export function Field({ label, error, hint, type, ...props }: FieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = type === 'password';

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <input
          id={id}
          required
          {...props}
          type={password && visible ? 'text' : type}
          className={password ? 'password-input' : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? id + '-detail' : undefined}
        />
        {password && (
          <button
            className="visibility"
            type="button"
            aria-label={(visible ? 'Ẩn ' : 'Hiện ') + label.toLowerCase()}
            onClick={() => setVisible(!visible)}
          >
            {visible ? 'Ẩn' : 'Hiện'}
          </button>
        )}
      </div>
      {(error || hint) && (
        <p id={id + '-detail'} className={error ? 'field-error' : 'field-hint'}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function OptionField({
  label,
  name,
  options,
  error,
  required = true,
  emptyLabel = 'Chọn ' + label.toLowerCase(),
  defaultValue = '',
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: ProvisioningOption[];
  error?: string;
  required?: boolean;
  emptyLabel?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
}) {
  const id = useId();

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        name={name}
        required={required}
        defaultValue={value === undefined ? defaultValue : undefined}
        value={value}
        onChange={
          onChange ? (event) => onChange(event.target.value) : undefined
        }
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + '-error' : undefined}
      >
        <option value="" disabled={required}>
          {emptyLabel}
        </option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
      {error && (
        <div className="field-error" id={id + '-error'}>
          {error}
        </div>
      )}
    </div>
  );
}

export function Feedback({
  error,
  message,
}: {
  error?: AuthError;
  message?: string;
}) {
  return error ? (
    <p className="notice notice-error" role="alert">
      {error.message}
    </p>
  ) : message ? (
    <p className="notice notice-success" role="status">
      {message}
    </p>
  ) : null;
}

export function Form({
  children,
  error,
  busy,
  label,
  onSubmit,
}: {
  children: ReactNode;
  error?: AuthError;
  busy: boolean;
  label: string;
  onSubmit: (payload: Payload) => void | Promise<void>;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const payload = Object.fromEntries(
      [...new FormData(event.currentTarget)].map(([name, value]) => [
        name,
        String(value),
      ]),
    );
    void onSubmit(payload);
  }

  return (
    <form className="form" onSubmit={submit} aria-busy={busy}>
      <Feedback error={error} />
      {children}
      <button className="primary" disabled={busy} type="submit">
        {busy ? 'Đang xử lý…' : label}
      </button>
    </form>
  );
}
