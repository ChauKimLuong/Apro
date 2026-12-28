import type { Actor } from '@/features/auth/types';
import type { Field } from '@/features/forms/types';
import type { FormData } from './types';

type LabeledField = { key: string; label: string };
type ProfileKey = 'fullName' | 'employeeCode' | 'unitName' | 'positionName';

// Match complete labels only. A proposed position, destination unit or recipient is business data.
function normalized(label: string) {
  return label.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replaceAll('đ', 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function profileKey(field: LabeledField): ProfileKey | undefined {
  const key = field.key;
  const raw = normalized(field.label);
  const label = raw.replace(/ (cua )?(nguoi (de nghi|yeu cau|gui|lap|lap don|lam don|nop don)|ban than)$/, '');
  if (key === 'requester_name' || /^(ho (va )?ten( nhan vien| day du)?|nguoi de nghi|nguoi lap don|ten nhan vien)$/.test(label)) return 'fullName';
  if (key === 'employee_code' || key === 'employeeCode' || key === 'requester_employee_code' ||
    /^(ma (so )?(nhan vien|nv)( msnv)?|msnv|ma nhan su)$/.test(label)) return 'employeeCode';
  if (key === 'requester_position' || /^chuc (danh|vu)( chuc (danh|vu))?( hien tai| hien nay| nhan vien)?$/.test(label)) return 'positionName';
  if (key === 'requester_unit' || /^(don vi cong tac|bo phan|phong ban|bo phan phong ban|phong ban bo phan|phong ban don vi|don vi phong ban)( hien tai| cong tac| lam viec)?$/.test(label) ||
    (label === 'don vi' && label !== raw)) return 'unitName';
}

export function requesterFields(fields: readonly LabeledField[]) {
  const result = new Map<string, ProfileKey>();
  const plainUnits: string[] = [];
  for (const field of fields) {
    const source = profileKey(field);
    if (source) result.set(field.key, source);
    else if (normalized(field.label) === 'don vi') plainUnits.push(field.key);
  }
  // "Đơn vị" by itself may mean unit of measure.
  const sources = new Set(result.values());
  if (plainUnits.length === 1 && sources.has('fullName') && !sources.has('unitName')) {
    result.set(plainUnits[0], 'unitName');
  }
  return result;
}

type Profile = Pick<Actor, ProfileKey>;

// Older published templates may still require these keys in the submitted values.
export function withRequesterDetails(fields: Field[], values: FormData, actor: Actor): FormData {
  const result = { ...values };
  const sources = requesterFields(fields.filter((f) => f.type === 'TEXT'));
  for (const field of fields) {
    if (field.type !== 'TEXT') continue;
    const source = sources.get(field.key);
    if (source && actor[source]?.trim()) result[field.key] = actor[source]!;
    else if (field.key === 'requester_email' || /^email (cong viec|nhan vien|nguoi de nghi)$/.test(normalized(field.label))) {
      const current = values[field.key];
      if (actor.email && (current == null || (typeof current === 'string' && !current.trim())))
        result[field.key] = actor.email;
    }
  }
  return result;
}

// Keep fields with no profile value editable, and preserve different values on historical documents.
export function withoutRepeatedRequesterFields(
  fields: Field[], values: Record<string, unknown>, profile?: Profile,
) {
  if (!profile) return fields;
  const sources = requesterFields(fields.filter((f) => f.type === 'TEXT'));
  return fields.filter((field) => {
    const source = sources.get(field.key);
    return !source || !profile[source]?.trim() || values[field.key] !== profile[source];
  });
}
