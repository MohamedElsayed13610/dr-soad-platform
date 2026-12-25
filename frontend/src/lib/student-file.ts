// The admin student file (PHASE-R R6, design v2 Main `student`): the words and numbers of its blocks.
// Pure, unit-tested in unit/student-file.test.ts.
import { STAGE_LABEL } from "@/lib/courses";
import { isStrong } from "@/lib/thresholds";
import type { StudentFile, StudentOverview } from "@/lib/types";

const pc = (v: number | null | undefined) => (v == null ? "–" : `${v}%`);

/** Under the big number. */
export function levelWord(average: number | null): string {
  if (average == null) return "لسه من غير امتحانات";
  return average >= 80 ? "متفوق" : average >= 50 ? "ماشي كويس" : "محتاج متابعة";
}

/** The handwritten line under the chips: the last change, the strongest lesson and what to review. */
export function fileNote(name: string, file: StudentFile): string {
  const first = name.trim().split(/\s+/)[0] || name;
  if (file.average == null) return `${first} لسه في الأول. كويز صغير هيوريكي البداية منين.`;
  const change = file.last_change;
  const said = change == null || change === 0 ? "" : change < 0 ? `آخر امتحان نزل ${-change} درجة. ` : `آخر امتحان طلع ${change} درجة. `;
  const ranked = [...file.lessons].sort((a, b) => b.percentage - a.percentage);
  if (ranked.length < 2) return said ? said.trim() : `متوسطه ${file.average}%.`;
  // Foundation rule 1.3.5: a lesson under 50% is never «أقوى درس».
  const strong = isStrong(ranked[0]!.percentage) ? ranked[0]! : null;
  const weak = ranked.slice(-2).reverse().filter((l) => l.lesson_id !== strong?.lesson_id && l.percentage < 80);
  const review = weak.map((l, i) => (i ? `و${l.title}` : l.title)).join(" ");
  if (!strong) return `${said}المراجعة المطلوبة على ${review}.`;
  if (!weak.length) return `${said}أقوى درس ${strong.title}، ومستواه كويس في كل الدروس.`;
  return `${said}أقوى درس ${strong.title}، والمراجعة المطلوبة على ${review}.`;
}

export type FileKpi = { name: string; value: string; note: string; tone: "muted" | "good" | "bad" };

export function fileKpis(data: Pick<StudentOverview, "points"> & { group?: StudentOverview["group"] }, file: StudentFile): FileKpi[] {
  const change = file.last_change;
  // Foundation rule 1.3.11: the group page's number, over the group's stage, beside hers on the same
  // exams; with under two students tested there is nothing to compare with.
  const stage = data.group?.stage ? STAGE_LABEL[data.group.stage] : null;
  const mine = file.stage_average !== undefined ? file.stage_average : file.average;
  const answered = file.correct + file.wrong;
  return [
    {
      name: stage ? `متوسط الجروب في ${stage}` : "متوسط الجروب",
      value: pc(file.group_average),
      note: file.group_average == null ? (file.average == null ? "مفيش امتحانات" : "مفيش حد تاني امتحن") : `الطالب ${pc(mine)}`,
      tone: "muted",
    },
    { name: "أعلى سكور", value: pc(file.best_percentage), note: file.best_title ?? "لسه", tone: "muted" },
    {
      name: "آخر امتحان",
      value: pc(file.last_percentage),
      note: change == null ? "لسه" : change < 0 ? `نزل ${-change}` : change > 0 ? `طلع ${change}` : "ثابت",
      tone: change == null || change === 0 ? "muted" : change < 0 ? "bad" : "good",
    },
    { name: "الترتيب بالنقط", value: data.points ? String(data.points.rank) : "–", note: data.points ? `من ${data.points.of}` : "مش في جروب", tone: "muted" },
    { name: "أسئلة اتحلت", value: String(answered), note: `في ${file.exams_count} امتحان`, tone: "muted" },
    { name: "وقت السؤال", value: file.seconds_per_question == null ? "–" : String(file.seconds_per_question), note: "ثانية في المتوسط", tone: "muted" },
  ];
}

/** «كل الإجابات»: the design's three tints (fills only; the words stay in the text colour). */
export const SPLIT_COLORS = { correct: "#7BE3B0", wrong: "#FF9384", skipped: "#FFC861" } as const;

export function answerSplit(file: StudentFile) {
  return [
    { name: "صح", value: file.correct, color: SPLIT_COLORS.correct },
    { name: "غلط", value: file.wrong, color: SPLIT_COLORS.wrong },
    { name: "من غير إجابة", value: file.skipped, color: SPLIT_COLORS.skipped },
  ];
}

export function closedText(file: StudentFile): string {
  return file.mistakes_total ? `اتراجع واتقفل ${file.mistakes_closed} من ${file.mistakes_total} سؤال فيهم غلط` : "مفيش أخطاء لسه";
}

/** A lesson cell's fill: the design's ≥ 80 / ≥ 50 / below. */
export function levelFill(v: number): string {
  return v >= 80 ? SPLIT_COLORS.correct : v >= 50 ? SPLIT_COLORS.skipped : SPLIT_COLORS.wrong;
}

/** «كل النتايج»: «أعلى بـ 6», «أقل بـ 4», «زيهم». */
export function againstGroup(value: number, group: number | null): { text: string; up: boolean } | null {
  if (group == null) return null;
  if (value === group) return { text: "زيهم", up: true };
  return value > group ? { text: `أعلى بـ ${value - group}`, up: true } : { text: `أقل بـ ${group - value}`, up: false };
}

const DAY_NAMES = ["السبت", "الحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة"];
const DAY_LONG = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

export type ActivityCell = { key: string; level: 0 | 1 | 2 | 3; label: string; future: boolean };

/** «المذاكرة في 8 أسابيع»: a row per weekday (Saturday first), a column per week (oldest first, which
 *  RTL puts on the right as the design says). Levels are thirds of the busiest day. */
export function activityRows(days: StudentFile["days"], today: string): { name: string; cells: ActivityCell[] }[] {
  const max = Math.max(0, ...days.map((d) => d.answered));
  return DAY_NAMES.map((name, row) => ({
    name,
    cells: days
      .filter((_, i) => i % 7 === row)
      .map((d) => {
        const future = d.day > today;
        const level = (!d.answered || !max ? 0 : Math.min(3, Math.ceil((d.answered / max) * 3))) as ActivityCell["level"];
        const when = DAY_LONG.format(new Date(`${d.day}T00:00:00Z`));
        return { key: d.day, level, future, label: future ? `${when} · لسه` : `${when} · ${d.answered ? `${d.answered} سؤال` : "مفيش"}` };
      }),
  }));
}

export const ATTENDANCE_LETTER = {
  present: { letter: "ح", label: "حضر", color: SPLIT_COLORS.correct },
  late: { letter: "م", label: "متأخر", color: SPLIT_COLORS.skipped },
  absent: { letter: "غ", label: "غاب", color: SPLIT_COLORS.wrong },
  excused: { letter: "ع", label: "معتذر", color: "#C9B6D6" },
} as const;
