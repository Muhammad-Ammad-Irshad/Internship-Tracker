# Internship Application Tracker

## Project Stack

- Node.js 22
- Express
- EJS
- PostgreSQL
- Sequelize with migrations
- express-session
- bcrypt
- Socket.IO
- Jest and Supertest
- CommonJS modules

## Architecture

- Follow a layered architecture:
  `routes -> controllers -> services -> models`
- Routes must only register HTTP endpoints, bind middleware, and delegate to controllers.
- Controllers must translate HTTP requests and responses; they must not contain business logic or directly access models.
- Services must contain business logic and coordinate model operations.
- Models and Sequelize migrations must contain persistence and data-definition concerns.
- Reusable middleware, utilities, configuration, and view helpers belong in dedicated folders.
- Keep route handlers thin and keep request-specific data flow explicit.

## Implementation Rules

- Use CommonJS for modules: `const`/`require` and `module.exports`.
- Use 2-space indentation.
- Use `async`/`await` for asynchronous code. Do not use promise chains for application logic.
- Define and catch errors at appropriate boundaries. Do not expose stack traces or internal database details to users.
- Read secrets and environment-specific configuration from environment variables.
- Never commit credentials, session secrets, database passwords, or generated secrets.
- Validate every external input with `express-validator`, including route parameters, query parameters, request bodies, and session-derived values where they are accepted as input.
- Run validation middleware before controller logic and return clear, user-safe validation errors.
- Store password hashes with `bcrypt`; never store or log plaintext passwords.
- Configure `express-session` securely according to the environment, and avoid storing sensitive application data in sessions.
- Use Sequelize migrations for schema changes. Do not rely on unchecked model synchronization in production.
- Use parameterized Sequelize operations or model APIs; do not construct SQL from untrusted input.
- Keep EJS templates presentation-focused. Avoid embedded business logic and never render unescaped user-controlled content unless explicitly intended and safe.
- Treat Socket.IO events as untrusted input and validate payloads and authorization on the server.

## JSDoc

- Write JSDoc for every exported service function.
- JSDoc should describe purpose, parameters, return value or resolved result, and thrown or expected error cases.
- Keep JSDoc accurate when the function signature or behavior changes.

Example:

```js
/**
 * Create an internship application for a user.
 *
 * @param {number} userId - Authenticated user's database ID.
 * @param {object} applicationData - Validated application fields.
 * @returns {Promise<object>} The created application.
 * @throws {Error} If the application cannot be created.
 */
async function createApplication(userId, applicationData) {
  // Implementation
}

module.exports = { createApplication };
```

## Testing

- Use Jest for unit and service tests and Supertest for HTTP integration tests.
- Add at least one Jest test for every exported service function.
- Cover successful behavior and relevant failure or validation paths.
- Mock database and external dependencies for service unit tests.
- Test HTTP behavior at the route/controller boundary with Supertest without duplicating every service test.
- Name test files consistently, for example `*.test.js`, alongside or in a clear `tests/` hierarchy.
- Keep tests deterministic and isolated; clean up database state and Jest mocks.
- Do not assert or log secrets, passwords, full session cookies, or stack traces.

## Error Handling

- Use a centralized Express error-handling middleware.
- Log stack traces and internal error details only on the server.
- Send a stable, user-safe message and an appropriate HTTP status code to clients.
- Handle Sequelize validation, not-found, authorization, authentication, and unexpected server errors distinctly where needed.
- Always release or clean up resources in error paths.

## Development Practices

- Validate changes with the smallest relevant Jest or Supertest command.
- Update migrations and model definitions together when schema changes are required.
- Preserve existing naming, folder structure, and module export patterns.
- Keep changes focused and avoid unrelated formatting or refactoring.
