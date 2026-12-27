// 가시광선 홈페이지 — 행사 데이터(JSON)에서 페이지를 만드는 공용 생성기
// 관리자 페이지(브라우저)와 로컬 점검 스크립트(node)가 같이 쓴다.

export const SITE = 'https://www.visibleray.co.kr/';
export const CSS_VER = '3';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const cells = line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());

// 간단 서식 → HTML.  빈 줄 = 문단 구분, "> " 인용, "- " 목록, "| a | b |" 표(첫 줄 머리글, '합계'로 시작하는 줄은 합계 줄)
export function md(src) {
  const out = [];
  for (const block of String(src || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines.every(l => l.startsWith('|'))) { out.push(table(lines.map(cells))); continue; }
    if (lines.every(l => /^[-•]\s+/.test(l))) {
      out.push('<ul>' + lines.map(l => '<li>' + inl(l.replace(/^[-•]\s+/, '')).replace(/^(<b>.*?<\/b>)\s+/, '$1') + '</li>').join('') + '</ul>');
      continue;
    }
    if (lines.every(l => l.startsWith('>'))) { out.push('<p class="q">' + lines.map(l => inl(l.replace(/^>\s*/, ''))).join('<br>') + '</p>'); continue; }
    out.push('<p>' + lines.map(inl).join('<br>') + '</p>');
  }
  return out.join('');
}

function table(rows) {
  const head = rows[0], n = head.length;
  const body = rows.slice(1).filter(r => !/^합계/.test(r[0] || ''));
  const foot = rows.slice(1).filter(r => /^합계/.test(r[0] || ''));
  const num = head.map((_, c) => c > 0 && body.length > 0 && body.every(r => /^(약 )?\d/.test(r[c] || '')));
  const th = head.map((h, c) => `<th${num[c] ? ' style="text-align:right"' : ''}>${inl(h)}</th>`).join('');
  const tr = r => '<tr>' + Array.from({ length: n }, (_, c) => `<td${num[c] ? ' class="n"' : ''}>${inl(r[c] || '')}</td>`).join('') + '</tr>';
  const ft = r => {
    let span = 1; while (span < n && !(r[span] || '').trim()) span++;
    let h = `<td${span > 1 ? ` colspan="${span}"` : ''}>${inl(r[0])}</td>`;
    for (let c = span; c < n; c++) h += `<td${num[c] ? ' class="n"' : ''}>${inl(r[c] || '')}</td>`;
    return '<tr>' + h + '</tr>';
  };
  return `<table><thead><tr>${th}</tr></thead><tbody>${body.map(tr).join('')}</tbody>${foot.length ? '<tfoot>' + foot.map(ft).join('') + '</tfoot>' : ''}</table>`;
}

export const plainOf = ev => ev.plain || [ev.title, ev.sub].filter(Boolean).join(' ');
const titleHtml = ev => esc(ev.title) + (ev.sub ? ` <span class="l">${esc(ev.sub)}</span>` : '');
export const visible = events => events.filter(e => !e.hidden);

