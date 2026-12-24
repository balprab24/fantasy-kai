import Link from "next/link";
import { MORE_NAV } from "@/components/shell/nav";
import { Icon } from "@/components/ui/Icon";
import { PageHead } from "@/components/ui/PageHead";

/** The pages a phone's tab bar has no room for. A desktop has them all across the top. */
export default function MorePage() {
  return (
    <div className="page-width">
      <PageHead title="More" />
      <ul className="mt-5 max-w-[44em] border-b border-line">
        {MORE_NAV.map(({ label, href, about }) => (
          <li key={href} className="border-t border-line">
            <Link href={href} className="flex items-center justify-between gap-3.5 py-4 hover:transition-colors hover:text-lit">
              <span className="min-w-0">
                <span className="type-row block text-[20px]">{label}</span>
                <span className="block text-[15.5px] leading-[22px] text-soft">{about}</span>
              </span>
              <Icon name="chevronRight" className="text-mute" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
