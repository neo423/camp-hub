// 上線設定。
// apiUrl 留空 = 示範模式（資料只存在各自的瀏覽器）。
// '/api' 會交給 functions/api.js 轉送；真正的後端網址只放在 Cloudflare 的加密變數 BACKEND_URL，不要寫進這裡。
window.TENT_CONFIG = {
  apiUrl: '/api',
};
