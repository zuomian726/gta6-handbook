/* The public reading edition is a static document. No remote storage or analytics. */
(() => {
'use strict';
const $ = (sel,base=document) => base.querySelector(sel);
const $$ = (sel,base=document) => [...base.querySelectorAll(sel)];
const id = key => document.getElementById(key);
const html = document.documentElement;
const shelf=id('shelf'), panel=id('panel'), menu=id('menu'), search=id('query');
const key='leonida.guide.v1', sections=$$('.chapter'), navigation=$$('#shelf nav a');
const listNames=Object.fromEntries(sections.map(s=>[s.id,s.dataset.name]));
const node=(tag,text,cls='')=>{
    const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;
};
function unpack(s){try{return decodeURIComponent(s)}catch{return ''}}
const fold = s=>String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/’/g,"'").toLowerCase();
const tokens=q=>fold(q.slice(0,120)).trim().split(/\s+/).filter(Boolean);
let active='cover', toastTimer, scrollTimer, tocFocus=null, typingTimer, lastY=0, loadingPlaces;
let manualMove=false, scope='all', extraHits=0, data=[], lookup=[], offset=0, searchToken=0;
let placeById=new Map(), filtered=[], catalog=[], pinOptions={}, areaOptions={};
const bySearchID=new Map();
let persist=true, clearPending=false;
const empty=()=>({type:'md',theme:'system',read:'cover',marks:[],done:[],visited:[]});
let saved=empty();
try{
 const prior=JSON.parse(localStorage.getItem(key) || 'null');
 if(prior && typeof prior==='object'){
    saved.theme=['light','dark','system'].includes(prior.theme)?prior.theme:'system';
    saved.type=['sm','md','lg'].includes(prior.type)?prior.type:'md';
    saved.read=typeof prior.read==='string'&&Object.hasOwn(listNames,prior.read)?prior.read:'cover';
    if(typeof prior.spot==='string' && prior.spot.length<=120)saved.spot=prior.spot;
    for(const [field,selector] of [['marks','[data-star]'],['done','[data-check]']]){
        const valid=new Set($$(selector).map(b=>b.dataset.star||b.dataset.check));
        if(Array.isArray(prior[field]))saved[field]=[...new Set(prior[field].filter(k=>valid.has(k)))];
    }
    if(Array.isArray(prior.visited))saved.visited=[...new Set(prior.visited.slice(0,12000).filter(k=>typeof k==='string'&&/^pin-[\w-]{1,140}$/.test(k)))];
 }
}catch{persist=false}
function toast(msg){
 id('toast').textContent=msg;id('toast').hidden=false;clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>id('toast').hidden=true,2300);
}
function store(){
 try{ if(!clearPending)localStorage.setItem(key,JSON.stringify(saved)) }
 catch{persist=false}
}
const prefersDark=matchMedia('(prefers-color-scheme: dark)');
function appearance(){
 html.dataset.palette=saved.theme==='system'?(prefersDark.matches?'dark':'light'):saved.theme;
 html.dataset.size=saved.type;
 $('meta[name="theme-color"]').content=html.dataset.palette==='dark'?'#0f1e21':'#f9f8f3';
 $$('[data-type]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.type===saved.type));
 $$('[data-theme]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.theme===saved.theme));
}
prefersDark.addEventListener?.('change',appearance);
function toggleToc(show){
 if(show && innerWidth>930) return;
 document.body.classList.toggle('show-toc',show);
 $('.shade').hidden=!show;
 menu.setAttribute('aria-expanded',String(show));
 for(const item of [$('.mast'),$('#pages'),$('#totop')])item.inert=show;
 if(show){
    tocFocus=document.activeElement;
    const link=$('a[aria-current=true]',shelf) || $('a',shelf);
    link.focus({preventScroll:true});link.scrollIntoView({block:'nearest'});
 }else if(tocFocus){tocFocus.focus({preventScroll:true});tocFocus=null}
}
function track(){
 const top=$('.mast').offsetHeight+Math.min(innerHeight*.2,138);
 let current='cover';
 for(const section of sections){if(section.getBoundingClientRect().top<=top)current=section.id;else break}
 if(scrollY>=html.scrollHeight-innerHeight-6 && scrollY>300)current='rights';
 if(current!==active || !navigation[0].hasAttribute('aria-current')){
    if(current==='cover' && active!==current)renderResume();
    active=current;
    id('section-name').textContent=listNames[active];
    for(const a of navigation){
        a.setAttribute('aria-current',String(a.dataset.chapter===active));
        if(a.dataset.chapter===active && innerWidth>930){
            const y=a.offsetTop;
            if(y<shelf.scrollTop+32 || y>shelf.scrollTop+shelf.clientHeight-70) shelf.scrollTop=Math.max(0,y-shelf.clientHeight*.42);
        }
    }
 }
 const height=Math.max(1,html.scrollHeight-innerHeight);
 id('progressbar').style.setProperty('--progress',Math.max(0,Math.min(100,scrollY/height*100))+'%');
 id('totop').hidden=scrollY<840;
 if(!manualMove && !clearPending && scrollY>0 && Math.abs(lastY-scrollY)>5 && active!=='cover'){
    clearTimeout(scrollTimer);lastY=scrollY;
    scrollTimer=setTimeout(()=>noteReading(id(active)),250);
 }
}
function setMark(button){
 let chosen=saved.marks.includes(button.dataset.star);
 button.setAttribute('aria-pressed',String(chosen));
 button.title=chosen?'移除书签':'添加书签';
 button.setAttribute('aria-label',button.title);
}
function mark(key){
 if(saved.marks.includes(key))saved.marks=saved.marks.filter(k=>k!==key);
 else saved.marks.unshift(key);
 clearPending=false;store();
 $$('[data-star]').forEach(b=>{if(b.dataset.star===key)setMark(b)});
 toast(persist?(saved.marks.includes(key)?'已加入书签':'已移除书签'):'当前浏览器只保留本次阅读的书签');
}
function hit(title,subtitle,target){
 const a=node('a',title,'hit');a.href='#'+target;
 if(subtitle)a.append(node('span',subtitle));return a;
}
function showMarks(){
 const list=id('mark-list');list.replaceChildren();
 if(!saved.marks.length)list.append(node('p','还没有书签。','smallnote'));
 for(const key of saved.marks){
    const e=id(key);if(!e)continue;
    const title=e.dataset.title || e.dataset.name;
    if(!title)continue;
    const d=node('div','');
    d.append(hit(title,e.dataset.name?'章节':e.closest('.chapter').dataset.name,key));
    const b=node('button','移除');b.addEventListener('click',()=>{mark(key);showMarks()});d.append(b);list.append(d);
 }
}
function updateChecks(s){
 if(!s)return;
 const checkboxes=$$('[data-check]',s),left=$('[data-unchecked]',s),only=left.getAttribute('aria-pressed')==='true';
 for(const b of checkboxes)b.closest('.step').hidden=b.checked && only;
 $('[data-score]',s).textContent=checkboxes.filter(b=>b.checked).length+' / '+checkboxes.length;
 for(const group of $$('details.spoiler',s)){
   const visible=$$('.step:not([hidden])',group).length;
   $('.more',group).textContent=only?'余 '+visible+' 项':visible+' 项';
 }
 const op=$('[data-openall]',s);
 if(op)op.textContent=$$('details.spoiler',s).every(d=>d.open)?'收起全部':'展开全部';
}
function scoreAll(){
 for(const b of $$('[data-check]'))b.checked=saved.done.includes(b.dataset.check);
 for(const el of $$('[data-score]'))updateChecks(el.closest('.chapter'));
}
function openPanel(name,caption){
 const labels={searchpane:'搜索全书',prefs:'阅读设置',marks:'我的书签',sourcecard:'参考文献',confirm:'清除阅读记录？','import-preview':'确认导入阅读记录'};
 for(const section of $$('section',panel))section.hidden=section.id!==name;
 id('paneltitle').textContent=caption||labels[name];
 if(!panel.open)panel.showModal();
 panel.scrollTop=0;document.body.style.overflow='hidden';
 if(name==='searchpane'){search.focus();search.select();runSearch()}
 if(name==='marks')showMarks();
 if(name==='confirm')id('leave').focus();
}
function closePanel(){
 if(!panel.open)return;
 panel.close();
 // Restore page width before measuring the destination, including non-overlay scrollbars.
 document.body.style.overflow='';
}
panel.addEventListener('close',()=>{
 if(panel.open)return;
 document.body.style.overflow='';searchToken++;clearTimeout(typingTimer);
 id('results').replaceChildren();citationCard.replaceChildren();pendingImport=null;
});
panel.addEventListener('click',ev=>{if(ev.target===panel){const r=panel.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)closePanel()}});
let revealFrame;
function cancelReveal(){
 if(revealFrame!==undefined)cancelAnimationFrame(revealFrame);
 revealFrame=undefined;
 manualMove=false;
 clearTimeout(scrollTimer);
}
function reveal(e,flash=false){
 if(!e)return;
 // Only the latest destination may realign the viewport or save a reading position.
 cancelReveal();
 const s=e.closest('.chapter');
 const filters=s && $('[data-unchecked]',s);
 if(e.hidden && filters){filters.setAttribute('aria-pressed','false');updateChecks(s)}
 let d=e.closest('details');
 while(d){
    if(d!==e || e.classList.contains('spoiler') || e.classList.contains('collection'))d.open=true;
    d=d.parentElement.closest('details');
 }
 manualMove=true;
 e.scrollIntoView({block:'start',behavior:'instant'});
 const alignedY=scrollY;
 if(flash){e.classList.remove('lit');void e.offsetWidth;e.classList.add('lit')}
 revealFrame=requestAnimationFrame(()=>{
    revealFrame=undefined;
    if(!e.isConnected){manualMove=false;return}
    if(Math.abs(alignedY-scrollY)>4){manualMove=false;lastY=alignedY;track();return}
    if(e.getBoundingClientRect().top<$('.mast').offsetHeight-2)e.scrollIntoView({block:'start'});
    track();manualMove=false;lastY=scrollY;
    noteReading(s,e);
 });
}
// The first map response may arrive after the reader has turned to an appendix.
// Only compensate for a shift the browser hasn't already anchored. Measuring
// the current view also preserves a manual scroll made during the download.
function finishPlaces(change){
 const lookupBox=id('lookup'),edge=lookupBox.getBoundingClientRect().bottom;
 const above=edge<=$('.mast').getBoundingClientRect().bottom;
 change();
 if(!above)return;
 const shift=lookupBox.getBoundingClientRect().bottom-edge;
 if(Math.abs(shift)>1)window.scrollBy({top:shift,behavior:'instant'});
}
function loadPlaces(){
 if(loadingPlaces)return loadingPlaces;
 loadingPlaces=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='assets/places.js?v=20261227-3';
    script.onload=()=>{
        if(!Array.isArray(window.guidePoints)){reject(new Error('索引不可用'));return}
        data=window.guidePoints;
        for(const el of $$('option',id('kind')))pinOptions[el.value]={label:el.textContent,alias:el.dataset.alias||''};
        for(const el of $$('option',id('area')))areaOptions[el.value]=el.textContent;
        lookup=data.map((row,i)=>{
            const [pin,kind,area,name,x,y,cell,what,cue,near,,detail]=row;
            placeById.set(pin,i);
            bySearchID.set(pin.toLowerCase(),i);
            return fold([name,pin,area,areaOptions[area],pinOptions[kind].label,pinOptions[kind].alias,cell,x,y,what,cue,near,detail].join(' '));
        });
        saved.visited=saved.visited.filter(k=>placeById.has(k));visited=new Set(saved.visited);
        finishPlaces(updatePlaces);resolve(true);
    };
    script.onerror=()=>reject(new Error('地点索引载入失败'));
    if(Array.isArray(window.guidePoints))queueMicrotask(script.onload);else document.head.append(script);
 }).catch(()=>{
    finishPlaces(()=>{id('places-count').textContent='地点数据未载入。可重试或使用下方数据链接。'});
    loadingPlaces=null;return false;
 });
 return loadingPlaces;
}
function matchesPin(i,words){
 return words.every(w=>lookup[i].includes(w) && (!/^[a-j](?:[1-9]|1[0-2])$/.test(w) || data[i][6].toLowerCase()===w));
}
function updatePlaces(){
 if(!lookup.length){loadPlaces();return}
 const phrase=id('place-query').value.trim(),words=tokens(phrase),kind=id('kind').value,area=id('area').value,all=id('show-special').checked,visits=id('visits').value;
 const exact=bySearchID.get(fold(phrase));
 filtered=[];
 for(let i=0;i<data.length;i++){
    const row=data[i];
    if(visits && (visits==='seen')!==visited.has(row[0]))continue;
    if((all||!row[10])&&(!kind||kind===row[1])&&(!area||area===row[2])&&(exact===undefined?matchesPin(i,words):i===exact))filtered.push(i);
 }
 offset=0;paintPlaces();plotResults();
}
function paintPlaces(){
 const host=id('place-list');host.replaceChildren();
 const count=filtered.length, size=10;
 id('places-count').textContent=count.toLocaleString('en-US')+' 条'+(id('show-special').checked?'':' · 标准版');
 for(const index of filtered.slice(offset,offset+size)){
    const [pin,kind,area,name,x,y,cell,what,cue,near,special,detail]=data[index];
    const d=node('details','');d.id=pin;
    const sum=node('summary','');
    sum.append(node('b',cell),node('span',name),node('span',areaOptions[area],'more'),node('i',''));
    d.append(sum);
    const labels=new Set([pinOptions[kind].label,...what.split(' · '),special?'终极版专属':''].filter(Boolean));
    d.append(node('p',[...labels].join(' · ')));
    if(near)d.append(node('p',near));
    if(cue)d.append(node('p','社区线索　'+cue,'clue-label'));
    if(detail)d.append(node('p',detail,'muted'));
    d.append(node('p','X '+x+'　Y '+y+'　·　'+pin,'pinref'));
    const last=node('div','','pin-tools');
    const copy=node('button','复制链接','small');copy.dataset.copy=pin;
    const locate=node('button','在图中查看','small');locate.dataset.locate=pin;
    last.append(visitButton(pin),locate,copy);d.append(last);d.classList.toggle('seen',visited.has(pin));
    host.append(d);
 }
 if(!count)host.append(node('p','没有找到匹配地点。试试重置筛选，或只输入一个地名。','inset'));
 id('current-page').textContent=(count?1+Math.floor(offset/size):0)+' / '+Math.ceil(count/size);
 id('prev').disabled=offset===0;id('next').disabled=offset+size>=count;
}
function movePlaces(direction){
 offset=Math.max(0,Math.min(Math.max(0,Math.floor((filtered.length-1)/10)*10),offset+direction*10));
 paintPlaces();reveal(id('lookup'));
}
function resetPlaceInput(){
 id('place-query').value='';id('kind').value='';id('area').value='';id('show-special').checked=false;id('visits').value='';
}
let moveToken=0;
// In WebKit a closing modal can restore the OLD scroll position a frame after
// .close(). Finish restoring focus before jumping. A newer gesture wins.
async function leaveDialog(){
 const events=new AbortController();
 let interrupted=false;
 for(const type of ['pointerdown','touchstart','wheel','keydown']){
    window.addEventListener(type,()=>{interrupted=true},{capture:true,passive:true,signal:events.signal});
 }
 cancelReveal();
 const closed=new Promise(ready=>panel.addEventListener('close',ready,{once:true}));
 closePanel();
 await closed;
 await new Promise(ready=>requestAnimationFrame(()=>requestAnimationFrame(ready)));
 events.abort();
 return !interrupted && !panel.open;
}
function focusPassage(el){
 if(!el?.isConnected)return;
 if(!el.hasAttribute('tabindex')){
    el.setAttribute('tabindex','-1');
    el.addEventListener('blur',()=>el.removeAttribute('tabindex'),{once:true});
 }
 el.focus({preventScroll:true});
}
async function follow(target,update=true,keyboard=false){
 const token=++moveToken;
 let name=unpack(target.slice(1)),point=name.startsWith('pin-'),filteredAtlas=name.startsWith('atlas?');
 const entry=id(name);
 if(!point && !filteredAtlas && !entry)return;
 if(entry && !point && !entry.closest('main'))return;
 const fromPanel=panel.open;
 if(fromPanel && (!(await leaveDialog()) || token!==moveToken))return;
 toggleToc(false);
 if(update && location.hash!==target){try{history.pushState(null,'',target)}catch{location.hash=target}}
 if(point || filteredAtlas){
    reveal(id('atlas'));
    if(!(await loadPlaces()) || token!==moveToken)return;
    resetPlaceInput();
    if(point){
        const idx=placeById.get(name);if(idx===undefined){toast('没有找到此地点');return}
        id('place-query').value=name;id('show-special').checked=!!data[idx][10];
    }else{
        const p=new URLSearchParams(target.slice(7));
        id('kind').value=p.get('kind')||'';
        id('show-special').checked=p.get('all')==='1';
        id('place-query').value=(p.get('q')||'').slice(0,120);
    }
    updatePlaces();
    if(point && id(name)){id(name).open=true;reveal(id(name),true)}else reveal(id('atlas'));
    if(fromPanel || keyboard)focusPassage(point && id(name) || id('atlas'));
 }else if(name==='cover'){
    cancelReveal();scrollTo(0,0);track();
    if(fromPanel || keyboard)focusPassage(entry);
 }
 else {
    if(name==='atlas'){resetPlaceInput();updatePlaces()}
    reveal(entry,!Object.hasOwn(listNames,name));
    if(fromPanel || keyboard)focusPassage(entry);
 }
}
function buildCatalog(){
 if(catalog.length)return;
 for(const s of sections){
    const cat=s.id==='cover'?'guide':s.dataset.number.match(/[A-E]/)?'reference':'guide';
    const make=(title,id,summary,kind=cat,alias='')=>{
        const hay=fold(title+' '+summary+' '+alias+' '+id+' '+s.dataset.name);
        catalog.push({title,id,hay,kind,chapter:s.dataset.name,pure:fold(title),caption:summary.slice(0,62)});
    };
    make(s.dataset.name,s.id,'第 '+s.dataset.number+' 节');
    for(const el of $$('[data-title]',s)){
        const kind=el.classList.contains('step')?'jobs':cat;
        const title=el.dataset.title;
        const line=[...$$('p,.en,em,li strong',el)].map(p=>p.textContent).join(' ');
        make(title,el.id,line,kind,[el.dataset.alias||'',el.dataset.label||''].join(' '));
    }
    for(const h of $$('.group-title',s)){
        const table=h.nextElementSibling;
        if(!table?.classList.contains('tablebox'))continue;
        for(const row of $$('tbody tr',table)){
            const [action,ps,xbox]=$$('td',row).map(td=>td.textContent);
            make(action,row.id||h.id,ps+'　/　'+xbox,'guide',h.textContent+' '+h.id);
        }
    }
 }
}
async function runSearch(){
 const token=++searchToken, host=id('results'),counter=id('resultcount');
 buildCatalog();
 const query=search.value.trim(),words=tokens(query);
 host.replaceChildren();
 const number=pageNumber(query);
 if(number!==null){browsePaper(number,host,counter);return}
 if(!words.length){
    counter.textContent='常用条目　·　也可输入「第 35 页」按 PDF 页码查找';
    const preset={all:['a02','a21','a23','a14','g19'],guide:['a02','a21','a23','a14','a29'],jobs:['g19','g30','g18','g24'],reference:['media','projects','rights']};
    if(scope==='pin'){
        for(const k of ['火烈鸟','定点跳伞','潜水装备','Vice City'])host.append(hit(k,'打开地点索引','atlas?q='+encodeURIComponent(k)));
    }else for(const key of preset[scope]){
        const item=catalog.find(e=>e.id===key);if(item)host.append(withFolio(item.title,item.chapter,key));
    }
    return;
 }
 let found=catalog.filter(e=>(scope==='all'||e.kind===scope)&&words.every(w=>e.hay.includes(w)));
 const rank=x=>fold(x.id)===fold(query)?-1:x.pure===fold(query)?0:words.every(w=>x.pure.includes(w))?1:2;
 found.sort((a,b)=>rank(a)-rank(b));
 let pins=[];
 if(scope==='all'||scope==='pin'){
    counter.textContent='正在查询地点…';
    if(await loadPlaces()){
        const indexed=bySearchID.get(fold(query));
        pins=indexed===undefined?data.reduce((acc,v,i)=>{if(matchesPin(i,words))acc.push(i);return acc},[]):[indexed];
    }
    if(token!==searchToken)return;
 }
 const count=found.length+pins.length;
 counter.textContent=count?('共 '+count.toLocaleString('en-US')+' 项 · 清单结果可能包含剧情'):'没有找到匹配项，试试更短的词。';
 const cap=24+extraHits;
 let limit=scope==='all' && pins.length?Math.max(12,cap-6):cap;
 const main=found.slice(0,limit);
 for(const item of main){
    let caption=item.chapter;
    if(item.kind!=='jobs' && item.caption)caption+='　·　'+item.caption;
    else if(item.kind==='jobs')caption+='　·　'+item.id.toUpperCase();
    host.append(withFolio(item.title,caption,item.id));
 }
 const addPins=pins.slice(0,Math.min(18,cap-main.length));
 for(const n of addPins){
    const [p,k,area,name,x,y,cell,,,,special]=data[n];
    host.append(withFolio(name,'地点　·　'+areaOptions[area]+'　·　'+pinOptions[k].label+'　·　'+cell+(special?'　·　终极版':''),p));
 }
 if(found.length>main.length){
    const b=node('button','更多文字结果','small');
    b.onclick=()=>{extraHits+=24;runSearch()};host.append(b);
 }
 if(pins.length>addPins.length)host.append(hit('浏览全部 '+pins.length.toLocaleString('en-US')+' 个地点','在地点索引中筛选','atlas?q='+encodeURIComponent(query)+'&all=1'));
}

