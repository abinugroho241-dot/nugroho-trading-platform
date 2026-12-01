export function GET() {
  return Response.json({
    service: "nugroho-trading-platform",
    version: "0.2.0",
    status: "ok",
    marketData: "NOT CONNECTED",
    liveTrading: false
  });
}
