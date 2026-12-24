// 官方營地名冊的純邏輯（不碰畫面，方便測試）。資料檔由 tools/build-roster.mjs 產生。

const norm = (s) => String(s || '').trim().toLowerCase().replace(/臺/g, '台');

// 這幾個是訂位平台，加入名單時放進「訂位頁」，其他網址放「官網或粉專」
const BOOKING_HOSTS = /(^|\.)(icamping\.app|easycamp\.com\.tw|camptrip\.com\.tw)$/;
export function isBooking(url) {
  try { return BOOKING_HOSTS.test(new URL(url).hostname); } catch { return false; }
}

// 有座標就直接指到座標；官方地址常寫得不完整，用文字搜尋容易跑錯地方
export function rosterMapUrl(c) {
  const query = c.pos ? c.pos.join(',') : [c.name, c.address || c.county + c.town].join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

// 用店名搜尋才會開到有星等、評論和照片的店家頁；座標只會開出一個圖釘
export function reviewsUrl(name, place) {
  const query = [String(name).replace(/（[^（）]*[縣市]）$/, ''), place].filter(Boolean).join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

// 海拔分段：含下限、不含上限。名冊的海拔是用座標查地形估出來的，沒有座標的營地不會出現在分段裡
export const ALTITUDES = [
  ['0-300', '300 公尺以下'], ['300-500', '300–500 公尺'], ['500-800', '500–800 公尺'], ['800-1000', '800–1,000 公尺'], ['1000-9999', '1,000 公尺以上'],
];

// 關鍵字用空白隔開，每一個都要符合。合法的排前面，再依縣市（由北到南）、名稱排序
export function searchRoster(camps, { query = '', county = 'all', altitude = 'all', legalOnly = false }, countyOrder) {
  const [low, high] = altitude === 'all' ? [] : altitude.split('-').map(Number);
  const words = norm(query).split(/\s+/).filter(Boolean);
  const rank = new Map(countyOrder.map((x, i) => [x, i]));
  return camps.filter((c) => {
    if (county !== 'all' && c.county !== county) return false;
    if (legalOnly && !c.legal) return false;
    if (altitude !== 'all' && !(c.alt >= low && c.alt < high)) return false;
    if (!words.length) return true;
    const text = norm([c.name, c.county, c.town, c.address].join(' '));
    return words.every((w) => text.includes(w));
  }).sort((a, b) => Number(b.legal) - Number(a.legal)
    || rank.get(a.county) - rank.get(b.county)
    || a.name.localeCompare(b.name, 'zh-Hant'));
}

const altName = (c) => `${c.name}（${c.county}）`;

// 口袋名單裡是不是已經有這一筆。同名但不同縣市的不算
export function findListed(list, c) {
  return list.find((x) => (norm(x.name) === norm(c.name) && (!x.county || x.county === c.county))
    || norm(x.name) === norm(altName(c))) || null;
}

// 轉成 createCampsite 要的欄位
export function toCampsite(c, list, updated) {
  const [phone = '', ...morePhones] = c.phones || [];
  const taken = list.some((x) => norm(x.name) === norm(c.name)); // 別的縣市已經有同名營地
  const booking = c.url && isBooking(c.url);
  return {
    name: taken ? altName(c) : c.name,
    county: c.county,
    address: c.address || c.county + c.town,
    phone, // 詳情頁會做成撥號連結，只能放一支；其他支寫進備註
    altitude: c.alt ?? '', visit: 'want', rating: 0, tentFit: '', pitchSize: '', capacity: '',
    mapUrl: c.pos ? rosterMapUrl(c) : '',
    bookingUrl: booking ? c.url : '',
    website: c.url && !booking ? c.url : '',
    note: [
      `觀光署名冊（${updated}）：${c.legal ? '符合' : '違反'}相關法規`,
      c.alt != null ? '海拔由地形資料估算' : '',
      morePhones.length ? `其他電話：${morePhones.join('、')}` : '',
    ].filter(Boolean).join('\n'),
  };
}
