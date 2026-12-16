// Live preview of an answer key (design Admin-Bank). Same rules as the server's
// services/answer_key.parse_answer_key, which still checks the key on save.
const SEPARATORS = /[\s,;|/\\]+/g;
const NUMBERED = /^(\d+)\s*[-:.)]?\s*([A-D])$/;

export interface ParsedKey {
  letters: string[];
  error: string | null;
}

export function parseAnswerKey(raw: string): ParsedKey {
  const text = (raw || "").trim().toUpperCase();
  if (!text) return { letters: [], error: "مفتاح الإجابة فاضي" };
  const tokens = text.split(SEPARATORS).filter(Boolean);
  const numbered: [number, string][] = [];
  for (const token of tokens) {
    const m = NUMBERED.exec(token);
    if (!m) break;
    numbered.push([Number(m[1]), m[2]!]);
  }
  if (numbered.length && numbered.length === tokens.length) {
    const max = Math.max(...numbered.map(([n]) => n));
    const numbers = new Set(numbered.map(([n]) => n));
    if (numbers.size !== numbered.length || numbers.size !== max || [...numbers].some((n) => n < 1)) {
      return { letters: [], error: "أرقام الأسئلة لازم تبدأ من 1 ومتتالية من غير ما تتكرر" };
    }
    const byNumber = new Map(numbered);
    return { letters: Array.from({ length: max }, (_, i) => byNumber.get(i + 1)!), error: null };
  }
  const compact = text.replace(SEPARATORS, "");
  if (compact && /^[ABCD]+$/.test(compact)) return { letters: compact.split(""), error: null };
  return { letters: [], error: "مش قادرين نقرا المفتاح. اكتبيه كده ABDC أو 1-A 2-B" };
}

/** Chips + state line under the key box: every letter typed, marked good (A–D) or not. */
export function keyPreview(raw: string, expected: number): { chips: { t: string; ok: boolean }[]; state: string; ready: boolean } {
  const parsed = parseAnswerKey(raw);
  const chips = parsed.error
    ? (raw || "").toUpperCase().replace(/[^A-Z]/g, "").split("").filter(Boolean).map((t) => ({ t, ok: "ABCD".includes(t) }))
    : parsed.letters.map((t) => ({ t, ok: true }));
  const bad = chips.filter((c) => !c.ok).length;
  if (!raw.trim()) return { chips, state: "اكتبي الإجابات بالترتيب", ready: false };
  if (bad) return { chips, state: `${bad} حرف مش من A إلى D`, ready: false };
  if (parsed.error) return { chips, state: parsed.error, ready: false };
  const n = parsed.letters.length;
  if (!expected) return { chips, state: `${n} إجابة · لسه مفيش صور`, ready: false };
  if (n === expected) return { chips, state: `${n} إجابة · مطابقة لعدد الصور`, ready: expected > 0 };
  return { chips, state: `${n} إجابة · المفروض ${expected}`, ready: false };
}
