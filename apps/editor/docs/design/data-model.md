# データモデル

エディタ内のデータ構造を 1 枚にまとめた reference doc。各ページ（Materials / BOM / Connections / Diagram）はこの形を前提に動く。

決定済みの議論ログは §7 に Q1〜Q6 として残してある（経緯を辿りたい人向け）。

---

## 1. 全体像（簡略図）

```mermaid
flowchart LR
  subgraph CORE[&quot;@shumoku/core (canonical graph)&quot;]
    NG[NetworkGraph]
    NODE[Node]
    LINK[Link]
    SG[Subgraph]
    NG --> NODE
    NG --> LINK
    NG --> SG
  end

  subgraph EDITOR[apps/editor 拡張]
    PROD[Product 配列]
    DIAG[diagram&#40;NetworkGraph&#41;]
  end

  PROD -. productId .-> NODE
  PROD -. productId .-> LINK
  DIAG --> NG
```

**2 つのコレクション**で完結：

- **Product 配列** — プロジェクト固有の機材定義（device / module / cable）
- **NetworkModel** — ネットワークの正本。`config`（構成データ。YAML の形そのもの：ノードとそのポート、リンクとその両端の plug・ケーブル・`via`、グループ、セグメント、terminations）と `drawing`（見た目と並び順：shape / style / icon / link の label・type・style / group の style・spec / settings / `order`）の二つだけ。座標はどこにも持たない。画面はここから描いた **NetworkGraph** を編集し、コミットごとに `applyGraphEdits` で構成と描画に書き戻す。Node（`productId`）/ LinkModule（`plug.module.productId`）/ LinkCable（`cable.productId`）が Product を参照するのも構成の一部
- **Scene 配列** — フロアプランごとの座標：ノードと termination の置き場所（`nodePlacements`、`scale` 付き）、各リンクの線の曲がり（`wires[].bends`）と太さ（`wires[].wireScale`）。座標は Scene にしか無い

Server が各ソースから得た `SourceNetwork` は同じ `config` の形で持つ。機器を同定する属性（ノードの `address`・`sysName`・`chassisId`・`mac`、ポートの `mac`）は構成データそのものであり、`resolveNetwork` はそれら（と各ソース固有の `vendorIds`）でノードを照合して構成同士を合流させ、`{ model, observation }` を返す。`observation` にはソースが構成以外に語ったこと（provenance・attachments・`vendorIds`・ポートの `ifIndex`）だけが入り、`toNetworkGraph(model)` が描く NetworkGraph には一切乗らない。Editor は `observation` を扱わない。

「在庫」「BOM 表」は別 table を持たない。**Product.requiredQty（target）** と **diagram から派生する placedCount（実績）** の差分で表現する。

---

## 2. データモデル詳細

### 2.1 core 側（`libs/@shumoku/core/src/models/types.ts`）

```mermaid
classDiagram
  class NetworkGraph {
    version: string
    nodes: Node[]
    links: Link[]
    subgraphs?: Subgraph[]
    settings?: GraphSettings
    pins?: Pin[]
  }

  class Node {
    id: string
    label: string|string[]
    shape: NodeShape
    parent?: string
    spec?: NodeSpec
    productId?: string
    ports?: NodePort[]
  }

  class NodePort {
    id: string
    label: string
    role?: PortRole
    connectors: PortConnector[]
    speed?: string
    poe?: boolean
  }

  class Link {
    id?: string
    from: LinkEndpoint
    to: LinkEndpoint
    cable?: LinkCable
    via?: string[]
    redundancy?: string
    vlan?: number[]
  }

  class LinkEndpoint {
    node: string
    port: string
    plug?: LinkPlug
    ip?: string
  }

  class LinkPlug {
    cage?: PortConnector
    module?: LinkModule
  }

  class LinkModule {
    standard: EthernetStandard
    sku?: string
    productId?: string
  }

  class LinkCable {
    medium?: CableMedium
    category?: CableGrade
    length_m?: number
    productId?: string
  }

  class Subgraph {
    id: string
    label: string
    parent?: string
    pins?: Pin[]
  }

  NetworkGraph "1" --> "*" Node
  NetworkGraph "1" --> "*" Link
  NetworkGraph "1" --> "*" Subgraph
  Node "1" --> "*" NodePort
  Link "1" --> "1" LinkEndpoint : from
  Link "1" --> "1" LinkEndpoint : to
  Link "1" --> "0..1" LinkCable
  LinkEndpoint --> "0..1" LinkPlug
  LinkPlug --> "0..1" LinkModule
```

