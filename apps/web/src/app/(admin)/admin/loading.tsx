"use client";

import { WorkspacePageSkeleton } from "@/components/erp-ui";
import { translate } from "@/i18n/helpers";
import { useOptionalLocale } from "@/i18n/i18n-provider";

export default function AdminRouteLoading() {
  const locale = useOptionalLocale();
  return <WorkspacePageSkeleton label={translate(locale, "actions.loading")} />;
}
