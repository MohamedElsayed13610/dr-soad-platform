import assert from "node:assert/strict";
import { test } from "node:test";
import { fileSize, isZoomLink, linkCounts, videoBadge, videoPayload } from "../src/lib/lesson-video.ts";
import type { AdminVideo } from "../src/lib/types.ts";

const video = (over: Partial<AdminVideo>): AdminVideo => ({
  source: "zoom", tracked: true, zoom_topic: null, duration_s: null, size_bytes: null, missing: false, ...over,
});

test("Zoom recording links are recognised, other Zoom pages are not", () => {
  assert.ok(isZoomLink("https://us02web.zoom.us/rec/share/AbC-123"));
  assert.ok(isZoomLink("https://zoom.us/rec/play/xyz"));
  assert.ok(!isZoomLink("https://us02web.zoom.us/j/123456"));
  assert.ok(!isZoomLink("https://zoom.us.evil.test/rec/share/x"));
  assert.ok(!isZoomLink("not a link"));
});

test("only YouTube links count; Drive, other hosts and unmatched Zoom links don't", () => {
  assert.equal(linkCounts(""), "none");
  assert.equal(linkCounts("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "counts");
  assert.equal(linkCounts("https://youtu.be/dQw4w9WgXcQ"), "counts");
  assert.equal(linkCounts("https://drive.google.com/file/d/x/view"), "no");
  assert.equal(linkCounts("https://us02web.zoom.us/rec/share/x"), "no");
});

test("an unchanged linked recording sends nothing, so saving never unlinks it", () => {
  assert.deepEqual(videoPayload({ mode: "keep" }), {});
  assert.deepEqual(videoPayload({ mode: "zoom", pick: { meeting_uuid: "u==", file_id: "f1" } }), { zoom: { meeting_uuid: "u==", file_id: "f1" } });
  assert.deepEqual(videoPayload({ mode: "url", url: " https://youtu.be/x " }), { recording_url: "https://youtu.be/x" });
  assert.deepEqual(videoPayload({ mode: "url", url: "" }), { recording_url: null });
});

test("lesson row badges", () => {
  assert.equal(videoBadge(null).label, "من غير فيديو");
  assert.equal(videoBadge(video({})).label, "تسجيل Zoom");
  assert.deepEqual(videoBadge(video({ missing: true })), { label: "التسجيل اتمسح من Zoom", tone: "danger" });
  assert.equal(videoBadge(video({ source: "zoom_link", tracked: false })).label, "لسه لينك Zoom");
  assert.equal(videoBadge(video({ source: "drive", tracked: false })).label, "فيه فيديو");
});

test("file sizes", () => {
  assert.equal(fileSize(12 * 1024 ** 2), "12 MB");
  assert.equal(fileSize(1.44 * 1024 ** 3), "1.4 GB");
  assert.equal(fileSize(1000), "1 MB");
});
