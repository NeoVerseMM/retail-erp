import { Suspense } from "react";
import { LoginPortalView } from "@/features/auth/login-portal-view";

export default function StaffLoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPortalView initialMode="staff" routeSyncMode={true} />
    </Suspense>
  );
}