function askSearch(){extraHits=0;openPanel('searchpane')}
function openMarkList(){openPanel('marks')}
async function copyLink(ref){
 const url=(location.protocol==='file:'?'https://zuomian726.github.io/gta6-handbook/':location.origin+location.pathname)+'#'+encodeURIComponent(ref);
 try{await navigator.clipboard.writeText(url);toast('已复制链接')}
 catch{window.prompt('复制这一节的链接',url)}
}
document.addEventListener('click',event=>{
 const t=event.target instanceof Element ? event.target.closest('button,a,.shade') : null;
 if(!t || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button!==0)return;
 if(t.matches('a[href^="#"]')){
    event.preventDefault();
    const attr=t.getAttribute('href');
    // We override native fragment navigation for sticky headers and closed
    // chapters. Transfer the reading focus too when activated without a mouse.
    // Some engines give Enter a click count of one and no pointer type.
    const keyboard=event.detail===0 || event.pointerType==='' || t.classList.contains('skip');
    if(attr.startsWith('#ref-') && t.closest('.refs') && viewCitation(attr.slice(1),t.closest(passageSelector)||t.closest('.chapter')))return;
    if(t.dataset.kind!==undefined){
        const param=new URLSearchParams({kind:t.dataset.kind,q:t.dataset.q||''});
        follow('#atlas?'+param.toString(),true,keyboard);
    }else if(t.dataset.pin)follow('#'+t.dataset.pin,true,keyboard);
    else follow(attr,true,keyboard);
    return;
 }
 if(t.classList.contains('shade')){toggleToc(false);return}
 if(t.dataset.citations){viewCitation(t.dataset.citations);return}
 if(t.dataset.clue){
    id('kind').value=t.dataset.clue;
    id('place-query').value=t.dataset.word;
    updatePlaces();
    return;
 }
 if(t.dataset.copy){copyLink(t.dataset.copy);return}
 if(t.dataset.star){mark(t.dataset.star);return}
 if(t.dataset.scope){
    scope=t.dataset.scope;extraHits=0;
    $$('[data-scope]').forEach(e=>e.setAttribute('aria-pressed',String(e===t)));runSearch();return;
 }
 if(t.dataset.theme || t.dataset.type){
    clearPending=false;
    if(t.dataset.theme)saved.theme=t.dataset.theme;
    if(t.dataset.type)saved.type=t.dataset.type;
    appearance();store();return;
 }
 if(t.hasAttribute('data-openall')){
    const chapter=t.closest('.chapter'),boxes=$$('details.spoiler',chapter);
    const open=boxes.some(d=>!d.open);
    boxes.forEach(d=>d.open=open);updateChecks(chapter);return;
 }
 if(t.hasAttribute('data-unchecked')){
    t.setAttribute('aria-pressed',String(t.getAttribute('aria-pressed')!=='true'));
    updateChecks(t.closest('.chapter'));return;
 }
 switch(t.id){
    case 'menu':toggleToc(true);break;
    case 'closemenu':toggleToc(false);break;
    case 'search':askSearch();break;
    case 'bookmarks':openMarkList();break;
    case 'settings':openPanel('prefs');break;
    case 'dismiss':case 'leave':closePanel();break;
    case 'purge-settings':case 'purge':openPanel('confirm');break;
    case 'forget':
        clearTimeout(scrollTimer);clearPending=true;
        try{localStorage.removeItem(key)}catch{persist=false}
        saved=empty();appearance();scoreAll();$$('[data-star]').forEach(setMark);
        visited=new Set();if(data.length){resetPlaceInput();updatePlaces()}
        renderResume();
        closePanel();toast('已清除阅读记录');break;
    case 'prev':movePlaces(-1);break;
    case 'next':movePlaces(1);break;
    case 'clear-filters':resetPlaceInput();updatePlaces();break;
 }
});
document.addEventListener('change',ev=>{
 const el=ev.target;
 if(el.dataset.check){
    saved.done=$$('[data-check]:checked').map(b=>b.dataset.check);
    clearPending=false;store();updateChecks(el.closest('.chapter'));
    if(!persist)toast('当前浏览器只保留本次勾选');
 }
 if(['show-special','kind','area','visits'].includes(el.id))updatePlaces();
});
search.addEventListener('input',()=>{
 clearTimeout(typingTimer);extraHits=0;searchToken++;
 typingTimer=setTimeout(runSearch,100);
});
search.addEventListener('keydown',e=>{
 if(e.key==='Enter' && !e.isComposing){
    clearTimeout(typingTimer);
    runSearch().then(()=>{
        if(!panel.open)return;
        if(pageNumber(search.value.trim())!==null)$('#results .hit')?.focus();
        else $('#results .hit')?.click();
    });
 }
 if(e.key==='ArrowDown'){$('#results .hit')?.focus();e.preventDefault()}
});
id('place-query').addEventListener('input',updatePlaces);
$$('details.spoiler').forEach(d=>d.addEventListener('toggle',()=>updateChecks(d.closest('.chapter'))));
document.addEventListener('keydown',e=>{
 if(e.isComposing)return;
 if(e.key==='Escape' && document.body.classList.contains('show-toc')){toggleToc(false);return}
 if((e.key==='k' && (e.ctrlKey||e.metaKey)) || (e.key==='/' && !panel.open && !e.target.matches('input,select,textarea'))){
    e.preventDefault();toggleToc(false);askSearch();
 }
});
let scheduled=false;
function schedule(){if(!scheduled)requestAnimationFrame(()=>{scheduled=false;track()});scheduled=true}
window.addEventListener('scroll',schedule,{passive:true});
window.addEventListener('resize',()=>{if(innerWidth>930 && document.body.classList.contains('show-toc'))toggleToc(false);schedule()});
window.addEventListener('hashchange',()=>{follow(location.hash||'#cover',false)});
let stateForPrint=[];
window.addEventListener('beforeprint',()=>{
 stateForPrint=$$('main details:not([open]):not(#place-list details),.step[hidden]');
 for(const el of stateForPrint)el.tagName==='DETAILS'?el.open=true:el.hidden=false;
});
window.addEventListener('afterprint',()=>{
 for(const el of stateForPrint)el.tagName==='DETAILS'?el.open=false:el.hidden=true;
 stateForPrint=[];
});
const paperIndex={"total":93,"chapters":{"cover":1,"first":3,"controls":7,"land":11,"cast":13,"story":17,"optional":28,"travel":33,"pastimes":37,"collecting":42,"walks":47,"progress":54,"achievements":60,"support":68,"atlas":72,"media":73,"references":82,"projects":87,"rights":93},"pages":{"a01":3,"a02":3,"a19":4,"a37":4,"a38":4,"a39":5,"a40":5,"a05":5,"a20":6,"a33":6,"b1":7,"b2":7,"b3":7,"b4":7,"b5":7,"b6":7,"b7":7,"b8":7,"b9":8,"b10":8,"b11":8,"b12":8,"b13":8,"b14":8,"b15":8,"b16":8,"b17":8,"b18":8,"b19":8,"b20":8,"b21":8,"b22":8,"b23":8,"b24":8,"b25":8,"b26":8,"b27":8,"b28":8,"b29":9,"b30":9,"b31":9,"b32":9,"b33":9,"b34":9,"b35":9,"b36":9,"b37":9,"b38":9,"b39":9,"b40":9,"b41":9,"b42":9,"b43":10,"b44":10,"b45":10,"b46":10,"b47":10,"b48":10,"b49":10,"b50":10,"b51":10,"b52":10,"b53":10,"b54":10,"r01":11,"r02":11,"r03":12,"r04":12,"r05":12,"r06":12,"a04":13,"a41":13,"a42":14,"p01":14,"p02":14,"p03":15,"p04":15,"p05":15,"p06":15,"p07":16,"p08":16,"a07":17,"a43":17,"m01":18,"m02":18,"m03":18,"m04":18,"m05":18,"m06":18,"m07":18,"m08":18,"m09":18,"m10":19,"m11":19,"m12":19,"m13":19,"m14":19,"m15":19,"m16":19,"m17":19,"m18":19,"m19":20,"m20":20,"m21":20,"m22":20,"m23":20,"m24":20,"m25":20,"m26":20,"m27":21,"m28":21,"m29":21,"m30":21,"m31":21,"m32":21,"m33":21,"m34":21,"m35":21,"m36":22,"m37":22,"m38":22,"m39":22,"m40":22,"m41":22,"m42":22,"m43":22,"m44":22,"m45":22,"m46":23,"m47":23,"m48":23,"m49":23,"m50":23,"m51":23,"m52":23,"m53":23,"m54":23,"m55":24,"m56":24,"m57":24,"m58":24,"m59":24,"m60":24,"m61":24,"m62":24,"m63":24,"m64":25,"m65":25,"m66":25,"m67":25,"m68":25,"m69":25,"m70":25,"m71":25,"m72":25,"m73":25,"m74":26,"m75":26,"m76":26,"m77":26,"m78":26,"m79":26,"m80":26,"m81":26,"m82":26,"m83":26,"m84":27,"m85":27,"m86":27,"m87":27,"m88":27,"m89":27,"m90":27,"m91":27,"a06":28,"s01":28,"s02":28,"s03":28,"s04":28,"s05":29,"s06":29,"s07":29,"s08":29,"s09":29,"s10":29,"s11":29,"s12":29,"s13":29,"s14":30,"s15":30,"s16":30,"s17":30,"s18":30,"s19":30,"s20":30,"s21":30,"s22":31,"s23":31,"s24":31,"s25":31,"s26":31,"s27":31,"s28":31,"s29":31,"s30":31,"s31":32,"s32":32,"s33":32,"s34":32,"s35":32,"s36":32,"s37":32,"s38":32,"a03":33,"a21":34,"a22":34,"a09":34,"a23":35,"a44":35,"a45":35,"a10":36,"a11":36,"a24":36,"a25":37,"a26":37,"a27":38,"a46":38,"a47":39,"a48":39,"a49":39,"a50":40,"a30":40,"a31":40,"a51":41,"a32":41,"a12":42,"a28":42,"a13":43,"a14":43,"a55":43,"a15":44,"a56":44,"a16":44,"a52":45,"a53":45,"a54":45,"a29":46,"a36":46,"walk01":47,"pin-marina-004":47,"pin-waink-landmark-028":47,"pin-card-delights-004":47,"pin-basketball-096":47,"pin-magazine-028":47,"walk02":48,"pin-waink-sculpture-014":48,"pin-L486":48,"pin-ahol-street-art-065":48,"pin-pool-007":48,"pin-marina-007":48,"walk03":49,"pin-waink-curiosity-054":49,"pin-basketball-046":49,"pin-ahol-street-art-062":49,"pin-race-041":49,"pin-mural-001":49,"walk04":50,"pin-fishing-006":50,"pin-L943":50,"pin-basketball-014":50,"pin-hidden-package-094":50,"pin-magazine-005":50,"pin-arcade-007":50,"walk05":51,"pin-L625":51,"pin-L2891":51,"pin-collectible-card-094":51,"pin-hunting-046":51,"pin-fishing-027":51,"pin-waink-curiosity-028":51,"walk06":52,"pin-gas-station-051":52,"pin-waink-curiosity-012":52,"pin-basketball-018":52,"pin-book-swap-001":52,"pin-arcade-004":52,"pin-race-024":52,"walk07":53,"pin-landmark-008":53,"pin-hidden-package-007":53,"pin-race-001":53,"pin-cocaine-flamingo-025":53,"pin-base-jump-002":53,"g01":54,"g02":55,"g03":55,"g04":55,"g05":55,"g06":55,"g07":55,"g08":55,"g09":56,"g10":56,"g11":56,"g12":56,"g13":56,"g14":56,"g15":56,"g16":57,"g17":57,"g18":57,"g19":57,"g20":57,"g21":57,"g22":57,"g23":58,"g24":58,"g25":58,"g26":58,"g27":58,"g28":58,"g29":58,"g30":59,"g31":59,"g32":59,"g33":59,"g34":59,"g35":59,"t01":60,"t02":60,"t03":60,"t04":60,"t05":61,"t06":61,"t08":61,"t09":61,"t10":61,"t11":61,"t12":61,"t13":61,"t16":62,"t18":62,"t19":62,"t20":62,"t21":62,"t22":62,"t23":62,"t24":63,"t26":63,"t27":63,"t28":63,"t29":63,"t32":63,"t33":63,"t34":64,"t35":64,"t36":64,"t37":64,"t38":64,"t39":64,"t41":64,"t42":64,"t43":65,"t44":65,"t45":65,"t46":65,"t47":65,"t48":65,"t49":65,"t50":65,"t51":66,"t52":66,"t53":66,"t54":66,"t55":66,"t07":66,"t14":66,"t15":67,"t17":67,"t25":67,"t30":67,"t31":67,"t40":67,"a17":68,"a57":68,"a34":69,"a60":69,"a08":69,"a35":70,"a58":70,"a59":71,"a18":71,"photo-1":73,"photo-2":73,"photo-3":73,"photo-4":73,"photo-5":73,"photo-6":73,"photo-7":73,"photo-8":73,"photo-9":73,"photo-10":73,"photo-11":73,"photo-12":73,"photo-13":73,"photo-14":73,"photo-15":73,"photo-16":73,"photo-17":74,"photo-18":74,"photo-19":74,"photo-20":74,"photo-21":74,"photo-22":74,"photo-23":74,"photo-24":74,"photo-25":74,"photo-26":74,"photo-27":74,"photo-28":74,"photo-29":74,"photo-30":74,"photo-31":74,"photo-32":74,"photo-33":74,"photo-34":74,"photo-35":74,"photo-36":74,"photo-37":74,"photo-38":74,"photo-39":74,"photo-40":74,"photo-41":74,"photo-42":74,"photo-43":75,"photo-44":75,"photo-45":75,"photo-46":75,"photo-47":75,"photo-48":75,"photo-49":75,"photo-50":75,"photo-51":75,"photo-52":75,"photo-53":75,"photo-54":75,"photo-55":75,"photo-56":75,"photo-57":75,"photo-58":75,"photo-59":75,"photo-60":75,"photo-61":75,"photo-62":75,"photo-63":75,"photo-64":75,"photo-65":75,"photo-66":75,"photo-67":75,"photo-68":75,"photo-69":75,"photo-70":75,"photo-71":76,"photo-72":76,"photo-73":76,"photo-74":76,"photo-75":76,"photo-76":76,"photo-77":76,"photo-78":76,"photo-79":76,"photo-80":76,"photo-81":76,"photo-82":76,"photo-83":76,"photo-84":76,"photo-85":76,"photo-86":76,"photo-87":76,"photo-88":76,"photo-89":76,"photo-90":76,"photo-91":76,"photo-92":76,"photo-93":76,"photo-94":76,"photo-95":76,"photo-96":76,"photo-97":76,"photo-98":76,"photo-99":77,"photo-100":77,"photo-101":77,"photo-102":77,"photo-103":77,"photo-104":77,"photo-105":77,"photo-106":77,"photo-107":77,"photo-108":77,"photo-109":77,"photo-110":77,"photo-111":77,"photo-112":77,"photo-113":77,"photo-114":77,"photo-115":77,"photo-116":77,"photo-117":77,"photo-118":77,"photo-119":77,"photo-120":77,"photo-121":77,"photo-122":77,"photo-123":77,"photo-124":77,"photo-125":77,"photo-126":77,"photo-127":78,"photo-128":78,"photo-129":78,"photo-130":78,"photo-131":78,"photo-132":78,"photo-133":78,"photo-134":78,"photo-135":78,"photo-136":78,"photo-137":78,"photo-138":78,"photo-139":78,"photo-140":78,"photo-141":78,"photo-142":78,"photo-143":78,"photo-144":78,"photo-145":78,"photo-146":78,"photo-147":78,"photo-148":78,"photo-149":78,"photo-150":78,"photo-151":78,"photo-152":78,"photo-153":79,"photo-154":79,"photo-155":79,"photo-156":79,"photo-157":79,"photo-158":79,"photo-159":79,"photo-160":79,"photo-161":79,"photo-162":79,"photo-163":79,"photo-164":79,"photo-165":79,"photo-166":79,"photo-167":79,"photo-168":79,"photo-169":79,"photo-170":79,"photo-171":79,"photo-172":79,"photo-173":79,"photo-174":79,"photo-175":79,"photo-176":79,"photo-177":79,"photo-178":79,"photo-179":79,"photo-180":79,"photo-181":80,"photo-182":80,"photo-183":80,"photo-184":80,"photo-185":80,"photo-186":80,"photo-187":80,"photo-188":80,"photo-189":80,"photo-190":80,"photo-191":80,"photo-192":80,"photo-193":80,"photo-194":80,"photo-195":80,"photo-196":80,"photo-197":80,"photo-198":80,"photo-199":80,"photo-200":80,"photo-201":80,"photo-202":80,"photo-203":80,"photo-204":80,"photo-205":81,"photo-206":81,"photo-207":81,"photo-208":81,"photo-209":81,"photo-210":81,"photo-211":81,"photo-212":81,"photo-213":81,"photo-214":81,"photo-215":81,"photo-216":81,"photo-217":81,"photo-218":81,"photo-219":81,"photo-220":81,"photo-221":81,"photo-222":81,"photo-223":81,"photo-224":81,"photo-225":81,"photo-226":81,"photo-227":81,"photo-228":81,"photo-229":81,"ref-launch":82,"ref-people":82,"ref-gallery":82,"ref-artwork":82,"ref-video":82,"ref-media":82,"ref-launchphotos":82,"ref-preload":82,"ref-settings":82,"ref-audio":82,"ref-update":82,"ref-cash":82,"ref-edition":82,"ref-account":82,"ref-rights":82,"ref-output":83,"ref-games":83,"ref-ppstory":83,"ref-miss":83,"ref-miss2":83,"ref-cn":83,"ref-chinese":83,"ref-pc":83,"ref-vgc":83,"ref-check":83,"ref-neon":83,"ref-plat":83,"ref-xbox":84,"ref-wiki":84,"ref-pad1":84,"ref-pad2":85,"ref-pad3":85,"ref-save":85,"ref-save2":85,"ref-ride":85,"ref-taxi":85,"ref-switch":85,"ref-vehicles":85,"ref-cars":85,"ref-map":86,"ref-cc":86,"ref-area":86,"ref-regions":86,"ref-local":86,"ref-trans":83,"ref-gps":86,"ref-base":86,"ref-xboxguide":84,"ref-launchdate":82,"ref-features":82,"ref-install":83,"ref-novfix":83,"ref-tips":85,"ref-basics":85,"ref-drive":85,"ref-garage":85,"ref-fuel":85,"ref-workout":85,"ref-fish":85,"ref-species":84,"ref-meditate":84,"ref-db":84,"ref-challenge":84,"ref-gold":84,"ref-jumps":84,"ref-parachute":84,"ref-range":84,"ref-books":84,"ref-diving":84,"ref-phone":85,"ref-call":85,"ref-status":85,"ref-stars":85,"ref-health":85,"ref-armor":85,"ref-sleep":85,"ref-clock":85,"ref-partner":85,"ref-together":85,"ref-focus":86,"ref-retry":83,"ref-retry2":83,"ref-dresser":86,"ref-outfit":86,"ref-trunk":86,"ref-loadout":86,"ref-photo":86,"ref-studio":86,"ref-album":86,"ref-sport":86,"ref-ball":86,"ref-arcade":86,"ref-arcade2":86,"ref-drone":86,"ref-topfun":86,"ref-flamingo":84,"ref-playlist":84,"ref-styles":84,"ref-watch":84,"ref-treasure":84,"ref-divesites":84,"ref-target":84,"ref-bret":84,"ref-ultimate":83,"ref-preorder":83,"ref-radio":83,"ref-key":83,"ref-console":83,"ref-poster":84,"ref-clippings":84,"repo-0-1":87,"repo-1-1":87,"repo-1-2":87,"repo-1-3":87,"repo-1-4":87,"repo-1-5":87,"repo-1-6":87,"repo-1-7":87,"repo-1-8":87,"repo-1-9":87,"repo-1-10":87,"repo-1-11":87,"repo-1-12":87,"repo-1-13":87,"repo-2-1":88,"repo-2-2":88,"repo-2-3":88,"repo-2-4":88,"repo-2-5":88,"repo-2-6":88,"repo-2-7":88,"repo-2-8":88,"repo-2-9":88,"repo-2-10":88,"repo-2-11":88,"repo-3-1":88,"repo-3-2":88,"repo-3-3":88,"repo-3-4":88,"repo-3-5":88,"repo-3-6":88,"repo-3-7":88,"repo-3-8":88,"repo-3-9":88,"repo-3-10":88,"repo-3-11":88,"repo-3-12":88,"repo-3-13":88,"repo-3-14":88,"repo-3-15":88,"repo-3-16":89,"repo-3-17":89,"repo-3-18":89,"repo-3-19":89,"repo-3-20":89,"repo-3-21":89,"repo-3-22":89,"repo-3-23":89,"repo-3-24":89,"repo-3-25":89,"repo-3-26":89,"repo-3-27":89,"repo-3-28":89,"repo-3-29":89,"repo-3-30":89,"repo-3-31":89,"repo-3-32":89,"repo-3-33":89,"repo-3-34":89,"repo-3-35":89,"repo-3-36":89,"repo-3-37":89,"repo-3-38":89,"repo-3-39":89,"repo-3-40":89,"repo-3-41":89,"repo-3-42":89,"repo-3-43":89,"repo-3-44":89,"repo-3-45":89,"repo-3-46":89,"repo-3-47":90,"repo-3-48":90,"repo-3-49":90,"repo-3-50":90,"repo-3-51":90,"repo-3-52":90,"repo-4-1":90,"repo-4-2":90,"repo-4-3":90,"repo-4-4":90,"repo-4-5":90,"repo-4-6":90,"repo-4-7":90,"repo-4-8":90,"repo-4-9":90,"repo-4-10":90,"repo-4-11":90,"repo-4-12":90,"repo-4-13":90,"repo-4-14":90,"repo-4-15":90,"repo-4-16":90,"repo-4-17":90,"repo-4-18":90,"repo-5-1":90,"repo-5-2":91,"repo-5-3":91,"repo-5-4":91,"repo-5-5":91,"repo-5-6":91,"repo-5-7":91,"repo-5-8":91,"repo-5-9":91,"repo-5-10":91,"repo-6-1":91,"repo-6-2":91,"repo-6-3":91,"repo-6-4":91,"repo-6-5":91,"repo-6-6":91,"repo-6-7":91,"repo-6-8":91,"repo-6-9":91,"repo-6-10":91,"repo-6-11":91,"repo-6-12":91,"repo-6-13":91,"repo-6-14":91,"repo-6-15":91,"repo-6-16":91,"repo-6-17":91,"repo-6-18":91,"repo-6-19":91,"repo-6-20":92,"repo-7-1":92,"repo-7-2":92,"repo-7-3":92,"repo-7-4":92,"repo-7-5":92,"repo-7-6":92,"repo-7-7":92,"repo-7-8":92,"repo-7-9":92,"repo-7-10":92,"repo-8-1":92,"repo-8-2":92,"repo-8-3":92,"repo-8-4":92,"repo-9-1":92,"repo-9-2":92,"repo-9-3":92,"repo-9-4":92,"repo-9-5":92,"repo-9-6":92,"repo-9-7":92}};
/* The same item IDs also locate the printed page. Only this edition's page numbers are embedded. */
function pageNumber(query){
 const m=fold(query).match(/^(?:(?:pdf\s*|p\.\s*)(\d+)(?:\s*页)?|第\s*(\d+)\s*页|(\d+)\s*页)$/);
 return m?Number(m[1]||m[2]||m[3]):null;
}
function printLink(number,label='PDF'){
 const link=node('a',label+' 第 '+number+' 页','page-jump');
 link.href=$('.mast .download').href.split('#')[0]+'#page='+number;
 link.target='_blank';link.rel='noopener noreferrer';
 link.setAttribute('aria-label','新窗口打开'+label+'第 '+number+' 页');
 return link;
}
function withFolio(title,subtitle,code){
 const main=hit(title,subtitle,code);
 const page=paperIndex.pages[code]||paperIndex.chapters[code];
 if(!Number.isInteger(page))return main;
 const row=node('div','','paper-hit'),side=node('div','','paper-numbers');
 row.append(main,side);
 side.append(printLink(page));
 if(paperIndex.album?.[code])side.append(printLink(paperIndex.album[code],'图册'));
 return row;
}
function turnTo(number){
 const max=paperIndex.total;
 number=Math.max(1,Math.min(max,number));
 search.value='第 '+number+' 页';
 extraHits=0;
 if(!panel.open)askSearch();
 else{
    panel.scrollTop=0;runSearch();search.focus({preventScroll:true});search.select();
 }
}
function allScopes(){
 scope='all';
 $$('[data-scope]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.scope===scope)));
}
function browsePaper(number,host,counter){
 const max=paperIndex.total;
 if(!Number.isInteger(number)||number<1||number>max){
    counter.textContent='这份 PDF 共 '+max+' 页。输入「第 7 页」或「PDF 7」试试。';
    return;
 }
 const short=page=>node('button',page,'small');
 const bar=node('div','','turn-pages');
 const change=(label,step)=>{
    const b=short(label);
    b.disabled=number+step<1||number+step>max;
    b.addEventListener('click',()=>turnTo(number+step));
    return b;
 };
 bar.append(change('上一页',-1),printLink(number),change('下一页',1));
 const map=new Map(catalog.map(s=>[s.id,s]));
 const picks=[];
 const chapters=Object.entries(paperIndex.chapters);
 const chapter=chapters.filter(([,start])=>start<=number).at(-1)[0];
 const chapterName=chapter==='localgallery'?'本机图册':number===2?'全书目录':listNames[chapter];
 for(const [key,page] of Object.entries(paperIndex.pages)){
   if(page!==number)continue;
   if(key.startsWith('pin-')){
     const link=$('#walks [data-pin="'+key+'"]');
     if(!link)continue;
     const trip=link.closest('.trip');
     picks.push({id:key,title:$('strong',link.parentElement).textContent,sub:(trip?.dataset.title||'路线站点')+'　·　'+link.textContent+'　·　在地图上打开',kind:'pin'});
     continue;
   }
   const row=map.get(key);
   if(!row)continue;
   const target=id(key),spoiler=target.closest('details.spoiler');
   let sub=row.chapter+'　·　'+key.toUpperCase();
   if(target.matches('tr'))sub=row.caption;
   if(spoiler)sub=row.chapter+'　·　点击展开条目';
   picks.push({id:key,title:spoiler?passageName(target):row.title,sub,kind:row.kind});
 }
 if(paperIndex.album)for(const [key,page] of Object.entries(paperIndex.album)){
    if(page===number&&map.has(key))picks.push({id:key,title:map.get(key).title,sub:'图册　·　打开图源后可点「本机看图」',kind:'reference'});
 }
 if(!picks.length){
    picks.push({id:chapter,title:chapterName,sub:number===2?'返回封面与导读':'在单页中打开',kind:['atlas','rights'].includes(chapter)?'reference':'guide'});
 }
 const shown=picks.filter(item=>scope==='all'||item.kind===scope);
 counter.textContent=chapterName+'　·　'+number+' / '+max+' 页　·　'+shown.length+' 项';
 host.append(bar);
 if(!shown.length){
    const reset=short('查看本页全部 '+picks.length+' 项');
    reset.addEventListener('click',()=>{allScopes();turnTo(number)});
    host.append(reset);
 }
 for(const item of shown)host.append(hit(item.title,item.sub,item.id));
 host.append(node('p','本版共 '+max+' 页。输入「第 35 页」或「PDF 35」反查条目。若阅读器忽略页码链接，请手动跳至对应页。PDF 中会显示任务标题。','smallnote paper-tip'));
}
id('open-pages')?.addEventListener('click',()=>{allScopes();turnTo(paperIndex.chapters.controls)});

/* The optional local cursor is a stable section ID, never search text or a pixel offset.
   Keep exported chapter IDs compatible with native and older file readers. */
const passageSelector='.topic[id],.step[id],.trip[id],.group-title[id],.record[id],table.buttons tbody tr[id]';
function safePassage(chapter,key){
 if(!chapter||typeof key!=='string'||!key||key.length>120)return;
 const el=id(key);
 return el?.matches(passageSelector) && el.closest('.chapter')===chapter ? el : undefined;
}
function passageName(el){
 if(el.matches('table.buttons tbody tr'))return $('td',el)?.textContent||'';
 if(el.closest('details.spoiler')){
    const labels={m:'主线',s:'支线',t:'成就'};
    return (labels[el.id[0]]||'项目')+' '+el.id.slice(1)+'（含剧透）';
 }
 return el.dataset.title||el.dataset.name||$('h3',el)?.textContent||'';
}
function noteReading(chapter,item){
 if(!chapter || clearPending || chapter.id==='cover' || !Object.hasOwn(listNames,chapter.id))return;
 if(!item){
    const line=$('.mast').offsetHeight+Math.min(150,innerHeight*.21);
    for(const e of $$(passageSelector,chapter)){
      const r=e.getBoundingClientRect();
      if(!r.height)continue;
      if(r.top>line)break;
      if(r.bottom>=line-110 || e.matches('.group-title'))item=e;
    }
 }
 const selected=safePassage(chapter,item?.id);
 const spot=selected?.id||'';
 if(saved.read===chapter.id && saved.spot===spot)return;
 saved.read=chapter.id;saved.spot=spot;store();
}
function renderResume(){
 const resume=id('resume'),chapter=id(saved.read);
 resume.replaceChildren();resume.hidden=!chapter||saved.read==='cover';
 if(resume.hidden)return;
 const passage=safePassage(chapter,saved.spot);
 const label=passage && passageName(passage);
 const link=node('a','接着上次阅读　·　'+listNames[saved.read]+(label?' / '+label:'')+' →');
 link.href='#'+(passage||chapter).id;
 resume.append(link);
}
/* Footnotes stay as ordinary links without script. When enhanced, readers can inspect
   sources without losing their place, or find other passages citing the same work. */
const sourceReaders=new Map();
const citationCard=node('section','');
citationCard.hidden=true;
citationCard.id='sourcecard';
panel.append(citationCard);
for(const link of $$('#pages .refs a[href^="#ref-"]')){
 const key=link.getAttribute('href').slice(1);
 const entry=id(key),chapter=link.closest('.chapter');
 if(!entry?.matches('#references .record') || !chapter)continue;
 const origin=link.closest(passageSelector)||chapter;
 if(!sourceReaders.has(key))sourceReaders.set(key,new Set());
 sourceReaders.get(key).add(origin);
 link.setAttribute('aria-haspopup','dialog');
 link.setAttribute('aria-label','参考文献 '+link.textContent+' '+entry.dataset.title);
}
for(const [key,readers] of sourceReaders){
 const entry=id(key),button=node('button','文中引用 · '+readers.size+' 处','cited screen');
 button.type='button';button.dataset.citations=key;
 button.setAttribute('aria-label','文中引用 · '+readers.size+' 处，查看引用《'+entry.dataset.title+'》的条目');
 button.setAttribute('aria-haspopup','dialog');
 $('em',entry).after(button);
}
function viewCitation(key,origin){
 const readers=sourceReaders.get(key),entry=id(key);
 if(!readers?.size||!entry)return false;
 const meta=node('div','','citation-info');
 const position=$('small',entry).textContent;
 meta.append(node('p',$('em',entry).textContent,'smallnote'),node('h3',entry.dataset.title));
 const external=$('a',entry).cloneNode(false);
 external.textContent='打开原文 ↗';
 const links=node('div','','citation-links');
 links.append(external);
 if(origin){
   const ref=node('a','在附录中查看');
   ref.href='#'+entry.id;links.append(ref);
 }
 const leave=node('button',origin?'返回正文':'返回文献','small');
 leave.type='button';leave.addEventListener('click',closePanel);
 links.append(leave);meta.append(links);
 const heading=node('h3','文中引用 · '+readers.size+' 处','citation-count');
 const list=node('div','','citation-entries');
 for(const passage of readers){
   const section=passage.closest('.chapter');
   const subtitle=passage===section?'章节导读':'第 '+section.dataset.number+' 章 · '+section.dataset.name;
   const item=hit(passageName(passage),subtitle,passage.id);
   if(passage===origin){
      item.setAttribute('aria-current','location');
      item.append(node('span','正在阅读','from-here'));
   }
   list.append(item);
 }
 citationCard.replaceChildren(meta,heading,list);
 openPanel('sourcecard','参考文献 '+position);
 id('dismiss').focus({preventScroll:true});
 return true;
}

/* Local progress export. Parse only known IDs and merge only after showing the incoming counts. */
let pendingImport,visited=new Set(saved.visited);
const setTip=s=>{id('file-help').textContent=s};
const progressData=()=>({format:'leonida.reading',schema:1,type:saved.type,theme:saved.theme,read:saved.read,marks:saved.marks,done:saved.done,visited:saved.visited});
id('save-file').addEventListener('click',()=>{
 const file=new Blob([JSON.stringify(progressData(),null,2)+'\n'],{type:'application/json;charset=utf-8'});
 const link=document.createElement('a');
 link.href=URL.createObjectURL(file);link.download='Leonida-reading.json';
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 setTip('已生成备份。请在下载文件中查找 Leonida-reading.json。');
});
id('open-file').addEventListener('click',()=>id('read-file').click());
id('read-file').addEventListener('change',async ev=>{
 const file=ev.target.files?.[0];ev.target.value='';pendingImport=null;
 if(!file)return;
 if(file.size>1800000){setTip('文件过大。请选择从手册导出的 JSON 文件。');return}
 try {
    const input=JSON.parse(await file.text());
    if(!input||input.format!=='leonida.reading'||input.schema!==1)throw Error();
    const {type,theme,read,marks,done,visited:places}=input;
    if(!['sm','md','lg'].includes(type)||!['system','light','dark'].includes(theme)||typeof read!=='string'||!Object.hasOwn(listNames,read))throw Error();
    const allMarks=new Set($$('[data-star]').map(b=>b.dataset.star)),allTasks=new Set($$('[data-check]').map(b=>b.dataset.check));
    const valid=(array,known)=>Array.isArray(array)&&array.length<=known.size&&array.every(k=>typeof k==='string' && known.has(k));
    if(!valid(marks,allMarks)||!valid(done,allTasks)||!Array.isArray(places))throw Error();
    if(places.length && !await loadPlaces()){setTip('地点索引尚未加载，原记录已保留。请稍后重试。');return}
    if(!valid(places,placeById))throw Error();
    if(!panel.open || id('prefs').hidden)return;
    pendingImport={type,theme,read,marks:[...new Set(marks)],done:[...new Set(done)],visited:[...new Set(places)]};
    id('incoming').textContent='备份含 '+pendingImport.marks.length+' 个书签、'+pendingImport.done.length+' 条勾选、'+pendingImport.visited.length+' 个地点打卡。阅读位置为「'+listNames[read]+'」。';
    openPanel('import-preview');id('abort-file').focus();
 }catch{setTip('无法识别这份记录。请使用手册导出的 JSON 备份，当前内容未改变。')}
});
id('abort-file').addEventListener('click',()=>{pendingImport=null;openPanel('prefs');setTip('已取消导入。')});
id('apply-file').addEventListener('click',()=>{
 if(!pendingImport)return;
 clearTimeout(scrollTimer);
 for(const k of ['done','marks','visited'])pendingImport[k]=[...new Set([...pendingImport[k],...saved[k]])];
 saved=pendingImport;pendingImport=null;visited=new Set(saved.visited);
 clearPending=false;store();appearance();scoreAll();$$('[data-star]').forEach(setMark);if(data.length)updatePlaces();
 renderResume();closePanel();toast(persist?'已合并阅读记录':'仅在本次阅读中合并了记录');
});
function visitButton(pin){
 let yes=visited.has(pin);
 const b=node('button',yes?'已打卡':'标记打卡','small');
 b.dataset.visit=pin;b.setAttribute('aria-pressed',String(yes));return b;
}
function markVisit(pin){
 if(!placeById.has(pin))return;
 const yes=!visited.has(pin);
 yes?visited.add(pin):visited.delete(pin);
 saved.visited=Array.from(visited);clearPending=false;store();
 if(id('visits').value)updatePlaces();
 else{
    for(const btn of $$('[data-visit]'))if(btn.dataset.visit===pin){btn.textContent=yes?'已打卡':'标记打卡';btn.setAttribute('aria-pressed',String(yes))}
    id(pin)?.classList.toggle('seen',yes);visitCount();scheduleMap();
 }
 toast(persist?(yes?'已记录地点':'已取消地点打卡'):'只在本次阅读中更改了打卡');
}
function visitCount(){id('visited-total').textContent='全书已打卡 '+visited.size.toLocaleString('en-US')+' 处'}

/* A relative position chart of the community point cloud. No game tiles, GPS or web SDK. */
const canvas=id('locator'),plot=id('location-plot'),context=canvas.getContext('2d');
let camera={x:400,y:500,z:1},drawn=[],selected=null,renderPending=false,drag=null,plotScale=1,pointLoc=[];
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
function scheduleMap(){
    if(renderPending||plot.hidden)return;
    renderPending=true;requestAnimationFrame(()=>{renderPending=false;drawMap()});
}
function updateChoice(){
    const panel=id('map-focus');panel.replaceChildren();
    if(selected===null||!data[selected])return;
    const [pin,kind,area,name,x,y,cell,what]=data[selected];
    const box=node('div','');box.append(node('strong',name),node('small',[cell,areaOptions[area],pinOptions[kind].label,what].filter(Boolean).join(' · ')));
    const open=node('button','查阅详情','small');open.dataset.selectIndex=selected;
    panel.append(box,visitButton(pin),open);
}
function fit(indices){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    if(!indices.length)camera={x:400,y:500,z:1};
    else{
        let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
        for(const i of indices){
            const [x,y]=pointLoc[i];minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
        }
        const pad=Math.min(54,0.15*w,0.13*h),s=Math.min(w/500,h/600);
        const z=clamp(Math.min((w-2*pad)/(Math.max(1,maxX-minX)*s),(h-2*pad)/(Math.max(1,maxY-minY)*s)),1,indices.length===1?18:64);
        camera={x:(minX+maxX)/2,y:(minY+maxY)/2,z};
    }
    scheduleMap();
}
function plotResults(){
    visitCount();
    if(!pointLoc.length && data.length)pointLoc=data.map(r=>[512+r[4]/32,512-r[5]/32]);
    selected=filtered.length===1?filtered[0]:null;updateChoice();
    if(!plot.hidden)fit(filtered);
}
function zoom(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2) {
    let z=clamp(camera.z*factor,1,160),ratio=1-camera.z/z;
    camera.x=clamp(camera.x+(x-canvas.clientWidth/2)*ratio/plotScale,150,650);
    camera.y=clamp(camera.y+(y-canvas.clientHeight/2)*ratio/plotScale,200,800);
    camera.z=z;scheduleMap();
}
function selectOnPlot(i){
    selected=i;updateChoice();
    const p=pointLoc[i];if(!p)return;
    camera.x=p[0];camera.y=p[1];camera.z=Math.max(10,camera.z);
    scheduleMap();
}
function drawMap(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h||!context||plot.hidden||!data.length)return;
    const dpr=clamp(devicePixelRatio||1,1,2.5);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
    const g=context;g.setTransform(dpr,0,0,dpr,0,0);
    const scale=plotScale=Math.min(w/500,h/600)*camera.z;
    const dx=w/2-camera.x*scale,dy=h/2-camera.y*scale;
    const X=x=>dx+x*scale,Y=y=>dy+y*scale;
    g.fillStyle='#0c3339';g.fillRect(0,0,w,h);
    g.lineJoin='round';g.lineWidth=1;
    const topo=window.referenceMap;
    if(topo){
        const colors=['#235b58','#20524f','#235555','#285e5b'];
        topo.zones.forEach((rings,k)=>{
            g.fillStyle=colors[k%4];g.strokeStyle='#58938a';
            for(const ring of rings){
                g.beginPath();
                for(const [x,y] of ring)g.lineTo(X(x),Y(y));
                g.closePath();g.fill();g.stroke();
            }
        });
    }
    g.lineWidth=1;g.strokeStyle='#bbd6ce2c';g.fillStyle='#b7cfc9';g.font='11px Menlo, monospace';g.textAlign='center';g.textBaseline='middle';
    for(let i=0;i<=10;i++){
        const x=X(150+i*50);
        g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke();
        if(i<10)g.fillText(String.fromCharCode(65+i),x+25*scale,14);
    }
    for(let i=0;i<=12;i++){
        const y=Y(200+i*50);
        g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();
        if(i<12)g.fillText(String(i+1),13,y+25*scale);
    }
    const visible=(x,y)=>x>=-12&&y>=-12&&x<=w+12&&y<=h+12;
    g.fillStyle='#b4dcce4d';
    for(const p of pointLoc){
        const x=X(p[0]),y=Y(p[1]);
        if(visible(x,y))g.fillRect(x-.8,y-.8,1.6,1.6);
    }
    // Group pixels on a fixed display grid; users can always switch to the complete text list.
    const buckets=new Map(),size=camera.z>=80?17:camera.z>=10?28:42;
    for(const i of filtered){
        const x=X(pointLoc[i][0]),y=Y(pointLoc[i][1]);
        if(!visible(x,y)||i===selected)continue;
        const key=Math.floor(x/size)+':'+Math.floor(y/size);
        if(!buckets.has(key))buckets.set(key,{x:0,y:0,indices:[],done:0});
        const b=buckets.get(key);b.x+=x;b.y+=y;b.indices.push(i);if(visited.has(data[i][0]))b.done++;
    }
    drawn=[];
    const packed=[],boxes=new Map();
    const radius=n=>n===1?6:n<10?12:n<100?15:n<1000?18:20;
    const boxKey=b=>Math.floor(b.x/45)+100000*Math.floor(b.y/45);
    const nearby=b=>{
        for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
            const current=boxes.get(boxKey(b)+dc+dr*100000);
            if(!current)continue;
            for(const id of current){
                const old=packed[id];if(!old)continue;
                if(Math.hypot(b.x-old.x,b.y-old.y)<radius(b.indices.length)+radius(old.indices.length)+3.5)return id;
            }
        }
        return -1;
    };
    for(const b of buckets.values()){
        b.x/=b.indices.length;b.y/=b.indices.length;
        let found;
        while((found=nearby(b))>=0){
            const old=packed[found],weight=old.indices.length/(old.indices.length+b.indices.length);
            b.x+=(old.x-b.x)*weight;b.y+=(old.y-b.y)*weight;b.done+=old.done;
            b.indices.push(...old.indices);packed[found]=null;
        }
        const k=boxKey(b);
        if(!boxes.has(k))boxes.set(k,[]);
        boxes.get(k).push(packed.length);packed.push(b);
    }
    for(const b of packed){
        if(!b)continue;
        const n=b.indices.length,x=b.x,y=b.y,r=radius(n);
        const color=b.done===n?'#99efc7':n===1?'#ff784c':'#ffda9a';
        g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill();g.strokeStyle='#103638';g.lineWidth=1.7;g.stroke();
        if(n>1){
            g.font='bold 12px -apple-system, sans-serif';g.fillStyle='#12373b';g.fillText(n,x,y+.5);
        }
        drawn.push({x,y,r,indices:b.indices});
    }
    if(selected!==null && pointLoc[selected]){
        const x=X(pointLoc[selected][0]),y=Y(pointLoc[selected][1]);
        g.fillStyle=visited.has(data[selected][0])?'#99efc7':'#ff603b';g.strokeStyle='#fffef8';g.lineWidth=2.5;
        g.beginPath();g.arc(x,y,9,0,2*Math.PI);g.fill();g.stroke();
        drawn.push({x,y,r:10,indices:[selected]});
    }
    if(topo){
        g.lineWidth=4;g.strokeStyle='#103636';g.fillStyle='#e5f0e5';g.font='bold 13px -apple-system, sans-serif';
        const labels=[];
        for(const [word,cx,cy] of topo.areas){
            const half=g.measureText(word).width/2+4;
            for(const [tx,ty] of [[0,-16],[0,16],[-14,-26],[14,26],[0,-42],[0,42]]){
                const x=X(cx)+tx,y=Y(cy)+ty;
                if(x<half+21||y<30||x>w-half-7||y>h-45||(x>w-half-62 && y<155))continue;
                if(labels.some(([lx,ly,width])=>Math.abs(x-lx)<width+half+5&&Math.abs(y-ly)<20))continue;
                if(drawn.some(b=>Math.abs(x-b.x)<half+b.r+2 && Math.abs(y-b.y)<b.r+11))continue;
                g.strokeText(word,x,y);g.fillText(word,x,y);labels.push([x,y,half]);break;
            }
        }
    }
    const meters=[5,10,20,25,50,100,200,250,500,1000,2000,5000].filter(m=>m*scale/32<90).pop()||5;
    const len=meters*scale/32;
    g.fillStyle='#09272bcf';g.fillRect(w-len-24,h-42,len+24,42);
    g.lineWidth=1.5;g.strokeStyle='#ebf2e8';g.beginPath();g.moveTo(w-len-12,h-17);g.lineTo(w-len-12,h-11);g.lineTo(w-12,h-11);g.lineTo(w-12,h-17);g.stroke();
    g.fillStyle='#ebf2e8';g.textAlign='right';g.font='11px -apple-system,sans-serif';g.fillText(meters+' m',w-12,h-28);
    id('map-legend').textContent='↑ 北　·　'+camera.z.toFixed(1)+'×';
}
function displayChart(show){
    plot.hidden=!show;id('see-map').setAttribute('aria-pressed',String(show));
    if(show){if(!data.length)loadPlaces();else fit(filtered)}
}
document.addEventListener('click',event=>{
    const t=event.target.closest('button');if(!t)return;
    if(t.dataset.visit){markVisit(t.dataset.visit);return}
    if(t.dataset.locate){
        displayChart(true);selectOnPlot(placeById.get(t.dataset.locate));reveal(plot);return;
    }
    if(t.dataset.selectIndex!==undefined){
        const i=Number(t.dataset.selectIndex),at=filtered.indexOf(i);
        if(at<0)return;
        offset=Math.floor(at/10)*10;paintPlaces();const row=id(data[i][0]);
        row.open=true;reveal(row,true);return;
    }
    switch(t.id){
      case 'see-map':displayChart(plot.hidden);break;
      case 'zoom-in':zoom(1.8);break;
      case 'zoom-out':zoom(1/1.8);break;
      case 'zoom-fit':fit(filtered);break;
    }
});
canvas.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,moved:false};
});
canvas.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)>5)drag.moved=true;
    if(!drag.moved)return;
    camera.x=clamp(drag.cx-dx/plotScale,150,650);camera.y=clamp(drag.cy-dy/plotScale,200,800);scheduleMap();
});
canvas.addEventListener('pointerup',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const moved=drag.moved;drag=null;if(moved)return;
    const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
    let best=Infinity,hit=null;
    for(const box of drawn){
        const distance=Math.hypot(x-box.x,y-box.y);
        if(distance<=Math.max(18,box.r+4)&&distance<=best){best=distance;hit=box}
    }
    if(!hit)return;
    const list=hit.indices;
    if(list.length===1){selected=list[0];updateChoice();scheduleMap();return}
    if(camera.z<159){
        const old=camera.z;
        fit(list);
        camera.z=Math.min(160,Math.max(old*1.6,camera.z));scheduleMap();
    }else{
        selected=list[0];updateChoice();scheduleMap();
        const focus=id('map-focus');
        const pager=node('button','同处 '+list.length+' 项，查看下一项','small');
        let cursor=0;
        pager.addEventListener('click',()=>{cursor=(cursor+1)%list.length;selected=list[cursor];updateChoice();focus.append(pager);scheduleMap()});
        focus.append(pager);
    }
});
canvas.addEventListener('pointercancel',()=>{drag=null});
canvas.addEventListener('lostpointercapture',()=>{drag=null});
canvas.addEventListener('keydown',e=>{
    const delta=44/plotScale;
    switch(e.key){
      case '+':case '=':zoom(1.8);break;
      case '-':zoom(1/1.8);break;
      case '0':fit(filtered);break;
      case 'ArrowLeft':camera.x=clamp(camera.x-delta,150,650);break;
      case 'ArrowRight':camera.x=clamp(camera.x+delta,150,650);break;
      case 'ArrowUp':camera.y=clamp(camera.y-delta,200,800);break;
      case 'ArrowDown':camera.y=clamp(camera.y+delta,200,800);break;
      default:return;
    }
    e.preventDefault();scheduleMap();
});
if('ResizeObserver' in window)new ResizeObserver(scheduleMap).observe(canvas);
else window.addEventListener('resize',scheduleMap);

