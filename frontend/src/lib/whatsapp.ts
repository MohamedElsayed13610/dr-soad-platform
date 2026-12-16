// WhatsApp buttons (SPEC §11): nothing is ever sent automatically. Each button opens
// https://wa.me/<phone>?text=<message> with the chat and the message ready, and a person presses send.

/** Egypt: 01xxxxxxxxx → 201xxxxxxxxx; spaces, dashes, brackets and "+" removed. Null when it isn't a phone number. */
export function normalizeEgyptPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[\s\-()+.]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d{8,15}$/.test(digits)) return null;
  if (/^01\d{9}$/.test(digits)) return `2${digits}`;
  return digits;
}

/** The wa.me link, or null when the number can't be used. */
export function waLink(phone: string | null | undefined, text: string): string | null {
  const number = normalizeEgyptPhone(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
}

/** Student login details (add-student form, password reset). */
export function credentialsMessage({ name, code, password, link, brand }: { name: string; code: string; password: string | null; link: string; brand: string }): string {
  const first = name.trim().split(/\s+/)[0] ?? name;
  return [
    `أهلاً ${first} 👋`,
    `ده حسابك على منصة ${brand}:`,
    `كود الطالب: ${code}`,
    password ? `كلمة السر المؤقتة: ${password}` : null,
    `لينك المنصة: ${link}`,
    "أول ما تدخل هتغيّر كلمة السر.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** A short note to the student or the guardian, written by the assistant in WhatsApp. */
export function greetingMessage(name: string, brand: string): string {
  const first = name.trim().split(/\s+/)[0] ?? name;
  return `أهلاً، معاكم فريق ${brand} بخصوص ${first}.`;
}
