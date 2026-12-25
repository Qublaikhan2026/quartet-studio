import { useState, type ComponentPropsWithoutRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, Play } from "lucide-react";
import {
  buildSrcDocFromSingleBlock,
  isPreviewableCodeBlock,
  type LivePreviewPayload,
} from "../lib/codePreview";

function CodeBlock({
  language,
  code,
  onLivePreview,
}: {
  language: string;
  code: string;
  onLivePreview?: (payload: LivePreviewPayload) => void;
}) {
  const [copied, setCopied] = useState(false);
  const canPreview = Boolean(onLivePreview && isPreviewableCodeBlock(language, code));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = code;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#1F283A] dark:bg-[#0D111A]">
      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F1F5F9] px-3 py-1.5 dark:border-[#1F283A] dark:bg-[#141B29]">
        <span className="font-mono text-[11px] font-medium tracking-wide text-[#475569] dark:text-[#94A3B8]">
          {language || "code"}
        </span>
        <div className="flex items-center gap-1">
          {canPreview && onLivePreview && (
            <button
              type="button"
              onClick={() =>
                onLivePreview({
                  title: `${(language || "html").toUpperCase()} Live Preview`,
                  language: language || "html",
                  code,
                  srcDoc: buildSrcDocFromSingleBlock(language || "html", code),
                })
              }
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#0369A1] transition-all duration-200 ease-out hover:bg-sky-100 active:scale-95 dark:text-[#4AD9FF] dark:hover:bg-[#00C8FF]/15 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Open live code preview"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#475569] transition-all duration-200 ease-out hover:bg-[#E2E8F0] hover:text-[#0F172A] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#0284C7] dark:text-[#94A3B8] dark:hover:bg-[#1E273A] dark:hover:text-[#F8FAFC] dark:focus-visible:outline-[#00C8FF] whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Copy code block"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[#0284C7] dark:text-[#00C8FF]" />
                <span className="text-[#0284C7] dark:text-[#00C8FF]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      <div className="overflow-x-auto p-3.5">
        <pre className="m-0 font-mono text-[12.5px] leading-[1.6] text-[#0F172A] dark:text-[#E2E8F0]">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
  expanded?: boolean;
  onLivePreview?: (payload: LivePreviewPayload) => void;
}

export function MarkdownRenderer({
  content,
  isStreaming,
  expanded,
  onLivePreview,
}: MarkdownRendererProps) {
  const sizeClass = expanded ? "text-[15.5px] leading-[1.68]" : "text-[14px] leading-[1.62]";

  return (
    <div className={`min-w-0 break-words text-[#1E293B] dark:text-[#DDE4F0] ${sizeClass}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }: ComponentPropsWithoutRef<"h1">) => (
            <h1 className="mt-4 mb-2 font-display text-lg font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }: ComponentPropsWithoutRef<"h2">) => (
            <h2 className="mt-4 mb-2 font-display text-base font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }: ComponentPropsWithoutRef<"h3">) => (
            <h3 className="mt-3 mb-1.5 font-display text-[15px] font-semibold text-[#0F172A] dark:text-[#F1F5F9] first:mt-0">
              {children}
            </h3>
          ),
          p: ({ children }: ComponentPropsWithoutRef<"p">) => (
            <p className="mb-2.5 text-[#1E293B] dark:text-[#D5DEEC] last:mb-0">{children}</p>
          ),
          ul: ({ children }: ComponentPropsWithoutRef<"ul">) => (
            <ul className="mb-2.5 list-disc space-y-1 pl-5 text-[#1E293B] dark:text-[#D5DEEC] last:mb-0">
              {children}
            </ul>
          ),
          ol: ({ children }: ComponentPropsWithoutRef<"ol">) => (
            <ol className="mb-2.5 list-decimal space-y-1 pl-5 text-[#1E293B] dark:text-[#D5DEEC] last:mb-0">
              {children}
            </ol>
          ),
          li: ({ children }: ComponentPropsWithoutRef<"li">) => (
            <li className="pl-0.5 leading-[1.6]">{children}</li>
          ),
          strong: ({ children }: ComponentPropsWithoutRef<"strong">) => (
            <strong className="font-semibold text-[#0F172A] dark:text-white">{children}</strong>
          ),
          em: ({ children }: ComponentPropsWithoutRef<"em">) => (
            <em className="italic text-[#475569] dark:text-[#B4C0D4]">{children}</em>
          ),
          hr: () => <hr className="my-4 border-[#E2E8F0] dark:border-[#1F283A]" />,
          blockquote: ({ children }: ComponentPropsWithoutRef<"blockquote">) => (
            <blockquote className="my-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-[#334155] dark:border-[#243045] dark:bg-[#161D2C] dark:text-[#C5D0E2]">
              {children}
            </blockquote>
          ),
          a: ({ href, children }: ComponentPropsWithoutRef<"a">) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#0284C7] underline decoration-[#0284C7]/35 underline-offset-2 transition-colors hover:decoration-[#0284C7] dark:text-[#4AD9FF] dark:decoration-[#00C8FF]/40 dark:hover:text-[#7CE4FF]"
            >
              {children}
            </a>
          ),
          table: ({ children }: ComponentPropsWithoutRef<"table">) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1F283A]">
              <table className="w-full border-collapse text-left text-[13px] tabular-nums">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }: ComponentPropsWithoutRef<"thead">) => (
            <thead className="border-b border-[#E2E8F0] bg-[#F1F5F9] text-[#0F172A] dark:border-[#1F283A] dark:bg-[#161D2E] dark:text-[#F1F5F9]">
              {children}
            </thead>
          ),
          tbody: ({ children }: ComponentPropsWithoutRef<"tbody">) => (
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1A2233]">{children}</tbody>
          ),
          th: ({ children }: ComponentPropsWithoutRef<"th">) => (
            <th className="px-3 py-2 font-semibold whitespace-nowrap">{children}</th>
          ),
          td: ({ children }: ComponentPropsWithoutRef<"td">) => (
            <td className="px-3 py-2 text-[#334155] dark:text-[#CBD5E1] align-top">{children}</td>
          ),
          code: ({ className, children, ...props }: ComponentPropsWithoutRef<"code">) => {
            const match = /language-([a-zA-Z0-9_+-]+)/.exec(className || "");
            const rawText = String(children ?? "");
            const isBlock = Boolean(match) || rawText.includes("\n");
            if (isBlock) {
              return (
                <CodeBlock
                  language={match?.[1] || ""}
                  code={rawText.replace(/\n$/, "")}
                  onLivePreview={onLivePreview}
                />
              );
            }
            return (
              <code
                {...props}
                className="rounded-md border border-[#E2E8F0] bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[12.5px] text-[#0369A1] dark:border-[#243045] dark:bg-[#161E2F] dark:text-[#5DDDFF]"
              >
                {children}
              </code>
            );
          },
          pre: ({ children }: ComponentPropsWithoutRef<"pre">) => <>{children}</>,
        }}
      >
        {content}
      </ReactMarkdown>
      {isStreaming && <span className="stream-caret" aria-hidden="true" />}
    </div>
  );
}