// The reading charts, place hints and links share the printed stop order.
function installRouteReader(){
 const view=node('section','');
 view.id='tripview';view.hidden=true;
 panel.append(view);
 panel.addEventListener('close',()=>{if(!panel.open){view.onkeydown=null;view.replaceChildren()}});
 for(const chart of $$('.tripgraph')){
    const route=chart.closest('.trip'),label=route.dataset.title,caption=$('figcaption',chart);
    const stops=$$('.trail li',route);
    const toggle=node('button','逐站看图','small screen chart-zoom');
    toggle.type='button';
    toggle.setAttribute('aria-label','逐站看图，'+label);
    toggle.setAttribute('aria-haspopup','dialog');
    toggle.setAttribute('aria-controls','panel');
    caption.append(toggle);
    toggle.addEventListener('click',()=>{
       const graphic=$('svg',chart).cloneNode(true);
       const discs=$$('circle[r="14.5"]',graphic);
       const numbers=discs.map(c=>c.nextElementSibling);
       if(!discs.length || discs.length!==stops.length)return;
       const bar=node('div','','stop-bar');
       const stepButton=(label,delta)=>{
          const b=node('button',label,'small');
          b.type='button';b.addEventListener('click',()=>move(current+delta));
          return b;
       };
       const previous=stepButton('上一站',-1),next=stepButton('下一站',1);
       const progress=node('b','','stop-count');
       bar.append(previous,progress,next);
       const frame=node('div','','stop-view');
       frame.tabIndex=0;
       frame.setAttribute('role','region');
       frame.setAttribute('aria-label',label+'，可以横向滚动查看示意图');
       const announce=node('div','','stop-notes');
       announce.setAttribute('aria-live','polite');
       announce.setAttribute('aria-atomic','true');
       const heading=node('h3',''),hint=node('p',''),grid=node('a','','stop-link');
       const instruction=node('p','北向上，左右滑动或点选编号。','smallnote stop-help');
       announce.append(heading,hint,grid);
       frame.append(graphic);
       view.replaceChildren(bar,frame,instruction,announce);
       let current=0;
       function move(index){
          if(index<0 || index>=stops.length)return;
          current=index;
          const item=stops[index],link=$('a[data-pin]',item);
          const number=String(index+1).padStart(2,'0');
          const name=$('strong',item).textContent;
          previous.setAttribute('aria-disabled',String(index===0));
          next.setAttribute('aria-disabled',String(index===stops.length-1));
          progress.textContent=number+' / '+String(stops.length).padStart(2,'0');
          heading.textContent=number+'　'+name;
          hint.textContent=$('p',item).textContent;
          grid.textContent='查看地图　'+link.textContent+' ↗';
          grid.href='#'+link.dataset.pin;
          discs.forEach((d,i)=>d.classList.toggle('here',index===i));
          graphic.setAttribute('aria-label',label+'，第 '+(index+1)+' 站，共 '+stops.length+' 站，'+name);
          const pos=discs[index].getBoundingClientRect(),box=frame.getBoundingClientRect();
          frame.scrollLeft+=pos.left+pos.width/2-box.left-box.width/2;
       }
       graphic.addEventListener('click',event=>{
          const i=Math.max(discs.indexOf(event.target),numbers.indexOf(event.target));
          if(i!==-1)move(i);
       });
       // Leave the arrow keys free for native horizontal panning inside the graphic.
       view.onkeydown=e=>{
          if(e.target===frame||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
          if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
             e.preventDefault();move(current+(e.key==='ArrowRight'?1:-1));
          }
       };
       openPanel('tripview',label);
       move(0);
       next.focus({preventScroll:true});
       if(typeof ResizeObserver!=='undefined'){
          const watcher=new ResizeObserver(()=>{
             if(!frame.isConnected||!panel.open){watcher.disconnect();return}
             const pos=discs[current].getBoundingClientRect(),box=frame.getBoundingClientRect();
             frame.scrollLeft+=pos.left+pos.width/2-box.left-box.width/2;
          });
          watcher.observe(frame);
          panel.addEventListener('close',()=>watcher.disconnect(),{once:true});
       }
    });
 }
}
installRouteReader();

appearance();scoreAll();$$('[data-star]').forEach(setMark);html.classList.add('enhanced');
if(!/Mac|iPhone|iPad/.test(navigator.platform))$('kbd').textContent='Ctrl K';
renderResume();
if('IntersectionObserver' in window){
 const observe=new IntersectionObserver(entries=>{
    if(entries.some(e=>e.isIntersecting)){loadPlaces();observe.disconnect()}
 },{rootMargin:'720px 0px'});
 observe.observe(id('lookup'));
}else loadPlaces();
track();
if(location.hash)requestAnimationFrame(()=>follow(location.hash,false));
})();
