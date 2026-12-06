import { readFile } from "node:fs/promises";
import jwt from "jsonwebtoken";

const oauth = "https://oauth2.googleapis.com/token";
let cached: { value: string; expires: number } | undefined;
export async function googleToken(): Promise<string> {
  if (cached && cached.expires > Date.now()) return cached.value;
  // The file is managed by Render; never expose its content in logs or client code.
  const { type, project_id, client_email: email, private_key: privateKey } = JSON.parse(
    await readFile("/etc/secrets/recipe-quota.json", "utf8"),
  );
  if (type !== "service_account" || project_id !== "restaurant-app-test1" ||
      email !== "render-recipe-quota@restaurant-app-test1.iam.gserviceaccount.com" ||
      typeof privateKey !== "string" || !privateKey.startsWith("-----BEGIN PRIVATE KEY-----")) {
    throw new Error("Unexpected quota service identity");
  }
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
