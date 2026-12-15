ALTER TYPE permission_code ADD VALUE 'AI_MANAGE';
ALTER TYPE permission_code ADD VALUE 'FORM_STATS_VIEW';
ALTER TYPE audit_event_type ADD VALUE 'AI_SETTINGS_CHANGED';
CREATE TABLE form_favorites (
 user_id uuid REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
 template_id uuid REFERENCES form_templates(id) ON DELETE CASCADE ON UPDATE CASCADE,
 PRIMARY KEY(user_id,template_id)
);
CREATE TABLE ai_policies (id integer PRIMARY KEY, settings jsonb NOT NULL, revision integer NOT NULL DEFAULT 1);
CREATE TABLE ai_usage_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES employee_assignments(id) ON UPDATE CASCADE,
 feature text NOT NULL, model text NOT NULL, status text NOT NULL,
 started timestamptz(6) NOT NULL DEFAULT now(),
 input integer, output integer, total integer, duration integer, cost double precision
);
CREATE INDEX ai_usage_logs_assignment_id_started_idx ON ai_usage_logs(assignment_id,started);
CREATE INDEX ai_usage_logs_started_idx ON ai_usage_logs(started);
