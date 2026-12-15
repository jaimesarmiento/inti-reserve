import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/**
 * Social preview (Open Graph) for builds published at a known address: link
 * previews need absolute URLs, so the tags are only added when VITE_SITE_URL
 * is set (the public demo, see .env.demo).
 */
function socialPreview(siteUrl: string | undefined): Plugin {
  return {
    name: "social-preview",
    transformIndexHtml(html) {
      if (!siteUrl) return html;
      const meta = {
        "og:type": "website",
        "og:site_name": "Inti Reserve",
        "og:locale": "es_PE",
        "og:title": "Inti Reserve: tu agenda llena y tus clientes de vuelta",
        "og:description":
          "Demo de reservas en línea para barberías y salones de belleza en Perú. Pruébala sin crear una cuenta.",
        "og:url": `${siteUrl}/`,
        "og:image": `${siteUrl}/og-image.png`,
        "og:image:width": "1200",
        "og:image:height": "630",
        "og:image:alt": "Inti Reserve: la agenda de una barbería de ejemplo.",
      };
      const tags = [
        ...Object.entries(meta).map(([p, c]) => `<meta property="${p}" content="${escape(c)}" />`),
        `<meta name="twitter:card" content="summary_large_image" />`,
        `<link rel="canonical" href="${siteUrl}/" />`,
      ];
      return html.replace("</head>", `    ${tags.join("\n    ")}\n  </head>`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react(), tailwindcss(), socialPreview(env.VITE_SITE_URL)],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: { "/api": "http://localhost:3000" },
    },
  };
});
