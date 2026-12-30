// Fandub Varios: send one public FCM topic notification from authorized administrators.
// Firebase service account lives in Supabase Secrets FIREBASE_SERVICE_ACCOUNT, never in client code.
const ORIGIN = "https://fandubvarios.github.io";
const TOPIC = "fv_avisos_publicos";
const CHANNEL = "fv_avisos";
const cors = {"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const enc=new TextEncoder();
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const b64json=(value:unknown)=>b64(enc.encode(JSON.stringify(value)));
async function accessToken(sa:{client_email:string;private_key:string;project_id:string}){
 const now=Math.floor(Date.now()/1000);
 const head=b64json({alg:"RS256",typ:"JWT"}),claim=b64json({iss:sa.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600});
 const unsigned=head+"."+claim;
 const pem=sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
 const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc.encode(unsigned));
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+b64(new Uint8Array(sig))}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("No fue posible autenticar Firebase");
 const result=await response.json();if(typeof result.access_token!=="string")throw Error("Token no disponible");return result.access_token;
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json(405,{message:"Método no permitido"});
 if(req.headers.get("origin")&&req.headers.get("origin")!==ORIGIN)return json(403,{message:"Origen no autorizado"});
 const auth=req.headers.get("Authorization");
 if(!auth?.startsWith("Bearer ")||auth.length>8192)return json(401,{message:"Inicia sesión como administrador"});
 const base=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!anon||!service)return json(503,{message:"Configuración de Supabase incompleta"});
 const userHeaders={"apikey":anon,"Authorization":auth,"Content-Type":"application/json"};
 const serverHeaders={"apikey":service,"Authorization":"Bearer "+service,"Content-Type":"application/json","Prefer":"return=representation"};
 async function db(path:string,opts:RequestInit={}){
  return fetch(base+"/rest/v1/"+path,{...opts,headers:serverHeaders,signal:AbortSignal.timeout(10000)});
 }
 let id:string|undefined,inserted=false;
 try{
  const userResp=await fetch(base+"/auth/v1/user",{headers:userHeaders,signal:AbortSignal.timeout(10000)});
  if(!userResp.ok)return json(401,{message:"Sesión inválida"});
  const user=await userResp.json();if(typeof user.id!=="string")return json(401,{message:"Sesión inválida"});
  const adminResp=await fetch(base+"/rest/v1/rpc/fv_is_admin",{method:"POST",headers:userHeaders,body:"{}",signal:AbortSignal.timeout(10000)});
  if(!adminResp.ok||await adminResp.json()!==true)return json(403,{message:"Solo el equipo administrador puede enviar avisos"});
  const raw=await req.text();if(raw.length>4000)return json(400,{message:"Solicitud demasiado larga"});
  let payload;try{payload=JSON.parse(raw);}catch{return json(400,{message:"Solicitud inválida"});}
  id=payload.id;const title=typeof payload.title==="string"?payload.title.trim():"",body=typeof payload.body==="string"?payload.body.trim():"";
  if(typeof id!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))||title.length<2||title.length>80||!body||body.length>400)return json(400,{message:"Revisa el título y el mensaje"});
  async function existing(){
   const r=await db("fv_announcements?id=eq."+id+"&select=id,title,body,status,created_by");
   if(!r.ok)throw Error("No se puede consultar el historial");
   const rows=await r.json();return rows[0];
  }
  const prior=await existing();
  if(prior){if(prior.created_by!==user.id||prior.title!==title||prior.body!==body)return json(409,{message:"Identificador ya utilizado"});return json(200,{status:prior.status});}
  const tenMinutes=new Date(Date.now()-600000).toISOString();
  const recent=await db("fv_announcements?select=id&created_at=gte."+encodeURIComponent(tenMinutes)+"&limit=5");
  if(!recent.ok)return json(503,{message:"No se puede verificar el límite de envíos"});
  if((await recent.json()).length>=5)return json(429,{message:"Se alcanzó el límite de 5 avisos en diez minutos"});
  const secret=Deno.env.get("FIREBASE_SERVICE_ACCOUNT");if(!secret)return json(503,{message:"Falta conectar Firebase en los secretos de Supabase"});
  let sa;try{sa=JSON.parse(secret);}catch{return json(503,{message:"La configuración privada de Firebase no es válida"});}
  if(typeof sa.project_id!=="string"||!/^[a-z0-9-]{3,63}$/.test(sa.project_id)||typeof sa.client_email!=="string"||typeof sa.private_key!=="string")return json(503,{message:"La configuración privada de Firebase está incompleta"});
  const token=await accessToken(sa);
  const record=await db("fv_announcements",{method:"POST",body:JSON.stringify({id,title,body,status:"pending",created_by:user.id})});
  if(!record.ok){const prior=await existing();if(prior&&prior.created_by===user.id&&prior.title===title&&prior.body===body)return json(200,{status:prior.status});return json(500,{message:"No se pudo registrar el aviso; no se envió"});}
  inserted=true;
  let status="uncertain";
  try{
   const fcm=await fetch("https://fcm.googleapis.com/v1/projects/"+sa.project_id+"/messages:send",{method:"POST",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({message:{topic:TOPIC,notification:{title,body},data:{notice_id:id,type:"fv_notice",open:"avisos"},android:{priority:"high",notification:{channel_id:CHANNEL}}}}),signal:AbortSignal.timeout(15000)});
   status=fcm.ok?"sent":fcm.status>=500?"uncertain":"failed";
  }catch{status="uncertain";}
  const updated=await db("fv_announcements?id=eq."+id,{method:"PATCH",body:JSON.stringify({status,sent_at:status==="sent"?new Date().toISOString():null})});
  if(!updated.ok)return json(200,{status:"uncertain",message:"El resultado no pudo registrarse; no reenvíes sin verificar"});
  return json(200,{status});
 }catch{
  if(inserted&&id)try{await db("fv_announcements?id=eq."+id,{method:"PATCH",body:JSON.stringify({status:"uncertain"})});}catch{}
  return json(inserted?200:503,{status:inserted?"uncertain":"failed",message:inserted?"Resultado incierto; revisa el historial":"No se pudo preparar el aviso; revisa la configuración"});
 }
});
