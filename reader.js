(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const app = $('#app'), picker = $('#load-panel'), notice = $('#message');
  const TYPES = {flight:'Flight',stay:'Hotel',official:'Conference',poster:'Poster',social:'Social',online:'Online'};
  const names = {flight:'航班',stay:'住宿',official:'大会',poster:'海报',social:'交流',online:'线上'};
  const MAX = 6 * 1024 * 1024;
  const PACKAGE = 'pocket-agenda.current.v1';
  let model, events, dayOf, saved = new Set(), packed = new Set();
  let mode = 'all', filter = '', active, tab = 'calendar';
  let now, today, localDate, changeTimer;
  const isPast = e => Number.isFinite(e.endAt) && e.endAt<=now;
  const running = e => e.startAt<=now && now<e.endAt;
  const byRank = (a,b) => (b.rank||0)-(a.rank||0);
  const byTime = (a,b) => Number(isPast(a))-Number(isPast(b)) || Number(running(b))-Number(running(a)) ||
    (running(a) && running(b) ? Number(!!a.flex)-Number(!!b.flex) || byRank(a,b) : 0);
  function readClock() {
    now=Date.now();
    const date=Object.fromEntries(localDate.formatToParts(now).map(p=>[p.type,p.value]));
    today=[date.year,date.month,date.day].join('-');
  }
  function armClock() {
    clearTimeout(changeTimer);
    let next=now+60000;
    for(const e of events.values())for(const t of [e.startAt,e.endAt])if(t>now && t<next)next=t;
    changeTimer=setTimeout(tick,Math.max(50,next-Date.now()+30));
  }
  function tick() {
    if(!model)return;
    const before=now, previous=today;
    readClock();
    armClock();
    const changed=previous!==today || now<before || [...events.values()].some(e=>
      (before<e.startAt && e.startAt<=now) || (before<e.endAt && e.endAt<=now));
    if(!changed || tab==='pack' || location.hash.startsWith('#e-') || app.hidden)return;
    const follow=active===previous && previous!==today && model.days.some(d=>d.date===today);
    if(follow)active=today;
    const open=[...app.querySelectorAll('details[open]')].map(d=>[d.dataset.event,d.id,d.classList.contains('key-times')]);
    const anchor=[...app.querySelectorAll('[data-event]')].find(d=>d.getBoundingClientRect().bottom>0 && d.getBoundingClientRect().top<innerHeight && !isPast(events.get(d.dataset.event)));
    const y=anchor?.getBoundingClientRect().top;
    draw();
    for(const [id,key,miles] of open){
      const node=id?app.querySelector('[data-event="'+id+'"]'):key?document.getElementById(key):miles?app.querySelector('.key-times'):null;
      if(node)node.open=true;
    }
    if(follow)window.scrollTo(0,0);
    else if(anchor && scrollY>0){
      const after=app.querySelector('[data-event="'+anchor.dataset.event+'"]');
      if(after)window.scrollBy(0,after.getBoundingClientRect().top-y);
    }
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});
  window.addEventListener('pageshow',tick);
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const idOK = s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(s);
  function https(value) {
    try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; }
    catch { return ''; }
  }
  const isText = s => typeof s === 'string';
  const tuple = (v,n) => Array.isArray(v) && v.length === n && v.every(isText);
  function validate(m) {
    const fail = () => { throw Error('文件中的日历数据不完整。请重新选取导出的 HTML 或 JSON 文件。'); };
    if (m?.format !== 'pocket-agenda/1' || !idOK(m.id) || !isText(m.title) || !Array.isArray(m.days) || !m.days.length || m.days.length>400 || !Array.isArray(m.entries) || m.entries.length>5000) fail();
    const ids = new Set();
    for (const e of m.entries) {
      if (!e || !idOK(e.id) || ids.has(e.id) || !Object.hasOwn(TYPES,e.type) || !isText(e.title)) fail();
      if(e.rank!==undefined && !Number.isSafeInteger(e.rank)) fail();
      for(const key of ['startOnly','essential']) if(e[key]!==undefined && typeof e[key]!=='boolean') fail();
      if(e.startAt!==undefined || e.endAt!==undefined){
        if(!Number.isSafeInteger(e.startAt)||!Number.isSafeInteger(e.endAt)||e.endAt<e.startAt)fail();
      }
      ids.add(e.id);
    }
    for (const e of m.entries) {
      for (const key of ['options','overlaps']) if (e[key] && (!Array.isArray(e[key]) || e[key].some(i=>!ids.has(i)))) fail();
      if (e.detailId && !ids.has(e.detailId)) fail();
      for (const k of ['schedule','sources']) if (e[k] && (!Array.isArray(e[k]) || !e[k].every(x=>tuple(x,2)))) fail();
      if (e.prep && (!Array.isArray(e.prep) || !e.prep.every(isText))) fail();
    }
    const days = new Set();
    if(m.selected && (!Array.isArray(m.selected)||m.selected.some(i=>!ids.has(i))))fail();
    if(m.timeZone!==undefined){
      if(!isText(m.timeZone))fail();
      try { new Intl.DateTimeFormat('en',{timeZone:m.timeZone}); } catch { fail(); }
    }
    for (const d of m.days) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || days.has(d.date) || !isText(d.title) || !Array.isArray(d.entries) || d.entries.some(i=>!ids.has(i))) fail();
      days.add(d.date);
      if (d.stay && !ids.has(d.stay)) fail();
      if (d.focus && (!Array.isArray(d.focus) || d.focus.some(x=>!tuple(x,2) || !ids.has(x[0])))) fail();
    }
    if (!Array.isArray(m.pack) || m.pack.some(g=>!isText(g.title) || !Array.isArray(g.items) || g.items.some(x=>!tuple(x,3) || !idOK(x[0])))) fail();
    if (m.milestones && (!Array.isArray(m.milestones) || m.milestones.some(x=>!tuple(x,5) || !ids.has(x[4])))) fail();
    if (m.credits && (!Array.isArray(m.credits) || !m.credits.every(x=>tuple(x,2)))) fail();
    return m;
  }
  function storage(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function write(key,value) {
    try { localStorage.setItem(key,value); return true; }
    catch { return false; }
  }
  function tell(s) { notice.textContent=s; notice.hidden=!s; }
  function getSet(key) {
    try { const a=JSON.parse(storage(model.id+'.'+key)||'[]'); return new Set(Array.isArray(a)?a.filter(idOK):[]); }
    catch { return new Set(); }
  }
  function use(m,remember) {
    validate(m);
    model=m;
    events=new Map(m.entries.map(e=>[e.id,e]));
    dayOf=new Map();
    for (const d of m.days) {
      for (const i of d.entries) {
        if (!dayOf.has(i)) dayOf.set(i,d.date);
        const e=events.get(i);
        for (const child of [...(e.options||[]), ...(e.detailId?[e.detailId]:[])]) if(!dayOf.has(child)) dayOf.set(child,d.date);
      }
      for (const [i] of d.focus||[]) if(!dayOf.has(i)) dayOf.set(i,d.date);
    }
    localDate=new Intl.DateTimeFormat('en',{timeZone:m.timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
    readClock();
    active=(m.days.find(d=>d.date>=today)||m.days.at(-1)).date;
    saved=getSet('saved'); packed=getSet('packed'); filter=''; mode='all';
    const imported=getSet('imported');
    for(const id of m.selected||[])if(!imported.has(id)){saved.add(id);imported.add(id);}
    if(m.selected?.length && write(m.id+'.saved',JSON.stringify([...saved])))write(m.id+'.imported',JSON.stringify([...imported]));
    armClock();
    document.title=m.title+' · 口袋日历';
    picker.hidden=true; app.hidden=false; $('#choose').hidden=false; $('#tabs').hidden=false;
    const ok=!remember || write(PACKAGE,JSON.stringify(m));
    tell(ok?'':'此浏览器的保存空间不可用。本次可以完整浏览，再次打开时请重新选择文件。');
    route();
  }
  function parseFile(raw) {
    if (raw.length>MAX) throw Error('日历文件超过 6 MB。请选择单份导出的日历。');
    if (raw.trimStart().startsWith('{')) return JSON.parse(raw);
    const marker='<script type="application/json" id="pocket-agenda-data">';
    const pos=raw.indexOf(marker), end=raw.indexOf('</script>',pos+marker.length);
    if (pos<0 || end<0) throw Error('这是较早的网页文件。请在 iCloud 云盘中选择最新的日历 HTML 文件。');
    return JSON.parse(raw.slice(pos+marker.length,end));
  }
  async function unpack(fragment) {
    if (!('DecompressionStream' in window)) throw Error('请点「从文件选择日历」，从 iCloud 打开本地副本。');
    if (fragment.length>MAX || !/^[A-Za-z0-9_-]+$/.test(fragment)) throw Error('日历快捷入口不完整，请选择本地文件。');
    const bytes=Uint8Array.from(atob(fragment.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader=stream.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
    let length=0, raw='';
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>MAX){await reader.cancel();throw Error('日历文件过大。');}
      raw+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(raw+decoder.decode());
  }
  const eventLink = (id,text) => '<a href="#e-'+id+'">'+esc(text)+'</a>';
  const firstDate = date => { const [,m,d]=date.split('-'); return Number(m)+'月'+Number(d)+'日'; };
  const week = d => '周'+'日一二三四五六'[new Date(d+'T12:00:00Z').getUTCDay()];
  const chip = e => '<span class="tag '+e.type+'">'+TYPES[e.type]+'</span>';
  const only = (v,fn) => (v||[]).map(fn).join('');
  const actual = e => e.detailId ? events.get(e.detailId) : e;
  const cover = () => {
    const good=typeof model.cover==='string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(model.cover);
    return '<section class="hero"><div><span class="eyebrow">'+esc(model.subtitle)+'</span><h1>'+esc(model.title)+'</h1><p>'+esc(model.caption)+'</p></div>'+(good?'<img src="'+model.cover+'" alt="日历封面插画">':'')+'</section>';
  };
  const dates = () => '<nav class="cal-nav" aria-label="选择日期"><div class="date-grid">'+model.days.map(d=>
    '<a href="#d-'+d.date+'" class="'+(d.date<today?'past-date':'')+'" aria-label="'+esc(firstDate(d.date)+' '+d.title)+'"'+(d.date===active?' aria-current="date"':'')+'><small>'+(d.date===today?'今天':week(d.date))+'</small><strong>'+d.date.slice(-2)+'</strong></a>').join('')+'</div></nav>';
  function tools() {
    return '<div class="tools"><div class="switch" aria-label="日历视图"><button data-mode="all" aria-pressed="'+(mode==='all')+'">全程连续看</button><button data-mode="day" aria-pressed="'+(mode==='day')+'">只看一天</button></div><div class="filters" aria-label="筛选类型">'+
      ['',...Object.keys(TYPES)].map(t=>'<button class="'+t+'" data-filter="'+t+'" aria-pressed="'+(filter===t)+'" title="'+(names[t]||'全部类型')+'">'+(t?'<i></i>':'')+(TYPES[t]||'全部')+'</button>').join('')+'</div></div>';
  }
  function saveButton(e) {
    return '<button class="save" data-save="'+e.id+'" aria-pressed="'+saved.has(e.id)+'">'+(saved.has(e.id)?'♥ 已加入想去':'♡ 加入想去')+'</button>';
  }
  function card(e,archive=false) {
    const past=archive||isPast(e), live=!past && running(e) && !e.flex;
    const status=past?'<span>'+(e.startOnly?'已过开场时间':'已结束')+'</span>':live?'<b class="live-label">'+(e.startOnly?'正在开场':'进行中')+'</b>':'';
    return '<details class="event '+e.type+(past?' past':live?' live':'')+'" data-event="'+e.id+'"><summary><span class="rowmeta">'+status+chip(e)+'<span class="time">'+esc(e.clock)+'</span><span>'+esc(e.label)+'</span></span><strong>'+esc(e.title)+'</strong><span class="core">'+esc(e.core)+'</span></summary><div class="detail"></div></details>';
  }
  function details(e) {
    const section=(title,body)=>'<section><h4>'+title+'</h4>'+body+'</section>';
    let html='<div class="facts"><div>'+esc(e.when || e.clock)+'</div><div>'+esc(e.place)+'</div>'+(e.food?'<div>餐食 · '+esc(e.food)+'</div>':'')+'</div>';
    if(e.en)html+='<p class="small" lang="en">'+esc(e.en)+'</p>';
    if(e.options?.length)html+=section('可选场次','<div class="slot">'+e.options.map(i=>events.get(i)).sort(byTime).map(child=>'<div class="pack-group'+(isPast(child)?' past':'')+'">'+eventLink(child.id,child.title)+'<p class="small">'+(isPast(child)?'已结束 · ':'')+esc(child.clock)+' · '+esc(child.place)+'</p><p>'+esc(child.core)+'</p>'+(child.food?'<div class="small">餐食 · '+esc(child.food)+'</div>':'')+'</div>').join('')+'</div>');
    if(e.schedule?.length)html+=section('详细安排','<dl>'+only(e.schedule,([l,r])=>'<div><dt>'+esc(l)+'</dt><dd>'+esc(r)+'</dd></div>')+'</dl>');
    if(e.prep?.length)html+=section('去之前准备','<ul>'+only(e.prep,p=>'<li>'+esc(p)+'</li>')+'</ul>');
    if(e.overlaps?.length)html+=section('同时段还有','<div class="refs">'+only(e.overlaps,i=>eventLink(i,events.get(i).title))+'</div>');
    if(e.sources?.length||e.sourceNote)html+=section('凭据与原始安排',(e.sourceNote?'<p class="small">'+esc(e.sourceNote)+'</p>':'')+'<div class="refs">'+only(e.sources,([label,url])=>{const u=https(url);return u?'<a href="'+esc(u)+'" rel="noreferrer" target="_blank">'+esc(label)+' ↗</a>':'';})+'</div>');
    return html+saveButton(e);
  }
  function daySection(d) {
    const prev=model.days.indexOf(d)-1, next=prev+2;
    const old=d.date<today, ended=e=>old||isPast(e);
    const items=d.entries.map(i=>events.get(i)).filter(e=>!filter||e.type===filter);
    const current=items.filter(e=>!ended(e)), past=items.filter(ended);
    const future=current.filter(e=>!e.flex && !running(e)), live=current.filter(e=>!e.flex && running(e)).sort(byRank);
    const group=(part,title)=>part.length?((title?'<h3>'+title+'</h3>':'')+part.map(e=>card(e)).join('')):'';
    const shortcuts=done=>only((d.focus||[]).filter(([id])=>ended(events.get(id))===done),([id,t])=>eventLink(id,t));
    const info=old?'已结束':d.date===today?'今天 · '+week(d.date):week(d.date);
    const picks=live.filter(e=>e.essential||saved.has(e.id)).sort((a,b)=>byRank(a,b)||b.startAt-a.startAt);
    const nextPick=future.find(e=>e.essential||saved.has(e.id));
    const highlights=picks.filter((e,i)=>!i || (e.rank>0 && e.rank===picks[0].rank && e.startAt===picks[0].startAt))
      .map(e=>'现在 · '+e.title+' · '+e.place);
    if(nextPick)highlights.push('下一场 · '+nextPick.start+' '+nextPick.title+' · '+nextPick.place);
    const tip=d.date===today && highlights.length?highlights.map(esc).join('<br>'):esc(d.tip);
    const archive=past.length||shortcuts(true)?'<details class="archive" id="archive-'+d.date+'"'+(old?' open':'')+'><summary>'+(past.some(e=>e.startOnly)?'已过时间':'已结束')+' · '+past.length+' 项</summary><div class="quick">'+shortcuts(true)+'</div>'+past.map(e=>card(e,old)).join('')+'</details>':'';
    return '<section class="day'+(old?' old-day':'')+'" id="date-'+d.date+'"><span class="day-info">'+firstDate(d.date)+' · '+info+'</span><h2>'+esc(d.title)+'</h2>'+
      (!old && (d.date!==today||highlights.length||!past.length)?'<p class="tip">'+tip+'</p>':'')+
      (!old?'<div class="quick">'+shortcuts(false)+(d.stay?eventLink(d.stay,'今晚住 '+(events.get(d.stay).short||events.get(d.stay).title)):'')+'</div>':'')+
      group(live,'正在进行')+group(future,live.length||past.length?'接下来':'')+group(current.filter(e=>e.flex),'可灵活安排')+archive+
      (items.length?'':'<p class="empty">这天没有选中类型的安排。<button data-filter="">显示全部</button></p>')+
      (mode==='day'?'<div class="paging">'+(prev>=0?'<a class="pick-day" href="#d-'+model.days[prev].date+'">← 前一天</a>':'')+(next<model.days.length?'<a class="pick-day" href="#d-'+model.days[next].date+'">后一天 →</a>':'')+'</div>':'')+'</section>';
  }
  function calendar() {
    const milestones=only((model.milestones||[]).filter(m=>!isPast(events.get(m[4]))),([date,time,title,note,id])=>'<li>'+eventLink(id,date+' '+time+' · '+title)+'<div class="small">'+esc(note)+'</div></li>');
    return cover()+dates()+tools()+(milestones?'<details class="key-times"><summary>首次参会 · 关键时间</summary><ul>'+milestones+'</ul></details>':'')+
      (mode==='day'?model.days.filter(d=>d.date===active):model.days.slice().sort((a,b)=>Number(a.date<today)-Number(b.date<today))).map(daySection).join('')+'<p class="small">'+esc(model.footnote)+' '+only(model.credits,([l,u])=>https(u)?'<a href="'+esc(https(u))+'" rel="noreferrer" target="_blank">'+esc(l)+'</a> ':'')+'</p>';
  }
  function packPage() {
    const total=model.pack.reduce((n,g)=>n+g.items.length,0);
    return '<div class="section-head"><h2>出发清单</h2><b id="progress">'+packed.size+' / '+total+'</b></div>'+model.pack.map(g=>'<section class="pack-group"><h3>'+esc(g.title)+'</h3>'+g.items.map(([i,l,r])=>
      '<label class="check"><input type="checkbox" data-check="'+i+'"'+(packed.has(i)?' checked':'')+'><span><b>'+esc(l)+'</b><small>'+esc(r)+'</small></span></label>').join('')+'</section>').join('');
  }
  function draw() {
    $('#tabs').querySelectorAll('button').forEach(b=>{if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    if(tab==='pack')app.innerHTML=packPage();
    else if(tab==='saved'){
      const list=[...saved].map(i=>events.get(i)).filter(Boolean).sort((a,b)=>byTime(a,b)||(dayOf.get(a.id)||'').localeCompare(dayOf.get(b.id)||'') || String(a.start||'').localeCompare(String(b.start||'')) || byRank(a,b));
      app.innerHTML='<div class="section-head"><h2>我想去的场次</h2></div>'+(list.length?list.map(e=>'<div class="small">'+esc(dayOf.get(e.id)||'')+'</div>'+card(e)).join(''):'<p class="empty">在活动详情里点「加入想去」，就能在这里找到。</p>');
    }else app.innerHTML=calendar();
  }
  function gotoDay(scroll) {
    const target=document.getElementById('date-'+active);
    if(scroll&&target)target.scrollIntoView({block:'start'});
  }
  function route() {
    if(!model)return;
    const hash=location.hash.slice(1), eventId=hash.startsWith('e-')?hash.slice(2):'';
    if(eventId && events.has(eventId)){
      tab='calendar';
      const e=actual(events.get(eventId));
      const date=dayOf.get(eventId)||active;
      $('#tabs').querySelectorAll('button').forEach(b=>{if(b.dataset.tab==='calendar')b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
      app.innerHTML='<p><a class="pick-day" href="#d-'+date+'">← 返回当天行程</a></p><section class="day '+e.type+'">'+chip(e)+'<h2>'+esc(e.title)+'</h2><p>'+esc(e.core)+'</p>'+details(e)+'</section>';
      window.scrollTo(0,0);return;
    }
    const key=hash.startsWith('d-')?hash.slice(2):'';
    if(key && model.days.some(d=>d.date===key))active=key;
    tab=hash==='pack'||hash==='saved'?hash:'calendar';
    draw();
    if(key)requestAnimationFrame(()=>gotoDay(true));else window.scrollTo(0,0);
  }
  function navigate(hash) { if(location.hash==='#'+hash)route();else location.hash=hash; }
  document.addEventListener('toggle',event=>{
    const node=event.target;
    if(!model||!node.matches?.('details[data-event][open]'))return;
    const box=node.querySelector(':scope > .detail');
    if(!box.children.length)box.innerHTML=details(actual(events.get(node.dataset.event)));
  }, true);
  document.addEventListener('click',event=>{
    if(event.target.closest('a[href="#top"]')){event.preventDefault();window.scrollTo(0,0);return;}
    const a=event.target.closest('a[href^="#d-"]');
    if(a&&location.hash===a.getAttribute('href')){event.preventDefault();gotoDay(true);return;}
    const b=event.target.closest('button');
    if(!b)return;
    if(b.id==='choose'){picker.hidden=false;app.hidden=true;$('#cancel-import').hidden=false;window.scrollTo(0,0);return;}
    if(b.id==='cancel-import'){picker.hidden=true;app.hidden=false;return;}
    if(!model)return;
    if(b.hasAttribute('data-tab')){navigate(b.dataset.tab);return;}
    if(b.hasAttribute('data-mode')){mode=b.dataset.mode;tab='calendar';draw();return;}
    if(b.hasAttribute('data-filter')){filter=b.dataset.filter;draw();return;}
    if(b.hasAttribute('data-save')){
      const i=b.dataset.save;
      if(saved.has(i))saved.delete(i);else saved.add(i);
      if(!write(model.id+'.saved',JSON.stringify([...saved])))tell('本次选择已更新，当前浏览器无法保留到下次。');
      if(tab==='saved'){draw();return;}
      for(const target of app.querySelectorAll('[data-save="'+i+'"]')){target.setAttribute('aria-pressed',String(saved.has(i)));target.textContent=saved.has(i)?'♥ 已加入想去':'♡ 加入想去';}
    }
  });
  document.addEventListener('change',async ev=>{
    const b=ev.target;
    if(b.id==='file'){
      const f=b.files?.[0]; if(!f)return;
      try{ if(f.size>MAX)throw Error('请选择小于 6 MB 的单份日历。');const m=validate(parseFile(await f.text()));history.replaceState(null,'',location.pathname);use(m,true); }
      catch(err){tell(err instanceof SyntaxError?'文件格式不正确，请重新选择日历。':err.message);}
      b.value='';return;
    }
    if(b.hasAttribute('data-check')){
      if(b.checked)packed.add(b.dataset.check);else packed.delete(b.dataset.check);
      if(!write(model.id+'.packed',JSON.stringify([...packed])))tell('本次勾选已更新，当前浏览器无法保留到下次。');
      $('#progress').textContent=packed.size+' / '+model.pack.reduce((n,g)=>n+g.items.length,0);
    }
  });
  async function importBookmark() {
    const fragment=location.hash.slice(9);
    history.replaceState(null,'',location.pathname+location.search);
    try{use(validate(await unpack(fragment)),true);}
    catch(err){tell(err instanceof SyntaxError?'日历格式有误，请从文件打开。':err.message);}
  }
  window.addEventListener('hashchange',()=>{
    if(location.hash.startsWith('#package='))void importBookmark();
    else route();
  });
  (async()=>{
    try{
      if(location.hash.startsWith('#package=')){
        await importBookmark();
      }else{
        const embedded=document.getElementById('pocket-agenda-data');
        const prior=storage(PACKAGE);
        if(embedded)use(JSON.parse(embedded.textContent),false);
        else if(prior)use(JSON.parse(prior),false);
      }
    }catch(err){tell(err instanceof SyntaxError?'日历格式有误，请重新从文件打开。':err.message);}
    if(window.isSecureContext && /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator){
      try{await navigator.serviceWorker.register('./sw.js');}
      catch{if(model)tell('本次可以浏览。离线时请打开保存在 iCloud 的日历文件。');}
    }
  })();
})();
