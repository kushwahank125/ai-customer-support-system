import test from "node:test";
import assert from "node:assert/strict";
import worker, { findFaqMatches, findSmallTalkResponse } from "../worker.js";

test("Worker FAQ search matches tokens without substring false positives", () => {
  const faqs = [{
    id: "shipping",
    question: "How long does shipping take?",
    answer: "Delivery takes 3-5 business days.",
    keywords: "shipping,delivery,tracking"
  }];
  assert.equal(findFaqMatches("hi", faqs).length, 0);
  assert.equal(findFaqMatches("shipping tracking status", faqs)[0].faq.id, "shipping");
});

test("Worker handles health checks without a database", async () => {
  const response = await worker.fetch(new Request("https://support.example/api/health"), {});
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "ok");
});

test("Worker replies to greetings locally", () => {
  assert.match(findSmallTalkResponse("hello"), /shipping|returns/i);
});
