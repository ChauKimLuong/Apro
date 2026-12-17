export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  message: string;
  due_at?: string | null;
  created_at: string;
  read_at: string | null;
  request_id: string | null;
  approval_task_id?: string | null;
  form_template_id?: string | null;
};
