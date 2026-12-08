import { redirect } from "next/navigation";

interface LegacyLoginRedirectProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LegacyAdminLoginPage({ searchParams }: LegacyLoginRedirectProps) {
  const resolved = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(resolved)) {
    if (key === "mode") {
      continue;
    }
    if (typeof value === "string") {
      params.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        params.append(key, item);
      }
    }
  }
  const qs = params.toString();
  redirect(qs ? `/login?${qs}` : "/login");
}
