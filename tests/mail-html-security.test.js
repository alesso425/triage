import test from "node:test";
import assert from "node:assert/strict";
import { prepareMailBody } from "../src/lib/mail-html.server.js";

test("mail HTML sanitization strips dangerous URLs and active media elements", () => {
  const result = prepareMailBody(
    '<a href=jav&#x61;script:alert(1)>unsafe link</a><video src="https://tracker.example/pixel" autoplay onerror="alert(2)"></video>',
    ""
  );

  assert.doesNotMatch(result.html, /javascript:|<video|autoplay|onerror|tracker\.example/i);
  assert.match(result.html, /unsafe link/);
});

test("mail HTML sanitization preserves ordinary formatting and safe links", () => {
  const result = prepareMailBody(
    '<p><strong>Hello</strong> <a href="https://example.com/message">view</a></p>',
    ""
  );

  assert.match(result.html, /<strong>Hello<\/strong>/);
  assert.match(result.html, /href="https:\/\/example\.com\/message"/);
});

test("mail image extraction allows only explicit HTTPS public hostnames", () => {
  const result = prepareMailBody(
    '<img src="http://tracker.example/pixel"><img src="https://images.example.com/banner.png"><img src="https://127.0.0.1/private.png"><img src="https://mail.internal/logo.png">',
    ""
  );

  assert.deepEqual(result.images.map((image) => image.src), [
    "https://images.example.com/banner.png",
  ]);
  assert.doesNotMatch(result.html, /<img/i);
});