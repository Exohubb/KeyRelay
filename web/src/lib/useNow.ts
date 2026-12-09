/**
 * Current time that refreshes every minute, so "ends in 3 hours" style text stays accurate
 * without calling the clock during render.
 */
import { useEffect, useState } from 'react';

export function useNow(refreshMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs]);
  return now;
}
