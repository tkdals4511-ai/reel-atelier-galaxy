/* REEL ATELIER free generative backend adapter — Agnes AI.
 * Only calls the provider when the owner has supplied a free API key in this
 * installed browser. The key is never put in source control, a URL, or any
 * generated file. Third-party model availability/prices are NOT guaranteed.
 */
'use strict';
(function(){
 const KEY='reel-atelier-local-agnes-credential';
 const ROOT='https://apihub.agnes-ai.com';
 const IMAGE_MODEL='agnes-image-2.5-flash';
 const VIDEO_MODEL='agnes-video-2.5-flash';
 let secret='';
 try{secret=localStorage.getItem(KEY)||'';}catch(_){}
 const clean=s=>String(s||'').trim();
 function connected(){return secret.length>=12;}
 function saveKey(value){const next=clean(value);if(next.length<12||next.length>300)throw Error('유효한 무료 Agnes AI API 키를 입력해 주세요.');secret=next;localStorage.setItem(KEY,next);}
 function disconnect(){secret='';try{localStorage.removeItem(KEY);}catch(_){}}
 async function request(path,{method='GET',body,timeout=100000}={}){
   if(!connected())throw Error('무료 AI 엔진이 연결되지 않았습니다.');
   const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeout);
   try{
     const response=await fetch(ROOT+path,{method,mode:'cors',headers:{'Authorization':'Bearer '+secret,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:abort.signal,cache:'no-store'});
     let data=null;try{data=await response.json();}catch(_){}
     if(!response.ok){
       const error=clean(data?.error?.message||data?.message||data?.error||'HTTP '+response.status);
       throw Error('AI 서비스 응답 오류 ('+response.status+'): '+error.slice(0,150));
     }
     return data;
   }catch(e){
     if(e?.name==='AbortError')throw Error('AI 생성 요청이 오래 걸려 중단됐습니다. 무료 모델 대기열 상태를 확인해 주세요.');
     if(e instanceof TypeError)throw Error('무료 생성 서비스 연결 실패: 인터넷·브라우저 CORS·서비스 상태를 확인해 주세요.');
     throw e;
   }finally{clearTimeout(timer);}
 }
 function base64Blob(base64,type='image/png'){
   const stripped=String(base64).replace(/^data:[^,]+,/,'');
   const raw=atob(stripped);const chunk=8192;const bytes=[];
   for(let p=0;p<raw.length;p+=chunk){const c=raw.slice(p,p+chunk),arr=new Uint8Array(c.length);for(let i=0;i<c.length;i++)arr[i]=c.charCodeAt(i);bytes.push(arr);}
   return new Blob(bytes,{type});
 }
 async function urlBlob(url,kind){
   const parsed=new URL(url);
   if(parsed.protocol!=='https:')throw Error('AI 출력 URL이 안전하지 않습니다.');
   const response=await fetch(parsed.href,{mode:'cors',credentials:'omit'});
   if(!response.ok)throw Error('생성한 '+kind+' 파일을 가져오지 못했습니다 ('+response.status+').');
   const blob=await response.blob();
   if(blob.size===0||blob.size>110*1024*1024)throw Error('출력 파일이 비어 있거나 너무 큽니다.');
   return blob;
 }
 function outcomeURL(body){
   const data=body?.data?.[0]||body?.result?.data?.[0]||body?.result||body;
   const url=data?.url||data?.image_url||data?.video_url||data?.videos?.[0]?.url||body?.output?.[0];
   return typeof url==='string'?url:'';
 }
 function outputFile(blob,i,kind){
   const ext=kind==='video'?'mp4':'png';
   const mimetype=kind==='video'?'video/mp4':blob.type&&blob.type.startsWith('image/')?blob.type:'image/png';
   return new File([blob],'ai-generated-scene-'+(i+1)+'.'+ext,{type:mimetype});
 }
 async function image(prompt,index,options={}){
   const extra={ratio:'9:16',response_format:'url'};
   if(options.referenceDataURL)extra.image=[options.referenceDataURL];
   const result=await request('/v1/images/generations',{method:'POST',body:{
     model:IMAGE_MODEL,prompt,size:'1024x1536',extra_body:extra
   }});
   const item=result?.data?.[0]||result?.result?.data?.[0]||{};
   let blob;
   if(item?.b64_json && item.b64_json.length>100)blob=base64Blob(item.b64_json);
   else{const url=outcomeURL(result);if(!url)throw Error('이미지 생성 모델이 출력 이미지 주소를 반환하지 않았습니다.');blob=await urlBlob(url,'이미지');}
   if(!blob.type.startsWith('image/'))throw Error('이미지 생성 결과의 파일 형식이 올바르지 않습니다.');
   return outputFile(blob,index,'image');
 }
 function findVideoID(data){
   for(const t of [data?.video_id,data?.id,data?.data?.video_id,data?.data?.[0]?.video_id,data?.result?.video_id]){
     if(typeof t==='string' && /^[\w-]{5,150}$/.test(t))return t;
   }
   return '';
 }
 const PENDING='reel-atelier-server-video-tasks-v1';
 function taskList(){
  try{return JSON.parse(localStorage.getItem(PENDING)||'[]').filter(t=>t&&typeof t.id==='string'&&Date.now()-Number(t.startedAt)<48*60*60*1000);}catch(_){return [];}
 }
 function taskHash(prompt,index){
  let value=2166136261;
  for(const ch of String(index)+'|'+prompt){value^=ch.charCodeAt(0);value=Math.imul(value,16777619);}
  return (value>>>0).toString(36);
 }
 function saveTask(task){const all=taskList().filter(t=>t.hash!==task.hash);all.unshift(task);localStorage.setItem(PENDING,JSON.stringify(all.slice(0,20)));}
 function forgetTask(id){try{localStorage.setItem(PENDING,JSON.stringify(taskList().filter(t=>t.id!==id)));}catch(_){}}
 async function video(prompt,index,progress,options={}){
   const hash=taskHash(prompt,index);
   const existing=taskList().find(t=>t.hash===hash);
   let id=existing?.id||'';
   if(!id){
     const result=await request('/v1/videos',{method:'POST',timeout:90000,body:{
       model:VIDEO_MODEL,prompt,mode:'text',seconds:'5',size:'720P',aspect_ratio:'9:16',n:1
     }});
     const immediate=outcomeURL(result);
     if(immediate)return outputFile(await urlBlob(immediate,'동영상'),index,'video');
     id=findVideoID(result);
     if(!id)throw Error('영상 생성 작업 번호가 없어 결과를 확인할 수 없습니다.');
     saveTask({id,hash,index,startedAt:Date.now(),model:VIDEO_MODEL});
   }else{progress?.('이전에 서버에 접수된 '+(index+1)+'번 컷 영상을 다시 확인합니다.');}
   const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
   // Poll at a conservative interval: free service has shared capacity.
   for(let n=0;n<Math.max(1,Math.min(35,Number(options.maxPolls)||35));n++){
     progress?.('AI 동영상 생성·대기 '+(index+1)+'번 컷 · '+(n+1)+'번째 확인');
     await wait(6000);
     const data=await request('/agnesapi?video_id='+encodeURIComponent(id)+'&model_name='+encodeURIComponent(VIDEO_MODEL),{timeout:45000});
     const status=clean(data?.status||data?.data?.status||data?.result?.status).toLowerCase();
     const url=outcomeURL(data);
     if(url){const file=outputFile(await urlBlob(url,'동영상'),index,'video');forgetTask(id);return file;}
     if(['failed','error','cancelled','canceled'].includes(status)){forgetTask(id);throw Error('무료 영상 생성이 실패했습니다. 이미지 생성으로 대체할 수 있습니다.');}
   }
   throw Error('AI 영상 생성이 서버에서 아직 진행 중입니다. 재접속 시 재확인하며 지금은 이미지로 편집을 이어갑니다.');
 }
 function promptFor(spec,context={}){
   const subject=spec.type==='coaching'?'a professional fitness trainer carefully coaching a client':
     spec.type==='exercise'?'an athletic trainer demonstrating a safe exercise':
     spec.type==='credential'?'an elegant academic diploma and certificate on a desk':
     spec.type==='transformation'?'a clean conceptual fitness progress chart':
     spec.type==='review'?'an anonymous written feedback card on a stylish neutral table':
     spec.type==='facility'?'a beautiful bright private training studio interior':
     spec.type==='achievement'?'a neutral award certificate and professional accomplishment still life':
     'a tasteful professional fitness education documentary scene';
   const theme=(context.topic||'wellness education').slice(0,120);
   const person=context.character==='portrait'?'an adult fitness educator resembling the same uploaded portrait when possible':'a consistent fictional Korean adult professional fitness educator, short dark hair, neutral athletic outfit';
   return [
     'Original premium cinematic editorial video still for an Instagram Reel, vertical 9:16, photorealistic documentary aesthetic.',
     'Scene subject: '+subject+'.','Topic: '+theme+'.','Same visual identity across all scenes: charcoal navy, warm muted gold highlights, soft studio lighting, subtle 35mm lens.',
     'Character: '+person+'.','Content objective: '+(spec.title||'educational visual')+'.',
     'No text, no captions, no fake degree names, no fabricated medical labels, no company logos, no watermark.',
     'For rehabilitation, demonstrate anatomically plausible safe movement without claiming treatment or cure.',
     'High detail, anatomically coherent people, natural hands, clean background, sophisticated composition.'
   ].join(' ');
 }
 window.REEL_ATELIER_FREE_AI={
   connected,saveKey,disconnect,image,video,promptFor,pendingTasks:taskList,modelNames:{image:IMAGE_MODEL,video:VIDEO_MODEL}
 };
})();
