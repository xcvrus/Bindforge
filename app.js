const aliases={antimage:'Anti-Mage',rattletrap:'Clockwerk',shredder:'Timbersaw',necrolyte:'Necrophos',skeleton_king:'Wraith King',furion:"Nature’s Prophet",zuus:'Zeus',wisp:'Io',nevermore:'Shadow Fiend',abyssal_underlord:'Underlord',obsidian_destroyer:'Outworld Destroyer',magnataur:'Magnus',windrunner:'Windranger',doom_bringer:'Doom',centaur:'Centaur Warrunner',queenofpain:'Queen of Pain',life_stealer:'Lifestealer',vengefulspirit:'Vengeful Spirit'};
const nameOf=n=>aliases[n]||n.split('_').map(s=>s[0].toUpperCase()+s.slice(1)).join(' ');
const field=(entry,name)=>entry.children.find(n=>n.name===name)?.value;
const combo=n=>[field(n,'Modifier'),field(n,'Key')].filter(Boolean).join('+');
const $=id=>document.getElementById(id), E=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const slots=['Primary1','Primary2','Primary3','Secondary1','Secondary2','Ultimate'];
let data,sets=[],hero='chen',sequence=0;
const title=i=>i?'Набор '+(i+1):'Основной набор';
const people=()=>[...new Set([...roster,...data.heroes])].sort((a,b)=>nameOf(a).localeCompare(nameOf(b)));
function button(text,click){const b=E('button',text);b.onclick=click;return b}
function select(options,value,change){const s=E('select');for(const [v,t] of options)s.add(new Option(t,v));s.value=value;s.onchange=()=>change(s.value);return s}
function make(entries){return {entries:[...entries],targets:new Set(),source:'',variant:'QuickCast',open:false,query:''}}
function edit(s,name,changes){
 const old=s.entries.find(n=>n.name===name);
 const children=(old?.children||[]).filter(n=>!Object.hasOwn(changes,n.name));
 for(const [k,v] of Object.entries(changes))if(v)children.push({name:k,value:v});
 const raw='"'+name+'"\n{\n'+children.map(n=>n.start!==undefined?data.source.slice(n.start,n.end):'"'+n.name+'" "'+n.value+'"').join('\n')+'\n}';
 const entry={name,children,raw};
 if(old)s.entries.splice(s.entries.indexOf(old),1,entry);else s.entries.push(entry);
 render()
}
function capture(b,save){if(!loaded){$('file').click();return}b.textContent='Нажмите…';b.focus();b.onblur=render;
 function finish(key,mod){b.onblur=null;b.onkeydown=null;b.onpointerdown=null;b.onwheel=null;save(key,mod)}
 b.onkeydown=e=>{e.preventDefault();if(e.key==='Escape'){b.onblur=null;render();return}if(['Alt','Shift','Control','Meta'].includes(e.key))return;
 const k=({Space:'SPACE',Backquote:'`',ArrowUp:'UPARROW',ArrowDown:'DOWNARROW',ArrowLeft:'LEFTARROW',ArrowRight:'RIGHTARROW',Backslash:'\\',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/'}[e.code]||e.code.replace(/^(Key|Digit)/,'').toUpperCase());finish(['Delete','Backspace'].includes(e.key)?'':k,e.altKey?'ALT':'')};
 b.onpointerdown=e=>{e.preventDefault();finish('MOUSE'+([1,3,2,4,5][e.button]||1),e.altKey?'ALT':'')};b.onwheel=e=>{e.preventDefault();finish(e.deltaY<0?'MWHEELUP':'MWHEELDOWN',e.altKey?'ALT':'')};
}
let quickMode=true,quickSet,loaded=false,step=0;
function activeSets(){return quickMode?[quickSet]:sets}
let advancedVisited=false,pickerData;
$('change').onclick=()=>{
 if(quickMode&&!advancedVisited){sets=[make(quickSet.entries)];advancedVisited=true}
 quickMode=!quickMode;render();
};
function applySource(group,id){
 group.source=id;group.entries=[...(data.templates.get(id)||data.abilities)];
 group.pickSource=false;group.open=true;if(id)hero=id;render()
}
function attributeGrid(host,group=null){
 const choosing=Boolean(group?.pickSource);
 const search=E('input');search.type='search';search.placeholder='Найти героя';search.setAttribute('aria-label','Найти героя');
 const board=E('div');board.className='attributeBoard';
 function fill(){
  board.replaceChildren();
  for(const [attr,title] of [['str','Сила'],['agi','Ловкость'],['int','Интеллект'],['all','Универсалы'],['unknown','Другие']]){
   const names=people().filter(n=>(!choosing||data.templates.has(n))&&(attributes[n]||'unknown')===attr&&(nameOf(n)+' '+n).toLowerCase().includes(search.value.trim().toLowerCase()));if(!names.length)continue;
   const col=E('div');col.className='attributeCol '+attr;const heading=E('h4'),icon=E('img');icon.src='attributes/'+({str:'strength',agi:'agility',int:'intelligence',all:'universal'})[attr]+'.png';icon.alt=title;heading.title=title;if(attr==='unknown')heading.textContent=title;else heading.append(icon);col.append(heading);
   const tiles=E('div');tiles.className='faces';
   for(const n of names){
    const face=button('',()=>{hero=n;preview()});
    const img=E('img');img.src='portraits/'+n+'.png';img.alt='';img.loading='lazy';face.append(img);face.title=nameOf(n);face.setAttribute('aria-label',nameOf(n));
    if(data.heroes.has(n)){face.classList.add('profileFace');face.title+=' · Личный профиль';face.setAttribute('aria-label',face.title)}
    if(choosing){face.setAttribute('aria-pressed',group.source===n);face.onclick=()=>applySource(group,n)}
    else if(group){face.setAttribute('aria-pressed',group.targets.has(n));face.disabled=sets.some(o=>o!==group&&o.targets.has(n));face.onclick=()=>{group.targets.has(n)?group.targets.delete(n):group.targets.add(n);hero=n;render()}}
    face.onpointerenter=face.onfocus=()=>{hero=n;preview()};tiles.append(face)
   }col.append(tiles);board.append(col)
  }
  if(!board.children.length)board.append(E('p','Героев не найдено'))
 }search.oninput=fill;const tools=E('div');tools.className='atlasTools';tools.append(search,E('span','◆ Личный профиль'));host.append(tools,board);fill()
}
function render(){
 if(loaded&&pickerData!==data){$('picker').replaceChildren();attributeGrid($('picker'));pickerData=data}
 $('add').hidden=quickMode;
 $('sets').replaceChildren();activeSets().forEach((s,i)=>{
 const box=E('section'),head=E('div');head.className='heading';head.append(E('h2',title(i)));if(i)head.append(button('Удалить набор',()=>{sets.splice(i,1);render()}));box.append(head);
 if(quickMode)box.append(E('p','Этот набор получат герои без индивидуального профиля.'));
 const modes=E('div');modes.className='bar';for(const [v,t] of [['','Обычный каст'],['QuickCast','Quick Cast']]){const b=button(t,()=>{s.variant=v;render()});b.setAttribute('aria-pressed',s.variant===v);modes.append(b)}box.append(modes);
 const deck=E('div');deck.className='slots';slots.forEach((id,j)=>{const cell=E('div');cell.className='slot';const name='Ability'+id+s.variant,n=s.entries.find(x=>x.name===name);const key=button(n&&field(n,'Key')?combo(n):'—',()=>capture(key,(k,m)=>edit(s,name,{Key:k,Modifier:k?m:''})));if(n&&field(n,'Key'))key.classList.add(field(n,'Modifier')?.toUpperCase()==='ALT'?'bindAlt':'bindMain');cell.append(E('small','СЛОТ '+(j+1)),key);
 if(s.variant==='QuickCast'){const mode=n&&field(n,'Mode');cell.append(select([['','Из файла'],['1','↓ Нажатие'],['2','↑ Отпускание']],['1','2'].includes(mode)?mode:'',v=>edit(s,name,{Mode:v||field((data.templates.get(s.source)||data.abilities).find(x=>x.name===name)||{children:[]},'Mode')})))}deck.append(cell)});if(!loaded)deck.querySelectorAll('select').forEach(el=>el.disabled=true);box.append(deck,E('p','Нажмите на слот и введите клавишу или сочетание с Alt. Delete очищает назначение.'));
 if(!quickMode){
  const area=E('div');area.className='routing';
  const route=E('div');route.className='routeTabs';
  function tab(label,detail,source){
   const b=button('',()=>{s.open=!(s.open&&Boolean(s.pickSource)===source);s.pickSource=source;render()});
   b.setAttribute('aria-expanded',s.open&&Boolean(s.pickSource)===source);b.append(E('small',label),E('b',detail+' ▾'));return b
  }
  route.append(tab('Взять назначения из',s.source?nameOf(s.source):'Общие способности',true),tab('Применить к героям','Выбрано: '+s.targets.size,false));area.append(route);
  if(s.open){if(s.pickSource){area.append(E('p','Выберите профиль, чтобы скопировать его способности в набор.'),button('Использовать общие способности',()=>applySource(s,'')))}attributeGrid(area,s)}
  box.append(area)
 };$('sets').append(box)
 });preview();showStep()
}
const modeText=n=>n.name.endsWith('QuickCast')?({'1':'↓','2':'↑'}[field(n,'Mode')]||' QC'):n.name.endsWith('AutoCast')?' авто':'';
let showOriginal=false;
function preview(){
 const before=data.templates.get(hero)??data.abilities,after=resultEntries(data,activeSets(),hero),shown=showOriginal?before:after;
 const idx=activeSets().findIndex(s=>s.targets.has(hero));$('detail').replaceChildren(E('h3',nameOf(hero)),E('span',showOriginal?(data.heroes.has(hero)?'Исходный личный профиль':'Исходные общие назначения'):(idx>=0?title(idx):data.heroes.has(hero)?'Личный профиль':'Копия исходных общих назначений')));
 const diff=E('div');diff.className='diff';slots.forEach((id,i)=>{const desc=arr=>arr.filter(transferable).filter(n=>n.name.startsWith('Ability'+id)&&field(n,'Key')).map(n=>combo(n)+modeText(n)).join(' / ')||'—';const a=desc(before),b=desc(after);diff.append(E('span',(i+1)+' · '+(showOriginal?a:a===b?b:a+' → '+b))) });$('slotReadout').replaceChildren(...diff.children);$('before').setAttribute('aria-pressed',showOriginal);$('after').setAttribute('aria-pressed',!showOriginal);
 const bindings=new Map();for(const n of [...data.keys.children.filter(n=>n.children&&!/^(ShopTab|ShopSlot|Spectator|Cam)/i.test(n.name)&&!data.abilities.includes(n)),...shown]){const k=field(n,'Key');if(!k)continue;const code=(field(n,'Modifier')||'')+k.toUpperCase();if(!bindings.has(code))bindings.set(code,[]);bindings.get(code).push(n)}
 function cap(k,label=k){const c=E('span');c.append(E('b',label));c.className='cap';const hints=[];for(const mod of ['','ALT']){const ns=bindings.get(mod+k)||[];if(!ns.length)continue;c.classList.add(mod?'alternate':'ordinary');hints.push((mod?'Alt+':'')+k+' · '+ns.map(n=>n.name).join(', '));const j=slots.findIndex(id=>ns.some(n=>n.name.startsWith('Ability'+id)));if(j<0)continue;const mark=E('em',String(j+1));mark.className=mod?'alt':'';c.append(mark);const id=abilitiesByHero[hero]?.[j];if(!id||id==='generic_hidden'||['morphling','invoker','rubick','kez','lone_druid','troll_warlord'].includes(hero))continue;const im=E('img');im.className=mod?'alt':'';im.alt='';im.src='https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/abilities/'+id+'.png';im.onload=()=>mark.hidden=true;im.onerror=()=>im.remove();c.append(im)}c.title=hints.join('\n');if(k==='SPACE')c.style.flex=5;return c}
 $('map').replaceChildren(...KEY_ROWS.map(row=>{
  const line=E('div');line.className='row';
  for(const key of row){if(key.gap)continue;const tile=cap(key.id,key.id==='LIGHT'?'RGB':key.label);if(/^(ESCAPE|[LR](CTRL|WIN|SHIFT)|PRTSC|LIGHT|FN)$/.test(key.id))tile.classList.add('systemKey');tile.style.flex=String(key.gap||key.w||1);line.append(tile)}
  return line;
 }));
 const shell=E('div');shell.className='mouseShell';
 for(const [id,label,part] of [['MOUSE1','M1','left'],['MOUSE2','M2','right'],['MOUSE3','M3','wheel'],['MOUSE4','4','back'],['MOUSE5','5','forward']]){
  const tile=cap(id,label);tile.classList.add(part);tile.title=[id,tile.title].filter(Boolean).join(' · ');shell.append(tile)
 }
 const wheel=E('div');wheel.className='scrollKeys';wheel.append(cap('MWHEELUP','↑ Колесо'),cap('MWHEELDOWN','↓ Колесо'),cap('MOUSE4','M4'),cap('MOUSE5','M5'));$('mouse').replaceChildren(shell,wheel);
 const selected=new Set(activeSets().flatMap(s=>[...s.targets]));$('summary').textContent=(quickMode?'Новых профилей: ':'Выбрано вручную: ')+selected.size+' · Получат исходные общие: '+people().filter(n=>!selected.has(n)&&!data.heroes.has(n)).length+' · Общих назначений будет снято: '+data.abilities.filter(n=>field(n,'Key')).length;
}
$('before').onclick=()=>{showOriginal=true;preview()};$('after').onclick=()=>{showOriginal=false;preview()};$('add').onclick=()=>{if(quickMode){quickMode=false}const next=make(sets[0].entries);next.source=sets[0].source;next.open=true;sets.push(next);render();$('sets').lastElementChild.scrollIntoView({block:'center'})};
$('file').onchange=async e=>{const id=++sequence,file=e.target.files[0];if(!file)return;try{const bytes=await file.arrayBuffer();if(id!==sequence)return;data=readBindings(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));sets=[make(data.abilities)];$('download').disabled=false;sets[0].open=true;loaded=true;showOriginal=false;advancedVisited=false;quickMode=true;step=1;$('outcome').textContent='Общие клавиши способностей будут освобождены в скачанной копии.';quickSet=make(data.abilities);quickSet.targets=new Set(people().filter(n=>!data.heroes.has(n)));hero=people().find(n=>!data.heroes.has(n))||people()[0];$('work').hidden=false;$('status').textContent=file.name;render()}catch(err){loaded=false;step=0;showStep();$('status').textContent=err.message}};
$('download').onclick=()=>{const result=buildResult(data,activeSets(),roster);const check=readBindings(result);if(roster.some(n=>!check.heroes.has(n))||check.abilities.some(n=>field(n,'Key')))throw Error('Ошибка проверки результата');const u=URL.createObjectURL(new Blob([result]));const a=E('a');a.href=u;a.download='dotakeys_personal.lst';a.click();$('outcome').textContent='Файл подготовлен и передан браузеру для скачивания.';setTimeout(()=>URL.revokeObjectURL(u),2000)};

const stepNames=['Файл','Способности','Скачивание'];
function goStep(target){
 step=target;showStep();$('steps').scrollIntoView({block:'start'});
}
function showStep(){
 $('steps').hidden=false;
 $('steps').replaceChildren(...stepNames.map((name,i)=>{
  const b=button((i+1)+' · '+name,()=>goStep(i));b.disabled=i>0&&!loaded;
  if(i===step)b.setAttribute('aria-current','step');return b
 }));
 $('upload').hidden=step!==0;

 $('editing').hidden=step!==1;
 $('finish').hidden=step!==2;
 $('actions').hidden=step===0;
 $('next').hidden=step!==1;
 $('next').textContent='К скачиванию';
 $('modeTitle').textContent=quickMode?'Быстрая установка':'Выборочная установка';
 $('modeHint').textContent=quickMode?'Нужны разные клавиши для разных героев? Создайте отдельные наборы и выберите получателей по портретам.':'Выберите профиль-источник и отметьте героев, которые получат его назначения.';
 $('change').textContent=quickMode?'Расширенные настройки':'Вернуться к быстрой установке';


}
$('back').onclick=()=>goStep(step-1);
$('next').onclick=()=>goStep(step+1);
// Show the workspace immediately, with empty slots until a profile is opened.
data=readBindings('"KeyBindings" { "Keys" { } }');
sets=[make([])];sets[0].open=true;quickSet=make([]);

$('work').hidden=false;$('download').disabled=true;
$('status').textContent='Выберите dotakeys_personal.lst для переноса';
render();
