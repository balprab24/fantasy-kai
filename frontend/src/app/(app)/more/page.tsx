import Link from "next/link";
import { MORE_NAV } from "@/components/shell/nav";
import { Icon } from "@/components/ui/Icon";
import { PageHead } from "@/components/ui/PageHead";
import { ThemeSwitch } from "@/components/ui/ThemeSwitch";

/** Not in the nav: they open signed out too, and nobody comes for them often. */
const ACCOUNT = [
  { label: "Privacy", href: "/privacy", about: "What we keep, where and why" },
  { label: "Delete account", href: "/delete-account", about: "Your leagues, your scoring and your email" },
];

/** The pages a phone's tab bar has no room for, and the theme. A desktop has them all across the top. */
export default function MorePage() {
  return (
    <div className="page-width">
      <PageHead title="More" />
      <ul className="mt-5 lap:mt-5 max-w-[44em] border-b border-line">
        {[...MORE_NAV, ...ACCOUNT].map(({ label, href, about }) => (
          <li key={href} className="border-t border-line">
            <Link href={href} className="flex items-center justify-between gap-3.5 py-4 lap:py-3 hover:transition-colors hover:text-lit">
              <span className="min-w-0">
                <span className="type-row block text-[20px] lap:text-part">{label}</span>
                <span className="block text-[15.5px] leading-[22px] lap:text-note lap:leading-[1.4] text-soft">{about}</span>
              </span>
              <Icon name="chevronRight" className="text-mute" />
            </Link>
          </li>
        ))}
      </ul>
      <section aria-labelledby="theme" className="flex max-w-[44em] flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line py-4 lap:py-3 lg:hidden">
        <div>
          <h2 id="theme" className="type-row text-[20px] lap:text-part">
            Theme
          </h2>
          <p className="text-[15.5px] leading-[22px] lap:text-note lap:leading-[1.4] text-soft">Auto follows this device</p>
        </div>
        <ThemeSwitch />
      </section>
    </div>
  );
}
