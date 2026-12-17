---
id: server-helm
route: deploy/kubernetes
locale: ja
title: Kubernetes / Helm
description: Helm Chartを使ったShumoku Serverのデプロイ方法です。
kind: guide
---
# Helm Chart

Shumoku Server を Kubernetes にデプロイするための Helm chart です。

## Prerequisites

- Kubernetes 1.25+
- Helm 3.x
- コンテナイメージが利用可能であること（ビルド済み or レジストリにプッシュ済み）

## Quick Start

```bash
# デフォルト設定でインストール
helm upgrade --install shumoku oci://ghcr.io/konoe-akitoshi/charts/shumoku

# namespace を作成してインストール
helm upgrade --install shumoku oci://ghcr.io/konoe-akitoshi/charts/shumoku --namespace shumoku --create-namespace

# values ファイルを指定してインストール
helm upgrade --install shumoku oci://ghcr.io/konoe-akitoshi/charts/shumoku -f my-values.yaml
```

本番環境へのデプロイでは、以下のようにChartのバージョンを固定することを推奨します。

```bash
helm upgrade --install shumoku oci://ghcr.io/konoe-akitoshi/charts/shumoku \
  --version 0.3.1-beta.1
```

## HTTP Helm repository

OCI に対応していないツールでは、同じ公開済みチャートを HTTP で取得できます。

```bash
helm repo add shumoku https://raw.githubusercontent.com/konoe-akitoshi/shumoku/helm-repo
helm repo update shumoku
helm search repo shumoku/shumoku --versions
```

一覧にあるバージョンを選び、`helm install shumoku shumoku/shumoku --version <version>`
のように固定してインストールしてください。

Server のリリース時に、OCI に公開済みのチャートを `helm-repo` ブランチへコピーし、
`index.yaml` を更新します。過去のバージョンは残し、同じバージョンの内容は上書きしません。
既存バージョンの追加や失敗した転送の再実行には、`Publish HTTP Helm repository`
ワークフローを `version` 指定で手動実行します。新しい Server イメージは公開しません。

## Configuration

`values.yaml` で設定可能なパラメータ一覧です。

### Image

| Parameter | Description | Default |
|---|---|---|
| `image.repository` | コンテナイメージのリポジトリ | `ghcr.io/konoe-akitoshi/shumoku` |
| `image.tag` | イメージタグ（未指定時は `appVersion`） | `""` |
| `image.pullPolicy` | イメージの pull ポリシー | `IfNotPresent` |

### Service / Ingress

| Parameter | Description | Default |
|---|---|---|
| `service.type` | Service の type | `ClusterIP` |
| `service.port` | Service のポート番号 | `8080` |
| `ingress.enabled` | Ingress を有効にするか | `false` |
| `ingress.className` | IngressClass 名 | `""` |
| `ingress.annotations` | Ingress の annotations | `{}` |
| `ingress.hosts` | ホスト・パスの設定 | `[{host: shumoku.local, paths: [{path: /, pathType: Prefix}]}]` |
| `ingress.tls` | TLS 設定 | `[]` |

### Persistence

| Parameter | Description | Default |
|---|---|---|
| `persistence.enabled` | PVC を作成するか | `true` |
| `persistence.accessMode` | アクセスモード | `ReadWriteOnce` |
| `persistence.size` | ストレージサイズ | `1Gi` |
| `persistence.storageClass` | StorageClass 名 | `""` |
| `persistence.existingClaim` | 既存の PVC 名を指定 | `""` |

### Application Config

`config` に値を設定すると ConfigMap としてマウントされます。

```yaml
config:
  server:
    port: 8080
    host: 0.0.0.0
    dataDir: /data
    pollInterval: 5000
    backgroundPollInterval: 60000
    concurrencyLimit: 3
```

トポロジーとデータソースはSQLiteを正本としてWeb UIまたはREST APIから管理します。
設定ファイルからYAMLトポロジーを読み込む旧経路はありません。

### Security

| Parameter | Description | Default |
|---|---|---|
| `auth.existingSecret` | 初回管理者パスワードを持つ既存Secret名（`auth.bootstrapAdminPassword`と排他） | `""` |
| `auth.bootstrapAdminPassword` | ChartでSecretを作る場合の初回管理者パスワード（8文字以上）。設定済みの管理者には適用しない | `""` |
| `auth.passwordKey` | Secret内のパスワードkey | `admin-password` |
| `auth.secureCookies` | 管理者Cookieへ常に`Secure`を付与 | `false` |
| `auth.trustProxy` | proxyのクライアントIPヘッダーをログイン制限に利用 | `false` |
| `podSecurityContext.runAsUser` | Pod の実行ユーザー | `1000` |
| `podSecurityContext.runAsGroup` | Pod の実行グループ | `1000` |
| `podSecurityContext.fsGroup` | ファイルシステムのグループ | `1000` |
| `securityContext.readOnlyRootFilesystem` | ルートFS を読み取り専用にするか | `true` |

