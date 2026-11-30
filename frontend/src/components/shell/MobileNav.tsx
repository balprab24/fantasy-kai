"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import { AccountButton } from "./AccountButton";
import { PRIMARY_NAV, isActive } from "./nav";

/**
 * Below lg there is no rail, and this menu carries every section and the
 * account (from sm to lg the bar links the sections too; below sm it holds
 * only the wordmark and this button).
 *
 * A native `<dialog>` opened with `showModal()`, which is what makes it
 * correct for free: focus moves into it and cannot Tab out, Escape closes it,
 * the page behind becomes inert, and focus returns to the menu button on
 * close. Every one of those is a bug to write by hand.
 */
export function MobileNav() {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  const pathname = usePathname();

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
        className="-mr-2 flex size-11 items-center justify-center rounded-control text-mute hover:text-ink"
      >
        <Icon name="menu" />
        <span className="sr-only">Open menu</span>
      </button>

      <dialog
        ref={dialog}
        aria-label="Menu"
        // A click on the backdrop lands on the dialog element itself; a click
        // on anything inside it lands on a descendant.
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="m-0 ml-auto h-dvh max-h-none w-[min(320px,86vw)] max-w-none flex-col border-l border-line bg-surface text-ink backdrop:bg-scrim open:flex"
      >
        <div className="flex h-14 items-center justify-between px-4">
          <span className="type-heading text-ink">Menu</span>
          <button
            type="button"
            onClick={close}
            className="-mr-2 flex size-11 items-center justify-center rounded-control text-mute hover:text-ink"
          >
            <Icon name="close" />
            <span className="sr-only">Close menu</span>
          </button>
        </div>
        <nav aria-label="Sections" className="px-2">
          <ul>
            {PRIMARY_NAV.map((item) => {
              const active = isActive(item.href, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={close}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-12 items-center gap-3 rounded-control px-2 text-base transition-colors hover:bg-well ${
                      active ? "font-semibold text-ink" : "text-mute"
                    }`}
                  >
                    <Icon name={item.icon} size={20} className={active ? "text-energy-text" : "text-faint"} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="mt-auto border-t border-line p-2">
          <AccountButton block onNavigate={close} />
        </div>
      </dialog>
    </>
  );
}
