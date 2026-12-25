import "dotenv/config";
import express, { type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_ID_REGEX = /^[a-zA-Z0-9._:@/-]{2,128}$/;

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type ChatRequestBody = {
  model?: unknown;
  systemPrompt?: unknown;
  messages?: unknown;
};

const app = express();
app.use(express.json({ limit: "2mb" }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function validateMessages(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const cleaned: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") {
      return null;
    }
    const trimmed = content.trim();
    if (!trimmed) continue;
    cleaned.push({ role, content: trimmed });
  }
  if (cleaned.length === 0) return null;
  // Ensure we don't send absurdly long histories by trimming oldest pairs safely
  return cleaned.slice(-40);
}

function validateModel(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed || !MODEL_ID_REGEX.test(trimmed)) return fallback;
  return trimmed;
}

function validateSystemPrompt(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, 4000) : undefined;
}

function initSse(res: Response) {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
}

function writeSse(res: Response, payload: Record<string, unknown>) {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function formatGeminiError(err: unknown): { message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      code: "AUTH_ERROR",
      message:
        "Gemini API key was rejected or lacks permission. Verify GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return {
      code: "RATE_LIMIT",
      message:
        "Gemini rate limit reached on the current tier. Wait a moment and retry, or check your key quota in Settings > Secrets.",
    };
  }
  if (lower.includes("not_found") || lower.includes("404")) {
    return {
      code: "NOT_FOUND",
      message: `Selected Gemini model was not found. Try switching to gemini-helium or gemini-3.5-flash-lite. (${raw.slice(0, 140)})`,
    };
  }
  return {
    code: "UPSTREAM_ERROR",
    message: raw.slice(0, 280) || "Gemini request failed.",
  };
}

function parseOpenAiErrorMessage(status: number, bodyText: string, providerLabel: string, envHint: string): string {
  let detail = "";
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string } | string;
      errors?: Array<{ message?: string }>;
      message?: string;
    };
    if (typeof parsed.error === "string") detail = parsed.error;
    else if (parsed.error?.message) detail = parsed.error.message;
    else if (parsed.errors?.[0]?.message) detail = parsed.errors[0].message;
    else if (parsed.message) detail = parsed.message;
  } catch {
    detail = bodyText.replace(/\s+/g, " ").trim().slice(0, 220);
  }

  if (status === 401 || status === 403) {
    return `${providerLabel} authentication failed (${status}). Check ${envHint} in Settings > Secrets.${detail ? ` ${detail}` : ""}`;
  }
  if (status === 429) {
    return `${providerLabel} free-tier rate limit hit (429). Wait a few seconds and retry.${detail ? ` ${detail}` : ""}`;
  }
  if (status === 404) {
    return `${providerLabel} model not found (404). Try switching the model variant in the column header.${detail ? ` ${detail}` : ""}`;
  }
  return `${providerLabel} error (${status}): ${detail || "Request failed."}`;
}

function isToolUseNoneError(text: string): boolean {
  const lower = text.toLowerCase();
  return lower.includes("tool choice is none") || lower.includes("tool_use_failed");
}

