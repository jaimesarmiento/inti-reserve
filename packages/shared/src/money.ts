const pen = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });

export function formatPEN(cents: number): string {
  return pen.format(cents / 100);
}
