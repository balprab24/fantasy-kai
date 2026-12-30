import Link from "next/link";
import { Brand } from "@/components/shell/Brand";
import { BUTTON_SECONDARY } from "@/components/ui/buttons";

/** An address with nothing behind it. Next's own answer is a black page in another font. */
export default function NotFound() {
  return (
    <div className="page-width">
      <div className="flex h-14 items-center min-[48rem]:h-16">
        <Brand />
      </div>
      <main className="pt-4 pb-16 min-[48rem]:pt-14">
        <h1 className="type-title">There’s nothing here.</h1>
        <p className="mt-3 text-[17px] leading-[26px] text-soft">The address may be old, or have a typo in it.</p>
        <Link href="/" className={`mt-7 ${BUTTON_SECONDARY}`}>
          Go to Fantasy Kai
        </Link>
      </main>
    </div>
  );
}
