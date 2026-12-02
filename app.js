const $=id=>document.getElementById(id), KEY='kf-clear-v2';
const fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:3});
let state={maps:[],updated:null,delta:null,bonus:{}},busy=false,preferred=0;
try{const saved=localStorage.getItem(KEY);if(saved){const parsed=JSON.parse(saved);if(Array.isArray(parsed.maps))state={...state,...parsed}}}catch(e){$('status').textContent='저장소 접근 실패: 백업 파일을 사용하세요.'}
state.bonus ||= {};
const factor=m=>Number(state.bonus[m.mode])>0?Number(state.bonus[m.mode]):1;
const points=m=>Number(m.score)*factor(m);
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){$('status').textContent+='\n자동 저장 실패. 백업을 사용하세요.'}}
function render(){
 const maps=state.maps;
 $('total').textContent=fmt(maps.reduce((s,m)=>s+points(m),0))+' UP';
 $('count').textContent=maps.length+'개 등록 · 갱신 오류 '+maps.filter(m=>m.stale).length+'개 · 모바일 배율 미설정 '+maps.filter(m=>m.mode!=='pc'&&!state.bonus[m.mode]).length+'개';
 $('delta').textContent=state.delta===null?'이전 갱신 대비: —':'이전 갱신 대비 '+(state.delta>0?'+':'')+fmt(state.delta)+' UP';
 $('updated').textContent=state.updated?'마지막 전체 갱신: '+new Date(state.updated).toLocaleString('ko-KR'):'아직 전체 갱신 전';
 $('list').replaceChildren();
 for(const m of [...maps].sort((a,b)=>a.rank-b.rank)){
  const row=document.createElement('div');row.className='item';
  const info=document.createElement('div'),name=document.createElement('b'),detail=document.createElement('small');
  name.textContent=m.name;
  detail.textContent='#'+m.rank+' · '+fmt(points(m))+' UP (기본 '+fmt(m.score)+')'+(m.stale?' · 갱신 실패':'');
  info.append(name,detail);
  const select=document.createElement('select');
  for(const [value,label] of [['pc','PC'],['m120','모바일 120'],['m60','모바일 60']]){
   const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option);
  }
  select.value=m.mode||'pc';select.disabled=busy;select.onchange=()=>{m.mode=select.value;state.delta=null;save();render()};
  const remove=document.createElement('button');remove.className='secondary';remove.textContent='삭제';remove.disabled=busy;
  remove.onclick=()=>{if(confirm(m.name+' 삭제할까요?')){state.maps=state.maps.filter(x=>x.id!==m.id);state.delta=null;save();render()}};
  row.append(info,select,remove);$('list').append(row);
 }
 if(!maps.length)$('list').textContent='등록된 맵이 없습니다.';
 for(const id of ['add','refresh','import'])$(id).disabled=busy;
}
for(const [id,mode] of [['b120','m120'],['b60','m60']]){
 $(id).value=state.bonus[mode]??'';
 $(id).onchange=()=>{const v=Number($(id).value);state.bonus[mode]=Number.isFinite(v)&&v>0?v:null;state.delta=null;save();render()};
}
function parseMap(json){
 const d=json.data??json;
 if(!d||typeof d!=='object')throw Error('API 데이터 형식 오류');
 const id=d.level_id??d.id,rank=Number(d.rank??d.level_rank),score=Number(d.score),name=d.level_name??d.name;
 if(id==null||!name||!Number.isInteger(rank)||rank<1||d.score==null||!Number.isFinite(score)||score<0)throw Error('API 필수 필드가 없습니다');
 return {id:String(id),rank,score,name:String(name),stale:false};
}
async function fetchMap(value,by){
 const target='https://gmdkoreaforum.com/api/demonlist/levels/'+encodeURIComponent(value)+'?find_by='+encodeURIComponent(by);
 const routes=[['직접 연결',target],['cors.dev','https://proxy.cors.dev/?url='+encodeURIComponent(target)],['AllOrigins','https://api.allorigins.win/raw?url='+encodeURIComponent(target)]];
 const errors=[];
 for(const i of [...new Set([preferred,0,1,2])]){
  const [label,url]=routes[i],ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),10000);
  try{
   $('connection').textContent=label+' 연결 시도 중';
   const response=await fetch(url,{signal:ctrl.signal,credentials:'omit',cache:'no-store'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const m=parseMap(await response.json());
   if((by==='rank'&&m.rank!==Number(value))||(by==='id'&&m.id!==String(value)))throw Error('조회 결과 불일치');
   preferred=i;$('connection').textContent='연결 성공: '+label;return m;
  }catch(e){errors.push(label+': '+e.message)}finally{clearTimeout(timeout)}
 }
 $('connection').textContent='모든 연결 실패';
 throw Error(errors.join(' / '));
}
async function run(fn){
 if(busy)return;busy=true;render();
 try{await fn()}catch(e){$('status').textContent='오류: '+e.message}
 finally{busy=false;save();render()}
}
$('test').onclick=()=>run(async()=>{const m=await fetchMap(1,'rank');$('status').textContent='연결 성공: '+m.name+' (#'+m.rank+')'});
$('add').onclick=()=>run(async()=>{
 const input=$('ranks').value.trim();
 if(!input||!/^[\d,\s#]+$/.test(input))throw Error('숫자로 된 순위를 입력하세요');
 const ranks=[...new Set((input.match(/\d+/g)||[]).map(Number))];
 if(!ranks.length||ranks.length>200||ranks.some(n=>!Number.isSafeInteger(n)||n<1))throw Error('1 이상의 순위를 최대 200개 입력하세요');
 let added=0;const errors=[];
 for(const rank of ranks){
  $('status').textContent='#'+rank+' 조회 중';
  try{
   const m=await fetchMap(rank,'rank');
   if(!state.maps.some(x=>x.id===m.id)){m.mode=$('mode').value;state.maps.push(m);added++;save()}
  }catch(e){errors.push('#'+rank+': '+e.message);if($('connection').textContent==='모든 연결 실패')break}
 }
 state.delta=null;$('status').textContent=added+'개 추가\n'+errors.join('\n');
 if(!errors.length)$('ranks').value='';
});
$('refresh').onclick=()=>run(async()=>{
 if(!state.maps.length)throw Error('먼저 맵을 등록하세요');
 let diff=0,fail=0;
 for(let i=0;i<state.maps.length;i++){
  const old=state.maps[i];$('status').textContent='갱신 '+(i+1)+'/'+state.maps.length+': '+old.name;
  try{
   const newer=await fetchMap(old.id,'id');
   if(newer.id!==old.id)throw Error('맵 ID 불일치');
   newer.mode=old.mode||'pc';diff+=points(newer)-points(old);state.maps[i]=newer;save();
  }catch(e){old.stale=true;fail++}
 }
 state.delta=fail?null:diff;if(!fail)state.updated=new Date().toISOString();
 $('status').textContent='갱신 완료: 성공 '+(state.maps.length-fail)+'개, 실패 '+fail+'개';
});
$('export').onclick=()=>{
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));
 link.href=url;link.download='kf-clears-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('import').onclick=()=>$('file').click();
$('file').onchange=()=>run(async()=>{
 const file=$('file').files[0];if(!file)return;
 const obj=JSON.parse(await file.text());
 if(!Array.isArray(obj.maps)||obj.maps.some(m=>m.id==null||typeof m.name!=='string'||!Number.isInteger(m.rank)||m.rank<1||!Number.isFinite(m.score)||m.score<0))throw Error('올바른 백업 파일이 아닙니다');
 if(!confirm('기존 클리어 목록을 백업 파일로 교체할까요?'))return;
 state={maps:[...new Map(obj.maps.map(m=>[String(m.id),{...m,id:String(m.id)}])).values()],updated:null,delta:null,bonus:obj.bonus||{}};
 for(const [id,mode] of [['b120','m120'],['b60','m60']])$(id).value=state.bonus[mode]??'';
 $('status').textContent='복원 완료';$('file').value='';
});
render();