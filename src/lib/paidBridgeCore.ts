import type {PaidBodyError} from "./boundedPaidBody";
type Paths = "/api/invoices/parse" | "/api/recipes/generate";
const render = "https://mauro-recipe-app.onrender.com";

function failed(status: number, message: string): Response {
  return Response.json({type:"error",message},{status,headers:{"Cache-Control":"no-store"}});
}
export async function relayPaid(
  req: Request,
  path: Paths,
  options: {
    enabled: boolean;
    verify: (token: string) => Promise<unknown>;
    readBody: (request: Request) => Promise<string>;
    send?: typeof fetch;
  },
): Promise<Response> {
  if (!options.enabled) return failed(503,"Paid requests are paused for migration.");
  const match = /^Bearer ([^ ]{1,8192})$/.exec(req.headers.get("authorization") ?? "");
  if (!match) return failed(401,"Unauthorized.");
  try { await options.verify(match[1]); }
  catch { return failed(401,"Unauthorized."); }

  let body: string;
  try { body = await options.readBody(req); }
  catch (err) {
    const actual = (err as PaidBodyError | null)?.status;
    const code = actual === 413 || actual === 415 ? actual : 400;
    return failed(code, code===413 ? "Request is too large." : "Invalid request body.");
  }

  try {
    const upstream = await (options.send ?? fetch)(render+path,{
      method:"POST",headers:{
        "Content-Type":"application/json",
        Accept:"application/json, application/x-ndjson",
        Authorization:`Bearer ${match[1]}`,
      },body,redirect:"error",cache:"no-store",
      signal:AbortSignal.any([req.signal,AbortSignal.timeout(path==="/api/invoices/parse"?55000:115000)]),
    });
    const contentType=upstream.headers.get("content-type") ?? "";
    const mime=contentType.split(";",1)[0].trim().toLowerCase();
    if (!["application/json","application/x-ndjson"].includes(mime) || !upstream.body) {
      void upstream.body?.cancel().catch(()=>{});
      return failed(503,"Paid requests are unavailable. No fallback provider was called.");
    }
    const headers = new Headers({"Content-Type":contentType,"Cache-Control":"no-store"});
    const retry = upstream.headers.get("retry-after");
    if (retry && /^\d{1,7}$/.test(retry)) headers.set("Retry-After",retry);
    return new Response(upstream.body,{status:upstream.status,headers});
  } catch {
    return failed(503,"Paid requests are unavailable. No fallback provider was called.");
  }
}
