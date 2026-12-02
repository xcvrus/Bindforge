'use strict';
// Keep source offsets so unrelated KeyValues entries survive byte-for-byte.
function readBindings(source) {
  const pattern = /\s+|\/\/[^\r\n]*|"[^"\r\n]*"|[{}]/gy;
  const tokens = [];
  let pos = 0;
  while (pos < source.length) {
    pattern.lastIndex = pos;
    const match = pattern.exec(source);
    if (!match) throw Error('Не удалось прочитать формат .lst.');
    pos = pattern.lastIndex;
    if (!/^\s|^\/\//.test(match[0])) tokens.push({value:match[0],start:match.index,end:pos});
  }
  let cursor = 0;
  function entries(depth) {
    if (depth > 32) throw Error('Слишком много вложенных разделов.');
    const result = [];
    while (cursor < tokens.length && tokens[cursor].value !== '}') {
      const key = tokens[cursor++], value = tokens[cursor++];
      if (!key.value.startsWith('"') || !value) throw Error('Повреждённая запись в файле.');
      const node = {name:key.value.slice(1,-1),start:key.start,end:value.end};
      if (value.value === '{') {
        node.children = entries(depth+1);
        const close = tokens[cursor++];
        if (close?.value !== '}') throw Error('Раздел файла не завершён.');
        node.close = close.start;
        node.end = close.end;
      } else if (value.value.startsWith('"')) node.value = value.value.slice(1,-1);
      else throw Error('Некорректное значение в файле.');
      result.push(node);
    }
    return result;
  }
  const roots = entries(0);
  const root = roots.find(n=>n.name==='KeyBindings');
  const section = name=>root?.children?.find(n=>n.name===name);
  const keys = section('Keys'), units = section('Units');
  if (cursor!==tokens.length || !keys?.children || (units && !units.children)) throw Error('Ожидается файл dotakeys_personal.lst с разделом Keys.');
  const abilityEntry = n=>/^Ability(Primary[123]|Secondary[12]|Ultimate)(QuickCast|AutoCast(?:Alternate2?)?)?$/.test(n.name) && n.children;
  const abilities = keys.children.filter(abilityEntry);
  const templates=new Map((units?.children||[]).filter(n=>n.children && n.name.startsWith("npc_dota_hero_")).map(n=>[n.name.slice(14),n.children.filter(abilityEntry)]));
  const heroes = new Set((units?.children||[]).filter(n=>n.name.startsWith('npc_dota_hero_')).map(n=>n.name.slice(14)));
  return {templates,keys,source,root,units,abilities,heroes,flag:section('PerUnitKeybinds')};
}
function transferable(n){return !n.name.includes("AutoCast")}
function resultEntries(data,sets,hero){
 const chosen=sets.find(s=>s.targets.has(hero));
 const existing=data.templates.get(hero);
 if(!chosen&&existing)return existing;
 return [...(chosen?.entries??data.abilities).filter(transferable),...(existing??[]).filter(n=>!transferable(n))];
}
function buildResult(data,sets,catalog){
 const nl=data.source.includes('\r\n')?'\r\n':'\n', edits=[],blocks=[];
 const raw=n=>n.raw??data.source.slice(n.start,n.end);
 for(const hero of new Set([...catalog,...data.heroes])){
  const existing=data.templates.get(hero);
  if(existing&&!sets.some(s=>s.targets.has(hero)))continue;
  const lines=resultEntries(data,sets,hero).filter(transferable).map(raw).join(nl);
  if(existing){
   const unit=data.units.children.find(n=>n.name==='npc_dota_hero_'+hero);
   for(const n of existing.filter(transferable))edits.push([n.start,n.end,'']);
   edits.push([unit.close,unit.close,nl+lines+nl]);
  }else blocks.push('"npc_dota_hero_'+hero+'"'+nl+'{'+nl+lines+nl+'}');
 }
 if(blocks.length){const at=data.units?.close??data.root.close;const group=blocks.join(nl);edits.push([at,at,data.units?nl+group+nl:nl+'"Units"'+nl+'{'+nl+group+nl+'}'+nl])}
 for(const n of data.abilities)for(const child of n.children)if(['Key','Modifier'].includes(child.name))edits.push([child.start,child.end,'']);
 if(data.flag?.value!=='1')edits.push([data.flag?.start??data.root.close,data.flag?.end??data.root.close,'"PerUnitKeybinds" "1"'+nl]);
 let out=data.source;
 for(const [a,b,v] of edits.sort((x,y)=>y[0]-x[0]))out=out.slice(0,a)+v+out.slice(b);
 return out;
}
