# Deploying the framework

Three ways, in order of preference. The first is what you want unless you have a specific reason.

---

## 1. Pull prebuilt images (recommended)

The server runs containers and nothing else — no source checkout, no Node, no build toolchain, no
compiler running next to your production database.

```bash
cd deploy
cp .env.example .env        # then fill it in — see "Configuration" below
export VERSION=v2.0.0       # a published tag; omit to track :latest

docker compose -f docker-compose.full-stack.yml -f docker-compose.images.yml pull
docker compose -f docker-compose.full-stack.yml -f docker-compose.images.yml up -d
```

Updating is the same two commands with a new `VERSION`. Rolling back is the same two commands with
the previous one — no rebuild, so it takes seconds either way.

**Prefer `fromcode deploy` over running those by hand.** From a checkout of this repository:

```bash
fromcode deploy v2.0.0                 # target defaults to "staging"
fromcode deploy v2.0.0 --target prod
```

It does the two commands above and the three things doing them by hand does not: it pulls BEFORE
touching `.env`, so an unpublished version changes nothing; it waits for the api to report **that
version** — asked inside the container, since a crash-looping image leaves the previous one
answering 200 — and rolls back automatically when it does not; and on success it removes our
published images except the live one — the replaced version too, so the next update never holds
three versions at once (an older one can always be pulled again). Nine releases in one day took a
staging disk from 16G to 25G before it existed.

The host can be given directly — `fromcode deploy v2.0.0 --host deploy@example.com --dir /srv/fromcode/deploy`
— or named once in `deploy/targets.json`. **That file is deliberately not committed**, and neither is
any host: an ssh address and a path on somebody's server are local configuration, and a framework
other people deploy has no business shipping one operator's infrastructure. Copy
`targets.example.json` to start one.

The server needs nothing but the compose files: the command drives it over ssh, and the host still
has no Node and no checkout.

Images are **public**, so the server needs no `docker login` and no registry credentials —
verified by pulling on a host with no ghcr entry in its Docker config.

Note for anyone republishing under a different org: GHCR packages are created **private by default,
even when the source repository is public**, and an org policy can forbid making them public at all
(`Settings → Packages → Package creation`). Both had to be changed here before an anonymous pull
worked. A green build is not proof the images are reachable — check with an unauthenticated pull.


| Image | Contents |
|---|---|
| `ghcr.io/fromcode119/framework-api` | the API |
| `ghcr.io/fromcode119/framework-admin` | the admin UI |
| `ghcr.io/fromcode119/framework-frontend` | the storefront |
| `ghcr.io/fromcode119/framework-gateway` | single-domain ingress, and the `edge` in front of it — only under the `single-domain` profile |

They are built and published by `.github/workflows/publish-images.yml`, which runs when a `v*` tag
is pushed. `auto-tag.yml` creates those tags automatically when `package.json`'s version changes on
`main`, so a release is a version bump. The repository is public, so **CI and image hosting cost
nothing**; if it is ever made private, both begin billing.

### How a release replaces the running platform

`fromcode deploy` brings the box's `deploy/` files to the release first (the directory is a checkout
of this repository; `.env` is never touched), then replaces the apps in one of two ways — chosen in
**Settings → Infrastructure → Deployments**, stored as `deploy_mode`:

| | Restart | Rolling |
|---|---|---|
| How | every app recreated at once | one app at a time: the new copy starts beside the old one, answers, then the old one drains and stops |
| Downtime | about 45 seconds, every site | none |
| Needs | nothing | spare memory for a second copy of the largest app (the setting shows whether the box has it) |

A rolling deploy falls back to a restart — and says why — when the release carries new core
migrations (the old api cannot keep serving a changed schema) or the box lacks the memory. The
deploy prints which mode it used and why.

**Plugins carry over.** Plugin processes run in the `extension-host` service, not in the api. A new
api takes over the processes the old one ran instead of starting them again, so a deploy duplicates
only the api (~200 MB), not every plugin. `extension-host` itself is left running by a rolling deploy
and moves to the new version on the next restart deploy. Each plugin's **Process** card (Plugins → a
plugin → Resource Limits, in Platform scope) shows where it runs and what it registered.

**Container names carry a number** once a service has been rolled (`deploy-api-2`, …). Use
`docker compose ps` rather than a fixed name.

### The edge

