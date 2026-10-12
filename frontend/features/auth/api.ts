import { api } from '@/lib/api/client';
import type { Session } from './types';
export const getSession = () => api<Session>('auth/me');
export const login = (email: string, password: string) =>
  api<Session>('auth/login', 'POST', { email, password });
export const register = (fullName: string, email: string, password: string) =>
  api('auth/register', 'POST', { fullName, email, password });
