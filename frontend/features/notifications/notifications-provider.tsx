'use client';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useResource } from '@/lib/api/use-resource';
import type { NotificationItem } from './types';

type Resource = ReturnType<typeof useResource<NotificationItem[]>>;
const NotificationsContext = createContext<Resource | null>(null);
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const resource = useResource<NotificationItem[]>('notifications');
  const { reload } = resource;
  useEffect(() => {
    const timer = window.setInterval(reload, 30000);
    window.addEventListener('flowpilot:notifications-changed', reload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('flowpilot:notifications-changed', reload);
    };
  }, [reload]);
  return <NotificationsContext.Provider value={resource}>{children}</NotificationsContext.Provider>;
}
export function useNotifications() {
  const resource = useContext(NotificationsContext);
  if (!resource) throw new Error('NotificationsProvider is required');
  return resource;
}
