#!/usr/bin/env bash
# Step 2 — Launch the free-tier EC2 instance (t3.micro, Amazon Linux 2023) with
#          cloud-init: 2G swap, Node 22, pnpm, nginx, postgres client.
#
# Run:  bash setup-ec2.sh
set -euo pipefail
cd "$(dirname "$0")"
source ./env.sh
require_aws

VPC_ID="$(default_vpc_id)"
APP_SG_ID="${APP_SG_ID:-$(aws ec2 describe-security-groups --region "$AWS_REGION" \
  --filters Name=group-name,Values=aisales-app-sg Name=vpc-id,Values="$VPC_ID" \
  --query 'SecurityGroups[0].GroupId' --output text)}"
[[ "$APP_SG_ID" != "None" ]] || fail "Run setup-rds.sh first (creates the app security group)"

# ---------------------------------------------------------------------------
# Key pair (idempotent; private key saved locally)
# ---------------------------------------------------------------------------
KEY_FILE="$DEPLOY_DIR/.aisales-deploy.pem"
if aws ec2 describe-key-pairs --region "$AWS_REGION" --key-names "$EC2_KEY_NAME" >/dev/null 2>&1; then
  echo "==> Key pair exists: $EC2_KEY_NAME"
  [[ -f "$KEY_FILE" ]] || fail "Key pair exists in AWS but $KEY_FILE is missing locally; use a different key name via EC2_KEY_NAME."
else
  aws ec2 create-key-pair --region "$AWS_REGION" --key-name "$EC2_KEY_NAME" \
    --query 'KeyMaterial' --output text > "$KEY_FILE"
  chmod 600 "$KEY_FILE"
  echo "==> Created key pair (saved to $KEY_FILE)"
fi

# ---------------------------------------------------------------------------
# AMI: latest Amazon Linux 2023 x86_64
# ---------------------------------------------------------------------------
AMI_ID=$(aws ssm get-parameters --region "$AWS_REGION" \
  --names /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 \
  --query 'Parameters[0].Value' --output text)
echo "==> AMI: $AMI_ID"

# ---------------------------------------------------------------------------
# Instance (idempotent by tag)
# ---------------------------------------------------------------------------
EXISTING=$(aws ec2 describe-instances --region "$AWS_REGION" \
  --filters Name=tag:Name,Values="$EC2_TAG_NAME" Name=instance-state-name,Values=running,pending \
  --query 'Reservations[0].Instances[0].InstanceId' --output text 2>/dev/null || true)
if [[ -n "$EXISTING" && "$EXISTING" != "None" ]]; then
  echo "==> Instance already exists: $EXISTING"
  INSTANCE_ID="$EXISTING"
else
  INSTANCE_ID=$(aws ec2 run-instances --region "$AWS_REGION" \
    --image-id "$AMI_ID" \
    --instance-type "$EC2_TYPE" \
    --key-name "$EC2_KEY_NAME" \
    --security-group-ids "$APP_SG_ID" \
    --associate-public-ip-address \
    --block-device-mappings '[{"DeviceName":"/dev/xvda","Ebs":{"VolumeSize":8,"VolumeType":"gp3","DeleteOnTermination":true}}]' \
    --user-data "file://$DEPLOY_DIR/cloud-init.sh" \
    --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$EC2_TAG_NAME},{Key=project,Value=$PROJECT_TAG}]" \
    --query 'Instances[0].InstanceId' --output text)
  echo "==> Launched instance: $INSTANCE_ID"
fi

echo "==> Waiting for the instance to boot and finish cloud-init (~2-4 min)..."
aws ec2 wait instance-running --region "$AWS_REGION" --instance-ids "$INSTANCE_ID" || true
PUBLIC_IP=$(aws ec2 describe-instances --region "$AWS_REGION" --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
save_secret EC2_INSTANCE_ID "$INSTANCE_ID"
save_secret EC2_PUBLIC_IP "$PUBLIC_IP"

# Wait for cloud-init completion marker (best effort, up to ~5 min).
for i in $(seq 1 30); do
  if ssh -i "$KEY_FILE" -o StrictHostKeyChecking=no -o ConnectTimeout=8 \
      "ec2-user@$PUBLIC_IP" 'test -f /var/lib/cloud/scripts/per-boot/finished || test -f /var/lib/cloud/instance/boot-finished' >/dev/null 2>&1; then
    break
  fi
  sleep 10
done

cat <<EOF

✔ EC2 ready
  Instance:  $INSTANCE_ID ($EC2_TYPE, free tier)
  Public IP: $PUBLIC_IP
  SSH:       ssh -i $KEY_FILE ec2-user@$PUBLIC_IP

Next: bash deploy-app.sh
EOF
