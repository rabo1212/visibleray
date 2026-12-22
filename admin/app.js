// 가시광선 홈페이지 관리자 — 폴더 올리기 → AI 초안 → 사람이 수정 → 업로드(깃허브 커밋)
import * as G from './gen.js';

const OWNER = 'rabo1212', REPO = 'visibleray', BRANCH = 'main';
const AI_MODEL = 'claude-sonnet-5-6';
const MAX_IMAGES = 150, AI_IMAGES = 90, FULL_PX = 1800, THUMB_PX = 448;
const ROOT = new URL('../', location.href).href;          // 사이트 루트
const $ = s => document.querySelector(s);
const app = $('#app'), layer = $('#layer');
const esc = G.esc;
const store = { get(k) { try { return localStorage.getItem(k) } catch { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch { } }, del(k) { try { localStorage.removeItem(k) } catch { } } };

const S = { auth: null, events: [], cur: null, intake: null, dirty: false };

/* ───────── 공통 ───────── */
let toastT;
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', err ? 9000 : 3500); }
const b64 = { enc: s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), dec: s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))) };
const blobB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
const clone = o => JSON.parse(JSON.stringify(o));
const natural = (a, b) => a.localeCompare(b, 'ko', { numeric: true });
window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });

/* ───────── 깃허브 ───────── */
async function gh(path, opt = {}) {
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${path}`, {
    method: opt.method || 'GET',
    headers: { Authorization: 'Bearer ' + S.auth.g, Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opt.body ? JSON.stringify(opt.body) : undefined, cache: 'no-store',
  });
  if (!r.ok) { let m = ''; try { m = (await r.json()).message } catch { } const e = new Error(`깃허브 오류 ${r.status}${m ? ' — ' + m : ''}`); e.status = r.status; throw e; }
  return opt.raw ? r.text() : r.json();
}
const ghFile = p => gh(`/contents/${p}?ref=${BRANCH}`, { raw: true });

async function loadAll() {
  const order = JSON.parse(await ghFile('data/events/order.json'));
  S.events = await Promise.all(order.map(async s => JSON.parse(await ghFile(`data/events/${s}.json`))));
}

async function commit(message, files, onStep) {
  // files: [{path, text} | {path, blob} | {path, del:true}]
  const blobs = files.filter(f => f.blob); let done = 0;
  const queue = [...blobs];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) { const f = queue.shift(); f.sha = (await gh('/git/blobs', { method: 'POST', body: { content: await blobB64(f.blob), encoding: 'base64' } })).sha; onStep?.(`사진 올리는 중 ${++done} / ${blobs.length}`, done / (blobs.length + 2)); }
  }));
  onStep?.('홈페이지에 반영하는 중', (blobs.length + 1) / (blobs.length + 2));
  const tree = files.map(f => f.del ? { path: f.path, mode: '100644', type: 'blob', sha: null } : f.blob ? { path: f.path, mode: '100644', type: 'blob', sha: f.sha } : { path: f.path, mode: '100644', type: 'blob', content: f.text });
  for (let attempt = 0; ; attempt++) {
    const head = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha;
    const base = (await gh(`/git/commits/${head}`)).tree.sha;
    const t = await gh('/git/trees', { method: 'POST', body: { base_tree: base, tree } });
    const c = await gh('/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [head] } });
    try { await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: c.sha } }); return c.sha; }
    catch (e) { if (attempt >= 2 || e.status !== 422) throw e; }
  }
}

/* ───────── 로그인 ───────── */
function parseCode(code) { const m = String(code).trim().match(/^VR1\.([\w-]+)$/); if (!m) return null; try { const o = JSON.parse(b64.dec(m[1])); return o.g ? o : null } catch { return null } }

function viewLogin(msg) {
  $('#logout').hidden = true; $('#who').textContent = '';
  app.innerHTML = `<div class="wrap"><div class="center">
  <h1>홈페이지 관리</h1><p class="sub">받은 접속 코드를 붙여 넣으세요. 한 번 넣으면 이 브라우저에 기억됩니다.</p>
  <div class="card"><label class="f"><span>접속 코드</span><input type="password" id="code" autocomplete="off" placeholder="VR1.…"></label>
  <button class="btn pri" id="enter">들어가기</button>${msg ? `<p class="hint">${esc(msg)}</p>` : ''}</div>
  <div class="card"><details><summary>접속 코드 만들기 (관리자용)</summary>
  <p class="hint">팀원마다 코드를 하나씩 만들어 전달합니다. 깃허브 토큰은 이 저장소의 Contents 권한(읽기·쓰기)만 준 것을 쓰세요.</p>
  <label class="f" style="margin-top:12px"><span>이름</span><input type="text" id="mkn" placeholder="예: 예지"></label>
  <label class="f"><span>깃허브 토큰</span><input type="password" id="mkg" autocomplete="off" placeholder="github_pat_…"></label>
  <label class="f"><span>Claude API 키 <small>없으면 자동 작성 없이 직접 입력만 됩니다</small></span><input type="password" id="mka" autocomplete="off" placeholder="sk-ant-…"></label>
  <button class="btn" id="mk">코드 만들기</button><div id="mkout"></div></details></div></div></div>`;
  $('#enter').onclick = () => login($('#code').value);
  $('#code').onkeydown = e => { if (e.key === 'Enter') login($('#code').value) };
  $('#mk').onclick = () => {
    const n = $('#mkn').value.trim(), g = $('#mkg').value.trim(), a = $('#mka').value.trim();
    if (!n || !g) return toast('이름과 깃허브 토큰을 넣어 주세요.', true);
    const code = 'VR1.' + b64.enc(JSON.stringify({ n, g, ...(a ? { a } : {}) }));
    $('#mkout').innerHTML = `<div class="mono" id="mkcode">${esc(code)}</div><button class="btn sm" id="cp">복사</button><p class="hint">이 코드는 비밀번호와 같습니다. 본인에게만 직접 전달하세요.</p>`;
    $('#cp').onclick = () => navigator.clipboard.writeText(code).then(() => toast('복사했습니다.'));
  };
}

async function login(code, silent) {
  const a = parseCode(code);
  if (!a) return silent ? viewLogin() : toast('접속 코드 형식이 맞지 않습니다.', true);
  S.auth = a;
  try {
    const repo = await gh('');
    if (repo.permissions && repo.permissions.push === false) throw new Error('이 코드에는 홈페이지를 고칠 권한이 없습니다.');
    await loadAll();
  } catch (e) { S.auth = null; store.del('vr_admin'); return viewLogin(e.status === 401 ? '코드가 만료됐거나 맞지 않습니다. 관리자에게 새 코드를 받아 주세요.' : e.message); }
  store.set('vr_admin', code.trim());
  $('#who').textContent = a.n || ''; $('#logout').hidden = false;
  viewList();
}
$('#logout').onclick = () => { if (S.dirty && !confirm('저장하지 않은 내용이 있습니다. 나갈까요?')) return; store.del('vr_admin'); S.auth = null; S.dirty = false; viewLogin(); };

/* ───────── 목록 ───────── */
function viewList() {
  S.cur = null; S.intake = null; S.dirty = false; layer.innerHTML = '';
  app.innerHTML = `<div class="wrap">
  <h1>행사 · 공연 포트폴리오</h1><p class="sub">새 프로젝트는 폴더째 올리면 사진 분류와 글 초안이 자동으로 만들어집니다. 확인하고 고친 뒤 업로드를 누르면 홈페이지에 반영됩니다.</p>
  <div class="drop" id="drop"><b>새 프로젝트 — 폴더를 여기에 끌어다 놓으세요</b>사진, 포스터, 결과보고서(hwpx · docx · pdf)가 섞여 있어도 됩니다.
   <div class="row"><label class="btn pri">폴더 선택<input type="file" id="pickdir" webkitdirectory multiple hidden></label><label class="btn">파일 여러 개 선택<input type="file" id="pickfiles" multiple hidden></label><button class="btn ghost" id="blank">빈 양식으로 시작</button></div></div>
  <h2>올라가 있는 프로젝트</h2>
  <div class="list">${S.events.map((e, i) => `<div class="item"><div class="th">${e.cover ? `<img src="${ROOT}e/${esc(e.cover)}" alt="" loading="lazy">` : ''}</div>
   <div><b>${esc(G.plainOf(e))}</b>${e.hidden ? '<span class="tag">내림</span>' : ''}<div class="m">${esc(e.meta || '')}</div><div class="m">사진 ${(e.gallery || []).length}장</div></div>
   <div class="go"><button class="btn sm" data-edit="${i}">수정</button> <a class="btn sm ghost" href="${ROOT}event/${esc(e.slug)}/" target="_blank" rel="noopener">보기</a></div></div>`).join('')}</div></div>`;
  const drop = $('#drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over') };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = async e => { e.preventDefault(); drop.classList.remove('over'); startIntake(await filesFromDrop(e.dataTransfer)); };
  $('#pickdir').onchange = e => startIntake([...e.target.files].map(f => ({ file: f, path: f.webkitRelativePath || f.name })));
  $('#pickfiles').onchange = e => startIntake([...e.target.files].map(f => ({ file: f, path: f.name })));
  $('#blank').onclick = () => openEditor(blankEvent(), []);
  app.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openExisting(S.events[+b.dataset.edit]));
}

async function filesFromDrop(dt) {
  const out = [], entries = [...dt.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...dt.files].map(f => ({ file: f, path: f.name }));
  const walk = async (en, pre) => {
    if (en.isFile) { const f = await new Promise((res, rej) => en.file(res, rej)); out.push({ file: f, path: pre + en.name }); }
    else if (en.isDirectory) { const rd = en.createReader(); for (; ;) { const batch = await new Promise((res, rej) => rd.readEntries(res, rej)); if (!batch.length) break; for (const c of batch) await walk(c, pre + en.name + '/'); } }
  };
  for (const en of entries) await walk(en, '');
  return out;
}

/* ───────── 폴더 읽기 ───────── */
const IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i, DOC_EXT = /\.(hwpx|docx|pdf|txt|md|csv)$/i;

async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const draw = (max, q) => new Promise(res => {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
    c.toBlob(b => res({ blob: b, w, h }), 'image/jpeg', q);
  });
  const full = await draw(FULL_PX, .84), th = await draw(THUMB_PX, .7); bmp.close?.();
  return { blob: full.blob, w: full.w, h: full.h, thumb: await blobB64(th.blob) };
}

async function docText(file, name) {
  const xml2txt = (x, pEnd) => x.replace(pEnd, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\n{3,}/g, '\n\n').trim();
  if (/\.(txt|md|csv)$/i.test(name)) return (await file.text()).slice(0, 60000);
  const zip = await JSZip.loadAsync(file);
  if (/\.hwpx$/i.test(name)) {
    const names = Object.keys(zip.files).filter(n => /^Contents\/section\d+\.xml$/i.test(n)).sort(natural);
    let t = ''; for (const n of names) t += xml2txt(await zip.files[n].async('string'), /<\/hp:p>/g) + '\n\n';
    return t.slice(0, 60000);
  }
  const doc = zip.files['word/document.xml']; if (!doc) throw new Error('본문 없음');
  return xml2txt(await doc.async('string'), /<\/w:p>/g).slice(0, 60000);
}

async function startIntake(list) {
  list = list.filter(x => !/(^|\/)(\.|~\$|Thumbs\.db$|desktop\.ini$)/i.test(x.path)).sort((a, b) => natural(a.path, b.path));
  if (!list.length) return toast('읽을 파일이 없습니다.', true);
  const folder = list[0].path.includes('/') ? list[0].path.split('/')[0] : '';
  const it = S.intake = { folder, imgs: [], docs: [], skipped: [] };
  app.innerHTML = `<div class="wrap"><h1>폴더 읽는 중</h1><p class="sub" id="st">파일 ${list.length}개</p><div class="prog"><i id="pg"></i></div></div>`;
  let n = 0;
  for (const { file, path } of list) {
    $('#st').textContent = `${++n} / ${list.length} — ${path}`; $('#pg').style.width = (n / list.length * 100) + '%';
    const name = path.split('/').pop();
    try {
      if (IMG_EXT.test(name)) {
        if (it.imgs.length >= MAX_IMAGES) { it.skipped.push([path, `사진은 한 번에 ${MAX_IMAGES}장까지`]); continue; }
        const r = await shrink(file); it.imgs.push({ name: path, ...r, url: URL.createObjectURL(r.blob) });
      } else if (/\.pdf$/i.test(name)) {
        if (file.size > 10 * 1048576 || it.docs.filter(d => d.pdf).length >= 3) it.skipped.push([path, 'PDF는 10MB 이하 3개까지 읽습니다']);
        else it.docs.push({ name: path, pdf: await blobB64(file) });
      } else if (DOC_EXT.test(name)) it.docs.push({ name: path, text: await docText(file, name) });
      else if (/\.hwp$/i.test(name)) it.skipped.push([path, '한글 파일은 hwpx 또는 PDF로 저장해 올려 주세요']);
      else if (/\.(mp4|mov|avi|mkv|webm)$/i.test(name)) it.skipped.push([path, '영상은 아직 올릴 수 없습니다']);
      else it.skipped.push([path, '지원하지 않는 형식']);
    } catch (e) { it.skipped.push([path, '열 수 없는 파일']); }
    if (S.intake !== it) return;
  }
  viewIntake();
}

function viewIntake() {
  const it = S.intake, hasAI = !!S.auth.a;
  app.innerHTML = `<div class="wrap"><h1>${esc(it.folder || '새 프로젝트')}</h1>
  <p class="sub">사진 ${it.imgs.length}장 · 문서 ${it.docs.length}개${it.skipped.length ? ` · 건너뜀 ${it.skipped.length}개` : ''}</p>
  ${it.docs.length ? `<div class="card"><h2>읽은 문서</h2>${it.docs.map(d => `<div>${esc(d.name)}${d.pdf ? ' <small>(PDF)</small>' : ` <small>(${d.text.length.toLocaleString()}자)</small>`}</div>`).join('')}</div>` : `<p class="note">결과보고서나 기획서가 없으면 날짜·장소·숫자를 자동으로 채울 수 없습니다. 아래 메모에 적어 주시면 반영합니다.</p>`}
  ${it.skipped.length ? `<div class="card"><details><summary>건너뛴 파일 ${it.skipped.length}개</summary>${it.skipped.map(([p, w]) => `<div class="hint">${esc(p)} — ${esc(w)}</div>`).join('')}</details></div>` : ''}
  <div class="card"><label class="f"><span>AI에게 전할 메모 <small>선택 — 행사명, 날짜, 꼭 넣을 내용, 빼야 할 것</small></span><textarea id="memo" placeholder="예: 2027년 5월 3일 공지천 야외무대. 발주처는 춘천문화재단. 리허설 사진은 빼 주세요."></textarea></label>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" id="goai"${hasAI ? '' : ' disabled'}>AI로 초안 만들기</button><button class="btn" id="gomanual">직접 작성</button><button class="btn ghost" id="cancel">취소</button></div>
  ${hasAI ? '<p class="hint">사진과 문서 내용이 Claude API로 전송됩니다. 1분 안팎 걸립니다.</p>' : '<p class="hint">이 접속 코드에는 Claude API 키가 없어 자동 작성을 쓸 수 없습니다.</p>'}
  <div id="aist"></div></div>
  <div class="tiles">${it.imgs.map(im => `<div class="tile"><div class="im"><img src="${im.url}" alt="" loading="lazy"></div></div>`).join('')}</div></div>`;
  $('#cancel').onclick = viewList;
  $('#gomanual').onclick = () => draftManual();
  $('#goai').onclick = async () => {
    const btn = $('#goai'); btn.disabled = true; $('#aist').innerHTML = '<div class="prog"><i style="width:35%"></i></div><p class="hint">AI가 사진을 분류하고 글을 쓰는 중입니다…</p>';
    try { applyDraft(await aiDraft(it, $('#memo').value.trim())); }
    catch (e) { btn.disabled = false; $('#aist').innerHTML = ''; toast('자동 작성 실패: ' + e.message, true); }
  };
}

/* ───────── AI 초안 ───────── */
const TOOL = {
  name: 'save_project', description: '분류와 초안을 저장한다',
  input_schema: {
    type: 'object', required: ['slug', 'title', 'meta', 'lead', 'images', 'cover'],
    properties: {
      slug: { type: 'string', description: '주소용 영문 소문자·숫자·하이픈, 20자 이내. 예: jazz-festa-2027' },
      title: { type: 'string', description: '굵게 보이는 행사명' }, sub: { type: 'string', description: '행사명 옆 가는 글씨 부제(회차·영문명 등). 없으면 빈 문자열' },
      plain: { type: 'string', description: '목록·탭 제목에 쓰는 짧은 이름' },
      meta: { type: 'string', description: '한 줄 정보: 발주처 또는 사업명 · 장소 · 날짜' },
      year: { type: 'string' }, client: { type: 'string', description: '발주처' }, role: { type: 'string', description: '가시광선 역할 한 줄 요약' },
      nums: { type: 'array', maxItems: 4, items: { type: 'object', required: ['value', 'label'], properties: { value: { type: 'string' }, label: { type: 'string' } } } },
      lead: { type: 'string', description: '소개글 2문단. 문단은 빈 줄로 구분' },
      facts: { type: 'array', maxItems: 6, items: { type: 'object', required: ['k', 'v'], properties: { k: { type: 'string', description: '발주, 장소, 기간, 출연, 역할 등 2~4자' }, v: { type: 'string' } } } },
      sections: { type: 'array', maxItems: 5, items: { type: 'object', required: ['tag', 'title', 'body'], properties: { tag: { type: 'string', description: '영문 대문자 한 단어' }, title: { type: 'string' }, body: { type: 'string' }, pics: { type: 'array', maxItems: 3, items: { type: 'integer' }, description: '이 섹션에 붙일 사진 번호 3장' }, poster: { type: 'boolean', description: 'pics가 세로 포스터 묶음이면 true' } } } },
      images: { type: 'array', items: { type: 'object', required: ['i', 'kind'], properties: { i: { type: 'integer' }, kind: { type: 'string', enum: ['photo', 'poster', 'goods', 'design', 'exclude'] }, note: { type: 'string', description: '사진 설명 10자 안팎' } } } },
      cover: { type: 'integer', description: '대표 사진 번호' }, poster: { type: 'integer', description: '대표 포스터 번호. 없으면 -1' },
      thumbs: { type: 'array', maxItems: 4, items: { type: 'integer' }, description: '목록 화면에 쓸 현장 사진 4장(대표 사진 제외, 서로 다른 장면)' },
    },
  },
};

function aiSystem() {
  const ex = S.events.filter(e => ['keycap', 'nonil'].includes(e.slug)).map(e => { const { gallery, custom, cover, pos, thumbs, ...r } = e; return JSON.stringify(r) }).join('\n\n');
  return `당신은 협동조합 가시광선(전시·행사 기획, 디자인, 영상 제작 회사)의 홈페이지 포트폴리오 담당자입니다. 팀원이 넘긴 프로젝트 폴더(사진과 문서)를 보고 사진을 분류하고 포트폴리오 초안을 씁니다. 사람이 마지막에 검토합니다.

[사실]
- 문서와 메모에 있는 사실만 씁니다. 날짜·장소·기관명·숫자는 원문 그대로 옮기고, 없으면 그 칸을 비웁니다. 추측해서 채우지 않습니다.
- nums에는 원문에 있는 숫자만 넣습니다. 없으면 빈 배열.
- 계약금액·예산·단가·정산 내역, 개인 연락처·주민번호·계좌 같은 내부 정보와 개인 정보는 어디에도 쓰지 않습니다.

[글]
- "~했습니다" 체의 평서문. 감탄, 과장, 홍보 문구, 수식어 나열을 쓰지 않습니다.
- 가시광선이 무엇을 왜 그렇게 했는지 구체적으로 씁니다. 소개글 2문단, 섹션 2~5개.
- 서식: 문단은 빈 줄로 구분. 목록은 "- **이름** 내용". 표는 "| 칸 | 칸 |" 줄로 쓰고 첫 줄이 머리글.

[사진 분류]
- photo: 현장 사진 / poster: 완성된 포스터·키비주얼 / goods: 굿즈·제작물을 찍은 실물 사진
- design: 흰 바탕 평면 시안, 목업, 도면, 배너·사인물 원고 이미지 / exclude: 거의 같은 컷의 중복, 흔들린 사진, 화면 캡처, 문서 스캔, 내부용
- 모든 사진 번호를 빠짐없이 분류합니다.
- 대표 사진(cover)은 행사 분위기와 규모가 보이는 가로 현장 사진. 특정 개인의 얼굴이 크게 나온 사진과 어린이 클로즈업은 피합니다.
- 섹션 pics는 그 섹션 내용에 맞는 서로 다른 사진 3장.

[작성 예시 — 기존 프로젝트]
${ex}`;
}

async function claude(body) {
  const call = model => fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': S.auth.a, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'content-type': 'application/json' }, body: JSON.stringify({ ...body, model }) });
  let model = store.get('vr_model') || AI_MODEL, r = await call(model);
  if (r.status === 404) {   // 모델 이름이 바뀐 경우 최신 Sonnet을 찾아 다시 시도
    const ms = await (await fetch('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': S.auth.a, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } })).json();
    const alt = (ms.data || []).map(m => m.id).find(id => /sonnet/.test(id)) || (ms.data || [])[0]?.id;
    if (alt && alt !== model) { model = alt; store.set('vr_model', alt); r = await call(alt); }
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `Claude API 오류 ${r.status}`);
  return j;
}

async function aiDraft(it, memo) {
  const pick = it.imgs.length <= AI_IMAGES ? it.imgs.map((_, i) => i) : Array.from({ length: AI_IMAGES }, (_, k) => Math.round(k * (it.imgs.length - 1) / (AI_IMAGES - 1)));
  const content = [{ type: 'text', text: `폴더 이름: ${it.folder || '(없음)'}\n사진 ${pick.length}장과 문서 ${it.docs.length}개입니다.${memo ? `\n\n[팀원 메모]\n${memo}` : ''}` }];
  for (const d of it.docs) content.push(d.pdf ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: d.pdf }, title: d.name } : { type: 'text', text: `[문서] ${d.name}\n${d.text}` });
  for (const i of pick) content.push({ type: 'text', text: `[사진 ${i}] ${it.imgs[i].name}` }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: it.imgs[i].thumb } });
  content.push({ type: 'text', text: 'save_project 도구로 결과를 저장하세요.' });
  const res = await claude({ max_tokens: 8000, system: aiSystem(), tools: [TOOL], tool_choice: { type: 'tool', name: 'save_project' }, messages: [{ role: 'user', content }] });
  const use = (res.content || []).find(c => c.type === 'tool_use');
  if (!use) throw new Error('AI가 결과를 돌려주지 않았습니다. 다시 시도해 주세요.');
  return use.input;
}

const KIND = { poster: '포스터', goods: '굿즈·제작물', design: '시안', exclude: '제외 추천' };
const uniqueSlug = s => { s = String(s || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'project'; let u = s, n = 2; while (S.events.some(e => e.slug === u)) u = `${s}-${n++}`; return u; };
const blankEvent = () => ({ slug: uniqueSlug('project-' + new Date().getFullYear()), title: '', sub: '', plain: '', meta: '', year: String(new Date().getFullYear()), client: '', role: '', cover: '', pos: 'center', nums: [['', ''], ['', ''], ['', ''], ['', '']], lead: '', facts: [['발주', ''], ['장소', ''], ['기간', ''], ['역할', '']], secs: [], gallery: [], thumbs: [] });

function intakeImgs(kinds = {}) {
  return S.intake.imgs.map((im, i) => { const k = kinds[i] || {}; return { key: 'new:' + i, url: im.url, blob: im.blob, w: im.w, h: im.h, isNew: true, on: !['design', 'exclude'].includes(k.kind), label: KIND[k.kind] || '', kind: k.kind || 'photo', note: k.note || '' } });
}
function draftManual() { const ev = blankEvent(); ev.title = S.intake.folder || ''; const imgs = intakeImgs(); if (imgs[0]) ev.cover = imgs[0].key; openEditor(ev, imgs, true); }

function applyDraft(d) {
  const N = S.intake.imgs.length, ok = i => Number.isInteger(i) && i >= 0 && i < N, key = i => 'new:' + i;
  const kinds = {}; (d.images || []).forEach(x => { if (ok(x.i)) kinds[x.i] = x });
  const imgs = intakeImgs(kinds), note = i => kinds[i]?.note || '';
  const ev = blankEvent();
  Object.assign(ev, { slug: uniqueSlug(d.slug), title: d.title || '', sub: d.sub || '', plain: d.plain || '', meta: d.meta || '', year: d.year || ev.year, client: d.client || '', role: d.role || '', lead: d.lead || '' });
  ev.nums = Array.from({ length: 4 }, (_, i) => d.nums?.[i] ? [d.nums[i].value, d.nums[i].label] : ['', '']);
  if (d.facts?.length) ev.facts = d.facts.map(f => [f.k, f.v]);
  ev.secs = (d.sections || []).map(s => ({ tag: s.tag || '', title: s.title || '', body: s.body || '', pics: (s.pics || []).filter(ok).slice(0, 3).map(i => [key(i), note(i)]), ...(s.poster ? { po: true } : {}) }));
  const firstPhoto = imgs.find(m => m.on && m.kind === 'photo') || imgs.find(m => m.on) || imgs[0];
  ev.cover = ok(d.cover) ? key(d.cover) : firstPhoto?.key || '';
  if (ok(d.poster)) ev.poster = key(d.poster);
  ev.thumbs = (d.thumbs || []).filter(ok).map(key).filter(k => k !== ev.cover).slice(0, 4);
  if (ev.thumbs.length < 4) for (const m of imgs) { if (ev.thumbs.length >= 4) break; if (m.on && m.kind === 'photo' && m.key !== ev.cover && !ev.thumbs.includes(m.key)) ev.thumbs.push(m.key); }
  openEditor(ev, imgs, true);
}

/* ───────── 편집 ───────── */
function openExisting(e) {
  const ev = clone(e); ev.nums = Array.from({ length: 4 }, (_, i) => ev.nums?.[i] || ['', '']); ev.thumbs ||= []; ev.secs ||= []; ev.facts ||= [];
  const imgs = (ev.gallery || []).map(([k, w, h]) => ({ key: k, url: ROOT + 'e/' + k, w, h, on: true }));
  const have = new Set(imgs.map(m => m.key));
  [ev.cover, ev.poster, ...ev.thumbs, ...ev.secs.flatMap(s => (s.pics || []).map(p => p[0]))].filter(Boolean).forEach(k => { if (!have.has(k)) { have.add(k); imgs.push({ key: k, url: ROOT + 'e/' + k, on: false, label: '갤러리 밖' }); } });
  openEditor(ev, imgs, false);
}

function openEditor(ev, imgs, isNew = true) { S.cur = { ev, imgs, isNew, seq: imgs.length }; S.dirty = isNew; viewEditor(); scrollTo(0, 0); }
const img = k => S.cur.imgs.find(m => m.key === k);
const urlOf = k => img(k)?.url || (k ? ROOT + 'e/' + k : '');

function viewEditor() {
  const { ev, imgs, isNew } = S.cur, on = imgs.filter(m => m.on).length;
  const f = (label, path, o = {}) => `<label class="f"><span>${label}${o.small ? `<small>${o.small}</small>` : ''}</span>${o.area ? `<textarea data-p="${path}" style="min-height:${o.area}px">${esc(get(path))}</textarea>` : `<input type="text" data-p="${path}" value="${esc(get(path))}"${o.ro ? ' readonly' : ''}${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}>`}</label>`;
  const picBtn = (k, act, cls = '') => `<button type="button" class="pic ${cls}" data-act="${act}">${k ? `<img src="${esc(urlOf(k))}" alt="">` : '사진 선택'}</button>`;
  const posOpts = [['center 25%', '위쪽'], ['center', '가운데'], ['center 75%', '아래쪽']]; if (ev.pos && !posOpts.some(o => o[0] === ev.pos)) posOpts.push([ev.pos, '기존 설정']);
  const y = scrollY;
  app.innerHTML = `<div class="bar"><button class="btn sm ghost" data-act="back">← 목록</button><span class="t">${esc(G.plainOf(ev) || '새 프로젝트')}${isNew ? '<span class="tag">새 프로젝트</span>' : ''}</span><button class="btn sm" data-act="preview">미리보기</button><button class="btn sm pri" data-act="publish">업로드</button></div>
<div class="wrap">
 ${ev.custom ? '<p class="note">이 프로젝트는 목록 화면의 배치를 따로 디자인한 항목입니다. 여기서 고친 내용은 상세 페이지에 반영되고, 목록 화면에는 사진 장수만 바뀝니다.</p>' : ''}
 <div class="card"><h2>기본 정보</h2>
  <div class="g2">${f('행사명', 'title', { small: '굵은 글씨' })}${f('부제', 'sub', { small: '옆에 가는 글씨로 — 회차, 영문명 등' })}</div>
  ${f('한 줄 정보', 'meta', { ph: '발주처 · 장소 · 날짜' })}
  <div class="g2">${f('짧은 이름', 'plain', { small: '목록·탭 제목용. 비우면 행사명+부제' })}${f('주소', 'slug', { small: `www.visibleray.co.kr/event/${esc(ev.slug)}/`, ro: !isNew })}</div>
  <div class="g3">${f('연도', 'year')}${f('발주처', 'client', { small: '실적 표' })}${f('역할 요약', 'role', { small: '실적 표' })}</div></div>

 <div class="card"><h2>대표 이미지</h2><div class="cov">
  <div>${picBtn(ev.cover, 'pick:cover')}<label class="f" style="margin-top:10px"><span>대표 사진에서 보여 줄 위치</span><select data-p="pos">${posOpts.map(([v, l]) => `<option value="${esc(v)}"${ev.pos === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
  ${ev.custom ? '' : `<div>${picBtn(ev.poster, 'pick:poster', 'po')}<p class="hint">목록 화면 옆자리 포스터 (선택) ${ev.poster ? '<button class="btn sm ghost" data-act="clear:poster">없음</button>' : ''}</p></div>`}</div>
  ${ev.custom ? '' : `<p class="hint" style="margin-top:14px">목록 화면 작은 사진 4장</p><div class="g4 slots" style="grid-template-columns:repeat(4,1fr)">${[0, 1, 2, 3].map(i => `<div class="slot">${picBtn(ev.thumbs[i], 'pick:thumbs.' + i)}</div>`).join('')}</div>`}</div>

 <div class="card"><h2>핵심 숫자 <small style="font-weight:400;color:var(--sub)">최대 4개 · 비우면 안 나옵니다</small></h2>
  <div class="nums4">${[0, 1, 2, 3].map(i => `<div><input type="text" data-p="nums.${i}.0" value="${esc(ev.nums[i][0])}" placeholder="491명"><input type="text" data-p="nums.${i}.1" value="${esc(ev.nums[i][1])}" placeholder="누적 참여"></div>`).join('')}</div></div>

 <div class="card"><h2>소개글</h2><textarea data-p="lead" style="min-height:180px">${esc(ev.lead)}</textarea>
  <p class="hint">빈 줄로 문단을 나눕니다. 줄 앞에 <code>&gt; </code>를 붙이면 큰 인용문이 됩니다.</p></div>

 <div class="card"><h2>기본 정보 표</h2><div class="rows">${ev.facts.map((r, i) => `<div class="r"><input type="text" data-p="facts.${i}.0" value="${esc(r[0])}" placeholder="항목"><input type="text" data-p="facts.${i}.1" value="${esc(r[1])}" placeholder="내용"><button class="btn sm ghost" data-act="fact-del:${i}">삭제</button></div>`).join('')}</div>
  <button class="btn sm" data-act="fact-add" style="margin-top:10px">+ 줄 추가</button></div>

 <div class="card"><h2>본문 섹션</h2>
  ${ev.secs.map((s, i) => `<div class="sec"><div class="hd"><input type="text" data-p="secs.${i}.tag" value="${esc(s.tag)}" placeholder="CONCEPT"><input type="text" data-p="secs.${i}.title" value="${esc(s.title)}" placeholder="섹션 제목">
   <div class="tools"><button class="btn sm ghost" data-act="sec-up:${i}"${i ? '' : ' disabled'}>↑</button><button class="btn sm ghost" data-act="sec-down:${i}"${i < ev.secs.length - 1 ? '' : ' disabled'}>↓</button><button class="btn sm ghost" data-act="sec-del:${i}">삭제</button></div></div>
   <textarea data-p="secs.${i}.body">${esc(s.body)}</textarea>
   <div class="slots">${[0, 1, 2].map(j => `<div class="slot">${picBtn(s.pics?.[j]?.[0], `pick:secs.${i}.pics.${j}`, s.po ? 'po' : '')}${s.pics?.[j]?.[0] ? `<input type="text" data-p="secs.${i}.pics.${j}.1" value="${esc(s.pics[j][1] || '')}" placeholder="사진 설명"><button class="btn sm ghost" data-act="clear:secs.${i}.pics.${j}" style="margin-top:6px">빼기</button>` : ''}</div>`).join('')}</div>
   <label style="display:inline-flex;gap:6px;align-items:center;margin-top:10px;font-size:13px"><input type="checkbox" data-p="secs.${i}.po"${s.po ? ' checked' : ''}> 세로 포스터 묶음으로 보여 주기</label></div>`).join('')}
  <button class="btn sm" data-act="sec-add">+ 섹션 추가</button>
  <p class="hint">본문 서식: 빈 줄 = 문단 구분 · <code>- **이름** 내용</code> = 목록 · <code>| 칸 | 칸 |</code> = 표(첫 줄이 머리글, ‘합계’로 시작하는 줄은 합계 줄)</p></div>

 <div class="card"><h2>사진 <small style="font-weight:400;color:var(--sub)">갤러리 ${on}장 / 전체 ${imgs.length}장</small></h2>
  <p class="hint" style="margin:0 0 12px">흐리게 보이는 사진은 갤러리에서 빠진 사진입니다. ★ 대표 · ← → 순서 · 빼기/넣기</p>
  <div class="tiles">${imgs.map((m, i) => `<div class="tile${m.on ? '' : ' off'}${m.key === ev.cover ? ' cover' : ''}"><div class="im"><img src="${esc(m.url)}" alt="" loading="lazy"></div>${m.key === ev.cover ? '<span class="lb">대표</span>' : m.label ? `<span class="lb">${esc(m.label)}</span>` : ''}
   <div class="ac"><button data-act="img-cover:${i}" title="대표 사진으로">★</button><button data-act="img-left:${i}" title="앞으로">←</button><button data-act="img-right:${i}" title="뒤로">→</button><button data-act="img-toggle:${i}">${m.on ? '빼기' : '넣기'}</button></div></div>`).join('')}</div>
  <label class="btn sm" style="margin-top:14px">+ 사진 추가<input type="file" id="addimg" accept="image/*" multiple hidden></label></div>

 ${!isNew && !ev.custom ? `<div class="card"><h2>홈페이지에서 내리기</h2><label style="display:inline-flex;gap:8px;align-items:center"><input type="checkbox" data-p="hidden"${ev.hidden ? ' checked' : ''}> 이 프로젝트를 홈페이지에서 숨깁니다 (업로드를 눌러야 반영)</label></div>` : ''}
</div>`;
  scrollTo(0, y);
  $('#addimg').onchange = e => addImages([...e.target.files]);
}

function get(path) { let o = S.cur.ev; for (const k of path.split('.')) o = o?.[k]; return o ?? ''; }
function set(path, v) {
  const ks = path.split('.'); let o = S.cur.ev;
  ks.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; });
  o[ks.at(-1)] = v; S.dirty = true;
}

