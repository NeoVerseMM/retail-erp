import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { I18nProvider } from "@/i18n/i18n-provider";
import { webFontVariablesClassName } from "@/lib/fonts";
import { AuthProvider } from "@/providers/auth-provider";
import { PreferencesProvider } from "@/providers/preferences-provider";
import { QueryProvider } from "@/providers/query-provider";
import { ToastProvider } from "@/providers/toast-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Retail ERP — Cloud POS & Multi-Branch Operations",
  description:
    "Multi-tenant retail & wholesale ERP for inventory, POS counter sales, invoicing, and financial reporting",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

interface RootLayoutProps {
  readonly children: ReactNode;
}

export default async function RootLayout({ children }: RootLayoutProps) {
  // Reading the per-request nonce opts SSR into dynamic rendering so Next injects it on hydration scripts.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  void nonce;

  return (
    <html
      lang="en"
      data-locale="EN"
      data-density="COMFORTABLE"
      className={webFontVariablesClassName}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        <QueryProvider>
          <AuthProvider>
            <PreferencesProvider>
              <I18nProvider>
                <ToastProvider>{children}</ToastProvider>
              </I18nProvider>
            </PreferencesProvider>
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
