import { Suspense } from "react";
import { LoginPortalView } from "@/features/auth/login-portal-view";

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPortalView initialMode="admin" routeSyncMode={true} />
    </Suspense>
  );
}
