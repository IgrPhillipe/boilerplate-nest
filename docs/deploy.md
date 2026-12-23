# Deploy

What to configure to run the API in production.

## Production settings

- `NODE_ENV=production` turns Swagger UI off and refuses the JWT secrets of `.env.example`. Generate one per secret with `openssl rand -base64 48`.
- The Docker image runs as a non-root user, with production dependencies only, and applies pending migrations on start (see "Docker"). Outside Docker, `pnpm db:migrate:deploy` applies them.
- `pnpm docker:up` loads `.env`, which overrides the `NODE_ENV=production` of the image. Set `NODE_ENV=production` and real JWT secrets there for a production setup.
- `pnpm db:seed` refuses the admin password of `.env.example` unless `NODE_ENV` is `development` or `test`. An unset `NODE_ENV` counts as production.

## Database connection

The app, the seed and the Prisma CLI connect to the same database: `DATABASE_URL` when it is set, and the `DB_*` variables otherwise. `DB_*` build a URL without SSL. **For SSL, set `DATABASE_URL`**, with its settings in the query string.

The app and the Prisma CLI read those settings differently. This value is the safe one for both, and the one to use where they share the variable, as in the Docker image:

```
DATABASE_URL=postgresql://user:password@host:5432/database?sslmode=require&sslaccept=strict
```

| Query string                           | App (`pg`)                          | Prisma CLI (`migrate deploy`)                                              |
| -------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------- |
| `sslmode=require&sslaccept=strict`     | Checks the certificate and the host | Checks the certificate and the host                                        |
| `sslmode=require`                      | Checks the certificate and the host | **Accepts any certificate**                                                |
| `sslmode=verify-full`                  | Checks the certificate and the host | **Accepts any certificate**, and no SSL at all: it doesn't know this value |
| `sslmode=verify-full&sslaccept=strict` | Checks the certificate and the host | Checks a certificate, but **accepts a server without SSL**                 |
| `sslmode=no-verify`                    | Accepts any certificate             | **Accepts any certificate**, and no SSL at all                             |
| `sslmode=disable`                      | No SSL                              | No SSL                                                                     |

- With `sslmode=require` the app logs a warning at the first connection: **version 9 of `pg` will stop checking the certificate for it**. Before that upgrade, give the app `sslmode=verify-full`, and the CLI, in a step of its own (`MIGRATE_ON_START=false`), the value above.
- For a server whose certificate a private CA signed, add the path of the CA certificate twice: `&sslrootcert=<path>` for the app and `&sslcert=<path>` for the CLI. In Docker, mount the file into the container.

### SSL variables that changed

`DB_SSL_MODE` and `DB_SSL_CA` are gone, and the app, the seed and the Prisma CLI refuse to start while either has a value: delete them from your `.env` and your deployment, and set SSL in `DATABASE_URL`, in place of the `DB_*` variables.

- `DB_SSL_MODE=verify-full`: end the URL with `?sslmode=require&sslaccept=strict`.
- `DB_SSL_MODE=no-verify`: `?sslmode=no-verify` for the app. With it, the Prisma CLI would silently connect without SSL to a server that doesn't offer it, so run the migrations in a step of its own (`MIGRATE_ON_START=false`) with `?sslmode=require`.
- `DB_SSL_MODE=disable`: nothing to write, since `DB_*` connect without SSL.
- `DB_SSL_CA=<path>` (a private CA): add `&sslrootcert=<path>&sslcert=<path>` to the `verify-full` value.

## Behind a proxy

The failed login limit counts by client address, so the app must know which address is the client's. Set `TRUST_PROXY_HOPS` to the number of reverse proxies between the internet and the app, each of which adds the address it saw to `X-Forwarded-For`: `0` (the default) when clients connect straight to the app, `1` behind one load balancer or nginx, `2` behind a CDN and a load balancer.

- **Too low:** every client seems to come from the proxy, so they share one address and one limit. One person's failures can block everyone's login.
- **Too high:** the app believes an entry of `X-Forwarded-For` that the client wrote, so a client can forge a new address for each request and escape the limit.

