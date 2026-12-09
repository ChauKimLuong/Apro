import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { Pool } from 'pg';

function database() {
  if (!globalThis.aproPreviewPool) {
    const connectionString = process.env.APRO_PREVIEW_DATABASE_URL ||
      parseEnv(readFileSync(resolve(process.cwd(), '../../backend/.env'), 'utf8')).DATABASE_URL;
    const url = new URL(connectionString);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
      throw new Error('Apro preview requires a local database.');
    }
    globalThis.aproPreviewPool = new Pool({ connectionString, max: 3 });
  }
  return globalThis.aproPreviewPool;
}

// Presentation context only. Apro authorizes every actual business operation.
export async function getRoleContext(userId, assignmentId) {
  const { rows } = await database().query("SELECT sr.code AS role, sr.name AS role_name, ra.scope_type::text AS scope, p.code::text AS permission\nFROM role_assignments ra\nJOIN employee_assignments ea ON ea.id = ra.employee_assignment_id\nJOIN users u ON u.id = ea.user_id AND u.status = 'ACTIVE'\nJOIN positions pos ON pos.id = ea.position_id AND pos.status = 'ACTIVE'\nJOIN organizational_units org ON org.id = ea.organizational_unit_id AND org.status = 'ACTIVE'\nJOIN system_roles sr ON sr.id = ra.system_role_id AND sr.is_active\nLEFT JOIN role_permissions rp ON rp.system_role_id = sr.id\nLEFT JOIN permissions p ON p.id = rp.permission_id\nWHERE ea.user_id = $1 AND ea.id = $2 AND ea.started_at <= NOW()\nAND (ea.ended_at IS NULL OR ea.ended_at > NOW())\nAND ra.revoked_at IS NULL AND ra.valid_from <= NOW()\nAND (ra.valid_until IS NULL OR ra.valid_until > NOW())", [userId, assignmentId]);
  const permissions = {};
  for (const { scope, permission } of rows) {
    if (!permission) continue;
    const mapped = scope === 'GLOBAL' ? 'ORGANIZATION' : scope;
    const scopes = permissions[permission] ?? (permissions[permission] = []);
    if (!scopes.includes(mapped)) scopes.push(mapped);
  }
  // Apro's catalog access and draft ownership are based on an active assignment.
  for (const permission of ['FORM_VIEW', 'FORM_CREATE', 'FORM_UPDATE']) {
    permissions[permission] ??= ['ORGANIZATIONAL_UNIT'];
  }
  if (permissions.AUDIT_LOG_VIEW) permissions.AUDIT_VIEW = permissions.AUDIT_LOG_VIEW;
  const roleNames = Object.fromEntries(rows.map(({ role, role_name }) => [role, role_name]));
  return { roles: Object.keys(roleNames), roleNames, permissions };
}
