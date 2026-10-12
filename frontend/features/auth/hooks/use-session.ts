'use client';
import { Actor, Session } from '@/features/auth/types';
import type { AuthNotice } from '../components/auth-toast';
import { createContext, useContext } from 'react';
export const SessionContext = createContext<{
  actor: Actor;
  session: Session | null;
  signIn: (session: Session | null) => void;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  notifyAuth: (notice: AuthNotice) => void;
  confirm: (title: string, description: string) => Promise<boolean>;
}>({} as any);
export const useSession = () => useContext(SessionContext);
