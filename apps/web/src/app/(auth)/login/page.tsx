import { Suspense } from "react";
import { LoginPortalView } from "@/features/auth/login-portal-view";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPortalView initialMode="admin" routeSyncMode={false} />
    </Suspense>
  );
}
