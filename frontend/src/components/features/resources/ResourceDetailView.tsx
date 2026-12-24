"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, ExternalLink, Plus } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { getSkillLabel } from "@/lib/constants/skillMeta";
import { getSafeExternalUrl } from "@/lib/utils/format";
import { ActivityFormModal } from "@/components/features/resources/ActivityFormModal";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function ResourceDetailView({ resourceId }: { resourceId: string }) {
  const { user, status } = useAuth();
  const studentId = status === "authenticated" && user?.role !== "admin" ? user?.student_id : null;
  const [modalOpen, setModalOpen] = React.useState(false);

  const resourceQuery = useQuery({
    queryKey: queryKeys.resources.detail(resourceId),
    queryFn: () => api.resources.detail(resourceId),
  });

  if (resourceQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (resourceQuery.isError || !resourceQuery.data) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/resources">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to resources
          </Link>
        </Button>
        <Alert variant="danger" title="Resource not found">
          Could not load resource <span className="font-mono">{resourceId}</span>.
        </Alert>
      </div>
    );
  }

  const res = resourceQuery.data;
  const safeUrl = getSafeExternalUrl(res.url);

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link href="/resources">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to resources
        </Link>
      </Button>

      <Card className="max-w-2xl">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default" className="font-mono">
              {res.resource_id}
            </Badge>
            <Badge variant="primary">{res.source_type}</Badge>
            <Badge variant="neutral">{res.difficulty}</Badge>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] tabular-nums">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {res.estimated_hours} hrs estimated
            </span>
          </div>
          <CardTitle className="mt-2 text-2xl tracking-[-0.02em]">{res.title}</CardTitle>
          <CardDescription>
            Targets skill:{" "}
            <span className="font-medium text-[var(--text-primary)]">
              {res.skill_name ?? getSkillLabel(res.skill_id)}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            {safeUrl ? (
              <Button asChild>
                <a href={safeUrl} target="_blank" rel="noopener noreferrer">
                  Open external resource
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              </Button>
            ) : (
              <Alert variant="danger">This resource link uses an unsupported URL protocol.</Alert>
            )}
            {studentId ? (
              <Button variant="outline" onClick={() => setModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Log study activity
              </Button>
            ) : null}
          </div>

          <p className="text-xs text-[var(--text-muted)]">
            External links open in a new tab with <span className="font-mono">noopener noreferrer</span>.
            Logging time reflects effort only and does not alter mastery scores.
          </p>
        </CardContent>
      </Card>

      {studentId ? (
        <ActivityFormModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          studentId={studentId}
          resources={[res]}
          initialResourceId={res.resource_id}
        />
      ) : null}
    </div>
  );
}
