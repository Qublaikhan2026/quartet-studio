export interface StreamMessage {
  role: "user" | "assistant";
  content: string;
}

export interface StreamCallbacks {
  onFirstToken?: (ttftMs: number) => void;
  onDelta: (chunk: string) => void;
  onDone: (durationMs: number, ttftMs?: number) => void;
  onError: (message: string, code: string | undefined, durationMs: number) => void;
  onAbort: (durationMs: number) => void;
}

export async function streamModelResponse({
  endpoint,
  model,
  systemPrompt,
  messages,
  signal,
  callbacks,
}: {
  endpoint: string;
  model: string;
  systemPrompt: string;
  messages: StreamMessage[];
  signal: AbortSignal;
  callbacks: StreamCallbacks;
}) {
  const startedAt = performance.now();
  let ttftMs: number | undefined;
  let receivedText = false;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, systemPrompt, messages }),
      signal,
    });

    if (!response.ok) {
      let errMsg = `Request failed (${response.status}).`;
      let errCode: string | undefined;
      try {
        const json = (await response.json()) as { error?: string; code?: string };
        if (json.error) errMsg = json.error;
        if (json.code) errCode = json.code;
      } catch {
        const text = await response.text().catch(() => "");
        if (text) errMsg = text.slice(0, 220);
      }
      callbacks.onError(errMsg, errCode, performance.now() - startedAt);
      return;
    }

    if (!response.body) {
      callbacks.onError("No response stream received.", "EMPTY_STREAM", performance.now() - startedAt);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";

      for (const block of blocks) {
        const lines = block.split(/\r?\n/);
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          let event: { type?: string; text?: string; message?: string; code?: string };
          try {
            event = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          if (event.type === "delta" && typeof event.text === "string" && event.text.length > 0) {
            if (!receivedText) {
              receivedText = true;
              ttftMs = performance.now() - startedAt;
              callbacks.onFirstToken?.(ttftMs);
            }
            callbacks.onDelta(event.text);
          } else if (event.type === "error") {
            callbacks.onError(
              event.message || "Model returned an error.",
              event.code,
              performance.now() - startedAt
            );
            return;
          } else if (event.type === "done") {
            callbacks.onDone(performance.now() - startedAt, ttftMs);
            return;
          }
        }
      }
    }

    if (signal.aborted) {
      callbacks.onAbort(performance.now() - startedAt);
      return;
    }

    if (receivedText) {
      callbacks.onDone(performance.now() - startedAt, ttftMs);
    } else {
      callbacks.onError("Stream ended with no output. Try retrying.", "EMPTY_RESPONSE", performance.now() - startedAt);
    }
  } catch (err) {
    const elapsed = performance.now() - startedAt;
    if (signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      callbacks.onAbort(elapsed);
      return;
    }
    callbacks.onError(
      err instanceof Error ? err.message : "Network error while contacting server.",
      "NETWORK_ERROR",
      elapsed
    );
  }
}
