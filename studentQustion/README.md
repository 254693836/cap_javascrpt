# 学生課題記録システム（CAP）

自宅のPCで学生課題の写真を管理・復習し、家庭用ホームでタスクやカレンダーを利用するアプリです。BTPや外部への公開は不要です。

## 仕様書

- [システム共通仕様](docs/SPEC.md)
- [学生課題の仕様](docs/student/SPEC.md)
- [家庭向け機能の仕様](docs/family/SPEC.md)
- [PWA の基本と使い方](docs/PWA.md)

家庭用ホームは `http://localhost:4004/family/` から開く。初回は管理者Aさん（ID 1）のパスワードを設定し、その後、家庭用マスタ管理で他のユーザーのパスワードを設定する。家庭用のログインは学生課題や既存マスタ画面へのアクセスを制限しないため、信頼できる家庭内LANで利用する。

## 技術構成
- SAP CAP Node.js / JavaScript、OData V4
- OpenUI5（SAPUI5と共通のUI5 Freestyle API）1.136.0 / JavaScript・XML View・Routing
- SQLite（db.sqlite）、CDSモデル、CSVマスタ
- Express / Multer（写真のmultipartアップロード）
- UI5 ToolingでUI5ランタイムをローカルにビルドし、同じCAPサーバーから配信する。初回のnpmインストールとビルドにはインターネット接続が必要。以後の通常利用はLAN内で完結する。

## Windowsでの配置・初期構築

ZIPを展開し、プロジェクト直下に package.json、db、srv、app が来るよう、指定のフォルダに配置する。

```text
C:\xxxxxxxxxxxxxx\cap_javascrpt\studentQustion
```

Node.js 22 LTS以降（推奨22または24）を用意する。インストール先で setup.cmd を実行する。
またはVS Codeでフォルダを開き、ターミナルで以下を順に実行する。

```powershell
npm ci
npm run build:ui
npm run init-db
npm test
npm start
```

**init-dbは新規DBの初期化時のみ実行する。既存データがある場合は事前にバックアップし、再初期化しないこと。** setup.cmd は既存の db.sqlite があれば初期化をスキップする。

次回からは start.cmd または npm start だけで起動する。

PCのブラウザで http://localhost:4004/student/ を開く。
CAP標準のサービスは http://localhost:4004/odata/v4/student/ から確認できる。

## PWA と HTTPS

家庭のホームと課題記録は、それぞれホーム画面に追加できる。パソコンの `localhost` は開発用の例外として利用できるが、携帯から家庭内IPアドレスで利用する場合は、証明書を信頼した HTTPS 接続が必要。

発行済みの mkcert 証明書が `C:\GGY\study\tool\mkcert` にある場合、プロジェクトの PowerShell で次を実行する。IPアドレスやファイルの場所は実際の環境に合わせる。

```powershell
$env:HTTPS_CERT_FILE = 'C:\GGY\study\tool\mkcert\server.pem'
$env:HTTPS_KEY_FILE = 'C:\GGY\study\tool\mkcert\server-key.pem'
$env:PORT = '4005'
npm.cmd start
```

この PowerShell セッションでは、証明書を使った HTTPS で起動する。接続先は例として `https://192.168.0.109:4005/family/` と `https://192.168.0.109:4005/student/`。CAPの起動ログに `http://` と表示される場合でも、この設定を指定したサーバーへの接続は `https://` を使用する。証明書は使用する IP アドレスまたはホスト名を含む必要がある。ポート4005が使用中の場合は別のポートに変更する。

携帯では、mkcertの公開ルート証明書 `rootCA.pem` をインストールして信頼し、証明書エラーが出ないことを確認してから、Androidならブラウザーメニューの「ホーム画面に追加」など、iPhoneならSafariの共有メニューから「ホーム画面に追加」を選ぶ。公開ルート証明書の場所は mkcert の `-CAROOT` で確認できる。`rootCA-key.pem` と `server-key.pem` は秘密鍵なので携帯やGitにコピーしない。

初回はオンラインでアプリを開く。家庭ホームの「off-line保存」で、選択中のユーザーのホームに表示されるタイル情報を端末に保存できる。課題記録の一覧の「off-line保存」では、表示中の全問題の明細と写真をまとめて保存する。家庭カレンダーのタスク詳細では、選んだタスクと写真を個別に保存できる。接続できないときにアプリを開くと保存した時点のデータを閲覧できる。家庭ホームを保存済みの場合はホームの「off-line見る」からも確認・削除できる。オフラインでは編集やサーバーへの更新はできない。

接続できない場合は、保存データの閲覧専用画面へ切り替わる。保存した一覧はホームに近いタイルで表示し、残日数やステータス、件数は保存時点の情報となる。天気や未保存の写真は表示できない。モバイル通信が有効な状態で家庭内サーバーが応答しない場合、切り替えまで約5秒かかることがある。

保存データは端末のブラウザー内に残り、サーバーのログアウトでは消えず、同じ端末を使う人が閲覧できる。端末の画面ロックを利用し、不要な保存データは個別に削除する。ブラウザーやホーム画面のアプリごとに保存領域が分かれる場合があるため、外出時に開くアプリから事前に保存して確認する。ブラウザーデータの消去や容量不足等で保存データが消える場合がある。

