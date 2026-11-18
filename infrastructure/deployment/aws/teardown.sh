#!/usr/bin/env bash
# Teardown — deletes everything the scripts created so nothing bills.
# Run:  bash teardown.sh
set -euo pipefail
cd "$(dirname "$0")"
source ./env.sh
require_aws

read -r -p "Delete ALL AI Sales Platform AWS resources in $AWS_REGION? Type 'yes': " CONFIRM
[[ "$CONFIRM" == "yes" ]] || exit 1

# 1. RDS
echo "==> Deleting RDS instance..."
aws rds delete-db-instance --region "$AWS_REGION" --db-instance-identifier "$DB_INSTANCE_ID" \
  --skip-final-snapshot --delete-automated-backups 2>/dev/null && \
  echo "    waiting (this takes a few minutes)..." && \
  aws rds wait db-instance-deleted --region "$AWS_REGION" --db-instance-identifier "$DB_INSTANCE_ID" 2>/dev/null || true
aws rds delete-db-subnet-group --region "$AWS_REGION" --db-subnet-group-name aisales-db-subnets 2>/dev/null || true

# 2. EC2
INSTANCE_ID="${EC2_INSTANCE_ID:-$(aws ec2 describe-instances --region "$AWS_REGION" \
  --filters Name=tag:Name,Values="$EC2_TAG_NAME" Name=instance-state-name,Values=running,pending,stopped \
  --query 'Reservations[].Instances[].InstanceId' --output text | head -1)}"
if [[ -n "$INSTANCE_ID" && "$INSTANCE_ID" != "None" ]]; then
  echo "==> Terminating EC2 instance $INSTANCE_ID..."
  aws ec2 terminate-instances --region "$AWS_REGION" --instance-ids $INSTANCE_ID >/dev/null && \
    aws ec2 wait instance-terminated --region "$AWS_REGION" --instance-ids $INSTANCE_ID || true
fi

# 3. Security groups + key pair
VPC_ID="$(default_vpc_id)"
for SG in aisales-rds-sg aisales-app-sg; do
  SG_ID=$(aws ec2 describe-security-groups --region "$AWS_REGION" \
    --filters Name=group-name,Values="$SG" Name=vpc-id,Values="$VPC_ID" \
    --query 'SecurityGroups[0].GroupId' --output text 2>/dev/null || true)
  [[ -n "$SG_ID" && "$SG_ID" != "None" ]] && {
    echo "==> Deleting SG $SG..."
    aws ec2 delete-security-group --region "$AWS_REGION" --group-id "$SG_ID" 2>/dev/null || true
  }
done
aws ec2 delete-key-pair --region "$AWS_REGION" --key-name "$EC2_KEY_NAME" 2>/dev/null || true
rm -f "$DEPLOY_DIR/.aisales-deploy.pem"

echo "✔ Teardown complete. Verify in the console that nothing remains (to avoid stray charges)."
