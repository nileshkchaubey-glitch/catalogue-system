import { handleProtectedAPI } from "./gateway.mjs";
import { assetHeaders } from "./asset-headers.mjs";
import assets from "virtual:catalogue-assets";
export { CatalogueAIQuota } from "./ai-quota.mjs";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) return handleProtectedAPI(request, env);
    const path = ["/", "/buyer", "/share", "/share/test"].includes(pathname) ? "/index.html" : pathname;
    const asset = Object.hasOwn(assets, path) ? assets[path] : undefined;
    if (!asset) return new Response("Page unavailable.", { status: 404 });
    return new Response(Uint8Array.from(atob(asset.data), (byte) => byte.charCodeAt(0)), {
      headers: assetHeaders(path, asset.type),
    });
  },
};