app.addEventListener('input', e => {
  const p = e.target.dataset?.p; if (!p || !S.cur) return;
  set(p, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
  if (p.endsWith('.po')) viewEditor();
});
app.addEventListener('change', e => { if (e.target.dataset?.p === 'slug' && S.cur) { const v = e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''); S.cur.ev.slug = v; viewEditor(); } });

app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || !S.cur) return;
  const [act, arg] = b.dataset.act.split(':'), { ev, imgs } = S.cur, i = +arg;
  const swap = (a, x, y) => { [a[x], a[y]] = [a[y], a[x]] };
  if (act === 'back') { if (S.dirty && !confirm('저장하지 않은 내용이 있습니다. 목록으로 돌아갈까요?')) return; return viewList(); }
  if (act === 'preview') return preview();
  if (act === 'publish') return publish();
  if (act === 'pick') return picker(arg);
  S.dirty = true;
  if (act === 'clear') { if (arg === 'poster') delete ev.poster; else { const m = arg.match(/^secs\.(\d+)\.pics\.(\d+)$/); if (m) ev.secs[+m[1]].pics.splice(+m[2], 1); } }
  else if (act === 'fact-add') ev.facts.push(['', '']);
  else if (act === 'fact-del') ev.facts.splice(i, 1);
  else if (act === 'sec-add') ev.secs.push({ tag: '', title: '', body: '', pics: [] });
  else if (act === 'sec-del') { if (!confirm('이 섹션을 지울까요?')) return; ev.secs.splice(i, 1); }
  else if (act === 'sec-up') swap(ev.secs, i, i - 1);
  else if (act === 'sec-down') swap(ev.secs, i, i + 1);
  else if (act === 'img-cover') { ev.cover = imgs[i].key; }
  else if (act === 'img-left') { if (i > 0) swap(imgs, i, i - 1); }
  else if (act === 'img-right') { if (i < imgs.length - 1) swap(imgs, i, i + 1); }
  else if (act === 'img-toggle') { const m = imgs[i]; if (!m.on && !m.w) { const el = b.closest('.tile').querySelector('img'); m.w = el.naturalWidth; m.h = el.naturalHeight; if (!m.w) return toast('사진을 아직 불러오는 중입니다.', true); } m.on = !m.on; }
  viewEditor();
});

