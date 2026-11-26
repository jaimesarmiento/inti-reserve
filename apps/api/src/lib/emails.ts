import type { Email } from "./mailer";

/*
 * Email templates. Their copy is user-facing, so it is in Spanish.
 */

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const RESET_PASSWORD_TTL_MINUTES = 60;

export function passwordResetEmail({ to, name, url }: { to: string; name: string; url: string }): Email {
  const firstName = name.trim().split(/\s+/)[0] || "Hola";
  const intro = `${firstName}, recibimos un pedido para cambiar la contraseña de tu cuenta en Inti Reserve.`;
  const expiry = `El enlace vence en ${RESET_PASSWORD_TTL_MINUTES} minutos y sirve una sola vez.`;
  const ignore = "Si no fuiste tú, ignora este correo: tu contraseña no cambiará.";

  return {
    to,
    subject: "Cambia tu contraseña de Inti Reserve",
    text: `${intro}\n\nCrea una nueva aquí:\n${url}\n\n${expiry}\n${ignore}`,
    html: `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#f6f5f2;font-family:system-ui,sans-serif;color:#1c1917">
    <main style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:32px">
      <h1 style="margin:0 0 16px;font-size:22px">Cambia tu contraseña</h1>
      <p style="margin:0 0 24px;line-height:1.5">${escapeHtml(intro)}</p>
      <p style="margin:0 0 24px">
        <a href="${escapeHtml(url)}" style="display:inline-block;background:#1c1917;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">Crear nueva contraseña</a>
      </p>
      <p style="margin:0 0 8px;font-size:14px;color:#57534e">${escapeHtml(expiry)}</p>
      <p style="margin:0;font-size:14px;color:#57534e">${escapeHtml(ignore)}</p>
    </main>
  </body>
</html>`,
  };
}