`productId` を持てる場所は **Node / LinkModule / LinkCable** の 3 箇所。どれも構成（`config`）の一部で、YAML では `nodes[].productId` / `endpoints[].plug.module.productId` / `cable.productId` に書かれる。`NetworkGraph` は `toNetworkGraph(model)` が構成と描画から毎回組み立てる表示用の形で、座標は持たない。

#### Node.spec と Node.productId の関係

Node が抱える 2 つの field は**直交**している。混同しがちなので明確に：

| field         | 意味                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `spec`        | **identity の正本**。kind（hardware / compute / service）+ role（type）+ 任意で vendor / model。「これは何か」 |
| `productId`   | **procurement binding（直交）**。Materials の Product への参照。「BOM 上どの調達品か」                  |

合法な 3 つの組み合わせ：

| spec | productId | 例                                                |
| ---- | --------- | ------------------------------------------------- |
| ✗    | ✗         | Generic Node（"とりあえず置いた箱"）              |
| ✓    | ✗         | Typed placeholder（Internet / ONU / 仮の Router） |
| ✓    | ✓         | Bound node（Product から snapshot された実機）   |

「`productId` だけあって `spec` が無い」は非合法（bind 時に Product.spec を必ず snapshot する）。

**UI 描画ルール：**

- **Type 表示** — 常に `node.spec` から導出（`specDeviceType(spec) ?? spec.kind`）。Product binding の有無に関わらず spec が canonical。
- **Product 表示** — `products` レジストリを live ルックアップ（`products.find(p => p.id === node.productId)`）。Product がリネーム／削除された場合に追従させるため、spec snapshot ではなくレジストリを参照する。
- **Type 編集可否** — `productId` あり時は Product.spec が source of truth なので read-only。なし時のみ手動で変更可。

### 2.2 editor 側（`apps/editor/src/lib/types.ts`）

```mermaid
classDiagram
  class Product {
    &lt;&lt;union&gt;&gt;
    DeviceProduct
    ModuleProduct
    CableProduct
  }

  class ProductBase {
    id: string
    catalogId?: string
    requiredQty?: number
    notes?: string
  }

  class DeviceProduct {
    kind: 'device'
    spec: NodeSpec
    properties?: HardwareProperties|ComputeProperties|ServiceProperties
  }

  class ModuleProduct {
    kind: 'module'
    spec: ModuleSpec
  }

  class CableProduct {
    kind: 'cable'
    spec: CableSpec
  }

  class ModuleSpec {
    vendor?: string
    mpn?: string
    standard: EthernetStandard
    formFactor?: PortConnector
    reach_m?: number
    wavelength_nm?: number
  }

  class CableSpec {
    vendor?: string
    mpn?: string
    medium: CableMedium
    category?: CableGrade
    length_m?: number
    connectors?: [CableConnector, CableConnector]
  }

  class NetedProject {
    version: 6
    name: string
    products: Product[]
    model: NetworkModel
    scenes: Scene[]
  }

  class AssignmentTarget {
    &lt;&lt;union&gt;&gt;
    node: nodeId
    link-module: linkId+side
    link-cable: linkId
  }

  class AssignmentRow {
    id: string
    target: AssignmentTarget
    productId?: string
    requirementKey?: string
    status: 'resolved'|'generic'|'incomplete'
  }

  ProductBase <|-- DeviceProduct
  ProductBase <|-- ModuleProduct
  ProductBase <|-- CableProduct
  Product .. DeviceProduct
  Product .. ModuleProduct
  Product .. CableProduct
  ModuleProduct --> ModuleSpec
  CableProduct --> CableSpec
  NetedProject "1" --> "*" Product : products
  NetedProject "1" --> "1" NetworkModel : model
  AssignmentRow ..> Product : productId
```

## 3. ランタイム state（`context.svelte.ts`）

```ts
let model: NetworkModel           // プロジェクトの正本: 構成 (YAML) と描画
let drawn: NetworkGraph           // 前回書き戻したときのグラフ。次の書き戻しの差分の基準
let products: Product[]
let scenes: Scene[]               // フロアプランごとの座標（置き場所・線の曲がり・大きさ）
let diagram: { nodes: SvelteMap, links, subgraphs, settings, terminations }  // model から描いたグラフ（座標・ポート位置・経路は持たない）
```

