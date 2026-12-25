"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getSafeExternalUrl } from "@/lib/utils/format";

/**
 * Renders AI-generated Markdown safely:
 * - No rehype-raw (raw HTML is escaped/ignored, never injected).
 * - Links are restricted to http/https via getSafeExternalUrl.
 */
export function SafeMarkdown({ content }: { content: string }) {
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[var(--text-primary)] [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-[15px] [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--border-strong)] [&_blockquote]:pl-3 [&_blockquote]:text-[var(--text-secondary)] [&_table]:w-full [&_table]:border-collapse [&_table]:text-xs [&_th]:border [&_th]:border-[var(--border-default)] [&_th]:bg-[var(--bg-surface-muted)] [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_td]:border [&_td]:border-[var(--border-default)] [&_td]:px-2 [&_td]:py-1">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const safe = getSafeExternalUrl(href);
            if (!safe) {
              return <span className="underline decoration-dotted">{children}</span>;
            }
            return (
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--brand-primary)] underline underline-offset-2 hover:opacity-80"
              >
                {children}
              </a>
            );
          },
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className?.includes("language-"));
            if (isBlock) {
              return (
                <code
                  className="block overflow-x-auto rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)]"
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded-[4px] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--text-primary)]"
                {...props}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => <div className="my-2">{children}</div>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
