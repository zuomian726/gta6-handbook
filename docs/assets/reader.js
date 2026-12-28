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
    const link=$('a.primary-topic[aria-current=true]',shelf) || $('a.primary-topic',shelf);
    shelf.scrollTop=0;
    link.focus({preventScroll:true});link.scrollIntoView({block:'nearest'});
 }else if(tocFocus){tocFocus.focus({preventScroll:true});tocFocus=null}
}
// On a long single page, earlier chapters may grow by many screens on rotation.
// Keep the visible page heading or card below the toolbar, even without native scroll anchoring.
let readerWidth=innerWidth, readingAnchor=null;
function track(){
 const mast=$('.mast').offsetHeight;
 if(readerWidth!==innerWidth){
    readerWidth=innerWidth;
    const a=readingAnchor;
    if(!manualMove && a?.el.isConnected && a.el.getClientRects().length){
        const shift=a.el.getBoundingClientRect().top-mast-a.offset;
        if(Math.abs(shift)>1)window.scrollBy({top:shift,behavior:'instant'});
    }
 }
 const top=mast+Math.min(innerHeight*.2,138);
 let current='cover';
 for(const section of sections){if(section.getBoundingClientRect().top<=top)current=section.id;else break}
 if(scrollY>=html.scrollHeight-innerHeight-6 && scrollY>300)current='rights';
 if(current!==active || !navigation[0].hasAttribute('aria-current')){
    if(current==='cover' && active!==current)renderResume();
    active=current;
    id('section-name').textContent=listNames[active];
    for(const a of navigation){
        a.setAttribute('aria-current',String(a.dataset.chapter===active));
        if(active==='cover' && innerWidth>930) shelf.scrollTop=0;
        else if(a.dataset.chapter===active && innerWidth>930){
            const y=a.offsetTop;
            if(y<shelf.scrollTop+32 || y>shelf.scrollTop+shelf.clientHeight-70) shelf.scrollTop=Math.max(0,y-shelf.clientHeight*.42);
        }
    }
 }
 const chapter=id(current);
 const bounds=chapter.getBoundingClientRect();
 if(current==='cover')readingAnchor=null;
 else if(bounds.top>=0)readingAnchor={el:chapter,offset:bounds.top-mast};
 else{
    // Prefer a linked card over its neighbour when a two-column row becomes a single column.
    const linked=location.hash && id(location.hash.slice(1));
    const rect=linked && linked.matches('.supply,.field-card') && linked.getBoundingClientRect();
    const hit=rect && rect.top<=top && rect.bottom>top ? linked :
        document.elementFromPoint(bounds.left+Math.min(96,bounds.width/2),top);
    if(chapter.contains(hit)){
        const el=hit.closest('.supply,.supply-place,.field-card,.step,details,.chapter > *')||hit;
        readingAnchor={el,offset:el.getBoundingClientRect().top-mast};
    }else if(!chapter.contains(readingAnchor?.el||null))readingAnchor=null;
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
 readingAnchor=null;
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
    script.src='assets/places.js?v=20261228-streets';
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
    const d=node('details','');d.id=pin;d.open=true;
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
 let name=prepareField(unpack(target.slice(1))),point=name.startsWith('pin-'),filteredAtlas=name.startsWith('atlas?');
 if(name==='collecting'||name.startsWith('supply-'))resetSupplies();
 const entry=id(name);
 if(!point && !filteredAtlas && !entry)return;
 if(entry && !point && !entry.closest('main'))return;
 const fromPanel=panel.open;
 if(fromPanel && (!(await leaveDialog()) || token!==moveToken))return;
 toggleToc(false);
 if(update && location.hash!==target){try{history.pushState(null,'',target)}catch{location.hash=target}}
 if(name==='atlas'){displayChart(true)}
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
    displayChart(true); if(point && id(name))id(name).open=true;reveal(id('location-plot'));
    if(fromPanel || keyboard)focusPassage(canvas);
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
    for(const row of galleries.get(s.id)?.rows || [])make(row.title,'field-'+row.pin,row.area+' · '+row.look+' '+row.place+' '+row.how,cat,row.words);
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
 if(!words.length){
    counter.textContent='常用条目';
    const preset={all:['a02','a21','a23','a14','g19'],guide:['a02','a21','a23','a14','a29'],jobs:['g19','g30','g18','g24'],reference:['media','projects','rights']};
    if(scope==='pin'){
        for(const k of ['火烈鸟','定点跳伞','潜水装备','Vice City'])host.append(hit(k,'打开地点索引','atlas?q='+encodeURIComponent(k)));
    }else for(const key of preset[scope]){
        const item=catalog.find(e=>e.id===key);if(item)host.append(hit(item.title,item.chapter,key));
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
    host.append(hit(item.title,caption,item.id));
 }
 const addPins=pins.slice(0,Math.min(18,cap-main.length));
 for(const n of addPins){
    const [p,k,area,name,x,y,cell,,,,special]=data[n];
    host.append(hit(name,'地点　·　'+areaOptions[area]+'　·　'+pinOptions[k].label+'　·　'+cell+(special?'　·　终极版':''),p));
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
        $('#results .hit')?.click();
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
 if(el.closest('details.spoiler:not([open])')){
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

// Coordinates are stored in hundredths of map units. Each -1 starts another segment.
let cachedStreets;
function paintStreets(g,w,h,s,dx,dy){
    g.fillStyle='#0d2637';g.fillRect(0,0,w,h);
    const sheet=window.streetSheet;
    if(!sheet||!window.Path2D)return;
    if(!cachedStreets){
        cachedStreets={};
        for(const [kind,segments] of Object.entries(sheet.layers)){
            cachedStreets[kind]=segments.map(a=>{
                const p=new Path2D();
                let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,start=true;
                for(let i=0;i<a.length;){
                    if(a[i]===-1){start=true;i++;continue}
                    const x=a[i++]/100,y=a[i++]/100;
                    x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
                    if(start)p.moveTo(x,y);else p.lineTo(x,y);
                    start=false;
                }
                return {p,x0,y0,x1,y1}
            });
        }
    }
    g.save();g.translate(dx,dy);g.scale(s,s);g.lineJoin=g.lineCap='round';
    function layer(kind,color,width=0){
        g.lineWidth=width/s;g.fillStyle=g.strokeStyle=color;
        for(const {p,x0,y0,x1,y1} of cachedStreets[kind]){
            if(dx+s*x1< -7||dx+s*x0>w+7||dy+s*y1< -7||dy+s*y0>h+7)continue;
            if(width)g.stroke(p);else g.fill(p,'evenodd');
        }
    }
    layer('shallow','#183d4d');layer('land','#334441');layer('land','#80a4b3',.8);
    if(s>1.1){
        layer('urban','#343d46');layer('park','#365c4c');layer('sand','#897e68');layer('paved','#676f79');
    }
    if(s>5)layer('building','#515e68');
    if(s>2.1)layer('minor','#818e87',Math.min(2,.53+s*.033));
    if(s>1.25)layer('street','#9faab2',Math.min(4.5,.44+s*.085));
    if(s>2.2){
        layer('rail','#182431',1.95);g.setLineDash([3/s,4/s]);layer('rail','#c4adde',1.25);g.setLineDash([]);
    }
    const main=Math.min(6.5,.59+s*.168),high=Math.min(8.7,.9+s*.235);
    if(s>3)layer('main','#192634',main+1.5);
    layer('main','#e3e9e8',main);layer('highway','#212a32',high+Math.min(2.4,.6+s*.21));
    layer('highway','#ffcb76',high);
    if(s>18)layer('highway','#fdeac1',high*.55);
    g.restore();
}
function streetLabels(g,w,h,s,X,Y,labels){
    if(s<3||!window.streetSheet)return;
    const taken=new Set();
    function put(str,x,y,sign){
        if(taken.has(str)||x<35||y<25||x>w-40||y>h-40||(x>w-96&&y<160))return false;
        g.font=(sign?'bold 10':'bold 11')+'px -apple-system,sans-serif';
        const half=4+g.measureText(str).width/2;
        if(half>Math.min(w*.155,79)||x-half<3||x+half>w-3)return false;
        if(labels.some(([lx,ly,r])=>Math.abs(lx-x)<r+half+5&&Math.abs(ly-y)<24))return false;
        if(drawn.some(b=>Math.abs(x-b.x)<half+b.r+3&&Math.abs(y-b.y)<b.r+12))return false;
        g.fillStyle=sign?'#325980':'#13222eeb';g.fillRect(x-half,y-9,half*2,18);
        g.fillStyle=sign?'#fff':'#eef3f5';g.fillText(str,x,y);
        labels.push([x,y,half]);taken.add(str);return true;
    }
    for(const sign of window.streetSheet.signs)put(sign.ref,X(sign.x),Y(sign.y),true);
    if(s<4)return;
    const cap=w*h/(s>12?14000:24000);
    let count=0;
    const names={'Park':'公园','Hotel':'酒店','Marina':'游艇码头','Airport':'机场','Hospital':'医院','Beach':'海滩','Parking Lot':'停车场'};
    for(let i=0;i<data.length&&count<cap;i++){
        if(!data[i][0].startsWith('pin-L'))continue;
        const name=data[i][3],x=X(pointLoc[i][0]),y=Y(pointLoc[i][1]);
        if(put(names[name]||name,x,y-10,false)){g.beginPath();g.arc(x,y+1,2,0,2*Math.PI);g.fill();count++}
    }
}
function goToCity(name){
    const city=window.referenceMap?.areas.find(([word])=>name===word);
    camera=city?{x:city[1],y:city[2],z:7.6}:{x:400,y:500,z:1};
    selected=null;updateChoice();scheduleMap();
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
    const hint=[data[selected][9],data[selected][8],data[selected][11]].filter(Boolean).join(' · ');
    if(hint)box.append(node('small',hint));
    const open=node('button','编号与链接' ,'small');open.dataset.selectIndex=selected;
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
    if(!plot.hidden){ if(filtered.length>9000)goToCity('罪恶城');else fit(filtered); }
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
    paintStreets(g,w,h,scale,dx,dy);
    const topo=window.referenceMap;
    const visible=(x,y)=>x>=-12&&y>=-12&&x<=w+12&&y<=h+12;
    g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
    // Group pixels on a fixed display grid; users can always switch to the complete text list.
    const buckets=new Map(),size=filtered.length>1000?(camera.z<10?112:camera.z<24?77:43):camera.z>=80?21:camera.z>=10?34:55;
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
        const color=b.done===n?'#99efc7':n===1?'#ff799d':'#112330ed';
        g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill();g.strokeStyle=n>1?'#b9d2de':'#fff7f1';g.lineWidth=1.6;g.stroke();
        if(n>1){
            g.font='bold 12px -apple-system, sans-serif';g.fillStyle=b.done===n?'#12373b':'#fff';g.fillText(n,x,y+.5);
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
        streetLabels(g,w,h,scale,X,Y,labels);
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
    id('see-map').textContent=show?'收起地图':'显示地图';
    if(show){if(!data.length)loadPlaces();else plotResults()}
}
document.addEventListener('click',event=>{
    const t=event.target.closest('button');if(!t)return;
    if(t.dataset.town){if(!data.length)loadPlaces().then(ok=>{if(ok)goToCity(t.dataset.town)});else goToCity(t.dataset.town);return}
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
const pointers=new Map();
let span=0;
function distance(){
    const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y);
}
canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){drag=null;span=distance();return}
    if(!e.isPrimary)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,moved:false};
});
canvas.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
        const [a,b]=[...pointers.values()],r=canvas.getBoundingClientRect(),d=distance();
        if(span>1&&d>1)zoom(d/span,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top);
        span=d;return;
    }
    if(!drag||e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)>5)drag.moved=true;
    if(!drag.moved)return;
    camera.x=clamp(drag.cx-dx/plotScale,150,650);camera.y=clamp(drag.cy-dy/plotScale,200,800);scheduleMap();
});
canvas.addEventListener('pointerup',e=>{
    pointers.delete(e.pointerId);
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
for(const type of ['pointercancel','lostpointercapture']){
    canvas.addEventListener(type,e=>{pointers.delete(e.pointerId);if(drag?.id===e.pointerId)drag=null});
}
canvas.addEventListener('dblclick',e=>{
    const b=canvas.getBoundingClientRect();zoom(1.65,e.clientX-b.left,e.clientY-b.top);
});
canvas.addEventListener('wheel',e=>{
    if(!e.ctrlKey&&!e.metaKey)return;
    e.preventDefault();const b=canvas.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY*.013),e.clientX-b.left,e.clientY-b.top);
},{passive:false});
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

