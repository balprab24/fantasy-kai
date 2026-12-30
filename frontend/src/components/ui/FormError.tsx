import { Icon } from "./Icon";

/** Why the form did not go through, said where it was sent from and announced at once. */
export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex gap-2.5 text-text lap:gap-2">
      <Icon name="alert" size={20} className="mt-0.5 text-lit" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
