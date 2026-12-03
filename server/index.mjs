import { handleProtectedAPI } from "./gateway.mjs";
import assets from "virtual:catalogue-assets";
export { CatalogueAIQuota } from "./ai-quota.mjs";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) return handleProtectedAPI(request, env);
    const path = ["/", "/buyer", "/share"].includes(pathname) ? "/index.html" : pathname;
    const asset = Object.hasOwn(assets, path) ? assets[path] : undefined;
    if (!asset) return new Response("Page unavailable.", { status: 404 });
    return new Response(Uint8Array.from(atob(asset.data), (byte) => byte.charCodeAt(0)), {
      headers: {
        "Content-Type": asset.type,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "private, no-cache",
        "Content-Security-Policy": path === "/ocr/v7/worker.min.js" ? "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'none'; object-src 'none'; base-uri 'none'" : "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      },
    });
  },
};