図の配置は state に持たない。画面は `layoutNetwork(currentModel())` が毎回 `{ scene, arrangement }` を引き直す。Scene が描くもの、Arrangement（枠ごとの子の左右順と行、座標なし）が次のドロップを読む相手。ドラッグは座標ではなく、変わった事実だけを残す：所属グループ（`config.group`、構成の編集）と、枠の兄弟の疎な並び順（`model.drawing.order`: グループ id（トップは `ROOT_FRAME`）→ 名指しした id の左右順。エンジンが自分で読む）。元の場所に戻しただけなら何も書かない。設計は [arrangement.md](./arrangement.md)。シート（子シート・`currentSheetId`・`sheetCache`）は廃止した。


`diagramState` の Materials 周り API：

```mermaid
flowchart TB
  subgraph L3[Layer 3: 統合 Assignment]
    A1[bindAssignment&#40;target, productId&#41;]
    A2[get assignmentRows]
  end

  subgraph L2[Layer 2: 高レベル node↔product]
    B1[bindNodeToProduct]
    B2[unbindNodes]
    B3[placeProductAsNode]
    B4[addEmptyNode]
  end

  subgraph L1[Layer 1: Product CRUD]
    D1[addProduct / removeProduct / updateProduct]
    D2[get products]
  end

  subgraph LD[Derived counts]
    DC1[placedCount&#40;productId&#41;]
    DC2[requiredCount&#40;productId&#41;]
  end

  subgraph L0[Layer 0: state]
    E1[products]
    E3[diagram.nodes &#40;Node.productId&#41;]
    E4[diagram.links &#40;Module/Cable.productId&#41;]
  end

  A1 --> B1
  A1 --> E4
  A2 --> E3
  A2 --> E4
  B1 --> E3
  B3 --> E3
  B4 --> E3
  D1 --> E1
  DC1 --> E3
  DC1 --> E4
  DC2 --> E1
  DC2 --> DC1
```

主要な不変条件：

- Product.requiredQty 編集は `diagram` に絶対影響しない（procurement target のみ動く）
- ノード追加/削除は renderer または `addEmptyNode` / `placeProductAsNode` 経由のみ
- `placedCount` は read-only な derive（Node + LinkModule + LinkCable の `productId === id` を数える）
- `requiredCount(id) = product.requiredQty ?? placedCount(id)`

---

## 4. 同期と snapshot

Diagram 側の `Node.spec` / `LinkModule` / `LinkCable` は Product から **snapshot** されている。

| 操作                       | snapshot 挙動                                                  |
| -------------------------- | -------------------------------------------------------------- |
| `bindNodeToProduct`        | Product.spec を Node.spec にコピー、ports を Product から再生成 |
| `placeProductAsNode`       | 新ノードに Product.spec / ports をコピー                        |
| `updateProduct`（spec 編集）| 紐付き Node 全部に Node.spec を上書き、ports を再生成           |
| `unbindNodes`              | Node.spec から vendor/model 等を剥がし、role のみに（kind/type）|
| `removeProduct`            | 紐付き Node の spec を role-only に剥がす + productId クリア。<br>紐付き LinkModule/LinkCable から productId を削除 |

snapshot のおかげで、Product を消した後も diagram は読める（壊れない）。一方で Product 編集時は紐付きノードに反映する責務を `updateProduct` 側が持つ。

---

## 5. 旧ファイル形式（`.neted.json`、履歴）

> 以下の JSON コンテナと旧 Load パイプライン（§6）は過去の設計記録。
> 現行の保存形式は [project-file.md](./project-file.md) の `.neted.zip`。
> 現在の読込・保存操作は [projects.md](../../../docs/content/editor/projects.md) を参照。

```ts
interface NetedProject {
  version: 6
  name: string
  settings?: Record<string, unknown>
  products: Product[]
  model: NetworkModel
  scenes?: Scene[]
}
```

Product は kind 毎の discriminated union。

### 5.1 シリアライゼーションの規律

`NetworkGraph` / `Product` などのデータ構造はファイル経由でユーザーの手元に残るので、進化させる際は以下の規律を守る:

