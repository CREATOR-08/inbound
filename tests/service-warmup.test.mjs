import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { warmBackendServices } from "../lib/api.ts";

const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;
const originalFetch = globalThis.fetch;

afterEach(() => {
  if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  globalThis.fetch = originalFetch;
});

test("requests backend warm-up without credentials or caching", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.com/api/v1/";
  let requestUrl;
  let requestOptions;
  globalThis.fetch = async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return new Response(null, { status: 200 });
  };

  await warmBackendServices();

  assert.equal(requestUrl, "https://api.example.com/warmup");
  assert.equal(requestOptions.method, "GET");
  assert.equal(requestOptions.cache, "no-store");
  assert.equal(requestOptions.credentials, "omit");
  assert.equal(requestOptions.keepalive, true);
});

test("reports unsuccessful warm-up responses", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.com";
  globalThis.fetch = async () => new Response(null, { status: 503 });

  await assert.rejects(
    warmBackendServices(),
    /warm-up failed with status 503/,
  );
});
