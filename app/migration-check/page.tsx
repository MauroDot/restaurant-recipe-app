"use client";

import { useState, type FormEvent } from "react";
import { inMemoryPersistence, setPersistence, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";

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
      setResult("Passed: Render recognized your existing Recipe App account. You have been signed out.");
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
    <p style={{marginBlock:"1rem"}}>Owner-only migration test. It checks your existing sign-in without opening or changing recipes, invoices, or inventory.</p>
    <form onSubmit={submit} style={{display:"grid",gap:".85rem"}}>
      <label>Email<input style={{display:"block",width:"100%",border:"1px solid",padding:".6rem"}} type="email" name="email" autoComplete="username" required /></label>
      <label>Password<input style={{display:"block",width:"100%",border:"1px solid",padding:".6rem"}} type="password" name="password" autoComplete="current-password" required /></label>
      <button style={{border:"1px solid",padding:".7rem",borderRadius:".4rem",fontWeight:700}} disabled={pending}>{pending?"Checking…":"Check sign-in"}</button>
    </form>
    <p role="status" style={{marginBlock:"1rem"}}>{result}</p>
  </main>;
}
