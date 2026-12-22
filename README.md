# Internship Tracker

[![CI](https://github.com/Muhammad-Ammad-Irshad/Internship-Tracker/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Muhammad-Ammad-Irshad/Internship-Tracker/actions/workflows/ci.yml)

## Setup

### Prerequisites

- Git
- Docker Engine with Docker Compose v2

### Run with Docker

1. Clone the repository and enter the project directory:

   ```sh
   git clone https://github.com/Muhammad-Ammad-Irshad/Internship-Tracker.git
   cd Internship-Tracker
   ```

2. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

   On macOS or Linux, use `cp .env.example .env`. Update `DB_PASSWORD` and
   `SESSION_SECRET` in `.env` before using the app beyond local development.

3. Build and start the application and database:

   ```sh
   docker compose up --build
   ```

   The app waits for PostgreSQL, runs migrations, seeds demo accounts on the
   first startup, and then starts the web server. The database tracks completed
   seeders so subsequent starts do not recreate the demo data.

4. Open [http://localhost:3000](http://localhost:3000).

Demo sign-in accounts:

| Role | Email | Password |
| --- | --- | --- |
| Placement officer | `officer@university.edu` | `Officer@123` |
| Employer | `employer1@northstar.example.edu` | `Employer@123` |
| Student | `maddy@student.university.edu` | `maddy123` |
| Student | `ayesha.khan@student.university.edu` | `Student@123` |

The other seeded employers use the same employer password. Maddy uses the
password shown above; the other seeded students use `Student@123`. Docker Compose
defaults `SESSION_COOKIE_SECURE` to `false` for local HTTP access. Set it to
`true` when serving the app over HTTPS.

To stop the containers while preserving the database and uploaded CVs, run
`docker compose down`. The named volumes can be deleted with
`docker compose down --volumes`; this permanently removes the persisted data.

### Run without Docker

1. Install Node.js 22 and PostgreSQL 16.
2. Create a PostgreSQL database and user, then set their values in `.env`.
   Copy `.env.example` if you have not already created the file.
3. Install dependencies, apply migrations, seed demo data, and start the app:

   ```sh
   npm install
   npm run migrate
   npm run seed
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000). Demo accounts are listed
   above.

### Run tests

Create the `internship_test` PostgreSQL database and configure the test database
connection in `.env` (`DB_NAME_TEST=internship_test`). Apply its migrations and
run Jest:

```sh
npm run migrate:test
npm test
```

### Performance check

The performance tools use a separate PostgreSQL database (`internship_perf` by
default), never the configured development or test database. Set `DB_NAME_PERF`
to another isolated database name if needed, create that database, then apply its
migrations and seed the repeatable 3,000-application dataset:

```sh
npm run migrate:perf
npm run seed:large
npm run perf
```

`seed:large` truncates only the configured performance database before reseeding.
The benchmark starts a temporary app server, signs in as seeded student, employer,
and officer accounts, and makes 20 requests per endpoint. Results and machine
details are recorded in [docs/performance-results.md](docs/performance-results.md).