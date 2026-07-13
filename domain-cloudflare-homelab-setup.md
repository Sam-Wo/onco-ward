# Domain → Cloudflare → Homelab Deployment Guide

Purpose: connect a domain purchased on Namecheap to Cloudflare, expose the homelab (Minix box) safely via Cloudflare Tunnel (no port forwarding), set up caching for a static browser game, and make the whole thing repeatable for future sites.

Use this as a checklist with Claude Code — each section is a discrete step that can be executed and verified before moving to the next.

---

## 0. Prerequisites

- [ ] Domain purchased on Namecheap
- [ ] Cloudflare account (free tier is enough)
- [ ] Homelab box (Minix) reachable on local network, with Docker installed
- [ ] Game build output ready to serve (static files: HTML/JS/CSS/assets)

---

## 1. Point the domain at Cloudflare

Cloudflare needs to become the domain's nameserver authority before anything else works.

1. In the Cloudflare dashboard: **Add a Site** → enter the domain → select the Free plan.
2. Cloudflare scans existing DNS records (won't find much yet since it's freshly registered) and gives you **two nameservers** (e.g. `aida.ns.cloudflare.com`, `walt.ns.cloudflare.com`).
3. In Namecheap: **Domain List → Manage → Nameservers → Custom DNS** → paste in Cloudflare's two nameservers. Remove Namecheap's default ones.
4. Wait for propagation (usually 5 min–24h, often much faster). Cloudflare emails you and the dashboard shows "Active" once done.

Verification:
```bash
dig NS yourdomain.com +short
# should return the two cloudflare nameservers
```

Note: you do **not** need to transfer the domain to Cloudflare Registrar for this to work — changing nameservers is sufficient and keeps the domain registered at Namecheap. Registrar transfer is optional/later, not required for hosting.

---

## 2. Install cloudflared on the homelab (Minix)

This creates an outbound-only tunnel from the homelab to Cloudflare's edge — no inbound ports opened, no home IP exposed, TLS handled automatically.

```bash
# Debian/Ubuntu-based (adjust if Minix runs something else)
curl -L https://pkg.cloudflare.com/cloudflare-main.gpg | sudo gpg --dearmor -o /usr/share/keyrings/cloudflare-main.gpg
echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared $(lsb_release -cs) main" | sudo tee /etc/apt/sources.list.d/cloudflared.list
sudo apt-get update && sudo apt-get install cloudflared
```

Authenticate and create the tunnel:
```bash
cloudflared tunnel login          # opens browser, pick the domain/zone
cloudflared tunnel create oncoward-tunnel
```

This creates a tunnel ID and a credentials JSON file under `~/.cloudflared/`.

---

## 3. Configure the tunnel

Create `~/.cloudflared/config.yml`:

```yaml
tunnel: oncoward-tunnel
credentials-file: /home/<user>/.cloudflared/<tunnel-id>.json

ingress:
  - hostname: yourdomain.com
    service: http://localhost:8080
  - hostname: www.yourdomain.com
    service: http://localhost:8080
  - service: http_status:404   # catch-all, required as last rule
```

`localhost:8080` should point at wherever the static file server / reverse proxy is listening on the Minix box (see Section 5).

Route DNS to the tunnel (this auto-creates the CNAME record in Cloudflare):
```bash
cloudflared tunnel route dns oncoward-tunnel yourdomain.com
cloudflared tunnel route dns oncoward-tunnel www.yourdomain.com
```

Run it:
```bash
cloudflared tunnel run oncoward-tunnel
```

Install as a persistent service so it survives reboots:
```bash
sudo cloudflared service install
sudo systemctl enable --now cloudflared
```

---

## 4. Serve the game via Docker + reverse proxy

Recommended: Caddy as a lightweight reverse proxy + static file server (simpler than Traefik for a single/few-site setup; auto-handles local routing, no manual cert config needed since Cloudflare Tunnel already terminates TLS at the edge).

`docker-compose.yml`:
```yaml
services:
  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports:
      - "8080:80"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - ./site:/srv
```

`Caddyfile`:
```
:80 {
    root * /srv
    file_server
    encode gzip
    header {
        Cache-Control "public, max-age=31536000, immutable"
    }
}
```

Put the game's built static files into `./site`. Start it:
```bash
docker compose up -d
```

Note on the Cache-Control header above: it's aggressive (1 year) which is correct *if* your build process fingerprints filenames (e.g. `main.a1b2c3.js`). If it doesn't yet, either add build-time hashing or use a shorter max-age until it does, otherwise updates won't reach returning players.

---

## 5. Turn on Cloudflare caching for static assets

In the Cloudflare dashboard for the zone:

1. **Caching → Configuration** → set Caching Level to "Standard."
2. **Rules → Cache Rules** → create a rule: if URI path matches game asset extensions (`.js`, `.css`, `.png`, `.webp`, `.woff2`, etc.) → Cache eligibility: Eligible for cache, Edge TTL: match the origin header or set explicitly (e.g. 1 month).
3. Optional but recommended: **Speed → Optimization** → enable Auto Minify (JS/CSS/HTML) and Brotli compression.

This means repeat/concurrent visitors are served from Cloudflare's edge, not the homelab — the homelab only gets hit on cache misses.

---

## 6. Enable analytics

1. **Analytics & Logs → Web Analytics** in the Cloudflare dashboard → enable for the zone. No code changes needed if the zone is proxied through Cloudflare (orange-cloud DNS). Gives visitor geography, page views, referrers — privacy-respecting, no cookies.
2. Optional, for in-game event tracking (which room/case players drop off at): self-host **Umami** on the same Minix box alongside the game (another small Docker container), and fire custom events from the game's JS on key milestones (case complete, resistance triggered, etc.).

---

## 7. Verification checklist

- [ ] `dig yourdomain.com` resolves to a Cloudflare anycast IP (not the home IP — tunnel means home IP is never exposed)
- [ ] Site loads over HTTPS with a valid certificate (Cloudflare-issued, automatic)
- [ ] `curl -I https://yourdomain.com/main.js` shows `cf-cache-status: HIT` on a second request
- [ ] `systemctl status cloudflared` shows active/running on the Minix box
- [ ] Web Analytics dashboard shows incoming traffic after a test visit

---

## 8. Making this repeatable for future sites (optional, do later)

Once this works once, the repeatable version is:
1. Add a new `ingress` hostname block in `config.yml` (one `cloudflared` tunnel can serve multiple sites/subdomains — no need for a new tunnel per project).
2. Add a new Caddy site block or a new `docker-compose` service per project.
3. `cloudflared tunnel route dns oncoward-tunnel newsite.com`

If this grows past 2-3 sites, migrating the DNS record + ingress rule management into Terraform (`cloudflare` provider) is worth it — but not necessary for a single-game launch. Revisit once there's a second or third project to onboard.
