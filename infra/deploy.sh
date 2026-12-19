#!/bin/bash
set -euo pipefail
: "${APP_IMAGE:?Set an ECR image pinned by digest}"
: "${INSTANCE_ID:?Set the managed instance ID}"
[[ "$APP_IMAGE" =~ ^[0-9]{12}\.dkr\.ecr\.ap-south-1\.amazonaws\.com/instasnap@sha256:[0-9a-f]{64}$ ]] || exit 1
[[ "$INSTANCE_ID" =~ ^i-[0-9a-f]+$ ]] || exit 1
cmd="$(aws ssm send-command --region ap-south-1 --instance-ids "$INSTANCE_ID" --document-name AWS-RunShellScript --parameters "commands=[\"/opt/instasnap/activate $APP_IMAGE\"]" --query 'Command.CommandId' --output text)"
aws ssm wait command-executed --region ap-south-1 --instance-id "$INSTANCE_ID" --command-id "$cmd"
