"use client";

import { useRef } from "react";

export interface TabItem<K extends string> {
  key: K;
  label: string;
  /** A count or short note after the label ("21 games"). */
  meta?: string;
}

/**
 * A tab list with the WAI-ARIA keyboard contract: one Tab stop, the arrow keys
 * move between tabs and select (automatic activation -- every panel here is
 * already loaded or cheap), Home and End jump to the ends. The chosen tab is
 * marked by a short lit bar, plus brighter and heavier type, so colour is never
 * the only cue.
 *
 * Panels are rendered by the caller with `<TabPanel tabsId={id} tab={key}>`;
 * the shared `id` (the caller's `useId()`) is what ties each panel's
 * `aria-labelledby` to its tab and each tab's `aria-controls` to its panel.
 */
export function Tabs<K extends string>({
  id: base,
  label,
  items,
  value,
  onChange,
  className = "",
}: {
  id: string;
  label: string;
  items: TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  className?: string;
}) {
  const refs = useRef(new Map<K, HTMLButtonElement>());

  const move = (to: number) => {
    const next = items[(to + items.length) % items.length];
    onChange(next.key);
    refs.current.get(next.key)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={`flex max-w-full gap-0.5 overflow-x-auto [scrollbar-width:none] sm:gap-1 ${className}`}
    >
      {items.map((item, i) => {
        const selected = item.key === value;
        return (
          <button
            key={item.key}
            ref={(el) => {
              if (el) refs.current.set(item.key, el);
              else refs.current.delete(item.key);
            }}
            id={tabId(base, item.key)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId(base, item.key)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.key)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") move(i + 1);
              else if (e.key === "ArrowLeft") move(i - 1);
              else if (e.key === "Home") move(0);
              else if (e.key === "End") move(items.length - 1);
              else return;
              e.preventDefault();
            }}
            className={`relative flex h-12 lap:h-control shrink-0 items-center gap-2 px-3 text-[15.5px] lap:text-note whitespace-nowrap hover:transition-colors first:pl-0 ${
              selected ? "font-semibold" : "text-soft hover:text-lit"
            }`}
          >
            {item.label}
            {item.meta && <span className="type-small font-[420] text-mute max-sm:hidden">{item.meta}</span>}
            {selected && <span aria-hidden className="absolute bottom-1.5 lap:bottom-0.5 left-1/2 h-[3px] w-[18px] -translate-x-1/2 rounded-full bg-lit" />}
          </button>
        );
      })}
    </div>
  );
}

const tabId = (base: string, key: string) => `${base}-tab-${key}`;
const panelId = (base: string, key: string) => `${base}-panel-${key}`;

/** A tab's panel, tied to its tab by the `id` both were given. */
export function TabPanel({
  tabsId,
  tab,
  children,
  className = "",
}: {
  tabsId: string;
  tab: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="tabpanel" id={panelId(tabsId, tab)} aria-labelledby={tabId(tabsId, tab)} tabIndex={0} className={className}>
      {children}
    </div>
  );
}
