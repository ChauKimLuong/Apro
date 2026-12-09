export const fmtDate = (value?: string | null, time = false) =>
  value
    ? new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
      }).format(new Date(value))
    : '—';
export const money = (n: number) => new Intl.NumberFormat('vi-VN').format(n);
export const initials = (name: string) =>
  name
    .split(' ')
    .slice(-2)
    .map((s) => s[0])
    .join('');
