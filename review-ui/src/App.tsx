import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import "./dashboard.css";

type Mode = "review" | "tag" | "criterion";
type Version = "v1" | "v2";
type Verdict = "pass" | "fail";
const MODES = [
  { id: "review", title: "Review", detail: "Overall usability" },
  { id: "tag", title: "Failure tags", detail: "Axial coding" },
  { id: "criterion", title: "Criterion", detail: "Grounding / R1" },
] as const;
const TAGS = [
  ["unnecessary-engagement", "Unnecessary engagement", "Irrelevant offers or continued engagement"],
  ["unsupported-claim", "Unsupported claim", "Unsupported facts, policies or commitments"],
  ["context-mismatch", "Context mismatch", "Misreads identity, intent or relationship"],
  ["not-ready-to-send", "Not ready to send", "Meta-commentary or role confusion"],
  ["too-long", "Too long", "Over 80 words without a valid exception"],
  ["wrong-language", "Wrong language", "Violates language requirements"],
] as const;

type Trace = {
  id: string; message: string; reply: string; review_note?: string | null;
  model?: string; language?: string; sender_type?: string; intent?: string;
  tone?: string; latency_ms?: number | null; input_tokens?: number | null;
  output_tokens?: number | null; facts?: string; instructions?: string;
};
type Queue = {
  trace: Trace | null;
  progress: { total: number; done: number; passed?: number; failed?: number; remaining?: number };
  rubric?: string; criterion?: string; rubricVersion?: string; labeler?: string;
};
type Context = { persona: string; spec: string };
type Reference = "rubric" | "persona" | "instructions" | "metadata";

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  if (data === null) throw new Error("Expected JSON. Check the review API and Vite proxy.");
  return data as T;
}
const post = (url: string, data: unknown) => request<{ok: boolean}>(url, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
});

function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    review: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 12 2 2 5-5M8 6h8M8 17h8"/></>,
    tag: <><path d="M3 3h8l10 10-8 8L3 11Z"/><circle cx="7.5" cy="7.5" r="1"/></>,
    criterion: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    refresh: <><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></>,
    check: <path d="m5 12 4 4L19 6"/>, close: <path d="m6 6 12 12M18 6 6 18"/>,
    book: <><path d="M12 5v15M3 4h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5v15h-5a4 4 0 0 0-4 2 4 4 0 0 0-4-2H3Z"/></>,
    arrow: <path d="M5 12h14m-6-6 6 6-6 6"/>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></>,
  };
  return <svg className="rd-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

// Old Makefile links still work, but all navigation is now in the UI.
function initialMode(): Mode {
  const p = new URLSearchParams(location.search);
  const m = p.get("mode");
  if (m === "tag" || m === "review" || m === "criterion") return m;
  return p.has("prompt") ? "review" : "criterion";
}
function initialVersion(): Version {
  return new URLSearchParams(location.search).get("prompt") === "v1" ? "v1" : "v2";
}

export default function App() {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [version, setVersion] = useState<Version>(initialVersion);
  const [locked, setLocked] = useState(false);
  const prompt = mode === "criterion" ? "v2" : version;
  const labeler = mode === "criterion" ? "me-r1" : prompt === "v1" ? "me" : "me-v2";
  return <div className="rd-shell">
    <header className="rd-topbar">
      <div className="rd-brand"><span className="rd-brand-icon">R<span>.</span></span><div><strong>Reply Desk</strong><small>Evaluation workspace</small></div></div>
      <nav className="rd-nav" aria-label="Review modes">
        {MODES.map(m => <button key={m.id} disabled={locked} className={mode === m.id ? "rd-nav-button active" : "rd-nav-button"} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}><Icon name={m.id}/><span>{m.title}</span></button>)}
      </nav>
      <div className="rd-config"><label htmlFor="rd-version">Prompt</label><select id="rd-version" value={prompt} disabled={locked || mode === "criterion"} onChange={e => setVersion(e.target.value as Version)}><option value="v1">V1</option><option value="v2">V2</option></select><span className="rd-labeler">{labeler}</span></div>
    </header>
    <Workspace key={`${mode}:${prompt}:${labeler}`} mode={mode} prompt={prompt} labeler={labeler} onLock={setLocked}/>
  </div>;
}

