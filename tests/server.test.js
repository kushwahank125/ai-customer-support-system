import test from "node:test";
import assert from "node:assert/strict";
import { app, findFaqMatches, findSmallTalkResponse } from "../server.js";

test("FAQ matching uses whole words", () => {
  const faqs = [{
    id: "shipping",
    question: "How long does shipping take?",
    answer: "Delivery takes 3-5 business days.",
    keywords: ["shipping", "delivery", "tracking"]
  }];

  assert.equal(findFaqMatches("hello", faqs).length, 0);
  assert.equal(findFaqMatches("where is my shipment tracking", faqs)[0].faq.id, "shipping");
});

test("common greetings receive a direct support response", () => {
  assert.match(findSmallTalkResponse("Hello"), /shipping|returns|payments|password/i);
  assert.equal(findSmallTalkResponse("What is shipping"), null);
});

test("admin login rejects invalid credentials", async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@example.com", password: "incorrect" })
    });
    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("FAQ management endpoints require an authenticated admin", async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const unauthorized = await fetch(`${base}/api/faqs`);
    assert.equal(unauthorized.status, 401);

    const login = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@example.com", password: "ChangeMe123!" })
    });
    const auth = await login.json();
    assert.equal(login.status, 200);

    const response = await fetch(`${base}/api/faqs`, {
      headers: { Authorization: `Bearer ${auth.token}` }
    });
    const faqs = await response.json();
    assert.equal(response.status, 200);
    assert.ok(faqs.some((faq) => faq.id === "shipping"));
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("health endpoint returns a successful response", async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