// Each chapter is searchable in full. Add cards just before the reader reaches them.
const galleries=new Map(), fieldIndex=new Map(), fieldRoutes=new Map();
// The alternate image is already visible. Only use an HD photo if its server
// permits CORS and serves the requested image itself, without any redirects.
const fittingUrl='https://cdn-imgs.antwen.cn/';
const queue=new Set(), photosByCard=new WeakMap();
let fittingBusy=false, fittingUnavailable=false;
function releaseFitting(card){
    queue.delete(card);
    fittingObserver?.unobserve(card);
    for(const url of photosByCard.get(card)||[])URL.revokeObjectURL(url);
    photosByCard.delete(card);
}
async function fitPhoto(src){
    if(!src.startsWith(fittingUrl))throw new Error('Unexpected source');
    const opts={mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'};
    if(typeof AbortSignal?.timeout==='function')opts.signal=AbortSignal.timeout(10000);
    const res=await fetch(src,opts);
    if(!res.ok||res.redirected||!/^image\/(webp|jpeg|png)\b/i.test(res.headers.get('Content-Type')||''))throw new Error('No image available');
    const image=await res.blob();
    return URL.createObjectURL(image);
}
async function showFittings(){
    if(fittingBusy||fittingUnavailable)return;
    fittingBusy=true;
    while(queue.size&&!fittingUnavailable){
        const card=queue.values().next().value;queue.delete(card);
        if(!card.isConnected||photosByCard.has(card))continue;
        const r=fieldIndex.get('field-'+card.dataset.fitting)?.r;
        if(!r?.art)continue;
        const frames=[],urls=[];
        try{
            for(const [src,w,h,name] of r.art){
                if(!card.isConnected)break;
                const local=await fitPhoto(src);urls.push(local);
                frames.push([local,w,h,name]);
            }
            if(!card.isConnected){urls.forEach(url=>URL.revokeObjectURL(url));continue}
            photosByCard.set(card,urls);
            updateFitting(card,frames);
        }catch{
            urls.forEach(url=>URL.revokeObjectURL(url));
            fittingUnavailable=true;
            fittingObserver.disconnect();queue.clear();
        }
    }
    fittingBusy=false;
}
const fittingObserver='IntersectionObserver' in window?new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
        if(isIntersecting)queue.add(target);
        else queue.delete(target);
    }
    showFittings();
},{rootMargin:'600px 0px'}):null;
function establishFitting(card,r){
    if(!r.reserve)return;
    card.dataset.fitting=r.pin;
    if(!fittingUnavailable)fittingObserver?.observe(card);
}

