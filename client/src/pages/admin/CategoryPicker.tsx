import { Check } from "lucide-react";
import type { Category } from "@shared/types";
import { cx } from "@/lib/format";
import { useT } from "./i18n";

/**
 * Pick any number of categories and subcategories. Each main category is a row:
 * its own chip, then its subcategories. Picking a subcategory also counts the
 * product in the category above it on the store.
 */
export function CategoryPicker({ categories, value, onChange, compact }: { categories: Category[]; value: number[]; onChange: (ids: number[]) => void; compact?: boolean }) {
  const t = useT();
  const mains = categories.filter((c) => !c.parentId);
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const chip = (c: Category, sub?: boolean) => {
    const on = value.includes(c.id);
    return (
      <button key={c.id} type="button" onClick={() => toggle(c.id)} aria-pressed={on}
        className={cx("inline-flex items-center gap-1 rounded-full border transition",
          compact ? "h-7 px-2.5 text-[12px]" : "h-8 px-3 text-[13px]",
          sub ? "font-medium" : "font-semibold",
          on ? "border-pink bg-pink text-white" : sub ? "border-ink/10 bg-white text-ink-soft hover:border-pink/50" : "border-ink/15 bg-white text-ink hover:border-pink/50")}>
        {on && <Check size={12} strokeWidth={3} />}{c.name}
      </button>
    );
  };
  if (!mains.length) return <p className="text-[13px] text-ink-mute">{t("No categories yet. Add them in Categories and brands.")}</p>;
  return (
    <div className={cx("grid", compact ? "gap-1.5" : "gap-2")}>
      {mains.map((m) => {
        const subs = categories.filter((c) => c.parentId === m.id);
        return (
          <div key={m.id} className="flex flex-wrap items-center gap-1.5">
            {chip(m)}
            {subs.length > 0 && <span className="mx-0.5 h-4 w-px bg-ink/15" />}
            {subs.map((s) => chip(s, true))}
          </div>
        );
      })}
    </div>
  );
}
