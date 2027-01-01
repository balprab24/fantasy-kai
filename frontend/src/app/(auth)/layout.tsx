import { Attribution } from "@/components/Attribution";
import { Brand } from "@/components/shell/Brand";
import { ThemeSwitch } from "@/components/ui/ThemeSwitch";

/**
 * Sign in and sign up: the form over the country at night, seen low from the Rockies
 * (docs/kai/design/SignUp-1440.webp and SignUp-390.webp). From lg the picture is the whole page and
 * the form stands in its dark left side; below that it is a strip on top.
 *
 * The picture is decoration. Its lit stadiums are drawn into the file, so nothing here says they are
 * this week's. It lives in the layout so that going from one form to the other leaves it where it is.
 *
 * On a light page the form's side is light, and the night starts at an edge instead of fading in. What is
 * written over the picture stays the dark palette's.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="@container flex min-h-dvh flex-col">
      <div className="relative flex-1 overflow-hidden lg:flex lg:min-h-[clamp(900px,56.25cqw,1100px)] lg:flex-none lg:flex-col">
        <div aria-hidden className="relative h-[min(53.85cqw,320px)] overflow-hidden lg:absolute lg:inset-0 lg:h-auto">
          {/* eslint-disable-next-line @next/next/no-img-element -- our own file, already sized and compressed */}
          <img
            src="/map/low.webp"
            alt=""
            className="absolute top-[-13.3cqw] left-[-45.1cqw] w-[145.1cqw] max-w-none lg:inset-0 lg:size-full lg:object-cover lg:object-[60%_100%]"
          />
          <div className="absolute inset-0 bg-[linear-gradient(transparent_60%,var(--night))] in-data-[theme=light]:max-lg:bg-none lg:bg-[linear-gradient(90deg,var(--night)_30%,transparent_58%)] in-data-[theme=light]:lg:bg-[linear-gradient(90deg,var(--night)_56%,transparent_56%)]" />
        </div>
        <header className="absolute inset-x-0 top-0 z-10">
          <div className="auth-width flex h-14 items-center justify-between lg:h-[76px]">
            <span data-theme="dark" className="lg:hidden">
              <Brand large />
            </span>
            <span className="max-lg:hidden">
              <Brand large />
            </span>
            <div data-theme="dark">
              <ThemeSwitch className="max-lg:hidden" />
            </div>
          </div>
        </header>
        <main className="auth-width relative w-full pt-3.5 lg:flex lg:flex-1 lg:items-center lg:pt-[76px] lg:pb-[70px]">
          {children}
        </main>
      </div>
      <Attribution width="auth-width" />
    </div>
  );
}
