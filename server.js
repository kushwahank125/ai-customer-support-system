import express from "express";
import cors from "cors";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const app = express();
const PORT = process.env.PORT || 5000;
const dataDir = path.resolve("data");
const faqsPath = path.join(dataDir, "faqs.json");
const conversationsPath = path.join(dataDir, "conversations.json");
const ticketsPath = path.join(dataDir, "tickets.json");

await fs.mkdir(dataDir, { recursive: true });

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function writeJson(file, value) {
  await fs.writeFile(file, JSON.stringify(value, null, 2), "utf8");
}

app.use(express.json({ limit: "1mb" }));
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.get("/api/status", (_req, res) => {
  res.json({
    provider: process.env.OPENAI_API_KEY ? "openai" : process.env.GEMINI_API_KEY ? "gemini" : "local-faq",
    llmEnabled: Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY)
  });
});

export function findFaqMatches(message, faqs) {
  const words = message.toLowerCase().match(/[a-z0-9]+/g) || [];
  return faqs
    .map((faq) => {
      const searchable = new Set(
        `${faq.question} ${faq.answer} ${faq.keywords.join(" ")}`.toLowerCase().match(/[a-z0-9]+/g) || []
      );
      const score = words.reduce((total, word) => total + (searchable.has(word) ? 1 : 0), 0);
      return { faq, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
}

export function findSmallTalkResponse(message) {
  const normalized = message.toLowerCase().trim();
  if (/^(hi|hello|hey|good morning|good afternoon|good evening)[.!]?$/i.test(normalized)) {
    return "Hello! I can help with shipping, returns, payments, or account password questions.";
  }
  if (/^(thanks|thank you|thankyou)[.!]?$/i.test(normalized)) {
    return "You're welcome! Let me know if you need anything else.";
  }
  if (/^(bye|goodbye|see you)[.!]?$/i.test(normalized)) {
    return "Goodbye! Your support conversation is saved.";
  }
  return null;
}

async function askLlm(message, matchedFaq) {
  const context = matchedFaq
    ? `Question: ${matchedFaq.question}\nAnswer: ${matchedFaq.answer}`
    : "No matching FAQ was found.";

  if (process.env.GEMINI_API_KEY) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [{ text: `You are a helpful customer-support assistant. Answer only from this context. If the context does not answer the question, say that you need to connect the customer to a human agent.\n\nContext:\n${context}\n\nCustomer: ${message}` }]
          }]
        })
      }
    );
    if (!response.ok) throw new Error(`Gemini request failed: ${response.status}`);
    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  }

  if (process.env.OPENAI_API_KEY) {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "Answer only from the provided FAQ context. If the context does not answer, ask to connect the customer to a human agent." },
          { role: "user", content: `FAQ context:\n${context}\n\nCustomer question:\n${message}` }
        ]
      })
    });
    if (!response.ok) throw new Error(`OpenAI request failed: ${response.status}`);
    const data = await response.json();
    return data.choices?.[0]?.message?.content?.trim();
  }

  return matchedFaq?.answer || null;
}

app.post("/api/chat", async (req, res, next) => {
  try {
    const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
    if (!message) return res.status(400).json({ error: "Message is required." });

    const sessionId = typeof req.body.sessionId === "string" && req.body.sessionId
      ? req.body.sessionId
      : crypto.randomUUID();
    const smallTalkReply = findSmallTalkResponse(message);
    if (smallTalkReply) {
      const conversations = await readJson(conversationsPath, {});
      conversations[sessionId] ||= [];
      conversations[sessionId].push(
        { role: "user", content: message, timestamp: new Date().toISOString() },
        { role: "assistant", content: smallTalkReply, timestamp: new Date().toISOString() }
      );
      await writeJson(conversationsPath, conversations);
      return res.json({ sessionId, reply: smallTalkReply, escalated: false, ticketId: null });
    }
    const faqs = await readJson(faqsPath, []);
    const matches = findFaqMatches(message, faqs);
    const matchedFaq = matches[0]?.score >= 1 ? matches[0].faq : null;
    const userRequestedAgent = /\b(agent|human|representative|person)\b/i.test(message);
    let reply;
    let escalated = false;

    if (!matchedFaq || userRequestedAgent) {
      escalated = true;
      reply = "I could not answer that confidently. I have created a support ticket for a human agent.";
    } else {
      try {
        reply = await askLlm(message, matchedFaq);
      } catch (error) {
        console.error(error.message);
        reply = matchedFaq.answer;
      }
    }

    let tickets = await readJson(ticketsPath, []);
    let ticketId = null;
    if (escalated) {
      ticketId = `TK-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      tickets.push({
        id: ticketId,
        sessionId,
        message,
        status: "pending",
        createdAt: new Date().toISOString()
      });
      await writeJson(ticketsPath, tickets);
    }

    const conversations = await readJson(conversationsPath, {});
    conversations[sessionId] ||= [];
    conversations[sessionId].push(
      { role: "user", content: message, timestamp: new Date().toISOString() },
      { role: "assistant", content: reply, timestamp: new Date().toISOString() }
    );
    await writeJson(conversationsPath, conversations);

    res.json({ sessionId, reply, escalated, ticketId });
  } catch (error) {
    next(error);
  }
});

app.get("/api/conversations/:sessionId", async (req, res) => {
  const conversations = await readJson(conversationsPath, {});
  res.json(conversations[req.params.sessionId] || []);
});

app.get("/api/tickets", async (_req, res) => {
  const tickets = await readJson(ticketsPath, []);
  res.json(tickets.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});

app.patch("/api/tickets/:id", async (req, res) => {
  const allowedStatuses = ["pending", "resolved"];
  if (!allowedStatuses.includes(req.body.status)) {
    return res.status(400).json({ error: "Status must be pending or resolved." });
  }
  const tickets = await readJson(ticketsPath, []);
  const ticket = tickets.find((item) => item.id === req.params.id);
  if (!ticket) return res.status(404).json({ error: "Ticket not found." });
  ticket.status = req.body.status;
  ticket.updatedAt = new Date().toISOString();
  await writeJson(ticketsPath, tickets);
  res.json(ticket);
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

export { app };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}
