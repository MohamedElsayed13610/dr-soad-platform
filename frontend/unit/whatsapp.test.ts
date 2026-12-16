// SPEC §11: wa.me links only, Egyptian numbers normalised.
import { test } from "node:test";
import assert from "node:assert/strict";
import { credentialsMessage, normalizeEgyptPhone, waLink } from "../src/lib/whatsapp.ts";

test("Egyptian numbers become 20…; other formats are cleaned", () => {
  assert.equal(normalizeEgyptPhone("010 2345 6789"), "201023456789");
  assert.equal(normalizeEgyptPhone("+20 12 8765 4321"), "201287654321");
  assert.equal(normalizeEgyptPhone("0020-128-765-4321"), "201287654321");
  assert.equal(normalizeEgyptPhone("201023456789"), "201023456789");
  assert.equal(normalizeEgyptPhone("+974 5555 1234"), "97455551234");
  assert.equal(normalizeEgyptPhone(""), null);
  assert.equal(normalizeEgyptPhone("مفيش"), null);
  assert.equal(normalizeEgyptPhone("123"), null);
});

test("wa.me link carries the encoded message, or null without a usable number", () => {
  assert.equal(waLink("01023456789", "أهلاً & سلام"), `https://wa.me/201023456789?text=${encodeURIComponent("أهلاً & سلام")}`);
  assert.equal(waLink("", "x"), null);
});

test("credentials message has the code, the password and the link", () => {
  const text = credentialsMessage({ name: "يوسف خالد", code: "DS-000123", password: "pk7-92m", link: "https://example.test/login", brand: "Brand" });
  assert.match(text, /^أهلاً يوسف/);
  for (const part of ["DS-000123", "pk7-92m", "https://example.test/login", "Brand"]) assert.ok(text.includes(part), part);
  assert.ok(!credentialsMessage({ name: "x", code: "DS-1", password: null, link: "l", brand: "b" }).includes("كلمة السر المؤقتة"));
});
