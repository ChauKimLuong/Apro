import { useState, useEffect } from 'react';
import { ApiError } from './errors';

export function useAiLimit() {
  const [seconds, setSeconds] = useState(0);
  const [until, setUntil] = useState(0);
  useEffect(() => {
    if (!until) return;
    const interval = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(left);
      if (!left) window.clearInterval(interval);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [until]);
  function limited(error: unknown) {
    if (!(error instanceof ApiError) || error.status !== 429 || !error.retryAfter) return false;
    setUntil(Date.now() + error.retryAfter * 1000);
    setSeconds(error.retryAfter);
    return true;
  }
  return { seconds, limited };
}
