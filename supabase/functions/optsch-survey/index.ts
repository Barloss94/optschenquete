
import { createClient } from "npm:@supabase/supabase-js@2";
const SUPABASE_API_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PUB = Deno.env.get("SUPABASE_ANON_KEY")!;
const adminDb = createClient(SUPABASE_API_URL, SERVICE, {auth:{persistSession:false}});
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
const FOLLOWUPS=[{"id":"q25","parent":"q5","values":["Ik speel minder vaak","Ik ben gestopt","Mijn deelname wisselt","Ik heb niet gespeeld"],"label":"Wat zou OPTSCH kunnen veranderen zodat je (weer) vaker zou willen spelen?"},{"id":"q26","parent":"q7","values":["Speeldagen","Aanvangstijden"],"label":"Welke speeldagen of starttijden zouden jou beter uitkomen?"},{"id":"q27","parent":"q7","values":["Kosten of inleg"],"label":"Welke verandering aan de kosten of inleg zou voor jou verschil maken?"},{"id":"q28","parent":"q7","values":["Pokerapp"],"label":"Wat werkt voor jou niet goed in de pokerapp en wat zou je liever zien?"},{"id":"q29","parent":"q8","values":["1 - Zeer ontevreden","2"],"label":"Wat moet OPTSCH als eerste verbeteren om jouw tevredenheid te vergroten?"},{"id":"q30","parent":"q10","values":["Negatief","Zeer negatief"],"label":"Wat kan er in de onderlinge sfeer verbeteren? Beschrijf situaties zonder spelers te noemen."},{"id":"q31","parent":"q12","values":["Eerlijkheid en transparantie","Regels"],"label":"Waarover wil je meer duidelijkheid, eerlijkheid of transparantie?"},{"id":"q32","parent":"q14","values":["Wisselend","Vaak onduidelijk of oneerlijk"],"label":"Bij welke regels of afspraken mis je duidelijkheid?"},{"id":"q33","parent":"q16","values":["1 - Zeer ontevreden","2"],"label":"Welke informatie mis je of ontvang je te laat?"},{"id":"q34","parent":"q18","values":["Meestal niet","Nee"],"label":"Hoe kan OPTSCH beter laten zien dat er naar spelers wordt geluisterd?"},{"id":"q35","parent":"q21","values":["Meer pokervarianten","Nieuwe toernooivormen","Bijzondere evenementen","Teamactiviteiten"],"label":"Welke concrete spelvariant, toernooivorm of activiteit zou je graag zien?"}];
const questionIds = Array.from({length:35},(_,i)=>"q"+(i+1));
function followupActive(f:{id:string,parent:string,values:string[]},a:Record<string,unknown>){
 const v=a[f.parent];const selected=Array.isArray(v)?v:[v];
 return selected.some(x=>typeof x==="string"&&f.values.includes(x));
}

const OPEN_QUESTION_IDS=["q6","q9","q11","q13","q15","q20","q23","q24",...FOLLOWUPS.map(f=>f.id)];
function detectPersonalAttacks(answers:Record<string,unknown>){
  const flags:Record<string,string>={};
  const abuse=/\b(idioot|idioten|sukkel|sukkels|debiel|debielen|mongool|mongolen|klootzak|klootzakken|etterbak|etterbakken|achterlijk|waardeloos|domkop|domme\s+(?:speler|gast|vent|vrouw)|oplichter|fraudeur|bedrieger)\b/i;
  const personal=/\b(speler|spelers|medespeler|mede-speler|die\s+(?:gast|vent|kerel|vrouw|persoon)|hij|zij|hem|haar|jij|jou|je|zijn\s+naam|haar\s+naam|pokermaat|voorzitter|beheerder|host)\b/i;
  const accusation=/\b(fraudeert|bedriegt|steelt|liegt\s+altijd|manipuleert|valsspeelt)\b/i;
  const namedAttack=/\b[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]{2,}\s+(?:is|was|blijft|zijn|liegt|bedriegt)\s+(?:een\s+)?(?:idioot|sukkel|debiel|klootzak|oplichter|fraudeur|bedrieger|achterlijk)\b/;
  const namedPlayer=/\b(?:[Ss]peler|[Mm]edespeler)(?:\s+met\s+de\s+naam)?\s+[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]{2,}\b/;
  for(const q of OPEN_QUESTION_IDS){
    const answer=answers[q];
    if(typeof answer!=="string"||!answer.trim())continue;
    const sentences=answer.split(/(?<=[.!?;\n])\s+|\n+/);
    let reason="";
    for(const sentence of sentences){
      if((personal.test(sentence)&&abuse.test(sentence))||namedAttack.test(sentence)){
        reason="Mogelijke persoonlijke belediging";break;
      }
      if(personal.test(sentence)&&accusation.test(sentence)){
        reason="Mogelijke persoonlijke beschuldiging";break;
      }
      if(namedPlayer.test(sentence)){
        reason="Mogelijk identificeerbare speler genoemd";break;
      }
    }
    if(reason)flags[q]=reason;
  }
  return flags;
}


