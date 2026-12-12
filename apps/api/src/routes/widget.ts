import { Hono } from "hono";
import { config } from "../config";
import type { AppEnv } from "../middleware/auth";
import { getRingSettings, getSiteNeighbors } from "../services/ring";

export const widgetRoutes = new Hono<AppEnv>();

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Embeddable Web Component: <script src=".../widget.js" defer></script>
// Usage: <webring-widget key="my-site-key" theme="dark"></webring-widget>
widgetRoutes.get("/widget.js", async (c) => {
  const db = c.get("db");
  const ringSettings = await getRingSettings(db);
  const apiBase = config.publicUrl;
  const webBase = config.webUrl;
  const ringName = JSON.stringify(ringSettings.ringName);

  const script = `(() => {
  if (customElements.get("webring-widget")) return;
  const API_BASE = ${JSON.stringify(apiBase)};
  const WEB_BASE = ${JSON.stringify(webBase)};
  const RING_NAME = ${ringName};

  class WebringWidget extends HTMLElement {
    async connectedCallback() {
      const key = this.getAttribute("key") || "";
      const theme = this.getAttribute("theme") || "dark";
      const shadow = this.attachShadow({ mode: "open" });

      const palette = theme === "light"
        ? { bg: "#ffffff", fg: "#18181b", border: "#e4e4e7", accent: "#4f46e5", muted: "#71717a" }
        : theme === "minimal"
        ? { bg: "transparent", fg: "inherit", border: "currentColor", accent: "currentColor", muted: "inherit" }
        : { bg: "#18181b", fg: "#f4f4f5", border: "#27272a", accent: "#818cf8", muted: "#a1a1aa" };

      const style = \`
        :host { display: inline-block; font-family: system-ui, -apple-system, sans-serif; }
        .wr-box {
          display: inline-flex; align-items: center; gap: 10px;
          padding: 8px 14px; border-radius: 999px;
          background: \${palette.bg}; color: \${palette.fg};
          border: 1px solid \${palette.border}; font-size: 13px; line-height: 1;
        }
        a { color: inherit; text-decoration: none; opacity: 0.85; transition: opacity .15s; }
        a:hover { opacity: 1; color: \${palette.accent}; }
        .wr-title { font-weight: 600; }
        .wr-sep { opacity: 0.35; }
      \`;

      const prevHref = key ? \`\${API_BASE}/go/\${encodeURIComponent(key)}/prev\` : WEB_BASE;
      const nextHref = key ? \`\${API_BASE}/go/\${encodeURIComponent(key)}/next\` : WEB_BASE;
      const randHref = key ? \`\${API_BASE}/go/\${encodeURIComponent(key)}/random\` : WEB_BASE;

      shadow.innerHTML = \`
        <style>\${style}</style>
        <nav class="wr-box" aria-label="\${RING_NAME}">
          <a class="wr-prev" href="\${prevHref}" title="Previous site">←</a>
          <span class="wr-sep">|</span>
          <a class="wr-title" href="\${WEB_BASE}" target="_blank" rel="noopener">\${RING_NAME}</a>
          <a class="wr-rand" href="\${randHref}" title="Random site">🎲</a>
          <span class="wr-sep">|</span>
          <a class="wr-next" href="\${nextHref}" title="Next site">→</a>
        </nav>
      \`;

      if (!key) return;
      try {
        const res = await fetch(\`\${API_BASE}/api/v1/ring/sites/\${encodeURIComponent(key)}/neighbors\`);
        if (!res.ok) return;
        const data = await res.json();
        const prevEl = shadow.querySelector(".wr-prev");
        const nextEl = shadow.querySelector(".wr-next");
        if (prevEl && data.prev) prevEl.setAttribute("title", "← " + data.prev.title);
        if (nextEl && data.next) nextEl.setAttribute("title", data.next.title + " →");
      } catch {}
    }
  }

  customElements.define("webring-widget", WebringWidget);
})();
`;

  c.header("Content-Type", "application/javascript; charset=utf-8");
  c.header("Cache-Control", "public, max-age=300");
  return c.body(script);
});

// Zero-JS iframe embed: <iframe src=".../embed/:siteKey?theme=dark" ...></iframe>
widgetRoutes.get("/embed/:siteKey", async (c) => {
  const db = c.get("db");
  const siteKey = c.req.param("siteKey");
  const theme = c.req.query("theme") === "light" ? "light" : "dark";
  const [ringSettings, neighbors] = await Promise.all([
    getRingSettings(db),
    getSiteNeighbors(db, siteKey),
  ]);

  const bg = theme === "light" ? "#ffffff" : "#18181b";
  const fg = theme === "light" ? "#18181b" : "#f4f4f5";
  const border = theme === "light" ? "#e4e4e7" : "#27272a";

  const prevUrl = `${config.publicUrl}/go/${encodeURIComponent(siteKey)}/prev`;
  const nextUrl = `${config.publicUrl}/go/${encodeURIComponent(siteKey)}/next`;
  const randUrl = `${config.publicUrl}/go/${encodeURIComponent(siteKey)}/random`;
  const prevTitle = neighbors?.prev ? escapeHtml(neighbors.prev.title) : "Previous";
  const nextTitle = neighbors?.next ? escapeHtml(neighbors.next.title) : "Next";

  const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    display: flex; align-items: center; justify-content: center;
    min-height: 100vh; background: transparent;
    font-family: system-ui, -apple-system, sans-serif;
  }
  nav {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 8px 14px; border-radius: 999px;
    background: ${bg}; color: ${fg}; border: 1px solid ${border};
    font-size: 13px;
  }
  a { color: inherit; text-decoration: none; opacity: 0.88; }
  a:hover { opacity: 1; text-decoration: underline; }
  .title { font-weight: 600; }
  .sep { opacity: 0.3; }
</style>
</head>
<body>
  <nav>
    <a href="${prevUrl}" target="_top" title="← ${prevTitle}">← Prev</a>
    <span class="sep">|</span>
    <a class="title" href="${escapeHtml(config.webUrl)}" target="_top">${escapeHtml(ringSettings.ringName)}</a>
    <a href="${randUrl}" target="_top" title="Random site">🎲</a>
    <span class="sep">|</span>
    <a href="${nextUrl}" target="_top" title="${nextTitle} →">Next →</a>
  </nav>
</body>
</html>`;

  return c.html(html);
});
