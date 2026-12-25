"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/queryKeys";
import { chatMessageSchema } from "@/lib/schemas/profile";
import { formatRelativeDate } from "@/lib/utils/format";
import type { ChatMessageItem } from "@/types/api";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { FeedbackModal } from "@/components/shared/FeedbackModal";
import { SafeMarkdown } from "@/components/shared/SafeMarkdown";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

const STARTER_PROMPTS = [
  "Explain my biggest skill gap right now.",
  "Why were the courses in my active roadmap chosen?",
  "Give me a realistic 1-week DSA study plan.",
  "Which completed courses still need verified mastery evidence?",
];

export function ChatWorkspace() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const studentId = user?.student_id;

  const [activeSessionId, setActiveSessionId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [pendingMessage, setPendingMessage] = React.useState<string | null>(null);
  const [localMessages, setLocalMessages] = React.useState<ChatMessageItem[] | null>(null);
  const [chatError, setChatError] = React.useState<{
    message: string;
    isServiceUnavailable: boolean;
  } | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = React.useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);
  const [deleteTarget, setDeleteTarget] = React.useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = React.useState(false);
  const endOfListRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const sessionsQuery = useQuery({
    queryKey: queryKeys.chatSessions(studentId ?? ""),
    queryFn: () => api.chat.sessions(studentId!),
    enabled: Boolean(studentId),
  });

  const sessionDetailQuery = useQuery({
    queryKey: queryKeys.chatSession(studentId ?? "", activeSessionId ?? ""),
    queryFn: () => api.chat.sessionDetail(studentId!, activeSessionId!),
    enabled: Boolean(studentId) && Boolean(activeSessionId),
  });

  const displayedMessages = React.useMemo<ChatMessageItem[]>(() => {
    if (localMessages) return localMessages;
    return sessionDetailQuery.data?.messages ?? [];
  }, [localMessages, sessionDetailQuery.data]);

  React.useEffect(() => {
    endOfListRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayedMessages.length, pendingMessage]);

  const sendMutation = useMutation({
    mutationFn: async (text: string) => {
      if (!studentId) throw new Error("Missing student profile.");
      return api.chat.sendMessage(studentId, {
        session_id: activeSessionId,
        message: text,
      });
    },
    onMutate: (text) => {
      setPendingMessage(text);
      setChatError(null);
    },
    onSuccess: async (res) => {
      setPendingMessage(null);
      setLastFailedMessage(null);
      setDraft("");
      setActiveSessionId(res.session_id);
      setLocalMessages(res.recent_messages);
      if (studentId) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.chatSessions(studentId),
        });
        queryClient.setQueryData(
          queryKeys.chatSession(studentId, res.session_id),
          {
            student_id: studentId,
            session_id: res.session_id,
            message_count: res.recent_messages.length,
            messages: res.recent_messages,
          },
        );
      }
    },
    onError: (error, failedText) => {
      setPendingMessage(null);
      // Backend does NOT persist failed user message on 503; keep draft & allow retry safely.
      setLastFailedMessage(failedText);
      setDraft((prev) => prev || failedText);
      if (isApiError(error)) {
        if (error.status === 429) {
          setCooldownSeconds(error.retryAfterSeconds ?? 30);
        }
        setChatError({
          message:
            error.status === 503
              ? "AI Learning Buddy is temporarily unavailable (503). Your message was not saved — retry when ready."
              : error.message,
          isServiceUnavailable: error.status === 503,
        });
      } else {
        setChatError({
          message: "Failed to reach AI Learning Buddy. Your draft is preserved.",
          isServiceUnavailable: false,
        });
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (sid: string) => api.chat.deleteSession(studentId!, sid),
    onSuccess: async (_res, sid) => {
      setDeleteTarget(null);
      if (activeSessionId === sid) {
        setActiveSessionId(null);
        setLocalMessages(null);
      }
      if (studentId) {
        queryClient.removeQueries({
          queryKey: queryKeys.chatSession(studentId, sid),
        });
        await queryClient.invalidateQueries({
          queryKey: queryKeys.chatSessions(studentId),
        });
      }
      toast.success("Chat session deleted.");
    },
    onError: (error) => {
      setDeleteTarget(null);
      toast.error(isApiError(error) ? error.message : "Could not delete session.");
    },
  });

  const handleSend = (explicitText?: string) => {
    if (sendMutation.isPending || cooldownSeconds > 0) return;
    const text = (explicitText ?? draft).trim();
    const parsed = chatMessageSchema.safeParse({ message: text });
    if (!parsed.success) {
      setChatError({
        message: parsed.error.issues[0]?.message ?? "Enter a valid message.",
        isServiceUnavailable: false,
      });
      return;
    }
    sendMutation.mutate(parsed.data.message);
  };

  const selectSession = (sid: string) => {
    setActiveSessionId(sid);
    setLocalMessages(null);
    setChatError(null);
    setLastFailedMessage(null);
  };

  const startNewChat = () => {
    setActiveSessionId(null);
    setLocalMessages(null);
    setChatError(null);
    setLastFailedMessage(null);
    setDraft("");
  };

  if (!studentId) {
    return <Alert variant="warning">Complete onboarding to chat with AI Learning Buddy.</Alert>;
  }

  const sessions = sessionsQuery.data?.sessions ?? [];

  return (
    <div className="grid min-h-[calc(100vh-140px)] gap-4 lg:grid-cols-12">
      {/* Session Rail */}
      <aside className="flex flex-col rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] lg:col-span-4 xl:col-span-3">
        <div className="flex items-center justify-between border-b border-[var(--border-default)] p-3.5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Sessions</h2>
          <Button size="sm" variant="secondary" onClick={startNewChat}>
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            New chat
          </Button>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5 max-h-[260px] lg:max-h-[calc(100vh-220px)]">
          {sessionsQuery.isLoading ? (
            <div className="space-y-2 p-1">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : sessionsQuery.isError ? (
            <Alert variant="danger" className="m-1 text-xs">
              Could not load sessions.
            </Alert>
          ) : sessions.length === 0 ? (
            <p className="p-4 text-center text-xs text-[var(--text-muted)]">
              No saved sessions yet. Send a message to start one.
            </p>
          ) : (
            sessions.map((sess) => {
              const selected = activeSessionId === sess.session_id;
              return (
                <div
                  key={sess.session_id}
                  className={cn(
                    "group flex items-start gap-2 rounded-[8px] border p-2.5 text-left transition-colors",
                    selected
                      ? "border-[var(--brand-ai-border)] bg-[var(--brand-ai-soft)]"
                      : "border-transparent hover:bg-[var(--bg-surface-muted)]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectSession(sess.session_id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {sess.last_message_preview || sess.session_id}
                    </p>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                      <span className="font-mono tabular-nums">{sess.message_count} msgs</span>
                      <span>·</span>
                      <span>{formatRelativeDate(sess.last_message_at)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(sess.session_id)}
                    aria-label={`Delete session ${sess.session_id}`}
                    className="rounded-[6px] p-1 text-[var(--text-muted)] opacity-80 hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Panel */}
      <section className="flex flex-col rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] lg:col-span-8 xl:col-span-9">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-4 w-4 text-[var(--brand-ai)] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                AI Learning Buddy
              </h1>
              <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                {activeSessionId ? `Session: ${activeSessionId}` : "New session (created on first send)"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="ai" className="text-[10px]">
              Non-streaming JSON
            </Badge>
            {activeSessionId ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setFeedbackOpen(true)}
              >
                <Star className="h-3.5 w-3.5" aria-hidden="true" />
                Rate
              </Button>
            ) : null}
          </div>
        </div>

        {/* Message Thread */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 max-h-[55vh] min-h-[320px]">
          {activeSessionId && sessionDetailQuery.isLoading && !localMessages ? (
            <div className="space-y-3">
              <Skeleton className="h-14 w-3/4" />
              <Skeleton className="h-16 w-2/3 ml-auto" />
            </div>
          ) : displayedMessages.length === 0 && !pendingMessage ? (
            <div className="flex h-full flex-col items-center justify-center space-y-5 py-8 text-center">
              <div className="space-y-1.5 max-w-md">
                <p className="text-base font-semibold text-[var(--text-primary)]">
                  Ask about your roadmap, gaps, or study plan
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Conversations are strictly isolated per student and session. Replies are
                  grounded in your actual profile, recent evidence, and active plan.
                </p>
              </div>
              <div className="grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSend(prompt)}
                    disabled={sendMutation.isPending || cooldownSeconds > 0}
                    className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--brand-ai-border)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {displayedMessages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={cn("flex", isUser ? "justify-end" : "justify-start")}
                  >
                    <div
                      className={cn(
                        "max-w-[85%] rounded-[12px] border px-4 py-3",
                        isUser
                          ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] text-[var(--text-primary)]"
                          : "border-[var(--brand-ai-border)] bg-[var(--brand-ai-soft)]/50 text-[var(--text-primary)]",
                      )}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed">
                          {msg.content}
                        </p>
                      ) : (
                        <SafeMarkdown content={msg.content} />
                      )}
                      {msg.created_at ? (
                        <p className="mt-1.5 text-[10px] text-[var(--text-muted)]">
                          {formatRelativeDate(msg.created_at)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}

              {pendingMessage ? (
                <>
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-[12px] border border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] px-4 py-3 opacity-80">
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">
                        {pendingMessage}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 rounded-[12px] border border-[var(--brand-ai-border)] bg-[var(--brand-ai-soft)]/50 px-4 py-3 text-xs text-[var(--text-secondary)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--brand-ai)]" aria-hidden="true" />
                      Waiting for AI reply...
                    </div>
                  </div>
                </>
              ) : null}
              <div ref={endOfListRef} />
            </>
          )}
        </div>

        {/* Error / Retry Banner */}
        {chatError ? (
          <div className="px-4 pb-2">
            <Alert variant={chatError.isServiceUnavailable ? "warning" : "danger"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {chatError.message}
                  {cooldownSeconds > 0 ? ` Try again in ${cooldownSeconds}s.` : ""}
                </span>
                {lastFailedMessage ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={sendMutation.isPending || cooldownSeconds > 0}
                    onClick={() => handleSend(lastFailedMessage)}
                  >
                    Retry
                  </Button>
                ) : null}
              </div>
            </Alert>
          </div>
        ) : null}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="border-t border-[var(--border-default)] p-3.5"
        >
          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <textarea
                rows={2}
                maxLength={4000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask PathfinderAI (Enter to send, Shift+Enter for newline)..."
                aria-label="Chat message"
                className="flex w-full resize-none rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              {draft.length > 3500 ? (
                <p className="text-right font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                  {draft.length} / 4000
                </p>
              ) : null}
            </div>
            <Button
              type="submit"
              disabled={sendMutation.isPending || cooldownSeconds > 0 || !draft.trim()}
              aria-label="Send message"
            >
              {sendMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              Send
            </Button>
          </div>
        </form>
      </section>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete chat session?"
        description="This permanently removes all messages in this session from the server."
        confirmLabel="Delete session"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      />

      {activeSessionId ? (
        <FeedbackModal
          open={feedbackOpen}
          onOpenChange={setFeedbackOpen}
          studentId={studentId}
          defaultType="ai_buddy"
          defaultReferenceId={activeSessionId}
        />
      ) : null}
    </div>
  );
}