1. **新フィールドは optional のみ追加**。既存ファイルが新コードで開ける状態を保つ。
2. **既存フィールドの rename / remove は禁止**（major version 内では）。値の解釈を変えるのも禁止。意味を変えたい時は新フィールドを追加して、旧フィールドは deprecated comment 付きで残す。
3. **真に breaking な change が必要になったら、`version` を bump**。`NetedProject.version: 1 → 2` で reader を切り替え。旧版は read-only サポート or migration を提供。Docker Compose の v1/v2/v3 反省を踏まえ、bump は**極力避ける** — additive で済むなら version は据え置く。

要するに `version` フィールドは「破壊的変更の保険」であって、軽い気持ちで bump しない。ほとんどの進化は additive で済むはずで、それが破綻した時に初めて version を動かす。

なお、現状の `exportGraph()` は known fields のみから出力を再構成する作りなので、未知フィールドが付いたファイルを開いて再保存すると未知フィールドは drop される。「unknown を round-trip 保持する」という強い保証は今は約束していない — 必要になった時点で export 経路を保持型に改める判断とする。

---

## 6. Load パイプライン

ロードは線形パイプライン — 各ステップが入力を一段抽象化して次に渡す。`loadProject` が終端で、状態リセット / `initialized` フラグ / status を所有する。

```
importDiagram(yaml)      YAML  →  readNetworkModel  →  NetedProject
     │
     ▼
importProject(input)     NetedProject または .neted.zip  →  loadProject('imported', data)
     │
     ▼
loadProject(id, data?)   状態をリセット + applyProject(data or builtin)
```

二つの adapter（`importDiagram` / `importProject`）は薄く、変換 + forward だけ。private helper の `applyProject` / `applyGraph` はモジュールスコープにあり、model から `toNetworkGraph` で描いたグラフに sanitize と旧形式の移行をかけ、最後に `applyGraphEdits` で model へ書き戻す。あらゆるロード（サンプル / YAML ファイル / zip drop）は同じ終端を通る。コードパネルでの YAML 編集は新しいプロジェクトを作らず、`replaceModel` で開いているプロジェクトの構成を置き換える。

`applyProject` は `sanitizeProducts` を経由して、孤児になった `productId` 参照（Node / LinkModule / LinkCable）を diagram 側から自動的にクリアする。

---

## 7. 議論ログ（決定済み）

このリファクタの過程で決まったこと。後で経緯を辿りたい人向けの reference。

### Q1. `palette` / `products` field の二重出力 → `products` 一本に

旧 `NetedProject.palette` と `NetedProject.products` が並走していた。互換不要なので `products` のみに統一。state 名 `palette` も `products` にリネーム済み。

### Q2. `BomItem` の存在意義 → 削除

旧 `BomItem` は「未配置在庫」と「node bind」を兼ねていた。`Node.productId` 導入後は二重持ちに。**A 案（削除 + Product.requiredQty で表現）** を採用。個体管理が必要になったら別 model（`Asset` 等）として直交に追加する。

### Q3. Module / Cable の在庫管理 → 同じく requiredQty で表現

Module / Cable も Product として扱える discriminated union に拡張済み。在庫は Inventory ではなく `requiredQty` 経由。

### Q4. `Node.spec` と `Product.spec` の同期 → snapshot

Product 編集時に紐付き Node の spec を都度上書きする。これにより Product を削除しても diagram は壊れない（spec が独立したまま残る）。`spec` と `productId` の直交関係は §2.1「Node.spec と Node.productId の関係」を参照。

### Q5. `assignmentRows` は派生 view → そのまま

現状の derived getter で十分軽い。BOM ページが `assignmentRows` 経由で集計に使う。

### Q6. `Product.source` field → 削除

旧 `source: 'catalog' | 'modified' | 'custom'` は UI badge 程度の意味。`catalogId` の有無で「カタログ由来 / 手起こし」が分かるので削除。

---

## 8. 関連 doc

- `connection-model.md` — Port / Link / LinkModule / LinkCable
- `arrangement.md` — 相対配置（Arrangement）とドラッグの意図
- `layout-model.md` — （廃止済みの）Sugiyama pipeline + 配置 API の設計記録
- `sheet-model.md` — （廃止済みの）drill-down / sheetView / sheetCache の設計記録
- `../pages/materials.md` — Materials ページの操作フローと UI
- `../pages/bom.md` — BOM 派生ロジック