/**
 * Controleer de actuele spelernamen direct via de Ranking database.
 * Geen identificerende data wordt opgenomen in enquêteantwoorden of rapporten.
 */
async function loadServerOnlyNames():Promise<string[]> {
 const [players,aliases,extra]=await Promise.all([
   adminDb.from("players").select("name,preferred_name"),
   adminDb.from("player_aliases").select("alias_name"),
   adminDb.from("optsch_survey_name_blacklist").select("term")
 ]);
 if(players.error)throw new Error("Namencontrole: spelers ophalen mislukt");
 if(aliases.error)throw new Error("Namencontrole: aliassen ophalen mislukt");
 if(extra.error)throw new Error("Namencontrole: extra namen ophalen mislukt");
 const names=new Set<string>();
 const add=(v:unknown)=>{
   if(typeof v!=="string")return;
   const name=v.normalize("NFKD").replace(/\p{M}/gu,"").replace(/\s+/g," ").trim();
   if(name.length>=3 && name.length<=100 && /\p{L}/u.test(name)) names.add(name);
 };
 for(const row of (players.data||[])){
   for(const value of [row.name,row.preferred_name]){
     add(value);
     if(typeof value==="string"&&value.includes(" "))add(value.trim().split(/\s+/)[0]);
   }
 }
 for(const row of (aliases.data||[]))add(row.alias_name);
 for(const row of (extra.data||[]))add(row.term);
 return [...names];
}
const COMMON_WORD_NAMES=new Set(["ben","wil","had","was","mag","kan","van","met","aan","mijn","hem","zij","haar","die","dat","maar","dus","wel","nog","meer","een","het","ook","nee","ja"]);
function detectNameMentions(answers:Record<string,unknown>,names:string[]){
 const flags:Record<string,string>={};
 const patterns=names.map(name=>{
   const escaped = Array.from(name).map(c => ".*+?^$()[]{}|\\".includes(c) ? "\\" + c : c).join("").replace(/\s+/g, "\\s+");
   const common=COMMON_WORD_NAMES.has(name.toLowerCase());
   return new RegExp("(?:^|[^\\p{L}\\p{N}])"+escaped+"(?=$|[^\\p{L}\\p{N}])",common?"u":"iu");
 });
 for(const q of OPEN_QUESTION_IDS){
   const value=answers[q];
   if(typeof value!=="string"||!value.trim())continue;
   const text=value.normalize("NFKD").replace(/\p{M}/gu,"");
   if(patterns.some(re=>re.test(text))) flags[q]="Mogelijke vermelding van spelersnaam of alias";
 }
 return flags;
}
function reviewFlags(a:Record<string,unknown>,names:string[]) {
 return {...detectPersonalAttacks(a),...detectNameMentions(a,names)};
}

