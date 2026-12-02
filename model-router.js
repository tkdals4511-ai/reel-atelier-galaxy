/* REEL ATELIER 3.1 – automatic, evidence-led AI routing.
   Works locally: no keys, no uploaded footage, no pretend remote-AI access.
   Chooses tasks, not arbitrary cloud model vendors.
*/
'use strict';
(function(){
 function finite(n,fallback){return Number.isFinite(Number(n))?Number(n):fallback;}
 function profile(){
   const memory=finite(navigator.deviceMemory,0);
   const cores=finite(navigator.hardwareConcurrency,4);
   const gpu=!!navigator.gpu;
   const constrained=(memory>0&&memory<=4)||(cores>0&&cores<=4);
   const roomy=(memory>=8&&cores>=6)||(memory===0&&cores>=8&&gpu);
   return {memoryGB:memory||null,cores,gpu,constrained,roomy,backend:gpu&&roomy?'webgpu':'wasm'};
 }
 function plan({duration=0,scenes=0,bytes=0,device}={}){
   const d=device||profile();
   const clipSeconds=finite(duration,0),count=Math.max(0,finite(scenes,0));
   const large=bytes>180*1024*1024;
   const many=count>16;
   const long=clipSeconds>75;
   // Always attempt both text and visual understanding for short videos.
   // For resource-limited devices avoid loading all large models at once.
   const tasks={
     ocr:count>0&&!((d.constrained||!d.memoryGB)&&count>18),
     vision:count>0,
     speech:!large&&clipSeconds>0&&clipSeconds<=(d.constrained?32:d.roomy?90:60),
     secondFrame:count<=12&&!d.constrained,
     semantic:true,
     language:d.roomy&&d.gpu&&count<=20
   };
   return {device:d,tasks,
      description:d.constrained?'경량 기기 최적화':d.roomy?'고품질 분석 우선':'균형 분석',
      options:{speechSeconds:clipSeconds,sceneCount:count,sourceTooLargeForAudio:large,longVideo:long,manyCuts:many}};
 }
 function afterFirstPass(p,scenes){
   const data=Array.isArray(scenes)?scenes:[];
   const unknown=data.filter(s=>{
     const desc=[s.refOCR,s.refVision].filter(Boolean).join(' ');
     return !desc.trim() && !s.aiSemantic && !s.shotTypeManual;
   }).length;
   const unclear=data.filter(s=>!(s.refVision||'').trim() && !(s.refOCR||'').trim()).length;
   const hasVoice=0; // voice presence cannot be determined from silent frame samples.
   const ratio=data.length?unknown/data.length:1;
   return {...p,tasks:{...p.tasks,
      secondFrame:p.tasks.secondFrame&&(ratio>.24||unclear>0),
      semantic:ratio>.04 || data.some(s=>!s.shotTypeManual&&!s.aiSemantic),
      // Only skip the optional large LLM if no usable multimodal evidence was found.
      language:p.tasks.language&&data.some(s=>Boolean(s.refVision||s.refOCR))
     },metrics:{unknownRatio:ratio,unclearFrames:unclear,voiceDetected:hasVoice?'yes':'not checked'}};
 }
 function summarize(steps){
   const all=steps||[];
   const complete=all.filter(x=>x.ok).length;
   const attempted=all.filter(x=>!x.skipped).length;
   return {successful:complete,attempted,skipped:all.filter(x=>x.skipped).map(x=>x.name),failed:all.filter(x=>!x.ok&&!x.skipped).map(x=>x.name)};
 }
 window.REEL_ATELIER_MODEL_ROUTER={profile,plan,afterFirstPass,summarize};
})();