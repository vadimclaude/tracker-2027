{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o ?? {}));
const isObj = o => o && typeof o === 'object' && !Array.isArray(o);
function merge(a, b){ const out = isObj(a) ? {...a} : {}; for (const k in b){ out[k] = isObj(b[k]) && isObj(out[k]) ? merge(out[k], b[k]) : clone(b[k]); } return out; }
function setIn(obj, keys, val){ let o = obj; keys.slice(0,-1).forEach(k => { if (!isObj(o[k])) o[k] = {}; o = o[k]; }); o[keys.at(-1)] = val; }
function patchOf(keys, val){ const p = {}; setIn(p, keys, val); return p; }

const MONTHS = ['Січень','Лютий','Березень','Квітень','Травень','Червень','Липень','Серпень','Вересень','Жовтень','Листопад','Грудень'];
const MGEN = ['січня','лютого','березня','квітня','травня','червня','липня','серпня','вересня','жовтня','листопада','грудня'];
const WD = ['нд','пн','вт','ср','чт','пт','сб'];
const WDFULL = ['Неділя','Понеділок','Вівторок','Середа','Четвер','Пʼятниця','Субота'];
const VIEWS = ['cover','month','graphs','notes','review'];
const MIN = 2026*12 + 11, MAX = 2027*12 + 11;   // Dec 2026 … Dec 2027
const DEF_HABITS = [
  {id:'h1', name:'Лягти до 23:00'},
  {id:'h2', name:'Без телефону в ліжку'},
  {id:'h3', name:'10+ сторінок'},
  {id:'h4', name:'Спланувати день'}
];
const X_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 3.8 Q10 10.5 16.4 16.6 M16.2 3.4 Q9.6 10.2 3.6 16.8" fill="none" stroke="#1d2440" stroke-width="2.4" stroke-linecap="round"/></svg>';
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

const now = new Date();
const todayIdx = now.getFullYear()*12 + now.getMonth();
let cur = Math.min(MAX, Math.max(MIN, todayIdx));
let view = 'month';
let selDay = null;

const state = { cover:{}, settings:{}, months:{} };
let assets = null, dict = null;
let storeOk = false;
const ready = {}, exists = {}, pend = {}, timers = {}, busy = {}, dirty = {};
let monthUnsub = null, editHabits = false;

const yOf = i => Math.floor(i/12), mOf = i => i % 12;
const keyOf = i => `${yOf(i)}-${String(mOf(i)+1).padStart(2,'0')}`;
const daysIn = i => new Date(yOf(i), mOf(i)+1, 0).getDate();
const wdOf = (i,d) => new Date(yOf(i), mOf(i), d).getDay();
const isToday = (i,d) => i === todayIdx && d === now.getDate();
const habits = () => (Array.isArray(state.settings.habits) && state.settings.habits.length ? state.settings.habits : DEF_HABITS);
const month = (i = cur) => (state.months[keyOf(i)] ??= {});
const day = d => (month().days?.[d]) || {};
const num = v => (v === '' || v === null || v === undefined || isNaN(+v)) ? null : +v;
const fmt = (n, dig = 1) => n === null ? '–' : (Math.round(n * 10**dig) / 10**dig).toString().replace('.', ',');

/* ---------- saving: one write at a time per document, merged patches */

