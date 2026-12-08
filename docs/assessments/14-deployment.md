# Assessment 14: Deployment

**Status:** Partial

## What Was Asked
Deploy the application with domains, HTTPS, reverse proxy/CORS, restricted database access, secrets management, backups, restore verification, health checks, logs, and monitoring.

## What I Built
* **Frontend (Vercel):** Deployed live at https://worksphere-azure.vercel.app
* **Express Core API (Render):** Deployed live at https://worksphere-api-onzb.onrender.com (health: `https://worksphere-api-onzb.onrender.com/health`, docs: `https://worksphere-api-onzb.onrender.com/api/v1/docs/`)
* **FastAPI Analytics (Render):** Deployed live on Render at https://worksphere-analytics-efun.onrender.com (`/health` returns `{"status":"ok","service":"worksphere-analytics"}`), currently standalone and not wired to Express yet ([render.yaml](../../render.yaml)).
* **Database (Neon):** Managed PostgreSQL 18.7 (`neondb`) with TLS enabled ([pool.ts](../../apps/api/src/db/pool.ts)). Demo accounts are created separately when the deployer runs `npm --prefix apps/api run db:seed` against their target DB (the live database is not assumed pre-seeded).

## How to Verify
* Open https://worksphere-azure.vercel.app
* Check API health: `https://worksphere-api-onzb.onrender.com/health`
* Check Analytics health: `https://worksphere-analytics-efun.onrender.com/health`

## Test & CI Evidence
* Deployment blueprint in [render.yaml](../../render.yaml) configures `/health` checks and runtime env vars (`DATABASE_URL`, `CORS_ORIGIN`, generated secrets) without committing credentials.

## Honest Status & Known Gaps
* **Partial:** Render/Vercel free tier incurs **30–50s cold starts** after ~15 minutes of inactivity; FastAPI analytics is deployed on Render but not wired to Express yet; custom domain, automated backup/restore drills, and external monitoring dashboards are not configured.
