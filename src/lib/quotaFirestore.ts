import type { Ledger } from "./quotaCore";

export function makeLedger(project: string, db: string, token: string, origin = "https://firestore.googleapis.com", collection = "recipePaidQuota"): Ledger {
  const path = `projects/${project}/databases/${db}/documents`;
  const api = `${origin}/v1/${path}`;
  const name = (key: string) => `${path}/${collection}/${key}`;
  const headers = { Authorization:`Bearer ${token}`, "Content-Type":"application/json" };
  return {
    async read(key) {
      const res = await fetch(`${api}/${collection}/${key}`,{headers,cache:"no-store",signal:AbortSignal.timeout(5000)});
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
