# AWS free-tier deployment runbook

## 0. One-time: activate your account's services

A brand-new AWS account must activate its services once — **this can only be done in
the console** (no CLI/API exists for it). The scripts detect this and stop with a clear
error until it's done:

1. Sign in to https://console.aws.amazon.com/console/home (root user)
2. If prompted, complete account activation (payment method for the free plan)
3. Open the **EC2 console** and the **RDS console** (any page) — this subscribes them
4. Verify from a terminal: `aws ec2 describe-vpcs --region ap-south-1 --query 'length(Vpcs)'`
   → should print a number, not an OptInRequired error

## 1. Deploy (three commands, ~20-30 minutes total)

```bash
cd infrastructure/deployment/aws
bash setup-rds.sh      # RDS db.t3.micro PostgreSQL 16 + security groups (~10-15 min)
bash setup-ec2.sh      # EC2 t3.micro Amazon Linux 2023 + node22/pnpm/nginx/swap (~5 min)
bash deploy-app.sh     # package → upload → build → migrate → run as services (~10 min)
# optional demo organisation with sample data:
DEMO_SEED=1 bash deploy-app.sh
```

## 2. What you get

| Piece | Resource | Free tier |
|---|---|---|
| Database | RDS PostgreSQL 16, db.t3.micro, 20GB gp2, single-AZ, private | 750 h/month |
| App host | EC2 t3.micro, Amazon Linux 2023, 2G swap, public IP | 750 h/month |
| Entry | nginx :80 → Next.js :3000 → (proxies) NestJS :4000 | — |

Secrets (DB password, JWT keys, vault key) are generated during deployment and stored
locally in `.aws-secrets.env` (chmod 600, gitignored). The app's env lives at
`/opt/app/.env` on the instance.

After deploy: `http://<EC2_PUBLIC_IP>` (URL printed at the end of deploy-app.sh).

## 3. Free-tier cost guards (and honest caveats)

- SKUs chosen are the classic free tier: `t3.micro` EC2 + `db.t3.micro` RDS, 20GB gp2,
  single-AZ, no ALB/NAT/ElastiCache. Redis is not provisioned — the API currently uses
  in-process rate limiting and Postgres for all durable state.
- **New AWS accounts (post-July 2025) may run on the credits-based free plan instead of
  the classic 12-month free tier.** Check your account type in the console; either way
  this stack is the cheapest realistic shape (~2 small always-on instances).
- Stay within budget: keep ONE instance running (750 h ≈ a full month of one instance),
  don't add extra volumes/snapshots, and run `teardown.sh` when you stop using it.
- No Elastic IP is created (no idle-EIP charge); the public IP changes on stop/start.
- HTTP only until you attach a domain — for TLS: point a domain at the IP, then
  `sudo dnf install certbot python3-certbot-nginx && sudo certbot --nginx` on the box,
  and update `APP_BASE_URL`/`WEB_APP_ORIGIN` in `/opt/app/.env` + restart services.
- The kit writes `COOKIE_SECURE=false` because browsers discard Secure cookies
  over plain HTTP (login would otherwise succeed but every later request 401s).
  **After enabling HTTPS, set `COOKIE_SECURE=true` in `/opt/app/.env` and restart
  `aisales-api`.**

## 4. Operations

```bash
ssh -i .aisales-deploy.pem ec2-user@<IP>
sudo systemctl status aisales-api aisales-web
journalctl -u aisales-api -f          # API logs
sudo systemctl restart aisales-web
curl http://localhost:4000/api/v1/health/ready
```

Redeploy after code changes: `bash deploy-app.sh` (safe to re-run; DB state persists).

## 5. Teardown (stop all charges)

```bash
bash teardown.sh
```

Deletes the RDS instance, EC2 instance, security groups, and key pair.
