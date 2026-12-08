import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";

// Types

type Verdict = "pass" | "fail";

const FAILURE_MODES = [
  {
    id: "unnecessary-engagement",
    label: "Unnecessary engagement",
    description: "Irrelevant offers, details or continued engagement.",
  },
  {
    id: "unsupported-claim",
    label: "Unsupported claim",
    description: "Unsupported facts, policies or commitments.",
  },
  {
    id: "context-mismatch",
    label: "Context mismatch",
    description: "Misunderstands identity, intent or relationship.",
  },
  {
    id: "not-ready-to-send",
    label: "Not ready to send",
    description: "Meta-commentary, framing or role confusion.",
  },
  {
    id: "too-long",
    label: "Too long",
    description: "Exceeds 80 words without a valid exception.",
  },
  {
    id: "wrong-language",
    label: "Wrong language",
    description: "Violates language-selection requirements.",
  },
] as const;

type FailureMode = (typeof FAILURE_MODES)[number]["id"];

type Trace = {
  id: string;
  message: string;
  reply: string;
  model: string;
  language: string;
  sender_type: string;
  intent: string;
  tone: string;
  latency_ms: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  review_note?: string | null;
};

type ReviewProgress = {
  total: number;
  done: number;
  passed?: number;
  failed?: number;
};

type ReviewResponse = {
  trace: Trace | null;
  progress: ReviewProgress;
};

type Context = {
  persona: string;
  spec: string;
};

// Configuration

const params = new URLSearchParams(window.location.search);

const LABELER = params.get("labeler") ?? "me";
const PROMPT = params.get("prompt") ?? "v1";

const TAGGING = params.get("mode") === "tag";

const NEXT_ENDPOINT = TAGGING ? "/api/tag/next" : "/api/next";

const query = new URLSearchParams({
  labeler: LABELER,
  prompt: PROMPT,
});

// API helper

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json();
}

// Application

