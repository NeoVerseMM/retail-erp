import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { I18nProvider } from "@/i18n/i18n-provider";
import { AuthProvider } from "@/providers/auth-provider";
import { PreferencesProvider } from "@/providers/preferences-provider";
import { QueryProvider } from "@/providers/query-provider";
import { ToastProvider } from "@/providers/toast-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Duwun Star Shop ERP — Electrical & Electronics Retail & Wholesale",
  description: "Multi-branch Retail & Wholesale Shop Management ERP for Duwun Star",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

interface RootLayoutProps {
  readonly children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" data-locale="EN" data-density="COMFORTABLE" suppressHydrationWarning>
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
