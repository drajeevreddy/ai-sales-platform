#!/usr/bin/env bash
# Step 1 — Provision the free-tier RDS PostgreSQL instance (db.t3.micro, 20GB, single-AZ)
#          and the security groups. Takes ~10-15 minutes (waits for the DB).
#
# Run:  bash setup-rds.sh
set -euo pipefail
cd "$(dirname "$0")"
source ./env.sh
require_aws

echo "==> Region: $AWS_REGION"
VPC_ID="$(default_vpc_id)"
echo "==> Default VPC: $VPC_ID"
SUBNETS="$(default_subnet_ids | tr '\n' ' ' | xargs)"
echo "==> Subnets: $SUBNETS"

# ---------------------------------------------------------------------------
# Security groups (idempotent)
# ---------------------------------------------------------------------------
APP_SG_ID=$(aws ec2 describe-security-groups --region "$AWS_REGION" \
  --filters Name=group-name,Values=aisales-app-sg Name=vpc-id,Values="$VPC_ID" \
  --query 'SecurityGroups[0].GroupId' --output text 2>/dev/null || true)
if [[ -z "$APP_SG_ID" || "$APP_SG_ID" == "None" ]]; then
  APP_SG_ID=$(aws ec2 create-security-group --region "$AWS_REGION" \
    --group-name aisales-app-sg --description "AI Sales Platform app (EC2)" \
    --vpc-id "$VPC_ID" --query 'GroupId' --output text)
  echo "==> Created app SG: $APP_SG_ID"
else
  echo "==> App SG exists: $APP_SG_ID"
fi
export APP_SG_ID
save_secret APP_SG_ID "$APP_SG_ID"

# SSH: prefer the deployer's current IP; fall back to world-open with a warning.
MY_IP="$(deployer_ip)"
if [[ -n "$MY_IP" ]]; then
  aws ec2 authorize-security-group-ingress --region "$AWS_REGION" --group-id "$APP_SG_ID" \
    --protocol tcp --port 22 --cidr "${MY_IP}/32" 2>/dev/null || true
else
  echo "WARNING: could not detect your IP; opening SSH (22) to the world. Tighten it later." >&2
  aws ec2 authorize-security-group-ingress --region "$AWS_REGION" --group-id "$APP_SG_ID" \
    --protocol tcp --port 22 --cidr 0.0.0.0/0 2>/dev/null || true
fi
# HTTP from anywhere (the app itself).
aws ec2 authorize-security-group-ingress --region "$AWS_REGION" --group-id "$APP_SG_ID" \
  --protocol tcp --port 80 --cidr 0.0.0.0/0 2>/dev/null || true
# HTTPS reserved for when a domain + cert are added.
aws ec2 authorize-security-group-ingress --region "$AWS_REGION" --group-id "$APP_SG_ID" \
  --protocol tcp --port 443 --cidr 0.0.0.0/0 2>/dev/null || true

RDS_SG_ID=$(aws ec2 describe-security-groups --region "$AWS_REGION" \
  --filters Name=group-name,Values=aisales-rds-sg Name=vpc-id,Values="$VPC_ID" \
  --query 'SecurityGroups[0].GroupId' --output text 2>/dev/null || true)
if [[ -z "$RDS_SG_ID" || "$RDS_SG_ID" == "None" ]]; then
  RDS_SG_ID=$(aws ec2 create-security-group --region "$AWS_REGION" \
    --group-name aisales-rds-sg --description "AI Sales Platform database" \
    --vpc-id "$VPC_ID" --query 'GroupId' --output text)
  echo "==> Created RDS SG: $RDS_SG_ID"
else
  echo "==> RDS SG exists: $RDS_SG_ID"
fi
# Postgres reachable ONLY from the app SG (never public).
aws ec2 authorize-security-group-ingress --region "$AWS_REGION" --group-id "$RDS_SG_ID" \
  --protocol tcp --port 5432 --source-group "$APP_SG_ID" 2>/dev/null || true

# ---------------------------------------------------------------------------
# DB subnet group + master password (idempotent)
# ---------------------------------------------------------------------------
aws rds create-db-subnet-group --region "$AWS_REGION" \
  --db-subnet-group-name aisales-db-subnets \
  --db-subnet-group-description "AI Sales Platform (default VPC)" \
  --subnet-ids $SUBNETS 2>/dev/null || echo "==> DB subnet group exists"

DB_PASSWORD="${DB_PASSWORD:-$(gen_secret)}"
save_secret DB_PASSWORD "$DB_PASSWORD"

# ---------------------------------------------------------------------------
# RDS instance (free-tier SKU: db.t3.micro / 20GB gp2 / single-AZ / no public access)
# ---------------------------------------------------------------------------
if aws rds describe-db-instances --region "$AWS_REGION" --db-instance-identifier "$DB_INSTANCE_ID" \
    --query 'DBInstances[0].DBInstanceStatus' --output text 2>/dev/null | grep -q .; then
  echo "==> RDS instance '$DB_INSTANCE_ID' already exists"
else
  echo "==> Creating RDS instance (this takes ~10-15 minutes)..."
  aws rds create-db-instance --region "$AWS_REGION" \
    --db-instance-identifier "$DB_INSTANCE_ID" \
    --engine postgres \
    --db-instance-class "$DB_TYPE" \
    --master-username "$DB_MASTER_USER" \
    --master-user-password "$DB_PASSWORD" \
    --db-name "$DB_MAIN_DB" \
    --allocated-storage 20 \
    --storage-type gp2 \
    --db-subnet-group-name aisales-db-subnets \
    --vpc-security-group-ids "$RDS_SG_ID" \
    --no-publicly-accessible \
    --no-multi-az \
    --backup-retention-period 1 \
    --no-deletion-protection \
    --tags Key=project,Value="$PROJECT_TAG"
fi

echo "==> Waiting for the database to become available..."
aws rds wait db-instance-available --region "$AWS_REGION" --db-instance-identifier "$DB_INSTANCE_ID" || true

DB_ENDPOINT=$(aws rds describe-db-instances --region "$AWS_REGION" \
  --db-instance-identifier "$DB_INSTANCE_ID" \
  --query 'DBInstances[0].Endpoint.Address' --output text)
save_secret DB_ENDPOINT "$DB_ENDPOINT"

cat <<EOF

✔ RDS ready
  Endpoint:  $DB_ENDPOINT:5432
  Database:  $DB_MAIN_DB
  Master:    $DB_MASTER_USER (password saved in .aws-secrets.env)
  Free-tier: db.t3.micro, 20GB gp2, single-AZ, 750 h/month

Next: bash setup-ec2.sh
EOF