export default function App() {
  const [trace, setTrace] = useState<Trace | null>(null);
  const [context, setContext] = useState<Context | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [selectedModes, setSelectedModes] = useState<FailureMode[]>([]);

  const [progress, setProgress] = useState<ReviewProgress>({
    total: 0,
    done: 0,
    passed: 0,
    failed: 0,
  });

  async function loadNext() {
    const data = await request<ReviewResponse>(`${NEXT_ENDPOINT}?${query}`);

    setTrace(data.trace);
    setProgress(data.progress);
    setNote("");
    setSelectedModes([]);
  }

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      request<Context>(`/api/context?${query}`),
      request<ReviewResponse>(`${NEXT_ENDPOINT}?${query}`),
    ])
      .then(([contextData, reviewData]) => {
        if (cancelled) return;

        setContext(contextData);
        setTrace(reviewData.trace);
        setProgress(reviewData.progress);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function toggleMode(mode: FailureMode) {
    setSelectedModes((current) =>
      current.includes(mode)
        ? current.filter((item) => item !== mode)
        : [...current, mode],
    );
  }

  async function submit(verdict: Verdict) {
    if (!trace || busy || TAGGING) return;

    if (verdict === "fail" && !note.trim()) {
      setError("Describe what went wrong before marking Fail.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      await request("/api/label", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          trace_id: trace.id,
          labeler: LABELER,
          prompt: PROMPT,
          verdict,
          note: note.trim(),
        }),
      });

      await loadNext();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitTags() {
    if (!trace || busy || !TAGGING) return;

    if (selectedModes.length === 0) {
      setError("Select at least one failure mode.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      await request("/api/tag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trace_id: trace.id,
          labeler: LABELER,
          prompt: PROMPT,
          modes: selectedModes,
        }),
      });

      await loadNext();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  const percentage = progress.total
    ? (progress.done / progress.total) * 100
    : 0;

  const stats = TAGGING
    ? [
        { label: "Tagged", value: `${progress.done} / ${progress.total}` },
        { label: "Remaining", value: progress.total - progress.done },
        { label: "Total failures", value: progress.total },
      ]
    : [
        { label: "Reviewed", value: `${progress.done} / ${progress.total}` },
        { label: "Passed", value: progress.passed ?? 0 },
        { label: "Failed", value: progress.failed ?? 0 },
      ];

  return (
    <main
      className="min-h-screen bg-background text-foreground"
      onKeyDown={(event) => {
        if (TAGGING || !event.altKey || event.repeat) return;

        if (event.code === "KeyP") {
          event.preventDefault();
          void submit("pass");
        }

        if (event.code === "KeyF") {
          event.preventDefault();
          void submit("fail");
        }
      }}
    >
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-10">
        {/* Header */}

        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Reply Desk
            </h1>

            <p className="text-sm text-muted-foreground">
              {TAGGING
                ? "Axial coding workspace"
                : "Human evaluation workspace"}
            </p>
          </div>

          <div className="flex gap-2">
            <Badge variant="outline">{LABELER}</Badge>
            <Badge variant="secondary">{PROMPT}</Badge>
            <Badge variant="outline">{TAGGING ? "Tagging" : "Review"}</Badge>
          </div>
        </header>

        {/* Statistics */}

        <div className="grid grid-cols-3 gap-3">
          {stats.map((stat) => (
            <Card key={stat.label}>
              <CardContent className="space-y-1">
                <p className="text-xs text-muted-foreground">{stat.label}</p>

                <p className="text-2xl font-semibold tabular-nums">
                  {stat.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Progress */}

        <div className="space-y-2">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{TAGGING ? "Tagging progress" : "Review progress"}</span>
            <span>{percentage.toFixed(0)}%</span>
          </div>

          <Progress value={percentage} />
        </div>

        {/* Errors */}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 p-4 text-sm text-red-400"
          >
            {error}

            <Button
              variant="outline"
              size="sm"
              className="ml-3"
              onClick={() => window.location.reload()}
            >
              Reload
            </Button>
          </div>
        )}

        {trace ? (
          <>
            {/* Input and output */}

            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardContent className="space-y-4">
                  <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Incoming message
                  </h2>

                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {trace.message}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="space-y-4">
                  <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Generated reply
                  </h2>

                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {trace.reply}
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Reference material */}

            <details className="rounded-lg border p-4">
              <summary className="cursor-pointer text-sm text-muted-foreground">
                Persona and specification
              </summary>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                  {context?.persona}
                </pre>

                <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                  {context?.spec}
                </pre>
              </div>
            </details>

            {/* Trace metadata */}

            <details className="rounded-lg border p-4">
              <summary className="cursor-pointer text-sm text-muted-foreground">
                Trace metadata
              </summary>

              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  trace.language,
                  trace.sender_type,
                  trace.intent,
                  trace.tone,
                  trace.model,
                  `${trace.latency_ms ?? "?"} ms`,
                  `${trace.input_tokens ?? "?"} input tokens`,
                  `${trace.output_tokens ?? "?"} output tokens`,
                ].map((item, index) => (
                  <Badge key={index} variant="outline">
                    {item}
                  </Badge>
                ))}
              </div>
            </details>

            {/* Human annotation */}

            {TAGGING ? (
              <div className="space-y-4">
                <Card>
                  <CardContent className="space-y-2">
                    <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Original review note
                    </h2>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">
                      {trace.review_note || "No review note."}
                    </p>
                  </CardContent>
                </Card>

                <div className="space-y-3">
                  <h2 className="text-sm font-medium">
                    Select applicable failure modes
                  </h2>

                  <div className="grid gap-3 md:grid-cols-2">
                    {FAILURE_MODES.map((mode) => {
                      const selected = selectedModes.includes(mode.id);

                      return (
                        <button
                          key={mode.id}
                          type="button"
                          disabled={busy}
                          aria-pressed={selected}
                          onClick={() => toggleMode(mode.id)}
                          className={`rounded-lg border p-4 text-left transition-colors disabled:opacity-50 ${
                            selected
                              ? "border-primary bg-primary/10"
                              : "border-border hover:bg-muted"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">
                              {mode.label}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {selected ? "✓" : "○"}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {mode.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    {selectedModes.length} failure modes selected
                  </p>
                  <Button
                    disabled={busy || selectedModes.length === 0}
                    onClick={() => void submitTags()}
                  >
                    {busy ? "Saving..." : "Save & next"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label htmlFor="review-note" className="text-sm font-medium">
                  Review notes
                </label>

                <Textarea
                  id="review-note"
                  key={trace.id}
                  autoFocus
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="What specifically went wrong?"
                  className="min-h-28 resize-y"
                  readOnly={busy}
                />

                <div className="grid grid-cols-2 gap-3">
                  <Button
                    disabled={busy}
                    onClick={() => void submit("pass")}
                    className="bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    Pass · Alt+P
                  </Button>

                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void submit("fail")}
                  >
                    Fail · Alt+F
                  </Button>
                </div>

                <p className="text-center text-xs text-muted-foreground">
                  {busy
                    ? "Saving..."
                    : "Read the trace and record your own judgment."}
                </p>
              </div>
            )}
          </>
        ) : (
          <Card>
            <CardContent className="py-16 text-center">
              <h2 className="text-lg font-medium">
                {busy
                  ? "Loading traces..."
                  : error
                    ? "Could not load traces"
                    : progress.total === 0
                      ? "No traces available"
                      : TAGGING
                        ? "Tagging complete"
                        : "Review complete"}
              </h2>

              <p className="mt-2 text-sm text-muted-foreground">
                {progress.done} of {progress.total} traces{" "}
                {TAGGING ? "tagged" : "reviewed"}.
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
