import { useState, type ComponentPropsWithoutRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";

function CodeBlock({
  language,
  code,
}: {
  language: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback copy if clipboard API is restricted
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
    <div className="my-3 overflow-hidden rounded-lg border border-[#27272e] bg-[#0b0b0e]">
      <div className="flex items-center justify-between border-b border-[#1f1f26] bg-[#121217] px-3 py-1.5">
        <span className="font-mono text-[11px] font-medium tracking-wide text-zinc-400">
          {language || "code"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-[#1e1e26] hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-indigo-500 whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Copy code block"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto p-3.5">
        <pre className="m-0 font-mono text-[12.5px] leading-[1.6] text-zinc-200">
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
}

export function MarkdownRenderer({ content, isStreaming, expanded }: MarkdownRendererProps) {
  const sizeClass = expanded ? "text-[15.5px] leading-[1.68]" : "text-[14px] leading-[1.62]";

  return (
    <div className={`min-w-0 break-words text-zinc-200 ${sizeClass}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }: ComponentPropsWithoutRef<"h1">) => (
            <h1 className="mt-4 mb-2 font-display text-lg font-semibold tracking-tight text-zinc-50 first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }: ComponentPropsWithoutRef<"h2">) => (
            <h2 className="mt-4 mb-2 font-display text-base font-semibold tracking-tight text-zinc-100 first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }: ComponentPropsWithoutRef<"h3">) => (
            <h3 className="mt-3 mb-1.5 font-display text-[15px] font-semibold text-zinc-100 first:mt-0">
              {children}
            </h3>
          ),
          p: ({ children }: ComponentPropsWithoutRef<"p">) => (
            <p className="mb-2.5 text-zinc-200/95 last:mb-0">{children}</p>
          ),
          ul: ({ children }: ComponentPropsWithoutRef<"ul">) => (
            <ul className="mb-2.5 list-disc space-y-1 pl-5 text-zinc-200/95 last:mb-0">{children}</ul>
          ),
          ol: ({ children }: ComponentPropsWithoutRef<"ol">) => (
            <ol className="mb-2.5 list-decimal space-y-1 pl-5 text-zinc-200/95 last:mb-0">{children}</ol>
          ),
          li: ({ children }: ComponentPropsWithoutRef<"li">) => (
            <li className="pl-0.5 leading-[1.6]">{children}</li>
          ),
          strong: ({ children }: ComponentPropsWithoutRef<"strong">) => (
            <strong className="font-semibold text-zinc-50">{children}</strong>
          ),
          em: ({ children }: ComponentPropsWithoutRef<"em">) => (
            <em className="italic text-zinc-300">{children}</em>
          ),
          hr: () => <hr className="my-4 border-[#242429]" />,
          blockquote: ({ children }: ComponentPropsWithoutRef<"blockquote">) => (
            <blockquote className="my-3 rounded-lg border border-[#242429] bg-[#17171d] px-3.5 py-2.5 text-zinc-300">
              {children}
            </blockquote>
          ),
          a: ({ href, children }: ComponentPropsWithoutRef<"a">) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-2 transition-colors hover:text-indigo-200"
            >
              {children}
            </a>
          ),
          table: ({ children }: ComponentPropsWithoutRef<"table">) => (
            <div className="my-3 overflow-x-auto rounded-lg border border-[#242429]">
              <table className="w-full border-collapse text-left text-[13px] tabular-nums">{children}</table>
            </div>
          ),
          thead: ({ children }: ComponentPropsWithoutRef<"thead">) => (
            <thead className="border-b border-[#242429] bg-[#17171d] text-zinc-200">{children}</thead>
          ),
          tbody: ({ children }: ComponentPropsWithoutRef<"tbody">) => (
            <tbody className="divide-y divide-[#1f1f25]">{children}</tbody>
          ),
          th: ({ children }: ComponentPropsWithoutRef<"th">) => (
            <th className="px-3 py-2 font-medium text-zinc-200 whitespace-nowrap">{children}</th>
          ),
          td: ({ children }: ComponentPropsWithoutRef<"td">) => (
            <td className="px-3 py-2 text-zinc-300 align-top">{children}</td>
          ),
          code: ({ className, children, ...props }: ComponentPropsWithoutRef<"code">) => {
            const match = /language-([a-zA-Z0-9_+-]+)/.exec(className || "");
            const rawText = String(children ?? "");
            const isBlock = Boolean(match) || rawText.includes("\n");
            if (isBlock) {
              return <CodeBlock language={match?.[1] || ""} code={rawText.replace(/\n$/, "")} />;
            }
            return (
              <code
                {...props}
                className="rounded border border-[#26262e] bg-[#18181f] px-1.5 py-0.5 font-mono text-[12.5px] text-indigo-200"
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
