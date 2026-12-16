// The API proxy forwards only the IP our own edge proxy wrote (SECURITY.md A7).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIENT_IP_HEADERS, trustedClientIp } from "../src/lib/client-ip.ts";

test("takes the address the edge proxy appended, not the one the browser sent", () => {
  assert.equal(trustedClientIp("6.6.6.6, 41.33.10.20"), "41.33.10.20");
  assert.equal(trustedClientIp("41.33.10.20"), "41.33.10.20");
});

test("with two trusted hops it skips the inner proxy", () => {
  assert.equal(trustedClientIp("6.6.6.6, 41.33.10.20, 172.16.0.5", 2), "41.33.10.20");
  assert.equal(trustedClientIp("41.33.10.20", 2), "41.33.10.20");
});

test("missing or junk values forward nothing", () => {
  assert.equal(trustedClientIp(null), null);
  assert.equal(trustedClientIp(""), null);
  assert.equal(trustedClientIp(" , "), null);
  assert.equal(trustedClientIp("1.2.3.4, <script>"), null);
  assert.equal(trustedClientIp("1.2.3.4", 0), null);
});

test("IPv6 is accepted", () => {
  assert.equal(trustedClientIp("2001:db8::1"), "2001:db8::1");
});

test("every header a client could use to claim an IP is stripped", () => {
  for (const name of ["x-forwarded-for", "x-real-ip", "forwarded", "cf-connecting-ip"]) {
    assert.ok(CLIENT_IP_HEADERS.includes(name), name);
  }
});