HTTPS を使わず起動する場合は、新しい PowerShell を開くか、同じセッションで `Remove-Item Env:HTTPS_CERT_FILE, Env:HTTPS_KEY_FILE` を実行してから起動する。HTTPS はログインの代わりではなく、既存の学生課題や管理画面へのアクセス制限も追加しない。家庭内の信頼できるネットワークで利用する。

## iPhone・iPad・タブレットで利用する

1. PCと端末を同じ自宅Wi-Fiに接続。
2. Windowsのターミナルで ipconfig を実行し、Wi-FiアダプターのIPv4アドレスを確認。
3. PC自身のブラウザで http://192.168.1.10:4004/student/ を試す（IPは実際の値に置き換える）。
4. スマートフォンのSafariなどで同じURLを開く。
5. 通信できない場合、Windowsのネットワークが信頼できるプライベートプロファイルであることを確認する。管理者としてPowerShellを開き、必要な場合に限って次の受信規則を作成する。

```powershell
New-NetFirewallRule -DisplayName "CAP Student LAN 4004" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 4004 -Profile Private -RemoteAddress LocalSubnet
```

利用終了後に規則を削除したい場合：

```powershell
Remove-NetFirewallRule -DisplayName "CAP Student LAN 4004"
```

ルーターでポート転送しないこと。VPN・BTPは不要。ゲストWi-Fiなどで端末間通信が遮断されていないか確認する。PCを停止すると利用できない。ポートが競合する場合は PowerShell で `$env:PORT = "4005"` と指定して起動し、URL・ファイアウォールも合わせる。

## 操作
- **登録**：一覧から「新規登録」→ユーザー・科目・分類ボタン→説明→問題撮影・回答撮影（または画像選択）→プレビュー→登録。ユーザーの初期選択はUserマスタのデフォルト。登録成功後はユーザー・科目・分類・分類2の選択を保持し、説明と写真をクリアする。
- **一覧**：ユーザー・科目・分類・説明部分一致・ステータス・復習回数・登録日・最後復習日で検索。ユーザー初期値はUserマスタのデフォルト。説明は検索のみとし、一覧には登録日・最後復習日から日本時間での経過日数を表示する。日付が空の場合は「—」。復習回数の初期値は空欄で、クリア時は全検索条件を空にする。
- **明細**：表示や前後移動では復習回数を変更しない。赤字のステータスボタン（新規を除く）を押すと編集内容を保存し、復習回数を1加算して次の問題へ進む。保存時に日本時間の当日を最後復習日に設定し、ステータスに応じた記号を履歴に追記する。前へ・次へボタンは一覧の検索結果の順番で移動する。画像タップで拡大可能。
- 回答画像と説明は任意、科目と分類と問題画像は必須。
- 分類IDは科目ごとに重複するため一覧では科目を選んでから分類を選ぶ。

## データと画像

```text
cap_student/
  app/problem-management/webapp/  UI5（画面、コントローラー、ルーティング）
  app/family/                    家庭用ホーム・カレンダー・マスタ画面
  db/student.cds                 CDSテーブル定義
  db/family.cds                  家庭用CDSテーブル定義
  db/data/                       初期マスタCSV
  srv/problem-service.cds        OData V4サービス
  srv/problem-service.js         明細更新・復習回数の加算
  srv/images.js                  画像登録と読み出しAPI
  srv/validation.js              共通バリデーション
  server.js                      CAP起動・UI配信
  uploads/problems/              問題画像（実行時生成）
  uploads/answers/               回答画像（実行時生成）
  db.sqlite                      実行時に生成
  dist/                          UI5ビルド出力
  test/                          バックエンド結合テスト
```

- User、status、course、category、category2、problemLst の6エンティティを定義。分類の主キーは courseID + categoryID。新規問題IDは科目ID＋分類ID＋0＋5桁連番（例：0202000001）で、既存のUUIDも利用できる。
- 画像はサーバーの uploads フォルダに問題ID＋Q（問題）または問題ID＋A（回答）のファイル名で保存し、DBに相対パスのみ保持。従来のファイル名も参照可能。JPEG/PNG各10MB以下。拡張子はファイルシグネチャを判定して設定。DB登録失敗時は画像を削除する補償処理を実装。突然のOS停止などでは孤立ファイルが残る可能性がある。
- 画像登録は POST /api/problems（multipart：courseID、categoryID、commTxt、problem、answer）。画像取得は GET /api/problems/{id}/image/{problem|answer}。
- ODataはマスタ・一覧・明細の取得、および updateProblem アクションを提供する。通常の問題サービスではパスや復習回数を任意の更新APIで直接上書きできない。
- 運用中は db.sqlite と uploads をセットで、サーバー停止後にバックアップする。実データをGitへ登録しない。

