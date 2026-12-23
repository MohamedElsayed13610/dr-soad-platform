import Link from "next/link";
import type { ReactNode } from "react";
import { MapPin, Phone } from "lucide-react";
import { morphCard } from "@/lib/motion";
import { pairBackground, type ObjectPair } from "@/lib/object-palette";
import { percentLabel, scoreFill } from "@/lib/objects";
import { cn } from "@/lib/utils";

export type StudentFolderProps = {
  name: string;
  phone?: string;
  address?: string;
  /** The tab: the student's group, or a word such as «من غير جروب». */
  groupName: string;
  pair: ObjectPair;
  /** On the paper sheet: their sticker name or «لسه بادئ». */
  sticker: string;
  /** The level chip on the sheet (their average %), or null before any score. */
  level: number | null;
  /** Something the teacher must see (subscription ended, account off): shown on the sheet in red, in the
   *  sticker's place. */
  note?: ReactNode;
  /** Opens the student's file… */
  href?: string;
  /** …or, in selection mode, picks the folder (a check badge shows). */
  selected?: boolean;
  onToggle?: () => void;
  /** Its place in the grid, for the staggered entrance (≤ 12 staggered). */
  index?: number;
  /** The page it opens has a hero with the same `morphName`: the card grows into it (R5.4). */
  morph?: string;
  className?: string;
};

/** A student as a folder (design v2 Main `students`, PHASE-R R5.3): tab with the group name, a paper
 *  sheet with the sticker name and level chip, the front flap with name, phone and address. The sheet
 *  lifts and the flap tilts on hover / focus. A link to the file, or a toggle in selection mode. */
export function StudentFolder({ name, phone, address, groupName, pair, sticker, level, note, href, selected, onToggle, index = 0, className, morph }: StudentFolderProps) {
  const body = (
    <>
      <span aria-hidden className="absolute right-0 top-0 h-11 w-[54%] rounded-t-2xl" style={{ background: pair.deep }} />
      <span aria-hidden className="absolute inset-x-0 bottom-0 top-[30px] rounded-[18px_0_22px_22px] shadow-[var(--fsh)]" style={{ background: pair.deep }} />
      <span aria-hidden className="ds-fold-sheet2 absolute left-[22px] right-6 top-[38px] h-20 rotate-[1.4deg] rounded-[10px] bg-obj-paper-2" />
      <span className="absolute right-4 top-[5px] w-[calc(54%-28px)] truncate text-[13px] font-semibold text-white">{groupName}</span>
      <span className="ds-fold-sheet absolute inset-x-3.5 top-[42px] flex h-[130px] items-start justify-between gap-2 rounded-[10px] bg-obj-paper px-3 py-[9px] text-obj-paper-ink">
        {note ? (
          <span className="truncate text-[13px] font-bold leading-[26px] text-[#B3261E]">{note}</span>
        ) : (
          <span className="truncate text-[13px] font-semibold leading-[26px]">{sticker}</span>
        )}
        <strong dir="ltr" className="shrink-0 rounded-[9px] px-[9px] font-num text-lg font-bold leading-[26px]" style={{ background: scoreFill(level) }}>
          {percentLabel(level)}
        </strong>
      </span>
      <span
        className="ds-fold-front absolute inset-x-0 bottom-0 top-[88px] flex flex-col justify-end gap-[5px] rounded-[8px_8px_22px_22px] px-[18px] pb-4 pt-3.5 text-white shadow-[inset_0_2px_0_rgb(255_255_255/0.26),0_-6px_14px_rgb(0_0_0/0.22)]"
        style={{ background: pairBackground(pair) }}
      >
        <span className="truncate font-display text-[25px] leading-[1.3]">{name}</span>
        {phone ? (
          <span className="flex items-center gap-2 text-sm">
            <Phone size={16} aria-hidden className="shrink-0" />
            <span dir="ltr" className="truncate">{phone}</span>
          </span>
        ) : null}
        {address ? (
          <span className="flex items-center gap-2 text-sm">
            <MapPin size={16} aria-hidden className="shrink-0" />
            <span className="truncate">{address}</span>
          </span>
        ) : null}
      </span>
      {selected ? (
        <span aria-hidden className="absolute -left-1.5 top-[34px] grid size-[34px] place-items-center rounded-full bg-accent text-[19px] font-bold text-on-accent">✓</span>
      ) : null}
    </>
  );
  const shell = "ds-fold relative block h-[236px] w-full rounded-[18px] text-right";
  return (
    <div className={cn("ds-card-rise", className)} style={{ animationDelay: `${Math.min(index, 12) * 0.05}s` }}>
      {onToggle ? (
        <button type="button" aria-pressed={!!selected} aria-label={`${name}، ${groupName}`} onClick={onToggle} className={shell}>
          {body}
        </button>
      ) : (
        <Link href={href ?? "#"} onClick={morph ? morphCard(morph) : undefined} aria-label={`ملف ${name}، ${groupName}`} className={shell}>
          {body}
        </Link>
      )}
    </div>
  );
}
