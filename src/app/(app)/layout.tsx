import { logout } from "@/app/actions/account";
import { Sidebar } from "@/components/sidebar";
import { requireUser } from "@/lib/auth";
import { getAlerts } from "@/lib/queries";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const a = await getAlerts();
  return (
    <div className="min-h-screen md:flex">
      <Sidebar name={u.name} role={u.role} alerts={a.late.length + a.soon.length} logout={logout} />
      <main className="min-w-0 flex-1 p-4 lg:p-6">{children}</main>
    </div>
  );
}