// 상세 페이지 한 장.  o.root: 사이트 루트까지의 경로, o.img: 사진 키 → 주소
export function renderDetail(ev, o = {}) {
  const root = o.root ?? '../../';
  const img = o.img || (k => root + 'e/' + k);
  const up = o.up ?? '../';
  const plain = plainOf(ev);
  const gallery = ev.gallery || [];
  const gal = gallery.map(([k, w, h], i) => `<button type="button" data-lb="${esc(img(k))}" aria-label="사진 크게 보기"><img src="${esc(img(k))}" width="${w}" height="${h}" alt="${esc(plain)} 현장 사진 ${i + 1}" loading="lazy"></button>`).join('');
  const nums = (ev.nums || []).filter(n => n && n[0]).map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('');
  const facts = (ev.facts || []).filter(f => f && f[0] && f[1]);
  const dl = facts.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('');
  const pics = s => (s.pics || []).filter(p => p && p[0]).length
    ? `<div class="pics${s.po ? ' po' : ''}${s.po && s.pics.filter(p => p && p[0]).length === 1 ? ' one' : ''}">` + s.pics.filter(p => p && p[0]).map(([k, a]) => `<img src="${esc(img(k))}" alt="${esc(a || '')}" data-lb="${esc(img(k))}" loading="lazy">`).join('') + '</div>' : '';
  const secs = (ev.secs || []).filter(s => s.title || s.body).map(s => `<section class="sec"><h2>${s.tag ? `<small>${esc(s.tag)}</small>` : ''}${esc(s.title)}</h2><div class="b">${md(s.body)}${pics(s)}</div></section>`).join('\n ');
  const vid = ev.video ? `<video class="wide" src="${root}${esc(ev.video)}"${ev.videoPoster ? ` poster="${root}${esc(ev.videoPoster)}"` : ''} muted loop playsinline autoplay controls></video>` : '';
  const pn = o.prev && o.next && o.prev.slug !== ev.slug
    ? `<nav class="pn" aria-label="다른 행사"><a href="${up}${o.prev.slug}/"><span>← 이전</span><b>${esc(plainOf(o.prev))}</b></a><a href="${up}${o.next.slug}/"><span>다음 →</span><b>${esc(plainOf(o.next))}</b></a></nav>` : '';
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(plain)} — VISIBLERAY 가시광선</title>
<meta property="og:type" content="website"><meta property="og:title" content="${esc(plain)} — 협동조합 가시광선">
<meta property="og:description" content="${esc(ev.meta)}"><meta property="og:image" content="${SITE}e/${esc(ev.cover || '')}">
<meta property="og:url" content="${SITE}event/${esc(ev.slug)}/"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="${root}event/detail.css?v=${CSS_VER}"></head><body>
<header><a class="logo" href="${root}">VISIBLERAY<span>가시광선</span></a><nav><a href="${up}">← 행사 포트폴리오</a><a class="home hide" href="${root}">회사소개</a></nav></header>
${ev.cover ? `<div class="cover"><img src="${esc(img(ev.cover))}" alt="${esc(plain)} 대표 사진" style="object-position:${esc(ev.pos || 'center')}"></div>` : ''}
<main class="wrap">
 <div class="head"><a class="crumb" href="${up}">행사 · 공연 포트폴리오 / ${esc(o.no || '')}</a><h1>${titleHtml(ev)}</h1><p class="meta">${esc(ev.meta)}</p></div>
 ${nums ? '<div class="nums">' + nums + '</div>' : ''}
 <div class="ov"${dl ? '' : ' style="grid-template-columns:minmax(0,1fr)"'}><div class="lead">${md(ev.lead)}</div>${dl ? `<dl>${dl}</dl>` : ''}</div>
 ${secs}
 ${gallery.length || vid ? `<section class="gal"><h2>현장 기록</h2><p class="cap">사진 ${gallery.length}장 · 누르면 크게 보고 넘겨 볼 수 있습니다</p>${vid}<div class="mason">${gal}</div></section>` : ''}
 ${pn}