function setPhotoGroup(card,r,frames){
    const art=frames||r.reserve||r.art;
    const label=(!frames&&r.reserve)?r.reserveLabel:r.label;
    card.classList.toggle('written',!art?.length);
    card.classList.remove('many-views');
    const heading=card.querySelector('.field-meta b');
    if(heading)heading.textContent=[...new Set([r.group,label])].join(' · ');
    if(!art?.length)return;
    const wrap=node('div','','field-pictures');
    const shots=art.length>1 && art.every(([,w,h])=>w>600 && w>h);
    if(shots && art.length>6)card.classList.add('many-views');
    if(art.length>1)wrap.classList.add(shots?'field-shots':'outfit-parts');
    for(const [src,w,h,caption] of art){
        const link=node('a','','field-image');
        link.setAttribute('aria-label','放大'+r.title);
        link.href=src.startsWith('blob:')?r.imageCredit:src;
        link.target='_blank';link.rel='noopener noreferrer';
        if(w===h && w<=320)link.classList.add('item-thumb');
        const im=new Image();im.width=w;im.height=h;im.alt=r.title+' · '+(caption||label);
        im.loading='lazy';im.decoding='async';im.referrerPolicy='no-referrer';im.src=src;
        link.append(im);
        if(shots){
            const frame=node('div','','field-view');
            frame.append(link);
            if(caption)frame.append(node('div',caption,'field-tone'));
            wrap.append(frame);
        }else wrap.append(link);
    }
    card.prepend(wrap);
}
function updateFitting(card,frames){
    const r=fieldIndex.get('field-'+card.dataset.fitting)?.r;
    if(!r?.reserve)return;
    card.querySelector(':scope > .field-pictures,:scope > .field-image')?.remove();
    setPhotoGroup(card,r,frames);
}


