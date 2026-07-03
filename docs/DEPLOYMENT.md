# Inventra ERP X — Production Deployment Guide

This document provides complete, step-by-step instructions for deploying **Inventra ERP X** into real-world production environments. It covers containerized Docker deployments, bare-metal / VM deployments with PM2, cloud infrastructure guidelines, database backup strategies, and security hardening.

---

## 1. Architecture Overview

Inventra ERP X is designed as a modern, decoupled cloud-native enterprise application:
- **Frontend**: High-performance Single Page Application (SPA) / Progressive Web App (PWA) served statically via Nginx or Cloud CDN.
- **Backend API**: Node.js / Express cluster handling REST endpoints, real-time Socket.io bi-directional messaging, and Bull background queues.
- **Primary Database**: MongoDB Atlas or self-hosted MongoDB Replica Set (v6.0+) with ACID transaction support.
- **In-Memory Cache & Queue Engine**: Redis (v7.0+) for session storage, rate limiting, pub/sub notifications, and asynchronous background jobs.

---

## 2. Docker & Nginx Orchestration (Recommended)

The easiest and most scalable deployment method uses Docker Compose to orchestrate the complete stack: Nginx Reverse Proxy, Node.js API, MongoDB, and Redis.

### 1. Prepare Environment Variables
Create a production `.env` file in the root directory (or inside `/backend`):
```ini
NODE_ENV=production
PORT=5000
MONGO_URI=mongodb://inventra-db:27017/inventra_erp
REDIS_URL=redis://inventra-redis:6379
JWT_SECRET=YourSuperSecureSecretKey1234567890!
JWT_EXPIRE=24h
ALLOWED_ORIGINS=https://yourdomain.com,https://app.yourdomain.com
```

### 2. Launch Stack with Docker Compose
Run the following command from the root directory:
```bash
docker compose up -d --build
```

### 3. Verify Containers & Volumes
Check that all four core services (`inventra-web-server`, `inventra-api-server`, `inventra-mongodb`, `inventra-redis`) are running:
```bash
docker compose ps
docker logs -f inventra-api-server
```

---

## 3. PM2 & Bare-Metal Cluster Deployment

For Linux VMs (AWS EC2, Google Cloud Compute Engine, DigitalOcean Droplets) running without Docker, deploy using PM2 Cluster Mode to utilize all available CPU cores.

### 1. Install System Dependencies
```bash
# Install Node.js 18+ and PM2 globally
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs redis-server nginx
sudo npm install -g pm2
```

### 2. Configure & Start Application
```bash
cd /opt/inventra-erp/backend
npm install --production

# Run Database Migrations & Seeder
npm run seed

# Launch with PM2 using the provided ecosystem config
pm2 start ../ecosystem.config.js --env production
pm2 save
pm2 startup
```

### 3. Nginx Reverse Proxy & SSL Setup
Configure Nginx (`/etc/nginx/sites-available/inventra`):
```nginx
server {
    listen 80;
    server_name erp.yourcompany.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name erp.yourcompany.com;

    ssl_certificate /etc/letsencrypt/live/erp.yourcompany.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/erp.yourcompany.com/privkey.pem;

    root /opt/inventra-erp/frontend/public;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/v1/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket.io/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "Upgrade";
        proxy_set_header Host $host;
    }
}
```

---

## 4. Database Backup & Disaster Recovery

### MongoDB Automated Snapshots (Cron)
Create an automated daily backup script (`/opt/scripts/backup-db.sh`):
```bash
#!/bin/bash
TIMESTAMP=$(date +"%Y-%m-%d_%H-%M")
BACKUP_DIR="/var/backups/mongodb/$TIMESTAMP"
mkdir -p $BACKUP_DIR
mongodump --uri="mongodb://inventra-db:27017/inventra_erp" --out="$BACKUP_DIR"
tar -zcvf "$BACKUP_DIR.tar.gz" -C "/var/backups/mongodb" "$TIMESTAMP"
rm -rf "$BACKUP_DIR"
# Optional: Upload to AWS S3
# aws s3 cp "$BACKUP_DIR.tar.gz" s3://my-enterprise-backups/inventra/
```
Schedule via crontab (`0 2 * * * /opt/scripts/backup-db.sh`).

### Redis Persistence
Ensure Redis is configured with AOF (Append Only File) and RDB snapshotting in `redis.conf`:
```ini
appendonly yes
appendfsync everysec
save 900 1
save 300 10
```

---

## 5. Security & Production Hardening

1. **Firewall & Ports**: Only expose port `80` (HTTP) and `443` (HTTPS) to the public internet. Keep ports `27017` (MongoDB), `6379` (Redis), and `5000` (Node.js) bound to internal private networks or docker bridge.
2. **Rate Limiting**: Enable API rate limiting in Nginx or Express to prevent DDoS attacks and credential brute-forcing.
3. **CORS Hardening**: Explicitly whitelist trusted frontend origins in `ALLOWED_ORIGINS`; never use wildcards (`*`) in production.
4. **Secrets Management**: Store API keys, DB passwords, and JWT secrets in secure vaults (AWS Secrets Manager, HashiCorp Vault, or Docker Secrets). Rotate secrets every 90 days.
