import { FIELD } from "./buttons";
import { Icon } from "./Icon";

/**
 * A native select in the look of a field. Native on purpose: the browser's own list keeps the
 * keyboard, the screen reader and a phone's wheel; only the closed control is drawn here.
 */
export function Select({
  label,
  className = "",
  children,
  ...rest
}: {
  /** Read by a screen reader. What is chosen names itself on screen. */
  label: string;
  className?: string;
} & Omit<React.ComponentProps<"select">, "aria-label" | "className">) {
  return (
    <span className={`relative inline-flex min-w-0 ${className}`}>
      <select aria-label={label} className={`${FIELD} w-full cursor-pointer appearance-none truncate pr-9 lap:pr-7`} {...rest}>
        {children}
      </select>
      <Icon name="chevronDown" size={14} className="pointer-events-none absolute top-1/2 right-3 lap:right-2 -translate-y-1/2 text-mute" />
    </span>
  );
}
