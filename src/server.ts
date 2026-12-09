import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

// Defensive normalization: a SUPABASE_URL accidentally suffixed with "/rest/v1"
// makes supabase-js request ".../rest/v1/rest/v1/<table>" (PostgREST PGRST125).
const configuredSupabaseUrl = process.env["SUPABASE_URL"];
if (configuredSupabaseUrl) {
  process.env["SUPABASE_URL"] = configuredSupabaseUrl
    .replace(/\/rest\/v1\/?$/i, "")
    .replace(/\/+$/, "");
}

// Legacy Supabase service_role keys are JWTs whose "ref" claim identifies the
// project they belong to.
function decodeJwtProjectRef(token: string): string | undefined {
  const parts = token.split(".");
  if (parts.length !== 3) return undefined;
  const encoded = parts[1];
  if (!encoded) return undefined;
  try {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded)) as { ref?: unknown };
    return typeof payload.ref === "string" ? payload.ref : undefined;
  } catch {
    return undefined;
  }
}

const configuredServiceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (configuredServiceKey?.startsWith("sb_publishable_")) {
  console.error(
    "[Supabase] SUPABASE_SERVICE_ROLE_KEY is a publishable key; admin queries need the secret key (sb_secret_…).",
  );
}

// If SUPABASE_URL points at a different project than the service key, every
// request fails with "Invalid API key … owned by another Supabase project".
// Align the URL to the key's project (logged) so server queries keep working.
if (configuredServiceKey) {
  const serviceKeyRef = decodeJwtProjectRef(configuredServiceKey);
  const currentUrl = process.env["SUPABASE_URL"];
  if (serviceKeyRef) {
    let currentHost = "";
    try {
      currentHost = currentUrl ? new URL(currentUrl).host : "";
    } catch {
      currentHost = "";
    }
    if (!currentHost.startsWith(`${serviceKeyRef}.`)) {
      const alignedUrl = `https://${serviceKeyRef}.supabase.co`;
      console.warn(
        `[Supabase] SUPABASE_URL host "${currentHost || "(empty)"}" does not match the service key project "${serviceKeyRef}"; using ${alignedUrl} instead.`,
      );
      process.env["SUPABASE_URL"] = alignedUrl;
    }
  }
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
