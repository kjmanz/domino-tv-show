# THE 史上最大ドミノ倒し 〜超長尺・特番シミュレーター〜

日本のテレビ特別番組の「大スケール・ドミノ倒し」をブラウザ上でリアルタイム 3D 鑑賞できる Web アプリケーションです。10,000 枚超の連鎖と巨大ドット絵壁画、自動カメラワーク＆リアルタイムカメラ調整、Web Audio API によるプロシージャル木製打撃音を、画面を邪魔しないミニマルな UI で楽しめます。

- **Live Demo (Cloudflare Workers)**: https://domino-tv-show.enjoy-kyousin.workers.dev
- **GitHub Repository**: https://github.com/kjmanz/domino-tv-show

## 主な機能

- **3D 特設スタジオ & 大規模 InstancedMesh 描画**: Three.js の `THREE.InstancedMesh` により、木目調体育館フロア・コートライン・照明トラスの中で 10,000 枚超のドミノを滑らかに描画。
- **ハイブリッド連鎖物理 & カラクリ連動ギミック**:
  - 通常列・分岐・階段・壁画はカスタム連鎖物理ソルバーで破綻なく高速伝播。
  - **鉄球転がし (`ball_run`)**、**シーソー (`seesaw`)**、**中央タワー崩壊 (`tower_collapse`)**、**フィナーレ紙吹雪 (`confetti`)** を専用ギミックソルバーで演出。
- **4 つのカメラモード & リアルタイム「カメラ調整」パネル**:
  - `おまかせ` (`1`): コース上の `CameraCue` に応じて自動カット割り・スローモーションを演出。
  - `追従` (`2`): 先頭ドミノの斜め後方を追うドローン視点。
  - `俯瞰` (`3`): 分岐や巨大壁画の全景を見渡す天井俯瞰視点。
  - `自由` (`4`): `OrbitControls` による自由な回転・パン・ズーム。
  - **カメラ調整パネル**: 5 つのワンクリックプリセット（`標準` / `ローアングル` / `正面` / `横追跡` / `ワイド`）、リアルタイムスライダー（`距離`・`高さ`・`角度`・`画角 (FOV)`・`追従スピード`）、`自動スロー` ON/OFF、さらに `自由` モード以外での**マウスホイールズーム**に対応。
- **スムーズ再生速度調整 (`0.2x–4.0x`) & インタラクティブシークバー**:
  - スライダーによる無段階調整に加え、`0.5x` / `1x` / `2x` / `4x` プリセットやキーボードショートカットでテンポを自在に変更。
  - 下部のプログレスバーはクリック＆ドラッグで前後シーク（早送り／巻き戻し）に対応し、ホバー／ドラッグ中に進行率・予想倒壊枚数・対応ゾーン名のライブプレビューツールチップを表示。
- **邪魔しないミニマル UI & Web Audio サウンド**:
  - 実況テロップや派手な番組ロゴを排し、左上のコース切替ピル、右上の倒壊数・タイムピル、下部の半透明コントロールバー、ワンクリックの UI 非表示 (`H`) を採用。
  - Web Audio API による木製ドミノ打撃音・高密度波音レイヤー・BGM（デフォルト `domino_only`、`full` / `mute` 切替可）。

## コースプリセット

| プリセット ID | コース名 | 規模・時間目安 | 内容 |
| :--- | :--- | :--- | :--- |
| `full-special` | **王道特番フルコース** | 約 10,200 枚 / 約 210 秒 | Zone 1〜6（12 連シンクロ分岐、立体階段＆スカイブリッジ、鉄球＆シーソー、12 重スパイラル＆タワー崩壊、富士山と桜の巨大壁画） |
| `quick-highlights` | **サクッと見どころコース** | 約 2,500 枚 / 約 70 秒 | 全ギミックのハイライトとコンパクト富士壁画を手軽に体験 |
| `mural-showcase` | **フィナーレ壁画特化コース** | 約 5,300 枚 / 約 95 秒 | 短い導入から「富士山と桜」＆「祝・制覇花火」の W 巨大壁画を鑑賞 |

## 操作方法・ショートカット

- **スタート / レスキュー**: 画面の最初の 1 枚をクリック／長押しドラッグ、`スタート` ボタン、または `Space`
- **一時停止 / 再開**: `Space`（進行中 / 一時停止中）
- **早送り / 巻き戻し（シーク）**: 下部シークバーをクリック／ドラッグ、または `→` (`+5%`) / `←` (`-5%`) キー
- **再生速度調整**: `-` / `[` (`-0.25x`)、`+` / `=` / `]` (`+0.25x`)、または下部バーのスライダー・プリセット (`0.2x–4.0x`)
- **カメラ切替 & ズーム**: `1` (おまかせ) / `2` (追従) / `3` (俯瞰) / `4` (自由)、マウスホイールで距離ズーム（`自由` モード時は Orbit ズーム）
- **リセット**: `R`
- **UI 表示切替**: `H`
- **チャプタージャンプ・コース選択・カメラ調整・音量切替**: 下部 `ControlDock` / 左上ピルから操作可能

## 技術スタック

- **Frontend**: React 18 / TypeScript / Vite
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`) / `lucide-react`
- **3D Engine**: Three.js (`InstancedMesh`, `OrbitControls`, `PCFSoftShadowMap`, `ACESFilmicToneMapping`)
- **State**: Zustand (`src/store/useBroadcastStore.ts`)
- **Audio**: Web Audio API (`src/audio/AudioEngine.ts`)
- **Hosting**: Cloudflare Workers Static Assets (`wrangler.jsonc`)

## アーキテクチャ概要

```text
src/
├── types/domino.ts                  # コアデータモデル・イベント型・CommandHandlers 定義
├── store/useBroadcastStore.ts       # 番組状態・テレメトリ・HUD/エンジン間ブリッジ
├── course/
│   ├── murals/muralData.ts          # 富士山と桜・祝花火・ミニ富士のドット絵マトリクス
│   ├── generators/segments.ts       # 6ゾーン & ギミック用コースビルダー
│   ├── presets/                     # fullCourse / quickCourse / muralCourse
│   └── index.ts                     # COURSE_PRESETS / buildCourse()
├── engine/
│   ├── SimulationEngine.ts          # ハイブリッド連鎖物理・BroadcastEvent 発行
│   ├── GimmickSolver.ts             # 鉄球・シーソー・タワー崩壊・紙吹雪ソルバー
│   └── CameraDirector.ts            # TV 自動中継・追従・俯瞰・スローモーション制御
├── audio/AudioEngine.ts             # Web Audio API 連鎖打撃音・SE・BGM 合成
└── components/
    ├── scene/
    │   ├── VenueBuilder.ts          # 体育館木目床・コートライン・トラス照明・コース小道具
    │   └── DominoCanvas.tsx         # Three.js 描画ループ & エンジン統合
    └── hud/
        ├── BroadcastHud.tsx         # 左上コース切替ピル・右上倒壊数/タイマー
        ├── ControlDock.tsx          # 進行バー・Zone ドット・速度スライダー・カメラ調整・音量
        ├── StartOverlay.tsx         # 下部スタート誘導ピル & PUSH ゲージ
        └── ResultModal.tsx          # ミニマル完走モーダル & リプレイ導線
```

## ローカル開発・デプロイ

```bash
# 依存パッケージのインストール
npm install

# 開発サーバー起動
npm run dev

# 型チェック
npm run typecheck

# プロダクションビルド
npm run build

# ローカルプレビュー
npm run preview

# Cloudflare Workers へデプロイ
npm run deploy
```
