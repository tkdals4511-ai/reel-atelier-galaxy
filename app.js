/* REEL ATELIER GALAXY — v3.0.0
   No backend, no paid API; originals remain in device storage.
   Source contract: index.html, style.css, app.js, sw.js, manifest.webmanifest.
*/
'use strict';
const $ = id => document.getElementById(id);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const uid=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():`id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const fmt=t=>`${String(Math.floor(Math.max(0,t)/60)).padStart(2,'0')}:${String(Math.floor(Math.max(0,t)%60)).padStart(2,'0')}`;
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DEFAULT_SCENES=[
 {caption:'오늘, 새로운 이야기를 시작합니다',duration:2.4},
 {caption:'작은 장면이 큰 변화를 만듭니다',duration:2.8},
 {caption:'나만의 릴스를 완성하세요',duration:2.4}
];
const newScene=(overrides={})=>({id:uid(),assetId:'',caption:'',duration:2.5,sourceStart:0,fit:'cover',position:'middle',size:'medium',transition:'cut',zoom:'none',captionColor:'#ffffff',shotNote:'',refOCR:'',refVision:'',refAvg:null,refMotion:0,refStart:null,refThumb:'',...overrides});
const state={scenes:DEFAULT_SCENES.map(s=>newScene(s)),assets:[],selected:0,ref:null,music:null,analysis:null,transcript:'',playing:false,position:0,saving:false,exporting:false};
let db=null, animId=0, playOrigin=0, playOffset=0, exportAudioContext=null, installPrompt=null, exportUrl=null;
const preview=$('preview'), pctx=preview.getContext('2d',{alpha:false});
const assetById=id=>state.assets.find(a=>a.id===id);
const durationTotal=()=>state.scenes.reduce((sum,s)=>sum+Number(s.duration||0),0);
const selectedScene=()=>state.scenes[state.selected];
const notify=(message,kind='info')=>{ $('deviceState').textContent=message;$('statusDot').style.background=kind==='error'?'#ee9e98':'#8fd3ad';};

function openDatabase(){return new Promise((resolve,reject)=>{
 if(!('indexedDB' in window))return reject(new Error('저장소 지원 안 됨'));
 const request=indexedDB.open('reel-atelier-galaxy-v1',1);
 request.onupgradeneeded=()=>{const d=request.result; if(!d.objectStoreNames.contains('media'))d.createObjectStore('media',{keyPath:'id'});if(!d.objectStoreNames.contains('meta'))d.createObjectStore('meta',{keyPath:'key'});};
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
});}
function storeGet(store,key){return new Promise((resolve,reject)=>{if(!db)return resolve(null);const r=db.transaction(store,'readonly').objectStore(store).get(key);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});}
function storeAll(store){return new Promise((resolve,reject)=>{if(!db)return resolve([]);const r=db.transaction(store,'readonly').objectStore(store).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});}
function storePut(store,value){return new Promise((resolve,reject)=>{if(!db)return resolve();const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
function storeDelete(store,key){return new Promise((resolve,reject)=>{if(!db)return resolve();const tx=db.transaction(store,'readwrite');tx.objectStore(store).delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
function storeClear(store){return new Promise((resolve,reject)=>{if(!db)return resolve();const tx=db.transaction(store,'readwrite');tx.objectStore(store).clear();tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
async function persist(){
 const data={key:'project',scenes:state.scenes,selected:state.selected,referenceId:state.ref?.id||null,musicId:state.music?.id||null,analysis:state.analysis,transcript:state.transcript,updated:new Date().toISOString()};
 localStorage.setItem('reel-atelier-project',JSON.stringify(data));
 try{await storePut('meta',data);notify('프로젝트가 이 갤럭시에 저장되었습니다');}catch(err){notify('저장 공간 부족: 이전 파일을 정리해주세요','error');console.error(err);}
}
let saveDebounce;
function autosave(){clearTimeout(saveDebounce);saveDebounce=setTimeout(()=>persist(),450);}
function mediaURL(file){return URL.createObjectURL(file);}
function ensureAssetLoaded(asset){
 if(!asset||asset.element)return;
 if(asset.type==='image'){
  const img=new Image();img.src=asset.url;img.onload=()=>drawPreview();asset.element=img;
 } else {
  const video=document.createElement('video');video.src=asset.url;video.preload='auto';video.playsInline=true;video.muted=true;video.loop=false;video.addEventListener('loadeddata',drawPreview);asset.element=video;
 }
}
function toAsset(record){const a={id:record.id,name:record.name,type:record.type,file:record.file,url:mediaURL(record.file),element:null,sourceNode:null,aiType:record.aiType,aiConfidence:record.aiConfidence,aiBasis:record.aiBasis};ensureAssetLoaded(a);return a;}
async function loadProject(){
 try{db=await openDatabase();const records=await storeAll('media');state.assets=records.filter(x=>x.id!=='reference'&&x.id!=='music').map(toAsset);
  const ref=records.find(x=>x.id==='reference');if(ref){state.ref=toAsset({...ref,type:'video'});setReferenceUI();}
  const music=records.find(x=>x.id==='music');if(music){state.music={...music,url:mediaURL(music.file)};$('musicName').textContent=music.name;}
  const data=await storeGet('meta','project')||JSON.parse(localStorage.getItem('reel-atelier-project')||'null');
  if(data?.scenes?.length){state.scenes=data.scenes.map(s=>newScene(s));state.selected=clamp(data.selected||0,0,state.scenes.length-1);state.analysis=data.analysis||null;state.transcript=data.transcript||'';}
 }catch(err){console.warn('로컬 미디어 저장 복구 불가',err);const data=JSON.parse(localStorage.getItem('reel-atelier-project')||'null');if(data?.scenes?.length)state.scenes=data.scenes.map(s=>newScene(s));notify('일부 파일을 복구할 수 없습니다. 소재를 다시 추가하세요.','error');}
 renderAll();renderAnalysis();if(state.transcript){$('transcriptBox').hidden=false;$('transcriptText').value=state.transcript;}
}
async function addAssets(files){
 if(!files?.length)return;
 const picked=[...files].filter(f=>f.type.startsWith('image/')||f.type.startsWith('video/'));
 for(const f of picked){
  if(f.size>800*1024*1024){alert(`${f.name}은 800MB를 초과합니다. 휴대폰 메모리 부족을 피하기 위해 작은 파일로 나눠서 업로드해주세요.`);continue;}
  const record={id:uid(),name:f.name,type:f.type.startsWith('image/')?'image':'video',file:f};
  try{await storePut('media',record);}catch(err){alert(`${f.name} 저장 실패: 저장 공간이 부족할 수 있습니다.`);}
  state.assets.push(toAsset(record));
 }
 renderAssets();renderEditor();renderScenes();notify(`${picked.length}개 소재 추가 완료`);
}
function renderAssets(){
 const el=$('assetGallery');
 if(!state.assets.length){el.innerHTML='<div class="empty">업로드한 사진과 동영상이 이곳에 표시됩니다.</div>';return;}
 el.innerHTML=state.assets.map(a=>`<button type="button" class="assetCard" data-asset="${a.id}" title="선택한 컷에 배치"><div class="assetPreview">${a.type==='image'?`<img src="${a.url}" alt=""/>`:`<video src="${a.url}" muted playsinline preload="metadata"></video>`}</div><small>${escapeHTML(a.name)}</small></button>`).join('');
 el.querySelectorAll('[data-asset]').forEach(b=>b.addEventListener('click',()=>{const s=selectedScene();if(!s)return;s.assetId=b.dataset.asset;renderAll();autosave();$('editor').scrollIntoView({block:'center',behavior:'smooth'});}));
 $('neededText').textContent=`${state.assets.length}개 소재가 저장되었습니다. 각 컷을 선택하고 소재를 눌러 배치하세요.`;
}
function renderScenes(){
 const el=$('sceneList');
 el.innerHTML=state.scenes.map((s,i)=>{const a=assetById(s.assetId);let content=a?(a.type==='image'?`<img src="${a.url}" alt=""/>`:`<video src="${a.url}" muted playsinline preload="metadata"></video>`):s.refThumb?`<img src="${s.refThumb}" alt="참고 컷"/>`:'<span>✦</span>';
 return `<button class="sceneCard ${i===state.selected?'active':''}" type="button" data-scene="${i}"><div class="sceneThumb">${content}</div><div class="sceneMeta"><b>컷 ${i+1}</b> · ${Number(s.duration).toFixed(1)}초<p>${escapeHTML(s.caption)||'자막 없음'}</p></div></button>`;}).join('');
 el.querySelectorAll('[data-scene]').forEach(b=>b.addEventListener('click',()=>{pause();state.selected=Number(b.dataset.scene);state.position=state.scenes.slice(0,state.selected).reduce((x,s)=>x+s.duration,0);renderAll();}));
 $('totalLength').textContent=fmt(durationTotal());
}
function renderEditor(){
 const s=selectedScene();const inputs=['mediaSelect','captionInput','durationInput','sourceStart','fitSelect','posSelect','sizeSelect','transitionSelect','zoomSelect','captionColor','shotNote'];
 inputs.forEach(id=>$(id).disabled=!s);
 if(!s)return;
 $('sceneTitle').textContent=`컷 ${state.selected+1} 편집`;
 $('mediaSelect').innerHTML='<option value="">소재를 지정해주세요</option>'+state.assets.map(a=>`<option value="${a.id}">${escapeHTML(a.name)}</option>`).join('');
 $('mediaSelect').value=s.assetId||'';$('captionInput').value=s.caption||'';$('durationInput').value=s.duration;$('sourceStart').value=s.sourceStart;
 $('fitSelect').value=s.fit;$('posSelect').value=s.position;$('sizeSelect').value=s.size;$('transitionSelect').value=s.transition;$('zoomSelect').value=s.zoom||'none';$('captionColor').value=s.captionColor||'#ffffff';$('shotNote').value=s.shotNote||'';
 $('referenceReadout').innerHTML=s.refThumb?`<b>참고 ${(s.refStart||0).toFixed(1)}초</b> · 움직임 ${s.refMotion||0} · 화면 톤 ${escapeHTML(s.refTone||'미확인')}<br/>읽힌 자막: ${escapeHTML(s.refOCR||'미분석')}<br/>AI 장면 설명: ${escapeHTML(s.refVision||'미분석')}`:'참고 영상 컷을 분석하면 이곳에 장면 분석이 나타납니다.';
}
function renderAll(){renderScenes();renderEditor();renderAssets();drawPreview();renderAnalysis();}
function onFieldChange(id,key,parser=v=>v){$(id).addEventListener('input',()=>{const s=selectedScene();if(!s)return;s[key]=parser($(id).value);renderScenes();drawPreview();autosave();});}
function findSceneAt(t){let start=0;for(let i=0;i<state.scenes.length;i++){const s=state.scenes[i];if(t<start+s.duration||i===state.scenes.length-1)return{scene:s,index:i,local:clamp(t-start,0,s.duration),start};start+=s.duration;}return null;}
function wrapText(ctx,text,width,fontSize){
 const lines=[];for(const para of String(text||'').split('\n')){let line='';for(const char of [...para]){if(ctx.measureText(line+char).width>width&&line){lines.push(line);line=char;}else line+=char;}lines.push(line);}
 return lines.slice(0,5);
}
function drawCover(ctx,img,w,h,fit='cover'){
 const iw=img.videoWidth||img.naturalWidth||0,ih=img.videoHeight||img.naturalHeight||0;if(!iw||!ih)return;
 const scale=fit==='contain'?Math.min(w/iw,h/ih):Math.max(w/iw,h/ih);
 const dw=iw*scale,dh=ih*scale;ctx.save();const grade=window.REEL_ATELIER_BRAND?.get?.().theme||'dark';if('filter' in ctx)ctx.filter=grade==='light'?'contrast(1.055) brightness(1.05) saturate(.96)':'contrast(1.08) brightness(1.015) saturate(.92) sepia(.065)';ctx.drawImage(img,(w-dw)/2,(h-dh)/2,dw,dh);ctx.restore();
}
function drawFrame(ctx,w,h,t,{exportMode=false}={}){
 ctx.fillStyle='#0a1019';ctx.fillRect(0,0,w,h);
 const match=findSceneAt(t);if(!match)return;
 const {scene:s,index,local}=match;
 const grad=ctx.createLinearGradient(0,0,w,h);grad.addColorStop(0,'#344456');grad.addColorStop(.6,'#172333');grad.addColorStop(1,'#090e16');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
 const asset=assetById(s.assetId);
 if(asset){ensureAssetLoaded(asset);const element=asset.element;
 if(asset.type==='video'){
  const target=s.sourceStart+local;
  if(!exportMode&&element.readyState>=1&&Math.abs((element.currentTime||0)-target)>.3){try{element.currentTime=Math.min(target,Math.max(.01,(element.duration||999)-.03));}catch(_){}}
 }
 if(element&&((asset.type==='image'&&element.complete&&element.naturalWidth)||(asset.type==='video'&&element.readyState>=2))){
 const z=s.zoom==='in'?1+.10*(local/Math.max(.1,s.duration)):s.zoom==='out'?1.1-.10*(local/Math.max(.1,s.duration)):1;ctx.save();ctx.translate(w/2,h/2);ctx.scale(z,z);ctx.translate(-w/2,-h/2);drawCover(ctx,element,w,h,s.fit);ctx.restore();}
 } else {
  ctx.fillStyle='rgba(230,200,155,.22)';ctx.font=`600 ${w*.065}px sans-serif`;ctx.textAlign='center';ctx.fillText(`SCENE ${String(index+1).padStart(2,'0')}`,w/2,h*.39);
  ctx.font=`${w*.03}px sans-serif`;ctx.fillStyle='#c4cbda';ctx.fillText('여기에 내 사진이나 영상을 넣으세요',w/2,h*.62);
 }
 // cinematic overlay and letterbox-like gradient
 const shade=ctx.createLinearGradient(0,0,0,h);shade.addColorStop(0,'rgba(3,8,14,.48)');shade.addColorStop(.38,'rgba(0,0,0,0)');shade.addColorStop(.7,'rgba(0,0,0,.10)');shade.addColorStop(1,'rgba(0,0,0,.62)');ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
 if(s.transition==='fade'&&local<.32){ctx.fillStyle=`rgba(0,0,0,${(1-local/.32).toFixed(3)})`;ctx.fillRect(0,0,w,h);}
 if(s.transition==='flash'&&local<.14){ctx.fillStyle=`rgba(255,255,255,${(1-local/.14)*.78})`;ctx.fillRect(0,0,w,h);}
 if(s.transition==='slide'&&local<.3){ctx.fillStyle=`rgba(0,0,0,${(1-local/.3)*.38})`;ctx.fillRect(0,0,w,h);}
 if(s.caption){
  const sz=Math.round(w*({small:.057,medium:.077,large:.101}[s.size]||.077));const maxWidth=w*.85;
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`800 ${sz}px system-ui, 'Noto Sans KR',sans-serif`;
  const lines=wrapText(ctx,s.caption,maxWidth,sz),lineHeight=sz*1.4;
  const yBase=({top:h*.21,middle:h*.5,bottom:h*.78}[s.position]||h*.5)-((lines.length-1)*lineHeight/2);
  for(let i=0;i<lines.length;i++){
   const y=yBase+i*lineHeight;ctx.strokeStyle='rgba(0,0,0,.80)';ctx.lineJoin='round';ctx.lineWidth=Math.max(3,sz*.16);ctx.strokeText(lines[i],w/2,y,maxWidth);
   ctx.fillStyle=s.captionColor||'#ffffff';ctx.fillText(lines[i],w/2,y,maxWidth);
  }
 }
 // CanvasCaptureStream encoders may omit identical frames entirely.
 // Change only 6x6 pixels outside the content safe area to maintain timestamps
 // on still-photo scenes. At 1080px this is <0.00002 of the picture area.
 if(window.__reelExportFrameClock){
  const n=Math.floor(t*30)%4;ctx.fillStyle=['#0b111a','#141d28','#202a35','#111823'][n];ctx.fillRect(w-6,h-6,6,6);
 }
}
function drawPreview(){if(!pctx)return;drawFrame(pctx,preview.width,preview.height,clamp(state.position,0,Math.max(.01,durationTotal()-.001)));$('timecode').textContent=`${fmt(state.position)} / ${fmt(durationTotal())}`;}
function stopAllVideos(){for(const a of state.assets){if(a.type==='video'&&a.element){a.element.pause();a.element.muted=true;}}}
function previewLoop(now){if(!state.playing)return;state.position=playOffset+(now-playOrigin)/1000;if(state.position>=durationTotal()){pause();state.position=0;drawPreview();return;}
 const m=findSceneAt(state.position);for(const a of state.assets){if(a.type==='video'&&a.element){if(a.id===m?.scene.assetId){const target=m.scene.sourceStart+m.local;if(Math.abs((a.element.currentTime||0)-target)>.45&&a.element.readyState>=1){try{a.element.currentTime=target;}catch(_){}}
 a.element.muted=true;if(a.element.paused)a.element.play().catch(()=>{});}else a.element.pause();}}
 drawPreview();animId=requestAnimationFrame(previewLoop);}
function play(){if(state.exporting||!state.scenes.length)return;state.playing=true;playOffset=state.position;playOrigin=performance.now();$('playOverlay').style.display='none';animId=requestAnimationFrame(previewLoop);}
function pause(){state.playing=false;cancelAnimationFrame(animId);stopAllVideos();$('playOverlay').style.display='grid';}
function sceneAdd(){if(state.scenes.length>=30)return alert('최대 30컷까지 지원합니다.');pause();state.scenes.splice(state.selected+1,0,newScene({caption:'새로운 장면'}));state.selected++;renderAll();autosave();}
function sceneMove(delta){const j=state.selected+delta;if(j<0||j>=state.scenes.length)return;pause();const [s]=state.scenes.splice(state.selected,1);state.scenes.splice(j,0,s);state.selected=j;state.position=0;renderAll();autosave();}
function sceneClone(){if(state.scenes.length>=30)return;const s=selectedScene();state.scenes.splice(state.selected+1,0,newScene({...s,id:uid()}));state.selected++;renderAll();autosave();}
function sceneRemove(){if(state.scenes.length<=1)return alert('최소 한 컷은 필요합니다.');pause();state.scenes.splice(state.selected,1);state.selected=Math.max(0,Math.min(state.selected,state.scenes.length-1));state.position=0;renderAll();autosave();}

function setReferenceUI(){
 if(!state.ref)return;$('refPlayer').src=state.ref.url;
 $('refPlayer').onloadedmetadata=()=>{$('referenceDetails').textContent=`${state.ref.name} · ${fmt($('refPlayer').duration)} · 전체 장면 컷 분할 가능`;$('analyzeButton').disabled=false;};
 $('analyzeButton').disabled=false;$('referenceDetails').textContent=`${state.ref.name} · 컷 자동 감지를 눌러주세요`;
}
async function setReference(file){if(!file||!file.type.startsWith('video/'))return alert('동영상 파일을 선택해주세요.');
 if(state.ref?.url)URL.revokeObjectURL(state.ref.url);
 state.ref=toAsset({id:'reference',name:file.name,type:'video',file});state.analysis=null;state.transcript='';$('transcriptText').value='';$('transcriptBox').hidden=true;for(const scene of state.scenes){scene.refStart=null;scene.refThumb='';scene.refOCR='';scene.refVision='';scene.refAvg=null;}setReferenceUI();renderAnalysis();try{await storePut('media',{id:'reference',name:file.name,type:'video',file});}catch(err){notify('참고 영상 저장 공간 부족','error');}
 autosave();}
function once(el,event,timeout=8000){return new Promise((resolve,reject)=>{let timer;const cleanup=()=>{el.removeEventListener(event,onEvent);el.removeEventListener('error',onError);clearTimeout(timer);};const onEvent=()=>{cleanup();resolve();};const onError=()=>{cleanup();reject(new Error('영상 프레임을 읽지 못했습니다.'));};el.addEventListener(event,onEvent,{once:true});el.addEventListener('error',onError,{once:true});timer=setTimeout(()=>{cleanup();reject(new Error('영상 읽기 시간 초과'));},timeout);});}
async function seekTo(video,at){const target=clamp(at,0,Math.max(0,video.duration-.02));if(Math.abs(video.currentTime-target)<.035){if(video.readyState>=2)return;await once(video,'loadeddata',10000);return;}const promise=once(video,'seeked',10000);video.currentTime=target;await promise;}
function median(nums){const a=[...nums].sort((x,y)=>x-y);return a.length?a[Math.floor(a.length/2)]:0;}
/* V2: reference storyboard + editable shoot list + local media matching */
let localAIEngine=null, visionPipe=null, speechPipe=null, ocrWorker=null, remoteModule=null;
let aiBusy=false;
function relativeBrightness(rgb){return (rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722)/255;}
function sampleColor(canvas,ctx,img,w=80,h=144){
 canvas.width=w;canvas.height=h;ctx.drawImage(img,0,0,w,h);
 const d=ctx.getImageData(0,0,w,h).data;const vals=[0,0,0];let count=0;
 for(let i=0;i<d.length;i+=24){vals[0]+=d[i];vals[1]+=d[i+1];vals[2]+=d[i+2];count++;}
 return vals.map(v=>Math.round(v/count));
}
function toneName(rgb){if(!rgb)return '미확인';const [r,g,b]=rgb,v=relativeBrightness(rgb);if(v<.22)return '어두운 로우키';if(v>.76)return '밝은 하이키';if(r>g*1.13&&r>b*1.15)return '따뜻한 색감';if(b>r*1.10)return '차가운 색감';return '자연스러운 중간톤';}
function defaultShootNote(i,count,motion,tone){
 const hook=i===0?'첫 2초 후킹용 인트로':'',outro=i===count-1?'마무리·CTA 화면':'';
 const type=motion>=18?'움직임이 있는 세로 영상':'안정적으로 촬영한 세로 사진/영상';
 return [hook,outro,type,`${tone} 분위기의 구도`].filter(Boolean).join(' · ');
}
function renderAnalysis(){
 const c=$('shotChecklist'),summary=$('analysisSummary');if(!c||!summary)return;
 const scenes=state.scenes,analyzed=!!state.analysis;
 $('analysisBadge').textContent=analyzed?`${scenes.length}개 컷 확인`:'분석 대기';
 if(analyzed){const a=state.analysis,missing=scenes.filter(s=>!assetById(s.assetId)).length;
  summary.innerHTML=`<div class="metric"><strong>${scenes.length}</strong><small>추정 장면 수</small></div><div class="metric"><strong>${Number(a.duration||durationTotal()).toFixed(1)}s</strong><small>참고 영상 길이</small></div><div class="metric"><strong>${missing}</strong><small>미배치 소재</small></div><p>${escapeHTML(a.message||'장면 전환·색감·움직임을 기기에서 분석했습니다.')} · 분석된 컷은 추정값이며 수동 조정 가능합니다.</p>`;
 }else summary.innerHTML='<p>예시 릴스를 올리고 <b>영상 컷 자동 감지</b>를 누르세요. 장면·화면 톤·움직임을 분석하고 필요한 촬영 목록을 생성합니다.</p>';
 const checked=scenes.some(s=>s.refThumb);if(!checked){c.innerHTML='<p class="micro">예시 영상 분석 후 촬영 목록이 표시됩니다.</p>';return;}
 c.innerHTML=scenes.map((s,i)=>`<div class="shotRow"><img src="${s.refThumb||''}" alt="참고 장면 ${i+1}"/><div class="shotInfo"><strong>컷 ${i+1} · ${Number(s.duration||0).toFixed(1)}초</strong><p>${escapeHTML(s.shotNote||'교체할 소재를 업로드하세요.')}</p><em>참고: ${escapeHTML(s.refTone||'분석 대기')} · ${escapeHTML((s.refOCR||s.refVision||'').slice(0,65))}</em></div><b class="${assetById(s.assetId)?'shotFilled':'shotMissing'}">${assetById(s.assetId)?'배치됨':'필요'}</b></div>`).join('');
}
async function analyzeReference(){
 if(!state.ref)return alert('예시 릴스를 먼저 업로드하세요.');const button=$('analyzeButton');button.disabled=true;
 $('analyzeMsg').textContent='영상 프레임을 열고 있습니다…';
 const video=document.createElement('video');video.src=state.ref.url;video.muted=true;video.preload='auto';video.playsInline=true;
 try{
  if(video.readyState<1)await once(video,'loadedmetadata',16000);
  const len=clamp(video.duration||0,0,180);if(len<.25)throw Error('동영상 길이를 확인할 수 없습니다. 다른 MP4로 시도하세요.');
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=112;const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const step=window.REEL_ATELIER_FAST_MODE?clamp(len/42,.45,1.15):clamp(len/260,.20,.50),samples=[];let prev=null;
  for(let t=0;t<len-.04;t+=step){
   await seekTo(video,t);ctx.drawImage(video,0,0,64,112);const pix=ctx.getImageData(0,0,64,112).data;
   let diff=0,energy=0;const gray=new Uint8Array(64*112);
   for(let i=0,k=0;i<pix.length;i+=4,k++){const g=(pix[i]*.2126+pix[i+1]*.7152+pix[i+2]*.0722)|0;gray[k]=g;energy+=g;if(prev)diff+=Math.abs(g-prev[k]);}
   samples.push({t:+t.toFixed(3),diff:prev?diff/gray.length:0,light:energy/gray.length});prev=gray;
   if(samples.length%12===0){$('analyzeMsg').textContent=`영상 전체 분석 ${Math.round(t/len*100)}% · ${samples.length}프레임`;await new Promise(r=>setTimeout(r,0));}
  }
  const ds=samples.slice(1).map(v=>v.diff),sorted=[...ds].sort((a,b)=>a-b);
  const med=median(ds),upper=sorted[Math.floor(sorted.length*.88)]||0;
  const threshold=Math.max(17,med*2.7,Math.min(35,upper*.93));
  const cutEntries=[];let last=0;
  for(let k=1;k<samples.length;k++){
   const x=samples[k],prevS=samples[k-1];
   if(x.diff>threshold&&x.diff>(prevS?.diff||0)*1.35&&x.t-last>.42&&len-x.t>.30){cutEntries.push({t:x.t,score:x.diff});last=x.t;}
  }
  let cuts=[0,...cutEntries.sort((a,b)=>a.t-b.t).map(v=>v.t)];
  // Limit to 30: keep strongest boundaries when there are too many.
  const maxCuts=window.REEL_ATELIER_FAST_MODE?13:30;
  if(cuts.length>maxCuts){const keep=new Set(cutEntries.sort((a,b)=>b.score-a.score).slice(0,maxCuts-1).map(v=>v.t));cuts=[0,...[...keep].sort((a,b)=>a-b)];}
  if(cuts.length===1&&len>30){for(let t=30;t<len;t+=30)cuts.push(t);}
  const result=[];for(let i=0;i<cuts.length;i++){
   const start=cuts[i],end=(i+1<cuts.length?cuts[i+1]:len),length=end-start;if(length<.25)continue;
   await seekTo(video,Math.min(len-.08,start+Math.min(length*.5,.5)));
   const rgb=sampleColor(canvas,ctx,video,80,144),tone=toneName(rgb);
   const sub=samples.filter(q=>q.t>=start&&q.t<end),motion=Math.round(sub.reduce((x,q)=>x+q.diff,0)/Math.max(1,sub.length));
   // high-res enough to visually check framing in the shot checklist
   canvas.width=160;canvas.height=284;ctx.drawImage(video,0,0,160,284);
   result.push(newScene({duration:Math.max(.25,Math.min(30,+length.toFixed(2))),refStart:+start.toFixed(2),refThumb:canvas.toDataURL('image/jpeg',.7),refTone:tone,refAvg:rgb,refMotion:motion,shotNote:defaultShootNote(i,cuts.length,motion,tone),zoom:motion<6?'in':'none'}));
  }
  if(!result.length)throw Error('분석 가능한 컷을 발견하지 못했습니다.');
  pause();state.scenes=result;state.selected=0;state.position=0;
  state.analysis={duration:len,threshold,step,cutCount:cutEntries.length,message:cutEntries.length?`영상의 화면 변화 지점을 ${cutEntries.length}회 감지했습니다`:'명확한 컷 변화가 없어 하나의 긴 장면으로 판정했습니다'};
  $('analyzeMsg').textContent=`분석 완료 · ${result.length}컷 · 전체 ${len.toFixed(1)}초. 아래 촬영 목록을 확인하세요.`;
  renderAll();await persist();
 }catch(error){console.error(error);$('analyzeMsg').textContent=`분석 오류: ${error.message}`;}
 finally{video.pause();video.removeAttribute('src');video.load();button.disabled=false;}
}
async function signatureForAsset(a){
 if(a.signature)return a.signature;
 try{
  const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(a.type==='image'){
   const img=a.element||new Image();if(!img.complete||!img.naturalWidth)await once(img,'load',13000);
   a.signature=sampleColor(canvas,ctx,img);
  }else{
   const v=document.createElement('video');v.src=a.url;v.muted=true;v.playsInline=true;v.preload='auto';await once(v,'loadeddata',15000);
   const t=Math.min(.4,Math.max(0,(v.duration||1)-.1));if(t>.05)await seekTo(v,t);
   a.signature=sampleColor(canvas,ctx,v);v.pause();v.removeAttribute('src');v.load();
  }
 }catch(e){console.warn('자동 배치용 썸네일 실패',a.name,e);a.signature=[127,127,127];}
 return a.signature;
}
async function autoAssignAssets(){
 if(!state.assets.length)return alert('먼저 내 사진·영상 소재를 업로드하세요.');
 const button=$('autoAssign');button.disabled=true;button.textContent='소재 분석 및 배치 중…';
 try{
  const signatures=await Promise.all(state.assets.map(signatureForAsset));const used=new Map();
  for(const scene of state.scenes){let best=null,bestScore=Infinity;
   for(let i=0;i<state.assets.length;i++){
    const a=state.assets[i],rgb=signatures[i],ref=scene.refAvg||[128,128,128];
    const distance=Math.sqrt(rgb.reduce((sum,v,k)=>sum+(v-ref[k])**2,0));
    const typePenalty=scene.refMotion>12&&a.type==='image'?25:0;
    const reusePenalty=(used.get(a.id)||0)*90;const score=distance+typePenalty+reusePenalty;
    if(score<bestScore){bestScore=score;best=a;}
   }
   if(best){scene.assetId=best.id;used.set(best.id,(used.get(best.id)||0)+1);}
  }
  renderAll();autosave();notify('화면 색감·움직임 단서에 따라 자동 배치했습니다. 컷마다 확인하고 수정하세요.');
 }finally{button.disabled=false;button.textContent='내 소재 자동 배치';}
}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{a.remove();URL.revokeObjectURL(url);},2500);}
function downloadShotPlan(){
 const lines=['REEL ATELIER 촬영 체크리스트','',`생성: ${new Date().toLocaleString('ko-KR')}`,`참고 영상: ${state.ref?.name||'미등록'}`,`전체 길이: ${durationTotal().toFixed(1)}초`, ''];
 state.scenes.forEach((s,i)=>{lines.push(`[${i+1}번 컷] ${s.duration.toFixed(1)}초 / 예시 시작 ${s.refStart??'?'}초`,`- 촬영 방향: ${s.shotNote||'자료를 준비하세요'}`,`- 이미지 분석: ${s.refVision||s.refTone||'없음'}`,`- 화면 자막 OCR: ${s.refOCR||'없음'}`,`- 내 소재: ${assetById(s.assetId)?.name||'미지정'}`,`- 제작 자막: ${s.caption||'미지정'}`,'');});
 if(state.transcript)lines.push('참고 영상 음성 대본',state.transcript);
 downloadBlob(new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/plain;charset=utf-8'}),'REEL_ATELIER_shot_plan.txt');
}

/* Optional 100% local/open-model intelligence: downloads weights on first use.
   All actual edits are made in JavaScript; no paid inference endpoint. */
const MODEL_ID='Qwen3-0.6B-q4f16_1-MLC';
function deepStatus(text){$('deepAnalysisStatus').textContent=text;}
async function importTransformers(){
 if(remoteModule)return remoteModule;
 remoteModule=await import('https://esm.sh/@huggingface/transformers@3.8.1');
 remoteModule.env.allowRemoteModels=true;
 return remoteModule;
}
async function loadLocalAI(){
 if(localAIEngine){$('aiStatus').textContent='갤럭시 AI 모델이 준비되었습니다.';return localAIEngine;}
 if(aiBusy)return;
 if(!navigator.gpu){$('aiStatus').textContent='이 브라우저에서 WebGPU를 지원하지 않습니다. Chrome 최신 버전으로 시도하세요. 기본 직접·규칙 편집은 계속 사용 가능합니다.';return null;}
 aiBusy=true;$('loadAiModel').disabled=true;
 try{
  $('aiStatus').textContent='WebGPU를 확인하고 로컬 AI 엔진을 준비 중입니다…';
  const adapter=await navigator.gpu.requestAdapter();if(!adapter)throw Error('기기에서 사용 가능한 GPU 어댑터를 찾지 못했습니다.');
  const {CreateMLCEngine,prebuiltAppConfig}=await import('https://esm.sh/@mlc-ai/web-llm@0.2.82');
  if(!prebuiltAppConfig.model_list.some(m=>m.model_id===MODEL_ID))throw Error('이 WebLLM 버전에서 모델을 제공하지 않습니다.');
  localAIEngine=await CreateMLCEngine(MODEL_ID,{initProgressCallback:p=>{$('aiStatus').textContent=`모델 설치·로딩 ${Math.round((p.progress||0)*100)}% · ${p.text||''}`;}});
  $('aiBadge').textContent='갤럭시 로컬 AI 연결';$('aiStatus').textContent='AI 모델 실행 준비 완료 · 자막 재작성·자연어 편집을 사용할 수 있습니다.';
  return localAIEngine;
 }catch(e){console.warn('WebLLM 초기화 실패',e);$('aiStatus').textContent=`무료 AI 실행 실패: ${e.message} · 기본 편집은 정상적으로 사용할 수 있습니다.`;return null;
 }finally{aiBusy=false;$('loadAiModel').disabled=false;}
}
function parseAiJson(raw){
 let s=String(raw||'').replace(/<think>[\s\S]*?<\/think>/g,'').replace(/```(?:json)?/gi,'').replace(/```/g,'').trim();
 try{return JSON.parse(s);}catch(_){}
 const i=s.indexOf('{'),j=s.lastIndexOf('}');if(i>=0&&j>i)return JSON.parse(s.slice(i,j+1));
 throw new Error('AI가 편집 계획을 JSON 형태로 반환하지 않았습니다.');
}
async function askLocalAI(command){
 if(!localAIEngine){const m=await loadLocalAI();if(!m)return null;}
 const context={request:command,referenceVoice:state.transcript.slice(0,900),scenes:state.scenes.map((s,i)=>({i:i+1,caption:s.caption,seconds:s.duration,referenceText:s.refOCR,referenceVisual:s.refVision,shot:s.shotNote}))};
 const messages=[
  {role:'system',content:'당신은 한국어 인스타그램 릴스 편집 전문가다. 사용자가 지정한 편집만 적용하라. 짧고 자연스러운 한국어. 반드시 JSON 객체만 반환. 형태: {"captions":["1번 자막", ...], "seconds":[], "changes":"수정 요약"}. captions 배열은 각 컷마다 정확히 1개 요소. 수정하지 않는 컷은 기존 자막 유지. seconds 생략 가능. 원본 브랜드/영상/음악을 복사하려 하지 마라.'},
  {role:'user',content:JSON.stringify(context)}
 ];
 const out=await localAIEngine.chat.completions.create({messages,temperature:.35,max_tokens:900,response_format:{type:'json_object'}});
 const raw=out.choices?.[0]?.message?.content||'';
 const data=parseAiJson(raw);
 if(!Array.isArray(data.captions)||data.captions.length!==state.scenes.length)throw Error('AI가 컷 수와 맞지 않는 자막을 반환했습니다. 다시 시도하세요.');
 for(let i=0;i<state.scenes.length;i++){
  const value=data.captions[i];if(typeof value==='string')state.scenes[i].caption=value.slice(0,250);
  if(Array.isArray(data.seconds)&&typeof data.seconds[i]==='number')state.scenes[i].duration=clamp(data.seconds[i],.5,30);
 }
 renderAll();autosave();return data.changes||'모든 컷 자막 수정 완료';
}
async function aiRewriteCaptions(){
 const btn=$('aiRewrite');if(btn.disabled)return;btn.disabled=true;
 $('aiStatus').textContent='AI 자막 생성을 준비합니다…';
 try{
  const result=await askLocalAI('참고 영상의 장면 분석과 음성 흐름을 참고하되 내 콘텐츠로 사용할 수 있는 창의적인 한국어 릴스 자막을 컷별로 작성해줘. 첫 컷은 주목도를 높이고 마지막 컷에는 자연스러운 행동 유도를 넣어줘. 각 컷 4~14자 내외.');
  if(result)$('aiStatus').textContent='AI 생성 완료: '+result;
 }catch(e){$('aiStatus').textContent='AI 자막 생성 실패: '+e.message;}
 finally{btn.disabled=false;}
}
async function applyNaturalLanguageAI(cmd){
 const btn=$('applyCommand');btn.disabled=true;$('commandResult').textContent='무료 로컬 AI가 편집 명령을 해석하고 있습니다…';
 try{const result=await askLocalAI(cmd);$('commandResult').textContent=result||'AI 모델이 없어 규칙 편집 기능을 사용해 주세요.';}
 catch(e){$('commandResult').textContent='AI 편집 실패: '+e.message;}
 finally{btn.disabled=false;}
}
function loadScript(url){return new Promise((resolve,reject)=>{const sc=document.createElement('script');sc.src=url;sc.onload=resolve;sc.onerror=()=>reject(Error('OCR 라이브러리 연결 실패'));document.head.append(sc);});}
async function refVideoFrame(video,canvas,scene,width=480){
 canvas.width=width;canvas.height=Math.round(width*16/9);
 await seekTo(video,Math.max(0,(scene.refStart||0)+Math.min(.4,scene.duration*.35)));
 canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
 return canvas;
}
async function runOcrAnalysis(){
 if(!state.ref||!state.scenes.some(s=>s.refThumb))return alert('먼저 예시 영상 컷을 분석해주세요.');
 $('ocrButton').disabled=true;deepStatus('한글·영어 화면 자막 OCR 엔진을 불러오고 있습니다…');
 const video=document.createElement('video');video.src=state.ref.url;video.muted=true;video.playsInline=true;const canvas=document.createElement('canvas');
 try{
  if(!window.Tesseract)await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js');
  if(!ocrWorker)ocrWorker=await Tesseract.createWorker(['kor','eng'],1,{logger:()=>{}});
  if(video.readyState<1)await once(video,'loadedmetadata',12000);
  const maximum=window.REEL_ATELIER_FAST_MODE?Math.min(5,state.scenes.length):state.scenes.length;
  const selected=window.REEL_ATELIER_FAST_MODE?Array.from(new Set(Array.from({length:maximum},(_,k)=>Math.floor((k+.5)*state.scenes.length/maximum)))):state.scenes.map((_,k)=>k);
  for(const i of selected){
   const s=state.scenes[i];await refVideoFrame(video,canvas,s,window.REEL_ATELIER_FAST_MODE?320:420);
   const result=await ocrWorker.recognize(canvas);s.refOCR=String(result.data.text||'').replace(/\s+/g,' ').trim().slice(0,320);
   deepStatus(`참고 화면 문자 분석 ${selected.indexOf(i)+1}/${selected.length} · ${s.refOCR||'읽힌 문구 없음'}`);
   renderEditor();
  }
  renderAll();await persist();deepStatus('OCR 완료 · 참고 릴스의 화면 문구를 각 장면에 기록했습니다. 글꼴·효과는 별도 수동 편집이 필요합니다.');
 }catch(e){console.error(e);deepStatus('화면 문자 분석 실패: '+e.message+' · 직접 자막 편집은 가능합니다.');}
 finally{video.pause();video.removeAttribute('src');video.load();$('ocrButton').disabled=false;}
}
async function runVisionAnalysis(){
 if(!state.ref||!state.scenes.some(s=>s.refThumb))return alert('먼저 예시 영상 컷을 분석해주세요.');
 const button=$('visionButton');button.disabled=true;deepStatus('무료 이미지 설명 모델을 기기에 내려받는 중입니다…');
 try{
  if(!visionPipe){const tr=await importTransformers();visionPipe=await tr.pipeline('image-to-text','Xenova/vit-gpt2-image-captioning',{device:'wasm'});}
  for(let i=0;i<state.scenes.length;i++){
   const scene=state.scenes[i],result=await visionPipe(scene.refThumb,{max_new_tokens:48});
   scene.refVision=String(result?.[0]?.generated_text||'').trim();
   if(scene.refVision&&!scene.shotNote.includes('참고 장면:'))scene.shotNote+=` · 참고 장면: ${scene.refVision}`;
   deepStatus(`AI 장면 설명 ${i+1}/${state.scenes.length}: ${scene.refVision||'설명 생성 실패'}`);
   if(i%2===0){renderAnalysis();await new Promise(r=>setTimeout(r,0));}
  }
  renderAll();await persist();deepStatus('AI 장면 설명 완료. 경량 이미지 모델이 예시 화면을 설명한 결과이므로 촬영 전에 직접 확인하세요.');
 }catch(e){console.error(e);deepStatus('AI 장면 설명 실패: '+e.message+'. 수동 체크리스트는 계속 사용 가능합니다.');}
 finally{button.disabled=false;}
}
async function decodeReferenceAudio(){
 const file=state.ref?.file;if(!file)throw Error('예시 릴스를 업로드하세요.');
 if(file.size>180*1024*1024)throw Error('음성 분석은 180MB 이하 파일부터 지원합니다. 영상 파일을 압축하거나 짧게 잘라주세요.');
 const ctx=new(window.AudioContext||window.webkitAudioContext)();
 try{
  const decoded=await ctx.decodeAudioData(await file.arrayBuffer());
  const len=Math.ceil(decoded.duration*16000),offline=new OfflineAudioContext(1,len,16000);
  const node=offline.createBufferSource();node.buffer=decoded;node.connect(offline.destination);node.start();
  const rendered=await offline.startRendering();return rendered.getChannelData(0).slice();
 }finally{await ctx.close();}
}
async function runSpeechAnalysis(){
 if(!state.ref)return alert('먼저 예시 릴스를 업로드하세요.');const button=$('asrButton');button.disabled=true;deepStatus('예시 영상에서 실제 음성 신호를 읽고 있습니다…');
 try{
  const audio=await decodeReferenceAudio();const tr=await importTransformers();
  if(!speechPipe){deepStatus('다국어 Whisper 무료 음성인식 모델을 기기에 설치하고 있습니다…');speechPipe=await tr.pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{device:'wasm'});}
  const segSize=30*16000;const texts=[];
  for(let k=0;k<audio.length;k+=segSize){const sub=audio.slice(k,Math.min(k+segSize,audio.length));if(sub.length<8000)break;
   deepStatus(`AI 음성 전사 ${Math.round(k/audio.length*100)}% · ${Math.floor(k/16000)}초부터`);
   const result=await speechPipe(sub,{language:'korean',task:'transcribe'});
   texts.push(String(result.text||'').trim());
  }
  state.transcript=texts.join(' ').trim();$('transcriptText').value=state.transcript;$('transcriptBox').hidden=false;
  await persist();deepStatus('음성 전사 완료 · 아래 대본을 확인·수정하세요. 음악과 효과음은 전사되지 않을 수 있습니다.');
 }catch(e){console.error(e);deepStatus('음성 전사 실패: '+e.message+' · 아래에 대사를 직접 입력할 수 있습니다.');$('transcriptBox').hidden=false;}
 finally{button.disabled=false;}
}

function applyCommand(){
 const cmd=$('commandInput').value.trim();if(!cmd)return;
 const str=cmd.replace(/\s+/g,' '),match=str.match(/(\d+)\s*번\s*컷?/),index=match?Number(match[1])-1:null;
 const targets=index!==null?(state.scenes[index]?[state.scenes[index]]:[]):/전체|모든/.test(str)?state.scenes:selectedScene()?[selectedScene()]:[];
 if(!targets.length){$('commandResult').textContent='해당 컷이 없습니다.';return;}
 let updated=false,description=[];
 const seconds=str.match(/(\d+(?:\.\d+)?)\s*초/);
 if(seconds){const s=clamp(Number(seconds[1]),.5,30);targets.forEach(x=>x.duration=s);updated=true;description.push(`길이 ${s}초`);}
 if(/자막.*(크게|키워|확대)/.test(str)){targets.forEach(x=>x.size='large');updated=true;description.push('자막 크게');}
 if(/자막.*(작게|줄여)/.test(str)){targets.forEach(x=>x.size='small');updated=true;description.push('자막 작게');}
 if(/자막.*(아래|하단)/.test(str)){targets.forEach(x=>x.position='bottom');updated=true;description.push('자막 하단');}
 if(/자막.*(위|상단)/.test(str)){targets.forEach(x=>x.position='top');updated=true;description.push('자막 상단');}
 if(/자막.*(중앙|가운데)/.test(str)){targets.forEach(x=>x.position='middle');updated=true;description.push('자막 중앙');}
 if(/(자막|문구).*(없애|삭제|지워)/.test(str)){targets.forEach(x=>x.caption='');updated=true;description.push('자막 삭제');}
 const quote=str.match(/(?:자막|문구)(?:을|를|은)?\s*[‘'“"]([^’'”"]+)[’'”"]/);
 if(quote){targets.forEach(x=>x.caption=quote[1]);updated=true;description.push('문구 변경');}
 if(/페이드/.test(str)){targets.forEach(x=>x.transition='fade');updated=true;description.push('페이드 적용');}
 if(updated){renderAll();autosave();$('commandResult').textContent=`적용 완료: ${description.join(' · ')}`;}
 else if(localAIEngine){applyNaturalLanguageAI(cmd);}
 else {$('commandResult').textContent='이 명령은 아직 지원하지 않습니다. AI 모델을 준비하면 자연어 편집이 가능합니다. 예: "2번 컷 3초로", "1번 자막을 ‘오늘부터 시작’으로". 이 기능은 AI 챗봇이 아닌 규칙 기반입니다.';}
}

async function exportVideo(){
 if(state.exporting)return;
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){$('exportStatus').textContent='현재 브라우저에 영상 녹화 기능이 없습니다. 갤럭시 Chrome 최신 버전을 사용해주세요.';return;}
 if(!state.scenes.length)return;
 const withMedia=state.scenes.some(s=>!!assetById(s.assetId));
 const textOnly=!!state.analysis&&state.scenes.every(s=>window.REEL_ATELIER_DIRECTOR?.guidedType(s)==='text');
 if(!withMedia&&!textOnly){$('exportStatus').textContent='영상에 필요한 사진·동영상이 없습니다. 해당 컷에 자료를 추가해주세요.';return;}
 pause();state.exporting=true;$('exportButton').disabled=true;$('exportProgress').hidden=false;$('exportProgress').value=0;$('downloadLink').hidden=true;
 if(exportUrl){URL.revokeObjectURL(exportUrl);exportUrl=null;}
 const width=Number($('resolution').value),height=Math.round(width*16/9),fps=Number($('fps').value),total=durationTotal();
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d',{alpha:false});
 // Rebuild video nodes so repeated exports can open a new AudioContext cleanly.
 // An HTMLMediaElement can only be attached to a MediaElementAudioSourceNode once.
 const usedVideoAssets=state.assets.filter(a=>a.type==='video'&&state.scenes.some(s=>s.assetId===a.id));
 for(const asset of usedVideoAssets){
   try{asset.element?.pause();}catch(_){}
   const element=document.createElement('video');element.src=asset.url;element.preload='auto';element.playsInline=true;element.muted=true;element.loop=false;
   asset.element=element;asset.sourceNode=null;
   try{if(element.readyState<2)await once(element,'loadeddata',16000);}catch(err){console.warn('선행 비디오 프레임 로드 실패:',asset.name,err);}
 }
 const candidates=['video/mp4;codecs="avc1.42E01E,mp4a.40.2"','video/mp4;codecs="avc1.42E01E"','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
 let mime=candidates.find(x=>MediaRecorder.isTypeSupported(x));
 if(!mime){$('exportStatus').textContent='이 브라우저는 영상 출력 코덱을 지원하지 않습니다.';state.exporting=false;$('exportButton').disabled=false;return;}
 let audio=null,stream=null,recorder=null,audioSources=[],musicEl=null;
 try{
  $('exportStatus').textContent=`${width} × ${height} · ${fps} FPS 영상 제작을 시작합니다.`;
  stream=canvas.captureStream(fps);
  window.__reelExportFrameClock=true;
  const exportVideoTrack=stream.getVideoTracks()[0];
  // MediaRecorder is a compatibility fallback; validate its result before download.
  const hasSound=!!$('soundCheck').checked||!!state.music;
  if(hasSound){
   try{
    audio=new (window.AudioContext||window.webkitAudioContext)();await audio.resume();
    const dest=audio.createMediaStreamDestination();
    const voiceBus=typeof audio.createDynamicsCompressor==='function'?audio.createDynamicsCompressor():dest;if(voiceBus!==dest){voiceBus.threshold.value=-22;voiceBus.knee.value=16;voiceBus.ratio.value=2.5;voiceBus.attack.value=.005;voiceBus.release.value=.2;voiceBus.connect(dest);}if($('soundCheck').checked){for(const a of state.assets.filter(a=>a.type==='video'&&state.scenes.some(s=>s.assetId===a.id))){ensureAssetLoaded(a);let node=a.sourceNode;if(!node){node=audio.createMediaElementSource(a.element);a.sourceNode=node;}const gain=audio.createGain();gain.gain.value=.95;node.connect(gain).connect(voiceBus);audioSources.push({asset:a,gain});}}
    if(state.music){musicEl=new Audio(state.music.url);musicEl.loop=true;musicEl.preload='auto';const source=audio.createMediaElementSource(musicEl),gain=audio.createGain();gain.gain.value=$('soundCheck').checked?.12:.22;source.connect(gain).connect(dest);}
    dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
   }catch(err){console.warn('오디오 합성 비활성화',err);$('exportStatus').textContent='음성 합성을 사용할 수 없어 무음 영상으로 계속합니다.';}
  }
  const chunks=[];
  try{recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:width>=1080?8000000:width>=720?4300000:2200000,audioBitsPerSecond:128000});}
  catch(_){mime='video/webm';recorder=new MediaRecorder(stream,{mimeType:mime});}
  let stopped=false;
  const finish=new Promise((resolve,reject)=>{
   recorder.ondataavailable=ev=>{if(ev.data?.size)chunks.push(ev.data);};
   recorder.onerror=ev=>reject(ev.error||new Error('녹화 중 오류'));
   recorder.onstop=()=>{stopped=true;resolve();};
  });
  recorder.start(1000);
  if(musicEl){try{await musicEl.play();}catch(err){console.warn('음악 재생 실패',err);}}
  const start=Date.now();let activeAssetId='',activeSceneIndex=-1;
  await new Promise((resolve,reject)=>{
   function frame(now){
    const t=Math.min(total,(Date.now()-start)/1000);const m=findSceneAt(t);
    if(m){const id=m.scene.assetId;if(id!==activeAssetId||m.index!==activeSceneIndex){
     activeSceneIndex=m.index;
     for(const a of state.assets){if(a.type==='video'&&a.element&&a.id!==id)a.element.pause();}
     activeAssetId=id;const a=assetById(id);if(a?.type==='video'){const element=a.element;try{element.currentTime=m.scene.sourceStart;}catch(_){}}
    }
    const a=assetById(id);
    if(a?.type==='video'){
     const video=a.element,target=m.scene.sourceStart+m.local;
     if(video.readyState>=1&&Math.abs((video.currentTime||0)-target)>.65){try{video.currentTime=target;}catch(_){}}
     if(video.paused){video.muted=!audio;video.play().catch(()=>{});}
    }
    }
    drawFrame(ctx,width,height,t,{exportMode:true});
    if(exportVideoTrack?.requestFrame){try{exportVideoTrack.requestFrame();}catch(_){}}
    $('exportProgress').value=total?Math.min(100,t/total*100):0;
    if(Math.floor(t)%2===0)$('exportStatus').textContent=`영상 제작 중 ${Math.floor($('exportProgress').value)}% · 화면을 닫지 마세요.`;
    if(t<total){setTimeout(()=>requestAnimationFrame(frame),Math.max(6,Math.round(1000/fps)-6));}else{resolve();}
   }
   requestAnimationFrame(frame);
  });
  // Give the encoder time to retain the very last frame, especially for stills.
  await new Promise(r=>setTimeout(r,130));
  if(recorder.state!=='inactive')recorder.stop();await finish;
  if(!chunks.length)throw new Error('출력 파일이 비어 있습니다.');
  const type=recorder.mimeType||mime,ext=type.includes('mp4')?'mp4':'webm';
  const blob=new Blob(chunks,{type});exportUrl=URL.createObjectURL(blob);
  const link=$('downloadLink');link.href=exportUrl;link.download=`REEL_ATELIER_${new Date().toISOString().replace(/[:.]/g,'-')}.${ext}`;link.hidden=false;
  let actualLength=null;
  try{
   const check=document.createElement('video');check.preload='metadata';check.src=exportUrl;
   await once(check,'loadedmetadata',9000);actualLength=check.duration;
   check.removeAttribute('src');check.load();
  }catch(e){console.warn('출력 영상 길이 자동 검증 불가',e);}
  const mismatch=Number.isFinite(actualLength)&&Math.abs(total-actualLength)>Math.max(.7,total*.08);
  if(!Number.isFinite(actualLength)||actualLength<=0||mismatch){
    link.hidden=true;URL.revokeObjectURL(exportUrl);exportUrl=null;
    $('exportStatus').textContent=Number.isFinite(actualLength)?`출력 검증 실패: 계획 ${total.toFixed(1)}초 / 실제 ${actualLength.toFixed(1)}초. 잘린 영상은 저장하지 않습니다. 갤럭시에서 정밀 MP4(WebCodecs)를 사용하거나 설정을 변경해 다시 시도하세요.`:'출력 검증 실패: 저장한 영상의 재생 길이를 확인할 수 없습니다. 완성 영상으로 저장하지 않습니다.';
  }else $('exportStatus').textContent=`기본 녹화 방식 영상 길이 검증 통과 · ${ext.toUpperCase()} · ${(blob.size/1024/1024).toFixed(1)} MB · ${actualLength.toFixed(1)}초. 영상·음성을 실제 재생해 확인하세요.`;
  if(ext==='mp4'){
   try{const part=await blob.slice(Math.max(0,blob.size-180000)).arrayBuffer();
    const tag=new TextDecoder('latin1').decode(part);
    if(tag.includes('Opus')){$('exportStatus').textContent+=' ※ 이 MP4에는 Opus 음성이 있어 Instagram에 바로 올릴 수 없을 수 있습니다. 정밀 MP4 인코딩을 사용하거나 원본 소리를 끄고 재출력하세요.';}
   }catch(_){ }
  }
  $('exportProgress').value=100;
 }catch(err){console.error(err);$('exportStatus').textContent=`제작 실패: ${err.message}. 해상도를 540으로 낮추고 다시 시도해 보세요.`;}
 finally{window.__reelExportFrameClock=false;try{if(recorder?.state==='recording')recorder.stop();}catch(_){ }stream?.getTracks().forEach(t=>t.stop());musicEl?.pause();stopAllVideos();if(audio){try{await audio.close();}catch(_){}}state.exporting=false;$('exportButton').disabled=false;drawPreview();}
}


/* On-device compatibility check: never claim functionality based only on installation. */
function runCompatibilityCheck(){
 const supported={
  localStorage:(()=>{try{const k='reel-diagnostic';localStorage.setItem(k,'1');localStorage.removeItem(k);return true;}catch(e){return false;}})(),
  indexedDB:('indexedDB' in window),
  mediaRecorder:(typeof MediaRecorder!=='undefined'),
  canvasCapture:!!HTMLCanvasElement.prototype.captureStream,
  h264Mp4:typeof MediaRecorder!=='undefined'&&['video/mp4;codecs="avc1.42E01E"','video/mp4'].some(x=>MediaRecorder.isTypeSupported(x)),
  webm:typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported('video/webm'),
  webGPU:!!navigator.gpu,
  preciseMP4:!!window.VideoEncoder&&!!window.VideoFrame,
  https:location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1',
  serviceWorker:('serviceWorker' in navigator),
  visualViewport:!!window.visualViewport
 };
 const critical=supported.localStorage&&supported.indexedDB&&supported.mediaRecorder&&supported.canvasCapture;
 const summary=critical?'핵심 편집 기능 사용 가능':'중요 기능이 지원되지 않아 일부 기능이 제한됩니다';
 const el=$('compatibilityResult');if(el){el.innerHTML=`<b>${summary}</b><br>${Object.entries(supported).map(([k,v])=>`${v?'✓':'⚠'} ${k}`).join(' · ')}<br>MP4 지원 여부만으로 Instagram 호환성을 보증할 수 없습니다.`;}
 return supported;
}
/* Accurate offline-inference-free rendering: WebCodecs assigns timestamps to every
   frame. The open-source muxer is loaded on demand from jsDelivr; without initial
   network access the local MediaRecorder fallback remains available. */
let localMuxerModule=null;
async function ensureMuxer(){
 if(localMuxerModule)return localMuxerModule;
 localMuxerModule=await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.mjs');
 return localMuxerModule;
}
async function checkWebCodecsAVC(width,height,fps){
 if(!window.VideoEncoder || !window.VideoFrame)return null;
 for(const codec of ['avc1.42E01F','avc1.640028']){
  try{
   const config={codec,width,height,bitrate:width>=1080?8000000:width>=720?4500000:2200000,framerate:fps,hardwareAcceleration:'prefer-hardware',avc:{format:'avc'}};
   const {supported,config:accepted}=await VideoEncoder.isConfigSupported(config);
   if(supported)return accepted||config;
  }catch(_){}
 }
 return null;
}
async function createAudioMix(total,scenes){
 if(!(window.AudioEncoder&&window.AudioData&&window.OfflineAudioContext))return null;
 if(total>90)throw Error('90초를 넘는 음성 합성은 기기 메모리 부족을 피하기 위해 제한합니다.');
 const wanted=!!$('soundCheck').checked||!!state.music;
 if(!wanted)return null;
 const sampleRate=48000,numberOfChannels=2;
 const opts={codec:'mp4a.40.2',sampleRate,numberOfChannels,bitrate:128000};
 const support=await AudioEncoder.isConfigSupported(opts);
 if(!support.supported)throw Error('이 갤럭시에서는 AAC 오디오 인코딩을 지원하지 않습니다.');
 const offline=new OfflineAudioContext(numberOfChannels,Math.ceil(total*sampleRate),sampleRate);
 const decodedCache=new Map();
 async function decoded(file,id){
  if(decodedCache.has(id))return decodedCache.get(id);
  if(file.size>180*1024*1024)throw Error('180MB 이상의 영상 음성 디코딩은 메모리 부족 위험이 있어 제한됩니다.');
  const buffer=await offline.decodeAudioData(await file.arrayBuffer());
  decodedCache.set(id,buffer);return buffer;
 }
 let startAt=0,tracks=0;
 if($('soundCheck').checked){
  for(const s of scenes){
   const a=assetById(s.assetId);
   if(a?.type==='video'){
    try{
     const audio=await decoded(a.file,a.id);
     const source=offline.createBufferSource(),gain=offline.createGain();
     source.buffer=audio;gain.gain.value=.95;source.connect(gain).connect(offline.destination);
     const available=Math.min(s.duration,audio.duration-Math.max(0,s.sourceStart));
     if(available>0){source.start(startAt,Math.max(0,s.sourceStart),available);tracks++;}
    }catch(e){console.warn('소재 음성을 합성할 수 없음',a.name,e);}
   }
   startAt+=s.duration;
  }
 }
 if(state.music){
  const music=await decoded(state.music.file,'background-music');
  if(music.duration>.01){const source=offline.createBufferSource(),gain=offline.createGain();
   source.buffer=music;source.loop=true;gain.gain.value=.24;source.connect(gain).connect(offline.destination);source.start(0);tracks++;
  }
 }
 if(!tracks)return null;
 return {audioBuffer:await offline.startRendering(),opts,sampleRate};
}
async function exportWebCodecs(){
 const width=Number($('resolution').value),height=Math.round(width*16/9),fps=Number($('fps').value),total=durationTotal();
 if(!state.scenes.length || !state.scenes.some(s=>!!assetById(s.assetId)))throw Error('내 영상·사진을 최소 하나 배치해야 합니다.');
 if(!Number.isFinite(total)||total<=0||total>90)throw Error('완성 영상 길이는 0~90초 이내여야 합니다.');
 const config=await checkWebCodecsAVC(width,height,fps);
 if(!config)throw Error('이 브라우저가 WebCodecs H.264를 지원하지 않습니다.');
 const {Muxer,ArrayBufferTarget}=await ensureMuxer();
 const plan=state.scenes.map(s=>({...s}));
 let audioMix=null;
 if($('soundCheck').checked||state.music){
  try{audioMix=await createAudioMix(total,plan);}
  catch(e){throw Error('오디오 처리 실패: '+e.message+' · 원본 소리 옵션을 끄고 다시 시도해 주세요.');}
 }
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{alpha:false,desynchronized:false});
 const target=new ArrayBufferTarget();
 const muxer=new Muxer({target,video:{codec:'avc',width,height,frameRate:fps},
  ...(audioMix?{audio:{codec:'aac',sampleRate:audioMix.sampleRate,numberOfChannels:2}}:{}),
  fastStart:'in-memory',firstTimestampBehavior:'offset'});
 let encoderError=null,videoEncoder=null,audioEncoder=null;
 try{
  videoEncoder=new VideoEncoder({output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),error:e=>{encoderError=e;}});
  videoEncoder.configure(config);
  // Every rendered frame has an explicit timestamp, independent of device speed.
  const frameCount=Math.ceil(total*fps);
  for(let i=0;i<frameCount;i++){
   if(encoderError)throw encoderError;
   const t=Math.min(total-.001,i/fps),m=findSceneAt(t);
   const a=assetById(m?.scene?.assetId);
   if(a?.type==='image'){
    ensureAssetLoaded(a);
    const img=a.element;
    if(!img.complete||!img.naturalWidth)await once(img,'load',18000);
   }
   if(a?.type==='video'){
    ensureAssetLoaded(a);
    const v=a.element;
    if(v.readyState<1)await once(v,'loadedmetadata',16000);
    if(v.readyState<2)await once(v,'loadeddata',16000);
    const at=clamp(m.scene.sourceStart+m.local,0,Math.max(0,v.duration-.05));
    await seekTo(v,at);
   }
   drawFrame(ctx,width,height,t,{exportMode:true});
   const timestamp=Math.round(i*1000000/fps);
   const frame=new VideoFrame(canvas,{timestamp,duration:Math.round(1000000/fps)});
   videoEncoder.encode(frame,{keyFrame:i%(fps*2)===0});frame.close();
   if(videoEncoder.encodeQueueSize>3)await videoEncoder.flush();
   $('exportProgress').value=Math.round(i/frameCount*90);
   if(i%Math.max(1,fps)===0){$('exportStatus').textContent=`정밀 MP4 제작 중 ${Math.round(i/frameCount*100)}% · 화면을 닫지 마세요.`;await new Promise(r=>setTimeout(r,0));}
  }
  await videoEncoder.flush();if(encoderError)throw encoderError;
  videoEncoder.close();videoEncoder=null;
  if(audioMix){
   const opts=audioMix.opts,buffer=audioMix.audioBuffer,step=1024;
   audioEncoder=new AudioEncoder({output:(chunk,meta)=>muxer.addAudioChunk(chunk,meta),error:e=>{encoderError=e;}});
   audioEncoder.configure(opts);
   for(let at=0;at<buffer.length;at+=step){
    if(encoderError)throw encoderError;
    const n=Math.min(step,buffer.length-at),data=new Float32Array(n*2);
    data.set(buffer.getChannelData(0).subarray(at,at+n),0);
    data.set(buffer.getChannelData(1).subarray(at,at+n),n);
    const af=new AudioData({format:'f32-planar',sampleRate:opts.sampleRate,numberOfFrames:n,numberOfChannels:2,timestamp:Math.round(at/opts.sampleRate*1000000),data});
    audioEncoder.encode(af);af.close();
    if(audioEncoder.encodeQueueSize>8)await audioEncoder.flush();
   }
   await audioEncoder.flush();if(encoderError)throw encoderError;
   audioEncoder.close();audioEncoder=null;
  }
  muxer.finalize();
  const blob=new Blob([target.buffer],{type:'video/mp4'});
  if(blob.size<1500)throw Error('빈 MP4 파일이 생성됐습니다.');
  // Validate with the browser media pipeline before offering the download.
  const url=URL.createObjectURL(blob);let check=null;
  try{
   check=document.createElement('video');check.preload='metadata';check.src=url;
   await once(check,'loadedmetadata',15000);
   if(!Number.isFinite(check.duration)||Math.abs(check.duration-total)>Math.max(.5,total*.04))
    throw Error(`저장된 MP4 길이가 계획과 다릅니다 (계획 ${total.toFixed(2)}초, 실제 ${check.duration.toFixed(2)}초).`);
   if(check.videoWidth<width*.9)throw Error('파일을 읽을 수 있지만 영상 해상도가 낮게 기록됐습니다.');
  }catch(e){URL.revokeObjectURL(url);throw Error('내보내기 검증 실패: '+e.message);}
  finally{check?.removeAttribute('src');check?.load();}
  if(exportUrl)URL.revokeObjectURL(exportUrl);exportUrl=url;
  const link=$('downloadLink');link.href=url;link.download=`REEL_ATELIER_${Date.now()}_verified.mp4`;link.hidden=false;
  $('exportProgress').value=100;
  $('exportStatus').textContent=`검증 완료: ${width}×${height} H.264${audioMix?' + AAC 음성':''} · ${total.toFixed(1)}초 · ${(blob.size/1048576).toFixed(1)}MB · 완성 영상 저장 버튼을 누르세요.`;
  return true;
 }finally{
  try{videoEncoder?.close();}catch(_){}try{audioEncoder?.close();}catch(_){}
  stopAllVideos();drawPreview();
 }
}
async function exportVideoReliable(){
 if(state.exporting)return;
 const width=Number($('resolution').value),height=Math.round(width*16/9),fps=Number($('fps').value);
 const canWebCodecs=await checkWebCodecsAVC(width,height,fps);
 if(canWebCodecs){
  state.exporting=true;$('exportButton').disabled=true;$('downloadLink').hidden=true;$('exportProgress').hidden=false;$('exportProgress').value=0;
  try{await exportWebCodecs();return;}
  catch(e){console.error(e);$('exportStatus').textContent=`정밀 MP4 제작 실패: ${e.message} 기본 내보내기로 다시 시도합니다.`;}
  finally{state.exporting=false;$('exportButton').disabled=false;}
 }
 await exportVideo();
}

function wireUI(){
 $('referenceInput').onchange=async e=>{await setReference(e.target.files?.[0]);e.target.value='';};
 $('assetInput').onchange=async e=>{await addAssets(e.target.files);e.target.value='';};
 $('musicInput').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;if(state.music?.url)URL.revokeObjectURL(state.music.url);state.music={id:'music',name:f.name,type:'audio',file:f,url:mediaURL(f)};$('musicName').textContent=f.name;try{await storePut('media',{id:'music',name:f.name,type:'audio',file:f});}catch(err){notify('음악 파일 저장 실패','error');}autosave();};
 $('analyzeButton').onclick=analyzeReference;
 $('autoAssign').onclick=autoAssignAssets;$('downloadPlan').onclick=downloadShotPlan;
 $('loadAiModel').onclick=loadLocalAI;$('aiRewrite').onclick=aiRewriteCaptions;
 $('ocrButton').onclick=runOcrAnalysis;$('visionButton').onclick=runVisionAnalysis;$('asrButton').onclick=runSpeechAnalysis;
 $('transcriptText').oninput=()=>{state.transcript=$('transcriptText').value;autosave();};$('sampleButton').onclick=()=>{if(!confirm('현재 컷 구성을 샘플로 바꿀까요? 소재 파일은 유지됩니다.'))return;pause();state.scenes=DEFAULT_SCENES.map(s=>newScene(s));state.selected=0;state.position=0;renderAll();autosave();};
 $('playButton').onclick=play;$('replayButton').onclick=()=>{pause();state.position=0;drawPreview();play();};$('pauseButton').onclick=pause;
 $('addScene').onclick=sceneAdd;$('moveLeft').onclick=()=>sceneMove(-1);$('moveRight').onclick=()=>sceneMove(1);$('duplicate').onclick=sceneClone;$('removeScene').onclick=sceneRemove;
 onFieldChange('mediaSelect','assetId');onFieldChange('captionInput','caption');onFieldChange('durationInput','duration',v=>clamp(Number(v)||.5,.5,30));onFieldChange('sourceStart','sourceStart',v=>clamp(Number(v)||0,0,999));onFieldChange('fitSelect','fit');onFieldChange('posSelect','position');onFieldChange('sizeSelect','size');onFieldChange('transitionSelect','transition');onFieldChange('zoomSelect','zoom');onFieldChange('captionColor','captionColor');onFieldChange('shotNote','shotNote');
 $('applyCommand').onclick=applyCommand;$('commandInput').addEventListener('keydown',e=>{if(e.key==='Enter')applyCommand();});
 document.querySelectorAll('[data-command]').forEach(b=>b.onclick=()=>{$('commandInput').value=b.dataset.command;applyCommand();});
 $('saveDraft').onclick=persist;$('exportButton').onclick=exportVideoReliable;$('checkDevice').onclick=runCompatibilityCheck;
 $('updateApp').onclick=async()=>{notify('업데이트를 확인하고 있습니다…');try{const reg=await navigator.serviceWorker?.getRegistration();await reg?.update();}catch(err){console.warn(err);}location.reload();};
 $('clearData').onclick=async()=>{if(!confirm('기기에 저장된 모든 프로젝트·원본 소재를 삭제할까요?'))return;pause();try{await storeClear('media');await storeClear('meta');}catch(_){ }localStorage.removeItem('reel-atelier-project');location.reload();};
 $('installButton').onclick=async()=>{if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;}else $('installDialog').showModal();};
 $('closeInstall').onclick=()=>$('installDialog').close();
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
 window.addEventListener('appinstalled',()=>notify('앱 설치 완료! 홈 화면에서 실행하세요.'));
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.playing)pause();});
}
(async function init(){wireUI();runCompatibilityCheck();await loadProject();if('serviceWorker' in navigator&&location.protocol.startsWith('http')){try{await navigator.serviceWorker.register('./sw.js',{scope:'./'});}catch(err){console.warn('오프라인 저장 등록 실패',err);}}
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)$('exportStatus').textContent='이 브라우저에서 영상 저장 기능이 제한됩니다. 갤럭시 Chrome을 사용해주세요.';
 notify('갤럭시 전용 · 자료는 기기 내부 저장 · 정밀 MP4 우선');
})();
