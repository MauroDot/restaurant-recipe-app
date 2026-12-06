import "server-only";
import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { claimQuota, type Ledger } from "@/lib/quotaCore";
const oauth = "https://oauth2.googleapis.com/token";
let cached: { value: string; expires: number } | undefined;
async function googleToken(): Promise<string> {
  if (cached && cached.expires > Date.now()) return cached.value;
  const email = process.env.RECIPE_LEDGER_CLIENT_EMAIL;
  const privateKey = process.env.RECIPE_LEDGER_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !privateKey) throw new Error("Missing quota credentials");
  const assertion = jwt.sign({scope:"https://www.googleapis.com/auth/datastore"},privateKey,{
    algorithm:"RS256",issuer:email,audience:oauth,expiresIn:300,
  });
  const res = await fetch(oauth,{
    method:"POST",cache:"no-store",signal:AbortSignal.timeout(5000),
    body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),
  });
  if (!res.ok) throw new Error("Quota authorization unavailable");
  const body = await res.json();
  if (typeof body.access_token !== "string" || !(body.expires_in > 60)) throw new Error("Invalid quota authorization");
  cached = {value:body.access_token,expires:Date.now() + Math.min(300,body.expires_in-60)*1000};
  return cached.value;
}
function makeLedger(project: string, db: string, token: string): Ledger {
  const path = `projects/${project}/databases/${db}/documents`;
  const api = `https://firestore.googleapis.com/v1/${path}`;
  const name = (key: string) => `${path}/recipePaidQuota/${key}`;
  const headers = { Authorization:`Bearer ${token}`, "Content-Type":"application/json" };
  return {
    async read(key) {
      const res = await fetch(`${api}/recipePaidQuota/${key}`,{headers,cache:"no-store",signal:AbortSignal.timeout(5000)});
      if (res.status === 404) return {count:0};
      if (!res.ok) throw new Error("Quota read unavailable");
      const data = await res.json();
      if (typeof data.updateTime !== "string" || !/^\d+$/.test(data.fields?.count?.integerValue ?? "")) throw new Error("Invalid quota record");
      return {count:Number(data.fields.count.integerValue),version:data.updateTime};
    },
    async commit(writes) {
      const res = await fetch(`${api}:commit`,{
        method:"POST",headers,cache:"no-store",signal:AbortSignal.timeout(5000),
        body:JSON.stringify({writes:writes.map(w => ({
          update:{name:name(w.key),fields:{count:{integerValue:String(w.count)}}},
          currentDocument:w.version ? {updateTime:w.version} : {exists:false},
        }))}),
      });
      if (res.ok) return "committed";
      const data = await res.json().catch(() => null);
      if (["ABORTED","ALREADY_EXISTS","FAILED_PRECONDITION"].includes(data?.error?.status)) return "conflict";
      throw new Error("Quota commit unavailable");
    },
  };
}
export async function paidRequestBlock(uid: string): Promise<Response | null> {
  const unavailable = () => Response.json({type:"error",message:"Paid requests are not available right now."},{status:503});
  if (process.env.RECIPE_PAID_ENABLED !== "1" || !process.env.CLAUDE_API_KEY) return unavailable();
  if (!process.env.RECIPE_PAID_ALLOWED_UIDS?.split(",").map(s=>s.trim()).includes(uid)) {
    return Response.json({type:"error",message:"This account is not enrolled for paid requests."},{status:403});
  }
  const project = process.env.RECIPE_LEDGER_PROJECT ?? "";
  const db = process.env.RECIPE_LEDGER_DATABASE ?? "";
  const total = Number(process.env.RECIPE_PAID_TOTAL_MONTH);
  const mine = Number(process.env.RECIPE_PAID_PER_USER_MONTH);
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) || db !== "recipe-quota" ||
      !Number.isSafeInteger(total) || total < 1 || total > 100 ||
      !Number.isSafeInteger(mine) || mine < 1 || mine > total) return unavailable();
  try {
    const digest = createHash("sha256").update(uid).digest("hex");
    const ledger = makeLedger(project,db,await googleToken());
    if (!await claimQuota(ledger,new Date(),digest,mine,total)) {
      return Response.json({type:"error",message:"The monthly request limit has been reached."},{status:429});
    }
    return null;
  } catch {
    return unavailable();
  }
}
