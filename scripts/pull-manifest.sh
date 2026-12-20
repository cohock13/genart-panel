#!/usr/bin/env bash
# S3 の manifest.json と、手元にない作品（generator Lambda が作ったもの）を web/ に取り込む。実行: bash scripts/pull-manifest.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BUCKET=$(aws cloudformation describe-stacks --stack-name genart-panel --region us-east-1 \
  --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
aws s3 cp "s3://$BUCKET/manifest.json" web/manifest.json
aws s3 sync "s3://$BUCKET/arts/" web/arts/ --size-only
echo "pulled: $(ls web/arts | wc -l) works"
