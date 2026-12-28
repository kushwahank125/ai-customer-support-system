const encoder = new TextEncoder();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}

function base64UrlEncode(value) {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64UrlDecode(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
}

async function signToken(payload, secret) {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return `${data}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function verifyToken(token, secret) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const data = `${parts[0]}.${parts[1]}`;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const signature = Uint8Array.from(base64UrlDecode(parts[2]), (char) => char.charCodeAt(0));
  const valid = await crypto.subtle.verify("HMAC", key, signature, encoder.encode(data));
  if (!valid) return null;
  const payload = JSON.parse(base64UrlDecode(parts[1]));
  return payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
}

function constantTimeEqual(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (a[index] || 0) ^ (b[index] || 0);
  }
  return difference === 0;
}

export function findFaqMatches(message, faqs) {
  const words = message.toLowerCase().match(/[a-z0-9]+/g) || [];
  return faqs
    .map((faq) => {
      const searchable = new Set(
        `${faq.question} ${faq.answer} ${faq.keywords}`.toLowerCase().match(/[a-z0-9]+/g) || []
      );
      return {
        faq,
        score: words.reduce((total, word) => total + (searchable.has(word) ? 1 : 0), 0)
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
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

async function generateAnswer(message, faq, env) {
  const context = faq ? `Question: ${faq.question}\nApproved answer: ${faq.answer}` : "No approved FAQ matched.";
  if (env.OPENAI_API_KEY) {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "Answer only from approved support context. Do not invent policies. If insufficient, say a human agent is needed." },
          { role: "user", content: `Approved context:\n${context}\n\nCustomer: ${message}` }
        ]
      })
    });
    if (response.ok) {
      const result = await response.json();
      const answer = result.choices?.[0]?.message?.content?.trim();
      if (answer) return answer;
    }
  }

  if (env.GEMINI_API_KEY) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [{ text: `Answer only from this approved context:\n${context}\n\nCustomer: ${message}\nIf insufficient, say a human agent is needed.` }]
          }]
        })
      }
    );
    if (response.ok) {
      const result = await response.json();
      const answer = result.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (answer) return answer;
    }
  }

  return faq?.answer || null;
}

async function requireAdmin(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ") || !env.JWT_SECRET) return null;
  try {
    return await verifyToken(authorization.slice(7), env.JWT_SECRET);
  } catch {
    return null;
  }
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const method = request.method;

  if (method === "GET" && url.pathname === "/api/health") {
    return json({ status: "ok", timestamp: new Date().toISOString() });
  }

  if (method === "GET" && url.pathname === "/api/status") {
    return json({
      provider: env.OPENAI_API_KEY ? "openai" : env.GEMINI_API_KEY ? "gemini" : "local-faq",
      llmEnabled: Boolean(env.OPENAI_API_KEY || env.GEMINI_API_KEY)
    });
  }

  if (method === "POST" && url.pathname === "/api/auth/login") {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || !env.JWT_SECRET) {
      return json({ error: "Admin authentication has not been configured." }, 503);
    }
    if (!constantTimeEqual(email, env.ADMIN_EMAIL.toLowerCase()) ||
        !constantTimeEqual(password, env.ADMIN_PASSWORD)) {
      return json({ error: "Invalid email or password." }, 401);
    }
    const user = { id: 1, name: "Administrator", email, role: "admin" };
    const token = await signToken({ ...user, exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60 }, env.JWT_SECRET);
    return json({ token, user });
  }

  if (method === "POST" && url.pathname === "/api/chat") {
    const body = await request.json();
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) return json({ error: "Message is required." }, 400);
    if (message.length > 2000) return json({ error: "Message is too long." }, 400);

    const now = Date.now();
    const ip = request.headers.get("CF-Connecting-IP") || "local-development";
    const rate = await env.DB.prepare(`
      INSERT INTO chat_rate_limits (ip, window_started_at, request_count)
      VALUES (?, ?, 1)
      ON CONFLICT(ip) DO UPDATE SET
        request_count = CASE WHEN chat_rate_limits.window_started_at <= ? THEN 1 ELSE chat_rate_limits.request_count + 1 END,
        window_started_at = CASE WHEN chat_rate_limits.window_started_at <= ? THEN ? ELSE chat_rate_limits.window_started_at END
      RETURNING request_count
    `).bind(ip, now, now - 60_000, now - 60_000, now).first();
    if (rate.request_count > 30) return json({ error: "Too many messages. Please wait a minute and try again." }, 429);

    const sessionId = typeof body.sessionId === "string" && body.sessionId
      ? body.sessionId.slice(0, 100)
      : crypto.randomUUID();
    await env.DB.prepare("INSERT OR IGNORE INTO conversations (id) VALUES (?)").bind(sessionId).run();

    const smallTalk = findSmallTalkResponse(message);
    if (smallTalk) {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)").bind(sessionId, message),
        env.DB.prepare("INSERT INTO messages (conversation_id, role, content, provider) VALUES (?, 'assistant', ?, 'local-small-talk')").bind(sessionId, smallTalk),
        env.DB.prepare("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(sessionId)
      ]);
      return json({ sessionId, reply: smallTalk, escalated: false, ticketId: null });
    }

    const faqResult = await env.DB.prepare("SELECT id, question, answer, keywords FROM faqs WHERE active = 1").all();
    const match = findFaqMatches(message, faqResult.results || [])[0];
    const faq = match?.score > 0 ? match.faq : null;
    const requestedAgent = /\b(agent|human|representative|person)\b/i.test(message);
    const escalated = !faq || requestedAgent;
    let reply;
    let ticketId = null;
    if (escalated) {
      reply = "I could not answer that confidently. I have created a support ticket for a human agent.";
      ticketId = `TK-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    } else {
      reply = await generateAnswer(message, faq, env);
    }

    const statements = [
      env.DB.prepare("INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)").bind(sessionId, message),
      env.DB.prepare("INSERT INTO messages (conversation_id, role, content, provider) VALUES (?, 'assistant', ?, ?)").bind(sessionId, reply, escalated ? "ticket-escalation" : env.OPENAI_API_KEY ? "openai-or-faq" : env.GEMINI_API_KEY ? "gemini-or-faq" : "faq"),
      env.DB.prepare("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(sessionId)
    ];
    if (ticketId) {
      statements.push(
        env.DB.prepare("INSERT INTO tickets (id, conversation_id, message, status) VALUES (?, ?, ?, 'pending')")
          .bind(ticketId, sessionId, message)
      );
    }
    await env.DB.batch(statements);
    return json({ sessionId, reply, escalated, ticketId });
  }

  if (method === "GET" && url.pathname.startsWith("/api/conversations/")) {
    const sessionId = decodeURIComponent(url.pathname.slice("/api/conversations/".length));
    const result = await env.DB.prepare(
      "SELECT role, content, created_at AS timestamp FROM messages WHERE conversation_id = ? ORDER BY id"
    ).bind(sessionId).all();
    return json(result.results || []);
  }

  if (url.pathname === "/api/tickets" || url.pathname.startsWith("/api/tickets/") ||
      url.pathname === "/api/faqs" || url.pathname.startsWith("/api/faqs/")) {
    const user = await requireAdmin(request, env);
    if (!user) return json({ error: "Authentication required." }, 401);
  }

  if (method === "GET" && url.pathname === "/api/tickets") {
    const result = await env.DB.prepare("SELECT * FROM tickets ORDER BY created_at DESC").all();
    return json((result.results || []).map((ticket) => ({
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
  }

  const ticketMatch = url.pathname.match(/^\/api\/tickets\/([^/]+)$/);
  if (method === "PATCH" && ticketMatch) {
    const body = await request.json();
    if (!["pending", "resolved"].includes(body.status)) return json({ error: "Invalid ticket status." }, 400);
    const result = await env.DB.prepare(
      "UPDATE tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
    ).bind(body.status, ticketMatch[1]).run();
    if (!result.meta.changes) return json({ error: "Ticket not found." }, 404);
    return json({ id: ticketMatch[1], status: body.status });
  }

  if (method === "GET" && url.pathname === "/api/faqs") {
    const result = await env.DB.prepare("SELECT * FROM faqs ORDER BY id").all();
    return json(result.results || []);
  }

  const faqMatch = url.pathname.match(/^\/api\/faqs\/([^/]+)$/);
  if (method === "PUT" && faqMatch) {
    const body = await request.json();
    const existing = await env.DB.prepare("SELECT * FROM faqs WHERE id = ?").bind(faqMatch[1]).first();
    if (!existing) return json({ error: "FAQ not found." }, 404);
    await env.DB.prepare(
      "UPDATE faqs SET question = ?, answer = ?, keywords = ?, active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
    ).bind(
      typeof body.question === "string" ? body.question : existing.question,
      typeof body.answer === "string" ? body.answer : existing.answer,
      typeof body.keywords === "string" ? body.keywords : existing.keywords,
      typeof body.active === "boolean" ? Number(body.active) : existing.active,
      faqMatch[1]
    ).run();
    return json({ ...existing, ...body });
  }

  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/")) {
        if (request.method === "OPTIONS") {
          return new Response(null, {
            status: 204,
            headers: {
              "Access-Control-Allow-Origin": env.APP_ORIGIN || "*",
              "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,OPTIONS",
              "Access-Control-Allow-Headers": "Content-Type,Authorization"
            }
          });
        }
        const response = await handleApi(request, env);
        const headers = new Headers(response.headers);
        headers.set("Access-Control-Allow-Origin", env.APP_ORIGIN || "*");
        headers.set("X-Content-Type-Options", "nosniff");
        headers.set("Referrer-Policy", "no-referrer");
        return new Response(response.body, { status: response.status, headers });
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error("Request failed", error);
      return json({ error: "An unexpected server error occurred." }, 500);
    }
  }
};
