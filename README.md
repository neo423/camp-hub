# 一起露營趣

8 組人共用帳篷的預約、交接與營地名單。可以從手機或電腦的瀏覽器加到主畫面使用。

這個儲存庫只放網站檔案，更新 `main` 分支後由 Cloudflare Pages 自動發佈，不需要建置。

網站的資料連線走 `functions/api.js`。在 Cloudflare Pages 建立專案時，要先設定加密變數 `BACKEND_URL`，否則讀不到資料。

營地名冊資料來源：交通部觀光署「[全台露營場資料](https://data.gov.tw/dataset/132066)」，依政府資料開放授權條款使用。

3D 台灣地圖與營地海拔：地形來自 [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)，縣市界線來自 [taiwan-atlas](https://github.com/dkaoster/taiwan-atlas)（內政部資料，MIT 授權）。完整授權見 `vendor/LICENSES.txt`。