Each proxy must add the address itself, or the app trusts the header the client sent. In nginx:

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

The app must also be reachable only through those proxies: a client that connects straight to it skips the hops you counted.

The address is counted as the proxy writes it, so it must come without a port: with one, each connection looks like a new client and escapes the limit.

The limit is 10 failures per email and address, and `LOGIN_FAILURE_LIMIT_PER_IP` (default 100) per address over every email, in 15 minutes. The counts live in the memory of one instance: several instances each keep their own, and a restart forgets them. See [architecture.md](architecture.md), "Failed login limit".

### Login limit variables that changed

`LOGIN_RATE_LIMIT` and `LOGIN_RATE_TTL_MS` are gone, and the app ignores them: delete them from your `.env` and your deployment. They counted every login of an address. `LOGIN_FAILURE_LIMIT_PER_IP` replaces them and counts only failed ones, in a window of 15 minutes that isn't configurable. If a proxy is in front of the app, set `TRUST_PROXY_HOPS` too.

## Docker

The image starts with `scripts/docker-start.sh`: it applies the pending migrations, then becomes the API. A migration that fails stops the start with a non-zero exit code. The image has Prisma's schema engine, so starting needs no network but the database.

### `MIGRATE_ON_START`

`true` (the default) or `false`; anything else stops the start. With several instances, or a migration that needs care (a long one, or one that locks a table), apply it as a step of its own and set `MIGRATE_ON_START=false` on the instances:

```bash
docker run --rm --env-file <file> <image> ./node_modules/.bin/prisma migrate deploy
```

### A database made before the single migration

The first migrations became one, `init`, which fails on a database that has the old ones, since its tables exist. `pnpm exec prisma migrate reset` recreates a local database and **erases its data**; the test one (`<DB_NAME>_e2e`) has to be dropped, and the next `pnpm test:e2e` creates it. A project that already has data keeps its own migrations instead of taking this one.

### Stopping

On `SIGTERM` the API closes the server, answers the requests still running, closes the database connections and exits with code 0. That takes as long as the slowest request, and a request to a database that hangs may not end. Docker kills a container after 10 seconds by default, so `docker-compose.yml` sets `stop_grace_period: 40s`. Give it 40 seconds elsewhere too: `docker run --stop-timeout 40`, `terminationGracePeriodSeconds` on Kubernetes (default 30) or `stopTimeout` on Amazon ECS (default 30). Past that time the process is killed and its running requests are lost.

Three cases don't end that way:

- A client that sent only part of a request holds the stop until the container is killed. A proxy that reads whole requests before passing them on avoids it.
- A `SIGTERM` in the first moments of the API's start, before it listens for signals, is ignored: the API starts, and is killed when the time runs out.
- With `docker run --init`, or wherever Node isn't PID 1, a clean stop exits with code 143 instead of 0.

A stop during a migration lets it finish, and then doesn't start the API. If the time runs out first, the container is killed, but **Postgres may still finish and commit the migration while Prisma has it as failed**, and the next start refuses to go on (`P3009`). Check what it changed in the database, then run `./node_modules/.bin/prisma migrate resolve` with `--applied <migration>` or `--rolled-back <migration>`.

### Container health check

The image's `HEALTHCHECK` calls `GET /health`, so a database outage doesn't get the API restarted. It allows about two and a half minutes to start: an orchestrator that replaces unhealthy containers, such as Docker Swarm, would kill a longer migration. Kubernetes ignores it: point the liveness probe at `/health` and the readiness probe at `/health/ready`.

## Health checks

- `GET /health` answers 200 while the process runs, and never asks the database. Use it for liveness: restarting the app doesn't fix a database that is down.
- `GET /health/ready` runs a cheap query, and answers 503 when the database is down or takes over 2 seconds. Use it for readiness, to stop sending traffic to an instance. The answer never says why. The log does, with the code of Node (`ECONNREFUSED`) or of Postgres (`28P01`, a wrong password; [SQLSTATE](https://www.postgresql.org/docs/17/errcodes-appendix.html)), or "no answer" when there is none, and never with the host, user or database.
