'use strict';
// A synthetic file captured after Q was assigned to the control group.
const slots=['Primary1','Primary2','Primary3','Secondary1','Secondary2','Ultimate'];
const keys=['Q','W','E','D','F','R'];
function exampleBindings(firstKey,alt=false,release=false){
 return slots.map((slot,i)=>{
  const key=i?keys[i]:firstKey;
  const name='Ability'+slot+'QuickCast';
  const raw='"'+name+'" { '+(key?'"Key" "'+key+'" ':'')+(alt&&!i?'"Modifier" "ALT" ':'')+'"Mode" "'+(release&&!i?'2':'1')+'" }';
  return {name,raw};
 });
}
const raw=entries=>entries.map(entry=>entry.raw).join('\n');
const source='"KeyBindings" { "Keys" { '+raw(exampleBindings(''))+' "ControlGroup1" { "Key" "Q" } } "Units" { "npc_dota_hero_earthshaker" { '+raw(exampleBindings('Q',false,true))+' } } }';
const layouts=[{targets:new Set(['chen']),entries:exampleBindings('Q',true)},{targets:new Set(['dragon_knight']),entries:exampleBindings('Q')}];
const heroes={chen:'Chen',dragon_knight:'Dragon Knight',earthshaker:'Earthshaker'};
const result=readBindings(buildResult(readBindings(source),layouts,Object.keys(heroes)));
for(const [id,title] of Object.entries(heroes)){
 const entry=result.templates.get(id).find(n=>n.name==='AbilityPrimary1QuickCast');
 const value=field=>entry.children.find(n=>n.name===field)?.value;
 const p=document.createElement('p');
 p.textContent=title+' · '+(value('Modifier')==='ALT'?'Alt+':'')+value('Key')+' · Quick Cast '+(value('Mode')==='2'?'при отпускании':'при нажатии');
 document.getElementById('result').append(p);
}
