export function GET() {
  return Response.json({
    service: "nugroho-trading-platform",
    version: "0.1.0",
    status: "ok",
    marketData: "NOT CONNECTED",
    liveTrading: false
  });
}
