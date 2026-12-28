import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import db from "./db.js";

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "development-only-change-this-secret";

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "256kb" }));
app.use("/api", rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false }));

export function findFaqMatches(message, faqs) {
  const words = message.toLowerCase().match(/[a-z0-9]+/g) || [];
  return faqs.map((faq) => {
    const searchable = new Set(`${faq.question} ${faq.answer} ${faq.keywords}`.toLowerCase().match(/[a-z0-9]+/g) || []);
    const score = words.reduce((total, word) => total + (searchable.has(word) ? 1 : 0), 0);
    return { faq, score };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score);
}

export function findSmallTalkResponse(message) {
  const normalized = message.toLowerCase().trim();
  if (/^(hi|hello|hey|good morning|good afternoon|good evening)[.!]?$/i.test(normalized)) {
    return "Hello! I can help with shipping, returns, payments, or account password questions.";
  }
  if (/^(thanks|thank you|thankyou)[.!]?$/i.test(normalized)) return "You're welcome! Let me know if you need anything else.";
  if (/^(bye|goodbye|see you)[.!]?$/i.test(normalized)) return "Goodbye! Your support conversation is saved.";
  return null;
}

async function askLlm(message, matchedFaq) {
  const context = matchedFaq
    ? `Question: ${matchedFaq.question}\nApproved answer: ${matchedFaq.answer}`
    : "No matching approved FAQ was found.";

  if (process.env.OPENAI_API_KEY) {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "Answer only from the approved support context. Never invent policies. If context is insufficient, request a human agent." },
          { role: "user", content: `Approved context:\n${context}\n\nCustomer: ${message}` }
        ]
      })
    });
    if (response.ok) {
      const data = await response.json();
      return data.choices?.[0]?.message?.content?.trim();
    }
  }

  if (process.env.GEMINI_API_KEY) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: `Answer only from this approved support context:\n${context}\n\nCustomer: ${message}\nIf insufficient, request a human agent.` }] }] })
    });
    if (response.ok) {
      const data = await response.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    }
  }

  return matchedFaq?.answer || null;
}

function authRequired(req, res, next) {
  const token = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : null;
  if (!token) return res.status(401).json({ error: "Authentication required." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session." });
  }
}

app.get("/api/health", (_req, res) => res.json({ status: "ok", timestamp: new Date().toISOString() }));

app.get("/api/status", (_req, res) => res.json({
  provider: process.env.OPENAI_API_KEY ? "openai" : process.env.GEMINI_API_KEY ? "gemini" : "local-faq",
  llmEnabled: Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY)
}));

app.post("/api/auth/login", (req, res) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: "8h" });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

app.post("/api/chat", async (req, res, next) => {
  try {
    const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
    if (!message) return res.status(400).json({ error: "Message is required." });
    if (message.length > 2000) return res.status(400).json({ error: "Message is too long." });

    const sessionId = typeof req.body.sessionId === "string" && req.body.sessionId
      ? req.body.sessionId
      : crypto.randomUUID();
    db.prepare("INSERT OR IGNORE INTO conversations (id) VALUES (?)").run(sessionId);

    const smallTalkReply = findSmallTalkResponse(message);
    if (smallTalkReply) {
      db.prepare("INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)").run(sessionId, message);
      db.prepare("INSERT INTO messages (conversation_id, role, content, provider) VALUES (?, 'assistant', ?, 'local-small-talk')").run(sessionId, smallTalkReply);
      return res.json({ sessionId, reply: smallTalkReply, escalated: false, ticketId: null });
    }

    const faqs = db.prepare("SELECT * FROM faqs WHERE active = 1").all();
    const matches = findFaqMatches(message, faqs);
    const matchedFaq = matches[0]?.score >= 1 ? matches[0].faq : null;
    const userRequestedAgent = /\b(agent|human|representative|person)\b/i.test(message);

    let reply;
    let escalated = false;
    let ticketId = null;
    if (!matchedFaq || userRequestedAgent) {
      escalated = true;
      reply = "I could not answer that confidently. I have created a support ticket for a human agent.";
      ticketId = `TK-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      db.prepare("INSERT INTO tickets (id, conversation_id, message, status) VALUES (?, ?, ?, 'pending')")
        .run(ticketId, sessionId, message);
    } else {
      try {
        reply = await askLlm(message, matchedFaq);
      } catch (error) {
        console.error(error.message);
        reply = matchedFaq.answer;
      }
    }

    db.prepare("INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)").run(sessionId, message);
    db.prepare("INSERT INTO messages (conversation_id, role, content, provider) VALUES (?, 'assistant', ?, ?)")
      .run(sessionId, reply, escalated ? "ticket-escalation" : "faq-or-llm");
    db.prepare("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(sessionId);
    res.json({ sessionId, reply, escalated, ticketId });
  } catch (error) {
    next(error);
  }
});

app.get("/api/conversations/:sessionId", (req, res) => {
  const messages = db.prepare("SELECT role, content, created_at AS timestamp FROM messages WHERE conversation_id = ? ORDER BY id")
    .all(req.params.sessionId);
  res.json(messages);
});

app.get("/api/tickets", authRequired, (_req, res) => {
  const tickets = db.prepare("SELECT * FROM tickets ORDER BY created_at DESC").all();
  res.json(tickets.map((ticket) => ({
    id: ticket.id,
    sessionId: ticket.conversation_id,
    message: ticket.message,
    status: ticket.status,
    priority: ticket.priority,
    category: ticket.category,
    assignedAgentId: ticket.assigned_agent_id,
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at
  })));
});

app.patch("/api/tickets/:id", authRequired, (req, res) => {
  if (!["pending", "resolved"].includes(req.body.status)) return res.status(400).json({ error: "Invalid ticket status." });
  const result = db.prepare("UPDATE tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(req.body.status, req.params.id);
  if (!result.changes) return res.status(404).json({ error: "Ticket not found." });
  res.json(db.prepare("SELECT * FROM tickets WHERE id = ?").get(req.params.id));
});

app.get("/api/faqs", authRequired, (_req, res) => res.json(db.prepare("SELECT * FROM faqs ORDER BY id").all()));

app.put("/api/faqs/:id", authRequired, (req, res) => {
  const faq = db.prepare("SELECT * FROM faqs WHERE id = ?").get(req.params.id);
  if (!faq) return res.status(404).json({ error: "FAQ not found." });
  db.prepare("UPDATE faqs SET question = ?, answer = ?, keywords = ?, active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(req.body.question || faq.question, req.body.answer || faq.answer, req.body.keywords || faq.keywords, req.body.active ?? faq.active, req.params.id);
  res.json(db.prepare("SELECT * FROM faqs WHERE id = ?").get(req.params.id));
});

const clientDist = path.resolve("client/dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("/{*splat}", (_req, res, next) => {
    if (_req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

export { app };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
}
