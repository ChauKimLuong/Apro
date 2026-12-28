import { api } from '@/lib/api/client';

type Entry = { id: string; name: string; type: string; status: string; organizationalUnitId?: string | null; parentId?: string | null };
export type Chart = Entry & { members: { employeeId: string; employeeCode: string; fullName: string; assignments: { id: string; isPrimary: boolean; position: { name: string;type:string } }[] }[]; children: Chart[] };

export async function loadOrganization(_path: string, signal?: AbortSignal) {
  const read = <T>(kind: string) => api<{ data: T[] }>('organization/' + kind, 'GET', undefined, { signal });
  const [units, positions, chart] = await Promise.all([read<Entry>('units'), read<Entry>('positions'), read<Chart>('chart')]);
  return { units: units.data.map((item) => ({ ...item, parent_id: item.parentId })), positions: positions.data, chart: chart.data };
}

export async function saveOrganizationEntry(input: { kind: string; id?: string; name: string; type: string; organizationalUnitId?: string | null; parentId?: string; status: string; originalStatus?: string }) {
  const { kind, id, name, type, parentId, status } = input;
  const path = 'organization/' + kind + (id ? '/' + id : '');
  await api(path, id ? 'PATCH' : 'POST', { name, type, ...(kind === 'units' ? { parentId: parentId || null } : { organizationalUnitId: input.organizationalUnitId || null }) });
  if (id && status !== input.originalStatus) await api(path + '/status', 'PATCH', { status });
}
