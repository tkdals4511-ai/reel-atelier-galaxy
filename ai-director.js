/* REEL ATELIER 2.3 — mobile-first, local-first AI director.
   A real AI model must return evidence before a scene is labeled as recognized.
   No paid endpoint, no uploaded media is sent to a generative service.
   Failed/unsupported inference leaves scenes unclassified, requesting user media.
*/
'use strict';
(function () {
  const SHOT_TYPES=window.REEL_ATELIER_SHOT_TYPES||{};
  let sceneGuide=window.REEL_ATELIER_SCENE_GUIDE;
  if(!sceneGuide||!SHOT_TYPES.unknown){console.error('Shot guide module is not ready');return;}
  const TAXONOMY = [
    ['coaching', 'A personal fitness trainer is coaching and correcting a client during a workout.'],
    ['exercise', 'A person is exercising or demonstrating a workout movement alone.'],
    ['credential', 'A close-up photograph of a diploma, academic degree, certificate, or training license.'],
    ['achievement', 'An award, trophy, prize, medal, or ceremony photograph.'],
    ['transformation', "Before-and-after comparison photographs show a person’s fitness progress."],
    ['review', 'A screenshot of a customer review or written testimonial.'],
    ['introduction', 'A portrait or introduction of a person speaking to the camera.'],
    ['facility', 'An interior view of a gym, studio, exercise facility, or training equipment.'],
    ['text', 'A designed title card, infographic, or graphic with large typography.'],
    ['unknown', 'A general unrelated scene that does not fit the other descriptions.']
  ];
  const LABELS = TAXONOMY.map(([id, prompt]) => prompt);
  const EMPTY = 'unknown';
  const MESSAGE = {
    coaching: '회원에게 실제 운동을 지도하거나 자세를 교정하는 세로 영상을 준비해주세요.',
    exercise: '예시와 비슷한 운동을 직접 수행하는 세로 영상을 준비해주세요.',
    credential: '학위증·자격증·수료증 등 본인의 교육·자격 관련 사진을 준비해주세요.',
    achievement: '수상이나 성과를 보여주는 실제 사진을 준비해주세요.',
    transformation: '공개 동의를 받은 변화 기록 또는 전후 비교 사진을 준비해주세요.',
    review: '개인정보를 가린 회원 후기 사진이나 사용 허가된 인터뷰를 준비해주세요.',
    introduction: '자기소개용 본인 사진 또는 말하는 영상을 준비해주세요.',
    facility: '실제 시설이나 운동 공간을 촬영한 영상·사진을 준비해주세요.',
    text: '자료 없이 앱에서 글자 중심 장면을 제작할 수 있습니다.',
    unknown: '장면의 의미가 불확실합니다. 예시와 같은 구도의 사진·영상을 올리거나 종류를 선택해주세요.'
  };
  const CAPTIONS = {
    coaching:'움직임 하나까지 세심하게 지도합니다',
    exercise:'목표에 맞춰 정확하게 움직입니다',
    credential:'배움과 전문성을 위한 과정',
    achievement:'쌓아온 경험과 노력의 기록',
    transformation:'작은 변화가 쌓여 만드는 결과',
    review:'운동 경험을 들려주는 목소리',
    introduction:'운동을 지도하는 사람을 소개합니다',
    facility:'운동에 집중할 수 있는 공간',
    text:'당신의 이야기를 전합니다'
  };
  const byId = id => document.getElementById(id);
  const escape = value => escapeHTML(String(value ?? ''));
  let clipPipe = null;
  let running = false, assigning = false;
  let clipTried = false;
  let lastSteps = [];
  let lastPlan = null;
  const directorSection = byId('aiDirectorPanel');
  if (!directorSection) return;

  function titleFor(scene) {
    const type = guidedType(scene);
    return SHOT_TYPES[type]?.label || SHOT_TYPES.unknown.label;
  }
  function guidedType(scene) {
    if(scene.shotTypeManual && SHOT_TYPES[scene.shotTypeManual])return scene.shotTypeManual;
    if(scene.aiSemantic?.type && SHOT_TYPES[scene.aiSemantic.type])return scene.aiSemantic.type;
    const original = initialSceneGuide(scene);
    return original.type;
  }
  const initialSceneGuide = sceneGuide;
  sceneGuide = function(scene) {
    if(scene.shotTypeManual && SHOT_TYPES[scene.shotTypeManual])return initialSceneGuide(scene);
    const prediction=scene.aiSemantic;
    if(prediction?.type && SHOT_TYPES[prediction.type]) {
      return {type:prediction.type,basis:prediction.basis || 'AI 영상 내용 분류 · 결과 확인 권장',confidence:prediction.confidence || 'suggested'};
    }
    return initialSceneGuide(scene);
  };
  function setProgress(text, color) {
    const el=byId('aiDirectorProgress');if(!el)return;
    el.textContent=text;
    el.dataset.level=color||'normal';
  }
  function classifiedFromText(scene) {
    const rule=initialSceneGuide(scene);
    return rule.type!=='unknown' ? {type:rule.type,basis:rule.basis,confidence:'suggested',score:0.75} : null;
  }
  function classifyName(filename) {
    const lower=(filename||'').toLowerCase();
    const regex=[
      ['credential',/(학위|졸업|박사|석사|자격증|수료|degree|diploma|certificate|license|credential)/i],
      ['coaching',/(지도|교정|코칭|레슨|personal.?train|coaching|teaching|lesson)/i],
      ['exercise',/(운동|스쿼트|데드|squat|exercise|workout|deadlift|bench.?press|gym.?move)/i],
      ['achievement',/(수상|우승|상장|trophy|award|prize)/i],
      ['review',/(후기|리뷰|review|testimonial)/i],
      ['transformation',/(전후|비포|변화|before.?after|transformation)/i],
      ['facility',/(센터|시설|헬스장|studio|facility|interior)/i],
      ['introduction',/(프로필|자기소개|portrait|profile|selfie)/i],
      ['text',/(카드뉴스|인트로|제목|card.?news|title.?card)/i]
    ];
    return regex.find(([t,r])=>r.test(lower))?.[0] || EMPTY;
  }
  function inferResult(predictions) {
    const arr = Array.isArray(predictions) ? predictions : [];
    const scored = arr.map(r=>({id:TAXONOMY.find(([id,prompt])=>prompt===r.label)?.[0],score:Number(r.score)||0}))
      .filter(x=>x.id).sort((a,b)=>b.score-a.score);
    const top=scored[0],second=scored[1];
    // CLIP scores are relative to candidate prompts, not calibrated probabilities.
    // Marginal choices are never automatically treated as facts.
    if(!top || top.id===EMPTY || top.score<0.29 || top.score-(second?.score||0)<0.045)return null;
    return {type:top.id,score:top.score,basis:'이미지 AI의 장면 비교 분류 (추정)',confidence:'suggested'};
  }
  async function loadClip() {
    if(clipPipe)return clipPipe;
    if(clipTried)return null;
    clipTried=true;
    const router=window.REEL_ATELIER_MODEL_ROUTER;
    const preferred=router?.profile()?.backend||'wasm';
    const devices=preferred==='webgpu'?['webgpu','wasm']:['wasm'];
    for(const device of devices){
      try {
        setProgress('장면 의미 분석 AI 준비 · '+(device==='webgpu'?'GPU 가속':'호환 모드'));
        const tr=await importTransformers();
        clipPipe=await tr.pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{device});
        return clipPipe;
      }catch(error){console.warn('CLIP '+device+' unavailable',error);clipPipe=null;}
    }
    setProgress('장면 인식 모델을 실행할 수 없어 화면 글자·이미지 설명을 우선 사용합니다. 불확실한 컷은 자료를 요청합니다.','warning');
    return null;
  }
  async function classifyImage(image) {
    const pipe=await loadClip();if(!pipe)return null;
    const result=await pipe(image,LABELS);
    return inferResult(result);
  }
  async function videoSampleUrl(asset) {
    const v=document.createElement('video');v.src=asset.url;v.muted=true;v.playsInline=true;v.preload='auto';
    try{
      if(v.readyState<2)await once(v,'loadeddata',16000);
      if(Number.isFinite(v.duration) && v.duration>.4)await seekTo(v,Math.min(1,v.duration*.42));
      const c=document.createElement('canvas');c.width=224;c.height=398;
      c.getContext('2d').drawImage(v,0,0,224,398);
      return c.toDataURL('image/jpeg',.76);
    }finally{v.pause();v.removeAttribute('src');v.load();}
  }
  async function reviewLaterFrames() {
    // One thumbnail cannot represent an entire scene. Examine an additional later moment
    // when the already-downloaded vision/OCR engines are available. Do not invoke a
    // new model or falsely claim deeper content understanding if they are absent.
    if(!visionPipe && !ocrWorker)return 0;
    const video=document.createElement('video');video.src=state.ref.url;video.muted=true;video.playsInline=true;video.preload='auto';
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=568;
    let updated=0;
    try{
      if(video.readyState<1)await once(video,'loadedmetadata',16000);
      for(let i=0;i<state.scenes.length;i++) {
        const scene=state.scenes[i];
        if(scene.duration<1.35 || scene.refStart==null)continue;
        const t=Math.min(Math.max(0,video.duration-.15),scene.refStart+scene.duration*.76);
        await seekTo(video,t);
        canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
        if(visionPipe){
          try{
            setProgress(`영상 후반 장면까지 확인 ${i+1}/${state.scenes.length}`);
            const result=await visionPipe(canvas.toDataURL('image/jpeg',.75),{max_new_tokens:48});
            const caption=String(result?.[0]?.generated_text||'').trim();
            if(caption&&!scene.refVision?.includes(caption)){scene.refVision=[scene.refVision,caption].filter(Boolean).join(' / 후반 장면: ').slice(0,500);updated++;}
          }catch(e){console.warn('Later frame visual analysis',i,e);}
        }
        if(ocrWorker){
          try{
            const result=await ocrWorker.recognize(canvas);
            const extra=String(result.data?.text||'').replace(/\s+/g,' ').trim();
            if(extra.length>3&&!scene.refOCR?.includes(extra)){scene.refOCR=[scene.refOCR,extra].filter(Boolean).join(' / ').slice(0,400);updated++;}
          }catch(e){console.warn('Later frame OCR',i,e);}
        }
        if(i%2===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(updated){renderAll();autosave();}
      return updated;
    }finally{video.pause();video.removeAttribute('src');video.load();}
  }
  async function recognizeScenes() {
    // OCR/visual descriptions remain useful even without the larger CLIP model.
    let hits=0;
    for(const scene of state.scenes){
      if(scene.shotTypeManual)continue;
      const fromText=classifiedFromText(scene);
      if(fromText){scene.aiSemantic=fromText;hits++;}
    }
    if(!state.scenes.some(s=>!s.shotTypeManual&&!s.aiSemantic))return hits;
    const pipe=await loadClip();
    if(!pipe)return hits;
    for(let i=0;i<state.scenes.length;i++) {
      const s=state.scenes[i];
      if(s.shotTypeManual || s.aiSemantic)continue;
      if(!s.refThumb)continue;
      try{
        setProgress(`AI 장면 의미 분류 ${i+1}/${state.scenes.length} · 운동 지도·학위·후기 등을 구분합니다.`);
        const classified=await classifyImage(s.refThumb);
        if(classified){s.aiSemantic=classified;hits++;}else delete s.aiSemantic;
      }catch(e){console.warn('scene classification',i,e);}
      if(i%2===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
    renderAll();autosave();return hits;
  }
  async function classifyUserMedia() {
    const pipe=await loadClip();let hits=0;
    for(let i=0;i<state.assets.length;i++){
      const a=state.assets[i];if(a.aiType) {hits++;continue;}
      const fromName=classifyName(a.name);
      if(!pipe){if(fromName!=='unknown'){a.aiType=fromName;a.aiBasis='파일명 추정 · 확인 필요';}continue;}
      try{
        setProgress(`올린 자료 내용 확인 ${i+1}/${state.assets.length} · 장면과 실제 자료가 맞는지 비교합니다.`);
        const imageUrl=a.type==='video'?await videoSampleUrl(a):a.url;
        const prediction=await classifyImage(imageUrl);
        if(prediction){a.aiType=prediction.type;a.aiConfidence=prediction.score;a.aiBasis='이미지 AI 분류';hits++;}
        else if(fromName!=='unknown'){a.aiType=fromName;a.aiBasis='파일명 추정 · 확인 필요';hits++;}
        try{await storePut('media',{id:a.id,name:a.name,type:a.type,file:a.file,aiType:a.aiType,aiConfidence:a.aiConfidence,aiBasis:a.aiBasis});}catch(err){console.warn('Asset labels could not be cached',err);}
      }catch(e){console.warn('asset classification',a.name,e);if(fromName!=='unknown'){a.aiType=fromName;a.aiBasis='파일명 추정 · 확인 필요';}}
      if(i%2===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
    return hits;
  }
  function canUse(scene, asset) {
    const type=guidedType(scene);
    if(type==='unknown'||type==='text'||type!==asset.aiType)return false;
    if(asset.aiBasis==='파일명 추정 · 확인 필요')return false; // do not auto-fill unverified media by filename alone
    const expected=SHOT_TYPES[type]?.media;
    if(expected==='image' && asset.type!=='image')return false;
    if(expected==='video' && asset.type!=='video')return false;
    return true;
  }
  function assignKnown() {
    const locked=new Set(state.scenes.filter(s=>assetById(s.assetId)).map(s=>s.assetId));
    let assigned=0;
    const used=new Set(locked);
    for(const s of state.scenes){
      if(assetById(s.assetId))continue; // never override a person's explicit cut choice
      const candidates=state.assets.filter(a=>!used.has(a.id)&&canUse(s,a));
      if(!candidates.length)continue;
      candidates.sort((a,b)=>(b.aiConfidence||0)-(a.aiConfidence||0));
      const best=candidates[0];
      s.assetId=best.id;used.add(best.id);assigned++;
    }
    if(assigned){renderAll();autosave();}
    return assigned;
  }
  function makeCaptions() {
    for(const s of state.scenes){
      if(s.caption?.trim())continue; // user edits always win
      const type=guidedType(s);
      if(type==='unknown')continue;
      s.caption=CAPTIONS[type]||'';s.aiAutoCaption=true;
    }
    autosave();
  }
  async function releaseVisionMemory() {
    // Mobile browsers may otherwise keep OCR, speech, captioning and CLIP
    // models in memory simultaneously, causing the entire app to crash.
    try{if(visionPipe?.dispose)await visionPipe.dispose();}catch(e){console.warn(e);}visionPipe=null;
    try{if(speechPipe?.dispose)await speechPipe.dispose();}catch(e){console.warn(e);}speechPipe=null;
    try{if(ocrWorker?.terminate)await ocrWorker.terminate();}catch(e){console.warn(e);}ocrWorker=null;
  }
  async function reasonWithLocalLanguageModel() {
    // Use a small local language model for content-aware briefs only if WebGPU
    // is available and the phone reports enough memory; fallback remains safe.
    if(!navigator.gpu || (navigator.deviceMemory && navigator.deviceMemory<8)) return false;
    let engine;
    try{
      setProgress('AI가 화면·글자·음성 정보를 종합해 컷별 필요한 촬영 자료와 자막을 기획하고 있습니다.');
      engine=localAIEngine||await loadLocalAI();
      if(!engine)return false;
    }catch(error){console.warn('Language model skipped',error);return false;}
    let enhanced=0;
    for(let offset=0;offset<state.scenes.length;offset+=5){
      const group=state.scenes.slice(offset,offset+5).map((s,j)=>({
        index:offset+j+1,type:guidedType(s),
        imageDescription:String(s.refVision||'').slice(0,220),
        visibleWords:String(s.refOCR||'').slice(0,180),
        mediaNeeded:SHOT_TYPES[guidedType(s)]?.media||'either',
        lengthSeconds:Number(s.duration||0).toFixed(1)
      }));
      try{
        const messages=[
          {role:'system',content:'당신은 한국어 릴스 영상 제작 감독이다. 화면 설명과 OCR 글자에서 확인 가능한 내용만 사용한다. 실제 학위·자격·수상 여부를 지어내지 않는다. 자료를 임의로 있다고 가정하지 않는다. 각 index마다 기존 type을 유지해, 해당 컷을 재현하려면 사용자에게 정확히 무엇을 업로드 요청할지 짧고 구체적으로 제안한다. 그리고 후킹력 있는 한국어 자막 1개를 만들어라. 오직 JSON: {"items":[{"index":숫자,"need":"사용자에게 요청할 구체적인 소재","caption":"짧고 자연스러운 문구"}]} 구조로 답해라. 증거가 부족하면 need에 확인 필요를 포함하라.'},
          {role:'user',content:JSON.stringify({globalVoice:state.transcript.slice(0,400),scenes:group})}
        ];
        const out=await engine.chat.completions.create({messages,temperature:.25,max_tokens:900,response_format:{type:'json_object'}});
        const parsed=parseAiJson(out.choices?.[0]?.message?.content||'');
        if(!Array.isArray(parsed.items))continue;
        for(const item of parsed.items){
          const idx=Number(item.index)-1,scene=state.scenes[idx];
          if(idx<offset||idx>=offset+group.length||!scene||scene.shotTypeManual||guidedType(scene)==='unknown')continue;
          if(typeof item.need==='string'&&item.need.trim().length>=7){scene.aiNeed=item.need.trim().slice(0,180);scene.aiNeedType=guidedType(scene);enhanced++;}
          if(typeof item.caption==='string'&&item.caption.trim()&&(!scene.caption||scene.aiAutoCaption)){
            scene.caption=item.caption.trim().slice(0,90);scene.aiAutoCaption=true;
          }
        }
      }catch(e){console.warn('AI creative brief fallback',e);}
      if(offset+5<state.scenes.length) await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(enhanced){renderAll();autosave();}
    return enhanced>0;
  }
  function requestFor(scene,idx) {
    const type=guidedType(scene);
    if(type==='text')return null;
    const asset=assetById(scene.assetId);
    if(asset)return null;
    const media=SHOT_TYPES[type]?.media;
    return {
      id:scene.id,number:idx+1,type,
      label:titleFor(scene),
      kind:media==='video'?'동영상':media==='image'?'사진':'사진 또는 동영상',
      need:(scene.aiNeedType===type&&scene.aiNeed)||MESSAGE[type]||MESSAGE.unknown,
      duration:Number(scene.duration||0).toFixed(1),
      why:scene.aiSemantic?.basis || sceneGuide(scene).basis || '예시 화면 기반',
      known:type!=='unknown'
    };
  }
  function requests() {return state.scenes.map(requestFor).filter(Boolean);}
  function renderRequests() {
    const target=byId('aiDirectorRequests');if(!target)return;
    const req=requests();
    const assigned=state.scenes.filter(s=>assetById(s.assetId)).length;
    const auto=state.scenes.filter(s=>guidedType(s)==='text'&&!assetById(s.assetId)).length;
    const badge=byId('aiDirectorBadge');if(badge)badge.textContent=`자동 준비 ${assigned+auto}컷 · 추가 자료 ${req.length}컷`;
    if(!state.analysis){target.innerHTML='<p class="micro">참고 릴스를 업로드하고 ‘AI 전체 분석·자동 준비’를 실행하세요.</p>';return;}
    if(!req.length){target.innerHTML='<div class="director-success">필요한 소재가 모두 배치됐습니다. 미리보기로 확인한 뒤 ‘영상 만들기’를 누르세요.</div>';return;}
    target.innerHTML=`<p class="director-info">AI가 아직 채우지 못한 ${req.length}개 컷입니다. 아래 요청한 자료만 준비하시면 됩니다. 불확실한 장면은 종류를 직접 지정할 수 있습니다.</p>`+
    req.map(r=>`<article class="director-need-card"><div class="director-need-title"><strong>${r.number}번 컷 · ${escape(r.label)}</strong><span>${escape(r.duration)}초 · ${escape(r.kind)}</span></div><p>${escape(r.need)}</p><small>${escape(r.why)}</small><button type="button" class="director-request-upload" data-director-upload="${escape(r.id)}">+ 이 컷에 자료 올리기</button></article>`).join('');
  }
  const originalRenderAnalysis=renderAnalysis;
  renderAnalysis=function(){originalRenderAnalysis();renderRequests();};
  async function autoFill() {
    if(assigning)return;
    if(!state.assets.length){renderRequests();return;}
    assigning=true;const btn=byId('aiDirectorAutoFill');if(btn)btn.disabled=true;
    try{
      await classifyUserMedia();
      const count=assignKnown();
      renderAll();
      setProgress(count ? `${count}개 컷에 적합한 내 자료를 자동 연결했습니다. 필요한 자료는 아래에 요청합니다.`:'확실히 맞는 소재만 배치합니다. 자료가 부족한 컷은 아래에 요청합니다.');
    }catch(e){console.error(e);setProgress(`자동 소재 배치 오류: ${e.message}. 개별 컷 업로드는 계속 사용할 수 있습니다.`,'warning');}
    finally{assigning=false;if(btn)btn.disabled=false;}
  }
  async function doStep(name,job,ok) {
    setProgress(name+'…');
    try{await job();lastSteps.push({name,ok:ok()});}
    catch(e){console.warn(name,e);lastSteps.push({name,ok:false,error:e.message});}
    renderRequests();
  }
  // Fast creator mode: preserve the reference's cut order and use OCR on a few
  // representative frames. Do not download ~GB of sequential language, vision,
  // speech and CLIP models on every Galaxy render.
  async function fastDirector(){
    if(running)return;
    if(!state.ref){setProgress('예시 릴스를 먼저 업로드해 주세요.','warning');return;}
    running=true;const b=byId('aiDirectorStart');b.disabled=true;lastSteps=[];
    try{
      if(!state.analysis)await doStep('빠른 컷 분석',analyzeReference,()=>!!state.analysis);
      if(!state.analysis){setProgress('예시 영상 컷 분석에 실패했습니다.','warning');return;}
      // Use subtitles only when they exist, and sample a handful of frames.
      // Avoid expensive models that would hold the UI for minutes on a phone.
      if(state.scenes.some(s=>!!s.refThumb)&&!state.scenes.some(s=>!!s.refOCR)){
        await doStep('핵심 자막 샘플 읽기',runOcrAnalysis,()=>state.scenes.some(s=>!!s.refOCR));
      }
      // Fast rule-based classification from genuinely observed text. Unknown
      // scenes remain explicitly unknown instead of fabricating information.
      for(const scene of state.scenes){
        const inferred=classifiedFromText(scene);
        if(inferred&&!scene.aiSemantic)scene.aiSemantic=inferred;
      }
      makeCaptions();
      renderAll();await persist();
      setProgress('빠른 분석 완료 · '+state.scenes.length+'컷 구성 확인. AI 이미지·영상 제작을 시작할 수 있습니다.','success');
    }catch(e){console.error('Fast director',e);setProgress('빠른 분석 오류: '+e.message,'warning');}
    finally{running=false;b.disabled=false;}
  }
  async function director() {
    if(running)return;
    if(!state.ref){setProgress('예시 릴스 파일을 먼저 올려주세요.','warning');return;}
    running=true;
    const b=byId('aiDirectorStart');b.disabled=true;lastSteps=[];
    const router=window.REEL_ATELIER_MODEL_ROUTER;
    try{
      if(!state.analysis)await doStep('영상 컷과 움직임 감지',analyzeReference,()=>!!state.analysis);
      if(!state.analysis){setProgress('영상 구조 분석에 실패했습니다. MP4 파일을 확인해 주세요.','warning');return;}
      lastPlan=router?.plan({duration:state.analysis.duration,scenes:state.scenes.length,bytes:state.ref?.file?.size||0})||{
        device:{constrained:false,roomy:false,gpu:false},
        tasks:{ocr:true,vision:true,speech:true,secondFrame:false,semantic:true,language:false},
        description:'표준 분석'
      };
      const step=async(name,enabled,job,check)=>{
        if(!enabled){lastSteps.push({name,ok:false,skipped:true});return;}
        await doStep(name,job,check);
      };
      await step('화면 글자 인식 · OCR',lastPlan.tasks.ocr&&state.scenes.some(s=>!s.refOCR),
        runOcrAnalysis,()=>state.scenes.some(s=>!!s.refOCR));
      await step('인물·행동·사물 인식 · 이미지 설명 AI',lastPlan.tasks.vision&&state.scenes.some(s=>!s.refVision),
        runVisionAnalysis,()=>state.scenes.some(s=>!!s.refVision));
      lastPlan=router?.afterFirstPass(lastPlan,state.scenes)||lastPlan;
      if(window.REEL_ATELIER_FAST_MODE){
        // Only the reference's actual words and first-frame semantic evidence
        // are needed to brief the generative scene pipeline. The heavyweight
        // optional second-frame/LLM passes don't change the output structure.
        lastPlan.tasks.secondFrame=false;
        lastPlan.tasks.language=false;
      }
      await step('장면 후반 내용 추가 확인',lastPlan.tasks.secondFrame,
        reviewLaterFrames,()=>state.scenes.some(s=>(s.refVision||'').includes('후반 장면:')||(s.refOCR||'').includes(' / ')));
      // If most cuts already contain readable on-screen subtitles, spending a
      // separate heavyweight Whisper pass adds latency without improving the
      // scene briefs as much. Silent/text-light references still get ASR.
      if(window.REEL_ATELIER_FAST_MODE && state.scenes.length){
        const clearlyCaptioned=state.scenes.filter(x=>String(x.refOCR||'').trim().length>=8).length;
        if(clearlyCaptioned>=Math.ceil(state.scenes.length*.7))lastPlan.tasks.speech=false;
      }
      await step('영상 대사 인식 · Whisper',lastPlan.tasks.speech&&!state.transcript,
        runSpeechAnalysis,()=>!!state.transcript);
      await releaseVisionMemory();
      await step('장면 의미 분류 · CLIP',lastPlan.tasks.semantic,
        recognizeScenes,()=>state.scenes.some(s=>guidedType(s)!=='unknown'));
      makeCaptions();
      await step('촬영 자료·자막 AI 기획',lastPlan.tasks.language,
        reasonWithLocalLanguageModel,()=>state.scenes.some(s=>!!s.aiNeed));
      if(state.assets.length)await autoFill();
      renderAll();await persist();
      const sums=router?.summarize(lastSteps)||{successful:lastSteps.filter(x=>x.ok).length,failed:[]};
      const missing=requests().length,warning=sums.failed.length>0;
      setProgress('AI가 '+lastPlan.description+' 경로를 선택했습니다. 분석 '+sums.successful+'단계 완료'+(warning?' · 일부 단계 실행 실패':'')+'. 필요한 자료 '+missing+'개만 올려주세요.',warning?'warning':'success');
    }catch(e){console.error('Adaptive AI director',e);setProgress('자동 분석 중 오류: '+e.message+'. 필요한 자료는 컷별로 직접 올릴 수 있습니다.','warning');}
    finally{running=false;b.disabled=false;}
  }
  byId('aiDirectorStart').addEventListener('click',director);
  byId('captionInput').addEventListener('input',()=>{const s=selectedScene();if(s)s.aiAutoCaption=false;});
  byId('aiDirectorAutoFill').addEventListener('click',autoFill);
  byId('directorAssetInput').addEventListener('change',async e=>{const files=e.target.files;await addAssets(files);e.target.value='';});
  byId('aiDirectorRequests').addEventListener('click',e=>{
    const btn=e.target.closest('[data-director-upload]');if(!btn)return;
    const card=document.querySelector(`[data-shot-upload="${btn.dataset.directorUpload}"]`);
    if(card){card.click();return;}
    const scene=state.scenes.find(s=>s.id===btn.dataset.directorUpload);if(!scene)return;
    const index=state.scenes.indexOf(scene);state.selected=index;renderAll();byId('editor').scrollIntoView({behavior:'smooth',block:'center'});
  });
  const originalAddAssets=addAssets;
  addAssets=async function(files){await originalAddAssets(files);renderRequests();
    // Allow the existing per-shot uploader to finish its explicit assignment first.
    if(state.analysis) setTimeout(()=>{autoFill().catch(e=>console.warn('async matching',e));},500);
  };
  const normalAssign=byId('autoAssign');if(normalAssign)normalAssign.onclick=autoFill;
  const submit=byId('exportButton');
  // Prevent accidentally exporting a polished-looking video with invisible/missing footage.
  submit?.addEventListener('click',event=>{
    if(!state.analysis)return;
    const pending=requests();
    if(!pending.length)return;
    event.preventDefault();event.stopImmediatePropagation();
    setProgress(`${pending.length}개 컷에 자료가 부족해 영상 출력을 막았습니다. 아래 요청 자료를 먼저 추가해주세요.`,'warning');
    byId('aiDirectorRequests')?.scrollIntoView({behavior:'smooth',block:'center'});
  },true);
  window.REEL_ATELIER_DIRECTOR={
    getRequests:()=>requests().map(r=>({...r})),
    classifyName,
    inferResult,
    guidedType,
    getStatus:()=>({running,assigning,steps:lastSteps.map(s=>({...s})),plan:lastPlan?{...lastPlan}:null}),
    run:director,
    runFast:fastDirector,
    autofill:autoFill,
    refresh:()=>{renderRequests();renderAll();}
  };
  renderRequests();
})();
