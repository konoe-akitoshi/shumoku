---
id: editor-overview
route: overview
locale: ja
canonicalLocale: ja
title: Editor
description: ブラウザでネットワーク構成と平面図の配線を編集する。
kind: overview
audience: user
publication: public
searchable: true
---
# Shumoku Editor

[Editorを開く](https://editor.shumoku.dev/)

Shumoku Editor は、ネットワーク構成図と平面図上の配線をブラウザで編集するアプリです。

## はじめる

1. ホームでサンプルを開くか、新しいプロジェクトを作成します。
2. [Materials](./materials.md) で使用する機材を登録します。
3. [Diagram](./diagram.md) で構成を編集し、[Connections](./connections.md) で接続とポートを確認します。
4. 平面図上で検討するときは [Scene](./scene.md) に切り替え、背景画像・縮尺・配置・配線を設定します。
5. [BOM](./bom.md) で部材を確認し、[Settingsからプロジェクトを書き出します](./projects.md)。

途中から始めたり、画面を行き来しながら編集したりできます。

## 保存について

現在はブラウザ内の保存で、サーバー同期はありません。別端末へ移す場合やバックアップには
Settings の Export から `.neted.zip` を保存してください。
ホームの Import Project で、画像資産を含めて読み直せます。

## このガイドについて

操作ガイドは日本語で提供しています。英語ページでも、日本語原文であることを表示します。
開発者向けのモデル・実装設計は [リポジトリの設計文書](../../../editor/docs/README.md) を参照してください。
