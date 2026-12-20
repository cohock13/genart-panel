# GenArt Panel

横長タッチディスプレイ（LG 29インチ級 / 1920×540 / Android 7.1・Chrome 84 WebView）で、Claude が生成する Generative Art（p5.js / three.js）を常時表示するプロジェクトです。作品は毎日 Lambda が自動生成・検証し、S3 + CloudFront から配信します。

## 構成

| パス | 内容 |
|---|---|
| `web/` | パネルで表示するサイト本体（`index.html` / `app.js` / `player.html`）。作品（`arts/`）と一覧（`manifest.json`）は Lambda が S3 に書き込む |
| `generator/` | 毎日作品を生成・テスト・公開する Lambda（`src/`）。`bash generator/build.sh` で `generator/build/` にパッケージを作る |
| `eval/` | Lambda が同梱するお題生成・検証コード（`lib/`）とシステムプロンプト（`prompts/system-v4.md`） |
| `infra/` | AWS SAM テンプレート（S3、CloudFront、Lambda、API） |
| `scripts/` | デプロイ、ライブラリのコピー、S3 の作品一覧の取り込み |
| `test/runtime/` | Chromium 84（実機と同世代）で作品を動かす puppeteer テスト |
| `hardware/stand/` | ディスプレイ用スタンドの 3D プリントデータ（STL）。`stand_left` / `stand_center` / `stand_right` が本体、`fit_gauge` ははめ合い確認用、`display` はディスプレイの外形（参考用） |

## セットアップ

```bash
npm install
npm run vendor          # node_modules から web/vendor/ に p5.js / three.js などをコピー
(cd test/runtime && npm install)   # ランタイムテストを使う場合
```

`web/vendor/`、`generator/build/`、`node_modules/` はリポジトリに含めていません（上のコマンドで再生成します）。手元で作品を表示・テストするときは `bash scripts/pull-manifest.sh` で S3 から作品を取り込みます。

## デプロイ

bash・Node.js・AWS CLI・SAM CLI が使える環境で、AWS の認証情報を設定したうえで実行します。

```bash
bash scripts/deploy.sh
```

1. `generator/build.sh` で Lambda パッケージを作る
2. `sam deploy` でスタック `genart-panel`（us-east-1）を作成・更新する
3. `web/` を S3 に同期し、CloudFront のキャッシュを削除する（`arts/` と `manifest.json` は Lambda が書くので触らない）

Anthropic API キーは AWS SSM Parameter Store（SecureString、`/genart/anthropic-api-key`）にだけ置き、Lambda が実行時に読み込みます。キーをこのリポジトリに書かないでください。