function picker(path) {
  const { ev, imgs } = S.cur;
  layer.innerHTML = `<div class="over" id="ov"><div class="modal"><h2>사진 선택</h2><div class="tiles">${imgs.map((m, i) => `<button type="button" data-i="${i}"><img src="${esc(m.url)}" alt="" loading="lazy"></button>`).join('')}</div><p style="margin:14px 0 0"><button class="btn sm" id="pc">닫기</button></p></div></div>`;
  const close = () => layer.innerHTML = '';
  $('#pc').onclick = close; $('#ov').onclick = e => { if (e.target.id === 'ov') close() };
  layer.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
    const m = imgs[+b.dataset.i], sp = path.match(/^secs\.(\d+)\.pics\.(\d+)$/);
    if (sp) { const s = ev.secs[+sp[1]]; s.pics ||= []; const j = Math.min(+sp[2], s.pics.length); s.pics[j] = [m.key, s.pics[j]?.[1] || m.note || '']; }
    else if (path.startsWith('thumbs.')) { const j = Math.min(+path.split('.')[1], ev.thumbs.length); ev.thumbs[j] = m.key; }
    else ev[path] = m.key;
    S.dirty = true; close(); viewEditor();
  });
}

async function addImages(files) {
  let added = 0;
  for (const file of files) { try { const r = await shrink(file); S.cur.imgs.push({ key: 'new:a' + (S.cur.seq++), url: URL.createObjectURL(r.blob), blob: r.blob, w: r.w, h: r.h, isNew: true, on: true }); added++; } catch { toast(file.name + ' — 열 수 없는 사진입니다.', true); } }
  if (added) { S.dirty = true; viewEditor(); toast(`사진 ${added}장을 더했습니다.`); }
}