function fieldCard(r,chapter){
    const card=node('figure','','field-card');
    card.id='field-'+r.pin;
    const compact=['单品','造型','整套搭配'].includes(r.kind);
    if(compact)card.classList.add('product');
    establishFitting(card,r);
    setPhotoGroup(card,r);
    const label=r.reserve?r.reserveLabel:r.label;
    const cap=node('figcaption','');
    const top=node('div','','field-meta');
    top.append(node('b',[...new Set([r.group,label])].join(' · ')),node('span',r.area+(r.grid && !compact && r.kind!=='车型'?'　'+r.grid:'')));
    cap.append(top,node('h4',r.title));
    if(r.colors?.length){
        const swatches=node('div','','swatches');swatches.setAttribute('aria-hidden','true');
        for(const color of r.colors){const item=node('i','');item.style.backgroundColor=color;swatches.append(item)}
        cap.append(swatches);
    }
    cap.append(node('p',r.look,'field-look'));
    const line=(key,value)=>{const p=node('p','');p.append(node('strong',key),value);cap.append(p)};
    line('地点',r.place);
    line(chapter==='eggs'?'触发':chapter==='travel'?'查找':'获取',r.how);
    if(r.note)cap.append(node('p',r.note,'field-note'));
    card.append(cap);
    const bar=node('div','','field-links');
    if(r.original || r.imageCredit){
        const refs=node('div','','field-refs');
        for(const [name,url] of [['看原图 ↗',r.original],[r.reserve?'看来源页 ↗':'图源 ↗',r.imageCredit],['备用图 ↗',r.reserveCredit]])if(url){
            const a=node('a',name);a.href=url;a.target='_blank';a.rel='noopener noreferrer';refs.append(a);
        }
        cap.append(refs);
    }
    const link=node('a','来源 ↗','source');link.href=r.source;link.target='_blank';link.rel='noopener noreferrer';
    if(r.target){
        for(const [pid,cell] of (r.points||[[r.target,r.grid]])){
            const pin=node('a',r.points?'地图 '+cell+' ↗':'在地图上看　'+cell+' ↗','field-pin');
            pin.href='#atlas';pin.dataset.pin=pid;pin.setAttribute('aria-label','在地图上看'+r.title+'，'+cell);
            bar.append(pin);
        }
    }else if(r.pin.startsWith('pin-'))link.textContent='查看来源地图 ↗';
    bar.append(link);card.append(bar);
    return card;
}
for(const key of ['style','travel','eggs']){
    const chapter=id(key),rows=JSON.parse(id('index-'+key).textContent);
    const grid=$('.field-library',chapter),opening=$('.field-opening',chapter),more=$('.field-more',chapter);
    const tools=id('guide-'+key),input=$('input',tools),select=$('select',tools),count=$('.field-count',tools);
    const modes=$$('[data-mode]',tools);
    let shown=[],cursor=0,mode='',observer;
    const fixed=$$('figure[id]',opening).map(el=>[el,el.id]);
    for(const r of rows){
        r.words=fold([r.pin,r.kind,r.group,r.title,r.label,r.look,r.area,r.place,r.how,r.grid,r.alias,r.note].filter(Boolean).join(' '));
        fieldIndex.set('field-'+r.pin,{key,r});
    }
    for(const [card,name] of fixed)establishFitting(card,fieldIndex.get(name).r);
    function controls(){
        select.replaceChildren(new Option('所有分类',''));
        const options=new Set(rows.filter(r=>!mode||mode===r.kind).map(r=>r.group));
        for(const group of options)select.add(new Option(group,group));
        for(const button of modes)button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
    }
    function next(){
        const end=Math.min(shown.length,cursor+24);
        const batch=document.createDocumentFragment();
        while(cursor<end)batch.append(fieldCard(shown[cursor++],key));
        grid.append(batch);
        more.hidden=cursor>=shown.length;
        if(!more.hidden)more.textContent='继续浏览　'+(shown.length-cursor).toLocaleString('en-US')+' 张卡片 ↓';
    }
    function show(one=null){
        const words=tokens(input.value);
        const all=!mode&&!select.value&&!words.length&&!one;
        grid.querySelectorAll('[data-fitting]').forEach(releaseFitting);
        grid.replaceChildren();cursor=0;
        opening.hidden=!all;
        for(const [el,name] of fixed){if(all)el.id=name;else el.removeAttribute('id')}
        shown=one?[one]:rows.filter(r=>all?!r.opening:(!mode||mode===r.kind)&&(!select.value||select.value===r.group)&&words.every(w=>r.words.includes(w)));
        if(!one && mode==='单品'){
            const quality=r=>r.reserveLabel==='关联地点'?440:(r.reserve?.[0]?.[1]??(r.reserve?0:r.art?.[0]?.[1]||0));
            shown.sort((a,b)=>quality(b)-quality(a));
        }
        count.textContent=all?'':one?'已定位到图鉴条目 · 重置可看全部':shown.length?shown.length.toLocaleString('en-US')+' 张卡片':'没找到。试试英文名、地名，或清除分类。';
        next();
    }
    function reset(nextMode='',one=null){
        input.value='';mode=nextMode;controls();show(one);
    }
    const state={rows,reset};galleries.set(key,state);
    for(const b of modes){
        b.addEventListener('click',()=>{
            mode=b.dataset.mode;controls();show();
            if(tools.getBoundingClientRect().top<$('.mast').offsetHeight)tools.scrollIntoView({block:'start'});
        });
        if(b.id)fieldRoutes.set(b.id,{key,mode:b.dataset.mode});
    }
    $('.field-reset',tools).onclick=()=>reset();
    input.oninput=()=>show();select.onchange=()=>show();
    more.onclick=()=>next();
    if('IntersectionObserver' in window){
        observer=new IntersectionObserver(entries=>{
            if(!more.hidden && entries.some(e=>e.isIntersecting))next();
        },{rootMargin:'1150px 0px'});
        observer.observe(more);
    }
    tools.hidden=false;reset();
}
function prepareField(name){
    const route=fieldRoutes.get(name);
    if(route){galleries.get(route.key).reset(route.mode);return route.key}
    if(galleries.has(name))galleries.get(name).reset();
    if(name==='portal' && id('portal').closest('[hidden]'))galleries.get('eggs').reset();
    const found=fieldIndex.get(name);
    if(found && (!id(name)||id(name).closest('[hidden]'))){
        galleries.get(found.key).reset('',found.r.opening?null:found.r);
    }
    return name;
}
const fieldZoom=node('dialog','','field-zoom');
fieldZoom.setAttribute('aria-label','图鉴原图');
const closeZoom=node('button','关闭 ×'),bigShot=new Image(),zoomLabel=node('p','');
closeZoom.type='button';bigShot.referrerPolicy='no-referrer';
fieldZoom.append(bigShot,zoomLabel,closeZoom);document.body.append(fieldZoom);
fieldZoom.addEventListener('click',e=>{
    if(e.target===bigShot){fieldZoom.classList.toggle('full');return}
    fieldZoom.close();
});
fieldZoom.addEventListener('close',()=>{bigShot.removeAttribute('src');fieldZoom.classList.remove('full')});
document.addEventListener('click',e=>{
    const a=e.target.closest?.('a.field-image');
    if(!a||!fieldZoom.showModal||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    const im=$('img',a);if(!im?.naturalWidth)return;
    e.preventDefault();bigShot.src=im.src;bigShot.alt=im.alt;
    zoomLabel.textContent=im.alt+'　'+im.naturalWidth+' × '+im.naturalHeight;
    fieldZoom.showModal();fieldZoom.scrollTo(0,0);
});
function fieldFailure(img){
    const link=img.closest('a.field-image');if(!link)return;
    if(img.src.startsWith('blob:')){
        const owner=link.closest('[data-fitting]');
        if(owner){releaseFitting(owner);updateFitting(owner)}
        return;
    }
    const card=link.closest('.field-card');
    if(card){
        const key=card.dataset.fitting?'field-'+card.dataset.fitting:card.id;
        const r=fieldIndex.get(key)?.r;
        if(r?.source)link.href=r.reserveCredit||r.imageCredit||r.source;
    }
    link.classList.add('failed');link.textContent='暂时无法加载，查看来源 ↗';
}
document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement)fieldFailure(e.target)},true);
for(const im of $$('.field-image img'))if(im.complete&&!im.naturalWidth)fieldFailure(im);


