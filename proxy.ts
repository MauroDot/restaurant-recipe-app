import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

// Keep the public application surface explicit; paid POSTs have their own gate.
const appPages = new Set(["/","/login","/signup","/dashboard","/dashboard/faq","/faq",
  "/privacy","/password-reset","/password-reset/confirm","/icon.svg","/favicon.ico"]);
export function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname === "/healthz" &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    return NextResponse.next();
  }
  const p = request.nextUrl.pathname;
  if (process.env.RENDER === "true" &&
      process.env.RENDER_SERVICE_ID === "srv-dcapm1nlk1mc73b51400" &&
      process.env.RECIPE_PUBLIC_UI === "1" &&
      (request.method === "GET" || request.method === "HEAD") &&
      (appPages.has(p) || p.startsWith("/_next/static/") || p === "/api/ingredients/intelligence")) {
    return NextResponse.next();
  }
  if (process.env.RENDER === "true" &&
      process.env.RENDER_SERVICE_ID === "srv-dcapm1nlk1mc73b51400" &&
      process.env.RECIPE_PILOT_GATE === "1" &&
      process.env.RECIPE_PAID_ENABLED === "1" &&
      request.method === "POST" &&
      (p === "/api/invoices/parse" || p === "/api/recipes/generate")) return NextResponse.next();
  if (process.env.RENDER === "true" &&
      process.env.RENDER_SERVICE_ID === "srv-dcapm1nlk1mc73b51400" &&
      process.env.RECIPE_OWNER_INVOICE_PILOT === "1" &&
      process.env.RECIPE_PILOT_GATE !== "1" &&
      process.env.RECIPE_PAID_ENABLED !== "1" &&
      request.method === "POST" && p === "/api/invoices/parse") return NextResponse.next();
  if (process.env.RENDER === "true" &&
      process.env.RENDER_SERVICE_ID === "srv-dcapm1nlk1mc73b51400" &&
      process.env.RECIPE_OWNER_GENERATION_PILOT === "1" &&
      process.env.RECIPE_OWNER_INVOICE_PILOT !== "1" &&
      process.env.RECIPE_PILOT_GATE !== "1" &&
      process.env.RECIPE_PAID_ENABLED !== "1" &&
      request.method === "POST" && p === "/api/recipes/generate") return NextResponse.next();
  if (process.env.RECIPE_MIGRATION_OWNER_EMAIL && (
    ((p === "/migration-check" || p.startsWith("/_next/static/")) &&
      (request.method === "GET" || request.method === "HEAD")) ||
    (p === "/api/migration-check" && request.method === "POST")
  )) return NextResponse.next();
  return new NextResponse("This Recipe App deployment is not open yet.", {
    status: 503,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
}

export const config = { matcher: "/:path*" };
