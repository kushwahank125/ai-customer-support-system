import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

function App() {
  const [view, setView] = useState("chat");
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Hello! How can I help you today?" }
  ]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [loading, setLoading] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [adminSection, setAdminSection] = useState("tickets");
  const [adminNotice, setAdminNotice] = useState("");
  const [savingFaq, setSavingFaq] = useState("");
  const [token, setToken] = useState("");
  const [login, setLogin] = useState({ email: "", password: "" });
  const [authError, setAuthError] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (view !== "admin" || !token) return;
    let active = true;
    const resource = adminSection === "tickets" ? "tickets" : "faqs";
    fetch(`/api/${resource}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Unable to load ${resource}.`);
        return data;
      })
      .then((data) => {
        if (!active) return;
        if (resource === "tickets") setTickets(data);
        else setFaqs(data);
        setAdminNotice("");
      })
      .catch((error) => {
        if (active) setAdminNotice(error.message);
      });
    return () => { active = false; };
  }, [view, token, adminSection]);

  async function adminLogin(event) {
    event.preventDefault();
    setAuthError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(login)
    });
    const data = await response.json();
    if (!response.ok) {
      setAuthError(data.error || "Login failed.");
      return;
    }
    setToken(data.token);
  }

  async function sendMessage(event) {
    event.preventDefault();
    const message = input.trim();
    if (!message || loading) return;

    setMessages((current) => [...current, { role: "user", content: message }]);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, sessionId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to get a reply.");
      setSessionId(data.sessionId);
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: data.reply,
          ticketId: data.ticketId
        }
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        { role: "assistant", content: error.message }
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function updateTicket(ticketId, status) {
    const response = await fetch(`/api/tickets/${ticketId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status })
    });
    const data = await response.json();
    if (!response.ok) {
      setAdminNotice(data.error || "Unable to update ticket.");
      return;
    }
    setTickets((current) =>
      current.map((ticket) => ticket.id === ticketId ? { ...ticket, status } : ticket)
    );
    setAdminNotice(`Ticket ${ticketId} updated.`);
  }

  async function saveFaq(faq) {
    setSavingFaq(faq.id);
    setAdminNotice("");
    try {
      const response = await fetch(`/api/faqs/${encodeURIComponent(faq.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(faq)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save FAQ.");
      setFaqs((current) => current.map((item) => item.id === faq.id ? { ...item, ...data } : item));
      setAdminNotice("Knowledge-base article saved.");
    } catch (error) {
      setAdminNotice(error.message);
    } finally {
      setSavingFaq("");
    }
  }

  function updateFaq(faqId, field, value) {
    setFaqs((current) =>
      current.map((faq) => faq.id === faqId ? { ...faq, [field]: value } : faq)
    );
  }

  return (
    <main className="app-shell">
      <nav className="nav">
        <div>
          <span className="brand-mark">AI</span>
          <strong>Support Desk</strong>
        </div>
        <div className="tabs" role="tablist">
          <button className={view === "chat" ? "active" : ""} onClick={() => setView("chat")}>Chat</button>
          <button className={view === "admin" ? "active" : ""} onClick={() => setView("admin")}>Admin</button>
        </div>
      </nav>

      {view === "chat" ? (
        <section className="chat-card">
          <header className="chat-header">
            <div className="agent-avatar">A</div>
            <div>
              <h1>Customer Support</h1>
              <p><span className="online-dot" /> Online</p>
            </div>
          </header>

          <div className="messages" aria-live="polite">
            {messages.map((message, index) => (
              <div key={index} className={`message ${message.role}`}>
                <div className="bubble">
                  {message.content}
                  {message.ticketId && <span className="ticket-tag">Ticket {message.ticketId}</span>}
                </div>
              </div>
            ))}
            {loading && (
              <div className="message assistant">
                <div className="bubble typing"><span /><span /><span /></div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form className="composer" onSubmit={sendMessage}>
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type your message..."
              aria-label="Message"
            />
            <button type="submit" disabled={loading || !input.trim()} aria-label="Send">
              Send
            </button>
          </form>
        </section>
      ) : (
        <section className="admin-card">
          {!token ? (
            <form className="login-card" onSubmit={adminLogin}>
              <p className="eyebrow">Restricted area</p>
              <h1>Support login</h1>
              {authError && <p className="login-error">{authError}</p>}
              <input
                type="email"
                value={login.email}
                onChange={(event) => setLogin((current) => ({ ...current, email: event.target.value }))}
                placeholder="Admin email"
                required
              />
              <input
                type="password"
                value={login.password}
                onChange={(event) => setLogin((current) => ({ ...current, password: event.target.value }))}
                placeholder="Password"
                required
              />
              <button type="submit">Sign in</button>
            </form>
          ) : (
          <>
          <div className="admin-heading">
            <div>
              <p className="eyebrow">Support operations</p>
              <h1>{adminSection === "tickets" ? "Escalation tickets" : "Knowledge base"}</h1>
            </div>
            <button className="secondary" onClick={() => { setToken(""); setTickets([]); setFaqs([]); }}>Sign out</button>
          </div>
          <div className="admin-tabs" role="tablist" aria-label="Admin sections">
            <button className={adminSection === "tickets" ? "active" : ""} onClick={() => setAdminSection("tickets")}>Tickets</button>
            <button className={adminSection === "faqs" ? "active" : ""} onClick={() => setAdminSection("faqs")}>Knowledge base</button>
          </div>
          {adminNotice && <p className="admin-notice" role="status">{adminNotice}</p>}
          {adminSection === "tickets" && tickets.length === 0 ? (
            <div className="empty-state">No escalation tickets yet.</div>
          ) : adminSection === "tickets" ? (
            <div className="ticket-list">
              {tickets.map((ticket) => (
                <article className="ticket" key={ticket.id}>
                  <div>
                    <div className="ticket-title">
                      <strong>{ticket.id}</strong>
                      <span className={`status ${ticket.status}`}>{ticket.status}</span>
                    </div>
                    <p>{ticket.message}</p>
                    <time>{new Date(ticket.createdAt).toLocaleString()}</time>
                  </div>
                  <button
                    className={ticket.status === "resolved" ? "secondary" : ""}
                    onClick={() => updateTicket(ticket.id, ticket.status === "resolved" ? "pending" : "resolved")}
                  >
                    {ticket.status === "resolved" ? "Reopen" : "Resolve"}
                  </button>
                </article>
              ))}
            </div>
          ) : faqs.length === 0 ? (
            <div className="empty-state">No knowledge-base articles found.</div>
          ) : (
            <div className="faq-list">
              {faqs.map((faq) => (
                <article className="faq-editor" key={faq.id}>
                  <div className="faq-editor-heading">
                    <strong>{faq.id}</strong>
                    <label className="faq-active">
                      <input
                        type="checkbox"
                        checked={Boolean(faq.active)}
                        onChange={(event) => updateFaq(faq.id, "active", event.target.checked)}
                      />
                      Active
                    </label>
                  </div>
                  <label>
                    Question
                    <input value={faq.question} onChange={(event) => updateFaq(faq.id, "question", event.target.value)} />
                  </label>
                  <label>
                    Approved answer
                    <textarea rows="3" value={faq.answer} onChange={(event) => updateFaq(faq.id, "answer", event.target.value)} />
                  </label>
                  <label>
                    Keywords (comma-separated)
                    <input value={faq.keywords} onChange={(event) => updateFaq(faq.id, "keywords", event.target.value)} />
                  </label>
                  <button disabled={savingFaq === faq.id} onClick={() => saveFaq(faq)}>
                    {savingFaq === faq.id ? "Saving..." : "Save article"}
                  </button>
                </article>
              ))}
            </div>
          )}
          </>
          )}
        </section>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
