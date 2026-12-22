import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Loader2 } from "lucide-react";
import { canAccessAdminDashboard } from "@/lib/routing";
import { verifyLiveEmployeeFromToken } from "@/lib/serverAuth";
import { SESSION_COOKIE_NAME } from "@/lib/sessionCookie";

async function ServerAdminGate({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  const verified = await verifyLiveEmployeeFromToken(token);
  if (!verified.ok) {
    redirect("/");
  }

  if (!canAccessAdminDashboard(verified.session.designation)) {
    redirect("/field");
  }

  return <>{children}</>;
}

function AdminLoadingFallback() {
  return (
    <main className="agri-grid-bg flex min-h-screen flex-col items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-100 bg-white/90 px-8 py-7 shadow-lg shadow-emerald-950/5">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-700" />
        <p className="text-sm font-medium text-slate-700">
          Verifying admin session on server...
        </p>
      </div>
    </main>
  );
}

/**
 * Server Component defense-in-depth gate for /admin.
 * Runs independently of src/proxy.ts so unauthorized requests never receive admin UI.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AdminLoadingFallback />}>
      <ServerAdminGate>{children}</ServerAdminGate>
    </Suspense>
  );
}