### Other

| Parameter | Description | Default |
|---|---|---|
| `replicaCount` | レプリカ数 | `1` |
| `demoMode` | サンプルデータとmock metricsを投入 | `false` |
| `resources` | CPU/メモリの requests/limits | `{}` |
| `env` | 追加の環境変数 | `[]` |
| `nodeSelector` | Node selector | `{}` |
| `tolerations` | Tolerations | `[]` |
| `affinity` | Affinity ルール | `{}` |
| `serviceAccount.create` | ServiceAccount を作成するか | `true` |

## Examples

### 初回管理者Secret

新しい環境では初回管理者パスワードを指定します。推奨する方式は、Chartの外でSecretを作成し、
その名前だけを`auth.existingSecret`へ渡す方法です。

```bash
kubectl create namespace shumoku
kubectl -n shumoku create secret generic shumoku-admin \
  --from-literal=admin-password="$(openssl rand -base64 32)"

helm upgrade --install shumoku oci://ghcr.io/konoe-akitoshi/charts/shumoku \
  --namespace shumoku \
  --set auth.existingSecret=shumoku-admin
```

初回起動後、DBにはArgon2idハッシュだけが保存されます。Secretを変更してPodを再起動しても
既存の管理者パスワードは上書きされません。変更はWeb UIの管理者設定から行います。

`demoMode: true`はサンプルデータ投入だけを行い、認証を無効化しません。公開デモを構築する
場合は、visitorごとの使い捨てreleaseと固有の管理者Secretを外部ランチャーから作成し、
通常のログインフローを利用してください。

### valuesから初回管理者パスワードを指定する

簡易デプロイでは、代わりに`auth.bootstrapAdminPassword`を指定できます。
Chartが`<release fullname>-bootstrap-admin`というSecretを作成し、既存Secret方式と同じ
読み取り専用ファイルとしてPodにマウントします。長いfullnameはSecret名の63文字制限に合わせて短縮します。

```yaml
# values.local.yaml (Gitにはコミットしない)
auth:
  existingSecret: ""
  bootstrapAdminPassword: "replace-with-a-unique-long-password"
  passwordKey: admin-password
```

```bash
helm upgrade --install shumoku oci://ghcr.io/konoe-akitoshi/charts/shumoku \
  --namespace shumoku --create-namespace -f values.local.yaml
```

この項目を含むchartバージョンを使用してください。パスワードは8文字以上の文字列を指定し、
`auth.existingSecret`との同時指定はできません。どちらも未指定の場合、ChartはSecretを作成せず、
新規の非loopback環境ではアプリ側で初期パスワードが必要になります。

**初回の管理者設定にのみ有効です。** 値を変更してupgradeやPod再起動を行っても、
DBに設定済みのパスワードは上書きしません。パスワード変更はShumokuの管理者設定から行います。
永続データを削除すると新規環境になり、その時点の初期パスワードが再び使われます。

valuesと生成SecretはHelmリリース情報に保存されます。Secretのbase64は暗号化ではありません。
valuesファイルや`helm template`の出力を共有・コミットしないでください。
外部のSecret管理を使う環境では`auth.existingSecret`を選択してください。

### Ingress を有効にして TLS 設定

```yaml
ingress:
  enabled: true
  className: nginx
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt
  hosts:
    - host: shumoku.example.com
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: shumoku-tls
      hosts:
        - shumoku.example.com
```

### リソース制限を設定

```yaml
resources:
  requests:
    cpu: 100m
    memory: 128Mi
  limits:
    cpu: 500m
    memory: 512Mi
```

## Verification

chart の動作確認には以下のコマンドが使えます。

```bash
# Chart の情報を確認
helm show chart oci://ghcr.io/konoe-akitoshi/charts/shumoku

# レンダリング結果のプレビュー（クラスタ不要）
helm template test oci://ghcr.io/konoe-akitoshi/charts/shumoku

# config や ingress 有効時のプレビュー
helm template test oci://ghcr.io/konoe-akitoshi/charts/shumoku \
  --version 0.3.1-beta.1 --values my-values.yaml

# dry-run でインストールをシミュレーション（クラスタ必要）
helm install shumoku oci://ghcr.io/konoe-akitoshi/charts/shumoku --dry-run

# インストール後の状態確認
helm status shumoku
kubectl get pods -l app.kubernetes.io/name=shumoku
kubectl logs -l app.kubernetes.io/name=shumoku
```

## Uninstall

```bash
helm uninstall shumoku
# PVC は helm uninstall では削除されません。手動で削除してください：
# kubectl delete pvc shumoku
```
