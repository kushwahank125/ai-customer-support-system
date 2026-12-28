# AI Customer Support System - Requirements

## 1. Project Overview

The system is an AI-assisted customer-support application for handling common customer queries, preserving chat history, and escalating unresolved requests to human agents.

The repository includes both a local Express prototype and a public Cloudflare Workers + D1 deployment. The hosted demo has persistent D1 storage, admin authentication, API input limits, and per-IP chat limits. A full commercial service still requires operational monitoring, privacy controls, and a human-agent workflow.

## 2. Functional Requirements

### Customer Chat

- FR-1: Customers can send text messages through a responsive React interface.
- FR-2: The system validates empty and oversized messages.
- FR-3: Messages are associated with a conversation session.
- FR-4: The system answers supported FAQs using the configured knowledge base.
- FR-5: LLM providers can generate natural answers only from approved support context.
- FR-6: Unmatched questions are escalated to a human-agent ticket.
- FR-7: Explicit requests for an agent or representative create a ticket.
- FR-8: Customers can view their current conversation history during a session.

### Knowledge Base

- FR-9: Support articles contain a title, category, question, answer, keywords, and active status.
- FR-10: Administrators can edit, disable, and view support articles in the authenticated knowledge-base editor.
- FR-10a: Article creation, categories, revisions, and audit history remain future work.
- FR-11: The system records which article or source informed each response.
- FR-12: Knowledge-base changes should not expose private or authentication data.

### Ticket Management

- FR-13: Tickets contain ID, session, customer message, category, status, priority, timestamps, and assigned agent.
- FR-14: Administrators can view, filter, assign, reopen, and resolve tickets.
- FR-15: Status changes are recorded in a ticket history.
- FR-16: New tickets notify the support team.

### Authentication

- FR-17: Public customers can start chats without creating an account.
- FR-18: Admin and agent pages require authentication.
- FR-19: Different roles can manage tickets and knowledge bases according to permissions.
- FR-20: Passwords and API keys are never returned by application APIs.

## 3. Non-Functional Requirements

- NFR-1: The chat endpoint should return normal responses within 3 seconds without an external LLM.
- NFR-2: The application should use HTTPS in production.
- NFR-3: Personal data must be encrypted in transit and protected at rest.
- NFR-4: API requests must use rate limiting and input limits.
- NFR-5: The application must protect against prompt injection and unapproved tool actions.
- NFR-6: Application logs must not contain API keys or unredacted sensitive customer data.
- NFR-7: The interface must remain usable on mobile and desktop devices.
- NFR-8: Database connections must use environment-based configuration.
- NFR-9: Automated tests must cover chat routing, ticket escalation, authentication, and ticket updates.
- NFR-10: Backups and recovery procedures must be documented.

## 4. Current Repository Status

| Area | Current implementation | Required production change |
|---|---|---|
| Frontend | React and Vite chat, authenticated ticket admin, FAQ editor | Agent workflows, expanded accessibility review |
| API | Express for local use; Worker REST endpoints when deployed | Full agent role management and additional abuse monitoring |
| FAQ matching | Whole-word keyword score and editable active FAQs | Ranked search or vector search |
| AI | FAQ answers by default; optional Gemini/OpenAI integration | Provider key, prompt controls, usage limits |
| Conversations | Local SQLite or hosted Cloudflare D1 | Retention and deletion process |
| Tickets | Local SQLite or hosted Cloudflare D1 | Agent assignment, notifications, and audit history |
| Hosting | Public Cloudflare Workers deployment | Production support processes, monitoring, privacy policy |
| Data protection | Secret-stored admin credentials, HTTPS, request limits | Consent, data retention and deletion process, monitoring |

## 5. Data Model

### Conversation

- id
- customerId or anonymousSessionId
- status
- messages
- createdAt
- updatedAt

### Message

- id
- conversationId
- role
- content
- sourceFaqId
- provider
- timestamp

### Ticket

- id
- conversationId
- category
- status
- priority
- assignedAgentId
- customerMessage
- createdAt
- resolvedAt

### FAQ

- id
- question
- answer
- keywords
- category
- active
- version
- updatedAt
