"use client";

import { useState, type FormEvent } from "react";
import { inMemoryPersistence, setPersistence, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { RecipesResponseSchema } from "@/lib/recipeSchema";

export default function MigrationCheck() {
  const [result,setResult] = useState("");
  const [pending,setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    setPending(true);
    setResult("");
    try {
      await setPersistence(auth,inMemoryPersistence);
      const {user} = await signInWithEmailAndPassword(auth,email,password);
      const res = await fetch("/api/migration-check",{
        method:"POST",
        headers:{Authorization:`Bearer ${await user.getIdToken()}`},
        cache:"no-store",
      });
      if (!res.ok) throw new Error("Could not confirm account");
      if (new URLSearchParams(window.location.search).get("test") === "invoice") {
        const pilot = await fetch("/api/invoices/parse",{
          method:"POST",
          headers:{Authorization:`Bearer ${await user.getIdToken()}`,"Content-Type":"application/json"},
          body: JSON.stringify({mimeType:"application/pdf",base64Data:"JVBERi0xLjQKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSIC9GMiAzIDAgUgo+PgplbmRvYmoKMiAwIG9iago8PAovQmFzZUZvbnQgL0hlbHZldGljYSAvRW5jb2RpbmcgL1dpbkFuc2lFbmNvZGluZyAvTmFtZSAvRjEgL1N1YnR5cGUgL1R5cGUxIC9UeXBlIC9Gb250Cj4+CmVuZG9iagozIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhLUJvbGQgL0VuY29kaW5nIC9XaW5BbnNpRW5jb2RpbmcgL05hbWUgL0YyIC9TdWJ0eXBlIC9UeXBlMSAvVHlwZSAvRm9udAo+PgplbmRvYmoKNCAwIG9iago8PAovQ29udGVudHMgOCAwIFIgL01lZGlhQm94IFsgMCAwIDYxMiA3OTIgXSAvUGFyZW50IDcgMCBSIC9SZXNvdXJjZXMgPDwKL0ZvbnQgMSAwIFIgL1Byb2NTZXQgWyAvUERGIC9UZXh0IC9JbWFnZUIgL0ltYWdlQyAvSW1hZ2VJIF0KPj4gL1JvdGF0ZSAwIC9UcmFucyA8PAoKPj4gCiAgL1R5cGUgL1BhZ2UKPj4KZW5kb2JqCjUgMCBvYmoKPDwKL1BhZ2VNb2RlIC9Vc2VOb25lIC9QYWdlcyA3IDAgUiAvVHlwZSAvQ2F0YWxvZwo+PgplbmRvYmoKNiAwIG9iago8PAovQXV0aG9yIChhbm9ueW1vdXMpIC9DcmVhdGlvbkRhdGUgKEQ6MjAyNjEyMDYwOTIzMjktMDYnMDAnKSAvQ3JlYXRvciAoYW5vbnltb3VzKSAvS2V5d29yZHMgKCkgL01vZERhdGUgKEQ6MjAyNjEyMDYwOTIzMjktMDYnMDAnKSAvUHJvZHVjZXIgKFJlcG9ydExhYiBQREYgTGlicmFyeSAtIFwob3BlbnNvdXJjZVwpKSAKICAvU3ViamVjdCAodW5zcGVjaWZpZWQpIC9UaXRsZSAoRmljdGlvbmFsIHRlc3QgaW52b2ljZSBSUi1RQS0wMDEpIC9UcmFwcGVkIC9GYWxzZQo+PgplbmRvYmoKNyAwIG9iago8PAovQ291bnQgMSAvS2lkcyBbIDQgMCBSIF0gL1R5cGUgL1BhZ2VzCj4+CmVuZG9iago4IDAgb2JqCjw8Ci9GaWx0ZXIgWyAvQVNDSUk4NURlY29kZSAvRmxhdGVEZWNvZGUgXSAvTGVuZ3RoIDU2MAo+PgpzdHJlYW0KR2FzYlc/WjRYUCdaSnUqJ14oJSZbTWtTJGZNOTomPyVbZ11kL2xkQFY3cmFuZmVWWSJiMDJePWwiPDxxXzFeMk0tKmB1dDRubWEsUiJFdEsyVUFgMW1NLm9cLjRCaSZKOSRdPDRYKm8vTyRvTWQmMEBUNUw9M2UnYVRAJWlxazE8bTtETGRJNyInWWpAcmpUNSlZVUovKWFzcyMldU8mKlhBdVkpWnUlRTQhY0lgP2dlPicoQTYjJllwbWRjRUxHI2pjRDdCPz8oQCE5cz8hR3Jgb0dgXypQRXVHJUJgcUdLO09HYkRXcUEtZWUsOF8+LEt1Ym8tP3UscEkjNyJuYkJVOyNjcTAhQ19uLEQhRF9CXl9SVF1IdWIjMUNCRV1JO3M3WUsuWzNETjNRNFk9TFpgN1ZYK1NhLDMvZis5JT4jYTxQUyZLXSErY2dpJ1EpQyw2RidcY21lMHR1TFxcbkdHaGgoZzBoQTNUREc+Km5LJk46bEpQOXQpImROJVFfTS8tcFQ7WXRJXVFSSmdeRk84UFNTUV5QW3VbUDlhRidBZydaVT10bXBLSVtTWUdTSG0mT0pIJUA9VC45TSNKQCRiWSJXOlNyUUZUQiw4cCYyXCs+VXVFZlVkQGtvTDVnUW8ycWFnS1tCTE08YiVzXSt1PXVPLDVDVHB1TlpaTTZgZEllPzdMbiVnVyFjM1Y0UC5uKicsWTJLbCtVRDUrcSdQYiNHJWklSFRoJyZgfj5lbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA5CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDA2MSAwMDAwMCBuIAowMDAwMDAwMTAyIDAwMDAwIG4gCjAwMDAwMDAyMDkgMDAwMDAgbiAKMDAwMDAwMDMyMSAwMDAwMCBuIAowMDAwMDAwNTE0IDAwMDAwIG4gCjAwMDAwMDA1ODIgMDAwMDAgbiAKMDAwMDAwMDg2NyAwMDAwMCBuIAowMDAwMDAwOTI2IDAwMDAwIG4gCnRyYWlsZXIKPDwKL0lEIApbPDMwN2RlZDJjNWUxMTdjMzZhOTViNDhmYTg4YmRjN2NjPjwzMDdkZWQyYzVlMTE3YzM2YTk1YjQ4ZmE4OGJkYzdjYz5dCiUgUmVwb3J0TGFiIGdlbmVyYXRlZCBQREYgZG9jdW1lbnQgLS0gZGlnZXN0IChvcGVuc291cmNlKQoKL0luZm8gNiAwIFIKL1Jvb3QgNSAwIFIKL1NpemUgOQo+PgpzdGFydHhyZWYKMTU3NgolJUVPRgo="}),
          cache:"no-store",
        });
        const messages: Record<number,string> = {
          200:"Passed: the fictional invoice date, total, and both line items matched. Nothing was saved to your kitchen.",
          403:"This test requires the verified owner account.",
          429:"The one test attempt has already been used.",
          502:"The test did not pass. No retry was made.",
          503:"The invoice test is not enabled or could not reserve its one test attempt.",
        };
        setResult(messages[pilot.status] ?? "The invoice test could not run.");
      } else if (new URLSearchParams(window.location.search).get("test") === "recipe") {
        const pilot = await fetch("/api/recipes/generate",{
          method:"POST",
          headers:{Authorization:`Bearer ${await user.getIdToken()}`,"Content-Type":"application/json"},
          body:JSON.stringify({pilot:"fictional-recipe"}),
          cache:"no-store",
        });
        if (pilot.ok) {
          const events = (await pilot.text()).trim().split("\n").map(line=>JSON.parse(line));
          if (!events.some(e=>e.type === "error") && events.at(-1)?.type === "done") {
            const recipes = RecipesResponseSchema.parse(JSON.parse(events.filter(e=>e.type==="text").map(e=>e.text).join(""))).recipes;
            setResult(`Passed: Render generated three test recipes: ${recipes.map(r=>r.name).join("; ")}. Nothing was saved to your kitchen.`);
          } else setResult("The recipe test did not pass. No retry was made.");
        } else {
          const messages: Record<number,string> = {
            403:"This test requires the verified owner account.",
            429:"The one recipe test attempt has already been used.",
            503:"The recipe test is not enabled or could not reserve its one test attempt.",
          };
          setResult(messages[pilot.status] ?? "The recipe test could not run.");
        }
      } else setResult("Passed: Render recognized your existing Recipe App account. You have been signed out.");
    } catch {
      setResult("Sign-in could not be verified. Use the Recipe App account approved for this check.");
    } finally {
      await signOut(auth).catch(() => undefined);
      form.reset();
      setPending(false);
    }
  }
  return <main style={{ maxWidth: 480, margin:"4rem auto",padding:"1.5rem" }}>
    <h1 style={{fontSize:"1.8rem",fontWeight:700}}>Recipe App sign-in check</h1>
    <p style={{marginBlock:"1rem"}}>Owner-only migration test. It checks your existing sign-in without opening or changing recipes, invoices, or inventory. The invoice pilot, when enabled, uses only a built-in fictional invoice.</p>
    <form onSubmit={submit} style={{display:"grid",gap:".85rem"}}>
      <label>Email<input style={{display:"block",width:"100%",border:"1px solid",padding:".6rem"}} type="email" name="email" autoComplete="username" required /></label>
      <label>Password<input style={{display:"block",width:"100%",border:"1px solid",padding:".6rem"}} type="password" name="password" autoComplete="current-password" required /></label>
      <button style={{border:"1px solid",padding:".7rem",borderRadius:".4rem",fontWeight:700}} disabled={pending}>{pending?"Checking…":"Check sign-in"}</button>
    </form>
    <p role="status" style={{marginBlock:"1rem"}}>{result}</p>
  </main>;
}