async function streamOpenAiCompatible({
  res,
  url,
  apiKey,
  model,
  messages,
  systemPrompt,
  providerLabel,
  envHint,
  abortSignal,
  attempt = 0,
}: {
  res: Response;
  url: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  systemPrompt?: string;
  providerLabel: string;
  envHint: string;
  abortSignal: AbortSignal;
  attempt?: number;
}) {
  const isGptOss = model.toLowerCase().includes("gpt-oss");
  const noToolsGuardrail = "Respond directly in plain text or Markdown. Do not call any tools or functions.";
  const effectiveSystemPrompt = isGptOss
    ? systemPrompt
      ? `${systemPrompt}\n\n${noToolsGuardrail}`
      : noToolsGuardrail
    : systemPrompt;

  const payloadMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
  if (effectiveSystemPrompt) {
    payloadMessages.push({ role: "system", content: effectiveSystemPrompt });
  }
  for (const m of messages) {
    payloadMessages.push({ role: m.role, content: m.content });
  }

  // Explicitly omit `tools` and `tool_choice` from the payload.
  // On retry after a spurious GPT-OSS tool call error, lower reasoning_effort to reduce hallucinated tool tokens.
  const requestBody: Record<string, unknown> = {
    model,
    messages: payloadMessages,
    stream: true,
    max_tokens: 4096,
    ...(isGptOss && attempt > 0 ? { reasoning_effort: "low" } : {}),
  };

  let upstream: globalThis.Response;
  try {
    upstream = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream, application/json",
      },
      body: JSON.stringify(requestBody),
      signal: abortSignal,
    });
  } catch (err) {
    if (abortSignal.aborted) return;
    const msg = err instanceof Error ? err.message : "Network error";
    res.status(502).json({ error: `${providerLabel} unreachable: ${msg}`, code: "NETWORK_ERROR" });
    return;
  }

  if (!upstream.ok) {
    const bodyText = await upstream.text().catch(() => "");
    if (attempt === 0 && isGptOss && isToolUseNoneError(bodyText) && !abortSignal.aborted) {
      await streamOpenAiCompatible({
        res,
        url,
        apiKey,
        model,
        messages,
        systemPrompt,
        providerLabel,
        envHint,
        abortSignal,
        attempt: 1,
      });
      return;
    }
    res.status(upstream.status === 401 ? 401 : upstream.status === 429 ? 429 : 502).json({
      error: parseOpenAiErrorMessage(upstream.status, bodyText, providerLabel, envHint),
      code: upstream.status === 429 ? "RATE_LIMIT" : upstream.status === 401 ? "AUTH_ERROR" : "UPSTREAM_ERROR",
    });
    return;
  }

  const contentType = upstream.headers.get("content-type") || "";
  initSse(res);

  // Some providers (or specific Cloudflare models) may reply with JSON even when stream=true
  if (!contentType.includes("text/event-stream")) {
    try {
      const json = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        result?: { response?: string };
        error?: { message?: string };
      };
      const text =
        json.choices?.[0]?.message?.content ??
        json.result?.response ??
        "";
      if (text) {
        writeSse(res, { type: "delta", text });
      } else if (json.error?.message) {
        writeSse(res, { type: "error", message: json.error.message, code: "UPSTREAM_ERROR" });
        res.end();
        return;
      }
      writeSse(res, { type: "done" });
    } catch (err) {
      writeSse(res, {
        type: "error",
        message: err instanceof Error ? err.message : `${providerLabel} returned invalid JSON.`,
        code: "UPSTREAM_ERROR",
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
    return;
  }

  if (!upstream.body) {
    writeSse(res, { type: "error", message: `${providerLabel} returned an empty stream.`, code: "UPSTREAM_ERROR" });
    res.end();
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let emittedAny = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (abortSignal.aborted) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(":")) continue;
        if (!line.startsWith("data:")) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr) continue;
        if (dataStr === "[DONE]") {
          writeSse(res, { type: "done" });
          res.end();
          return;
        }
        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{
              delta?: { content?: string | null };
              message?: { content?: string | null };
            }>;
            response?: string;
            error?: { message?: string } | string;
          };
          if (parsed.error) {
            const errMsg = typeof parsed.error === "string" ? parsed.error : parsed.error.message || "Stream error";
            writeSse(res, { type: "error", message: errMsg, code: "UPSTREAM_ERROR" });
            res.end();
            return;
          }
          const deltaText =
            parsed.choices?.[0]?.delta?.content ??
            parsed.choices?.[0]?.message?.content ??
            parsed.response ??
            "";
          if (deltaText) {
            emittedAny = true;
            writeSse(res, { type: "delta", text: deltaText });
          }
        } catch {
          // Ignore partial or non-JSON keep-alive chunks
        }
      }
    }

    if (!abortSignal.aborted) {
      if (!emittedAny) {
        writeSse(res, {
          type: "error",
          message: `${providerLabel} closed the stream without returning text. Try retrying or choosing another model variant.`,
          code: "EMPTY_RESPONSE",
        });
      } else {
        writeSse(res, { type: "done" });
      }
    }
  } catch (err) {
    if (!abortSignal.aborted) {
      writeSse(res, {
        type: "error",
        message: err instanceof Error ? err.message : `${providerLabel} stream interrupted.`,
        code: "STREAM_ERROR",
      });
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
    if (!res.writableEnded) res.end();
  }
}

// Provider readiness flags (never exposes keys)
app.get("/api/providers", (_req: Request, res: Response) => {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();

  res.json({
    gemini: Boolean(geminiKey && geminiKey !== "MY_GEMINI_API_KEY"),
    groq: Boolean(groqKey),
  });
});

