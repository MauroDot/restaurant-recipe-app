import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

// The initial Render deployment is infrastructure verification only.
// Keep all app/API traffic closed until release safeguards are verified.
export function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname === "/healthz" &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    return NextResponse.next();
  }
  return new NextResponse("This Recipe App deployment is not open yet.", {
    status: 503,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
}

export const config = { matcher: "/:path*" };
