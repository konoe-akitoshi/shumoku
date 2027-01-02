# Shumoku Server 開発ガイド

## 概要

Shumoku Server は Node.js で動作するリアルタイムネットワークトポロジー可視化サーバーです。

## 技術スタック

| 項目 | 技術 |
|------|------|
| ランタイム | Node.js |
| Web フレームワーク | Hono |
| データベース | SQLite (node:sqlite) |
| フロントエンド | SvelteKit |
| 描画エンジン | `@shumoku/renderer` の `drawNetwork`（`drawNetworkScene`、Worker でベイク） |

## 開発環境セットアップ

```bash
# リポジトリルートから
pnpm install
pnpm run build
```

### 開発サーバーの起動

```bash
cd apps/server
pnpm run dev    # API + Web UI を同時起動
```

- **http://localhost:5173** にアクセス（Web開発サーバー、HMR有効）
- API・WebSocketリクエストは自動的に `127.0.0.1:8080` にプロキシされる

**個別に起動する場合**

```bash
# ターミナル1: APIサーバーのみ
cd apps/server/api
pnpm run dev

# ターミナル2: Web UIのみ
cd apps/server/web
pnpm run dev
```

**APIのみ開発時**

```bash
cd apps/server/api
pnpm run dev
```

- **http://localhost:8080** でAPIのみ起動
- 開発モードでは静的ファイル配信はスキップされる

## ディレクトリ構成

```
apps/server/
├── api/          # API サーバー（Hono と node:sqlite）。src の構成は api/README.md の「Layout」
├── web/          # SvelteKit の Web UI（独立パッケージ）
├── scripts/      # 開発サーバーの起動、セットアップ、OpenAPI の生成と検査のスクリプトと、systemd の unit
├── chart/        # Helm chart
├── docs/         # 利用者向けのドキュメントと設計メモ
├── Dockerfile
└── compose.yaml
```

## データベース

### 場所

- 開発: `apps/server/data/shumoku.db`（ない場合は自動作成）
- Docker: `/data/shumoku.db`（ボリュームマウント）

### マイグレーション

