// «إضافة طلبة» (PHASE-R R6, design v2 Main `add` / `paste`). Pure, unit-tested in unit/quick-add.test.ts.
// The checks themselves (name, Egyptian mobile, a number a student already has) run on the server
// (POST /admin/students/quick, dry_run for the list's statuses), so the two never disagree.

export type PastedLine = { line: string; full_name: string; phone: string };

/** One student per line, «الاسم والموبايل» in any order, as pasted from WhatsApp or Excel. */
export function parseLines(text: string): PastedLine[] {
  return text
    .split("\n")
    .filter((t) => t.trim())
    .map((line) => {
      const match = line.match(/[+\d٠-٩][\d٠-٩\s-]{5,}/);
      const phone = match ? match[0].trim() : "";
      const full_name = (match ? line.replace(match[0], " ") : line).replace(/[\t,،;:|-]+/g, " ").replace(/\s+/g, " ").trim();
      return { line, full_name, phone };
    });
}

/** The save button: «ضيفي 2 طلبة وسيبي 2 للمراجعة», or why it can't save yet. */
export function saveAllLabel(ready: number, total: number): string {
  if (!ready) return "لسه مفيش حد جاهز";
  const who = ready === 1 ? "طالب واحد" : ready === 2 ? "طالبين" : `${ready} طلبة`;
  return ready < total ? `ضيفي ${who} وسيبي ${total - ready} للمراجعة` : `ضيفي ${who}`;
}

/** The design's sample, for «جربي بمثال». */
export const SAMPLE_LIST = "ملك إيهاب 0100 000 0021\nيحيى سامح 01000000022\nمريم عادل 0100 000 0008\nجنى حسام";
