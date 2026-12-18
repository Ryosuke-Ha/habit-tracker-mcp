# habit-tracker-mcp

habit-tracker バックエンド用の MCP サーバー。
Vercel Functions 上で **Streamable HTTP（ステートレス）** の MCP サーバーとして動く。

## 構成

| パス | 役割 |
|------|------|
| `api/mcp.ts` | Vercel Function（MCP エンドポイント） |
| `api/health.ts` | Vercel Function（ヘルスチェック） |
| `src/handler.ts` | 共通のリクエストハンドラ（パスシークレットの検証・MCP 処理） |
| `src/server.ts` | ツールを登録した `McpServer` を作る |
| `src/index.ts` | ローカル開発用の HTTP サーバー（上と同じハンドラを動かす） |
| `src/tools/*`, `src/client.ts` | ツール実装とバックエンド API クライアント |
| `vercel.json` | リージョン（hnd1）と rewrites の設定 |

| URL | 内容 |
|-----|------|
| `POST /mcp/<MCP_PATH_SECRET>` | MCP エンドポイント（Claude.ai のコネクタにはこの URL を登録する） |
| `GET /health` | ヘルスチェック（`{"status":"ok"}`） |

- リクエストごとに `McpServer` と transport を作り、処理が終わったら破棄する（セッションを持たない）
- `/mcp/<secret>` 以外（シークレットなし・不一致・`MCP_PATH_SECRET` 未設定）はすべて **404** を返す
- ステートレスのため `GET`（SSE ストリーム）と `DELETE`（セッション終了）は 405 を返す

## 環境変数

| 変数名 | 必須 | 説明 |
|--------|------|------|
| `HABIT_TRACKER_API_URL` | ✓ | バックエンドの URL（本番: `https://habit-tracker-backend-kappa-seven.vercel.app`） |
| `HABIT_TRACKER_API_KEY` | ✓ | バックエンドの API キー |
| `HABIT_TRACKER_USER_EMAIL` | ✓ | ユーザーのメールアドレス |
| `MCP_PATH_SECRET` | ✓ | MCP の URL に含める秘密の文字列。`openssl rand -hex 32` などで生成する。URL 中に入るので英数字のみにする |
| `PORT` | | ローカルサーバーのポート（既定 `8080`。Vercel では不要） |

> `MCP_PATH_SECRET` を含む URL はパスワードと同じ扱いにすること（公開リポジトリ・チャット・スクリーンショットに載せない）。
> 漏れたときは値を変えて再デプロイし、コネクタを新しい URL で登録し直す。

## ローカル開発

Node.js 22 が必要（`.nvmrc` 参照）。

```bash
cp .env.example .env   # 値を編集
npm install
npm run dev            # http://localhost:8080 で起動（.env を自動で読み込む）
```

```bash
npm run build          # 型チェック + dist/ に出力
npm start              # dist/src/index.js を起動
npm test
```

### MCP Inspector で動作確認

```bash
# ツール一覧
npx @modelcontextprotocol/inspector --cli http://localhost:8080/mcp/<MCP_PATH_SECRET> \
  --transport http --method tools/list

# ツール呼び出し
npx @modelcontextprotocol/inspector --cli http://localhost:8080/mcp/<MCP_PATH_SECRET> \
  --transport http --method tools/call --tool-name get_today_todos
```

GUI を使う場合は `npx @modelcontextprotocol/inspector` を実行し、Transport Type に `Streamable HTTP`、URL に `http://localhost:8080/mcp/<MCP_PATH_SECRET>` を指定する。

## Vercel へのデプロイ

1. [Vercel ダッシュボード](https://vercel.com/new) → **Add New… → Project** → GitHub の `habit-tracker-mcp` を **Import**
2. Configure Project 画面
   - **Framework Preset**: `Other`
   - **Root Directory**: `./`
   - Build / Output の設定は `vercel.json` の値が使われるので変更しない
   - **Environment Variables** に上の表の 4 つ（`HABIT_TRACKER_API_URL` / `HABIT_TRACKER_API_KEY` / `HABIT_TRACKER_USER_EMAIL` / `MCP_PATH_SECRET`）を追加する
3. **Deploy**
4. デプロイ後の確認
   - **Settings → Functions → Function Region** が `Tokyo, Japan (hnd1)` になっていること（`vercel.json` の `regions` で指定済み）
   - **Settings → Build and Deployment → Node.js Version** は `package.json` の `engines` により 22.x が使われる
   - `https://<project>.vercel.app/health` が `{"status":"ok",...}` を返すこと
   - 上の Inspector コマンドの URL を `https://<project>.vercel.app/mcp/<MCP_PATH_SECRET>` に変えて実行する

環境変数を変えたときは **Deployments → 最新の … → Redeploy** を実行するまで反映されない。

## Claude.ai のコネクタ登録

**Settings → Connectors → Add custom connector** で、URL に `https://<project>.vercel.app/mcp/<MCP_PATH_SECRET>` を指定する（OAuth の設定は空欄のまま）。

## 利用可能なツール

### TODO 関連
- `get_today_todos` - 今日の TODO 一覧を取得
- `add_todo` - 今日の TODO を追加
- `complete_todo` - TODO を完了にする
- `add_scheduled_todo` - 特定日の TODO メモを追加
- `get_persistent_todos` - 持ち越し TODO 一覧を取得
- `add_persistent_todo` - 持ち越し TODO を追加

### 振り返り関連
- `get_weekly_summary` - 今週の振り返りデータを取得（達成率・KPT）
- `add_kpt_item` - 今週の KPT にアイテムを追加
- `get_monthly_stats` - 今月の達成率・streak を取得

### コーチング関連
- `get_coaching_session` - 今週のコーチングセッション情報を取得
- `start_coaching` - 新しいコーチングセッションを開始
