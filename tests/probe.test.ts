import test from "node:test";
import assert from "node:assert/strict";

import {
  computeTtl,
  emptyDirectives,
  parseCacheControl,
  parseUrlList,
  probeUrl,
  toJsonl,
} from "../src/probe.ts";
import type { FetchLike, Validators } from "../src/probe.ts";

const NO_VALIDATORS: Validators = {
  etag: null,
  lastModified: null,
  ageSeconds: null,
  expires: null,
};

function fakeFetch(headers: Record<string, string>, status = 200): FetchLike {
  return async () => new Response(null, { status, headers });
}

test("parses numeric directives", () => {
  const directives = parseCacheControl("public, max-age=600, s-maxage=120");
  assert.equal(directives.maxAge, 600);
  assert.equal(directives.sMaxAge, 120);
  assert.equal(directives.noStore, false);
});

test("ignores malformed max-age values", () => {
  const directives = parseCacheControl("max-age=abc, no-cache");
  assert.equal(directives.maxAge, null);
  assert.equal(directives.noCache, true);
});

test("handles a missing header", () => {
  assert.deepEqual(parseCacheControl(null), emptyDirectives());
});

test("subtracts age from lifetime", () => {
  const directives = parseCacheControl("max-age=300");
  const ttl = computeTtl(directives, { ...NO_VALIDATORS, ageSeconds: 120 });
  assert.equal(ttl, 180);
});

test("no-store collapses the ttl", () => {
  const directives = parseCacheControl("no-store, max-age=300");
  assert.equal(computeTtl(directives, NO_VALIDATORS), 0);
});

test("ttl is unknown without a lifetime", () => {
  assert.equal(computeTtl(emptyDirectives(), NO_VALIDATORS), null);
});

test("skips blank lines and comments in the url list", () => {
  const urls = parseUrlList("# comment\n\nhttps://a.test/one\n  https://a.test/two  \n");
  assert.deepEqual(urls, ["https://a.test/one", "https://a.test/two"]);
});

test("probes headers through the fetch shim", async () => {
  const result = await probeUrl("https://a.test/asset.js", {
    method: "HEAD",
    fetchImpl: fakeFetch({ "cache-control": "max-age=60", age: "10", etag: "W/\"abc\"" }),
  });
  assert.equal(result.status, 200);
  assert.equal(result.ttlSeconds, 50);
  assert.equal(result.validators.etag, "W/\"abc\"");
  assert.equal(result.error, null);
});

test("records transport errors instead of throwing", async () => {
  const failing: FetchLike = async () => {
    throw new Error("socket hang up");
  };
  const result = await probeUrl("https://a.test/down", { fetchImpl: failing });
  assert.equal(result.ok, false);
  assert.equal(result.error, "socket hang up");
});

test("serialises one json object per line", async () => {
  const result = await probeUrl("https://a.test/one", {
    fetchImpl: fakeFetch({ "cache-control": "max-age=5" }),
  });
  const lines = toJsonl([result]).split("\n");
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).url, "https://a.test/one");
});
