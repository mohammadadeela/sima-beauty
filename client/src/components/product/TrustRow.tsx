import { BadgeCheck, Banknote, Truck } from "lucide-react";
import { cx, money } from "@/lib/format";
import { useSettings } from "@/lib/queries";

/**
 * The three promises under the buy button: original, delivery, cash on delivery.
 * One soft pink card split in three, a fine pink icon over a short title and a
 * line under it. (The shop takes no returns or exchanges, so none is promised.)
 */
export function TrustRow({ className }: { className?: string }) {
  const s = useSettings();
  const cur = s?.currency || "₪";
  const items = [
    { icon: BadgeCheck, title: "100% Original", text: "From authorised distributors" },
    { icon: Truck, title: "Fast delivery", text: s?.freeShippingOn ? `Across Palestine, free over ${money(s.freeShippingOver, cur)}` : "Across Palestine" },
    { icon: Banknote, title: "Cash on delivery", text: "Shop with confidence" },
  ];
  return (
    <ul className={cx("grid grid-cols-3 rounded-[1.6rem] bg-gradient-to-b from-white to-blush-soft px-1.5 py-5 ring-1 ring-pink/10 sm:px-3 sm:py-6", className)}>
      {items.map((it, i) => (
        <li key={it.title} className={cx("flex flex-col items-center px-1.5 text-center sm:px-3", i > 0 && "border-l border-pink/20")}>
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-pink/10 text-pink sm:h-14 sm:w-14">
            <it.icon size={26} strokeWidth={1.5} />
          </span>
          <p className="mt-3 text-[13.5px] font-semibold leading-tight text-ink sm:text-[15.5px]">{it.title}</p>
          <p className="mt-1 text-[12px] leading-snug text-ink-mute sm:text-[13.5px]">{it.text}</p>
        </li>
      ))}
    </ul>
  );
}
