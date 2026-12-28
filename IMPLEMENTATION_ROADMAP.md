# Production Implementation Roadmap

## Completed for the free hosted demo

- Deployed the React application and Worker API on Cloudflare Workers.
- Added Cloudflare D1 for persistent FAQ, conversation, message, and ticket data.
- Added admin login using Worker secrets and signed expiring tokens.
- Added a per-IP chat request limit.
- Added an authenticated admin knowledge-base editor for FAQ answers, keywords, and activation.
- Removed demo conversation and ticket history from the public repository.
- Added API and Worker tests.

Remaining roadmap items below are needed before treating the demo as a commercial support service.

## Phase 1 - Repository Cleanup

- Remove sample conversations and tickets from public source control.
- Replace public JSON storage with a database.
- Add environment examples without secrets.
- Document local setup and deployment variables.
- Add license and security policy.

## Phase 2 - Database and Persistence

- Select PostgreSQL for relational conversations, tickets, users, and FAQ versions.
- Add a migration system.
- Add indexes for conversation, ticket status, and creation time.
- Store only approved support content and required personal data.
- Add retention and deletion jobs.

## Phase 3 - Authentication and Authorization

- Add sign-in for support agents and administrators.
- Use secure HTTP-only session cookies or short-lived access tokens.
- Define customer, agent, supervisor, and administrator roles.
- Protect ticket and knowledge-base endpoints.
- Add audit logs for ticket changes.

## Phase 4 - Reliable AI Assistance

- Maintain approved FAQ/article context.
- Restrict the model from inventing policies or making purchases/refunds.
- Add model provider fallback and timeout handling.
- Add confidence and citation metadata.
- Escalate low-confidence or sensitive requests.
- Set spending limits and usage logging.
- Never place API keys in the browser or public repository.

## Phase 5 - Ticket Operations

- Add ticket categories and priority.
- Add agent assignment and filters.
- Add email or in-app notifications.
- Add ticket conversation history.
- Add resolved, reopened, and audit states.

## Phase 6 - Deployment

- Deploy the API and database.
- Build and serve the React frontend.
- Configure HTTPS and environment variables.
- Configure health checks and production logs.
- Use separate development and production databases.
- Add database backups and restore verification.

## Phase 7 - Quality and Compliance

- Add unit, integration, and end-to-end tests.
- Add error tracking and uptime monitoring.
- Add privacy notice and data deletion behavior.
- Test prompt injection and unauthorized API access.
- Run load testing for chat and ticket endpoints.
- Publish API documentation.

## Definition of Done

A production version is complete when:

- Customers and agents use separate authorized interfaces.
- Data is stored in a persistent private database.
- Tickets can be assigned, tracked, and resolved.
- The AI answers only from approved context.
- Low-confidence answers are escalated.
- Secrets are excluded from source control.
- Automated tests pass in CI.
- The application is deployed over HTTPS.
- Monitoring, backup, and incident procedures exist.
