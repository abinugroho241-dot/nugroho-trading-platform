export const dynamic = "force-dynamic";
export function GET() {
  const configured = Boolean(process.env.ALPHA_VANTAGE_API_KEY && process.env.NTP_ACCESS_TOKEN && process.env.NTP_ACCESS_TOKEN.length >= 32);
  return Response.json({ providers: [{ id: "alpha-vantage", status: "NOT CONNECTED", configuration: configured ? "CONFIGURED_NOT_VERIFIED" : "MISSING_CONFIGURATION", supported: ["stock", "forex"], intervals: ["1d"], dataType: "END_OF_DAY" }], realTime: false }, { headers: { "Cache-Control": "no-store" } });
}
