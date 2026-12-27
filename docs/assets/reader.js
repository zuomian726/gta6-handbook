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
let persist=true, clearPending=false;
const empty=()=>({type:'md',theme:'system',read:'cover',marks:[],done:[]});
let saved=empty();
try{
 const prior=JSON.parse(localStorage.getItem(key) || 'null');
 if(prior && typeof prior==='object'){
    saved.theme=['light','dark','system'].includes(prior.theme)?prior.theme:'system';
    saved.type=['sm','md','lg'].includes(prior.type)?prior.type:'md';
    saved.read=Object.hasOwn(listNames,prior.read)?prior.read:'cover';
    for(const field of ['marks','done'])if(Array.isArray(prior[field]))
        saved[field]=[...new Set(prior[field].filter(k=>typeof k==='string' && id(k) && id(k).closest('main')))];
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
    scrollTimer=setTimeout(()=>{if(active!=='cover'){saved.read=active;store()}},250);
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
function openPanel(name){
 const labels={searchpane:'搜索全书',prefs:'阅读设置',marks:'我的书签',confirm:'清除阅读记录？'};
 for(const section of $$('section',panel))section.hidden=section.id!==name;
 id('paneltitle').textContent=labels[name];
 if(!panel.open)panel.showModal();
 panel.scrollTop=0;document.body.style.overflow='hidden';
 if(name==='searchpane'){search.focus();search.select();runSearch()}
 if(name==='marks')showMarks();
 if(name==='confirm')id('leave').focus();
}
function closePanel(){if(panel.open)panel.close()}
panel.addEventListener('close',()=>{document.body.style.overflow='';searchToken++});
panel.addEventListener('click',ev=>{if(ev.target===panel){const r=panel.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)closePanel()}});
function reveal(e,flash=false){
 if(!e)return;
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
 if(flash){e.classList.remove('lit');void e.offsetWidth;e.classList.add('lit')}
 requestAnimationFrame(()=>{
    if(!e.isConnected)return;
    if(e.getBoundingClientRect().top<$('.mast').offsetHeight-2)e.scrollIntoView({block:'start'});
    track();manualMove=false;
    if(s && s.id!=='cover' && !clearPending){saved.read=s.id;store()}
 });
}
function loadPlaces(){
 if(loadingPlaces)return loadingPlaces;
 loadingPlaces=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='assets/places.js?v=20261227-1';
    script.onload=()=>{
        if(!Array.isArray(window.guidePoints)){reject(new Error('索引不可用'));return}
        data=window.guidePoints;
        for(const el of $$('option',id('kind')))pinOptions[el.value]={label:el.textContent,alias:el.dataset.alias||''};
        for(const el of $$('option',id('area')))areaOptions[el.value]=el.textContent;
        lookup=data.map((row,i)=>{
            const [pin,kind,area,name,x,y,cell,what,cue,near]=row;
            placeById.set(pin,i);
            return fold([name,pin,area,areaOptions[area],pinOptions[kind].label,pinOptions[kind].alias,cell,x,y,what,cue,near].join(' '));
        });
        updatePlaces();resolve(true);
    };
    script.onerror=()=>reject(new Error('地点索引载入失败'));
    document.head.append(script);
 }).catch(()=>{
    id('places-count').textContent='地点数据未载入。可重试或使用下方数据链接。';
    loadingPlaces=null;return false;
 });
 return loadingPlaces;
}
function matchesPin(i,words){
 return words.every(w=>lookup[i].includes(w) && (!/^[a-j](?:[1-9]|1[0-2])$/.test(w) || data[i][6].toLowerCase()===w));
}
function updatePlaces(){
 if(!lookup.length){loadPlaces();return}
 const words=tokens(id('place-query').value),kind=id('kind').value,area=id('area').value,all=id('show-special').checked;
 filtered=[];
 for(let i=0;i<data.length;i++){
    const row=data[i];
    if((all||!row[10])&&(!kind||kind===row[1])&&(!area||area===row[2])&&matchesPin(i,words))filtered.push(i);
 }
 offset=0;paintPlaces();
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
    d.append(node('p',[pinOptions[kind].label,what,special?'终极版专属':''].filter(Boolean).join(' · ')));
    if(near || cue)d.append(node('p',[near,cue].filter(Boolean).join('　/　')));
    if(detail)d.append(node('p',detail,'muted'));
    const last=node('p','X '+x+'　Y '+y+'　·　'+pin+'　','pinref');
    const copy=node('button','复制地点链接','small');copy.dataset.copy=pin;last.append(copy);d.append(last);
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
 id('place-query').value='';id('kind').value='';id('area').value='';id('show-special').checked=false;
}
let moveToken=0;
async function follow(target,update=true){
 const token=++moveToken;
 let name=unpack(target.slice(1)),point=name.startsWith('pin-'),filteredAtlas=name.startsWith('atlas?');
 const entry=id(name);
 if(!point && !filteredAtlas && !entry)return;
 if(entry && !point && !entry.closest('main'))return;
 closePanel();toggleToc(false);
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
 }else if(name==='cover'){scrollTo(0,0);track()}
 else {
    if(name==='atlas'){resetPlaceInput();updatePlaces()}
    reveal(entry,!Object.hasOwn(listNames,name));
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
            make(action,h.id,ps+'　/　'+xbox,'guide',h.textContent);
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
    counter.textContent='试试这些常用条目';
    const preset={all:['a02','a21','a23','a14','g19'],guide:['a02','a21','a23','a14','a29'],jobs:['g19','g30','g18','g24'],reference:['media','projects','rights']};
    if(scope==='pin'){
        for(const k of ['火烈鸟','定点跳伞','潜水装备','Vice City'])host.append(hit(k,'打开地点索引','atlas?q='+encodeURIComponent(k)));
    }else for(const key of preset[scope]){
        const item=catalog.find(e=>e.id===key);if(item)host.append(hit(item.title,item.chapter,key));
    }
    return;
 }
 let found=catalog.filter(e=>(scope==='all'||e.kind===scope)&&words.every(w=>e.hay.includes(w)));
 const rank=x=>x.pure===fold(query)?0:words.every(w=>x.pure.includes(w))?1:2;
 found.sort((a,b)=>rank(a)-rank(b));
 let pins=[];
 if(scope==='all'||scope==='pin'){
    counter.textContent='正在查询地点…';
    if(await loadPlaces())pins=data.reduce((acc,v,i)=>{if(matchesPin(i,words))acc.push(i);return acc},[]);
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
    if(t.dataset.kind!==undefined){
        const param=new URLSearchParams({kind:t.dataset.kind,q:t.dataset.q||''});
        follow('#atlas?'+param.toString());
    }else if(t.dataset.pin)follow('#'+t.dataset.pin);
    else follow(attr);
    return;
 }
 if(t.classList.contains('shade')){toggleToc(false);return}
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
    case 'purge':openPanel('confirm');break;
    case 'forget':
        clearTimeout(scrollTimer);clearPending=true;
        try{localStorage.removeItem(key)}catch{persist=false}
        saved=empty();appearance();scoreAll();$$('[data-star]').forEach(setMark);
        id('resume').hidden=true;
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
 if(['show-special','kind','area'].includes(el.id))updatePlaces();
});
search.addEventListener('input',()=>{
 clearTimeout(typingTimer);extraHits=0;searchToken++;
 typingTimer=setTimeout(runSearch,100);
});
search.addEventListener('keydown',e=>{
 if(e.key==='Enter' && !e.isComposing){
    clearTimeout(typingTimer);
    runSearch().then(()=>{if(panel.open)$('#results .hit')?.click()});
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
appearance();scoreAll();$$('[data-star]').forEach(setMark);html.classList.add('enhanced');
if(!/Mac|iPhone|iPad/.test(navigator.platform))$('kbd').textContent='Ctrl K';
if(saved.read!=='cover'){
 const a=node('a','接着上次阅读　·　'+listNames[saved.read]+' →');
 a.href='#'+saved.read;id('resume').append(a);id('resume').hidden=false;
}
if('IntersectionObserver' in window){
 const observe=new IntersectionObserver(entries=>{
    if(entries.some(e=>e.isIntersecting)){loadPlaces();observe.disconnect()}
 },{rootMargin:'720px 0px'});
 observe.observe(id('lookup'));
}else loadPlaces();
track();
if(location.hash)requestAnimationFrame(()=>follow(location.hash,false));
})();
