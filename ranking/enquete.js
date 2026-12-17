const API="https://lnlaqrljtwrxtfsyotnn.supabase.co/functions/v1/ranking-evaluation";
const KEY="optsch_ranking_evaluation_2026_completed";
const PREVIEW=new URLSearchParams(location.search).get("preview")==="1";
const DRAFT_KEY="optsch_ranking_evaluation_2026_draft"+(PREVIEW?"_preview":"");
const $=id=>document.getElementById(id);
let schema,pages=[],section=0,answers={},busy=false,finished=false,client;
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const gate=q=>!!q&&(!q.gate||(()=>{const [parent,expected,row]=q.gate;const value=row===undefined?answers[parent]:answers[parent]?.[row];return (Array.isArray(expected)?expected.includes(value):value===expected)&&gate(schema.questions.find(x=>x.id===parent));})());
const numericType=t=>t==="currency"||t==="distance"||t==="duration";
const numericValue=(v,t)=>{if(typeof v!=="string")return null;const s=v.trim();const pattern=t==="currency"?/^\d{1,6}(?:[.,]\d{1,2})?$/:/^\d{1,6}$/;return pattern.test(s)&&(t!=="duration"||Number(s)<=1440)?Number(s.replace(",",".")):null;};
const active=(q,f)=>(Array.isArray(answers[q.id])?answers[q.id]:[answers[q.id]]).some(x=>f.values.includes(x));
// Presentation-only pagination: keep the original question ids, schema and answer format.
const PAGE_STARTS={
 q1:"Tevredenheid en motivatie",q3:"Deelname en drempels",
 q5:"Speeldagen en frequentie",q9:"Seizoenslengte en organisatie",
 q12:"Punten en meetellende resultaten",q15:"Dubbele punten en competitie",
 q19:"Deelname aan het Team Event",q21:"Toernooivorm en teamscore",q24:"Team Event in de toekomst",
 q26:"Beoordeling van de communicatie",q28:"Inspraak en verbeterpunten",
 q62:"Website en informatievoorziening",q64:"Informatie en gebruik van de website",
 q30:"Kwalificatie en startstack",q33:"Voorbereiding en finaledeelname",
 q35:"Finalelocatie",q67:"Vervoer naar de finale",
 q69:"Parkeerlocatie en tariefsoort",q77:"Parkeerkosten",q73:"Zoektijd en loopafstand",
 q37:"Verzorging tijdens de finale",q38:"Locatie in de toekomst",
 q41:"Aanvangstijd, startstacks en blinds",q45:"Snelheid van de blindstructuur",
 q46:"Tijdschema en toernooiduur",q48:"Organisatie van het toernooi",
 q50:"Beleving van de finaledag",q52:"Hoogtepunten en verbeterpunten",
 q56:"Deelname en verbeterprioriteiten voor 2027",q58:"Suggesties en eindbeoordeling"
};
function buildPages(s){
 const result=[];
 for(const q of s.questions){
  let page=result.at(-1);
  if(!page||page.topic!==q.section||PAGE_STARTS[q.id]||page.questions.length>=4){
   page={title:PAGE_STARTS[q.id]||s.sections[q.section],topic:q.section,questions:[]};
   result.push(page);
  }
  page.questions.push(q);
 }
 return result;
}
// Count unanswered branches provisionally; remove an entire page only once
// its gate cannot be satisfied by the answers already entered.
function mayBeVisible(q){
 if(!q)return false;
 if(!q.gate)return true;
 const [parent,expected,row]=q.gate,p=schema.questions.find(x=>x.id===parent);
 if(!mayBeVisible(p))return false;
 const value=row===undefined?answers[parent]:answers[parent]?.[row];
 if(value===undefined||value===null||value==="")return true;
 return Array.isArray(expected)?expected.includes(value):value===expected;
}
const route=()=>pages.map((_,i)=>i).filter(i=>pages[i].questions.some(mayBeVisible));
const pageQuestions=()=>pages[section].questions;
const localDone=()=>{try{return localStorage.getItem(KEY)==="completed"}catch{return false}};
function clearDraft(){try{localStorage.removeItem(DRAFT_KEY)}catch{}}
function saveDraft(){
 if(finished||(!PREVIEW&&localDone()))return;
 try{
  localStorage.setItem(DRAFT_KEY,JSON.stringify({version:1,pageId:pages[section]?.questions[0]?.id,answers}));
  if($("draftWarning"))$("draftWarning").hidden=true;
 }catch{if($("draftWarning"))$("draftWarning").hidden=false}
}
function validAnswer(q){
 const a=answers[q.id];
 return q.type==="text"|| (q.type==="single"?q.options.includes(a):q.type==="multi"?Array.isArray(a)&&a.length>0&&a.length<=(q.max||q.options.length)&&a.every(v=>q.options.includes(v)):q.type==="matrix"?Array.isArray(a)&&a.length===q.rows.length&&a.every(v=>q.options.includes(v)):numericType(q.type)?a===undefined||(typeof a==="string"&&(a.trim()===""||numericValue(a,q.type)!==null)):true);
}
function restoreDraft(){
 let draft;
 try{draft=JSON.parse(localStorage.getItem(DRAFT_KEY)||"null")}catch{return false}
 if(!draft||draft.version!==1||!draft.answers||typeof draft.answers!=="object"||Array.isArray(draft.answers))return false;
 // Keep only current schema fields and valid choice values; incomplete inputs can be edited.
 answers={};
 for(const q of schema.questions){
  const v=draft.answers[q.id];
  if(q.type==="single"&&q.options.includes(v))answers[q.id]=v;
  else if(q.type==="multi"&&Array.isArray(v))answers[q.id]=[...new Set(v.filter(x=>q.options.includes(x)))].slice(0,q.max||q.options.length);
  else if(q.type==="matrix"&&Array.isArray(v))answers[q.id]=q.rows.map((_,i)=>q.options.includes(v[i])?v[i]:"");
  else if((q.type==="text"||numericType(q.type))&&typeof v==="string")answers[q.id]=v.slice(0,q.type==="text"?2000:q.type==="currency"?9:6);
  for(const f of q.follow||[])if(typeof draft.answers[f.id]==="string")answers[f.id]=draft.answers[f.id].slice(0,2000);
 }
 prune();
 const r=route(),target=pages.findIndex(p=>p.questions.some(q=>q.id===draft.pageId));
 section=r.includes(target)?target:r[0];
 // If a draft predates a new required question, resume at the earliest unfinished page.
 section=r.find(i=>i<section&&pages[i].questions.some(q=>gate(q)&&!validAnswer(q)))??section;
 return true;
}
function complete(text){finished=true;clearDraft();answers={};$("status").hidden=true;$("intro").hidden=true;$("wizard").hidden=true;$("done").hidden=false;if(text)$("doneText").textContent=text;window.scrollTo(0,0)}
async function token(){if(!PREVIEW)return "";if(!client){const {createClient}=await import("https://esm.sh/@supabase/supabase-js@2.108.1");client=createClient("https://lnlaqrljtwrxtfsyotnn.supabase.co","sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI",{auth:{detectSessionInUrl:false}})}const {data:{session}}=await client.auth.getSession();if(!session)throw Error("Log eerst in op de beheerpagina om de proefmodus te gebruiken.");return session.access_token}
async function request(action,options={}){const t=await token();const r=await fetch(API+"?action="+action,{...options,credentials:"omit",referrerPolicy:"no-referrer",headers:{...(t?{Authorization:"Bearer "+t}:{}),...(options.headers||{})}});const d=await r.json();if(!r.ok)throw Error(d.error||"Verwerking mislukt.");return d}
function textInput(id){const ta=el("textarea");ta.id=id;ta.maxLength=2000;ta.placeholder="Jouw toelichting (optioneel)";ta.value=answers[id]||"";ta.addEventListener("input",()=>{answers[id]=ta.value;saveDraft()});return ta}
function prune(){for(const q of schema.questions){if(!gate(q)){delete answers[q.id];for(const f of q.follow||[])delete answers[f.id];continue}for(const f of q.follow||[])if(!active(q,f))delete answers[f.id]}}
function sync(){prune();for(const q of pageQuestions()){const card=$("question-"+q.id);if(!card)continue;card.hidden=!gate(q);if(card.hidden){card.querySelectorAll("input,textarea,select").forEach(i=>{if(i.type==="radio"||i.type==="checkbox")i.checked=false;else i.value="";});}for(const f of q.follow||[]){const node=$("follow-"+f.id);if(!node)continue;node.hidden=!gate(q)||!active(q,f);if(node.hidden){const ta=$(f.id);if(ta)ta.value=""}}}}
function changed(q){const card=$("question-"+q.id);card?.classList.remove("invalid");card?.querySelector(".question-error")?.replaceChildren();$("error").textContent="";sync();updateProgress();saveDraft()}
function makeQuestion(q){const card=el("section","question");card.id="question-"+q.id;card.setAttribute("aria-labelledby","title-"+q.id);const heading=el("h3");heading.id="title-"+q.id;heading.append(el("span","num","Vraag "+(schema.questions.indexOf(q)+1)),document.createTextNode(q.label));if(q.type==="text"||numericType(q.type))heading.append(document.createTextNode(" "),el("span","optional","(optioneel)"));card.append(heading);if(q.info)card.append(el("p","notice",q.info));
 if(q.type==="text"){const t=textInput(q.id);t.setAttribute("aria-labelledby",heading.id);card.append(t)}
 else if(numericType(q.type)){
 const input=el("input","numeric-input");input.type="text";input.inputMode=q.type==="currency"?"decimal":"numeric";input.id=q.id;input.maxLength=q.type==="currency"?9:6;input.placeholder=q.type==="currency"?"Bijv. 12,50":q.type==="duration"?"Bijv. 8":"Bijv. 500";input.value=answers[q.id]||"";input.setAttribute("aria-labelledby",heading.id);input.oninput=()=>{answers[q.id]=input.value;changed(q)};const wrap=el("div","numeric-wrap");wrap.append(input,el("span","",q.type==="currency"?(q.id==="q77"?"EUR/uur":["q78","q79"].includes(q.id)?"EUR/dag":"EUR"):q.type==="duration"?"minuten":"meter"));card.append(wrap);
 }else if(q.type==="single"||q.type==="multi"){
   if(q.type==="multi")card.append(el("p","small",q.max?"Kies maximaal "+q.max+" antwoorden.":"Meerdere antwoorden mogelijk."));
   const field=el("div");field.setAttribute("role","group");field.setAttribute("aria-labelledby",heading.id);
   for(const option of q.options){const label=el("label","choice"),input=el("input");input.type=q.type==="single"?"radio":"checkbox";input.name=q.id;input.value=option;input.checked=q.type==="single"?answers[q.id]===option:(answers[q.id]||[]).includes(option);label.append(input,el("span","",option));field.append(label);
     input.onchange=()=>{if(q.type==="single"){answers[q.id]=option}else{let selected=Array.isArray(answers[q.id])?[...answers[q.id]]:[];if(input.checked){if((q.exclusive||[]).includes(option)||option==="Geen mening / niet van toepassing"){selected=[option]}else{selected=selected.filter(v=>!(q.exclusive||[]).includes(v)&&v!=="Geen mening / niet van toepassing");if(selected.length>=(q.max||q.options.length)){input.checked=false;$("error").textContent="Kies maximaal "+q.max+" antwoorden.";return}selected.push(option)}}else selected=selected.filter(v=>v!==option);answers[q.id]=selected;field.querySelectorAll("input").forEach(i=>i.checked=selected.includes(i.value))}changed(q)}}
   card.append(field)
 }else if(q.type==="matrix"){q.rows.forEach((row,i)=>{const wrap=el("div","matrix-row"),label=el("label","",row),select=el("select");select.id=q.id+"-"+i;label.htmlFor=select.id;const blank=el("option","","Kies een beoordeling");blank.value="";blank.disabled=true;select.append(blank);q.options.forEach(o=>{const opt=el("option","",o);opt.value=o;select.append(opt)});select.value=answers[q.id]?.[i]||"";select.onchange=()=>{const a=Array.isArray(answers[q.id])?[...answers[q.id]]:Array(q.rows.length).fill("");a[i]=select.value;answers[q.id]=a;changed(q)};wrap.append(label,select);card.append(wrap)})}
 for(const f of q.follow||[]){const node=el("div","follow");node.id="follow-"+f.id;node.hidden=!active(q,f);const lab=el("label","",f.label+" (optioneel)");lab.htmlFor=f.id;node.append(lab,textInput(f.id));card.append(node)}
 const error=el("div","question-error");error.setAttribute("role","alert");card.append(error);return card
}
function updateProgress(){
 const r=route(),idx=r.indexOf(section),percent=Math.round((idx+1)/r.length*100);
 $("stepName").textContent="Pagina "+(idx+1)+" van "+r.length;
 $("stepNumber").textContent=percent+"%";
 $("progressBar").style.width=percent+"%";
 document.querySelector(".progress").setAttribute("aria-valuenow",String(percent));
 $("back").textContent=idx===0?"Terug naar introductie":"Vorige";
 $("next").textContent=idx===r.length-1?(PREVIEW?"Proefantwoord versturen":"Antwoorden anoniem versturen"):"Volgende";
}
function render(){
 const page=pages[section],topic=page.topic;
 $("heading").textContent=page.title;
 $("subtitle").textContent=topic===5?"Deze vragen zijn voor iedereen, ook als je de finale niet hebt gespeeld.":topic>=6&&topic<=8?"Deze vragen gaan over jouw ervaring tijdens de finaledag.":topic===9?"Tot slot kijken we vooruit naar het volgende seizoen.":"Beantwoord de gesloten vragen; toelichtingen zijn optioneel.";
 $("questions").replaceChildren(...pageQuestions().map(makeQuestion));
 $("error").textContent="";
 sync();updateProgress();saveDraft();
 window.scrollTo(0,0);$("heading").focus({preventScroll:true});
}
function validateStep(){let first;for(const q of pageQuestions().filter(q=>gate(q)&&q.type!=="text")){const ok=validAnswer(q);if(!ok){const card=$("question-"+q.id);card.classList.add("invalid");card.querySelector(".question-error").textContent=q.type==="matrix"?"Kies bij ieder onderdeel een beoordeling.":q.type==="currency"?"Vul een geldig niet-negatief bedrag in euro’s in, met maximaal twee decimalen, of laat leeg.":q.type==="distance"?"Vul een geheel aantal meters in, of laat leeg.":q.type==="duration"?"Vul een geheel aantal minuten in (maximaal 1440), of laat leeg.":"Kies een antwoord.";first??=card}}if(first){$("error").textContent="Controleer de gemarkeerde vragen.";first.scrollIntoView({block:"start"});first.querySelector("input,select")?.focus({preventScroll:true});return false}return true}
$("start").onclick=()=>{$("intro").hidden=true;$("wizard").hidden=false;section=0;render()};
$("back").onclick=()=>{if(busy)return;const r=route(),idx=r.indexOf(section);if(idx===0){$("wizard").hidden=true;$("intro").hidden=false;window.scrollTo(0,0)}else{section=r[idx-1];render()}};
$("form").onsubmit=async e=>{e.preventDefault();if(busy||!validateStep())return;const r=route(),idx=r.indexOf(section);if(idx<r.length-1){section=r[idx+1];render();return}if(!PREVIEW&&localDone()){complete();return}
 const incomplete=r.find(i=>pages[i].questions.some(q=>gate(q)&&!validAnswer(q)));
 if(incomplete!==undefined){section=incomplete;render();validateStep();return}
 saveDraft();busy=true;$("next").disabled=true;$("back").disabled=true;$("next").textContent="Versturen…";try{prune();const submitted={};for(const q of schema.questions){if(!gate(q))continue;const v=answers[q.id];if(v!==undefined&&v!=="")submitted[q.id]=v;for(const f of q.follow||[])if(active(q,f)&&answers[f.id]?.trim())submitted[f.id]=answers[f.id]}
 await request(PREVIEW?"preview-submit":"submit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({answers:submitted,website:$("form").elements.website.value})});if(!PREVIEW){try{localStorage.setItem(KEY,"completed")}catch{}}complete(PREVIEW?"Proefantwoord opgeslagen. Het telt niet mee bij de echte resultaten.":"Je antwoorden zijn ontvangen. Bedankt voor jouw bijdrage aan de OPTSCH Ranking!");}catch(err){$("error").textContent=err.message||"Versturen mislukt. Probeer het opnieuw."}finally{busy=false;$("next").disabled=false;$("back").disabled=false;$("next").textContent=PREVIEW?"Proefantwoord versturen":"Antwoorden anoniem versturen"}};
window.addEventListener("storage",e=>{if(!PREVIEW&&e.key===KEY&&e.newValue==="completed"&&!finished)complete()});
(async()=>{try{if(!PREVIEW&&localDone()){complete();return}if(PREVIEW)$("preview").hidden=false;const [s,d]=await Promise.all([fetch("./vragen.json",{cache:"no-cache",referrerPolicy:"no-referrer"}).then(r=>{if(!r.ok)throw Error("Vragenlijst niet beschikbaar.");return r.json()}),request(PREVIEW?"preview-status":"status")]);schema=s;pages=buildPages(s);if(d.phase!=="open"){$("status").textContent=d.phase==="closed"?"De enquête is gesloten. Bedankt voor jullie feedback!":d.phase==="paused"?"De enquête is tijdelijk gesloten.":"De enquête is nog niet geopend.";return}$("status").hidden=true;
 if(!PREVIEW&&localDone()){complete();return}
 if(restoreDraft()){$("intro").hidden=true;$("wizard").hidden=false;render()}
 else $("intro").hidden=false
 }catch(err){$("status").textContent=PREVIEW?err.message:"De enquête is tijdelijk niet beschikbaar. Probeer het later opnieuw."}})();