'use client';

import {
  TbBuildings as Buildings,
  TbInbox as CheckSquare,
  TbHistory as History,
  TbFiles as Files,
  TbFilePlus as FileText,
  TbSitemap as GitBranch,
  TbPlus as Plus,
  TbShieldCheck as ShieldCheck,
  TbLayoutDashboard as SquaresFour,
  TbStack as Stack,
  TbUsers as Users,
  TbUser as User,
  TbPhoto as Preview,
} from 'react-icons/tb';

export const navigation = [
  {
    title: 'KHÔNG GIAN LÀM VIỆC',
    items: [
      { path: '/dashboard', label: 'Tổng quan', icon: SquaresFour },
      { path: '/profile', label: 'Thông tin cá nhân', icon: User },
      { path: '/requests', label: 'Đơn của tôi', icon: Files },
      { path: '/inbox', label: 'Hộp duyệt', icon: CheckSquare, permission: 'REQUEST_APPROVE' },
      { path: '/forms', label: 'Thư viện biểu mẫu', icon: Stack, permission: 'FORM_VIEW' },
    ],
  },
  {
    title: 'TẠO MỚI',
    items: [
      { path: '/requests/new', label: 'Tạo đơn', icon: Plus, permission: 'REQUEST_CREATE' },
      { path: '/forms/new', label: 'Tạo mẫu biểu', icon: FileText, permission: 'FORM_CREATE' },
    ],
  },
  {
    title: 'QUẢN TRỊ',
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
        path: '/audit',
        label: 'Nhật ký hoạt động',
        icon: History,
        permission: 'AUDIT_VIEW',
      },
    ],
  },
  {
    title: 'THAM CHIẾU',
    items: [{ path: '/ui-preview', label: 'Giao diện tham chiếu', icon: Preview }],
  },
];
