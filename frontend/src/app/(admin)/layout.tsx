import { RouteGuard } from "@/components/layout/RouteGuard";
import { AppShell } from "@/components/layout/AppShell";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RouteGuard>
      <AppShell title="Admin Console">{children}</AppShell>
    </RouteGuard>
  );
}
