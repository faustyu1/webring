import { useState } from "react";

interface SiteIconProps {
  url: string;
  title: string;
  size?: "sm" | "md";
  dimmed?: boolean;
}

function getDirectFavicon(siteUrl: string): string | null {
  try {
    const u = new URL(siteUrl);
    if (u.hostname.endsWith(".invalid") || u.hostname === "example.com") {
      return null;
    }
    return `${u.origin}/favicon.ico`;
  } catch {
    return null;
  }
}

export function SiteIcon({ url, title, size = "md", dimmed = false }: SiteIconProps) {
  const faviconUrl = getDirectFavicon(url);
  const [failed, setFailed] = useState(!faviconUrl);

  const boxClass = size === "sm" ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]";
  const letter = (title.trim()[0] || "?").toUpperCase();

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[4px] border border-neutral-800 bg-neutral-900 font-mono font-medium text-neutral-400 select-none ${boxClass} ${
        dimmed ? "opacity-45 grayscale" : ""
      }`}
    >
      {!failed && faviconUrl ? (
        <img
          src={faviconUrl}
          alt=""
          className="h-full w-full object-contain p-[2px]"
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{letter}</span>
      )}
    </span>
  );
}