const STORAGE = 'tracker2027-v1';
let editRevision = 0;
function sameData(a,b){
  const normalize = v => Array.isArray(v) ? v.map(normalize) :
    isObj(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k,normalize(v[k])])) : v;
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}
function say(t){ $('#saved').textContent = t; }
function persist(){
  try { localStorage.setItem(STORAGE, JSON.stringify(state)); say('Збережено на цьому пристрої'); }
  catch { say('Не вдалося зберегти. Перевірте вільне місце та зробіть експорт.'); }
}
function change(kind, keys, val, i = cur){
  editRevision++;
  setIn(kind === 'cover' ? state.cover : kind === 'settings' ? state.settings : month(i), keys, val);
  persist();
  const id = kind === 'month' ? 'm-' + keyOf(i) : kind;
  TrackerCloud.enqueue(id, patchOf(keys, val));
}
function watchMonth(){}
let needsRefresh = false;
function refresh(){
  const a = document.activeElement;
  if (a && $('#book').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) { needsRefresh = true; return; }
  needsRefresh = false; render();
}
document.addEventListener('focusout', () => setTimeout(() => { if (needsRefresh) refresh(); }, 0));
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE) || 'null');
  if (saved) for (const k of ['cover','settings','months']) if (isObj(saved[k])) state[k] = saved[k];
} catch { say('Не вдалося прочитати локальні записи.'); }
/* ---------- views */
function head(){
  $('#mname').textContent = `${MONTHS[mOf(cur)]} ${yOf(cur)}`;
  $('#prev').disabled = cur <= MIN; $('#next').disabled = cur >= MAX;
  document.querySelectorAll('#tabs a').forEach(a => { if (a.hash === '#' + view) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
}
function render(){
  charts.forEach(ro => ro.disconnect()); charts.clear();
  head();
  const html = ({cover, month: monthView, graphs, notes, review})[view]();
  $('#book').innerHTML = `<div class="spread">${html}<div class="rib"></div></div>`;
  if (view === 'graphs') drawCharts();
}

function cover(){
  const c = state.cover;
  const area = (k, label, ph) => `<h3>${label}</h3><textarea class="f" rows="4" maxlength="1200" data-c="${k}" aria-label="${label}" placeholder="${ph}">${esc(c[k])}</textarea>`;
  return `<div class="page cover-l">
    <div>
      <div class="year">2027</div>
      <div class="tagline">мій рік, по одному дню</div>
      <label class="name"><span class="small">Цей блокнот веде</span><input class="f" data-c="name" maxlength="40" placeholder="ваше імʼя" value="${esc(c.name)}"></label>
    </div>
    <ul class="toc">
      <li><a href="#month">Місяць і звички <span>моменти, оцінка дня</span></a></li>
      <li><a href="#graphs">Графіки <span>сон, стрес, кроки</span></a></li>
      <li><a href="#notes">Нотатки дня <span>текст, голос, фото</span></a></li>
      <li><a href="#review">Кінець місяця <span>підсумок</span></a></li>
    </ul>
  </div>
  <div class="page">
    ${area('why', 'Навіщо я це роблю', 'Наприклад: щоб бачити, як минають мої дні…')}
    ${area('rules', 'Мої правила', 'Наприклад: пропустив день — не страшно…')}
    ${area('goals', 'Чого я хочу від 2027', 'Кілька головних бажань на рік…')}
  </div>`;
}

/* ---------- the month's doodle, drawn like a black pen sketch */
const PEN = 'fill="none" stroke="#1d2440" stroke-linecap="round" stroke-linejoin="round"';   // width comes from the wrapping group
const PHRASES = [
  ["Let's begin",'Як тобі січень?','Новий рік, нові звички','Крок за кроком'],
  ['Stay present','Тримаю ритм','Ще трохи до весни','Менше телефону'],
  ['Весна йде!','Розквітаю','Пробую нове','Дихаю глибше'],
  ['Не здаюся','Дощ теж минає','Читаю більше','Good things take time'],
  ['Більше сонця','Більше руху','Гуляю щодня','Я молодець'],
  ['Літо, привіт!','Відпочинок теж важливий','Сам собі бос','Keep going'],
  ['Смак літа','Легко і спокійно','Вчуся щодня','Just do it'],
  ['Останній місяць літа','Набираюсь сил','Мрію сміливо','Enjoy the moment'],
  ['Знову за навчання','Новий старт','Знання сила','Focus'],
  ['Затишно і спокійно','Падаю, встаю','Мій темп','Stay calm'],
  ['Чай і книжки','Темно, але я світлий','Ще трохи до свят','Тримаюсь'],
  ['Майже Новий рік!','Підсумки року','Я пишаюся собою']
];
let ideasOpen = false, avaAsk = false;
function avatar(i){
  const m = mOf(i), mo = month(i), said = mo.bubble ?? (m === 0 ? "Let's begin" : '');   // January opens with his chosen phrase until he writes another
  const own = mo.avatarPhoto?.id;
  const fig = own
    ? `<img class="fig own" src="${esc(photoUrl(own))}" alt="Ваш малюнок на ${MONTHS[m].toLowerCase()}">`
    : (assets ? `<button class="fig slot" type="button" data-act="ava-photo"><span>+</span>вклеїти<br>малюнок</button>` : `<span class="fig slot"></span>`);
  return `<div class="ava">
    <div class="bub"><svg viewBox="0 0 172 96" aria-hidden="true">
      <path ${PEN} stroke-width="2.1" d="M70 5.4 C38 4.2 8.6 14 6.2 37.6 C4 60.4 30 75.6 66.4 75.4 C88.6 75.2 104 71 116.2 64.6 C130 66.6 148 68.4 165.6 66.8 C150.6 62.4 136.4 57.6 127.2 52.2 C136.6 44.6 140 36.4 137.6 28 C133.2 13 104.4 6.4 70 5.4"/>
      <path ${PEN} stroke-width="1" d="M126 52.8 C135.4 58 148 62.4 160 65.6"/></svg>
      <textarea data-b="1" maxlength="40" rows="3" aria-label="Фраза в хмаринці на ${MONTHS[m].toLowerCase()}">${esc(said)}</textarea></div>
    ${fig}
    <div class="avbtn">
      <button type="button" data-act="ideas" aria-expanded="${ideasOpen}">ідеї</button>
      ${assets && own ? '<button type="button" data-act="ava-photo">замінити</button><button type="button" data-act="ava-ask">прибрати</button>' : ''}
    </div>
    ${avaAsk ? '<div class="sugg"><b>Прибрати малюнок цього місяця?</b><button type="button" data-act="ava-reset">так, прибрати</button><button type="button" data-act="ava-keep">ні</button></div>' : ''}
    ${ideasOpen ? `<div class="sugg"><b>Оберіть фразу або напишіть свою в хмаринці</b>${PHRASES[m].map(f => `<button type="button" data-say="${esc(f)}">${esc(f)}</button>`).join('')}</div>` : ''}
  </div>`;
}
function monthView(){
  const n = daysIn(cur), hs = habits(), m = month();
  const cols = `52px repeat(${hs.length}, minmax(0,1fr))`;
  let left = '', right = '';
  for (let d = 1; d <= n; d++){
    const x = day(d), s = num(x.score), w = wdOf(cur, d);
    const opts = ['<option value="">·</option>'].concat([...Array(10)].map((_, k) => `<option${s === k+1 ? ' selected' : ''}>${k+1}</option>`)).join('');
    left += `<div class="drow${s >= 8 ? ' hot' : ''}${isToday(cur,d) ? ' today' : ''}">
      <span class="dnum"><b>${d}</b><i>${WD[w]}</i></span>
      <input class="f" data-d="${d}" data-k="moment" maxlength="140" aria-label="Яскравий момент ${d} ${MGEN[mOf(cur)]}" value="${esc(x.moment)}">
      <span class="score"><select class="f" data-d="${d}" data-k="score" aria-label="Оцінка дня ${d}">${opts}</select></span>
    </div>`;
    right += `<div class="hrow${isToday(cur,d) ? ' today' : ''}" style="grid-template-columns:${cols}"><span class="n">${d}</span>${
      hs.map(h => `<button class="x" type="button" data-d="${d}" data-h="${esc(h.id)}" aria-pressed="${!!x.habits?.[h.id]}" aria-label="${esc(h.name)}, ${d} ${MGEN[mOf(cur)]}">${X_SVG}</button>`).join('')}</div>`;
  }
  const totals = hs.map(h => { let c = 0; for (let d = 1; d <= n; d++) if (day(d).habits?.[h.id]) c++; return `<span>${c}/${n}</span>`; }).join('');
  return `<div class="page">
    <div class="thead"><div class="mtitle"><h2>${MONTHS[mOf(cur)]}</h2><div class="yr">${yOf(cur)}</div><div class="small">яскравий момент дня</div></div><div class="avaw">${avatar(cur)}</div><div class="col-score">Оцінка<br>дня</div></div>
    ${left}
    <div class="small" style="margin-top:10px">Оцінка дня від 1 до 10. Дні з оцінкою 8+ підсвічуються помаранчевим.</div>
  </div>
  <div class="page">
    ${editHabits ? habitEditor() : ''}
    <div class="hhead" style="grid-template-columns:${cols}">
      <button class="link" type="button" data-act="edit-habits" style="writing-mode:vertical-rl;transform:rotate(180deg);font-size:18px;min-height:0">змінити</button>
      ${hs.map(h => `<span class="vlab" title="${esc(h.name)}">${esc(h.name)}</span>`).join('')}
    </div>
    ${right}
    <div class="hfoot" style="grid-template-columns:${cols}"><span>разом</span>${totals}</div>
  </div>`;
}
function habitEditor(){
  return `<div class="hedit">
    <div class="small" style="margin-bottom:6px">Звички однакові для всіх місяців. Якщо прибрати звичку, старі хрестики в ній лишаться збереженими.</div>
    ${habits().map((h, k) => `<div class="r"><input class="f" data-hname="${k}" maxlength="30" value="${esc(h.name)}" aria-label="Звичка ${k+1}"><button type="button" data-act="del-habit" data-k="${k}" aria-label="Прибрати звичку">×</button></div>`).join('')}
    <div class="acts">${habits().length < 8 ? '<button class="btn" type="button" data-act="add-habit">+ додати звичку</button>' : ''}<button class="btn on" type="button" data-act="done-habits">готово</button></div>
  </div>`;
}

function series(){
  const n = daysIn(cur), out = {sleep:[], stress:[], steps:[], score:[]};
  for (let d = 1; d <= n; d++){ const x = day(d); out.sleep.push(num(x.sleep)); out.stress.push(num(x.stress)); out.steps.push(num(x.steps)); out.score.push(num(x.score)); }
  return out;
}
const avg = a => { const v = a.filter(x => x !== null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
function bestWorst(){
  const s = series().score; let best = null, worst = null;
  s.forEach((v, k) => { if (v === null) return; if (best === null || v > s[best]) best = k; if (worst === null || v < s[worst]) worst = k; });
  return {best: best === null ? null : best + 1, worst: worst === null ? null : worst + 1, s};
}
function statBox(label, big, small){ return `<div class="stat"><small>${label}</small><b>${big}</b><span>${small || '&nbsp;'}</span></div>`; }
function graphs(){
  const n = daysIn(cur), S = series(), bw = bestWorst();
  const bd = bw.best ? day(bw.best) : null, wdy = bw.worst ? day(bw.worst) : null;
  let rows = '';
  for (let d = 1; d <= n; d++){
    const x = day(d), st = num(x.stress);
    rows += `<div class="grow${isToday(cur,d) ? ' today' : ''}"><span class="dnum"><b>${d}</b><i>${WD[wdOf(cur,d)]}</i></span>
      <input class="f" data-d="${d}" data-k="sleep" type="number" inputmode="decimal" min="0" max="16" step="0.5" aria-label="Сон ${d}, годин" value="${esc(x.sleep)}">
      <select class="f" data-d="${d}" data-k="stress" aria-label="Стрес ${d}"><option value="">·</option>${[1,2,3,4,5].map(v => `<option${st === v ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <input class="f" data-d="${d}" data-k="steps" type="number" inputmode="numeric" min="0" max="99999" step="100" aria-label="Кроки ${d}" value="${esc(x.steps)}">
    </div>`;
  }
  return `<div class="page">
    <h2>Графіки</h2>
    <div class="stats">
      ${statBox('Середній сон', avg(S.sleep) === null ? '–' : fmt(avg(S.sleep)) + ' год', '')}
      ${statBox('Найкращий день', bw.best ? `${bw.best} ${MGEN[mOf(cur)]}` : '–', bd ? `${esc(bd.score)}/10 ${esc(bd.moment || '')}` : 'ще немає оцінок')}
      ${statBox('Найгірший день', bw.worst ? `${bw.worst} ${MGEN[mOf(cur)]}` : '–', wdy ? `${esc(wdy.score)}/10 ${esc(wdy.moment || '')}` : '')}
    </div>
    <div class="chart"><div class="cap"><b style="color:var(--red)">Сон</b><span class="small">годин за ніч</span></div><svg data-chart="sleep" data-color="#9c2f28" data-max="12"></svg></div>
    <div class="chart"><div class="cap"><b style="color:var(--blue)">Стрес</b><span class="small">від 1 до 5</span></div><svg data-chart="stress" data-color="#2f4f9c" data-max="5"></svg></div>
    <div class="chart"><div class="cap"><b style="color:var(--green)">Кроки</b><span class="small">тисяч за день</span></div><svg data-chart="steps" data-color="#2f7a4f" data-max="0"></svg></div>
  </div>
  <div class="page">
    <div class="sub">Записуйте щодня, а графіки зліва намалюються самі.</div>
    <div class="ghead"><span>день</span><span>Сон<small>годин</small></span><span>Стрес<small>1–5</small></span><span>Кроки<small>за день</small></span></div>
    ${rows}
  </div>`;
}
const charts = new Map();
function drawCharts(){
  document.querySelectorAll('svg[data-chart]').forEach(svg => {
    const draw = () => {
      const W = svg.clientWidth || 400, H = 150, pad = {l:28, r:8, t:10, b:22};
      const kind = svg.dataset.chart, color = svg.dataset.color, S = series()[kind], n = S.length;
      const vals = kind === 'steps' ? S.map(v => v === null ? null : v / 1000) : S;
      let max = +svg.dataset.max || Math.max(10, Math.ceil(Math.max(0, ...vals.filter(v => v !== null)) / 2) * 2);
      const min = kind === 'stress' ? 1 : 0;
      const x = k => pad.l + (W - pad.l - pad.r) * (n === 1 ? 0 : k / (n - 1));
      const y = v => pad.t + (H - pad.t - pad.b) * (1 - (v - min) / (max - min));
      const ticks = kind === 'stress' ? [1,3,5] : [min, max/2, max];
      let g = ticks.map(t => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}" stroke="rgba(29,36,64,.12)"/><text x="${pad.l - 6}" y="${y(t) + 4}" text-anchor="end">${fmt(t, 0)}</text>`).join('');
      [1, 5, 10, 15, 20, 25, 30].filter(d => d <= n).forEach(d => { g += `<text x="${x(d-1)}" y="${H - 4}" text-anchor="middle">${d}</text>`; });
      let path = '', seg = [];
      const flushSeg = () => { if (seg.length > 1) path += `<polyline points="${seg.join(' ')}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`; seg = []; };
      vals.forEach((v, k) => { if (v === null) flushSeg(); else seg.push(`${x(k).toFixed(1)},${y(Math.min(max, Math.max(min, v))).toFixed(1)}`); });
      flushSeg();
      const dots = vals.map((v, k) => v === null ? '' : `<circle cx="${x(k).toFixed(1)}" cy="${y(Math.min(max, Math.max(min, v))).toFixed(1)}" r="3.2" fill="${color}"><title>${k+1}: ${fmt(v)}</title></circle>`).join('');
      const empty = vals.every(v => v === null) ? `<text x="${W/2}" y="${H/2}" text-anchor="middle" style="font:20px var(--hand);fill:rgba(29,36,64,.35)">поки порожньо</text>` : '';
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.innerHTML = g + path + dots + empty;
    };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(svg); charts.set(svg, ro);
  });
}

function notes(){
  const n = daysIn(cur);
  if (!selDay || selDay > n) selDay = cur === todayIdx ? now.getDate() : 1;
  const first = (wdOf(cur, 1) + 6) % 7;          // Monday first
  let cal = ['пн','вт','ср','чт','пт','сб','нд'].map(w => `<span class="wd">${w}</span>`).join('') + '<span></span>'.repeat(first);
  for (let d = 1; d <= n; d++){
    const x = day(d), has = (x.note || '').trim(), pic = (x.photos || []).length;
    cal += `<button type="button" data-sel="${d}" class="${has ? 'has ' : ''}${pic ? 'pic ' : ''}${d === selDay ? 'sel ' : ''}${isToday(cur,d) ? 'tod' : ''}" aria-pressed="${d === selDay}" aria-label="${d} ${MGEN[mOf(cur)]}${has ? ', є нотатка' : ''}">${d}</button>`;
  }
  const x = day(selDay), photos = x.photos || [];
  return `<div class="page">
    <h2>Нотатки дня</h2>
    <div class="sub">Оберіть день. Можна писати, диктувати голосом і вклеювати фото.</div>
    <div class="cal">${cal}</div>
    <div class="legend"><span><i style="background:var(--red)"></i>є нотатка</span><span><i style="background:var(--blue)"></i>є фото</span></div>
    ${cur === todayIdx && selDay !== now.getDate() ? '<button class="link" type="button" data-act="today">до сьогодні</button>' : ''}
  </div>
  <div class="page">
    <div class="dayhead"><h2 style="font-size:38px">${selDay} ${MGEN[mOf(cur)]}</h2><span class="small">${WDFULL[wdOf(cur, selDay)]}</span></div>
    <div class="moment">${x.moment ? `Яскравий момент: <b>${esc(x.moment)}</b>` : 'Яскравий момент цього дня записується на сторінці місяця.'}${x.score ? ` · оцінка <b>${esc(x.score)}/10</b>` : ''}</div>
    <textarea class="f note" id="note" data-d="${selDay}" data-k="note" maxlength="4000" aria-label="Нотатка за ${selDay} ${MGEN[mOf(cur)]}" placeholder="Як минув день? Що було добре, що навчився, що відчував…">${esc(x.note)}</textarea>
    <div class="interim" id="interim" aria-live="polite"></div>
    <div class="tools">
      <button class="btn${dict ? '' : ' hide'}" type="button" id="mic" data-act="mic">${MIC}<span>Диктувати</span></button>
      <button class="btn${assets ? '' : ' hide'}" type="button" data-act="photo">${CAM}<span>Додати фото</span></button>
    </div>
    ${!dict || !assets ? `<div class="small">${!dict ? 'Диктування працює в Chrome, Edge і застосунку Claude для комп’ютера. ' : ''}${!assets ? 'Фото можна додавати, коли сторінка відкрита у вашому акаунті.' : ''}</div>` : ''}
    <div class="pics">${photos.map((p, k) => `<figure class="pol" style="margin:0"><img src="${esc(photoUrl(p.id))}" alt="Фото за ${selDay} ${MGEN[mOf(cur)]}" data-zoom="${k}" loading="lazy"><button class="del" type="button" data-act="ask-del" data-k="${k}">відклеїти</button></figure>`).join('')}</div>
    <div class="small" id="upl"></div>
  </div>`;
}

function review(){
  const m = month(), r = m.review || {}, S = series(), bw = bestWorst(), n = daysIn(cur), hs = habits();
  const noteDays = [...Array(n)].filter((_, k) => (day(k+1).note || '').trim()).length;
  const bars = hs.map(h => { let c = 0; for (let d = 1; d <= n; d++) if (day(d).habits?.[h.id]) c++; const p = Math.round(c / n * 100);
    return `<div class="bar"><span class="t">${esc(h.name)}</span><span class="v">${p}%</span><span class="track"><i style="width:${p}%"></i></span></div>`; }).join('');
  const steps = avg(S.steps);
  return `<div class="page">
    <h2>Кінець місяця</h2>
    <div class="sub">${MONTHS[mOf(cur)]} ${yOf(cur)}: короткий підсумок, щоб наступний місяць був кращим.</div>
    <div class="qa"><h3>Що вийшло</h3><textarea class="f" rows="5" maxlength="1500" data-r="done" aria-label="Що вийшло">${esc(r.done)}</textarea></div>
    <div class="qa"><h3>Що змінити</h3><textarea class="f" rows="5" maxlength="1500" data-r="change" aria-label="Що змінити">${esc(r.change)}</textarea></div>
    <div class="qa"><h3>Звичка на наступний місяць</h3><input class="f" maxlength="80" data-r="next" aria-label="Звичка на наступний місяць" placeholder="Наприклад: 10 000 кроків" value="${esc(r.next)}"></div>
  </div>
  <div class="page">
    <h3 style="margin-top:0">Місяць у цифрах</h3>
    <div class="stats">
      ${statBox('Середня оцінка дня', fmt(avg(S.score)), '')}
      ${statBox('Середній сон', avg(S.sleep) === null ? '–' : fmt(avg(S.sleep)) + ' год', '')}
      ${statBox('Середні кроки', steps === null ? '–' : Math.round(steps).toLocaleString('uk-UA'), '')}
      ${statBox('Найкращий день', bw.best ? `${bw.best} ${MGEN[mOf(cur)]}` : '–', bw.best ? esc(day(bw.best).moment || '') : '')}
      ${statBox('Найгірший день', bw.worst ? `${bw.worst} ${MGEN[mOf(cur)]}` : '–', bw.worst ? esc(day(bw.worst).moment || '') : '')}
      ${statBox('Днів із нотатками', `${noteDays}`, `з ${n}`)}
    </div>
    <h3>Звички</h3>
    <div class="bars">${bars}</div>
  </div>`;
}

/* ---------- input */
const book = $('#book');
book.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.c) change('cover', [t.dataset.c], t.value);
  else if (t.dataset.r) change('month', ['review', t.dataset.r], t.value);
  else if (t.dataset.b) change('month', ['bubble'], t.value);
  else if (t.dataset.hname !== undefined) {
    const hs = clone(habits()); hs[+t.dataset.hname].name = t.value; change('settings', ['habits'], hs);
  } else if (t.dataset.k && t.dataset.d) {
    let v = t.value;
    if (['score','stress','sleep','steps'].includes(t.dataset.k)) v = v === '' ? null : +v;
    change('month', ['days', t.dataset.d, t.dataset.k], v);
    if (t.dataset.k === 'score') t.closest('.drow')?.classList.toggle('hot', v >= 8);
  }
});
book.addEventListener('change', e => {
  const t = e.target;
  if (view === 'graphs' && t.dataset.k) render();   // redraw the charts once a value is settled
  if (t.dataset.hname !== undefined) render();
});
book.addEventListener('click', e => {
  const t = e.target.closest('button, img[data-zoom]');
  if (!t) return;
  if (t.matches('.x')) {
    const on = t.getAttribute('aria-pressed') !== 'true';
    t.setAttribute('aria-pressed', on);
    change('month', ['days', t.dataset.d, 'habits', t.dataset.h], on);
    const col = [...t.parentNode.children].indexOf(t);
    const foot = book.querySelector('.hfoot')?.children[col];
    if (foot) { let c = 0; const n = daysIn(cur); for (let d = 1; d <= n; d++) if (day(d).habits?.[t.dataset.h]) c++; foot.textContent = `${c}/${n}`; }
    return;
  }
  if (t.dataset.say !== undefined) { change('month', ['bubble'], t.dataset.say); ideasOpen = false; render(); return; }
  if (t.dataset.sel) { selDay = +t.dataset.sel; render(); return; }
  if (t.dataset.zoom !== undefined) { const p = (day(selDay).photos || [])[+t.dataset.zoom]; if (p) { $('#zimg').src = photoUrl(p.id); $('#zoom').hidden = false; } return; }
  const act = t.dataset.act;
  if (act === 'mic') return toggleMic(t);
  if (act === 'photo') { $('#pick').value = ''; $('#pick').click(); return; }
  if (act === 'ideas') { ideasOpen = !ideasOpen; avaAsk = false; render(); return; }
  if (act === 'ava-photo') { $('#pickAva').value = ''; $('#pickAva').click(); return; }
  if (act === 'ava-ask') { avaAsk = true; ideasOpen = false; render(); return; }
  if (act === 'ava-keep') { avaAsk = false; render(); return; }
  if (act === 'ava-reset') { avaAsk = false; const old = month().avatarPhoto?.id; change('month', ['avatarPhoto'], null); render(); if (old && assets) assets.delete(old).catch(() => {}); return; }
  if (act === 'today') { selDay = now.getDate(); render(); return; }
  if (act === 'edit-habits') { editHabits = !editHabits; render(); return; }
  if (act === 'done-habits') {
    const hs = habits().filter(h => (h.name || '').trim());
    change('settings', ['habits'], hs.length ? hs : DEF_HABITS);
    editHabits = false; render(); return;
  }
  if (act === 'add-habit') {
    const hs = clone(habits()); hs.push({id: 'h' + Date.now().toString(36), name: ''}); change('settings', ['habits'], hs); render();
    book.querySelector(`[data-hname="${hs.length - 1}"]`)?.focus(); return;
  }
  if (act === 'del-habit') { const hs = clone(habits()); hs.splice(+t.dataset.k, 1); change('settings', ['habits'], hs.length ? hs : DEF_HABITS); render(); return; }
  if (act === 'ask-del') {
    const fig = t.closest('.pol'); if (fig.querySelector('.sure')) return;
    const s = document.createElement('div'); s.className = 'sure';
    s.innerHTML = 'Відклеїти? <button type="button" data-act="yes-del" data-k="' + t.dataset.k + '">так</button><button type="button" data-act="no-del">ні</button>';
    fig.append(s); return;
  }
  if (act === 'no-del') { t.closest('.sure').remove(); return; }
  if (act === 'yes-del') {
    const ph = clone(day(selDay).photos || []); const [gone] = ph.splice(+t.dataset.k, 1);
    change('month', ['days', String(selDay), 'photos'], ph); render();
    if (gone && assets) assets.delete(gone.id).catch(() => {});
  }
});
$('#zoom').addEventListener('click', () => { $('#zoom').hidden = true; });
addEventListener('keydown', e => { if (e.key === 'Escape') $('#zoom').hidden = true; });

