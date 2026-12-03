/* REEL ATELIER v4: hands-off reference-to-new-content reel maker.
 * No fake photorealistic AI video claims. Uses existing on-device AI to understand
 * reference; draws ORIGINAL vector scene imagery, optionally compositing an
 * uploaded person photo. The source video's footage is NEVER copied.
 * All generated scene files are stored locally and rendered by existing exporter.
 */
'use strict';
(function(){
 const $=id=>document.getElementById(id);
 if(!window.REEL_ATELIER_DIRECTOR||!document.querySelector('main.workspace'))return;
 const director=window.REEL_ATELIER_DIRECTOR;
 const jobs=window.REEL_ATELIER_JOBS;
 const freeAI=window.REEL_ATELIER_FREE_AI;
 const types=window.REEL_ATELIER_SHOT_TYPES||{};
 const CHECKPOINT='reel-atelier-v46-checkpoint';
 function readCheckpoint(){
   try{const data=JSON.parse(localStorage.getItem(CHECKPOINT)||'null');return data?.version===1&&Array.isArray(data.sourceScenes)&&Array.isArray(data.completed)?data:null;}
   catch(_){return null;}
 }
 function writeCheckpoint(value){
   try{localStorage.setItem(CHECKPOINT,JSON.stringify(value));return true;}
   catch(e){console.warn('영상 중간 저장 불가',e);return false;}
 }
 function clearCheckpoint(){try{localStorage.removeItem(CHECKPOINT);}catch(_){}}
 function sourceKey(file){return file?[file.name,file.size,file.lastModified||0].join('|'):'';}
 function usableCheckpoint(cp,source){
   return !!(cp&&source&&cp.sourceKey===sourceKey(source)&&cp.sourceScenes.length>0&&cp.stage!=='done');
 }
 function checkReadyScenes(cp){
   return cp.completed.every(x=>x&&state.assets.some(a=>a.id===x.assetId));
 }
 const storeKey='reel-atelier-v4-preferences';
 const defaults={prompt:'',usePortrait:false,style:'dark'};
 let prefs=defaults;
 try{prefs={...defaults,...JSON.parse(localStorage.getItem(storeKey)||'{}')};}catch(_){}
 const persistPrefs=()=>{try{localStorage.setItem(storeKey,JSON.stringify(prefs));}catch(_){}};
 const host=document.querySelector('main.workspace');
 const legacy=document.createElement('div');
 legacy.id='v4Legacy';legacy.setAttribute('aria-hidden','true');
 while(host.firstChild)legacy.appendChild(host.firstChild);
 host.appendChild(legacy);
 const el=document.createElement('section');el.id='v4App';el.className='v4-app';host.insertBefore(el,legacy);
 el.innerHTML=[
 '<div class="v4-heading"><span>REEL ATELIER <i>✦</i> AI CREATOR</span><h1>릴스 하나로<br><em>새로운 릴스 제작.</em></h1><p>예시 내용을 참고해 새로운 이미지와 장면을 구성합니다.</p></div>',
 '<div class="v4-block"><div class="v4-label"><b>01</b><strong>예시 릴스</strong></div>',
 '<label class="v4-file">＋ 예시 릴스 업로드<input id="v4Reference" type="file" accept="video/*" hidden></label>',
 '<p class="v4-file-name" id="v4ReferenceLabel">아직 선택한 영상이 없습니다.</p></div>',
 '<div class="v4-ai-panel" id="v4AIPanel"><div><strong id="v4AIStatus">무료 AI 생성 엔진 확인 중</strong><p id="v4AIHelp">고품질 생성형 이미지를 사용하려면 무료 엔진 연결이 필요합니다.</p></div>',
 '<details id="v4AISetup"><summary>무료 AI 생성 엔진 연결 · 처음 한 번</summary>',
 '<p>Agnes AI의 무료 이미지·동영상 생성 서비스를 사용합니다. 외부 서비스에서 발급한 무료 키를 이 기기에만 저장합니다. 텍스트 프롬프트 및 AI 생성을 위해 선택한 사진은 Agnes AI로 전송됩니다. 사진 속 인물의 재현은 완벽하게 보장되지 않습니다.</p>',
 '<p><a href="https://platform.agnes-ai.com/" target="_blank" rel="noopener noreferrer">무료 Agnes AI 키 발급 사이트 열기</a></p>',
 '<input id="v4AIKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="무료 API 키 입력" aria-label="Agnes AI API 키">',
 '<button id="v4AISave" type="button" class="v4-connect">연결하기</button><button id="v4AIDisconnect" type="button" class="v4-disconnect">연결 해제</button>',
 '<p id="v4AIKeyMessage" class="v4-file-name"></p></details></div>',
 '<div class="v4-block"><div class="v4-label"><b>02</b><strong>AI 인물</strong><small>선택사항</small></div>',
 '<div class="v4-person-options"><label class="v4-person"><input type="radio" name="v4PersonMode" value="auto" checked> 자동 인물 일러스트</label>',
 '<label class="v4-person"><input type="radio" name="v4PersonMode" value="photo"> 내 사진 사용</label></div>',
 '<label id="v4PortraitLabel" class="v4-file v4-file-outline" hidden>＋ 얼굴 사진 선택<input id="v4Portrait" type="file" accept="image/*" hidden></label>',
 '<p class="v4-file-name" id="v4PortraitName" hidden>사진을 선택해 주세요.</p></div>',
 '<div class="v4-block"><div class="v4-label"><b>03</b><strong>수정 요청</strong><small>선택사항</small></div>',
 '<textarea id="v4Prompt" rows="3" placeholder="예: 자막은 짧고 전문적으로. 연골 손상과 재활운동의 핵심을 설명해줘."></textarea>',
 '<button id="v4Make" class="v4-main" type="button">✦ 새로운 릴스 만들기</button>',
 '<p id="v4State" class="v4-progress" role="status" aria-live="polite"></p></div>',
 '<div id="v4JobPanel" class="v4-job-panel" hidden><div class="v4-job-top"><strong id="v4JobState">제작 중</strong><b id="v4JobPercent">0%</b></div><progress id="v4JobProgress" max="100" value="0"></progress><p id="v4JobStep">제작을 준비하고 있습니다.</p></div>',
 '<section id="v4Result" class="v4-result" hidden><div class="v4-result-head"><strong>새 릴스 미리보기</strong><small>원본 영상 장면은 사용하지 않습니다.</small></div>',
 '<div id="v4VideoSlot" class="v4-video-slot"></div>',
 '<div class="v4-result-actions"><button id="v4Export" class="v4-main" type="button">영상 다시 내보내기</button><button id="v4Again" type="button" class="v4-secondary">수정하여 다시 만들기</button></div>',
 '<div id="v4Downloads"></div><a id="v4CoverLink" class="v4-cover-link" download="REEL_ATELIER_COVER.png" hidden>통일된 표지 저장</a>',
 '<p id="v4ExportState" class="v4-progress" role="status" aria-live="polite"></p></section>',
 '<section class="v4-library"><div class="v4-library-title"><strong>최근 제작한 릴스</strong><span id="v4LibraryCount">0/10</span></div><div id="v4LibraryList">보관된 릴스를 확인합니다.</div><button id="v4AlertEnable" class="v4-alert" type="button">완료 알림 켜기</button><p id="v4NotificationNote" class="v4-file-name">앱이 열려 있을 때 제작 완료 알림을 보냅니다. 앱을 닫으면 기기 내부 작업은 중단될 수 있습니다.</p></section>',
 '<p class="v4-disclosure">AI 서버에서 수락된 개별 영상 생성은 앱을 닫아도 진행될 수 있습니다. 하지만 휴대폰에서 수행하는 영상 조립·저장은 앱 실행이 필요합니다. 서버 작업 큐·푸시 알림은 아직 연결되지 않았습니다.</p>'
 ].join('');
 document.body.classList.add('v4-mode');
 const preview=document.querySelector('.reelWrap');if(preview)$('v4VideoSlot').appendChild(preview);
 const download=$('downloadLink');if(download)$('v4Downloads').appendChild(download);
 const progress=$('exportProgress');if(progress)$('v4Downloads').prepend(progress);
 const status=$('exportStatus');
 if(status)new MutationObserver(()=>$('v4ExportState').textContent=status.textContent||'').observe(status,{childList:true,subtree:true,characterData:true});
 let refFile=null,portraitFile=null,working=false,coverUrl=null,projectGeneration=0;
 $('v4Prompt').value=prefs.prompt;
 const setMsg=(s)=>{$('v4State').textContent=s;};
 function refreshEngine(){
  const active=!!freeAI?.connected?.();
  $('v4AIStatus').textContent=active?'✓ 무료 생성형 AI 엔진 연결됨':'무료 생성형 AI 엔진 연결 필요';
  $('v4AIHelp').textContent=active?'실제 이미지 생성 AI를 우선 사용하고, 서비스가 제한되면 대체 제작합니다.':'계정에서 무료 키를 한 번 발급받아 연결하면 이미지·짧은 영상 생성 모델을 자동으로 사용합니다. 연결하지 않으면 기기에서 일러스트 모션만 제작합니다.';
  $('v4AISetup').open=!active;
  $('v4AIDisconnect').hidden=!active;
 }
 $('v4AISave').addEventListener('click',()=>{
  try{freeAI.saveKey($('v4AIKey').value);$('v4AIKey').value='';$('v4AIKeyMessage').textContent='✓ 이 휴대폰에만 연결 정보가 저장됐습니다.';refreshEngine();}
  catch(e){$('v4AIKeyMessage').textContent=e.message||'연결 정보를 확인해 주세요.';}
 });
 $('v4AIDisconnect').addEventListener('click',()=>{freeAI.disconnect();$('v4AIKey').value='';$('v4AIKeyMessage').textContent='AI 엔진 연결을 해제했습니다.';refreshEngine();});
 refreshEngine();

 function refreshMake(){ $('v4Make').disabled=working;$('v4Make').textContent=working?'AI 제작 중…':'✦ 새로운 릴스 만들기'; }
 $('v4Reference').addEventListener('change',e=>{refFile=e.target.files?.[0]||null;e.target.value='';$('v4ReferenceLabel').textContent=refFile?refFile.name:'아직 선택한 영상이 없습니다.';});
 document.querySelectorAll('input[name="v4PersonMode"]').forEach(r=>r.addEventListener('change',()=>{
  const photo=document.querySelector('input[name="v4PersonMode"]:checked').value==='photo';
  prefs.usePortrait=photo;persistPrefs();
  $('v4PortraitLabel').hidden=!photo;$('v4PortraitName').hidden=!photo;
 }));
 document.querySelector('input[name="v4PersonMode"][value="'+(prefs.usePortrait?'photo':'auto')+'"]').checked=true;
 $('v4PortraitLabel').hidden=!prefs.usePortrait;$('v4PortraitName').hidden=!prefs.usePortrait;
 $('v4Portrait').addEventListener('change',async e=>{portraitFile=e.target.files?.[0]||null;e.target.value='';$('v4PortraitName').textContent=portraitFile?portraitFile.name:'사진을 선택해 주세요.';if(portraitFile){try{await storePut('media',{id:'v4-portrait',name:portraitFile.name,type:'image',file:portraitFile});}catch(err){console.warn('인물 사진 보관 실패',err);$('v4PortraitName').textContent='사진 저장 실패 · 다시 실행하면 사진을 재선택해야 합니다.';}}});
 $('v4Prompt').addEventListener('input',()=>{prefs.prompt=$('v4Prompt').value;persistPrefs();});
 function clean(s){return String(s||'').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim();}
 function inferTopic(){const corpus=[prefs.prompt,state.transcript,...state.scenes.map(s=>[s.refOCR,s.refVision].join(' '))].join(' ').toLowerCase();
  if(/연골|무릎|관절|cartilage|knee/.test(corpus))return 'knee';
  if(/허리|요통|디스크|back pain|spine/.test(corpus))return 'back';
  if(/어깨|회전근개|shoulder/.test(corpus))return 'shoulder';
  if(/체중|감량|비만|diet|weight loss/.test(corpus))return 'weight';
  return 'general';}
 function storyboard(scene,i){
  const type=director.guidedType(scene),ocr=clean(scene.refOCR);
  const source=ocr||clean(scene.refVision);
  const custom=clean(prefs.prompt);
  const suggestions={
    coaching:'운동 지도와 자세 교정',exercise:'안전한 움직임을 위한 운동',
    credential:'전문성은 꾸준한 배움에서',achievement:'경험과 실천의 기록',
    transformation:'꾸준함이 만드는 변화',review:'운동 경험에서 얻는 이야기',
    introduction:'운동과 건강에 대한 이야기',facility:'운동을 위한 공간',
    text:'오늘 알아볼 핵심 내용',unknown:'운동과 건강에 대한 이야기'
  };
  // Existing OCR text is a reference for meaning, not an instruction to
  // reproduce another creator's captions verbatim.
  let title=suggestions[type]||suggestions.unknown;
  if(inferTopic()==='knee'){
    const extra=['무릎 건강, 무엇부터 볼까요?','관절 상태를 먼저 이해하세요','운동은 개인 상태에 맞게','통증이 있다면 무리하지 마세요','재활은 평가와 조절이 중요합니다'];
    title=extra[i%extra.length];
  }
  if(inferTopic()==='back'){
    const extra=['허리 운동의 기본','움직임은 천천히 확인하세요','통증에 맞는 강도 조절','무리하지 않는 운동 선택'];
    title=extra[i%extra.length];
  }
  if(inferTopic()==='shoulder')title=['어깨 건강의 기본','어깨 움직임을 확인해요','동작은 통증 수준에 맞춰','운동 선택은 개인마다 다릅니다'][i%4];
  if(inferTopic()==='weight')title=['체중 변화의 원리','꾸준한 움직임부터','몸에 맞는 운동 강도','변화를 천천히 기록하세요'][i%4];
  return {type,title,reference:source.slice(0,120)};
 }
 function drawRound(ctx,x,y,w,h,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
 function text(ctx,content,x,y,size,color,weight='700',max=880){
  ctx.font=weight+' '+size+'px system-ui, "Noto Sans KR", sans-serif';ctx.fillStyle=color;ctx.textAlign='center';
  ctx.fillText(content,x,y,max);
 }
 function human(ctx,cx,cy,scale,gold){
  ctx.save();ctx.translate(cx,cy);ctx.scale(scale,scale);
  ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=gold;ctx.lineWidth=21;
  ctx.beginPath();ctx.arc(0,-150,53,0,Math.PI*2);ctx.stroke();
  ctx.beginPath();ctx.moveTo(0,-95);ctx.lineTo(0,135);ctx.moveTo(0,-45);ctx.lineTo(-110,48);
  ctx.moveTo(0,-45);ctx.lineTo(105,22);ctx.moveTo(0,135);ctx.lineTo(-95,330);
  ctx.moveTo(0,135);ctx.lineTo(110,325);ctx.stroke();
  ctx.restore();
 }
 function knee(ctx,cx,cy,scale,gold){
  ctx.save();ctx.translate(cx,cy);ctx.scale(scale,scale);ctx.lineCap='round';ctx.lineJoin='round';
  ctx.strokeStyle='#dfe8f2';ctx.lineWidth=56;ctx.beginPath();
  ctx.moveTo(-120,-245);ctx.lineTo(-45,-50);ctx.lineTo(20,85);ctx.lineTo(140,265);ctx.stroke();
  ctx.strokeStyle=gold;ctx.lineWidth=8;ctx.beginPath();ctx.arc(-8,22,110,-.5*Math.PI,1.6*Math.PI);ctx.stroke();
  ctx.strokeStyle='#ffcf83';ctx.lineWidth=16;ctx.beginPath();ctx.arc(-8,22,45,.15,3.5);ctx.stroke();ctx.restore();
 }
 function diploma(ctx,cx,cy,gold){
  drawRound(ctx,cx-260,cy-240,520,380,18,'#f5ecdb');
  ctx.strokeStyle=gold;ctx.lineWidth=9;ctx.strokeRect(cx-230,cy-205,460,315);
  text(ctx,'CERTIFICATE',cx,cy-125,37,'#233149');
  for(let i=0;i<4;i++)drawRound(ctx,cx-165,cy-53+i*36,330,6,3,'#ab9b82');
  ctx.strokeStyle=gold;ctx.lineWidth=8;ctx.beginPath();ctx.arc(cx,cy+114,45,0,Math.PI*2);ctx.stroke();
 }
 function graph(ctx,cx,cy,gold){
  ctx.strokeStyle='#5c748b';ctx.lineWidth=4;
  for(let i=0;i<5;i++){ctx.beginPath();ctx.moveTo(cx-330,cy-230+i*105);ctx.lineTo(cx+330,cy-230+i*105);ctx.stroke();}
  ctx.strokeStyle=gold;ctx.lineWidth=15;ctx.lineJoin='round';ctx.beginPath();
  ctx.moveTo(cx-285,cy+180);ctx.lineTo(cx-130,cy+120);ctx.lineTo(cx-10,cy+75);ctx.lineTo(cx+130,cy-40);ctx.lineTo(cx+290,cy-195);ctx.stroke();
 }
 function centerVisual(ctx,type,cx,cy,gold){
  if(type==='credential'||type==='achievement')diploma(ctx,cx,cy,gold);
  else if(type==='transformation'||type==='review')graph(ctx,cx,cy,gold);
  else if(type==='exercise'||type==='coaching'||type==='introduction')human(ctx,cx,cy,.85,gold);
  else knee(ctx,cx,cy,.85,gold);
 }
 async function portraitDataURL(file){
  if(!file||!file.type.startsWith('image/'))return null;
  if(file.size>8*1024*1024)throw Error('인물 참고 사진은 8MB 이하만 지원합니다. 작은 사진을 골라주세요.');
  return await new Promise((resolve,reject)=>{
    const r=new FileReader();r.onload=()=>resolve(String(r.result||''));r.onerror=()=>reject(Error('얼굴 사진을 읽지 못했습니다.'));r.readAsDataURL(file);
  });
 }
 async function photoBitmap(file){
  if(!file)return null;
  try{
    if(window.createImageBitmap)return await createImageBitmap(file);
    const url=URL.createObjectURL(file);
    try{const img=new Image();img.src=url;await img.decode();return img;}
    finally{URL.revokeObjectURL(url);}
  }catch(e){console.warn('Cannot open portrait',e);return null;}
 }
 async function createFrame(spec,index,total,person){
  const w=900,h=1600,c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{alpha:false});
  const dark=prefs.style!=='light';
  const base=ctx.createLinearGradient(0,0,w,h);
  base.addColorStop(0,dark?'#172c3a':'#e9ece9');
  base.addColorStop(.55,dark?'#0c1423':'#d9e2e4');
  base.addColorStop(1,dark?'#11161e':'#dce2df');
  ctx.fillStyle=base;ctx.fillRect(0,0,w,h);
  // Layered compositing and simple original vector diagrams.
  ctx.fillStyle=dark?'rgba(219,188,136,.075)':'rgba(112,85,50,.1)';
  ctx.beginPath();ctx.arc(850,370,410,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(-80,1200,410,0,Math.PI*2);ctx.fill();
  const gold=dark?'#dfc28c':'#9b7441',white=dark?'#f5f2e9':'#253347';
  ctx.strokeStyle=gold;ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(88,115);ctx.lineTo(235,115);ctx.stroke();
  ctx.font='700 27px system-ui';ctx.textAlign='left';ctx.fillStyle=gold;ctx.fillText('REEL ATELIER  /  ORIGINAL',88,165,720);
  drawRound(ctx,80,260,740,760,32,dark?'#162436':'#f0f3ef');
  centerVisual(ctx,spec.type,w/2,630,gold);
  if(person){
    // The original face photo is inserted as a still image, not animated or
    // represented as a talking/deepfake video.
    const pw=person.width||person.naturalWidth,ph=person.height||person.naturalHeight;
    const size=265,x=w-325,y=770,ratio=Math.max(size/pw,size/ph);
    ctx.save();ctx.beginPath();ctx.arc(x+size/2,y+size/2,size/2,0,Math.PI*2);ctx.clip();
    ctx.drawImage(person,x+(size-pw*ratio)/2,y+(size-ph*ratio)/2,pw*ratio,ph*ratio);ctx.restore();
    ctx.strokeStyle=gold;ctx.lineWidth=11;ctx.beginPath();ctx.arc(x+size/2,y+size/2,size/2,0,Math.PI*2);ctx.stroke();
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  drawRound(ctx,76,1095,748,225,24,dark?'#101c2b':'#f4f1e9');
  ctx.font='800 54px system-ui, "Noto Sans KR", sans-serif';ctx.fillStyle=white;
  const words=spec.title.split(/\s+/),lines=[''];
  for(const word of words){const current=lines[lines.length-1];const next=(current?current+' ':'')+word;
    if(ctx.measureText(next).width>660&&current)lines.push(word);else lines[lines.length-1]=next;
  }
  lines.slice(0,3).forEach((line,i)=>ctx.fillText(line,w/2,1160+i*70,660));
  ctx.fillStyle=gold;ctx.fillRect(80,1435,138,5);
  ctx.font='700 27px system-ui';ctx.fillText('FACTS · MOTION · CLARITY',w/2,1490,720);
  ctx.font='600 25px system-ui';ctx.fillStyle=white;ctx.fillText(String(index+1).padStart(2,'0')+' / '+String(total).padStart(2,'0'),w-140,1490);
  const blob=await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('이미지 렌더링 실패')),'image/jpeg',.91));
  return new File([blob],'original-scene-'+(index+1)+'.jpg',{type:'image/jpeg'});
 }
 function resetSynthetic(){
  // Do not wipe any prior project or user originals: simply replace the
  // current scene references after a new reference has been analyzed.
  window.REEL_ATELIER_SYNTH_ENABLED=false;
 }
 async function make(){
  if(working)return;
  if(!refFile && !state.ref?.file){setMsg('먼저 예시 릴스 영상을 올려주세요.');return;}
  if(prefs.usePortrait&&!portraitFile){setMsg('내 사진 사용을 선택하셨습니다. 얼굴 사진을 하나 올려주세요.');return;}
  working=true;refreshMake();$('v4Result').hidden=true;const token=++projectGeneration;
  const inputRef=refFile||state.ref?.file;
  let checkpoint=readCheckpoint();
  const resuming=usableCheckpoint(checkpoint,inputRef) && (!checkpoint.prompt || checkpoint.prompt===$('v4Prompt').value.trim()) && checkpoint.usePortrait===!!prefs.usePortrait;
  if(!resuming)checkpoint=null;
  if(!resuming)jobs?.start?.(('AI 릴스 · '+String(prefs.prompt||refFile?.name||state.ref?.name||'새로운 이야기')).slice(0,90));
  else jobs?.resume?.('중단된 제작의 다음 장면부터 이어갑니다.');
  let bitmap=null;
  try{
    resetSynthetic();
    prefs.prompt=$('v4Prompt').value;persistPrefs();
    setMsg('예시 릴스의 구조와 의미를 분석하고 있습니다…');
    jobs?.advance?.('analyze',.12,'참고 릴스의 화면·자막·내용 분석 중');
    // Preserve a recovery snapshot before changing the previously saved project.
    try{await storePut('meta',{key:'v4-project-backup',scenes:state.scenes.map(x=>({...x})),analysis:state.analysis,selected:state.selected,backedUpAt:new Date().toISOString()});}catch(e){console.warn('Project backup unavailable',e);}
    if(resuming){
      state.scenes=checkpoint.sourceScenes.map(x=>newScene(x));
      state.analysis=checkpoint.analysis;
      state.transcript=checkpoint.transcript||'';
    }else{
      if(refFile)await setReference(refFile);
      if(!state.analysis){
        window.REEL_ATELIER_FAST_MODE=true;
        try{await (director.runFast?director.runFast():director.run());}
        finally{window.REEL_ATELIER_FAST_MODE=false;}
      }
    }
    if(!state.analysis||!state.scenes.length)throw Error('참고 영상 컷을 분석하지 못했습니다.');
    jobs?.advance?.('analyze',1,'영상 분석 완료 · 새로운 장면을 기획합니다.');
    // Local, original visual generation is currently the fallback when a real
    // cloud text-to-video provider has not been connected.
    bitmap=prefs.usePortrait?await photoBitmap(portraitFile):null;
    const portraitReference=freeAI?.connected?.()&&prefs.usePortrait?await portraitDataURL(portraitFile):null;
    const originalScenes=resuming?checkpoint.sourceScenes.map(x=>newScene(x)):[...state.scenes],newAssets=[],newScenes=[];
    if(!checkpoint){
      checkpoint={version:1,prompt:$('v4Prompt').value.trim(),usePortrait:!!prefs.usePortrait,sourceKey:sourceKey(inputRef),sourceScenes:originalScenes.map(s=>({...s})),analysis:state.analysis,transcript:state.transcript||'',completed:[],stage:'artwork',updatedAt:Date.now()};
      if(!writeCheckpoint(checkpoint))throw Error('임시 저장 공간이 부족해 새로고침 후 복구를 보장할 수 없습니다. 저장 공간을 확보해주세요.');
    }
    if(!checkReadyScenes(checkpoint)){
      checkpoint.completed=checkpoint.completed.filter(x=>state.assets.some(a=>a.id===x.assetId));
      writeCheckpoint(checkpoint);
    }
    // Two independent AI requests run concurrently. Every finished output
    // is still committed one by one to preserve crash/reload recovery.
    const jobsMap=new Map();
    const connected=!!freeAI?.connected?.();
    let videoReserved=false;
    async function generateVisual(index){
      const scene=originalScenes[index],brief=storyboard(scene,index);
      const existing=checkpoint.completed.find(x=>x.index===index&&state.assets.some(a=>a.id===x.assetId));
      if(existing)return null;
      if(!connected)return null;
      const topic=[prefs.prompt,brief.reference,state.transcript].filter(Boolean).join(' ').slice(0,200);
      const prompt=freeAI.promptFor(brief,{topic,character:prefs.usePortrait?'portrait':'auto'});
      const motion=['coaching','exercise','introduction'].includes(brief.type);
      let file=null,kind='image';
      if(motion && !prefs.usePortrait && !videoReserved){
        videoReserved=true;
        try{
          file=await freeAI.video(prompt,index,txt=>console.info('AI video progress',txt),{maxPolls:5});
          kind='video';
        }catch(error){console.warn('Video time limit / provider fallback:',error.message);}
      }
      if(!file){
        try{file=await freeAI.image(prompt,index,{referenceDataURL:portraitReference});kind='image';}
        catch(error){console.warn('AI image fallback:',error.message);}
      }
      return file?{file,kind,generatedReal:true}:null;
    }
    function queueVisual(index){
      if(index>=originalScenes.length||jobsMap.has(index))return;
      // Each task retains its own index, even when requests finish out of order.
      jobsMap.set(index,generateVisual(index));
    }
    // Start the first two unsaved scenes as soon as the storyboard is ready.
    if(connected){
      for(let i=0;i<originalScenes.length&&jobsMap.size<2;i++){
        if(!checkpoint.completed.some(x=>x.index===i&&state.assets.some(a=>a.id===x.assetId)))queueVisual(i);
      }
    }
    for(let i=0;i<originalScenes.length;i++){
      if(token!==projectGeneration)throw Error('취소된 작업입니다.');
      const scene=originalScenes[i],brief=storyboard(scene,i);
      const already=checkpoint.completed.find(x=>x.index===i&&state.assets.some(a=>a.id===x.assetId));
      if(already){
        newScenes.push(newScene(already.scene));
        jobs?.advance?.('artwork',(i+1)/originalScenes.length,'저장된 '+(i+1)+'번 장면 복구 완료');
        continue;
      }
      setMsg('새로운 장면 이미지 제작 중 '+(i+1)+' / '+originalScenes.length);
      jobs?.advance?.('artwork',i/originalScenes.length,'AI 장면 '+(i+1)+'/'+originalScenes.length+' 생성 중');
      const prefetched=jobsMap.get(i);
      let result=prefetched?await prefetched:await generateVisual(i);
      let file=result?.file||null,kind=result?.kind||'image',generatedReal=!!result?.generatedReal;
      jobsMap.delete(i);
      // Launch the next unprocessed shot while we save/render the current one.
      if(connected){
        for(let next=i+1;next<originalScenes.length&&jobsMap.size<2;next++){
          if(!checkpoint.completed.some(x=>x.index===next&&state.assets.some(a=>a.id===x.assetId)))queueVisual(next);
        }
      }
      if(!file)file=await createFrame(brief,i,originalScenes.length,bitmap);
      const id=uid(),record={id,name:file.name,type:kind==='video'&&generatedReal?'video':'image',file};
      await storePut('media',record);
      const asset=toAsset(record);
      state.assets.push(asset);newAssets.push(asset);
      // Pre-decode generated illustrations so the first video frames do not appear blank.
      try{await asset.element?.decode?.();}catch(e){console.warn('Scene preview decoding',e);}
      const prepared=newScene({...scene,id:uid(),assetId:id,caption:'',position:'bottom',size:'medium',zoom:kind==='video'?'none':'in',transition:'fade',syntheticV4:true,freeVideoV4:kind==='video',aiVisualV4:generatedReal,brief});
      prepared.duration=kind==='video'?5:Math.max(1.7,Math.min(6.0,Number(scene.duration)||2.8));
      newScenes.push(prepared);
      checkpoint.completed=checkpoint.completed.filter(x=>x.index!==i);
      checkpoint.completed.push({index:i,assetId:id,scene:{...prepared}});
      checkpoint.updatedAt=Date.now();
      if(!writeCheckpoint(checkpoint))throw Error('새 장면 임시 저장에 실패했습니다. 저장 공간을 확인해주세요.');
      jobs?.advance?.('artwork',(i+1)/originalScenes.length,'새 장면 '+(i+1)+'/'+originalScenes.length+'개 준비 완료');
    }
    state.scenes=newScenes;state.selected=0;state.position=0;state.analysis=null;
    checkpoint.stage='encode';checkpoint.updatedAt=Date.now();writeCheckpoint(checkpoint);
    window.REEL_ATELIER_SYNTH_ENABLED=true;
    renderAll();await persist();
    $('v4Result').hidden=false;
    setMsg('새 이미지 '+newScenes.length+'컷을 만들었습니다. 미리보기를 확인하고 영상을 저장하세요.');
    $('v4Result').scrollIntoView({behavior:'smooth',block:'start'});
    if(window.REEL_ATELIER_BRAND){
      try{
        const cover=await window.REEL_ATELIER_BRAND.cover();
        if(coverUrl)URL.revokeObjectURL(coverUrl);
        coverUrl=URL.createObjectURL(cover.blob);$('v4CoverLink').href=coverUrl;$('v4CoverLink').hidden=false;
      }catch(e){console.warn('Cover creation',e);}
    }
    // A single Generate tap should also start export: no second editor step.
    // Re-export remains available if the browser encoder rejects the first file.
    setMsg(freeAI?.connected?.()?'장면 제작 완료. 실제 생성형 AI 이미지·동영상과 필요시 대체 일러스트를 활용했습니다. 최종 영상을 인코딩하고 있습니다…':'일러스트 기반 동영상을 만들었습니다. 실사 생성형 AI를 사용하려면 상단에서 무료 엔진을 연결하세요.');
    jobs?.advance?.('encode',0,'새로운 장면을 고화질 영상으로 합성합니다.');
    $('resolution').value='1080';$('fps').value='24';$('soundCheck').checked=false;
    $('exportButton').click();
  }catch(e){console.error('Studio v4',e);jobs?.fail?.(e.message||'알 수 없는 오류');setMsg('제작을 완료하지 못했습니다: '+(e.message||'알 수 없는 오류'));}
  finally{try{bitmap?.close?.();}catch(_){}working=false;refreshMake();}
 }
 $('v4Make').addEventListener('click',make);
 $('v4Again').addEventListener('click',async()=>{
  clearCheckpoint();
  // Force original reference re-analysis to avoid using generated scenes as a
  // new input. Original reference remains stored in IndexedDB.
  if(refFile){await setReference(refFile);}else if(state.ref?.file){await setReference(state.ref.file);}
  await make();
 });
 $('v4Export').addEventListener('click',()=>{
  if(!window.REEL_ATELIER_SYNTH_ENABLED){setMsg('먼저 새로운 릴스를 제작해 주세요.');return;}
  jobs?.start?.('다시 내보낸 릴스');jobs?.advance?.('encode',0,'영상 다시 인코딩 중');
  $('resolution').value='1080';$('fps').value='24';$('soundCheck').checked=false;
  $('exportButton').click();
 });
 // Share-target integration: the previous quick-flow code is absent, so accept
 // files from the incoming Android share handler via this exported method.
 window.REEL_ATELIER_QUICK={
   importReference:async file=>{refFile=file;$('v4ReferenceLabel').textContent=file.name;await make();},
   render:()=>{},
   needs:()=>[]
 };
 function restoreLast(){
  if(state.scenes.some(s=>s.syntheticV4&&assetById(s.assetId))){
   window.REEL_ATELIER_SYNTH_ENABLED=true;$('v4Result').hidden=false;setMsg('지난번 생성한 릴스 프로젝트를 불러왔습니다.');
  }
 }
 // loadProject() in the existing app is async; renderAll runs after it finishes.
 const underlyingRenderAll=renderAll;
 renderAll=function(){const result=underlyingRenderAll.apply(this,arguments);restoreLast();return result;};
 restoreLast();
 document.addEventListener('reel-atelier-export-archived',clearCheckpoint);
  function recoverOnOpen(){
   if(!portraitFile){const saved=state.assets.find(a=>a.id==='v4-portrait');if(saved?.file){portraitFile=saved.file;$('v4PortraitName').textContent='✓ 저장된 인물 사진: '+saved.name;}}
   const cp=readCheckpoint();
   if(!cp)return;
   const ref=state.ref?.file;
   if(!usableCheckpoint(cp,ref) || (cp.prompt && cp.prompt!==$('v4Prompt').value.trim()) || cp.usePortrait!==!!prefs.usePortrait)return;
   if(cp.stage==='encode'&&state.scenes.some(x=>x.syntheticV4&&assetById(x.assetId))){
     $('v4Result').hidden=false;
     setMsg('이전 영상의 장면 제작은 끝났습니다. 아래 영상 다시 내보내기를 누르면 저장을 마칩니다.');
     return;
   }
   setMsg('이전 제작에서 '+cp.completed.length+'/'+cp.sourceScenes.length+'개 컷이 저장됐습니다. 다음 컷부터 자동으로 이어서 만듭니다.');
   setTimeout(()=>{if(!working&&state.ref?.file)make().catch(console.error);},450);
 }
 // The underlying project loader runs asynchronously; attach after its render.
 const afterLoadRender=renderAll;
 let resumeChecked=false;
 renderAll=function(){const out=afterLoadRender.apply(this,arguments);
   if(!resumeChecked&&state.ref?.file){resumeChecked=true;queueMicrotask(recoverOnOpen);}
   return out;
 };
 if(state.ref?.file)queueMicrotask(recoverOnOpen);
})();
