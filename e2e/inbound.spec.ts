import { expect, test, type Page } from "@playwright/test";

const thread = {
  id: "playwright-thread",
  thread_id: "playwright-thread",
  sender: "E2E Sender <sender@example.test>",
  subject: "E2E reply test subject",
  preview: "A sample email for local browser tests.",
  received_at: "2026-01-01T12:00:00Z",
  category: "INFORMATIONAL",
  priority: "LOW",
  is_archived: false,
  is_read: true,
  body: "Please let me know when you are available.",
  body_html: "",
};

const initialSync = {
  status: "completed",
  account_status: "new",
  sync_mode: "initial",
  stored_email_count: 1,
  incremental_sync_status: null,
};

type MockState = {
  draftRequests: number;
  assistantRequests: number;
  sendRequests: number;
  apiErrors: number[];
};

async function installApiMocks(page: Page): Promise<MockState> {
  const state: MockState = {
    draftRequests: 0,
    assistantRequests: 0,
    sendRequests: 0,
    apiErrors: [],
  };

  page.on("response", (response) => {
    if (
      new URL(response.url()).pathname.startsWith("/api/") &&
      response.status() >= 400
    ) {
      state.apiErrors.push(response.status());
    }
  });

  await page.addInitScript(() => {
    localStorage.setItem("inbound.demo-mode", "true");
  });

  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());

    if (pathname === "/api/auth/get-session") {
      await route.fulfill({ json: null });
      return;
    }
    if (pathname === "/api/auth/list-accounts") {
      await route.fulfill({ json: [] });
      return;
    }
    if (pathname === "/api/auth/demo") {
      await route.fulfill({
        json: {
          access_token: "playwright-test-token",
          token_type: "bearer",
          email: "e2e@example.test",
        },
      });
      return;
    }
    if (
      pathname === "/api/v1/emails/sync-initial/status" ||
      pathname === "/api/v1/emails/sync-initial"
    ) {
      await route.fulfill({ json: initialSync });
      return;
    }
    if (pathname === "/api/v1/emails") {
      await route.fulfill({ json: [thread] });
      return;
    }
    if (pathname === "/api/v1/actions/draft") {
      state.draftRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      await route.fulfill({
        contentType: "text/event-stream",
        body:
          `data: ${JSON.stringify({ type: "token", content: "Thanks for reaching out." })}\n\n` +
          `data: ${JSON.stringify({ type: "done" })}\n\n`,
      });
      return;
    }
    if (pathname === "/api/v1/assistant/command") {
      state.assistantRequests += 1;
      await route.fulfill({ json: { message: "Mock assistant response." } });
      return;
    }
    if (pathname === "/api/v1/actions/send") {
      state.sendRequests += 1;
    }

    await route.fulfill({ json: {} });
  });

  await page.goto("/");
  await expect(
    page.getByRole("button", { name: /E2E reply test subject/ }),
  ).toBeVisible();

  return state;
}

async function openReplyComposer(page: Page) {
  await page
    .getByRole("button", { name: /E2E reply test subject/ })
    .click();
  await page
    .getByRole("button", { name: /Reply to E2E Sender/ })
    .click();
}

test("disables reply drafting in flight and prevents duplicate requests", async ({
  page,
}) => {
  const state = await installApiMocks(page);
  await openReplyComposer(page);

  const draftButton = page.getByRole("button", {
    name: /Draft with AI|Drafting/,
  });
  const draftRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/api/v1/actions/draft",
  );
  await draftButton.dblclick({ delay: 40 });

  await draftRequest;
  expect(state.draftRequests).toBe(1);
  await expect(draftButton).toBeDisabled({ timeout: 2_000 });
  await expect(draftButton).toHaveText("Drafting…");

  await page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/actions/draft",
  );
  await expect(draftButton).toBeEnabled();
  await expect(page.getByRole("textbox", { name: "Reply message" })).toHaveValue(
    "Thanks for reaching out.",
  );
  expect(state.apiErrors).toEqual([]);
});

test("ignores empty assistant queries and keeps empty replies unsendable", async ({
  page,
}) => {
  const state = await installApiMocks(page);
  await openReplyComposer(page);

  const replyInput = page.getByRole("textbox", { name: "Reply message" });
  await expect(replyInput).toHaveValue("");
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  expect(state.sendRequests).toBe(0);

  await page.getByRole("button", { name: "Open AI assistant" }).click();
  const assistantInput = page.getByRole("textbox", {
    name: "Ask anything about your inbox...",
  });
  await assistantInput.press("Enter");

  await expect(
    page.getByRole("button", { name: "Send message" }),
  ).toBeDisabled();
  expect(state.assistantRequests).toBe(0);
  expect(state.apiErrors).toEqual([]);
});

test("keeps the inbox and selected thread within the mobile viewport", async ({
  page,
}) => {
  await installApiMocks(page);
  await page.setViewportSize({ width: 375, height: 812 });

  const hasNoHorizontalOverflow = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    );

  await expect.poll(hasNoHorizontalOverflow).toBe(true);
  await page
    .getByRole("button", { name: /E2E reply test subject/ })
    .click();
  await expect.poll(hasNoHorizontalOverflow).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(hasNoHorizontalOverflow).toBe(true);
});
