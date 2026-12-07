import type { ReactNode } from "react";

export default function CounterLayout({ children }: { readonly children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">{children}</div>
  );
}
