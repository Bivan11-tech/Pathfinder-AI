import { RouteGuard } from "@/components/layout/RouteGuard";
import { AppShell } from "@/components/layout/AppShell";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RouteGuard>
      <AppShell title="Workspace">{children}</AppShell>
    </RouteGuard>
  );
}
