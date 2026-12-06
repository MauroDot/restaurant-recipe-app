import { verifyFirebaseIdToken } from "@/lib/verifyIdToken";

export async function POST(req: Request) {
  const owner = process.env.RECIPE_MIGRATION_OWNER_EMAIL?.trim().toLowerCase();
  const match = /^Bearer ([^ ]{1,8192})$/.exec(req.headers.get("authorization") ?? "");
  if (owner && match && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === "restaurant-app-test1") {
    try {
      const {email} = await verifyFirebaseIdToken(match[1]);
      if (email?.trim().toLowerCase() === owner) {
        return Response.json({verified:true}, {headers:{"Cache-Control":"no-store"}});
      }
    } catch {
      // Never expose verification details, tokens, or account information.
    }
  }
  return Response.json({verified:false}, {status:401,headers:{"Cache-Control":"no-store"}});
}