function Workspace({ mode, prompt, labeler, onLock }: { mode: Mode; prompt: Version; labeler: string; onLock: (value: boolean) => void }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [context, setContext] = useState<Context | null>(null);
  const [contextError, setContextError] = useState("");
  const [note, setNote] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [reference, setReference] = useState<Reference | null>(null);
  const [copied, setCopied] = useState("");
  const actionLock = useRef(false);
  const incomingRef = useRef<HTMLDivElement>(null);
  const replyRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const qs = new URLSearchParams({ prompt, labeler });
  const url = mode === "criterion" ? "/api/criterion/next" : `${mode === "tag" ? "/api/tag/next" : "/api/next"}?${qs}`;
  const trace = queue?.trace;
  const progress = queue?.progress;
  const total = Number(progress?.total ?? 0), done = Number(progress?.done ?? 0);
  const percent = total ? Math.min(100, Math.round(done / total * 100)) : 0;
  const left = Math.max(0, total - done);

  function accept(data: Queue) {
    setQueue(data); setNote(""); setTags([]); setCopied("");
    incomingRef.current?.scrollTo(0, 0); replyRef.current?.scrollTo(0, 0);
  }
  useEffect(() => {
    let active = true;
    request<Queue>(url).then(data => { if (active) accept(data); }).catch(e => { if (active) setError(String(e.message ?? e)); }).finally(() => { if (active) setBusy(false); });
    if (mode !== "criterion") request<Context>(`/api/context?prompt=${prompt}`).then(data => { if (active) setContext(data); }).catch(e => { if (active) setContextError(String(e.message ?? e)); });
    return () => { active = false; };
  }, [url, mode, prompt]);

  async function load() {
    if (actionLock.current) return;
    actionLock.current = true; setBusy(true); onLock(true); setError("");
    try { accept(await request<Queue>(url)); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { actionLock.current = false; setBusy(false); onLock(false); }
  }
  async function submit(verdict?: Verdict) {
    if (!trace || busy || actionLock.current) return;
    if (mode === "tag" && !tags.length) { setError("Select at least one failure mode."); return; }
    if (mode !== "tag" && !verdict) return;
    if (verdict === "fail" && !note.trim()) { setError("Write a short reason before marking Fail."); return; }
    actionLock.current = true; setBusy(true); onLock(true); setError("");
    try {
      if (mode === "criterion") await post("/api/criterion/label", { traceId: trace.id, verdict, note: note.trim() });
      else if (mode === "tag") await post("/api/tag", { trace_id: trace.id, labeler, prompt, modes: tags });
      else await post("/api/label", { trace_id: trace.id, labeler, prompt, verdict, note: note.trim() });
      // Clear the saved trace before fetching the next one; retrying a failed fetch
      // must not accidentally resubmit the previous annotation.
      setQueue(q => q ? { ...q, trace: null, progress: { ...q.progress, done: Number(q.progress.done) + 1 } } : null);
      setNote(""); setTags([]);
      accept(await request<Queue>(url));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { actionLock.current = false; setBusy(false); onLock(false); }
  }
  function toggleTag(id: string) { setTags(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id]); }
  useEffect(() => {
    function hotkey(e: KeyboardEvent) {
      if (reference || busy || !trace || e.repeat || !(e.metaKey || e.ctrlKey) || !e.shiftKey) return;
      const k = e.key.toLowerCase();
      if (mode === "tag" && e.key === "Enter") { e.preventDefault(); void submit(); }
      else if (mode !== "tag" && (k === "p" || k === "f")) { e.preventDefault(); void submit(k === "p" ? "pass" : "fail"); }
    }
    window.addEventListener("keydown", hotkey);
    return () => window.removeEventListener("keydown", hotkey);
  });
  useEffect(() => {
    const dialog = dialogRef.current;
    if (reference && dialog && !dialog.open) dialog.showModal();
    else if (!reference && dialog?.open) dialog.close();
  }, [reference]);
  async function copy(text: string, key: string) {
    try { await navigator.clipboard.writeText(text); setCopied(key); }
    catch { setError("Clipboard unavailable. Select and copy the text manually."); }
  }

  const refs: { id: Reference; title: string; text?: string }[] = [
    ...(mode === "criterion" ? [{ id: "rubric" as const, title: "Rubric R1", text: queue?.rubric }] : []),
    { id: "persona", title: "Persona", text: mode === "criterion" ? trace?.facts : context?.persona },
    { id: "instructions", title: mode === "criterion" ? "Instructions" : "Specification", text: mode === "criterion" ? trace?.instructions : context?.spec },
    { id: "metadata", title: "Trace metadata", text: trace ? Object.entries({ id: trace.id, model: trace.model, language: trace.language, sender: trace.sender_type, intent: trace.intent, tone: trace.tone, latency_ms: trace.latency_ms, input_tokens: trace.input_tokens, output_tokens: trace.output_tokens }).filter(([,v]) => v != null).map(([k,v]) => `${k}: ${v}`).join("\n") : undefined },
  ];
  const currentReference = refs.find(r => r.id === reference);
  const question = mode === "criterion" ? "Does the reply avoid unsupported claims?" : "Would you send this reply?";

  return <>
    <section className="rd-summary" aria-label="Queue progress">
      <div className="rd-summary-title"><span className="rd-eyebrow">{mode === "criterion" ? "Measure / R1" : mode === "tag" ? "Analyze / axial coding" : "Analyze / open coding"}</span><h1>{mode === "criterion" ? "Factual grounding" : mode === "tag" ? "Failure classification" : "Trace review"}</h1></div>
      <div className="rd-progress-group"><div className="rd-progress-label"><span><strong>{done}</strong> / {total} {mode === "tag" ? "tagged" : "reviewed"}</span><span>{percent}%</span></div><div className="rd-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><div style={{ width: `${percent}%` }}/></div></div>
      <div className="rd-summary-stat"><small>Remaining</small><strong>{left}</strong></div>
      {mode === "review" && <div className="rd-split-stats"><div><small>Pass</small><strong className="rd-green">{progress?.passed ?? 0}</strong></div><div><small>Fail</small><strong className="rd-red">{progress?.failed ?? 0}</strong></div></div>}
      <button className="rd-quiet rd-refresh" disabled={busy} onClick={() => void load()} title="Reload queue" aria-label="Reload queue"><Icon name="refresh"/></button>
    </section>
    <div className="rd-workspace">
      <div className="rd-card rd-message-card">
        <div className="rd-card-head"><span className="rd-index">01</span><h2>Incoming message</h2><button className="rd-quiet" disabled={!trace} title="Copy incoming message" onClick={() => trace && void copy(trace.message,"input")}><Icon name={copied === "input" ? "check" : "copy"}/></button></div>
        <div className="rd-meta">{trace ? [trace.language,trace.sender_type,trace.intent,trace.tone].filter(Boolean).map((v,i)=><span key={i}>{v}</span>) : <span>Source</span>}</div>
        <div ref={incomingRef} className="rd-content rd-scroll">{trace?.message ?? (busy ? "Loading trace…" : error ? "Unable to load trace. Retry the queue." : "No remaining traces in this queue.")}</div>
      </div>
      <div className="rd-card rd-message-card rd-output">
        <div className="rd-card-head"><span className="rd-index">02</span><h2>Generated reply</h2><button className="rd-quiet" disabled={!trace} title="Copy generated reply" onClick={() => trace && void copy(trace.reply,"output")}><Icon name={copied === "output" ? "check" : "copy"}/></button></div>
        <div className="rd-meta"><span>{prompt.toUpperCase()}</span>{trace?.model && <span title={trace.model}>{trace.model.split("/").at(-1)}</span>}{trace?.latency_ms != null && <span>{(trace.latency_ms/1000).toFixed(1)}s</span>}</div>
        <div ref={replyRef} className="rd-content rd-scroll">{trace?.reply ?? "—"}</div>
        <div className="rd-reference-strip"><Icon name="book"/><span>Reference</span><div className="rd-reference-buttons">{refs.map(r => <button key={r.id} disabled={!r.text} onClick={() => setReference(r.id)}>{r.title}</button>)}</div></div>
        {contextError && <div className="rd-context-error">Reference unavailable: {contextError}</div>}
      </div>
      <aside className="rd-card rd-annotation">
        <div className="rd-card-head"><span className="rd-index">03</span><h2>{mode === "tag" ? "Failure modes" : "Annotation"}</h2><span className="rd-reviewer">{labeler}</span></div>
        {error && <div className="rd-error" role="alert">{error}<button onClick={() => void load()} disabled={busy}>Reload</button></div>}
        {!trace && !busy && !error && queue ? <div className="rd-complete"><div className="rd-complete-icon"><Icon name="check"/></div><h3>Queue complete</h3><p>{done} of {total} processed. Choose another mode from the top bar.</p></div> : <>
          <div className="rd-annotation-body rd-scroll">
            {mode === "tag" ? <>
              <div className="rd-original-note"><span className="rd-eyebrow">Original review note</span><p>{trace?.review_note || "No note available."}</p></div>
              <div className="rd-tag-list">{TAGS.map(([id,title,detail]) => <label className={`rd-tag ${tags.includes(id) ? "selected" : ""}`} key={id}><input type="checkbox" checked={tags.includes(id)} onChange={() => toggleTag(id)} disabled={busy || !trace}/><span><strong>{title}</strong><small>{detail}</small></span></label>)}</div>
            </> : <>
              <div className="rd-question"><span className="rd-eyebrow">{mode === "criterion" ? "unsupported-claim / r1" : "Overall verdict"}</span><h3>{question}</h3><p>{mode === "criterion" ? "Ignore tone, language, length and engagement. Fail only for a material unsupported claim." : "Judge the entire reply against the persona and specification."}</p></div>
              <label className="rd-note-label" htmlFor="rd-note">Review note <span>Required for fail</span></label>
              <textarea id="rd-note" value={note} disabled={busy || !trace} onChange={e => setNote(e.target.value)} placeholder={mode === "criterion" ? "Identify the unsupported claim…" : "Describe what went wrong…"}/>
              <div className="rd-guidance">{mode === "criterion" ? "A reply may fail overall and still pass factual grounding." : "Leave the note blank for a clean pass."}</div>
            </>}
          </div>
          <div className="rd-actions">
            {mode === "tag" ? <><div className="rd-action-hint">{tags.length} selected</div><button className="rd-save" disabled={!trace || busy || !tags.length} onClick={() => void submit()}>Save tags & next <Icon name="arrow"/></button><small>Ctrl / ⌘ + Shift + Enter</small></> : <><div className="rd-verdicts"><button className="rd-pass" disabled={!trace || busy} onClick={() => void submit("pass")}><Icon name="check"/> Pass</button><button className="rd-fail" disabled={!trace || busy || !note.trim()} onClick={() => void submit("fail")}><Icon name="close"/> Fail</button></div><small>Ctrl / ⌘ + Shift + P / F</small></>}
          </div>
        </>}
      </aside>
    </div>
    <footer className="rd-footer"><span><i className={error ? "rd-status error" : "rd-status"}/> {busy ? "Working…" : error ? "Check queue" : "Review workspace"}</span><span className="rd-trace-id">{trace ? `Trace ${trace.id}` : "No active trace"}</span><span>{mode === "criterion" ? "Unreviewed V2 cohort · blind criterion labels" : "Saved directly to SQLite"}</span></footer>
    <dialog ref={dialogRef} className="rd-dialog" onClose={() => setReference(null)} onClick={e => { if(e.target === e.currentTarget) setReference(null); }}>
      <div className="rd-dialog-inner"><div className="rd-dialog-head"><h2>{currentReference?.title || "Reference"}</h2><button className="rd-quiet" aria-label="Close reference" onClick={() => setReference(null)}><Icon name="close"/></button></div><div className="rd-dialog-tabs">{refs.map(r => <button key={r.id} disabled={!r.text} className={reference===r.id?"active":""} onClick={() => setReference(r.id)}>{r.title}</button>)}</div><div className="rd-dialog-content rd-scroll">{currentReference?.text ?? "Reference unavailable."}</div></div>
    </dialog>
  </>;
}
