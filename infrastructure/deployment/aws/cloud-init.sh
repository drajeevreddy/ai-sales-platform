#!/bin/bash
# cloud-init for the free-tier app host (Amazon Linux 2023).
# Installs Node 22, pnpm, nginx, postgres client; creates 2G swap (t3.micro has 1GB RAM);
# tunes nginx to proxy :80 -> Next.js :3000 (the web app proxies /api/v1 to the API :4000).
set -euxo pipefail
exec > /var/log/aisales-cloud-init.log 2>&1

dnf update -y
dnf install -y nginx git postgresql15

# 2G swap so the on-box build survives 1GB RAM.
if ! swapon --show | grep -q /swapfile; then
  dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -w vm.swappiness=20 || true
echo 'vm.swappiness = 20' > /etc/sysctl.d/99-swap.conf

# Node.js 22 + pnpm
curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -
dnf install -y nodejs
npm install -g pnpm@12

# nginx: everything to the Next.js server (:3000). The web app itself proxies
# /api/v1 to the NestJS API (:4000) — same-origin cookies work without extra rules.
cat > /etc/nginx/conf.d/aisales.conf <<'NGINX'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    client_max_body_size 12m;

    # Server-Sent Events must not be buffered, and need a long read timeout.
    # Sent straight to the API (not through Next) so nothing re-buffers it.
    location = /api/v1/events/stream {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
    }
}
NGINX
sed -i '/listen/s/80 default_server/80 default_server;/' /etc/nginx/nginx.conf 2>/dev/null || true
rm -f /etc/nginx/conf.d/default.conf 2>/dev/null || true
systemctl enable --now nginx

mkdir -p /opt/app
chown ec2-user:ec2-user /opt/app
touch /var/lib/cloud/instance/boot-finished
echo "cloud-init done"