マイグレーションの仕組みと足し方は、[docs/database.md の「Migrations」](../docs/content/server/database.md#migrations) を参照する。

## Docker ビルド

```bash
cd apps/server

# ビルド & 起動
docker compose up -d --build

# ログ確認
docker compose logs -f

# 停止
docker compose down
```

### ビルドの仕組み

1. **ビルドステージ** (node:<版>-bookworm-slim)
   - pnpm を npm で入れる
   - monorepo の必要パッケージをコピー
   - `pnpm install` で依存関係インストール
   - TypeScript コンパイル
   - Rolldown でバンドル (`dist/bundle.js`)
   - SvelteKit ビルド

2. **本番ステージ** (node:<版>-bookworm-slim)
   - バンドル済み JS をコピー
   - Web UI ビルドをコピー
   - `node --use-env-proxy server.js` で起動

### キャッシュ

BuildKit のキャッシュマウントを使用:

```dockerfile
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store
```

## API エンドポイント

| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/health` | ヘルスチェック |
| GET | `/api/system` | ビルド・更新情報 |
| GET | `/api/admin/status` | runtime・scheduler診断 |
| GET | `/api/openapi.json` | 移行済みAPIのOpenAPI 3.1契約 |
| GET | `/api/datasources` | データソース一覧 |
| POST | `/api/datasources` | データソース作成 |
| GET | `/api/datasources/:id` | データソース取得 |
| PUT | `/api/datasources/:id` | データソース更新 |
| DELETE | `/api/datasources/:id` | データソース削除 |
| POST | `/api/datasources/:id/test` | 接続テスト |
| GET | `/api/topologies` | トポロジー一覧 |
| POST | `/api/topologies` | トポロジー作成 |
| GET | `/api/topologies/:id` | トポロジー取得 |
| PUT | `/api/topologies/:id` | トポロジー更新 |
| DELETE | `/api/topologies/:id` | トポロジー削除 |
| GET | `/api/topologies/:id/render` | SVG レンダリング |

## デバッグ: プラグインの native API パススルー

データソースの調査中、プラグインが**実際に upstream の何を取ってきてるか**を確認したいときに使える dev-only エンドポイント。

```
POST /api/datasources/:id/_native
{ "method": "<native method name>", "params": { ... } }
```

- **`NODE_ENV=development` のときだけ登録される opt-in** (production など他環境では route 自体無い)
- プラグインが `nativeApi(method, params)` を実装していれば動作 (現状: Zabbix のみ実装)
- レスポンスは `{ "result": <upstream の生レスポンス> }` をそのまま返す

### 使用例 (Zabbix)

devtools コンソールから:

```js
// host 10808 の全 item の lastclock / lastvalue を見たい
const r = await fetch('/api/datasources/zzu66Ydv-k2O/_native', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    method: 'item.get',
    params: {
      hostids: ['10808'],
      output: ['itemid', 'key_', 'lastclock', 'lastvalue', 'status', 'state'],
    },
  }),
})
console.log(await r.json())
```

```js
// host の interface availability を確認
fetch('/api/datasources/zzu66Ydv-k2O/_native', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    method: 'host.get',
    params: {
      hostids: ['10808'],
      output: ['hostid', 'maintenance_status'],
      selectInterfaces: ['available', 'error'],
    },
  }),
}).then(r => r.json()).then(console.log)
```

### 新しいプラグインで対応するには

`NativeApiCapable` interface を implement するだけ:

```ts
// libs/@shumoku/plugin-sdk/src/plugin-types.ts で定義済み
export interface NativeApiCapable {
  nativeApi(method: string, params: Record<string, unknown>): Promise<unknown>
}
```

プラグインの class に `async nativeApi(method, params) { return this.apiRequest(method, params) }` のような実装を足せば自動的に endpoint が反応する (duck-typing 検出)。

## WebSocket

### 接続

```javascript
// ブラウザではページと同一オリジンへ接続する（開発時はViteがAPIへプロキシする）
const ws = new WebSocket('/ws')
```

### メッセージ

**クライアント → サーバー:**

```javascript
// トポロジー購読
{ "type": "subscribe", "topology": "<topology-id>" }

// フィルター設定
{ "type": "filter", "nodes": ["node1"], "links": ["link1"] }
```

**サーバー → クライアント:**

```javascript
// メトリクス更新
{
  "type": "metrics",
  "data": {
    "nodes": { "node1": { "status": "up" } },
    "links": { "link1": { "utilization": 45.2 } },
    "timestamp": 1234567890
  }
}
```

## root スクリプトとの関係

```json
{
  "scripts": {
    "dev": "vp run --filter '!{.}' --parallel --no-cache dev", // 全パッケージ起動
    "dev:server": "vp run --no-cache @shumoku/server#dev",
    "build": "vp run --filter '!{.}' --filter '!@shumoku/server' build",
    "build:all": "vp run --filter '!{.}' build"
  }
}
```

- `pnpm run dev` - docs を含む全パッケージを起動
- `pnpm run dev:server` - API + Web UI のみ起動（推奨）
- `pnpm run build:all` - server を含めてビルド

## トラブルシューティング

### ポート競合

```
error: Failed to start server. Is port 8080 in use?
```

**解決**:
```bash
# プロセス確認
lsof -i :8080
# または環境変数でポート変更
PORT=9000 pnpm run dev
```

### データベースロック

```
SQLITE_BUSY: database is locked
```

**原因**: 複数プロセスが同時アクセス

**解決**: 開発サーバーを1つだけ起動する

## 関連ドキュメント

- [README.md](./README.md) - ユーザー向けドキュメント
- [CLAUDE.md](../../CLAUDE.md) - プロジェクト全体の説明
- [docs/grafana-integration.md](../docs/content/server/grafana-integration.md) - Grafana連携（Webhook設定手順含む）
- [docs/zabbix-integration.md](../docs/content/server/zabbix-integration.md) - Zabbix連携