// Live Groq model catalog proxy (never exposes GROQ_API_KEY)
app.get("/api/models/groq", async (_req: Request, res: Response) => {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    res.status(503).json({ error: "GROQ_API_KEY is not configured.", models: [] });
    return;
  }

  try {
    const upstream = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${groqKey}` },
    });
    if (!upstream.ok) {
      const bodyText = await upstream.text().catch(() => "");
      res.status(upstream.status).json({
        error: parseOpenAiErrorMessage(upstream.status, bodyText, "Groq", "GROQ_API_KEY"),
        models: [],
      });
      return;
    }

    const json = (await upstream.json()) as {
      data?: Array<{ id?: string; owned_by?: string; active?: boolean; context_window?: number }>;
    };
    const skipPattern = /(whisper|tts|orpheus|playai|guard|safeguard|embed|rerank|moderation)/i;
    const models = (json.data ?? [])
      .filter((m): m is { id: string; owned_by?: string; active?: boolean; context_window?: number } => {
        if (!m || typeof m.id !== "string") return false;
        if (m.active === false) return false;
        if (skipPattern.test(m.id)) return false;
        return true;
      })
      .map((m) => ({
        id: m.id,
        ownedBy: m.owned_by || "groq",
        contextWindow: m.context_window,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));

    res.json({ models });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Failed to load Groq model list.",
      models: [],
    });
  }
});

// Slot 1: Gemini via @google/genai Interactions API
app.post("/api/chat/gemini", async (req: Request, res: Response) => {
  const body = (req.body || {}) as ChatRequestBody;
  const messages = validateMessages(body.messages);
  if (!messages) {
    res.status(400).json({ error: "Provide at least one non-empty message.", code: "BAD_REQUEST" });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable Gemini.",
      code: "MISSING_KEY",
    });
    return;
  }

  const allowedGemini = new Set(["gemini-3.5-flash-lite", "gemini-helium"]);
  const requestedModel = validateModel(body.model, "gemini-3.5-flash-lite");
  const model = allowedGemini.has(requestedModel) ? requestedModel : "gemini-3.5-flash-lite";
  const systemPrompt = validateSystemPrompt(body.systemPrompt);

  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

  // Build stateless multi-turn input compatible with ai.interactions.create
  const inputPayload =
    messages.length === 1
      ? messages[0].content
      : messages.map((m) => ({
          type: m.role === "user" ? ("user_input" as const) : ("model_output" as const),
          content: [{ type: "text" as const, text: m.content }],
        }));

  try {
    const stream = await ai.interactions.create({
      model,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      input: inputPayload as any,
      ...(systemPrompt ? { system_instruction: systemPrompt } : {}),
      stream: true,
      store: false,
    });

    initSse(res);
    let emittedAny = false;

    for await (const event of stream) {
      if (abortController.signal.aborted) break;
      if (
        event.event_type === "step.delta" &&
        event.delta &&
        event.delta.type === "text" &&
        event.delta.text
      ) {
        emittedAny = true;
        writeSse(res, { type: "delta", text: event.delta.text });
      }
    }

    if (!abortController.signal.aborted) {
      if (!emittedAny) {
        writeSse(res, {
          type: "error",
          message: "Gemini finished without returning text. Please retry.",
          code: "EMPTY_RESPONSE",
        });
      } else {
        writeSse(res, { type: "done" });
      }
    }
    if (!res.writableEnded) res.end();
  } catch (err) {
    if (abortController.signal.aborted) {
      if (!res.writableEnded) res.end();
      return;
    }
    const formatted = formatGeminiError(err);
    if (!res.headersSent) {
      res.status(formatted.code === "RATE_LIMIT" ? 429 : 502).json({
        error: formatted.message,
        code: formatted.code,
      });
    } else {
      writeSse(res, { type: "error", message: formatted.message, code: formatted.code });
      if (!res.writableEnded) res.end();
    }
  }
});

// Slot 2 & 3: Groq OpenAI-compatible proxy (GPT-OSS 120B & Qwen)
app.post("/api/chat/groq", async (req: Request, res: Response) => {
  const body = (req.body || {}) as ChatRequestBody;
  const messages = validateMessages(body.messages);
  if (!messages) {
    res.status(400).json({ error: "Provide at least one non-empty message.", code: "BAD_REQUEST" });
    return;
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    res.status(503).json({
      error: "Missing GROQ_API_KEY. Add your free Groq API key in Settings > Secrets to enable GPT-OSS 120B and Qwen.",
      code: "MISSING_KEY",
    });
    return;
  }

  const model = validateModel(body.model, "openai/gpt-oss-120b");
  const systemPrompt = validateSystemPrompt(body.systemPrompt);

  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

  await streamOpenAiCompatible({
    res,
    url: "https://api.groq.com/openai/v1/chat/completions",
    apiKey: groqKey,
    model,
    messages,
    systemPrompt,
    providerLabel: "Groq",
    envHint: "GROQ_API_KEY",
    abortSignal: abortController.signal,
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (req: Request, res: Response) => {
        if (req.path.startsWith("/api/")) {
          res.status(404).json({ error: "API route not found" });
          return;
        }
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SochAI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