/* photos: shrink big pictures, upload them as assets, keep only the id */
async function shrink(file){
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', .86));
  } catch { return file; }
}
$('#pick').addEventListener('change', async e => {
  const files = [...e.target.files]; if (!files.length || !assets) return;
  const d = selDay, i = cur; let done = 0;
  const upl = () => { const u = $('#upl'); if (u) u.textContent = `Вклеюю фото… ${done}/${files.length}`; };
  upl();
  for (const f of files){
    try {
      const blob = await shrink(f);
      const res = await assets.upload(blob);
      const ph = clone(month(i).days?.[d]?.photos || []); ph.push({id: res.id});
      change('month', ['days', String(d), 'photos'], ph, i);
      done++; upl();
    } catch (err) { const u = $('#upl'); if (u) u.textContent = 'Не вдалося додати фото: ' + (err?.message || 'спробуйте ще раз'); }
  }
  render();
});

$('#pickAva').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f || !assets) return;
  const i = cur;
  say('Вклеюю ваш малюнок…');
  try {
    const res = await assets.upload(await shrink(f));
    const old = month(i).avatarPhoto?.id;
    change('month', ['avatarPhoto'], {id: res.id}, i); render();
    if (old) assets.delete(old).catch(() => {});
  } catch (err) { say('Не вдалося додати малюнок: ' + (err?.message || 'спробуйте ще раз')); }
});
/* dictation: start straight from the click */
let listening = false, dictTarget = null;
function toggleMic(btn){
  if (!dict) return;
  if (listening) { dict.stop().catch(() => {}); return; }
  dictTarget = {i: cur, d: selDay};
  dict.start().catch(err => {
    listening = false; setMic();
    const it = $('#interim');
    if (it) it.textContent = err?.code === 'not_granted' ? 'Мікрофон не дозволено, тож пишіть текстом.' : 'Не вдалося увімкнути мікрофон, спробуйте ще раз.';
  });
}
function setMic(){
  const b = $('#mic'); if (!b) return;
  b.classList.toggle('on', listening);
  b.querySelector('span').textContent = listening ? 'Слухаю… натисніть, щоб зупинити' : 'Диктувати';
}
function addDictated(text){
  if (!dictTarget || !text) return;
  const {i, d} = dictTarget;
  const old = month(i).days?.[d]?.note || '';
  const val = (old && !/\s$/.test(old) ? old + ' ' : old) + text.trim();
  change('month', ['days', String(d), 'note'], val.slice(0, 4000), i);
  const ta = $('#note');
  if (ta && i === cur && +ta.dataset.d === d) { ta.value = val.slice(0, 4000); ta.scrollTop = ta.scrollHeight; }
}

