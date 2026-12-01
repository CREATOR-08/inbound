import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, loginWithDemo } from "../lib/api.ts";

test("logs in to demo without a request body and returns the account identity", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, "http://localhost:8000/api/auth/demo");
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "include");
    assert.equal(init.body, undefined);
    return new Response(
      JSON.stringify({
        access_token: "demo-token",
        token_type: "bearer",
        email: "demo@example.com",
      }),
      { status: 200 },
    );
  };

  try {
    assert.deepEqual(
      await loginWithDemo("http://localhost:8000/api/v1/"),
      {
        access_token: "demo-token",
        token_type: "bearer",
        email: "demo@example.com",
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects a demo login response without an account email", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ access_token: "demo-token", token_type: "bearer" }),
      { status: 200 },
    );

  try {
    await assert.rejects(
      loginWithDemo("http://localhost:8000"),
      /demo login response was invalid/i,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("surfaces disabled and missing demo account responses", async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const status of [403, 404]) {
      globalThis.fetch = async () => new Response(null, { status });
      await assert.rejects(loginWithDemo("http://localhost:8000"), (error) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, status);
        return true;
      });
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