## 設計判断・制約
- UIはSAPUI5 Freestyleと互換性のあるOpenUI5で実装し、SAPの専用ライブラリやクラウドサービスを要求しない。
- カメラはHTML file inputのcapture属性を用いる。ブラウザやOSによりカメラ起動またはファイル選択が表示される。端末で撮影したHEICなどはJPEG/PNGに変換してから選択する。
- 家庭用ホームにはログインがあるが、学生課題や既存の管理画面には同じアクセス制限がない。HTTPSを利用しても、信頼できる家庭内LANで利用し、インターネット公開しない。
- 復習回数はステータス選択による更新成功時に1加算する。明細表示、ページの再読み込み、前後移動では加算しない。
- ブラウザの戻るボタンや手動URL変更では未保存確認を保証しない。アプリ内の「戻る」「次へ」を利用する。
- DB初期化とAPIテストはLinuxで実行し、Windowsと実際のiPhoneカメラ動作は未確認。

## トラブルシューティング
- 起動時にdb.sqliteがない：初回のみ npm run init-db。
- 画面が404：npm run build:ui が正常終了したか、/student/ の末尾スラッシュを確認。
- SQLiteネイティブ依存のインストールエラー：対応Node.jsバージョンを利用する。必要に応じWindowsのC++ビルド環境・Pythonを準備する。
- 端末から接続できない：IPv4、ポート、ファイアウォール、Wi-Fi端末分離を確認。
- 写真が登録できない：JPEG/PNG・10MB以下、科目と分類を確認。
- APIテスト：npm test（独立した一時SQLite DBと画像フォルダで試験する。実データは使用しない）。

## 検証結果

- CAP 9.9.4 で SQLite の初期化とサービス起動：成功
- Node.js 結合テスト（npm test）：成功。マスタ、画像2枚登録、画像取得、説明フィルタ、復習回数の加算、科目変更、ステータス変更、回答なし、無効な分類と非画像ファイル拒否を確認。
- OpenUI5 1.136.0 のローカルビルド：成功。
- Chromium の390×844画面で、一覧 → 新規登録 → 科目・分類選択 → 問題・回答写真を選択 → 登録 → 一覧 → 明細 → 回答表示 → 更新：成功。
- Windows実機、スマートフォン実機のカメラ、LAN接続、すべてのブラウザでの動作は未確認。上記起動手順で確認してください。


###########################################################
はじめ起動
###########################################################
npm install
npm run build:ui
npm run init-db
cds watch


画面	URL
CAPトップページ	http://localhost:4004/
一覧画面	http://localhost:4004/student/
登録画面	http://localhost:4004/student/#/register
明細画面	http://localhost:4004/student/#/problem/{problemID}
ODataサービス	http://localhost:4004/odata/v4/student/

テーブル管理用プレビュー（PC自身で利用する場合。携帯からは localhost をPCのIPアドレスに変更）：

- ユーザー：http://localhost:4004/$fiori-preview/AdminService/Users
- 問題：http://localhost:4004/$fiori-preview/AdminService/Problems
- 科目：http://localhost:4004/$fiori-preview/AdminService/Courses
- 分類：http://localhost:4004/$fiori-preview/AdminService/Categories
- 分類2：http://localhost:4004/$fiori-preview/AdminService/Categories2
- ステータス：http://localhost:4004/$fiori-preview/AdminService/Statuses

科目・分類・ステータスのリンクは独自のマスタ管理画面を表示し、新規・編集・削除が可能。マスタIDは2桁の数字を指定し、分類には有効な科目が必要。問題は通常の登録画面で画像付きで追加する。問題IDなどのキーは変更不可。画像パスは同じ問題IDに対応する既存ファイルに変更でき、ファイルの移動や旧ファイルの削除は行わない。問題の削除時は対応する問題画像・回答画像も削除する。DB削除後に画像を削除できなかった場合、削除予定をDBに記録し、次回サービス起動時に再試行する。使用中の科目・分類・ステータスは削除できない。登録用の連番テーブルは管理画面には公開しない。問題のFioriプレビューにはインターネット接続が必要。認証がないため信頼できるLANでのみ利用する。


#######################################################
画面	URL
CAPトップページ	http://192.168.0.xxx:4004/
一覧画面	http://192.168.0.xxx:4004/student/
登録画面	http://192.168.0.xxx:4004/student/#/register
明細画面	http://192.168.0.xxx:4004/student/#/problem/{problemID}
ODataサービス	http://192.168.0.xxx:4004/odata/v4/student/

テーブル管理用プレビュー（PC自身で利用する場合。携帯からは 192.168.0.xxx をPCのIPアドレスに変更）：

- ユーザー：http://192.168.0.xxx:4004/$fiori-preview/AdminService/Users
- 問題：http://192.168.0.xxx:4004/$fiori-preview/AdminService/Problems
- 科目：http://192.168.0.xxx:4004/$fiori-preview/AdminService/Courses
- 分類：http://192.168.0.xxx:4004/$fiori-preview/AdminService/Categories
- 分類2：http://192.168.0.xxx:4004/$fiori-preview/AdminService/Categories2
- ステータス：http://192.168.0.xxx:4004/$fiori-preview/AdminService/Statuses
- 家庭用ホームは `http://192.168.0.xxx:4004/family/
- 家庭用マスタ管理は `http://192.168.0.xxx:4004/family/master.html
