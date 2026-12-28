INSERT INTO "permissions" ("code", "name")
VALUES ('REQUEST_LOOKUP', 'Tra cứu hồ sơ yêu cầu')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("system_role_id", "permission_id")
SELECT r."id", p."id" FROM "system_roles" r CROSS JOIN "permissions" p
WHERE r."code" = 'SYSTEM_ADMIN' AND p."code" = 'REQUEST_LOOKUP'
ON CONFLICT DO NOTHING;
