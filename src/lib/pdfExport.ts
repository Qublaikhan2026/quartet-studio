import type { Token, Tokens } from "marked";

export interface PdfExportPayload {
  chatTitle?: string;
  modelLabel: string;
  providerLabel: string;
  userPrompt: string;
  attachedFileNames?: string[];
  markdown: string;
  createdAt?: number;
}

interface TextRun {
  text: string;
  font: "helvetica" | "courier";
  style: "normal" | "bold" | "italic" | "bolditalic";
  color?: [number, number, number];
}

// Built-in jsPDF standard fonts support Windows-1252 / Latin-1.
// Normalize common typographic Unicode punctuation so output stays crisp and readable.
function sanitizeForPdf(text: string): string {
  return text
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2013/g, "-")
    .replace(/\u2014/g, "--")
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/\u2260/g, "!=")
    .replace(/\u00D7/g, "x")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\t/g, "  ");
}

function flattenInlineTokens(
  tokens: Token[] | undefined,
  baseStyle: "normal" | "bold" | "italic" | "bolditalic" = "normal"
): TextRun[] {
  if (!tokens || tokens.length === 0) return [];
  const runs: TextRun[] = [];

  for (const tok of tokens) {
    switch (tok.type) {
      case "text": {
        const t = tok as Tokens.Text;
        if (t.tokens && t.tokens.length > 0) {
          runs.push(...flattenInlineTokens(t.tokens, baseStyle));
        } else {
          runs.push({ text: sanitizeForPdf(t.text), font: "helvetica", style: baseStyle });
        }
        break;
      }
      case "strong": {
        const t = tok as Tokens.Strong;
        const nextStyle =
          baseStyle === "italic" || baseStyle === "bolditalic" ? "bolditalic" : "bold";
        runs.push(...flattenInlineTokens(t.tokens, nextStyle));
        break;
      }
      case "em": {
        const t = tok as Tokens.Em;
        const nextStyle =
          baseStyle === "bold" || baseStyle === "bolditalic" ? "bolditalic" : "italic";
        runs.push(...flattenInlineTokens(t.tokens, nextStyle));
        break;
      }
      case "codespan": {
        const t = tok as Tokens.Codespan;
        runs.push({
          text: sanitizeForPdf(t.text),
          font: "courier",
          style: "normal",
          color: [15, 81, 50],
        });
        break;
      }
      case "link": {
        const t = tok as Tokens.Link;
        const inner = flattenInlineTokens(t.tokens, baseStyle);
        for (const r of inner) {
          runs.push({ ...r, color: [15, 81, 50] });
        }
        break;
      }
      case "br": {
        runs.push({ text: "\n", font: "helvetica", style: baseStyle });
        break;
      }
      case "del": {
        const t = tok as Tokens.Del;
        runs.push(...flattenInlineTokens(t.tokens, baseStyle));
        break;
      }
      case "escape": {
        const t = tok as Tokens.Escape;
        runs.push({ text: sanitizeForPdf(t.text), font: "helvetica", style: baseStyle });
        break;
      }
      default: {
        if ("text" in tok && typeof tok.text === "string") {
          runs.push({ text: sanitizeForPdf(tok.text), font: "helvetica", style: baseStyle });
        }
      }
    }
  }

  return runs;
}

function makeSlug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "response"
  );
}

