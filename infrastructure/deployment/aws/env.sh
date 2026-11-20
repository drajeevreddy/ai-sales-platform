#!/usr/bin/env bash
# Shared configuration + generated secrets for the AWS free-tier deployment.
# Sourced by all other scripts. Do not commit .aws-secrets.env.

set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SECRETS_FILE="${SECRETS_FILE:-$DEPLOY_DIR/.aws-secrets.env}"

export AWS_REGION="${AWS_REGION:-ap-south-1}"
export PROJECT_TAG="ai-sales-platform"

# Free-tier SKUs:
#   RDS db.t3.micro (single-AZ, 20GB gp2, 750 h/mo) — PostgreSQL 16 (pgvector-capable)
#   EC2 t3.micro (or t2.micro fallback, 750 h/mo)   — Amazon Linux 2023
export DB_INSTANCE_ID="aisales-pg"
export DB_MAIN_DB="ai_sales_platform"
export DB_MASTER_USER="awsdbadmin"
export DB_TYPE="${DB_TYPE:-db.t3.micro}"
export EC2_KEY_NAME="aisales-deploy"
export EC2_TYPE="${EC2_TYPE:-t3.micro}"
export EC2_TAG_NAME="aisales-app"

# Load generated secrets if present (created by setup-rds.sh).
if [[ -f "$SECRETS_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$SECRETS_FILE"
  set +a
fi

fail() { echo "ERROR: $*" >&2; exit 1; }

require_aws() {
  command -v aws >/dev/null 2>&1 || fail "AWS CLI not found"
  aws sts get-caller-identity >/dev/null 2>&1 || fail "AWS CLI is not authenticated (run: aws login or aws configure)"
  # Service subscription check (new accounts must activate services in the console once).
  if ! aws ec2 describe-vpcs --region "$AWS_REGION" --query 'length(Vpcs)' --output text >/dev/null 2>&1; then
    cat >&2 <<'MSG'
ERROR: Your AWS account is not yet subscribed to EC2 in this region.

New AWS accounts must activate core services once, from the console:
  1. Sign in to https://console.aws.amazon.com/console/home
  2. Complete account activation if prompted (payment method for the free plan)
  3. Open the EC2 console, then the RDS console (any page) to trigger activation
  4. Re-run this script
MSG
    exit 2
  fi
}

gen_secret() { openssl rand -hex 32; }

# Default-VPC discovery (no VPC creation needed — default VPC exists on every account).
default_vpc_id() {
  aws ec2 describe-vpcs --region "$AWS_REGION" \
    --filters Name=isDefault,Values=true \
    --query 'Vpcs[0].VpcId' --output text
}

default_subnet_ids() {
  aws ec2 describe-subnets --region "$AWS_REGION" \
    --filters Name=vpc-id,Values="$(default_vpc_id)" \
    --query 'Subnets[].SubnetId' --output text | tr '\t' '\n' | tr -d ' '
}

deployer_ip() {
  # IPv4 only: an IPv6 address from ifconfig.me would make the /32 ingress rule
  # invalid and silently leave SSH closed on a fresh instance.
  local ip=""
  ip="$(curl -4 -s --max-time 8 https://checkip.amazonaws.com || true)"
  [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || ip="$(curl -4 -s --max-time 8 https://ifconfig.me || true)"
  [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || ip=""
  echo "$ip"
}

save_secret() {
  # save_secret KEY VALUE — appends/updates a key in the secrets file.
  local key="$1" val="$2"
  touch "$SECRETS_FILE"
  grep -v "^export ${key}=" "$SECRETS_FILE" > "$SECRETS_FILE.tmp" || true
  echo "export ${key}='${val}'" >> "$SECRETS_FILE.tmp"
  mv "$SECRETS_FILE.tmp" "$SECRETS_FILE"
  chmod 600 "$SECRETS_FILE"
}
