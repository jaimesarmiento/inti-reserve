import { useEffect, useState } from "react";

/**
 * Current instant (epoch ms), refreshed every `intervalMs`.
 *
 * Reading `Date.now()` during render is impure: two consecutive renders may
 * see a different "today" (e.g. at midnight). With this hook time is React
 * state: it changes in a controlled way and re-renders when it should (the
 * agenda's "now" line, "today" on the home screen, etc.).
 */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
