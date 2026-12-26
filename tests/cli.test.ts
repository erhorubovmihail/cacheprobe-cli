import test from "node:test";
import assert from "node:assert/strict";

import { parseArgs } from "../src/cli.ts";

test("defaults to head and four workers", () => {
  const options = parseArgs(["urls.txt"]);
  assert.equal(options.method, "HEAD");
  assert.equal(options.concurrency, 4);
  assert.equal(options.timeoutMs, 5000);
});

test("reads flags in any order", () => {
  const options = parseArgs(["--concurrency", "8", "urls.txt", "--method", "get"]);
  assert.equal(options.file, "urls.txt");
  assert.equal(options.method, "GET");
  assert.equal(options.concurrency, 8);
});

test("rejects an unknown method", () => {
  assert.throws(() => parseArgs(["urls.txt", "--method", "POST"]), /unsupported method/);
});

test("rejects out of range concurrency", () => {
  assert.throws(() => parseArgs(["urls.txt", "--concurrency", "99"]), /between 1 and 32/);
});