export async function exportResponseToPdf(payload: PdfExportPayload): Promise<void> {
  const [{ jsPDF }, { marked }] = await Promise.all([
    import("jspdf"),
    import("marked"),
  ]);

  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait" });
  const pageWidth = doc.internal.pageSize.getWidth(); // 595.28
  const pageHeight = doc.internal.pageSize.getHeight(); // 841.89
  const marginX = 48;
  const marginTop = 50;
  const marginBottom = 52;
  const contentWidth = pageWidth - marginX * 2;
  const maxY = pageHeight - marginBottom;

  let y = marginTop;

  const ensureSpace = (needed: number) => {
    if (y + needed > maxY) {
      doc.addPage();
      y = marginTop;
    }
  };

  // Render clean white background explicitly on every page
  const paintPageWhite = () => {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, pageHeight, "F");
  };
  paintPageWhite();

  const origAddPage = doc.addPage.bind(doc);
  doc.addPage = ((...args: Parameters<typeof doc.addPage>) => {
    const out = origAddPage(...args);
    paintPageWhite();
    return out;
  }) as typeof doc.addPage;

  // Header metadata block
  const formattedDate = new Date(payload.createdAt || Date.now()).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 81, 50); // forest emerald brand wordmark
  doc.text("SochAI", marginX, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(113, 113, 122);
  doc.text(sanitizeForPdf(formattedDate), pageWidth - marginX, y, { align: "right" });

  y += 10;
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.75);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 18;

  // Model & chat title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(17, 24, 39);
  doc.text(sanitizeForPdf(payload.modelLabel), marginX, y);
  y += 14;

  const subParts = [payload.providerLabel];
  if (payload.chatTitle) subParts.push(payload.chatTitle);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(107, 114, 128);
  const subLines = doc.splitTextToSize(sanitizeForPdf(subParts.join("  -  ")), contentWidth) as string[];
  doc.text(subLines, marginX, y);
  y += subLines.length * 12 + 10;

  // Prompt summary box
  const promptText = sanitizeForPdf(payload.userPrompt.trim());
  const attachLine =
    payload.attachedFileNames && payload.attachedFileNames.length > 0
      ? `Attached: ${payload.attachedFileNames.join(", ")}`
      : "";
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const promptLines = doc.splitTextToSize(promptText, contentWidth - 22) as string[];
  const attachLines = attachLine
    ? (doc.splitTextToSize(sanitizeForPdf(attachLine), contentWidth - 22) as string[])
    : [];
  const boxHeight =
    20 +
    promptLines.length * 13 +
    (attachLines.length > 0 ? 6 + attachLines.length * 11 : 0) +
    10;

  ensureSpace(boxHeight + 12);
  doc.setFillColor(244, 244, 245);
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.6);
  doc.roundedRect(marginX, y, contentWidth, boxHeight, 4, 4, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(113, 113, 122);
  doc.text("PROMPT", marginX + 11, y + 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(39, 39, 42);
  doc.text(promptLines, marginX + 11, y + 26);

  if (attachLines.length > 0) {
    doc.setFont("courier", "normal");
    doc.setFontSize(8);
    doc.setTextColor(82, 82, 91);
    doc.text(attachLines, marginX + 11, y + 26 + promptLines.length * 13 + 4);
  }

  y += boxHeight + 18;

  // Inline word-by-word rich text renderer supporting bold, italic, and monospace spans
  const renderRuns = (
    runs: TextRun[],
    startX: number,
    maxWidth: number,
    fontSize: number,
    lineHeight: number,
    defaultColor: [number, number, number] = [31, 41, 55]
  ) => {
    let cursorX = startX;
    const rightEdge = startX + maxWidth;

    const pushLine = () => {
      y += lineHeight;
      cursorX = startX;
      if (y > maxY) {
        doc.addPage();
        y = marginTop + fontSize;
      }
    };

    ensureSpace(lineHeight);

    for (const run of runs) {
      const size = run.font === "courier" ? Math.max(8, fontSize - 0.8) : fontSize;
      const parts = run.text.split(/(\n| +)/);

      for (const part of parts) {
        if (!part) continue;
        if (part === "\n") {
          pushLine();
          continue;
        }

        doc.setFont(run.font, run.style);
        doc.setFontSize(size);
        const w = doc.getTextWidth(part);

        // Skip leading whitespace at the beginning of a wrapped line
        if (/^ +$/.test(part) && cursorX === startX) {
          continue;
        }

        if (cursorX + w > rightEdge && cursorX > startX) {
          pushLine();
          if (/^ +$/.test(part)) continue;
        }

        // Break very long single tokens (e.g., URLs or long identifiers)
        if (w > maxWidth && !/^ +$/.test(part)) {
          const chunks = doc.splitTextToSize(part, maxWidth) as string[];
          for (let ci = 0; ci < chunks.length; ci++) {
            const c = chunks[ci];
            if (ci > 0) pushLine();
            const rgb = run.color ?? defaultColor;
            doc.setTextColor(rgb[0], rgb[1], rgb[2]);
            doc.text(c, cursorX, y);
            cursorX += doc.getTextWidth(c);
          }
          continue;
        }

        const rgb = run.color ?? defaultColor;
        doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        doc.text(part, cursorX, y);
        cursorX += w;
      }
    }

    y += lineHeight;
  };

  const renderCodeBlock = (code: string, lang?: string) => {
    const clean = sanitizeForPdf(code).replace(/\n$/, "");
    const innerWidth = contentWidth - 20;
    doc.setFont("courier", "normal");
    doc.setFontSize(8.3);

    const wrappedLines: string[] = [];
    for (const rawLine of clean.split("\n")) {
      if (rawLine.length === 0) {
        wrappedLines.push("");
      } else {
        const split = doc.splitTextToSize(rawLine, innerWidth) as string[];
        wrappedLines.push(...split);
      }
    }

    const lineH = 11.8;
    const headerH = lang ? 17 : 0;
    let index = 0;

    while (index < wrappedLines.length || index === 0) {
      const remainingLines = wrappedLines.length - index;
      const availableHeight = maxY - y;
      const minBlock = headerH + lineH + 16;

      if (availableHeight < minBlock) {
        doc.addPage();
        y = marginTop;
      }

      const maxLinesHere = Math.max(
        1,
        Math.floor((maxY - y - (index === 0 ? headerH : 0) - 16) / lineH)
      );
      const count = Math.min(remainingLines, maxLinesHere);
      const slice = wrappedLines.slice(index, index + count);
      const showHeader = index === 0 && Boolean(lang);
      const blockH = (showHeader ? headerH : 0) + slice.length * lineH + 14;

      doc.setFillColor(244, 244, 245);
      doc.setDrawColor(212, 212, 216);
      doc.setLineWidth(0.55);
      doc.roundedRect(marginX, y, contentWidth, blockH, 3, 3, "FD");

      let textY = y;
      if (showHeader) {
        doc.setFillColor(228, 228, 231);
        doc.roundedRect(marginX, y, contentWidth, headerH, 3, 3, "F");
        doc.rect(marginX, y + headerH - 3, contentWidth, 3, "F");
        doc.setFont("courier", "bold");
        doc.setFontSize(7.5);
        doc.setTextColor(82, 82, 91);
        doc.text(sanitizeForPdf(lang || "code"), marginX + 10, y + 11.5);
        textY += headerH;
      }

      doc.setFont("courier", "normal");
      doc.setFontSize(8.3);
      doc.setTextColor(24, 24, 27);
      textY += 15;
      for (const line of slice) {
        doc.text(line, marginX + 10, textY);
        textY += lineH;
      }

      y += blockH + 8;
      index += count;
      if (index >= wrappedLines.length) break;
    }
  };

  const renderTable = (token: Tokens.Table) => {
    const colCount = Math.max(1, token.header.length);
    const colWidth = contentWidth / colCount;
    const cellPadX = 6;
    const cellPadY = 5;
    const fontSize = 8.5;
    const lineH = 11.5;

    const getCellText = (cell: Tokens.TableCell) =>
      sanitizeForPdf(
        flattenInlineTokens(cell.tokens)
          .map((r) => r.text)
          .join("")
          .trim()
      );

    const drawRow = (texts: string[], isHeader: boolean) => {
      doc.setFont("helvetica", isHeader ? "bold" : "normal");
      doc.setFontSize(fontSize);

      const wrappedCols = texts.map(
        (txt) => doc.splitTextToSize(txt || " ", colWidth - cellPadX * 2) as string[]
      );
      const maxLines = Math.max(1, ...wrappedCols.map((c) => c.length));
      const rowH = maxLines * lineH + cellPadY * 2;

      ensureSpace(rowH + 4);

      if (isHeader) {
        doc.setFillColor(244, 244, 245);
        doc.rect(marginX, y, contentWidth, rowH, "F");
      }

      doc.setDrawColor(212, 212, 216);
      doc.setLineWidth(0.5);
      for (let c = 0; c < colCount; c++) {
        const cx = marginX + c * colWidth;
        doc.rect(cx, y, colWidth, rowH, "S");
        doc.setTextColor(isHeader ? 17 : 39, isHeader ? 24 : 39, isHeader ? 39 : 42);
        doc.text(wrappedCols[c] || [""], cx + cellPadX, y + cellPadY + fontSize);
      }

      y += rowH;
    };

    drawRow(token.header.map(getCellText), true);
    for (const row of token.rows) {
      drawRow(row.map(getCellText), false);
    }
    y += 10;
  };

  const renderTokens = (tokens: Token[], indent = 0) => {
    for (const tok of tokens) {
      switch (tok.type) {
        case "space":
          break;
        case "heading": {
          const h = tok as Tokens.Heading;
          const fontSize = h.depth === 1 ? 14.5 : h.depth === 2 ? 12.5 : 11;
          const lineH = fontSize * 1.45;
          y += h.depth === 1 ? 8 : 6;
          ensureSpace(lineH + 22);
          const runs = flattenInlineTokens(h.tokens, "bold");
          renderRuns(runs, marginX + indent, contentWidth - indent, fontSize, lineH, [17, 24, 39]);
          y += 2;
          break;
        }
        case "paragraph": {
          const p = tok as Tokens.Paragraph;
          const runs = flattenInlineTokens(p.tokens, "normal");
          renderRuns(runs, marginX + indent, contentWidth - indent, 10, 14.5, [31, 41, 55]);
          y += 4;
          break;
        }
        case "code": {
          const c = tok as Tokens.Code;
          renderCodeBlock(c.text, c.lang);
          break;
        }
        case "blockquote": {
          const b = tok as Tokens.Blockquote;
          const innerRuns: TextRun[] = [];
          for (const inner of b.tokens) {
            if ("tokens" in inner && Array.isArray(inner.tokens)) {
              innerRuns.push(...flattenInlineTokens(inner.tokens, "italic"));
              innerRuns.push({ text: "\n", font: "helvetica", style: "italic" });
            } else if ("text" in inner && typeof inner.text === "string") {
              innerRuns.push({ text: sanitizeForPdf(inner.text), font: "helvetica", style: "italic" });
            }
          }
          // Trim trailing newline
          if (innerRuns.length > 0 && innerRuns[innerRuns.length - 1].text === "\n") {
            innerRuns.pop();
          }
          const startY = y;
          y += 6;
          renderRuns(innerRuns, marginX + indent + 12, contentWidth - indent - 20, 9.6, 14, [75, 85, 99]);
          const endY = y;
          doc.setDrawColor(212, 212, 216);
          doc.setLineWidth(1.5);
          doc.line(marginX + indent + 3, startY, marginX + indent + 3, endY - 8);
          y += 4;
          break;
        }
        case "list": {
          const list = tok as Tokens.List;
          const startNum = typeof list.start === "number" ? list.start : 1;
          for (let i = 0; i < list.items.length; i++) {
            const item = list.items[i];
            const bullet = list.ordered ? `${startNum + i}.` : "-";
            const bulletX = marginX + indent + 4;
            const textX = marginX + indent + 18;

            ensureSpace(14.5);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(9.8);
            doc.setTextColor(75, 85, 99);
            doc.text(bullet, bulletX, y);

            // Render item's primary inline tokens and any nested sublists/code blocks
            const inlineTokens: Token[] = [];
            const nestedBlocks: Token[] = [];
            for (const sub of item.tokens) {
              if (sub.type === "list" || sub.type === "code" || sub.type === "table") {
                nestedBlocks.push(sub);
              } else if (sub.type === "text" && "tokens" in sub && Array.isArray(sub.tokens)) {
                inlineTokens.push(...sub.tokens);
              } else if (sub.type === "paragraph" && "tokens" in sub && Array.isArray(sub.tokens)) {
                inlineTokens.push(...sub.tokens);
              } else {
                inlineTokens.push(sub);
              }
            }

            if (inlineTokens.length > 0) {
              renderRuns(
                flattenInlineTokens(inlineTokens, "normal"),
                textX,
                contentWidth - indent - 18,
                9.8,
                14.2,
                [31, 41, 55]
              );
            } else {
              y += 14;
            }
            if (nestedBlocks.length > 0) {
              renderTokens(nestedBlocks, indent + 16);
            }
          }
          y += 4;
          break;
        }
        case "table": {
          renderTable(tok as Tokens.Table);
          break;
        }
        case "hr": {
          ensureSpace(16);
          y += 4;
          doc.setDrawColor(228, 228, 231);
          doc.setLineWidth(0.75);
          doc.line(marginX, y, pageWidth - marginX, y);
          y += 12;
          break;
        }
        default: {
          if ("text" in tok && typeof tok.text === "string" && tok.text.trim()) {
            renderRuns(
              [{ text: sanitizeForPdf(tok.text), font: "helvetica", style: "normal" }],
              marginX + indent,
              contentWidth - indent,
              9.8,
              14,
              [31, 41, 55]
            );
          }
        }
      }
    }
  };

  const tokens = marked.lexer(payload.markdown || "");
  renderTokens(tokens);

  // Add running footers with page counts
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(228, 228, 231);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 36, pageWidth - marginX, pageHeight - 36);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text("Exported from SochAI", marginX, pageHeight - 23);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 23, { align: "right" });
  }

  const dateTag = new Date(payload.createdAt || Date.now()).toISOString().slice(0, 10);
  const filename = `sochai-${makeSlug(payload.modelLabel)}-${dateTag}.pdf`;
  doc.save(filename);
}