/* ───────── 미리보기 · 업로드 ───────── */
function resolved(map = k => k) {
  const { ev, imgs } = S.cur, e = clone(ev);
  e.gallery = imgs.filter(m => m.on).map(m => [map(m.key), m.w, m.h]);
  e.nums = e.nums.filter(n => n[0]); e.facts = e.facts.filter(f => f[0] && f[1]);
  e.cover = map(e.cover); if (e.poster) e.poster = map(e.poster); else delete e.poster;
  e.thumbs = (e.thumbs || []).filter(Boolean).map(map); if (e.custom) delete e.thumbs;
  e.secs = e.secs.map(s => ({ ...s, pics: (s.pics || []).filter(p => p && p[0]).map(([k, a]) => [map(k), a || '']) })); e.secs.forEach(s => { if (!s.po) delete s.po });
  if (!e.hidden) delete e.hidden;
  return e;
}

function preview() {
  const html = G.renderDetail(resolved(), { root: ROOT, up: ROOT + 'event/', img: urlOf, no: '미리보기' }).replace('<head>', '<head><base target="_blank">');
  layer.innerHTML = `<div class="pv"><div class="hd"><span>미리보기 — 아직 홈페이지에 올라가지 않았습니다</span><button class="btn sm w" id="pvm">모바일 폭</button><button class="btn sm w pri" id="pvx">닫기</button></div><iframe id="pvf" title="미리보기"></iframe></div>`;
  const fr = $('#pvf'); fr.srcdoc = html;
  $('#pvx').onclick = () => layer.innerHTML = '';
  $('#pvm').onclick = () => { const m = fr.style.maxWidth; fr.style.maxWidth = m ? '' : '390px'; $('#pvm').textContent = m ? '모바일 폭' : '전체 폭'; };
}

