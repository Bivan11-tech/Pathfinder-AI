"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { getSkillLabel } from "@/lib/constants/skillMeta";
import {
  adminStudentUpdateSchema,
  type AdminStudentUpdateValues,
} from "@/lib/schemas/admin";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

export function AdminStudentInspector() {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = React.useState("");
  const [targetId, setTargetId] = React.useState<string | null>(null);
  const [updateError, setUpdateError] = React.useState<string | null>(null);

  const studentQuery = useQuery({
    queryKey: ["admin", "student", targetId ?? ""] as const,
    queryFn: () => api.admin.getStudent(targetId!),
    enabled: Boolean(targetId),
  });

  const form = useForm<AdminStudentUpdateValues>({
    resolver: zodResolver(adminStudentUpdateSchema),
    defaultValues: {
      name: "",
      branch: "",
      current_year: 1,
      current_semester: 1,
      cgpa: 7,
      target_goal: "SDE",
      weekly_hours_available: 10,
      replan: false,
    },
  });

  React.useEffect(() => {
    if (studentQuery.data) {
      const s = studentQuery.data.student;
      form.reset({
        name: s.name,
        branch: s.branch,
        current_year: s.current_year,
        current_semester: s.current_semester,
        cgpa: s.cgpa,
        target_goal: s.target_goal,
        weekly_hours_available: s.weekly_hours_available,
        replan: false,
      });
    }
  }, [studentQuery.data, form]);

  const updateMutation = useMutation({
    mutationFn: (v: AdminStudentUpdateValues) => {
      const parsed = adminStudentUpdateSchema.parse(v);
      return api.admin.updateStudent(targetId!, parsed);
    },
    onSuccess: async (res) => {
      setUpdateError(null);
      await queryClient.invalidateQueries({
        queryKey: ["admin", "student", targetId ?? ""],
      });
      toast.success(
        res.replanned_version
          ? `Updated (${res.updated_fields.join(", ")}). Replanned v${res.replanned_version}.`
          : `Updated (${res.updated_fields.join(", ")}).`,
      );
    },
    onError: (err) => {
      setUpdateError(isApiError(err) ? err.message : "Could not update student.");
    },
  });

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (!trimmed) return;
    setUpdateError(null);
    setTargetId(trimmed);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Student Inspector</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Look up a student by exact <span className="font-mono">student_id</span> (e.g.,{" "}
          <span className="font-mono">S1024</span>). Note: The backend does not expose a student
          list/search endpoint.
        </p>
      </div>

      <Card>
        <CardContent className="p-4">
          <form onSubmit={handleLookup} className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Exact student_id (e.g., S1024)"
                aria-label="Student ID lookup"
                className="pl-9 font-mono"
              />
            </div>
            <Button type="submit" disabled={!searchInput.trim()}>
              Inspect student
            </Button>
          </form>
        </CardContent>
      </Card>

      {!targetId ? null : studentQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : studentQuery.isError || !studentQuery.data ? (
        <Alert variant="danger" title="Student not found">
          Could not load student <span className="font-mono">{targetId}</span>.
        </Alert>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Edit Form */}
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="font-mono">{studentQuery.data.student.student_id}</CardTitle>
              <CardDescription>
                Linked user_id:{" "}
                <span className="font-mono">
                  {studentQuery.data.student.user_id ?? "unlinked"}
                </span>
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={form.handleSubmit((v) => updateMutation.mutate(v))}
                className="space-y-4"
              >
                {updateError ? <Alert variant="danger">{updateError}</Alert> : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="as-name">Name</Label>
                    <Input id="as-name" {...form.register("name")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="as-branch">Branch</Label>
                    <Input id="as-branch" {...form.register("branch")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="as-year">Year</Label>
                    <Input id="as-year" type="number" min={1} max={5} {...form.register("current_year")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="as-sem">Semester</Label>
                    <Input id="as-sem" type="number" min={1} max={10} {...form.register("current_semester")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="as-cgpa">CGPA</Label>
                    <Input id="as-cgpa" type="number" step="0.01" min={0} max={10} {...form.register("cgpa")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="as-hours">Weekly hours</Label>
                    <Input id="as-hours" type="number" step="0.5" min={0.5} max={168} {...form.register("weekly_hours_available")} />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="as-goal">Target goal</Label>
                    <Input id="as-goal" {...form.register("target_goal")} />
                  </div>
                </div>

                <label className="flex items-start gap-2 rounded-[8px] border border-[var(--status-warning-border)] bg-[var(--status-warning-soft)] p-3 text-xs">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
                    {...form.register("replan")}
                  />
                  <span className="text-[var(--text-primary)]">
                    <strong>Trigger immediate replan</strong> (defaults to off here — the backend
                    defaults <span className="font-mono">replan=true</span> and will return{" "}
                    <span className="font-mono">500</span> if the LLM provider is unavailable).
                  </span>
                </label>

                <Button type="submit" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Save student changes
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Proficiencies & Gaps */}
          <div className="space-y-4 lg:col-span-5">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Recorded Proficiencies</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {Object.keys(studentQuery.data.proficiencies).length === 0 ? (
                  <p className="text-[var(--text-muted)]">No evidence recorded.</p>
                ) : (
                  Object.entries(studentQuery.data.proficiencies).map(([sid, val]) => (
                    <div
                      key={sid}
                      className="flex items-center justify-between rounded-[6px] border border-[var(--border-default)] px-3 py-2"
                    >
                      <span>{getSkillLabel(sid)}</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(val.score)}% (w={val.max_reliability})
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Skill Gaps</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {studentQuery.data.gaps.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No gaps reported.</p>
                ) : (
                  studentQuery.data.gaps.map((g) => (
                    <div
                      key={g.skill_id}
                      className="flex items-center justify-between rounded-[6px] border border-[var(--border-default)] px-3 py-2"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>{getSkillLabel(g.skill_id)}</span>
                        {g.unverified ? <Badge variant="warning">unverified</Badge> : null}
                      </div>
                      <span className="font-mono tabular-nums">
                        {g.current_score}/{g.target_score}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
