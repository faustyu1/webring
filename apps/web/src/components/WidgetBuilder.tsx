import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface WidgetBuilderProps {
  siteKey: string;
  ringName?: string;
}

export function WidgetBuilder({ siteKey, ringName = "Webring" }: WidgetBuilderProps) {
  const [mode, setMode] = useState<"html" | "script" | "iframe">("html");
  const [copied, setCopied] = useState(false);

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3001";

  const snippets = {
    html: `<a href="${origin}/go/${siteKey}/prev">←</a> · <a href="${origin}">${ringName}</a> · <a href="${origin}/go/${siteKey}/next">→</a>`,
    script: `<script src="${origin}/widget.js" defer></script>\n<webring-widget key="${siteKey}" theme="dark"></webring-widget>`,
    iframe: `<iframe src="${origin}/embed/${siteKey}?theme=dark" width="320" height="44" style="border:0" loading="lazy"></iframe>`,
  };

  const copyCode = async () => {
    await navigator.clipboard.writeText(snippets[mode]);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-2.5 rounded-md border border-neutral-800 bg-[#121212] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1 text-xs">
          {(["html", "script", "iframe"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`cursor-pointer rounded px-2 py-1 transition ${
                mode === m
                  ? "bg-neutral-100 text-neutral-950"
                  : "text-neutral-400 hover:text-neutral-100"
              }`}
            >
              {m === "html" ? "HTML" : m === "script" ? "Widget JS" : "Iframe"}
            </button>
          ))}
        </div>

        <button type="button" onClick={copyCode} className="wr-btn wr-btn-sm">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>

      <pre className="overflow-x-auto rounded border border-neutral-800 bg-[#0a0a0a] p-2.5 text-xs text-neutral-200">
        <code>{snippets[mode]}</code>
      </pre>
    </div>
  );
}
