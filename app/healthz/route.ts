export function GET() {
  return Response.json({ status: "ok", mode: "migration-staging" }, {
    headers: { "Cache-Control": "no-store" },
  });
}
