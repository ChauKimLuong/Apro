BEGIN;
ALTER TABLE form_template_revisions ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN print_config jsonb;
ALTER TABLE form_fields ADD COLUMN full_width boolean;
ALTER TABLE users ADD COLUMN employee_code text;

CREATE FUNCTION employee_code_base(employee_name text, joined_at timestamptz)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT to_char(joined_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYMMDD') ||
    coalesce(string_agg(left(word, 1), '' ORDER BY ord), 'NV')
  FROM regexp_split_to_table(
    regexp_replace(translate(normalize(employee_name, NFD), 'đĐ', 'DD'), U&'[\0300-\036F]', '', 'g'),
    '[^a-zA-Z]+'
  ) WITH ORDINALITY AS parts(word, ord) WHERE word <> ''
$$;

WITH joined AS (
  SELECT u.id, u.full_name, coalesce(min(a.started_at), now()) AS since
  FROM users u LEFT JOIN employee_assignments a ON a.user_id = u.id GROUP BY u.id
), bases AS (
  SELECT id, since, upper(employee_code_base(full_name, since)) AS base FROM joined
), numbered AS (
  SELECT id, base, row_number() OVER (PARTITION BY base ORDER BY since, id) AS n FROM bases
)
UPDATE users u SET employee_code = base || CASE WHEN n = 1 THEN '' ELSE n::text END
FROM numbered WHERE numbered.id = u.id;

ALTER TABLE users ALTER COLUMN employee_code SET NOT NULL;
CREATE UNIQUE INDEX ux_users_employee_code ON users(employee_code);

-- All provisioning paths (including seeds) get a stable code at insert time.
CREATE FUNCTION assign_employee_code() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  base text := upper(employee_code_base(NEW.full_name, now()));
  n int := 1;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(base));
  NEW.employee_code := base;
  WHILE EXISTS (SELECT 1 FROM users WHERE employee_code = NEW.employee_code) LOOP
    n := n + 1;
    NEW.employee_code := base || n::text;
  END LOOP;
  RETURN NEW;
END
$$;
CREATE TRIGGER assign_employee_code BEFORE INSERT ON users
FOR EACH ROW EXECUTE FUNCTION assign_employee_code();
COMMIT;
