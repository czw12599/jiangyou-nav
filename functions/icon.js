// 图标抓取（仿 Sun-Panel 逻辑）：服务端下载目标站首页源码，解析 <link rel="icon"> 声明的图标；
// 找不到声明再猜 /favicon.ico、/apple-touch-icon.png；抓到后把图片直接返回给页面。
// 本接口在 _middleware.js 的 Basic Auth 之后，只有登录后可用。
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const MAX_ICON_BYTES = 1024 * 1024;

async function fetchWithTimeout(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 6000);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept': 'text/html,image/*,*/*' },
      signal: ctl.signal,
      redirect: 'follow'
    });
  } finally {
    clearTimeout(t);
  }
}

function iconCandidates(html, pageUrl) {
  const out = [];
  const linkRe = /<link\b[^>]*>/gi;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const tag = m[0];
    const rel = (tag.match(/rel\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
    if (!/icon/i.test(rel)) continue;
    const href = (tag.match(/href\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (!href || href.indexOf('data:') === 0) continue;
    try {
      const abs = new URL(href, pageUrl).toString();
      if (out.indexOf(abs) === -1) out.push(abs);
    } catch (e) {}
  }
  return out;
}

async function tryIcon(url) {
  try {
    const r = await fetchWithTimeout(url, 6000);
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') || '';
    const len = parseInt(r.headers.get('content-length') || '0', 10);
    if (len && len > MAX_ICON_BYTES) return null;
    if (ct && !/image|octet-stream/i.test(ct)) return null;
    const buf = await r.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > MAX_ICON_BYTES) return null;
    return { buf: buf, ct: ct || 'image/x-icon' };
  } catch (e) {
    return null;
  }
}

export async function onRequest(context) {
  const reqUrl = new URL(context.request.url);
  const target = reqUrl.searchParams.get('url');
  if (!target) return new Response('missing url', { status: 400 });
  let page;
  try {
    page = new URL(target);
  } catch (e) {
    return new Response('bad url', { status: 400 });
  }
  if (!/^https?:$/.test(page.protocol)) return new Response('bad protocol', { status: 400 });

  const candidates = [];
  try {
    const r = await fetchWithTimeout(page.toString(), 6000);
    if (r.ok) {
      const html = await r.text();
      const found = iconCandidates(html.slice(0, 200000), r.url || page.toString());
      for (const u of found) candidates.push(u);
    }
  } catch (e) {}
  const fallbacks = [page.origin + '/favicon.ico', page.origin + '/apple-touch-icon.png'];
  for (const u of fallbacks) {
    if (candidates.indexOf(u) === -1) candidates.push(u);
  }

  for (const u of candidates) {
    const icon = await tryIcon(u);
    if (icon) {
      return new Response(icon.buf, {
        headers: { 'Content-Type': icon.ct, 'Cache-Control': 'public, max-age=604800' }
      });
    }
  }
  return new Response('icon not found', { status: 404 });
}
