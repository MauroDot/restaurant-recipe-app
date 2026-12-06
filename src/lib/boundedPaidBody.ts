export const INVOICE_BODY_MAX = 4_250_000;
export const RECIPE_BODY_MAX = 256_000;
export class PaidBodyError extends Error {
  readonly status: 400 | 413 | 415;
  constructor(status: 400 | 413 | 415) { super("Invalid request body"); this.status = status; }
}
export async function readPaidBody(req: Request, limit: number): Promise<string> {
  if (req.headers.get("content-type")?.split(";",1)[0].trim().toLowerCase() !== "application/json") {
    throw new PaidBodyError(415);
  }
  const length = req.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) throw new PaidBodyError(413);
  const reader = req.body?.getReader();
  if (!reader) throw new PaidBodyError(400);
  const decoder = new TextDecoder("utf-8",{fatal:true});
  let size = 0, body = "";
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new PaidBodyError(413);
      body += decoder.decode(value,{stream:true});
    }
    return body + decoder.decode();
  } catch (e) {
    void reader.cancel().catch(() => {});
    if (e instanceof PaidBodyError) throw e;
    throw new PaidBodyError(400);
  } finally { reader.releaseLock(); }
}
export function paidBodyFailure(err: unknown): Response {
  const code = err instanceof PaidBodyError ? err.status : 400;
  return Response.json({type:"error",message:code===413?"Request is too large.":"Invalid request body."},
    {status:code,headers:{"Cache-Control":"no-store"}});
}
