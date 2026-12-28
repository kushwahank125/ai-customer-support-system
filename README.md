# AI Customer Support System

A full-stack React and Express customer-support demo with FAQ matching, optional LLM-generated answers, conversation history, and human-agent ticket escalation.

## Features

- React chat interface
- Express REST API
- JSON FAQ knowledge base
- Keyword FAQ matching
- Optional Gemini or OpenAI answer generation
- Ticket escalation for unmatched queries or agent requests
- Persistent conversation and ticket JSON data
- Admin ticket dashboard
- Responsive UI

## Start locally

1. Install Node.js LTS and restart VS Code.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and optionally add `GEMINI_API_KEY` or `OPENAI_API_KEY`.
4. Run `npm run dev`.
5. Open `http://localhost:5173`.

The Express API runs at `http://localhost:5000`.

## Useful API requests

```bash
curl -X POST http://localhost:5000/api/chat -H "Content-Type: application/json" -d "{\"message\":\"How do I reset my password?\"}"
```

```bash
curl http://localhost:5000/api/tickets
```

## Interview project notes

- The React client sends only the message and session ID.
- The Express route validates input and searches the FAQ data.
- FAQ matching counts overlapping words and chooses the highest-scoring FAQ.
- A provider API is used only when a provider key is configured; otherwise the FAQ answer is returned directly.
- An unresolved question or a request for a human creates a pending support ticket.

## Project Documentation

- [Requirements specification](./REQUIREMENTS.md)
- [Production implementation roadmap](./IMPLEMENTATION_ROADMAP.md)

## Production setup

Set these environment variables before deployment:

- `JWT_SECRET`: a long random secret
- `ADMIN_EMAIL`: support administrator email
- `ADMIN_PASSWORD`: strong initial administrator password
- `DATABASE_PATH`: private persistent database path
- `OPENAI_API_KEY` or `GEMINI_API_KEY`: optional LLM provider

The application uses SQLite for local and single-instance deployments. A multi-instance public deployment should replace SQLite with PostgreSQL and configure a persistent database service.
