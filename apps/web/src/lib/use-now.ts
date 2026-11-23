import { useEffect, useState } from "react";

/**
 * Instante actual (epoch ms) que se actualiza cada `intervalMs`.
 *
 * Leer `Date.now()` durante el render es impuro: dos renders seguidos pueden
 * ver "hoy" distinto (por ejemplo, a medianoche). Con este hook la hora es
 * estado de React, cambia de forma controlada y vuelve a renderizar cuando
 * corresponde (la línea de "ahora" de la agenda, "hoy" en el inicio, etc.).
 */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
