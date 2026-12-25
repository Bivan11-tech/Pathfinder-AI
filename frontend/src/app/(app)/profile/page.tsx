import { Suspense } from "react";
import { ProfileHub } from "@/components/features/profile/ProfileHub";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProfilePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ProfileHub />
    </Suspense>
  );
}
