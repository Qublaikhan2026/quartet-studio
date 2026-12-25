export interface LivePreviewPayload {
  title: string;
  language: string;
  code: string;
  /** Full runnable HTML document rendered in the sandboxed iframe */
  srcDoc: string;
}

interface CodeBlockMatch {
  lang: string;
  code: string;
}

const PREVIEW_HTML_LANGS = new Set(["html", "htm", "xml", "svg"]);
const CSS_LANGS = new Set(["css", "scss"]);
const JS_LANGS = new Set(["js", "javascript", "mjs"]);

function extractCodeBlocks(markdown: string): CodeBlockMatch[] {
  const blocks: CodeBlockMatch[] = [];
  const regex = /```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const lang = (match[1] || "").trim().toLowerCase();
    const code = (match[2] || "").replace(/\s+$/, "");
    if (code.trim()) blocks.push({ lang, code });
  }
  return blocks;
}

function looksLikeFullHtmlDoc(code: string): boolean {
  return /<!doctype\s+html|<html[\s>]/i.test(code);
}

function looksLikeHtmlSnippet(code: string): boolean {
  return /<(div|section|main|header|footer|button|form|table|canvas|svg|h[1-6]|p|ul|ol|style|script)[\s>]/i.test(
    code
  );
}

export function buildSrcDocFromSingleBlock(language: string, code: string): string {
  const lang = language.toLowerCase();
  if (lang === "svg" || (/^\s*<svg[\s>]/i.test(code) && !looksLikeFullHtmlDoc(code))) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    html, body { margin: 0; padding: 16px; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #ffffff; font-family: system-ui, -apple-system, sans-serif; box-sizing: border-box; }
    svg { max-width: 100%; height: auto; }
  </style>
</head>
<body>${code}</body>
</html>`;
  }

  if (looksLikeFullHtmlDoc(code)) {
    return code;
  }

  if (lang === "css") {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>${code}</style>
</head>
<body style="font-family: system-ui, -apple-system, sans-serif; padding: 20px;">
  <p>CSS preview loaded. Add HTML markup to inspect styled elements.</p>
</body>
</html>`;
  }

  if (JS_LANGS.has(lang)) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; padding: 16px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; color: #0f172a; background: #f8fafc; }
    .log { padding: 6px 10px; margin-bottom: 6px; border-radius: 6px; background: #ffffff; border: 1px solid #e2e8f0; white-space: pre-wrap; }
    .err { color: #b91c1c; background: #fef2f2; border-color: #fecaca; }
  </style>
</head>
<body>
  <div id="app"></div>
  <div id="console-out"></div>
  <script>
    (function () {
      const out = document.getElementById("console-out");
      function append(args, isErr) {
        const div = document.createElement("div");
        div.className = "log" + (isErr ? " err" : "");
        div.textContent = Array.from(args).map(function (a) {
          if (typeof a === "object") {
            try { return JSON.stringify(a, null, 2); } catch (e) { return String(a); }
          }
          return String(a);
        }).join(" ");
        out.appendChild(div);
      }
      const origLog = console.log;
      console.log = function () { append(arguments, false); origLog.apply(console, arguments); };
      console.error = function () { append(arguments, true); };
      window.addEventListener("error", function (e) { append([e.message], true); });
    })();
  </script>
  <script>${code}</script>
</body>
</html>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; padding: 16px; font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #ffffff; }
  </style>
</head>
<body>
${code}
</body>
</html>`;
}

export function isPreviewableCodeBlock(language: string, code: string): boolean {
  const lang = language.trim().toLowerCase();
  if (PREVIEW_HTML_LANGS.has(lang)) return true;
  if (!lang && looksLikeHtmlSnippet(code)) return true;
  return false;
}

export function extractLivePreviewFromMarkdown(
  markdown: string,
  title = "Live preview"
): LivePreviewPayload | null {
  const blocks = extractCodeBlocks(markdown);
  if (blocks.length === 0) return null;

  const htmlBlocks = blocks.filter(
    (b) => PREVIEW_HTML_LANGS.has(b.lang) || (!b.lang && looksLikeHtmlSnippet(b.code))
  );
  if (htmlBlocks.length === 0) return null;

  const cssBlocks = blocks.filter((b) => CSS_LANGS.has(b.lang));
  const jsBlocks = blocks.filter((b) => JS_LANGS.has(b.lang));

  // If the first HTML block is already a complete document and there are no extra CSS/JS blocks, use it directly
  const primaryHtml = htmlBlocks[0];
  if (
    looksLikeFullHtmlDoc(primaryHtml.code) &&
    cssBlocks.length === 0 &&
    jsBlocks.length === 0
  ) {
    return {
      title,
      language: primaryHtml.lang || "html",
      code: primaryHtml.code,
      srcDoc: primaryHtml.code,
    };
  }

  // If it's a pure SVG block with no sibling CSS/JS
  if (
    primaryHtml.lang === "svg" &&
    cssBlocks.length === 0 &&
    jsBlocks.length === 0
  ) {
    return {
      title,
      language: "svg",
      code: primaryHtml.code,
      srcDoc: buildSrcDocFromSingleBlock("svg", primaryHtml.code),
    };
  }

  const combinedCss = cssBlocks.map((b) => b.code).join("\n\n");
  const combinedJs = jsBlocks.map((b) => b.code).join("\n\n");
  const combinedHtml = htmlBlocks.map((b) => b.code).join("\n\n");

  let srcDoc = combinedHtml;
  if (!looksLikeFullHtmlDoc(combinedHtml)) {
    srcDoc = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; padding: 16px; font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #ffffff; box-sizing: border-box; }
${combinedCss}
  </style>
</head>
<body>
${combinedHtml}
${combinedJs ? `<script>\n${combinedJs}\n</script>` : ""}
</body>
</html>`;
  } else {
    if (combinedCss && /<\/head>/i.test(srcDoc)) {
      srcDoc = srcDoc.replace(/<\/head>/i, `<style>\n${combinedCss}\n</style>\n</head>`);
    }
    if (combinedJs && /<\/body>/i.test(srcDoc)) {
      srcDoc = srcDoc.replace(/<\/body>/i, `<script>\n${combinedJs}\n</script>\n</body>`);
    }
  }

  return {
    title,
    language: "html",
    code: srcDoc,
    srcDoc,
  };
}