async function isAdmin(req:Request) {
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 if(!token) return false;
 const client=createClient(SUPABASE_API_URL,PUB,{auth:{persistSession:false}});
 const {data:{user},error}=await client.auth.getUser(token);
 if(error||!user) return false;
 const {data}=await adminDb.from("profiles").select("role").eq("id",user.id).maybeSingle();
 return data?.role==="admin";
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS") return new Response(null,{headers:cors});
 try {
  const u=new URL(req.url);
  const action=u.searchParams.get("action");
  if(req.method==="GET" && (action==="status" || action==="preview-status")) {
    if(action==="preview-status" && !await isAdmin(req)) return reply({error:"Geen beheerdersrechten"},403);
    const {data,error}=await adminDb.from("optsch_surveys").select("id,title,survey_year,is_open").eq("survey_year",2026).single();
    if(error) throw error;
    return reply({survey:action==="preview-status" ? {...data,is_open:true,preview:true} : data});
  }
  if(req.method==="POST" && action==="set-open"){
    if(!await isAdmin(req))return reply({error:"Geen beheerdersrechten"},403);
    const b=await req.json();
    if(typeof b?.is_open!=="boolean")return reply({error:"Ongeldige status"},400);
    const {data,error}=await adminDb.from("optsch_surveys").update({is_open:b.is_open}).eq("survey_year",2026).select("id,title,survey_year,is_open").single();
    if(error)throw error;
    return reply({ok:true,survey:data});
  }
  if(req.method==="POST" && (action==="submit" || action==="preview-submit")){
    const testing=action==="preview-submit";
    if(testing && !await isAdmin(req))return reply({error:"Geen beheerdersrechten"},403);
    if(Number(req.headers.get("content-length")||0)>30000) return reply({error:"Inzending te groot"},413);
    const b=await req.json();
    if(b?.website) return reply({ok:true});
    const a=b?.answers;
    if(!a||typeof a!=="object"||Array.isArray(a)) return reply({error:"Ongeldige antwoorden"},400);
    if(Object.keys(a).some(k=>!questionIds.includes(k))) return reply({error:"Onbekende vraag"},400);
    for(const [k,v] of Object.entries(a)) {
      if(typeof v!=="string" && !Array.isArray(v)) return reply({error:"Ongeldig antwoord: "+k},400);
      if(typeof v==="string" && v.length>3000) return reply({error:"Antwoord te lang"},400);
      if(Array.isArray(v) && (v.length>12 || v.some(s=>typeof s!=="string"||s.length>150)))return reply({error:"Ongeldige keuze"},400);
    }
    for(const f of FOLLOWUPS){
      if(a[f.id]!==undefined && (!followupActive(f,a) || typeof a[f.id]!=="string"))
        return reply({error:"Ongeldig antwoord op verborgen vervolgvraag"},400);
    }
    const ns=[1,2,3,4].map(i=>Number(a["q"+i]));
    if(ns.some(n=>!Number.isInteger(n)||n<0||n>1000)||ns.some((n,i)=>i>0&&n<ns[i-1]))return reply({error:"Controleer de aantallen deelnames."},400);
    for(const id of ["q5","q8","q10","q12","q14","q16","q18","q19","q21","q22"])if(!a[id]||(Array.isArray(a[id])&&!a[id].length))return reply({error:"Verplichte vraag ontbreekt: "+id},400);
    for(const id of ["q12","q21","q22"])if((a[id]||[]).length>3)return reply({error:"Maximaal drie keuzes toegestaan."},400);
    const {data:s,error:e}=await adminDb.from("optsch_surveys").select("id,is_open").eq("survey_year",2026).single();
    if(e||!s||(!testing&&!s.is_open))return reply({error:"De enquête is momenteel gesloten."},403);
    const auto_flags=reviewFlags(a,await loadServerOnlyNames());
    if(testing){
      const {error}=await adminDb.from("optsch_survey_test_responses").insert({survey_id:s.id,answers:a,auto_flags});
      if(error)throw error;
    }else{
      const {data,error}=await adminDb.rpc("optsch_survey_submit_open",{p_answers:a,p_flags:auto_flags});
      if(error)throw error;
      if(!data)return reply({error:"De enquête is momenteel gesloten."},403);
    }
    return reply({ok:true,preview:testing},201);
  }
  if(req.method==="GET" && (action==="results"||action==="csv"||action==="test-results"||action==="moderation"||action==="test-moderation")){

    if(!await isAdmin(req))return reply({error:"Geen beheerdersrechten"},403);
    const {data:s,error:e}=await adminDb.from("optsch_surveys").select("id").eq("survey_year",2026).single();
    if(e)throw e;
    const rows:{id:string,answers:Record<string,unknown>,excluded_questions:string[],approved_questions:string[],auto_flags:Record<string,string>}[]=[];
    const isTest=action==="test-results"||action==="test-moderation";
    const currentNames=await loadServerOnlyNames();
    let from=0; const page=500;
    while(true){
      const {data,error}=await adminDb.from(isTest?"optsch_survey_test_responses":"optsch_survey_responses").select("id,answers,excluded_questions,approved_questions,auto_flags").eq("survey_id",s.id).order("created_at",{ascending:true}).range(from,from+page-1);
      if(error)throw error; rows.push(...(data||[])); if((data||[]).length<page)break; from+=page;
    }
    if(action==="moderation"||action==="test-moderation"){
      return reply({count:rows.length,entries:rows.map(x=>({id:x.id,answers:x.answers,excluded_questions:x.excluded_questions||[],approved_questions:x.approved_questions||[],auto_flags:{...(x.auto_flags||{}),...reviewFlags(x.answers,currentNames)}}))});
    }
    let pending_count=0;
    const answers=rows.map(x=>{
      const a={...x.answers};
      for(const q of (x.excluded_questions||[])) delete a[q];
      for(const q of Object.keys({...(x.auto_flags||{}),...reviewFlags(x.answers,currentNames)})){
        if(!(x.approved_questions||[]).includes(q)&&!(x.excluded_questions||[]).includes(q)){
          delete a[q];pending_count++;
        }
      }
      return a;
    });
    return reply({count:rows.length,pending_count,answers});
  }
  if(req.method==="POST" && action==="set-moderation"){
    if(!await isAdmin(req))return reply({error:"Geen beheerdersrechten"},403);
    const b=await req.json();
    const id=typeof b?.id==="string"?b.id:"";
    const question=typeof b?.question==="string"?b.question:"";
    const test=b?.test===true;
    if(!/^[0-9a-fA-F-]{36}$/.test(id)||!OPEN_QUESTION_IDS.includes(question)||typeof b.exclude!=="boolean")
      return reply({error:"Ongeldige moderatieaanvraag"},400);
    const table=test?"optsch_survey_test_responses":"optsch_survey_responses";
    const {data:s,error:e}=await adminDb.from("optsch_surveys").select("id").eq("survey_year",2026).single();
    if(e)throw e;
    const {data:row,error:readError}=await adminDb.from(table).select("excluded_questions,approved_questions,auto_flags,answers").eq("survey_id",s.id).eq("id",id).maybeSingle();
    if(readError)throw readError;
    if(!row)return reply({error:"Inzending niet gevonden"},404);
    const current=new Set<string>(row.excluded_questions||[]);
    const approved=new Set<string>(row.approved_questions||[]);
    // Existing exclude=true marks inappropriate content; exclude=false approves it.
    if(b.exclude){current.add(question);approved.delete(question);}
    else{current.delete(question);approved.add(question);}
    const {error:updateError}=await adminDb.from(table).update({excluded_questions:[...current],approved_questions:[...approved]}).eq("survey_id",s.id).eq("id",id);
    if(updateError)throw updateError;
    return reply({ok:true,excluded_questions:[...current],approved_questions:[...approved]});
  }
  if(req.method==="POST" && action==="clear-test-results"){
    if(!await isAdmin(req))return reply({error:"Geen beheerdersrechten"},403);
    const {data:s,error:e}=await adminDb.from("optsch_surveys").select("id").eq("survey_year",2026).single();
    if(e)throw e;
    const {error}=await adminDb.from("optsch_survey_test_responses").delete().eq("survey_id",s.id);
    if(error)throw error;
    return reply({ok:true});
  }
  return reply({error:"Onbekende actie"},404);
 } catch(error){console.error("optsch-survey request failed:", error instanceof Error ? error.message : String(error));return reply({error:"Er is een technische fout opgetreden."},500);}
});