// Reuse the map index. Group ids and examples come from the same data as the app.
const supplies=id('items'), supplyInput=id('item-search'), supplyCards=$('.supply-cards',supplies);
const pickupData=JSON.parse(id('pickup-data').textContent);
function showPickupImages(card,title,imgs){
 if(!imgs.length)return;
 const pictures=node('div','','supply-art'+(imgs.length>1?' duo':''));
 const credits=node('div','','supply-credit');
 for(const [url,w,h,tag,source] of imgs){
    const link=node('a','','field-image');
    link.href=source;link.rel='noopener noreferrer';link.target='_blank';
    const im=new Image();
    im.alt=title+' · '+tag;im.width=w;im.height=h;
    im.loading='lazy';im.decoding='async';im.referrerPolicy='no-referrer';
    link.setAttribute('aria-label','放大'+im.alt);
    link.append(im);pictures.append(link);im.src=url;
    const c=node('a',tag+' ↗');c.href=source;c.target='_blank';c.rel='noopener noreferrer';credits.append(c);
 }
 card.append(pictures,credits);
}
const inventory=$$('.supply',supplies).map(el=>({
 el,title:el.dataset.title,kind:el.dataset.kindFilter,filter:fold(el.dataset.filter)
}));
let supplyGroup=null, supplyResults=[], supplyLimit=12, supplyToken=0, indexedSupplies;
const supplyList=id('item-list'), supplyCount=id('item-count'), supplyMore=id('item-more');
function resetSupplies(){
 ++supplyToken;
 supplyGroup=null;supplyInput.value='';supplyLimit=12;supplyResults=[];
 supplyList.replaceChildren();supplyList.hidden=supplyCount.hidden=supplyMore.hidden=true;
 supplyCards.hidden=false;
}
function showSupplies(){
 const groupName=supplyGroup?.title||'道具';
 supplyCount.textContent=groupName+' · '+supplyResults.length.toLocaleString('en-US')+' 处';
 supplyCount.hidden=false;supplyList.hidden=false;
 supplyList.replaceChildren();
 if(!supplyResults.length)supplyList.append(node('p','没找到这个地点。试试只输入地名或地图格号。'));
 for(const [i,group] of supplyResults.slice(0,supplyLimit)){
    const [key,,region,original,,,cell]=data[i];
    const [name,where,how,images]=pickupData[key];
    const card=node('div','','supply-place');
    card.dataset.pickup=key;
    const bar=node('div','','supply-label');
    bar.append(node('h4',group.title),node('small',cell));card.append(bar);
    showPickupImages(card,name,images);
    if(name!==group.title)card.append(node('b',name,'supply-name'));
    card.append(node('strong',(areaOptions[region]||region)+' · '+cell+(where?'　/　'+where:'')),node('p',how));
    const link=node('a','在地图上查看 →');link.href='#atlas';link.dataset.pin=key;
    link.setAttribute('aria-label','在地图上查看 '+name+' '+cell);
    card.append(link);supplyList.append(card);
 }
 supplyMore.hidden=supplyLimit>=supplyResults.length;
 if(!supplyMore.hidden)supplyMore.textContent='再显示 '+Math.min(12,supplyResults.length-supplyLimit)+' 处';
}
async function filterSupplies(){
 const words=tokens(supplyInput.value.trim());
 if(!supplyGroup&&!words.length){resetSupplies();return}
 const token=++supplyToken;
 supplyLimit=12;
 const loaded=await loadPlaces();
 if(token!==supplyToken)return;
 if(!loaded){
    supplyCount.textContent='暂时无法加载地图。下方仍可查看各类道具的示例地点。';
    supplyCount.hidden=false;supplyCards.hidden=false;return;
 }
 if(!indexedSupplies)indexedSupplies=data.flatMap((row,i)=>{
    const group=inventory.find(g=>row[1]===g.kind&&(!g.filter||[row[0],row[3],row[7]].some(v=>fold(v).includes(g.filter))));
    if(!group)return [];
    const k=row[0], info=pickupData[k];
    const rank=k===group.el.dataset.alias?0:info[3].length?1:2;
    return [[i,group,fold(info.slice(0,3).join(' ')),rank]];
 });
 supplyResults=indexedSupplies.filter(([i,g,terms])=>(!supplyGroup||g===supplyGroup) &&
   words.every(w=>fold(g.title).includes(w)||matchesPin(i,[w])||(!/^[a-j](?:[1-9]|1[0-2])$/.test(w)&&terms.includes(w))))
   .sort((a,b)=>a[3]-b[3]);
 supplyCards.hidden=true;showSupplies();
}
$('.supply-tools',supplies).hidden=false;
id('item-reset').addEventListener('click',()=>{resetSupplies();supplyInput.focus({preventScroll:true})});
supplyInput.addEventListener('input',filterSupplies);
supplyMore.addEventListener('click',()=>{
 const first=supplyLimit;
 supplyLimit+=12;showSupplies();
 $('a[data-pin]',supplyList.children[first])?.focus({preventScroll:true});
});
for(const g of inventory){
 const all=$('[data-kind]',g.el);
 all.addEventListener('click',event=>{
    if(event.metaKey||event.shiftKey||event.ctrlKey||event.altKey)return;
    event.preventDefault();event.stopPropagation();
    supplyGroup=g;supplyInput.value='';
    filterSupplies();reveal(supplies);supplyInput.focus({preventScroll:true});
 });
}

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