/* ---------- navigation */
function route(){
  const h = location.hash.slice(1);
  view = VIEWS.includes(h) ? h : 'month';
  render();
}
addEventListener('hashchange', () => { route(); scrollTo({top: 0}); });
function go(step){
  const next = cur + step; if (next < MIN || next > MAX) return;
  
  cur = next; selDay = null; ideasOpen = false; avaAsk = false; watchMonth(); render();
}
$('#prev').addEventListener('click', () => go(-1));
$('#next').addEventListener('click', () => go(1));

route();


function photoUrl(id){ return TrackerCloud.connected ? TrackerCloud.image(id) : localStorage.getItem('tracker-photo-' + id) || ''; }
assets = {
  async upload(blob){
    const data = await new Promise((resolve,reject) => {
      const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob);
    });
    const id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
    if (TrackerCloud.connected) { await TrackerCloud.upload(id, data); return {id}; }
    localStorage.setItem('tracker-photo-' + id, data); return {id};
  },
  async delete(id){ localStorage.removeItem('tracker-photo-' + id); }
};
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Speech) {
  const rec = new Speech(); rec.lang = 'uk-UA'; rec.continuous = true; rec.interimResults = true;
  dict = {async start(){ rec.start(); }, async stop(){ rec.stop(); }};
  rec.onstart = () => { listening = true; setMic(); };
  rec.onend = () => { listening = false; setMic(); const el = $('#interim'); if (el) el.textContent = ''; };
  rec.onerror = () => { const el = $('#interim'); if (el) el.textContent = 'Не вдалося ввімкнути диктування.'; };
  rec.onresult = e => {
    let partial = '';
    for (let i=e.resultIndex; i<e.results.length; i++) {
      if (e.results[i].isFinal) addDictated(e.results[i][0].transcript);
      else partial += e.results[i][0].transcript;
    }
    const el = $('#interim'); if (el) el.textContent = partial;
  };
}
document.querySelector('#export').onclick = () => {
  const photos = {};
  for (let i=0; i<localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith('tracker-photo-')) photos[k] = localStorage.getItem(k);
  }
  if (TrackerCloud.connected) {
    for (const m of Object.values(state.months)) {
      const ids = [m.avatarPhoto?.id, ...Object.values(m.days || {}).flatMap(d => (d.photos || []).map(p => p.id))];
      for (const id of ids) if (id && TrackerCloud.image(id)) photos['tracker-photo-' + id] = TrackerCloud.image(id);
    }
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify({version:1, ...state, photos}, null, 2)], {type:'application/json'}));
  const a = document.createElement('a'); a.href=url; a.download='tracker-2027.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
