import type { ReactNode } from "react";

/** A page that is read: what each part is about, and across from it what there is to say. */
export function Facts({ facts }: { facts: readonly { name: string; say: ReactNode }[] }) {
  return (
    <dl className="mt-6 mb-12 max-w-[56em] border-b border-line lap:mb-9 lap:leading-5">
      {facts.map(({ name, say }) => (
        <div key={name} className="grid gap-x-8 gap-y-1 border-t border-line py-4 md:grid-cols-[190px_minmax(0,1fr)] lap:py-3">
          <dt className="font-semibold">{name}</dt>
          <dd className="text-soft [&>p+p]:mt-2.5">{say}</dd>
        </div>
      ))}
    </dl>
  );
}
