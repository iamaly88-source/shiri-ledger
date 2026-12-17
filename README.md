# 拾日帳本｜Shiri Ledger

拾日帳本是一款以手帳風格呈現的個人收支管理 PWA，可在桌面與手機瀏覽器使用。

本公開儲存庫保存原始 Git 專案的版本備份，並透過 GitHub Actions 發布網站。

## 專案備份與還原

完整 Git Bundle（含 `main` 分支、`v1.0.0` 標籤及原始程式）已分段保存於 `source/`。在此資料夾的上一層執行：

```bash
cat source/shiri-ledger-v1.0.0.bundle.part1a \
    source/shiri-ledger-v1.0.0.bundle.part1b \
    source/shiri-ledger-v1.0.0.bundle.part1c \
    source/shiri-ledger-v1.0.0.bundle.part2 \
    source/shiri-ledger-v1.0.0.bundle.part3 \
    source/shiri-ledger-v1.0.0.bundle.part4a \
    source/shiri-ledger-v1.0.0.bundle.part4b \
    source/shiri-ledger-v1.0.0.bundle.part4c \
  | base64 --decode > shiri-ledger.bundle

git bundle verify shiri-ledger.bundle
git clone --branch main shiri-ledger.bundle shiri-ledger
```

部署工作流程會先重組並驗證 Git Bundle，驗證成功後才發布網站。

## 啟用與部署網站

1. 開啟 GitHub repository 的 **Settings → Pages**。
2. 在 **Build and deployment → Source** 選擇 **GitHub Actions**。
3. 儲存後，推送至 `main` 或在 Actions 頁重新執行部署流程。
4. 到 **Actions** 確認「Deploy Shiri Ledger to GitHub Pages」成功。

GitHub Actions 的自動啟用嘗試可能受 GitHub 權限限制；如 Pages 尚未啟用，請先依上述步驟手動選擇來源。

預期網站網址：<https://iamaly88-source.github.io/shiri-ledger/>

只有 Pages 設定完成且部署工作流程成功後，網站才算正式上線。

## 隱私與資料

- 收支紀錄與存款目標保存在使用者目前瀏覽器的 `localStorage`，不會上傳 GitHub。
- 不同裝置、瀏覽器或網站網址的資料彼此獨立。
- 請勿將帳本 JSON／CSV 個人備份放進公開 repository。
- 更換網站網址前，先在舊帳本匯出 JSON，再於新網址匯入。
