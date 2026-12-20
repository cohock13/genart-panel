#!/usr/bin/env bash
# 実行: bash scripts/deploy.sh
# 1) SAM でインフラを作成・更新 2) web/ を S3 に同期 3) CloudFront のキャッシュを削除
set -euo pipefail
cd "$(dirname "$0")/.."

bash generator/build.sh          # generator Lambda のパッケージを作る
(cd infra && sam deploy --no-fail-on-empty-changeset)

out() {
  aws cloudformation describe-stacks --stack-name genart-panel --region us-east-1 \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
BUCKET=$(out BucketName)
DIST=$(out DistributionId)
URL=$(out SiteUrl)

# HTML は短くキャッシュ（更新をすぐ反映）、それ以外は5分
# arts/ と manifest.json は generator Lambda が書き込むので、ここでは触らない
aws s3 sync web/ "s3://$BUCKET/" --exclude "*" --include "*.html" \
  --cache-control "public, max-age=60" --exclude "arts/*" --exclude "manifest.json"
aws s3 sync web/ "s3://$BUCKET/" --exclude "*.html" --exclude "*.webmanifest" \
  --cache-control "public, max-age=300" --exclude "arts/*" --exclude "manifest.json"
# .webmanifest は MIME タイプを明示する
aws s3 cp web/app.webmanifest "s3://$BUCKET/app.webmanifest" \
  --content-type "application/manifest+json" --cache-control "public, max-age=300"

aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" >/dev/null

echo "Deployed: $URL"
echo "Diag:     $URL/diag.html"
