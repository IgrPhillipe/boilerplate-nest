# Deploy

What to configure to run the API in production.

## Production settings

- `NODE_ENV=production` turns Swagger UI off and refuses the JWT secrets of `.env.example`. Generate one per secret with `openssl rand -base64 48`.
- The Docker image runs as a non-root user, with production dependencies only, and applies pending migrations on start. Outside Docker, `pnpm db:migrate:deploy` applies them.
- `pnpm docker:up` loads `.env`, which overrides the `NODE_ENV=production` of the image. Set `NODE_ENV=production` and real JWT secrets there for a production setup.
- `pnpm db:seed` refuses the admin password of `.env.example` unless `NODE_ENV` is `development` or `test`. An unset `NODE_ENV` counts as production.

## Database connection

The app, the seed and the Prisma CLI connect to the same database: `DATABASE_URL` when it is set, and the `DB_*` variables otherwise. The database is one host and port: unix sockets written with an empty host and host lists aren't supported. `DATABASE_URL` must name the database, and neither that name nor `DB_NAME` can hold `#`, `?` or `/`. `DB_HOST` takes a name or an IP address; Prisma Studio doesn't reach an IPv6 address. Set SSL with `DB_SSL_MODE`, whichever of the two you use:

| `DB_SSL_MODE` | Connection                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `verify-full` | Encrypted, and the server certificate and host name are checked. Use this in production                                  |
| `no-verify`   | Encrypted, without checking the certificate, so it can be intercepted                                                    |
| `disable`     | No SSL                                                                                                                   |
| unset         | The SSL settings of `DATABASE_URL` (`sslmode=require` checks the certificate); without any, the app connects without SSL |

`pnpm db:studio` follows these settings too; with `--url`, Studio takes that URL as it is instead. With `verify-full`, `DB_SSL_CA` is the path of the CA certificate of a server signed by a private one, as several hosted databases are. In Docker, mount that file into the container.

## Behind a proxy

The failed login limit counts by client address, so the app must know which address is the client's. Set `TRUST_PROXY_HOPS` to the number of reverse proxies between the internet and the app, each of which adds the address it saw to `X-Forwarded-For`: `0` (the default) when clients connect straight to the app, `1` behind one load balancer or nginx, `2` behind a CDN and a load balancer.

- **Too low:** every client seems to come from the proxy, so they share one address and one limit. One person's failures can block everyone's login.
- **Too high:** the app believes an entry of `X-Forwarded-For` that the client wrote, so a client can forge a new address for each request and escape the limit.

Each proxy must add the address itself, or the app trusts the header the client sent. In nginx:

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

The app must also be reachable only through those proxies: a client that connects straight to it skips the hops you counted.

The limit is 10 failures per email and address, and `LOGIN_FAILURE_LIMIT_PER_IP` (default 100) per address over every email, in 15 minutes. The counts live in the memory of one instance: several instances each keep their own, and a restart forgets them. See [architecture.md](architecture.md), "Failed login limit".

### Login limit variables that changed

`LOGIN_RATE_LIMIT` and `LOGIN_RATE_TTL_MS` are gone, and the app ignores them: delete them from your `.env` and your deployment. They counted every login of an address. `LOGIN_FAILURE_LIMIT_PER_IP` replaces them and counts only failed ones, in a window of 15 minutes that isn't configurable. If a proxy is in front of the app, set `TRUST_PROXY_HOPS` too.

## Health checks

- `GET /health` answers 200 while the process runs, and never asks the database. Use it for liveness: restarting the app doesn't fix a database that is down.
- `GET /health/ready` runs a cheap query, and answers 503 when the database is down or takes over 2 seconds. Use it for readiness, to stop sending traffic to an instance. The answer never says why; the log does, as a code in `error.cause.message` and never with the host, user or database:

| Code                | Meaning                                              |
| ------------------- | ---------------------------------------------------- |
| `ECONNREFUSED`      | Nothing listens on that host and port                |
| `ENOTFOUND`         | The host name doesn't exist                          |
| `TIMEOUT`           | No answer in time, or no free connection in the pool |
| `28P01`             | Wrong user or password                               |
| `3D000`             | The database doesn't exist                           |
| `SSL_NOT_SUPPORTED` | `DB_SSL_MODE` asks for SSL and the server has none   |
| `CONNECTION_CLOSED` | The database closed the connection                   |
| `UNKNOWN`           | Any failure that comes without a code                |

Other codes come as they are from Node, or from Postgres ([SQLSTATE](https://www.postgresql.org/docs/17/errcodes-appendix.html)).

After an outage the app recovers by itself, within about half a minute. For that, a query that sends nothing for 30 seconds is cut: see [architecture.md](architecture.md), "Database timeouts".