async function publish() {
  const { ev, imgs, isNew } = S.cur;
  if (!ev.title.trim()) return toast('행사명을 넣어 주세요.', true);
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(ev.slug)) return toast('주소는 영문 소문자·숫자·하이픈 2자 이상으로 넣어 주세요.', true);
  if (isNew && (S.events.some(e => e.slug === ev.slug) || ['index', 'admin'].includes(ev.slug))) return toast('같은 주소의 프로젝트가 이미 있습니다. 주소를 바꿔 주세요.', true);
  if (!ev.cover) return toast('대표 사진을 골라 주세요.', true);
  if (!confirm(ev.hidden ? '이 프로젝트를 홈페이지에서 내릴까요?' : `“${G.plainOf(ev)}”을(를) 홈페이지에 올릴까요?\n올린 뒤 1~2분 안에 반영됩니다.`)) return;

  layer.innerHTML = `<div class="over"><div class="modal" style="max-width:440px"><h2>업로드 중</h2><div class="prog"><i id="upg"></i></div><p class="hint" id="ups">준비 중</p></div></div>`;
  const step = (t, r) => { $('#ups').textContent = t; if (r != null) $('#upg').style.width = Math.round(r * 100) + '%'; };
  try {
    // 새 사진에 실제 파일 이름을 붙인다 (쓰이는 사진만 올림)
    const used = new Set([ev.cover, ev.poster, ...(ev.thumbs || []), ...ev.secs.flatMap(s => (s.pics || []).map(p => p[0]))].filter(Boolean));
    const stamp = Date.now().toString(36), names = {}; let n = 0;
    const up = imgs.filter(m => m.isNew && (m.on || used.has(m.key)));
    up.forEach(m => names[m.key] = `${ev.slug}/${stamp}${String(++n).padStart(3, '0')}.jpg`);
    const map = k => names[k] || k, out = resolved(map);
    if ([out.cover, out.poster, ...(out.thumbs || [])].some(k => k && k.startsWith('new:'))) throw new Error('선택한 사진을 찾지 못했습니다.');

    step('최신 내용 확인 중', 0);
    await loadAll();                                    // 다른 사람이 그사이 올린 내용을 반영
    const events = S.events.filter(e => e.slug !== out.slug);
    const at = S.events.findIndex(e => e.slug === out.slug);
    events.splice(at < 0 ? events.length : at, 0, out);
    const indexHtml = G.patchIndex(await ghFile('event/index.html'), events);
    const files = [
      ...up.map(m => ({ path: 'e/' + names[m.key], blob: m.blob })),
      { path: `data/events/${out.slug}.json`, text: JSON.stringify(out, null, 1) },
      { path: 'data/events/order.json', text: JSON.stringify(events.map(e => e.slug)) },
      { path: 'event/index.html', text: indexHtml },
      ...Object.entries(G.renderAll(events)).map(([path, text]) => ({ path, text })),
    ];
    if (out.hidden && at >= 0 && !S.events[at].hidden) files.push({ path: `event/${out.slug}/index.html`, del: true });
    const verb = out.hidden ? '내림' : isNew ? '프로젝트 추가' : '수정';
    await commit(`[홈페이지 관리자] ${verb}: ${G.plainOf(out)} (${S.auth.n || '팀원'})`, files, step);

    S.events = events; S.dirty = false;
    up.forEach(m => { m.key = names[m.key]; m.isNew = false; delete m.blob; });
    const url = `${G.SITE}event/${out.slug}/`;
    layer.innerHTML = `<div class="over"><div class="modal" style="max-width:480px"><h2>${out.hidden ? '내렸습니다' : '올렸습니다'}</h2><p>1~2분 뒤 홈페이지에 반영됩니다. 바로 안 보이면 새로고침해 주세요.</p>${out.hidden ? '' : `<p><a href="${url}" target="_blank" rel="noopener">${url}</a></p>`}<p style="margin-top:16px"><button class="btn pri" id="okb">목록으로</button></p></div></div>`;
    $('#okb').onclick = viewList;
  } catch (e) { layer.innerHTML = ''; toast('업로드 실패: ' + e.message, true); }
}

/* ───────── 시작 ───────── */
const saved = store.get('vr_admin');
if (saved) { app.innerHTML = '<div class="wrap"><p class="sub">불러오는 중…</p></div>'; login(saved, true); } else viewLogin();
