"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Pencil, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { SEEDED_SKILLS, getSkillLabel } from "@/lib/constants/skillMeta";
import {
  adminGeneratePracticeSchema,
  type AdminGeneratePracticeValues,
} from "@/lib/schemas/admin";
import type { AdminPracticeExercise } from "@/types/api";
import { PaginationControls } from "@/components/shared/PaginationControls";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZE = 20;

export function AdminPracticeBank() {
  const queryClient = useQueryClient();
  const [skillFilter, setSkillFilter] = React.useState("");
  const [diffFilter, setDiffFilter] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("");
  const [activeFilter, setActiveFilter] = React.useState("");
  const [offset, setOffset] = React.useState(0);

  const [genOpen, setGenOpen] = React.useState(false);
  const [genError, setGenError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<AdminPracticeExercise | null>(null);
  const [editTitle, setEditTitle] = React.useState("");
  const [editDesc, setEditDesc] = React.useState("");
  const [editAnswer, setEditAnswer] = React.useState("");
  const [editContentJson, setEditContentJson] = React.useState("{}");
  const [editDiff, setEditDiff] = React.useState("intermediate");
  const [editMaxScore, setEditMaxScore] = React.useState(10);
  const [editMinutes, setEditMinutes] = React.useState(10);
  const [editError, setEditError] = React.useState<string | null>(null);

  const filters = {
    skill_id: skillFilter || undefined,
    difficulty: diffFilter || undefined,
    question_type: typeFilter || undefined,
    is_active: activeFilter === "" ? undefined : activeFilter === "true",
    limit: PAGE_SIZE,
    offset,
  };

  const exercisesQuery = useQuery({
    queryKey: ["admin", "practice", "exercises", filters] as const,
    queryFn: () => api.admin.listPracticeExercises(filters),
  });

  const genForm = useForm<AdminGeneratePracticeValues>({
    resolver: zodResolver(adminGeneratePracticeSchema),
    defaultValues: {
      skill_id: "dsa",
      difficulty: "intermediate",
      question_type: "mcq",
      count: 3,
      topic_hint: "",
      activate_immediately: true,
    },
  });

  const generateMutation = useMutation({
    mutationFn: (v: AdminGeneratePracticeValues) =>
      api.admin.generatePracticeExercises(adminGeneratePracticeSchema.parse(v)),
    onSuccess: async (res) => {
      setGenOpen(false);
      setGenError(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "practice"] });
      toast.success(
        `Generated ${res.generated_count} exercise(s) (${res.skipped_duplicates} duplicate(s) skipped).`,
      );
    },
    onError: (err) => {
      setGenError(isApiError(err) ? err.message : "Failed to generate exercises.");
    },
  });

  const patchMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Parameters<typeof api.admin.updatePracticeExercise>[1];
    }) => api.admin.updatePracticeExercise(id, payload),
    onSuccess: async () => {
      setEditing(null);
      setEditError(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "practice"] });
      toast.success("Exercise updated.");
    },
    onError: (err) => {
      const msg = isApiError(err) ? err.message : "Could not update exercise.";
      if (editing) setEditError(msg);
      else toast.error(msg);
    },
  });

  const openEdit = (ex: AdminPracticeExercise) => {
    setEditing(ex);
    setEditTitle(ex.title);
    setEditDesc(ex.description);
    setEditAnswer(ex.expected_answer);
    setEditContentJson(JSON.stringify(ex.content ?? {}, null, 2));
    setEditDiff(ex.difficulty);
    setEditMaxScore(ex.max_score);
    setEditMinutes(ex.estimated_minutes);
    setEditError(null);
  };

  const saveEdit = () => {
    if (!editing) return;
    let parsedContent: Record<string, unknown>;
    try {
      const raw = JSON.parse(editContentJson);
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        setEditError("Content JSON must be an object.");
        return;
      }
      parsedContent = raw as Record<string, unknown>;
    } catch {
      setEditError("Content JSON is invalid.");
      return;
    }

    if (editing.question_type === "mcq" && Array.isArray(parsedContent.options)) {
      const opts = parsedContent.options.map((o) => String(o).trim());
      if (!opts.includes(editAnswer.trim())) {
        setEditError("expected_answer must match one of content.options verbatim for MCQ.");
        return;
      }
    }

    patchMutation.mutate({
      id: editing.exercise_id,
      payload: {
        title: editTitle.trim(),
        description: editDesc.trim(),
        content: parsedContent,
        expected_answer: editAnswer.trim(),
        difficulty: editDiff,
        max_score: Number(editMaxScore),
        estimated_minutes: Number(editMinutes),
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[28px] font-semibold tracking-[-0.02em]">
            Practice Exercise Bank
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Admin-only view containing expected answers. Supports MCQ and objective types only.
          </p>
        </div>
        <Button
          onClick={() => {
            setGenError(null);
            setGenOpen(true);
          }}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          AI generate exercises
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap gap-3 p-4">
          <select
            aria-label="Filter by skill"
            value={skillFilter}
            onChange={(e) => {
              setSkillFilter(e.target.value);
              setOffset(0);
            }}
            className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs"
          >
            <option value="">All skills</option>
            {SEEDED_SKILLS.map((s) => (
              <option key={s.skill_id} value={s.skill_id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by type"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setOffset(0);
            }}
            className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs"
          >
            <option value="">MCQ & Objective</option>
            <option value="mcq">MCQ</option>
            <option value="objective">Objective</option>
          </select>
          <select
            aria-label="Filter by difficulty"
            value={diffFilter}
            onChange={(e) => {
              setDiffFilter(e.target.value);
              setOffset(0);
            }}
            className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs"
          >
            <option value="">All difficulties</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
          <select
            aria-label="Filter by active status"
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setOffset(0);
            }}
            className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs"
          >
            <option value="">All statuses</option>
            <option value="true">Active only</option>
            <option value="false">Inactive only</option>
          </select>
        </CardContent>
      </Card>

      {exercisesQuery.isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : exercisesQuery.isError ? (
        <Alert variant="danger">Could not load practice exercises.</Alert>
      ) : exercisesQuery.data?.items.length ? (
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">ID / Skill</th>
                    <th className="py-2 pr-3 font-medium">Title / Type</th>
                    <th className="py-2 pr-3 font-medium">Expected Answer</th>
                    <th className="py-2 pr-3 font-medium">Meta</th>
                    <th className="py-2 pr-3 font-medium">Active</th>
                    <th className="py-2 font-medium text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {exercisesQuery.data.items.map((ex) => (
                    <tr key={ex.exercise_id}>
                      <td className="py-3 pr-3 align-top">
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">
                          {ex.exercise_id}
                        </p>
                        <Badge variant="default" className="mt-1 text-[10px]">
                          {getSkillLabel(ex.skill_id)}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 align-top">
                        <p className="text-xs font-medium text-[var(--text-primary)]">
                          {ex.title}
                        </p>
                        <Badge variant="ai" className="mt-1 uppercase text-[10px]">
                          {ex.question_type}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 align-top">
                        <Badge variant="primary" className="font-mono text-[11px]">
                          {ex.expected_answer}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 align-top font-mono text-xs text-[var(--text-muted)]">
                        {ex.difficulty} · {ex.max_score}p · {ex.estimated_minutes}m
                      </td>
                      <td className="py-3 pr-3 align-top">
                        <button
                          type="button"
                          disabled={patchMutation.isPending}
                          onClick={() =>
                            patchMutation.mutate({
                              id: ex.exercise_id,
                              payload: { is_active: !ex.is_active },
                            })
                          }
                          aria-pressed={ex.is_active}
                          className="cursor-pointer"
                        >
                          <Badge variant={ex.is_active ? "primary" : "neutral"}>
                            {ex.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </button>
                      </td>
                      <td className="py-3 align-top text-right">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(ex)}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationControls
              total={exercisesQuery.data.total}
              limit={PAGE_SIZE}
              offset={offset}
              onChange={setOffset}
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-8 text-center text-sm text-[var(--text-secondary)]">
            No practice exercises match these filters.
          </CardContent>
        </Card>
      )}

      {/* AI Generate Modal */}
      <Dialog.Root open={genOpen} onOpenChange={setGenOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-start justify-between">
              <Dialog.Title className="text-lg font-semibold">Generate Practice Exercises</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" aria-label="Close" className="cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <form
              onSubmit={genForm.handleSubmit((v) => generateMutation.mutate(v))}
              className="mt-4 space-y-3"
            >
              {genError ? <Alert variant="danger">{genError}</Alert> : null}
              <div className="space-y-1">
                <Label htmlFor="gp-skill">Skill</Label>
                <select
                  id="gp-skill"
                  className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm"
                  {...genForm.register("skill_id")}
                >
                  {SEEDED_SKILLS.map((s) => (
                    <option key={s.skill_id} value={s.skill_id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="gp-type">Type</Label>
                  <select
                    id="gp-type"
                    className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-xs"
                    {...genForm.register("question_type")}
                  >
                    <option value="mcq">MCQ</option>
                    <option value="objective">Objective</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="gp-diff">Difficulty</Label>
                  <select
                    id="gp-diff"
                    className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-xs"
                    {...genForm.register("difficulty")}
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="gp-count">Count</Label>
                  <Input id="gp-count" type="number" min={1} max={10} {...genForm.register("count")} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="gp-hint">Topic hint (optional)</Label>
                <Input id="gp-hint" maxLength={300} {...genForm.register("topic_hint")} />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" {...genForm.register("activate_immediately")} />
                Activate immediately
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setGenOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={generateMutation.isPending}>
                  {generateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Generate
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Edit Modal */}
      <Dialog.Root open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-start justify-between">
              <Dialog.Title className="text-lg font-semibold">
                Edit Exercise <span className="font-mono text-sm">{editing?.exercise_id}</span>
              </Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" aria-label="Close" className="cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="mt-4 space-y-3">
              {editError ? <Alert variant="danger">{editError}</Alert> : null}
              <div className="space-y-1">
                <Label htmlFor="ep-title">Title</Label>
                <Input id="ep-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ep-desc">Description</Label>
                <textarea
                  id="ep-desc"
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ep-content">Content JSON</Label>
                <textarea
                  id="ep-content"
                  rows={5}
                  value={editContentJson}
                  onChange={(e) => setEditContentJson(e.target.value)}
                  className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ep-ans">Expected answer</Label>
                <Input id="ep-ans" value={editAnswer} onChange={(e) => setEditAnswer(e.target.value)} />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="ep-diff">Difficulty</Label>
                  <select
                    id="ep-diff"
                    value={editDiff}
                    onChange={(e) => setEditDiff(e.target.value)}
                    className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-xs"
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ep-score">Max score</Label>
                  <Input
                    id="ep-score"
                    type="number"
                    min={1}
                    max={100}
                    value={editMaxScore}
                    onChange={(e) => setEditMaxScore(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ep-min">Minutes</Label>
                  <Input
                    id="ep-min"
                    type="number"
                    min={1}
                    max={120}
                    value={editMinutes}
                    onChange={(e) => setEditMinutes(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button onClick={saveEdit} disabled={patchMutation.isPending}>
                  {patchMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Save changes
                </Button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
