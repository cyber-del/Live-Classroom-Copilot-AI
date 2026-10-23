# Production Deployment & Hosting Guide

This guide details zero-cost, reproducible deployment instructions for **Klarity (Live Classroom Copilot)**.

---

## 🚀 1. One-Click Cloud Deployment (Render.com Free Tier)

Klarity can be deployed on Render's free tier with zero recurring monthly cost ($0/month).

### Deployment Steps:
1. Fork or push this repository to your GitHub account (`github.com/your-username/klarity`).
2. Log in to [Render.com](https://render.com) and click **New > Blueprint**.
3. Select your repository. Render will automatically read [`render.yaml`](render.yaml) and configure the web service.
4. Set the following environment variables in the Render dashboard:
   * `NODE_ENV`: `production`
   * `LLM_PROVIDER`: `anthropic` (or leave default `mock` for zero-credit hosted demos)
   * `ANTHROPIC_API_KEY`: *(Optional)* Your Anthropic API Key.
   * `SARVAM_API_KEY`: *(Optional)* Your Sarvam AI Key.
5. Click **Apply**. The web app will be live at `https://klarity-copilot.onrender.com`.

### ⚠️ Free-Tier Cold Start Mitigation
* **The Constraint:** Render free instances spin down after 15 minutes of inactivity, introducing a ~30–45 second cold-start delay on first HTTP request.
* **Our Fallback:**  
  1. The client UI includes an active status ping indicator.
  2. The instant demo mode (`POST /api/demo/seed`) pre-caches session `DEMO01` so evaluators and recruiters can immediately interact with the system without waiting for external API handshakes.

---

## 🐳 2. Self-Hosted Docker Deployment (Local or VPS)

To deploy on any Ubuntu/Debian VPS (e.g. AWS EC2 t4g.nano or Hetzner) in 60 seconds:

```bash
# 1. Clone repository
git clone https://github.com/cyber-del/klarity.git
cd klarity

# 2. Copy environment template
cp .env.example .env

# 3. Boot with Docker Compose
docker compose up -d --build
```

The gateway is reachable at `http://localhost:4000` with the static web app served automatically.

---

## 📡 3. Health & Observability Endpoints

* **Health Probe:** `GET /api/health` $\rightarrow$ `{ "status": "ok", "uptime": 1248 }`
* **JSON Telemetry Snapshot:** `GET /api/metrics`  
  Returns total sessions, processed segments, explanation counts, cache hit ratio, p50/p95 latencies, and circuit-breaker status.
* **Prometheus Scraping:** `GET /api/metrics` with `Accept: text/plain`  
  Exposes standard Prometheus gauge and counter metrics for Grafana integration.
