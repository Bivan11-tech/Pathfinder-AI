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
  adminGenerateDiagnosticSchema,
  type AdminGenerateDiagnosticValues,
} from "@/lib/schemas/admin";
import type { AdminDiagnosticQuestion } from "@/types/api";
import { PaginationControls } from "@/components/shared/PaginationControls";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZE = 20;

export function AdminDiagnosticsBank() {
  const queryClient = useQueryClient();
  const [skillFilter, setSkillFilter] = React.useState("");
  const [diffFilter, setDiffFilter] = React.useState("");
  const [activeFilter, setActiveFilter] = React.useState<string>("");
  const [offset, setOffset] = React.useState(0);

  const [genOpen, setGenOpen] = React.useState(false);
  const [genError, setGenError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<AdminDiagnosticQuestion | null>(null);
  const [editText, setEditText] = React.useState("");
  const [editOptions, setEditOptions] = React.useState("");
  const [editAnswer, setEditAnswer] = React.useState("");
  const [editExplanation, setEditExplanation] = React.useState("");
  const [editDiff, setEditDiff] = React.useState("intermediate");
  const [editMarks, setEditMarks] = React.useState(1);
  const [editError, setEditError] = React.useState<string | null>(null);

  const filters = {
    skill_id: skillFilter || undefined,
    difficulty: diffFilter || undefined,
    is_active: activeFilter === "" ? undefined : activeFilter === "true",
    limit: PAGE_SIZE,
    offset,
  };

  const questionsQuery = useQuery({
    queryKey: ["admin", "diagnostics", "questions", filters] as const,
    queryFn: () => api.admin.listDiagnosticQuestions(filters),
  });

  const genForm = useForm<AdminGenerateDiagnosticValues>({
    resolver: zodResolver(adminGenerateDiagnosticSchema),
    defaultValues: {
      skill_id: "dsa",
      difficulty: "intermediate",
      count: 3,
      topic_hint: "",
      activate_immediately: true,
    },
  });

  const generateMutation = useMutation({
    mutationFn: (v: AdminGenerateDiagnosticValues) =>
      api.admin.generateDiagnosticQuestions(adminGenerateDiagnosticSchema.parse(v)),
    onSuccess: async (res) => {
      setGenOpen(false);
      setGenError(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "diagnostics"] });
      toast.success(
        `Generated ${res.generated_count} question(s) (${res.skipped_duplicates} duplicate(s) skipped).`,
      );
    },
    onError: (err) => {
      setGenError(isApiError(err) ? err.message : "Failed to generate questions.");
    },
  });

  const patchMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Parameters<typeof api.admin.updateDiagnosticQuestion>[1];
    }) => api.admin.updateDiagnosticQuestion(id, payload),
    onSuccess: async () => {
      setEditing(null);
      setEditError(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "diagnostics"] });
      toast.success("Question updated.");
    },
    onError: (err) => {
      const msg = isApiError(err) ? err.message : "Could not update question.";
      if (editing) setEditError(msg);
      else toast.error(msg);
    },
  });

  const openEdit = (q: AdminDiagnosticQuestion) => {
    setEditing(q);
    setEditText(q.question_text);
    setEditOptions(q.options.join("\n"));
    setEditAnswer(q.correct_answer);
    setEditExplanation(q.explanation ?? "");
    setEditDiff(q.difficulty);
    setEditMarks(q.marks);
    setEditError(null);
  };

  const saveEdit = () => {
    if (!editing) return;
    const opts = editOptions
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (opts.length < 2 || opts.length > 6) {
      setEditError("Provide between 2 and 6 options (one per line).");
      return;
    }
    if (!opts.includes(editAnswer.trim())) {
      setEditError("correct_answer must match one of the options verbatim.");
      return;
    }
    patchMutation.mutate({
      id: editing.question_id,
      payload: {
        question_text: editText.trim(),
        options: opts,
        correct_answer: editAnswer.trim(),
        explanation: editExplanation.trim(),
        difficulty: editDiff,
        marks: Number(editMarks),
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[28px] font-semibold tracking-[-0.02em]">
            Diagnostic Question Bank
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Admin-only view containing answer keys and explanations.
          </p>
        </div>
        <Button
          onClick={() => {
            setGenError(null);
            setGenOpen(true);
          }}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          AI generate MCQs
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

      {questionsQuery.isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : questionsQuery.isError ? (
        <Alert variant="danger">Could not load diagnostic questions.</Alert>
      ) : questionsQuery.data?.items.length ? (
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">ID / Skill</th>
                    <th className="py-2 pr-3 font-medium">Question</th>
                    <th className="py-2 pr-3 font-medium">Answer Key</th>
                    <th className="py-2 pr-3 font-medium">Difficulty</th>
                    <th className="py-2 pr-3 font-medium">Active</th>
                    <th className="py-2 font-medium text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {questionsQuery.data.items.map((q) => (
                    <tr key={q.question_id}>
                      <td className="py-3 pr-3 align-top">
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">
                          {q.question_id}
                        </p>
                        <Badge variant="default" className="mt-1 text-[10px]">
                          {getSkillLabel(q.skill_id)}
                        </Badge>
                      </td>
                      <td className="max-w-md py-3 pr-3 align-top text-xs text-[var(--text-primary)]">
                        {q.question_text}
                      </td>
                      <td className="py-3 pr-3 align-top">
                        <Badge variant="primary" className="text-[11px]">
                          {q.correct_answer}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 align-top font-mono text-xs">
                        {q.difficulty} ({q.marks})
                      </td>
                      <td className="py-3 pr-3 align-top">
                        <button
                          type="button"
                          disabled={patchMutation.isPending}
                          onClick={() =>
                            patchMutation.mutate({
                              id: q.question_id,
                              payload: { is_active: !q.is_active },
                            })
                          }
                          aria-pressed={q.is_active}
                          className="cursor-pointer"
                        >
                          <Badge variant={q.is_active ? "primary" : "neutral"}>
                            {q.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </button>
                      </td>
                      <td className="py-3 align-top text-right">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(q)}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationControls
              total={questionsQuery.data.total}
              limit={PAGE_SIZE}
              offset={offset}
              onChange={setOffset}
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-8 text-center text-sm text-[var(--text-secondary)]">
            No diagnostic questions match these filters.
          </CardContent>
        </Card>
      )}

      {/* AI Generate Modal */}
      <Dialog.Root open={genOpen} onOpenChange={setGenOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-start justify-between">
              <Dialog.Title className="text-lg font-semibold">Generate Diagnostic MCQs</Dialog.Title>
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
                <Label htmlFor="gd-skill">Skill</Label>
                <select
                  id="gd-skill"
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
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="gd-diff">Difficulty</Label>
                  <select
                    id="gd-diff"
                    className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm"
                    {...genForm.register("difficulty")}
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="gd-count">Count (1–10)</Label>
                  <Input id="gd-count" type="number" min={1} max={10} {...genForm.register("count")} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="gd-hint">Topic hint (optional)</Label>
                <Input id="gd-hint" maxLength={300} {...genForm.register("topic_hint")} />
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
                  {generateMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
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
                Edit Question <span className="font-mono text-sm">{editing?.question_id}</span>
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
                <Label htmlFor="eq-text">Question text</Label>
                <textarea
                  id="eq-text"
                  rows={3}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="eq-opts">Options (one per line, 2–6)</Label>
                <textarea
                  id="eq-opts"
                  rows={4}
                  value={editOptions}
                  onChange={(e) => setEditOptions(e.target.value)}
                  className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="eq-ans">Correct answer (verbatim match)</Label>
                <Input id="eq-ans" value={editAnswer} onChange={(e) => setEditAnswer(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="eq-exp">Explanation</Label>
                <textarea
                  id="eq-exp"
                  rows={2}
                  value={editExplanation}
                  onChange={(e) => setEditExplanation(e.target.value)}
                  className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="eq-diff">Difficulty</Label>
                  <select
                    id="eq-diff"
                    value={editDiff}
                    onChange={(e) => setEditDiff(e.target.value)}
                    className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm"
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="eq-marks">Marks</Label>
                  <Input
                    id="eq-marks"
                    type="number"
                    min={0.5}
                    max={10}
                    step={0.5}
                    value={editMarks}
                    onChange={(e) => setEditMarks(Number(e.target.value))}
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
