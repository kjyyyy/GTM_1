"use client";

import { type FormEvent, useState } from "react";
import type { Signal, SignalReport, TechStackEntry } from "@signal-engine/core";

const CATEGORY_CLASS: Record<string, string> = {
  hiring: "hiring",
  tech: "tech",
  growth: "growth",
  risk: "risk",
};

function SignalCard({ signal }: { signal: Signal }) {
  const pct = Math.round(signal.confidence * 100);
  return (
    <div className="card">
      <div className="card-head">
        <span className={`badge ${CATEGORY_CLASS[signal.category] ?? ""}`}>{signal.category}</span>
        <span className="type">{signal.type.replace(/_/g, " ")}</span>
        <span className="conf">{pct}% confidence</span>
      </div>
      <p className="summary">{signal.summary}</p>
      <div className="bar">
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="evidence">
        Source:{" "}
        <a href={signal.evidence.url} target="_blank" rel="noopener noreferrer">
          {signal.evidence.connector}
        </a>{" "}
        — {signal.evidence.snippet}
      </div>
    </div>
  );
}

function TechChip({ entry }: { entry: TechStackEntry }) {
  return (
    <span className="chip">
      {entry.name}
      <small>{entry.category}</small>
    </span>
  );
}

export default function Home() {
  const [domain, setDomain] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<SignalReport | null>(null);

  async function analyze(event: FormEvent): Promise<void> {
    event.preventDefault();
    const value = domain.trim().toLowerCase();
    if (!value) return;

    setLoading(true);
    setError(null);
    setReport(null);

    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain: value }),
      });

      if (res.status === 429) {
        setError("Rate limited — please wait a moment and try again.");
        return;
      }
      if (res.status === 400) {
        setError("That doesn't look like a valid domain (try e.g. vercel.com).");
        return;
      }
      if (!res.ok) {
        setError("Something went wrong analyzing that domain.");
        return;
      }

      const data = (await res.json()) as SignalReport;
      setReport(data);
    } catch {
      setError("Network error — could not reach the signal engine.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="wrap">
      <div className="brand">
        <span className="dot" />
        Signal Engine
      </div>
      <h1>Real-time B2B buying signals</h1>
      <p className="sub">
        Enter a company domain. The engine collects public data (job postings, tech stack) and
        returns evidence-backed signals — every signal links to the source it came from.
      </p>

      <form className="form" onSubmit={analyze}>
        <input
          type="text"
          placeholder="acme.com"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" disabled={loading}>
          {loading ? <span className="spinner" /> : null}
          {loading ? "Analyzing…" : "Analyze"}
        </button>
      </form>
      <div className="hint">Try a company that uses Greenhouse, Lever, or Ashby for hiring.</div>

      {error ? <div className="error">{error}</div> : null}

      {report ? (
        <div className="results">
          <section>
            <h2 className="section-title">
              Signals ({report.signals.length}) · {report.target.domain}
            </h2>
            {report.signals.length > 0 ? (
              <div className="cards">
                {report.signals.map((signal, i) => (
                  <SignalCard key={`${signal.type}-${i}`} signal={signal} />
                ))}
              </div>
            ) : (
              <div className="empty">
                No buying signals detected from public data right now. Tech stack may still appear
                below.
              </div>
            )}
          </section>

          {report.techStack.length > 0 ? (
            <section>
              <h2 className="section-title">Tech stack ({report.techStack.length})</h2>
              <div className="chips">
                {report.techStack.map((entry) => (
                  <TechChip key={entry.name} entry={entry} />
                ))}
              </div>
            </section>
          ) : null}

          {report.errors.length > 0 ? (
            <section>
              <h2 className="section-title">Source notes</h2>
              <div className="chips">
                {report.errors.map((err) => (
                  <span className="chip" key={err.connector}>
                    {err.connector}
                    <small>unavailable</small>
                  </span>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      <div className="foot">
        Powered by the open-source signal engine. Programmatic access:{" "}
        <code>POST /api/analyze</code> with an <code>x-api-key</code> header. Embed anywhere with{" "}
        <code>&lt;script src=&quot;/widget.js&quot;&gt;&lt;/script&gt;</code>.
      </div>
    </main>
  );
}
