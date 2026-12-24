/** One big number and what it is, for a `<dl>` of a few of them. The number leads; its label is under it. */
export function Figure({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col-reverse justify-end ${className}`}>
      <dt className="mt-1.5 text-[14px] leading-[18px] text-mute">{label}</dt>
      <dd className="type-big text-[28px] whitespace-nowrap">{children}</dd>
    </div>
  );
}
