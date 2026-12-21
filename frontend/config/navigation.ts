'use client';

import {
  TbChartBar,
  TbSparkles,
  TbBuildings as Buildings,
  TbInbox as CheckSquare,
  TbStopwatch as Timer,
  TbHistory as History,
  TbFiles as Files,
  TbFilePlus as FileText,
  TbSitemap as GitBranch,
  TbPlus as Plus,
  TbShieldCheck as ShieldCheck,
  TbLayoutDashboard as SquaresFour,
  TbStack as Stack,
  TbUsers as Users,
  TbUserCheck as Delegate,
} from 'react-icons/tb';

export const navigation = [
  {
    title: 'KHÔNG GIAN LÀM VIỆC',
    breadcrumb: 'Không gian làm việc',
    items: [
      { path: '/dashboard', label: 'Tổng quan', icon: SquaresFour },
      { path: '/requests', label: 'Yêu cầu của tôi', icon: Files },
      { path: '/inbox', label: 'Hộp phê duyệt', icon: CheckSquare, permission: 'INBOX_VIEW' },
      {
        path: '/delegations',
        label: 'Ủy quyền phê duyệt',
        icon: Delegate,
        permission: 'TASK_DELEGATE',
      },
      {
        path: '/metrics',
        label: 'Thời hạn & điểm chậm',
        icon: Timer,
        permission: 'METRICS_VIEW',
      },
      { path: '/forms', label: 'Thư viện biểu mẫu', icon: Stack, permission: 'FORM_VIEW' },
    ],
  },
  {
    title: 'TẠO MỚI',
    breadcrumb: 'Tạo mới',
    items: [
      { path: '/requests/new', label: 'Tạo yêu cầu', icon: Plus, permission: 'REQUEST_CREATE' },
      { path: '/forms/new', label: 'Tạo mẫu đơn mới', icon: FileText, permission: 'FORM_CREATE' },
    ],
  },
  {
    title: 'QUẢN TRỊ',
    breadcrumb: 'Quản trị',
    items: [
      {
        path: '/workflows',
        label: 'Quy trình phê duyệt',
        icon: GitBranch,
        permission: 'WORKFLOW_VIEW',
      },
      {
        path: '/organization',
        label: 'Cơ cấu tổ chức',
        icon: Buildings,
        permission: 'ORGANIZATION_VIEW',
      },
      { path: '/people', label: 'Nhân sự & phân công', icon: Users, permission: 'USER_VIEW' },
      { path: '/roles', label: 'Vai trò & quyền', icon: ShieldCheck, permission: 'ROLE_ASSIGN' },
      {
        path: '/ai-admin',
        label: 'Quản lý AI',
        permission: 'AI_MANAGE',
        icon: TbSparkles,
      },
      {
        path: '/form-stats',
        label: 'Thống kê biểu mẫu',
        permission: 'FORM_STATS_VIEW',
        icon: TbChartBar,
      },
      {
        path: '/audit',
        label: 'Nhật ký hoạt động',
        icon: History,
        permission: 'AUDIT_LOG_VIEW',
      },
    ],
  },
];