document.querySelector('#import').onclick = () => $('#importFile').click();
$('#importFile').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    if (!isObj(obj)) throw Error();
    if (!isObj(obj.months)) {
      const months = {};
      for (const [k,v] of Object.entries(obj)) if (/^m-202[67]-(0[1-9]|1[0-2])$/.test(k) && isObj(v)) months[k.slice(2)] = v;
      if (!Object.keys(months).length) throw Error();
      obj.months = months;
    }
    if (!confirm('Імпорт замінить поточні записи. Спочатку можна зробити експорт. Продовжити?')) return;
    for (const [k,v] of Object.entries(obj.photos || {})) {
      if (k.startsWith('tracker-photo-') && typeof v === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/i.test(v)) {
        localStorage.setItem(k,v);
        if (TrackerCloud.connected) await TrackerCloud.upload(k.slice(14),v);
      }
    }
    state.cover = isObj(obj.cover) ? obj.cover : {};
    state.settings = isObj(obj.settings) ? obj.settings : {};
    state.months = obj.months; editRevision++; persist();
    if (TrackerCloud.connected) {
      TrackerCloud.enqueue('cover', state.cover, true);
      TrackerCloud.enqueue('settings', state.settings, true);
      for (const [k,v] of Object.entries(state.months)) if (/^202[67]-(0[1-9]|1[0-2])$/.test(k)) TrackerCloud.enqueue('m-' + k, v, true);
    }
    await loadPhotos(); render();
  } catch { say('Не вдалося імпортувати файл. Перевірте формат JSON і вільне місце.'); }
  finally { e.target.value = ''; }
};
async function loadPhotos(){
  if (!TrackerCloud.connected) return;
  const ids = new Set();
  for (const m of Object.values(state.months)) {
    if (m.avatarPhoto?.id) ids.add(m.avatarPhoto.id);
    for (const d of Object.values(m.days || {})) for (const p of d.photos || []) if (p.id) ids.add(p.id);
  }
  await Promise.all([...ids].map(id => TrackerCloud.loadImage(id).catch(() => {})));
}
async function applyDocs(docs){
  const next = {cover:{},settings:{},months:{}};
  for (const doc of docs) {
    if (doc.id === 'cover' || doc.id === 'settings') next[doc.id] = doc.data || {};
    else if (/^m-202[67]-(0[1-9]|1[0-2])$/.test(doc.id)) next.months[doc.id.slice(2)] = doc.data || {};
  }
  Object.assign(state,next); persist(); await loadPhotos(); refresh();
}
function cloudLabel(){
  $('#cloud').textContent = TrackerCloud.connected ? 'Від’єднати хмару' : 'Підключити хмару';
  $('#where').textContent = TrackerCloud.connected ? 'Хмарна синхронізація увімкнена.' : 'Записи зберігаються в цьому браузері.';
}
$('#cloud').onclick = async () => {
  if (TrackerCloud.connected) {
    if (TrackerCloud.pending) { say('Зачекайте завершення збереження.'); return; }
    TrackerCloud.disconnect(); cloudLabel(); say('Хмару від’єднано.'); return;
  }
  const key = prompt('Введіть ваш ключ трекера на цьому пристрої.'); if (!key) return;
  try {
    const docs = await TrackerCloud.connect(key);
    if (docs.length) {
      if (!confirm('Завантажити записи з хмари? Локальна копія буде замінена.')) { TrackerCloud.disconnect(); return; }
      await applyDocs(docs);
    } else if (confirm('Хмара порожня. Надіслати до неї локальні записи?')) {
      TrackerCloud.enqueue('cover', state.cover, true); TrackerCloud.enqueue('settings', state.settings, true);
      for (const [k,v] of Object.entries(state.months)) {
        for (const d of Object.values(v.days || {})) for (const p of d.photos || []) {
          const data = localStorage.getItem('tracker-photo-' + p.id); if (data) await TrackerCloud.upload(p.id,data);
        }
        if (v.avatarPhoto?.id) { const id = v.avatarPhoto.id, data = localStorage.getItem('tracker-photo-' + id); if (data) await TrackerCloud.upload(id,data); }
        TrackerCloud.enqueue('m-' + k,v,true);
      }
    } else { TrackerCloud.disconnect(); return; }
    cloudLabel(); say('Хмару підключено.');
  } catch { TrackerCloud.disconnect(); cloudLabel(); say('Не вдалося підключити хмару.'); }
};
addEventListener('cloud-saved', () => say('Збережено у хмарі'));
addEventListener('cloud-failed', () => say('Помилка хмари. Локальна копія збережена. Зробіть експорт перед повторним підключенням.'));
let pulling = false;
async function pull(){
  if (!TrackerCloud.connected || TrackerCloud.pending || pulling || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  pulling = true;
  const revisionAtStart = editRevision;
  try {
    const docs = await TrackerCloud.docs();
    if (revisionAtStart === editRevision && !TrackerCloud.pending && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
      const incoming = {cover:{},settings:{},months:{}};
      for (const doc of docs) {
        if (doc.id === 'cover' || doc.id === 'settings') incoming[doc.id] = doc.data || {};
        else if (/^m-202[67]-(0[1-9]|1[0-2])$/.test(doc.id)) incoming.months[doc.id.slice(2)] = doc.data || {};
      }
      if (!sameData(incoming, state)) await applyDocs(docs);
    }
  } catch { say('Хмара тимчасово недоступна.'); }
  finally { pulling = false; }
}
cloudLabel(); say(TrackerCloud.connected ? 'Підключаю хмару…' : 'Локальний режим');
if (TrackerCloud.connected) pull();
setInterval(pull, 30000);
refresh();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}
