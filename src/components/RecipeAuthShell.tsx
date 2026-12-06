import type { ReactNode } from "react";
import AuthFooter from "@/components/AuthFooter";
import ThemeToggle from "@/components/ThemeToggle";

export default function RecipeAuthShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="recipe-auth">
      <header className="recipe-auth-header">
        <p>Mauro <span>Interactive</span></p>
        <ThemeToggle />
      </header>
      <div className="recipe-auth-grid">
        <div className="recipe-auth-intro">
          <svg aria-hidden="true" className="recipe-auth-mark" viewBox="0 0 96 96" fill="none">
            <rect x="3" y="3" width="90" height="90" rx="24" fill="#0e2639" stroke="#356079" strokeWidth="2"/>
            <path d="M48 23a25 25 0 1 0 25 25" stroke="#41d8ed" strokeWidth="5" strokeLinecap="round"/>
            <path d="M48 35a13 13 0 1 0 13 13M55 59v-9m9 9V39m9 0V27" stroke="#76f4bf" strokeWidth="4" strokeLinecap="round"/>
          </svg>
          <p className="recipe-auth-label">Kitchen operations</p>
          <h1>Restaurant Recipe &amp; Menu Management</h1>
          <p>Develop recipes, estimate the cost of each serving, and track what’s in stock.</p>
        </div>
        <section className="recipe-auth-card" aria-labelledby="recipe-form-title">
          <h2 id="recipe-form-title">{title}</h2>
          {children}
        </section>
      </div>
      <AuthFooter />
    </main>
  );
}
