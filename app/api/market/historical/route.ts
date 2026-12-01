import { authorized } from "../../../../lib/market/access";
import { getAlphaVantageHistory, parseQuery } from "../../../../lib/market/alpha-vantage";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function reply(body: unknown, status: number) { return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } }); }
export async function GET(request: Request) {
  if (!process.env.NTP_ACCESS_TOKEN || process.env.NTP_ACCESS_TOKEN.length < 32) return reply({ status: "NOT CONNECTED", error: "OWNER_ACCESS_NOT_CONFIGURED" }, 503);
  if (!authorized(request.headers.get("authorization"), process.env.NTP_ACCESS_TOKEN)) return reply({ status: "ERROR", error: "UNAUTHORIZED" }, 401);
  const params = new URL(request.url).searchParams;
  let query;
  try { query = parseQuery(params.get("asset"), params.get("symbol"), params.get("interval")); }
  catch { return reply({ status: "ERROR", error: "INVALID_OR_UNSUPPORTED_QUERY" }, 400); }
  const key = process.env.ALPHA_VANTAGE_API_KEY;
  if (!key) return reply({ status: "NOT CONNECTED", error: "PROVIDER_KEY_MISSING" }, 503);
  try { return reply({ status: "CONNECTED", data: await getAlphaVantageHistory(query, key) }, 200); }
  catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "PROVIDER_LIMIT") return reply({ status: "ERROR", error: "PROVIDER_LIMIT" }, 429);
    return reply({ status: "ERROR", error: ["PROVIDER_UNAVAILABLE", "PROVIDER_REJECTED", "INVALID_PROVIDER_RESPONSE", "INVALID_CANDLE", "INVALID_DATE", "EMPTY_SERIES"].includes(code) ? code : "UPSTREAM_FAILURE" }, 502);
  }
}
