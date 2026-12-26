/**
 * The product's icon set: a dozen hand-drawn strokes on a 24px grid, inline so
 * there is no dependency and no request. Decorative by default -- every icon
 * sits next to text, or next to an `sr-only` label, that says what it means.
 */

const PATHS = {
  teams: "M12 3.5 19 6v5.5c0 4.2-3 7.4-7 9-4-1.6-7-4.8-7-9V6l7-2.5ZM9 12l2 2 4-4",
  rankings: "M5 19V13M10 19V9M15 19v-4M20 19V5M3 19.5h18",
  week: "M6 6h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM4 11h16M8.5 3.5v4M15.5 3.5v4",
  injuries: "M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19ZM12 4.5v15M4.5 12h15",
  more: "M3.9 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M10.4 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M16.9 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0",
  games: "M3 13a9 5.5 0 1 0 18 0a9 5.5 0 1 0-18 0M7.5 13a4.5 2.2 0 1 0 9 0a4.5 2.2 0 1 0-9 0M5 9V4M19 9V4M12 7.5V3",
  // A kick through the uprights.
  streamers: "M6 3v9h12V3M12 12v8.5M9 20.5h6",
  scoring: "M5 6h9M18 6h1M5 12h3M12 12h7M5 18h11M20 18h-1M16 4v4M10 10v4M18 16v4",
  rain: "M8 4 5 11M14 4l-3 7M20 4l-3 7M10 14l-3 7M16 14l-3 7",
  wind: "M3 9h11a3 3 0 1 0-2.8-4M3 14h15a3 3 0 1 1-2.8 4M3 19h7",
  close: "M6 6l12 12M18 6 6 18",
  chevronDown: "M6 9.5l6 6 6-6",
  chevronLeft: "M14.5 5.5L8 12l6.5 6.5",
  chevronRight: "M9.5 5.5L16 12l-6.5 6.5",
  alert: "M12 8.5v4.5M12 16.3v.2M10.3 4.3 2.9 17.4a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.6v.2",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 20,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