Under the `single-domain` profile the public ports (80/443, or `GATEWAY_PORT` / `GATEWAY_TLS_PUBLISH`)
belong to the `edge` service, not the gateway. The edge passes every connection, untouched, to a
running gateway — so the gateway can be rolled like the apps, with no gap. It routes nothing (hosts
are still the admin's) and terminates nothing (the gateway holds the certificates).

The first release that includes the edge moves the ports from the gateway to it: that one deploy
runs as a restart (a gap of a few seconds, once); every deploy after it rolls with none.

A rolling update never replaces a running edge, even when the release changes it: closing the public
ports refuses every visitor for seconds. It stays on the version it was started with (its image stays on
the disk); Settings → Updates names that version. To move it, set the deploy mode to restart
(Settings → Infrastructure → Deployments) for one update.

The default edge is the platform's own (`fromcode system edge`, from the gateway image). **Anything
that meets this contract can replace it**:

- TCP pass-through of `:80` to `gateway:3000` and `:443` to `gateway:${GATEWAY_TLS_PORT}` — no TLS;
- a **PROXY protocol v2** header on each connection, so the gateway knows the visitor's address;
- every container the name `gateway` resolves to (Docker's DNS), each checked by a TCP connect
  about every second, and a refused connection retried on another.

HAProxy, nginx (`stream` with `proxy_protocol on`), Traefik (TCP routers with `proxyProtocol` v2),
Envoy and Caddy-l4 all can. A ready HAProxy config ships in `deploy/edge/haproxy/`; to use it, set in
`.env`:

```bash
EDGE_IMAGE=haproxy:3.0-alpine
EDGE_COMMAND=haproxy -f /app/deploy-edge/haproxy/haproxy.cfg
```

`deploy/edge/` is mounted into the edge at `/app/deploy-edge`, so another proxy's config can live
there too.

### A relay in front of the edge

A second server can stand in front of the platform, on an address of its own: it holds 80/443 and
passes every connection, still encrypted, to this platform's edge. Use it when a shared CDN address
is unreachable for some visitors (blocked by a network or a court order), or to keep the platform's
own address private. The relay holds no certificates and routes nothing; it runs the platform's own
edge (`deploy/edge/relay/docker-compose.yml`). Any proxy that passes TCP on with a PROXY protocol v2
header can stand in for it.

On the relay, `.env` beside that file:

```bash
VERSION=<the platform's version>
EDGE_UPSTREAM_HOST=<the platform's public address>
```

On the platform, enter the relay's address in the admin: **Settings → Security → API Firewall →
Trusted relays** (comma-separated for several). It reaches the gateway with its routing map, no restart.

Only connections from those addresses may name the visitor; from anywhere else that claim is never
read, because anyone could make it. **Set it before pointing any traffic at the relay:** until the
relay's address is listed, the gateway does not read the relay's header and every connection through
it fails.

### An edge configured by a file, in front of any site

`deploy/edge/standalone/` runs the same edge from one file, `edge.yaml` (start from
`edge.example.yaml`): which ports it holds, which servers it passes each host to (by SNI on 443, by
Host on 80), whether each gets a PROXY header, how each is health-checked, and where the addresses to
refuse come from — the Fromcode platform it joined, a file of your own, or nowhere. It needs no
Fromcode platform behind it; `fromcode system edge check edge.yaml` lists every problem in a file.

In front of a Fromcode platform it joins once: Settings → Security → Edges → **Add edge** prints the
command, with a one-time token and the SHA-256 of the platform's root. From then on it proves itself
with its own certificate over mutual TLS, renewed by itself every 12 hours; **Remove** cuts it off.
The platform needs a control address and port (Settings → Security) and its API URL (Settings →
General) before an edge can be added.

Two copies can hand the ports over with no connection lost — both listen with `SO_REUSEPORT` — on a
host with `net.ipv4.tcp_migrate_req = 1`, which `protection/90-edge.conf` sets. Without it the
connections still queued on the copy that closes are reset; the edge says so when it starts.

### Protecting the relay

The relay passes traffic on still encrypted, so it protects the platform where that needs no
decryption: per-visitor connection limits and a blocklist of known attackers. Requests themselves
(browser check, "under attack" mode) are the gateway's — Settings → Security → Edge protection.

Files in `deploy/edge/relay/`:

- `protection/90-edge.conf` — kernel settings for many connections (`/etc/sysctl.d/`).
- `protection/90-first-window.conf` — how much of a page leaves at once. A drop-in for the network
  interface that faces visitors, here `eth0` set up by netplan; `networkctl status eth0` names its file.
- `protection/edge-limits.nft` + `edge-limits.service` — at most 200 open and 60 new connections per
  second per address on 80/443, in a table of its own that leaves Docker's rules and SSH alone.
- `crowdsec/` — CrowdSec: the community blocklist plus SSH brute-force detection. Edit
  `config/parsers/s02-enrich/never-block.yaml` first: your servers and your own address.

On the relay, as root:

```bash
cp deploy/edge/relay/protection/90-edge.conf /etc/sysctl.d/ && sysctl -p /etc/sysctl.d/90-edge.conf
mkdir -p /etc/systemd/network/10-netplan-eth0.network.d
cp deploy/edge/relay/protection/90-first-window.conf /etc/systemd/network/10-netplan-eth0.network.d/
systemctl restart systemd-networkd && ip route show default   # ends in: initcwnd 40
mkdir -p /etc/fromcode && cp deploy/edge/relay/protection/edge-limits.nft /etc/fromcode/
cp deploy/edge/relay/protection/edge-limits.service /etc/systemd/system/ && systemctl enable --now edge-limits
(cd deploy/edge/relay/crowdsec && docker compose up -d)
```

A relay set up by an earlier release keeps its files in `/etc/atlantis/` and the unit it was given
then, which still points there; nothing has to move. Re-running the lines above moves it to
`/etc/fromcode/` — copy the unit and the `.nft` files together, so they agree.

The firewall half of CrowdSec runs on the host, from CrowdSec's signed apt repository
(`packagecloud.io/crowdsec/crowdsec`, package `crowdsec-firewall-bouncer-nftables`). Give it a key from
the engine and point it at `http://127.0.0.1:8080/`:

```bash
docker compose -f deploy/edge/relay/crowdsec/docker-compose.yml exec crowdsec cscli bouncers add relay-firewall
```

Put that key in `/etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml` as `api_key`, set `api_url`,
then `systemctl restart crowdsec-firewall-bouncer`.

The never-block parser list covers only what CrowdSec itself detects. The community blocklist is
separate, so also put the same addresses in an allowlist, which no decision from any source can
override (a ban for one is refused):

```bash
docker compose -f deploy/edge/relay/crowdsec/docker-compose.yml exec crowdsec cscli allowlists create never-block -d "platform servers and operator"
docker compose -f deploy/edge/relay/crowdsec/docker-compose.yml exec crowdsec cscli allowlists add never-block <address> <address>
```

Check a ban really blocks: add one for a test
address with `cscli decisions add --ip <address> --duration 2m`, try it, then remove it.

### Reporting refused visitors

The gateway writes one `[edge-refused]` line (JSON: reason, address, host, method, path — never the
query) for every visitor it refuses: an attack, a blocked address or country, too many requests. It
names no tool; anything that reads container logs can act on them.

The app containers log to the host journal (`x-platform-logging` in the full-stack file), so their
logs outlive the container a release recreates. Read a service across releases with
`journalctl COM_DOCKER_COMPOSE_SERVICE=api --since "-7d"`; the host's journald caps and rotates it.

`deploy/edge/platform-crowdsec/` is one such reader: a CrowdSec agent on the platform server that
turns a visitor refused again and again (about five refusals in ten minutes, scenario
`atlantis/edge-repeat-offender`) into a ban on the relay, in front of every site. It reports to the
relay's CrowdSec engine over TLS, so the relay's engine must listen with a certificate on an address
the platform server can reach, and only from it.

On the relay, a private CA and a certificate for the engine that names both the address the platform
server dials and `127.0.0.1` (the engine's own agent and the firewall bouncer):

```bash
cd deploy/edge/relay/crowdsec && mkdir -p tls && cd tls
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 \
  -subj "/CN=edge crowdsec CA" -keyout ca.key -out ca.pem
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj "/CN=crowdsec-lapi" \
  -keyout lapi.key -out lapi.csr
printf 'subjectAltName=IP:<relay address>,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > ext.cnf
openssl x509 -req -in lapi.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 3650 -extfile ext.cnf -out lapi.pem
rm lapi.csr ext.cnf
```

Then, beside `docker-compose.yml`, a `.env` with `COMPOSE_FILE=docker-compose.yml:reporting.yml` and
`REPORT_ADDRESS=<relay address>`, and `docker compose up -d`. From now on the bouncer speaks TLS too: in
`/etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml` set `api_url: https://127.0.0.1:8080/` and
`ca_cert_path` to the `ca.pem` above, then restart it. Close the port to everyone but the platform
server — in your provider's firewall, and on the relay itself:

```bash
cp deploy/edge/relay/protection/edge-report-guard.nft /etc/fromcode/   # set REPORT_SOURCE in it
cp deploy/edge/relay/protection/edge-limits.service /etc/systemd/system/ && systemctl daemon-reload
systemctl restart edge-limits
```

A machine for the agent:

```bash
docker compose -f deploy/edge/relay/crowdsec/docker-compose.yml exec crowdsec cscli machines add platform-agent --password <password>
```

On the platform server, `.env` beside `deploy/edge/platform-crowdsec/docker-compose.yml` with
`LOCAL_API_URL=https://<relay address>:8080`, `AGENT_USERNAME`, `AGENT_PASSWORD`, the relay's `ca.pem`
as `relay-ca.pem`, then `docker compose up -d`. `cscli lapi status` in the agent must answer
"You can successfully interact with Local API". Check the scenario with `cscli explain` on a copied
`[edge-refused]` line.

### Behind your own proxy
The `gateway` and `edge` services sit behind a `single-domain` profile and are **not** started by
default. A host that already runs a reverse proxy — whichever one — routes straight to `api`, `admin`
and `frontend` and never starts them: two proxies competing for port 80 is the failure this avoids.

---

## 2. Build from source

For working on the framework itself, or running a commit that has no tag yet.

```bash
git clone https://github.com/fromcode119/framework.git
cd framework/deploy
docker compose -f docker-compose.full-stack.yml up -d --build
```

Everything from option 1 applies, except the machine now needs enough CPU and RAM to build four
Next.js images. Budget several GB of RAM: Next builds are memory-hungry, and a 2-core box with 8 GB
is close to the floor. This is a fine way to develop and a poor way to run production.

---

## 3. Without Docker — supported, strongly discouraged

It works, and it is your problem when it breaks. You take on, by hand, everything the images
otherwise guarantee:

- **Node 22** (matching `NODE_BASE_IMAGE`), **PostgreSQL 15+**, **Redis 7+** installed and supervised
  by you.
- **Three database roles**, created by hand: a superuser used once for bootstrap, a schema owner for
  migrations, and a non-owner runtime login. The app must never connect as the superuser — a
  superuser silently bypasses row-level security, so tenant isolation becomes decorative while
  everything still looks healthy.
- **Process supervision** for each app (systemd or similar), restart policies, log rotation.
- **Reproducing the Dockerfile's build steps** for each target, and keeping them in step with it
  after every upgrade. When they drift, you get a bug nobody else can reproduce.

```bash
npm ci
npm run build
# then run each app under your own supervisor, with the same environment variables the
# compose file sets for api / admin / frontend
```

There is no support path for this. Use it only where containers genuinely cannot run; if the reason
is "Docker feels heavy", option 1 is lighter than this in every way that matters.

---

## Configuration

`deploy/.env` — see `.env.example`. **Nothing in it has to be filled in for a first install.** The
secrets are generated on first boot, the database is chosen in the browser, and the domains are set
in the first-run wizard; what is left is what Docker Compose needs before any container exists, and
it already has working values.

Setting any of these still WINS over what the platform would do for itself, which is how every
existing deployment keeps behaving exactly as it did:

| Variable | Default | Why you might still set it |
|---|---|---|
| `COMPOSE_PROFILES` | `single-domain` in the example | Without it no port is published at all. Leave it off only when something else already fronts api/admin/frontend. |
| `GATEWAY_PORT` | `80` in the example | A free port, when a reverse proxy already holds 80. |
| `GATEWAY_TLS_PUBLISH` | `127.0.0.1:8443` | Where the gateway's HTTPS listener is published. Only does anything once `GATEWAY_TLS_PORT` is set (see `docs/certificates-and-tls.md`); set it to `0.0.0.0:443` when the gateway IS the edge, and leave it alone when a reverse proxy holds 443 — publishing there would put the gateway in front of that proxy's TLS and access policy. |
| `EXTERNAL_PROXY_NETWORK` | `fromcode-edge` (in `.env.example`) | The network the app services join. As shipped, compose creates it. A `.env` without this line gets `atlantis-edge`, the name earlier releases shipped, so an existing deployment keeps its network. |
| `PROXY_NETWORK_EXTERNAL` | `true`, and `false` in the shipped `.env.example` | Whose network it is. `true` joins one somebody else created — a proxy you already run — and compose refuses to start if it is missing. `false` has compose create it, which is why a bare install runs no `docker network create`. Unset defaults to `true` so every deployment written before this behaves exactly as it did. |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `postgres` / generated / `fromcode` | The superuser, spent once at boot to create the other two roles. The password is generated into a file the application cannot read. |
| `DATABASE_MIGRATION_URL` | written by the wizard | Schema owner — runs migrations. |
| `DATABASE_URL` | written by the wizard | Non-owner runtime login — what actually serves requests. Set BOTH or neither: one role for both jobs disables row-level security silently. |
| `BACKUP_KEEP_COUNT` | `5` | How many system archives and database dumps are kept. A system backup also refuses to start when the free disk is smaller than the last archive. |
| `JWT_SECRET` | generated into `data/secrets.json` | 32+ characters. Changing a live one signs every session out. |
| `INTEGRATION_SECRET_KEY` | generated into `data/secrets.json` | 32+ characters. Changing a live one makes every stored credential undecryptable. |

Generate secrets with `openssl rand -base64 48 | tr -d '=+/' | cut -c1-48`. Keep `.env` at mode
`600`; never commit it.

`MARKETPLACE_URL` may be left **empty**: the platform then browses
`https://marketplace.fromcodeframework.com`, the address Settings → General states beside its
Marketplace URL field. `MARKETPLACE_URL=off` disables marketplace lookups; plugin and theme updates
then come from their own repositories.

## Recommended: sandbox the plugins sites upload

Plugins a site uploads run in their own container, `site-extension-host`: no network, only the sites'
plugins and their data. On a server where you can install [gVisor](https://gvisor.dev), run it under
gVisor as well, so that code never reaches the server's own kernel:

```bash
# On the server, as root: install runsc (verify the checksum), register it with Docker under its own
# name with the flag the plugins need, and reload Docker — a reload, not a restart.
ARCH=$(uname -m); URL=https://storage.googleapis.com/gvisor/releases/release/latest/${ARCH}
curl -fsSLO ${URL}/gvisor.tar.zstd && curl -fsSLO ${URL}/gvisor.tar.zstd.sha512
sha512sum -c gvisor.tar.zstd.sha512 && tar --zstd -xf gvisor.tar.zstd -C /usr/local/bin
runsc install --runtime runsc-plugins -- --host-uds=all
systemctl reload docker
```

Then set `SITE_PLUGIN_RUNTIME=runsc-plugins` in `deploy/.env` and deploy. A plugin's page in the admin
says which kernel its sandbox runs on. Leave it unset and the container runs on Docker's default runtime —
still apart from the platform's plugins and without a network, just without the second kernel.

Keep the server's own kernel patched either way: see
[Running Plugins You Don't Fully Trust](../docs/untrusted-plugins.md).

## Optional: the PDF renderer

Plugins that print PDFs (today: one plugin's PDF export) do it in a **separate browser
service**, not inside the api. Chromium plus its system libraries was ~977MB baked into every
API-bearing image, for a feature most installs never use.

It lives in **one** file, `docker-compose.pdf.yml`, added as an overlay — adding the file is the
opt-in, so there is no profile to remember and no copy of the service in each mode's compose file:

```bash
PDF_RENDERER_TOKEN=... docker compose -f docker-compose.full-stack.yml -f docker-compose.pdf.yml --project-directory . up -d
```

The file also tells the api where the renderer is, so there is nothing to type. **Settings → Integrations →
PDF documents** shows it; a choice saved there is used instead of the environment, and it lists the sites a
document may load fonts and pictures from.

Plugins have no network of their own, so they never reach the renderer: the api prints for them
(`context.documents.pdf`), and the browser itself loads nothing — the api answers every request the document
makes. Without a renderer no designed PDF is made. The service is deliberately not published and not on the
proxy network — it renders arbitrary HTML, so only this stack may reach it.
