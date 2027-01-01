/**
 * The product's icon set: a few hand-drawn strokes on a 24px grid, inline so
 * there is no dependency and no request. Decorative by default -- every icon
 * sits next to text, or next to an `sr-only` label, that says what it means.
 */

const PATHS = {
  rain: "M8 4 5 11M14 4l-3 7M20 4l-3 7M10 14l-3 7M16 14l-3 7",
  wind: "M3 9h11a3 3 0 1 0-2.8-4M3 14h15a3 3 0 1 1-2.8 4M3 19h7",
  close: "M6 6l12 12M18 6 6 18",
  chevronDown: "M6 9.5l6 6 6-6",
  chevronLeft: "M14.5 5.5L8 12l6.5 6.5",
  chevronRight: "M9.5 5.5L16 12l-6.5 6.5",
  alert: "M12 8.5v4.5M12 16.3v.2M10.3 4.3 2.9 17.4a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z",
  plus: "M12 5v14M5 12h14",
  refresh: "M20 11a8 8 0 0 0-14.6-3.4M4.6 3.6v4.2h4.2M4 13a8 8 0 0 0 14.6 3.4M19.4 20.4v-4.2h-4.2",
  upload: "M12 16V4.5M7 9l5-4.8L17 9M4 19.5h16",
  settings: "M3.5 8h9M17.5 8h3M3.5 16h3M11.5 16h9M15 5.5v5M9 13.5v5",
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
