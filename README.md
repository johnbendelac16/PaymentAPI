# PayPlus API

Payment processing API with wallets, merchants, transactions, and a ledger — built with Node.js, TypeScript, Express, and PostgreSQL.

---

## Running the API

### Option 1 — Docker Compose (recommended, no local Postgres needed)

**Requirements:** Docker and Docker Compose

```bash
docker compose up --build
```

That's it. This starts a Postgres container and the API, runs migrations automatically, and exposes the API on `http://localhost:3000`.

Verify it's running:
```bash
curl http://localhost:3000/health
# {"status":"ok","db":"ok","uptime":...}
```

To stop:
```bash
docker compose down
```

---

### Option 2 — Local development

**Requirements:** Node.js 20+, PostgreSQL running locally

**1. Install dependencies**
```bash
npm install
```

**2. Create the database**
```bash
createdb payplus
```

**3. Set the connection string**

Create a `.env` file at the project root:
```
DATABASE_URL=postgres://<your-postgres-user>@localhost:5432/payplus
PORT=3000
```

Replace `<your-postgres-user>` with your local Postgres username (e.g. `postgres` or your system username).

**4. Run migrations**
```bash
npm run migrate
```

**5. Start the server**
```bash
npm run dev
```

The API is now available at `http://localhost:3000`.

Verify:
```bash
curl http://localhost:3000/health
# {"status":"ok","db":"ok","uptime":...}
```

---

## Running tests

Tests require a separate local Postgres database (no mocks — tests hit a real DB).

```bash
createdb payplus_test
npm test
```

---

## Quick start — create a wallet and make a charge

```bash
# 1. Create a merchant
curl -s -X POST http://localhost:3000/api/merchants \
  -H "Content-Type: application/json" \
  -d '{"name": "Acme Store"}' | jq .

# 2. Create a wallet (save the returned id)
curl -s -X POST http://localhost:3000/api/wallets \
  -H "Content-Type: application/json" \
  -d '{"owner_id": "user-1", "currency": "ILS", "initial_balance": "200.00"}' | jq .

# 3. Charge the wallet
curl -s -X POST http://localhost:3000/api/transactions/charge \
  -H "Content-Type: application/json" \
  -d '{"wallet_id": "<wallet_id>", "merchant_id": "<merchant_id>", "amount": "80.00", "currency": "ILS"}' | jq .
```

A Postman collection with all endpoints pre-configured is included: `payplus.postman_collection.json`.

---

## API overview

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/wallets` | Create wallet |
| `GET` | `/api/wallets/:id` | Get wallet |
| `GET` | `/api/wallets/:id/ledger-entries` | Wallet ledger |
| `POST` | `/api/merchants` | Create merchant |
| `GET` | `/api/merchants/:id` | Get merchant |
| `POST` | `/api/transactions/charge` | Charge wallet |
| `POST` | `/api/transactions/refund` | Refund a charge (full or partial) |
| `POST` | `/api/transactions/authorize` | Reserve funds (24h TTL) |
| `POST` | `/api/transactions/capture` | Capture an authorization |
| `POST` | `/api/transactions/void` | Release an authorization |
| `GET` | `/api/transactions/:id` | Get transaction |
| `GET` | `/api/transactions` | List transactions |
| `GET` | `/health` | Health check (includes DB ping) |

Pass `client_request_id` on any mutating request for idempotency.

---

## Assumptions

**Currency is wallet-scoped and fixed**
A wallet is created with a single currency (e.g. `ILS`) and all transactions against it must use that same currency. There is no multi-currency wallet or automatic conversion.

**Minor units are always 2 decimal places**
All amounts are stored in the smallest unit assuming 2 decimal places (agorot for ILS, cents for USD, etc.). Currencies with 0 or 3 decimal places (e.g. JPY, KWD) are not supported without code changes.

**Refunds apply only to completed charges**
A refund can only be issued against a `charge` transaction with status `completed`. Captures cannot be directly refunded — to refund a captured payment you would refund the resulting charge record. Declined transactions cannot be refunded.

**Capture takes the full authorized amount**
Partial capture (capturing less than the authorized amount) is not supported. The captured amount always equals the original authorization amount.

**`owner_id` is a free-form string**
There is no `users` table. `owner_id` on a wallet is an opaque string — the caller is responsible for passing a meaningful identifier (e.g. a user UUID from their own system).

**No authentication or authorization**
The API has no auth layer. Any caller can read or modify any wallet or merchant. This is intentional for the scope of this assignment.

**Initial balance can be set at wallet creation**
`POST /api/wallets` accepts an optional `initial_balance` field. This is a convenience for testing and demo purposes; in a real system an initial deposit would go through a separate funding flow.

**Authorization TTL is 24 hours**
The expiry window is hardcoded to 24 hours from the moment of authorization. Expiry is checked lazily at capture time, not by a background process.

**Ledger is append-only**
There are no correction or reversal entries in the ledger. Each transaction produces exactly one immutable ledger row. Refunds and voids create their own positive entries rather than amending previous rows.

---

## Tradeoffs

**Money as integer minor units (agorot)**
Amounts are stored as `BIGINT` in the smallest currency unit and exposed as decimal strings (`"80.00"`) in the API. This eliminates floating-point rounding errors entirely. Input is validated to at most 2 decimal places — `"80.999"` is rejected rather than silently truncated to `"80.99"`. The tradeoff is that all conversion logic must live at the boundary (serializer + `toMinorUnits`/`fromMinorUnits` helpers).

**Optimistic locking over `SELECT FOR UPDATE`**
Wallet balance updates use a `version` column (`UPDATE … WHERE version = $n`). If two concurrent requests race, only one wins; the other retries up to 3 times before returning a 409. Each retry waits a random 0–50ms jitter to prevent thundering-herd re-collisions. This avoids long-held row locks and scales better under read-heavy workloads. The tradeoff is retry complexity and a possible 409 under sustained high concurrency (unlikely in practice with 3 retries).

**Single-entry ledger**
Each transaction produces exactly one ledger row. Refunds produce a positive entry; charges and captures produce a negative one. This keeps the ledger simple to audit and query, at the cost of not modeling double-entry bookkeeping (no offsetting credit/debit pair per event).

**Lazy authorization expiry**
Authorizations are not expired by a background job. Instead, expiry is checked at capture time: if the authorization is past its TTL, the funds are released and a 422 is returned. This removes the need for a cron/worker process, at the cost of funds remaining "reserved" until the next capture attempt. For production use, a background sweeper would be added.

**Real-DB integration tests (no mocks)**
Tests hit a real `payplus_test` database. This catches SQL errors, constraint violations, and concurrency behavior that in-memory mocks would silently pass. The tradeoff is that tests require a running Postgres instance and are slightly slower (~1–2 s total).

**Idempotency via unique constraint**
`client_request_id` has a `UNIQUE` index on `transactions`. Duplicate requests are caught either by a pre-check query or by catching Postgres error `23505` and returning the original result. The pre-check has a small TOCTOU window, which the constraint closes as a safety net.