</main>
<footer><div class="wrap"><p class="big"><b>Let's visualize</b><br>together.</p>
<div class="contact"><div><span>Website</span><a href="https://www.visibleray.co.kr">www.visibleray.co.kr</a></div><div><span>Office</span>강원특별자치도 춘천시 후석로420번길 7, 6층 619호</div><div><span>Contact</span>협동조합 가시광선<br><a href="tel:01094801644">010-9480-1644</a><br><a href="mailto:visibleray.corp@gmail.com">visibleray.corp@gmail.com</a></div></div>
<p class="fine">© 협동조합 가시광선 VISIBLERAY</p></div></footer>
<dialog id="lb" aria-label="사진 크게 보기"><div class="lb"><img id="lbi" alt=""><button class="x" type="button" aria-label="닫기">×</button><button class="pv" type="button" aria-label="이전 사진">←</button><button class="nx" type="button" aria-label="다음 사진">→</button><span class="ct" id="lbc"></span></div></dialog>
<script src="${root}event/detail.js?v=${CSS_VER}"></script>
</body></html>`;
}

// 목록 화면에 들어가는 프로젝트 한 덩어리 (관리자에서 새로 올린 프로젝트용)
export function renderIndexBlock(ev, no, first) {
  const plain = plainOf(ev), g = k => '../e/' + k;
  const thumbs = (ev.thumbs || []).filter(Boolean).slice(0, 4);
  const side = ev.poster || null;
  const firstPara = String(ev.lead || '').split(/\n\s*\n/).map(s => s.trim()).find(s => s && !/^[>|\-•]/.test(s)) || '';
  const facts = (ev.facts || []).filter(f => f && f[0] && f[1]).slice(0, 3);
  const thCls = thumbs.length === 4 ? 'th4' : thumbs.length === 3 ? 'th4 th3' : 'th4 th2';
  return `    <article class="ev"${first ? ' style="margin-top:56px"' : ''}>
      <div class="eh"><span class="no">${esc(no)}</span><h3><a href="${esc(ev.slug)}/">${titleHtml(ev)}</a></h3><p class="meta">${esc(ev.meta)}</p></div>
      <div class="mos"${side ? '' : ' style="grid-template-columns:minmax(0,1fr)"'}>
        <div class="big"><img class="zoom" src="${esc(g(ev.cover))}" alt="${esc(plain)} 대표 사진" loading="lazy"></div>${side ? `
        <div class="po"><img class="zoom" src="${esc(g(side))}" alt="${esc(plain)} 포스터" loading="lazy"></div>` : ''}
      </div>${thumbs.length >= 2 ? `
      <div class="${thCls}">
${thumbs.map((k, i) => `        <div><img class="zoom" src="${esc(g(k))}" alt="${esc(plain)} 사진 ${i + 1}" loading="lazy"></div>`).join('\n')}
      </div>` : ''}
      <div class="facts"${facts.length ? '' : ' style="grid-template-columns:minmax(0,1fr)"'}>
        <p>${inl(firstPara)}</p>${facts.length ? `
        <dl>${facts.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}
      </div>
      <a class="more" href="${esc(ev.slug)}/">사진 ${(ev.gallery || []).length}장 · 자세히 보기 →</a>
    </article>`;
}

const region = (html, name, inner) => {
  const a = `<!--AUTO-${name}:START-->`, b = `<!--AUTO-${name}:END-->`;
  const i = html.indexOf(a), j = html.indexOf(b);
  if (i < 0 || j < 0) throw new Error(`목록 페이지에서 자동 영역(${name})을 찾지 못했습니다.`);
  return html.slice(0, i + a.length) + '\n' + inner + (inner ? '\n' : '') + html.slice(j);
};

// 목록 화면(event/index.html)의 자동 영역과 사진 장수를 최신 데이터로 맞춘다
export function patchIndex(html, events) {
  const vis = visible(events);
  const autos = vis.filter(e => !e.custom);
  const noOf = e => String(vis.indexOf(e) + 1).padStart(2, '0');
  const blocks = autos.length ? `<section class="band" id="more">
  <div class="wrap">
    <p class="k">More</p>
    <h2>더 많은 <span class="l">프로젝트</span></h2>
${autos.map((e, i) => renderIndexBlock(e, noOf(e), i === 0)).join('\n\n')}
  </div>
</section>` : '';
  html = region(html, 'EVENTS', blocks);
  const rows = [...autos].reverse().map(e => `      <tr><th>${esc(e.year || '')}</th><td>${esc(plainOf(e))}</td><td>${esc(e.client || '—')}</td><td>${esc(e.role || '')}</td></tr>`).join('\n');
  html = region(html, 'LIST', rows);
  for (const e of vis.filter(e => e.custom)) {
    const re = new RegExp(`(<a class="more" href="${e.slug}/">)사진 \\d+장`);
    html = html.replace(re, `$1사진 ${(e.gallery || []).length}장`);
  }
  return html;
}

// 공개 중인 모든 상세 페이지 { 경로: 내용 }
export function renderAll(events) {
  const vis = visible(events), out = {};
  vis.forEach((ev, k) => {
    out[`event/${ev.slug}/index.html`] = renderDetail(ev, {
      no: String(k + 1).padStart(2, '0'),
      prev: vis[(k - 1 + vis.length) % vis.length], next: vis[(k + 1) % vis.length],
    });
  });
  return out;
}
