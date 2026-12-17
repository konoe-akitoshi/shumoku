# Shumoku Editor docs

利用者向けの操作ガイドは `apps/docs/content/editor/` にあり（入口は
[overview.md](../../docs/content/editor/overview.md)）、公式Docsの `/ja/editor`（英語側は `/en/editor`）に
公開される。このディレクトリの設計ドキュメントは公開対象に含めない。

`apps/editor` のエディタ部分の設計ドキュメント。**全体設計**（データ構造・レイアウト・シート）と **各ページ設計**（操作フローと UI）を入れ子で分けている。

```
apps/editor/docs/
├─ README.md                   ← このファイル（索引）
├─ design/                     ← 全体設計（データ・システム）
│  ├─ project-file.md          ← 現行の .neted.zip 保存形式
│  ├─ local-cache.md           ← IndexedDB とキャッシュ
│  ├─ data-model.md            ← Product / NetworkGraph（保存形式は project-file.md）
│  ├─ connection-model.md      ← Port / Link / Module / Cable
│  ├─ icon-model.md            ← icon の流れ：catalog → Product → Node.spec.icon → renderer
│  ├─ layout-model.md          ← （履歴）旧 Sugiyama エンジンの配置 API
│  └─ sheet-model.md           ← （履歴）廃止したシート機能
└─ pages/                      ← 各ページ設計（UI / 操作フロー）
   ├─ materials.md             ← Materials ページ（Product 管理 + 数量）
   └─ bom.md                   ← BOM ページ（派生 view）

apps/docs/content/editor/      ← 利用者向けの操作ガイド
├─ overview.md                 ← 入口
├─ projects.md                 ← 新規作成・読込・保存・Settings
├─ scene.md                    ← Scene ページ（図面・配線の精密操作・ズーム）
├─ diagram.md                  ← Diagram ページ（基本操作）
├─ connections.md              ← Connections ページ（基本操作）
├─ materials.md                ← 機材の登録
└─ bom.md                      ← 部材表の確認
```

---

## どこから読むか

- **まず使いたい・保存したい** → [`content/editor/projects.md`](../../docs/content/editor/projects.md)
- **図の編集とショートカット** → [`content/editor/diagram.md`](../../docs/content/editor/diagram.md)
- **配線台帳の編集** → [`content/editor/connections.md`](../../docs/content/editor/connections.md)

- **データ構造を知りたい** → [`design/data-model.md`](./design/data-model.md) から
- **Scene の操作・座標とズームの方針** → [`content/editor/scene.md`](../../docs/content/editor/scene.md)
- **アイコンの仕組み** → [`design/icon-model.md`](./design/icon-model.md)
- **新しい機能を追加する** → 対応するページの doc を見て、必要なら `design/` の該当 doc を更新
- **Materials ページの操作を変えたい** → [`pages/materials.md`](./pages/materials.md)
- **BOM の派生ロジックを変えたい** → [`pages/bom.md`](./pages/bom.md)
- **リンク（Module / Cable）まわり** → [`design/connection-model.md`](./design/connection-model.md) と [`content/editor/connections.md`](../../docs/content/editor/connections.md)
- **配置・描画** → [`content/project/architecture.md`](../../docs/content/project/architecture.md)（シートは廃止。履歴は [`design/sheet-model.md`](./design/sheet-model.md)）

## 命名規則

- `design/*-model.md` — データ・システムの **モデル定義**。複数ページを横断する concern
- `pages/*.md` — **ページ単位の UI と操作フロー**。データ構造の前提は `design/` を参照

各 doc の冒頭に「前提」「スコープ」を書き、別 doc で扱うものは link で示す。
