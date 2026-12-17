# 拾日帳本｜Shiri Ledger

這個公開儲存庫保存拾日帳本 PWA 的完整 Git 專案備份，並透過 GitHub Actions 發布網站。

## 專案備份

目前完整原始碼與 Git 歷史（含 `main` 分支及 `v1.0.0` 標籤）保存在：

`source/shiri-ledger-v1.0.0.bundle.b64`

還原到本機：

```bash
base64 -d source/shiri-ledger-v1.0.0.bundle.b64 > shiri-ledger.bundle
git clone shiri-ledger.bundle shiri-ledger
cd shiri-ledger
git checkout main
```

bundle 內含原始碼、部署工作流程與完整版本歷史。公開 repository 不應放入個人帳本 JSON/CSV 備份。

## 網站部署

工作流程位於 `.github/workflows/deploy-pages.yml`。推送至 `main` 後會從 Git bundle 還原網站檔案，再使用 GitHub Pages 發布。

首次設定請到 **Settings → Pages → Build and deployment → Source**，選擇 **GitHub Actions**。

預期網址：
https://iamaly88-source.github.io/shiri-ledger/

只有 GitHub Pages 設定完成且 Actions 部署成功後，網站才算正式上線。

## 隱私與資料

收支紀錄與存款目標保存在瀏覽器 localStorage，不會上傳 GitHub。不同瀏覽器、裝置或網站網址的資料彼此獨立。更換網站網址前，請先從舊帳本匯出 JSON，再於新網址匯入。
