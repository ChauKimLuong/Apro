import { api } from '@/lib/api/client';
import type { Session } from './types';
export const getSession = () => api<Session>('auth/me');
export const login = (email: string, password: string) =>
  api<Session>('auth/login', 'POST', { email, password });
export const requestPasswordReset = (email: string) =>
  api<{ message: string }>('auth/forgot-password', 'POST', { email });
export const resetPassword = (email: string, otp: string, newPassword: string) =>
  api<{ message: string }>('auth/reset-password', 'POST', { email, otp, newPassword });
