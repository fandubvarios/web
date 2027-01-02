'use strict';
(()=>{
const C=window.FV_SUPABASE||{}, base=(C.url||'').trim().replace(/\/$/,'');
let configured=false;
try{const u=new URL(base);configured=u.protocol==='https:'&&!!C.key&&(C.key.startsWith('sb_publishable_')||C.key.split('.').length===3);if(C.key.split('.').length===3){const payload=JSON.parse(atob(C.key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));configured=configured&&payload.role==='anon';}}catch{}
const el=(tag,text='',cls='')=>{const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x;};
const add=(x,...rest)=>{x.append(...rest.filter(Boolean));return x;};
const btn=(text,fn,cls='button secondary')=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;};
const block=(title)=>add(el('section','','community'),el('h2',title,'section-title'));
const message=(text)=>{const m=el('p',text,'community-status');m.setAttribute('role','status');return m;};
const field=(label,control)=>add(el('label','','community-field'),el('span',label),control);
const input=(type,max,required=true)=>{const e=el('input');e.type=type;e.maxLength=max;e.required=required;return e;};
const area=(max)=>{const e=el('textarea');e.required=true;e.maxLength=max;e.rows=4;return e;};
const option=(v,t)=>{const e=el('option',t);e.value=v;return e;};
const formatDate=(v)=>{const d=new Date(v);return Number.isNaN(d.getTime())?'':d.toLocaleDateString('es');};
const fieldset=(legend,...children)=>add(el('fieldset','','community-form'),el('legend',legend),...children);
const storage=(k,v)=>{try{if(v===undefined)return JSON.parse(sessionStorage.getItem(k)||'null');if(v===null)sessionStorage.removeItem(k);else sessionStorage.setItem(k,JSON.stringify(v));}catch{}};
let guest=storage('fv_guest'),staff=storage('fv_staff');
async function request(path,{method='GET',data,token,headers={}}={}){
 if(!configured)throw Error('Servicio no configurado');
 const h={apikey:C.key,'Content-Type':'application/json',...headers};if(token)h.Authorization='Bearer '+token;else if(C.key.startsWith('eyJ'))h.Authorization='Bearer '+C.key;
 const r=await fetch(base+path,{method,headers:h,body:data===undefined?undefined:JSON.stringify(data),referrerPolicy:'no-referrer'});
 const t=await r.text();let value;try{value=JSON.parse(t)}catch{value=t;}
 if(!r.ok)throw Error(typeof value==='object'&&value&&(value.message||value.msg||value.error_description)||'No fue posible completar la solicitud.');
 return value;
}
const save=(mode,s)=>{if(s&&!s.expires_at&&s.expires_in)s.expires_at=Date.now()/1000+s.expires_in;if(mode==='guest')guest=s;else staff=s;storage('fv_'+mode,s);return s;};
async function token(mode,create=false){
 let s=mode==='guest'?guest:staff;
 if(s&&s.access_token&&s.expires_at>Date.now()/1000+45)return s.access_token;
 if(s&&s.refresh_token)try{s=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',data:{refresh_token:s.refresh_token}});save(mode,s);return s.access_token;}catch{save(mode,null);}
 if(mode==='guest'&&create){s=await request('/auth/v1/signup',{method:'POST',data:{data:{}}});if(!s.access_token)throw Error('La sesión anónima no está habilitada.');save(mode,s);return s.access_token;}
 return undefined;
}
async function rpc(name,data,mode='guest',create=false){return request('/rest/v1/rpc/'+name,{method:'POST',data,token:await token(mode,create)});}
const query=(table,params={})=>'/rest/v1/'+table+'?'+new URLSearchParams(params).toString();
const cols='id,episode_key,parent_id,alias,body,created_at,hidden';
function unavailable(panel){add(panel,message('La comunidad aún no está conectada. Los contenidos del sitio siguen disponibles; los comentarios y audiciones estarán disponibles al configurar el servicio.'),el('p','Por ahora no puedes enviar información.','muted'));}
function formButton(form,text){const b=el('button',text,'button');b.type='submit';form.append(b);return b;}
function submit(form,button,status,callback){
 form.addEventListener('submit',async e=>{e.preventDefault();if(button.disabled)return;button.disabled=true;status.textContent='Enviando…';try{await callback();}catch(err){status.textContent=err.message||'Ocurrió un error.';}finally{button.disabled=false;}});
}
function comments(parent,key){
 const panel=block('Comentarios');parent.append(panel);
 if(!configured){unavailable(panel);return;}
 const status=message('Cargando comentarios…'),list=el('div','','comment-list'),form=el('form','','community-form'),alias=input('text',50),body=area(1200);
 alias.minLength=2;alias.autocomplete='nickname';body.placeholder='Comparte tu opinión con respeto.';
 let reply=null;const target=message('Comentario nuevo.');
 const cancel=btn('Cancelar respuesta',()=>{reply=null;target.textContent='Comentario nuevo.';cancel.hidden=true;});cancel.hidden=true;
 add(form,target,cancel,field('Nombre o alias público',alias),field('Comentario',body),el('p','Usa un alias. Tu comentario es público: no compartas nombres completos, direcciones ni datos de contacto.','muted'));
 const pub=formButton(form,'Publicar comentario');
 add(panel,status,list,form);
 let offset=0;const more=btn('Cargar más comentarios',()=>{offset+=100;load(false);});more.hidden=true;panel.insertBefore(more,form);
 function render(rows,clear){
  if(clear)list.replaceChildren();
  
  for(const r of rows.filter(r=>!r.hidden&&!r.parent_id)){
   const card=add(el('article','','comment'),add(el('header'),el('strong',r.alias),el('time',formatDate(r.created_at),'muted')),el('p',r.body),btn('Responder',()=>{reply=r.id;target.textContent='Respuesta a '+r.alias;cancel.hidden=false;body.focus();body.scrollIntoView({block:'nearest'});},'text-button'));
   card.dataset.commentId=r.id;list.append(card);
  }
  for(const r of rows.filter(r=>!r.hidden&&r.parent_id)){
   const host=[...list.children].find(x=>x.dataset.commentId===r.parent_id);
   if(!host)continue;
   add(host,add(el('div','','comment-reply'),el('strong',r.alias),el('time',formatDate(r.created_at),'muted'),el('p',r.body)));
  }
 }
 async function load(clear=true){try{
  if(clear)offset=0;const rows=await request(query('fv_comments',{select:cols,episode_key:'eq.'+key,hidden:'eq.false',order:'created_at.asc',limit:'100',offset:String(offset)}));
  render(rows,clear);status.textContent=rows.length?'Comentarios de este capítulo.':(offset?'No hay más comentarios.':'Todavía no hay comentarios.');more.hidden=rows.length<100;
 }catch{status.textContent='No fue posible cargar los comentarios. Comprueba la conexión.';}}
 submit(form,pub,status,async()=>{await rpc('fv_post_comment',{p_episode:key,p_parent:reply,p_alias:alias.value.trim(),p_body:body.value.trim()},'guest',true);body.value='';reply=null;target.textContent='Comentario nuevo.';cancel.hidden=true;await load();status.textContent='Comentario publicado.';});
 load();
}
const safeSample=(url)=>{try{return new URL(url).protocol==='https:'}catch{return false}};
const CAST_BUCKET='fv-casting-images', MAX_IMAGE=2097152;
const imageExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const safeImagePath=p=>typeof p==='string'&&/^portraits\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(p);
function imageUrlPath(p){return p.split('/').map(encodeURIComponent).join('/');}
function imageId(){const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const h=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}
async function validatePortrait(f){
 if(!f||!imageExt[f.type]||f.size<=0||f.size>MAX_IMAGE)throw Error('La imagen debe ser JPG, PNG o WebP, hasta 2 MB.');
 const b=new Uint8Array(await f.slice(0,12).arrayBuffer()),t=f.type;
 const jpg=b[0]===255&&b[1]===216&&b[2]===255;
 const png=[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);
 const webp=b[0]===82&&b[1]===73&&b[2]===70&&b[3]===70&&b[8]===87&&b[9]===69&&b[10]===66&&b[11]===80;
 if(!(t==='image/jpeg'&&jpg||t==='image/png'&&png||t==='image/webp'&&webp))throw Error('El contenido del archivo no coincide con un formato de imagen permitido.');
}
async function uploadPortrait(f){
 await validatePortrait(f);const t=await token('staff');if(!t)throw Error('Sesión administrativa finalizada.');
 const path='portraits/'+imageId()+'.'+imageExt[f.type];
 const r=await fetch(base+'/storage/v1/object/'+CAST_BUCKET+'/'+imageUrlPath(path),{method:'POST',headers:{apikey:C.key,Authorization:'Bearer '+t,'Content-Type':f.type,'x-upsert':'false'},body:f,referrerPolicy:'no-referrer'});
 if(!r.ok){let error;try{error=await r.json();}catch{}throw Error('No se pudo cargar la imagen: '+(error?.message||error?.error||r.status));}
 return path;
}
async function deletePortrait(path){
 if(!safeImagePath(path))return;
 const t=await token('staff');if(!t)throw Error('Sesión administrativa finalizada.');
 await request('/storage/v1/object/'+CAST_BUCKET,{method:'DELETE',token:t,data:{prefixes:[path]}});
}
async function signedPortrait(path,mode){
 if(!safeImagePath(path))throw Error('Ruta de imagen inválida');
 const t=mode==='staff'?await token('staff'):await token('guest',false);
 const response=await request('/storage/v1/object/sign/'+CAST_BUCKET+'/'+imageUrlPath(path),{method:'POST',token:t,data:{expiresIn:300}});
 const signed=response.signedURL||response.signedUrl;
 if(!signed)throw Error('No se recibió enlace de imagen');
 const u=new URL(signed.startsWith('/object/')?base+'/storage/v1'+signed:signed,base);
 if(u.origin!==new URL(base).origin||!u.pathname.startsWith('/storage/v1/object/sign/'+CAST_BUCKET+'/'))throw Error('Enlace de imagen inválido');
 return u.href;
}
function portrait(role,path,mode='guest'){
 const item=el('div','','character-tile');
 if(safeImagePath(path)){
  const img=el('img','','character-portrait');img.alt='Imagen de '+role;img.loading='lazy';img.hidden=true;item.append(img);
  signedPortrait(path,mode).then(url=>{img.src=url;img.hidden=false;}).catch(()=>{});
  img.addEventListener('error',()=>{img.hidden=true;});
 }
 item.append(el('strong',role));return item;
}
function gallery(c,mode='guest'){const g=el('div','','character-gallery');for(const role of c.characters||[])g.append(portrait(role,(c.character_images||{})[role],mode));return g;}
function fileInput(){const f=el('input');f.type='file';f.accept='image/jpeg,image/png,image/webp';return f;}
const characterRoles=['Protagonista','Coprotagonista','Secundario','Secundario recurrente','Episódico','Personaje de reparto'];
const characterGenders=['masculino','femenino'];
function genderSelect(current='',required=false){const select=el('select');select.required=required;select.append(option('',required?'Selecciona el género del personaje':'Sin clasificar'),option('masculino','Personaje masculino'),option('femenino','Personaje femenino'));select.value=characterGenders.includes(current)?current:'';return select;}
const genderOf=c=>characterGenders.includes(c.character_gender)?c.character_gender:'sin-clasificar';
function roleSelect(current='',required=false){const select=el('select');select.required=required;select.append(option('',required?'Selecciona el rol':'Sin especificar'),...characterRoles.map(role=>option(role,role)));select.value=characterRoles.includes(current)?current:'';return select;}
function castingProjects(c){
 return Array.isArray(c.projects)&&c.projects.length?c.projects:[{title:c.title,role:c.character_role||null}];
}
// El rol de mayor importancia entre los proyectos determina la prioridad.
const roleRank=role=>{const i=characterRoles.indexOf(role);return i<0?characterRoles.length:i;};
const castingRank=c=>Math.min(...castingProjects(c).map(p=>roleRank(p.role)));
const castingName=c=>c.characters?.[0]||c.title||'';
const castingSort=(a,b)=>castingRank(a)-castingRank(b)||castingName(a).localeCompare(castingName(b),'es',{sensitivity:'base'})||String(a.id).localeCompare(String(b.id));

function projectRolesEditor(initial=[],required=true){
 const wrapper=el('div','','fv-project-editor'),rows=el('div','','fv-project-rows');
 function appendRow(project={}){
  const row=el('div','','fv-project-row'),name=input('text',150),role=roleSelect(project.role||'',required);name.minLength=2;name.value=project.title||'';
  const remove=btn('Quitar proyecto',()=>{row.remove();refresh();},'text-button');remove.classList.add('fv-project-remove');
  add(row,field('Proyecto',name),field('Rol del personaje',role),remove);rows.append(row);refresh();
 }
 function refresh(){const all=[...rows.children];all.forEach(r=>r.querySelector('.fv-project-remove').hidden=all.length===1);addButton.disabled=all.length>=10;}
 const addButton=btn('+ Agregar proyecto',()=>appendRow(),'button secondary');
 function reset(projects=[{}]){rows.replaceChildren();(projects.length?projects:[{}]).forEach(appendRow);}
 function value(){
  const projects=[...rows.children].map(row=>({title:row.querySelector('input').value.trim(),role:row.querySelector('select').value||null}));
  if(!projects.length||projects.some(p=>p.title.length<2||(required&&!characterRoles.includes(p.role))||(p.role&&!characterRoles.includes(p.role))))throw Error('Escribe cada proyecto y selecciona su rol.');
  if(new Set(projects.map(p=>p.title.toLocaleLowerCase('es'))).size!==projects.length)throw Error('No repitas el mismo proyecto.');
  const title=projects.map(p=>p.title).join(' / ');if(title.length>150)throw Error('Los nombres de los proyectos juntos no pueden superar 150 caracteres.');
  return {title,character_role:projects[0].role,projects};
 }
 add(wrapper,rows,addButton);reset(initial);return {element:wrapper,value,reset};
}
function casting(parent,root){
 const panel=block('Audiciones / Casting');parent.append(panel);
 add(panel,el('p','Conoce los proyectos con audiciones abiertas y los personajes disponibles. Las postulaciones y las muestras de voz son privadas para el equipo autorizado.'));
 if(!configured){unavailable(panel);return;}
 const filters=el('nav','','casting-gender-filters');filters.setAttribute('aria-label','Filtrar audiciones por género del personaje');
 const status=message('Cargando audiciones…'),list=el('div','','casting-list');list.id='casting-filtered-list';add(panel,filters,status,list);
 request(query('fv_casting',{select:'id,title,description,requirements,demo_url,characters,character_role,projects,character_gender,character_images,status,created_at',is_public:'eq.true',status:'in.(open,closed)',order:'created_at.desc'})).then(rows=>{
  rows.sort(castingSort);
  const groups=[['masculino','Audiciones masculinas'],['femenino','Audiciones femeninas']];
  if(rows.some(c=>genderOf(c)==='sin-clasificar'))groups.push(['sin-clasificar','Sin clasificar']);
  const buttons=[], cards=[];
  function selectGroup(key){
   buttons.forEach(([k,b])=>b.setAttribute('aria-pressed',String(k===key)));
   cards.forEach(([k,card])=>{card.hidden=k!==key;});
   const count=cards.filter(([k])=>k===key).length;
   status.textContent=count?count+(count===1?' audición publicada.':' audiciones publicadas.'):'No hay audiciones publicadas en esta categoría por el momento.';
  }
  for(const [key,label] of groups){
   const count=rows.filter(c=>genderOf(c)===key).length;
   const b=btn(label+' ('+count+')',()=>selectGroup(key),'button secondary casting-filter-btn');
   b.setAttribute('aria-controls',list.id);b.setAttribute('aria-pressed','false');buttons.push([key,b]);filters.append(b);
  }
  for(const c of rows){
   const roles=c.characters||[],single=roles.length===1,hasPhoto=roles.some(role=>safeImagePath((c.character_images||{})[role]));
   const card=el('article','','casting-card casting-public-card casting-compact-card'),head=el('div','','casting-overview'+(hasPhoto?' casting-has-portrait':''));
   const info=add(el('div','','casting-info'),el('span',c.status==='open'?'ABIERTA':'FINALIZADA','eyebrow casting-state-label'),el('h3',single?roles[0]:c.title,'casting-character-name'));
   const pairs=el('ul','','casting-project-pairs');pairs.setAttribute('aria-label','Proyectos y roles');
   for(const project of castingProjects(c)){
    const pair=el('li','','casting-project-pair');
    add(pair,el('span',project.title,'casting-project-title'),el('span',project.role||'Rol sin especificar','casting-role-badge'));
    pairs.append(pair);
   }
   add(info,pairs);
   if(!single&&roles.length)add(info,el('p','Personajes: '+roles.join(', '),'muted'));
   if(hasPhoto){
    const portraits=el('div','','casting-portraits'+(single?' casting-one-portrait':''));
    for(const role of roles.filter(r=>safeImagePath((c.character_images||{})[r])))portraits.append(portrait(role,c.character_images[role]));
    head.append(portraits);
   }
   head.append(info);card.append(head);
   const details=el('details','','casting-details'),summary=el('summary','Ver información','casting-details-toggle'),body=el('div','','casting-details-body');
   details.addEventListener('toggle',()=>{summary.textContent=details.open?'Ocultar información':'Ver información';});
   add(body,el('h4','Descripción'),el('p',c.description,'casting-copy'));
   if(c.requirements)add(body,el('h4','Requisitos'),el('p',c.requirements,'casting-copy'));
   const actions=el('div','','casting-actions');
   if(safeSample(c.demo_url)){
    const demo=el('a','Ver demo/material de audición','button secondary');demo.href=c.demo_url;demo.target='_blank';demo.rel='noopener noreferrer';actions.append(demo);
   }
   add(body,actions);add(details,summary,body);card.append(details);list.append(card);cards.push([genderOf(c),card]);
   if(c.status!=='open')continue;
   const form=el('form','','community-form casting-application'),alias=input('text',80),contact=input('text',200),character=single?input('text',150,false):el('select'),sample=input('url',1000),consent=input('checkbox',1);
   form.id='postulacion-'+c.id;form.hidden=true;
   const toggle=btn('Postularme',()=>setOpen(form.hidden),'button');toggle.id='abrir-'+c.id;toggle.setAttribute('aria-controls',form.id);toggle.setAttribute('aria-expanded','false');
   form.setAttribute('aria-labelledby',toggle.id);actions.append(toggle);
   function setOpen(open){form.hidden=!open;toggle.setAttribute('aria-expanded',String(open));toggle.textContent=open?'Cerrar postulación':'Postularme';if(open)alias.focus();else toggle.focus();}
   alias.minLength=2;contact.minLength=3;contact.placeholder='Correo, usuario o número de contacto';sample.placeholder='https://…';sample.pattern='https://.*';character.required=true;
   if(single){character.value=roles[0];character.defaultValue=roles[0];character.readOnly=true;character.setAttribute('aria-readonly','true');character.title='Personaje de esta audición';}else character.append(option('','Selecciona un personaje'),...roles.map(x=>option(x,x)));
   add(form,el('h4','Tu postulación'),field('Nombre artístico / alias',alias),field('Contacto privado (correo electrónico, Instagram, WhatsApp, Facebook, etc.)',contact),field('Personaje',character),field('Enlace privado a tu muestra de voz (HTTPS)',sample),el('p','Compartí un enlace a tu grabación de voz o video, con acceso autorizado al equipo de Fandub Varios. No envíes documentos de identidad, dirección ni información de otras personas.','muted'),field('Autorizo que Fandub Varios consulte mi muestra y me contacte exclusivamente por esta audición.',consent));
   const send=formButton(form,'Enviar candidatura'),result=message('');result.setAttribute('aria-live','polite');result.setAttribute('aria-atomic','true');add(form,btn('Cancelar / cerrar',()=>setOpen(false),'text-button'),result);body.append(form);
   submit(form,send,result,async()=>{if(!safeSample(sample.value))throw Error('Ingresa un enlace HTTPS válido.');await rpc('fv_apply_casting',{p_casting:c.id,p_alias:alias.value.trim(),p_contact:contact.value.trim(),p_character:single?roles[0]:character.value,p_sample:sample.value.trim(),p_consent:consent.checked},'guest',true);form.reset();result.textContent='Candidatura enviada al equipo autorizado.';});
  }
  const initial=groups.find(([key])=>cards.some(([k])=>k===key))||groups[0];selectGroup(initial[0]);
 }).catch(err=>{status.textContent='No fue posible consultar las audiciones. Comprueba la conexión o la actualización de la base de datos.';});
}

function renderNotices(list,rows,staff=false,actions=null){
 list.replaceChildren();if(!rows.length){list.append(el('p','Todavía no hay avisos.','muted'));return;}
 for(const n of rows){const card=add(el('article','','casting-card'),el('h3',n.title),el('p',n.body,'casting-copy'),el('time',formatDate(n.sent_at||n.created_at),'muted'));
 if(staff){card.append(el('p',({sent:'Aceptado por Firebase',pending:'En proceso',failed:'No enviado',uncertain:'Resultado incierto; verifica antes de reenviar'})[n.status]||n.status,'muted'));if(actions)actions(card,n);}list.append(card);}
}
function announcements(parent){
 const panel=block('Avisos de Fandub Varios'),list=el('div'),status=message('Cargando avisos…');parent.replaceChildren(panel);add(panel,el('p','Noticias, estrenos y novedades de Fandub Varios.'),status,list);
 if(!configured){unavailable(panel);return;}
 const load=async()=>{try{const rows=await request(query('fv_announcements',{select:'id,title,body,status,created_at,sent_at',status:'eq.sent',hidden_at:'is.null',order:'sent_at.desc',limit:'100'}));renderNotices(list,rows);status.textContent='';}catch(e){status.textContent='No fue posible consultar los avisos. Comprueba tu conexión.';}};
 panel.append(btn('Actualizar avisos',load));load();
}
async function admin(parent,root){
 const panel=block('Administración privada');parent.append(panel);if(!configured){unavailable(panel);return;}
 const content=el('div'),status=message('');add(panel,status,content);
 async function isAdmin(){try{return !!(await token('staff'))&&(await rpc('fv_is_admin',{},'staff'))===true;}catch{return false;}}
 async function login(){
 content.replaceChildren();const form=el('form','','community-form'),mail=input('email',200),pass=input('password',200);
 mail.autocomplete='username';mail.value=storage('fv_admin_email')||'';pass.autocomplete='current-password';
 const reveal=btn('Mostrar contraseña',()=>{const visible=pass.type==='password';pass.type=visible?'text':'password';reveal.textContent=visible?'Ocultar contraseña':'Mostrar contraseña';reveal.setAttribute('aria-pressed',String(visible));},'text-button');reveal.setAttribute('aria-pressed','false');
 add(form,field('Correo de administrador',mail),field('Contraseña',pass),reveal,el('p','Usa la contraseña de tu usuario de Authentication → Users, no la contraseña del proyecto ni de la base de datos.','muted'));
 const b=formButton(form,'Iniciar sesión');content.append(form);
 submit(form,b,status,async()=>{
  const email=mail.value.trim().toLowerCase();mail.value=email;storage('fv_admin_email',email);
  if(!email||!pass.value)throw Error('Escribe el correo y la contraseña de la cuenta.');
  let session;
  try{session=await request('/auth/v1/token?grant_type=password',{method:'POST',data:{email,password:pass.value}});}catch(e){save('staff',null);throw Error('Autenticación rechazada por Supabase: '+(e.message||'Revisa el correo y la contraseña.'));}finally{pass.value='';pass.type='password';reveal.textContent='Mostrar contraseña';reveal.setAttribute('aria-pressed','false');}
  save('staff',session);
  let allowed;
  try{allowed=await rpc('fv_is_admin',{},'staff');}catch(e){save('staff',null);throw Error('Correo y contraseña aceptados, pero no se pudo verificar el rol administrativo: '+e.message);}
  if(allowed!==true){save('staff',null);throw Error('Correo y contraseña aceptados. Esta cuenta no tiene permiso de administración.');}
  await dashboard();status.textContent='Sesión de administración activa.';
 });
 }
 async function staffReq(path,opts={}){const t=await token('staff');if(!t)throw Error('Sesión finalizada.');return request(path,{...opts,token:t});}
 function download(rows){if(!rows.length)return;const esc=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';const keys=['casting_id','alias','contact','character','sample_url','consent','created_at'];const blob=new Blob(['\ufeff'+keys.join(',')+'\r\n'+rows.map(r=>keys.map(k=>esc(r[k])).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const a=el('a');const u=URL.createObjectURL(blob);a.href=u;a.download='candidaturas-privadas.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
 async function dashboard(){
 content.replaceChildren();if(!await isAdmin()){await login();return;}
 add(content,btn('Cerrar sesión',async()=>{const t=await token('staff');if(t)try{await request('/auth/v1/logout',{method:'POST',token:t});}catch{}save('staff',null);status.textContent='Sesión cerrada.';await login();}));
 const mod=block('Moderar comentarios'),commentList=el('div'),filter=input('text',160,false),pageStatus=message('');let offset=0;const prev=btn('Anterior',()=>{offset=Math.max(0,offset-100);loadComments();}),next=btn('Siguiente',()=>{offset+=100;loadComments();});
 add(mod,field('Filtrar ruta de capítulo (opcional)',filter),btn('Buscar / actualizar',()=>{offset=0;loadComments();}),pageStatus,commentList,prev,next);
 async function loadComments(){try{const params={select:cols,order:'created_at.desc',limit:'100',offset:String(offset)};if(filter.value.trim())params.episode_key='eq.'+filter.value.trim();const rows=await staffReq(query('fv_comments',params));commentList.replaceChildren();pageStatus.textContent=rows.length?'Mostrando '+(offset+1)+'–'+(offset+rows.length):'No hay comentarios en esta página.';prev.disabled=offset===0;next.disabled=rows.length<100;
  for(const r of rows){const card=add(el('article','','comment'),el('p',r.episode_key+' · '+formatDate(r.created_at)+(r.hidden?' · OCULTO':''),'muted'),el('strong',r.alias),el('p',r.body));
  add(card,btn(r.hidden?'Mostrar':'Ocultar',async()=>{try{await staffReq(query('fv_comments',{id:'eq.'+r.id}),{method:'PATCH',data:{hidden:!r.hidden}});await loadComments();}catch(e){pageStatus.textContent=e.message;}}),btn('Eliminar',async()=>{if(!confirm('Eliminar permanentemente este comentario y sus respuestas?'))return;try{await staffReq(query('fv_comments',{id:'eq.'+r.id}),{method:'DELETE'});await loadComments();}catch(e){pageStatus.textContent=e.message;}}));commentList.append(card);}
 }catch(e){pageStatus.textContent=e.message;}}
 const cast=block('Administrar audiciones'),castList=el('div'),castForm=el('form','','community-form'),
 projectEditor=projectRolesEditor(),character=input('text',150),gender=genderSelect('',true),description=area(4000),requirements=area(4000),demo=input('url',1000),state=el('select'),visibility=el('select'),photo=fileInput(),preview=el('img','','character-portrait'),photoStatus=message('Sin imagen');
 character.minLength=1;demo.placeholder='https://…';demo.pattern='https://.*';preview.alt='Vista previa de la imagen del personaje';preview.hidden=true;state.append(option('open','Audición abierta'),option('closed','Audición finalizada'));visibility.append(option('false','Oculta para el público'),option('true','Disponible para el público'));
 let selected=null, previewUrl='';
 function clearPhoto(){selected=null;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl='';photo.value='';preview.hidden=true;photoStatus.textContent='Sin imagen';}
 photo.addEventListener('change',async()=>{const file=photo.files?.[0];if(!file)return;try{await validatePortrait(file);if(previewUrl)URL.revokeObjectURL(previewUrl);selected=file;previewUrl=URL.createObjectURL(file);preview.src=previewUrl;preview.hidden=false;photoStatus.textContent=file.name;}catch(e){photo.value='';photoStatus.textContent=e.message;}});
 const photoBox=add(el('div','','character-tile editor'),field('Imagen del personaje (opcional)',photo),preview,photoStatus,btn('Quitar imagen',clearPhoto,'text-button'));
 add(castForm,fieldset('Nueva audición',projectEditor.element,field('Nombre del personaje',character),field('Género del personaje',gender),photoBox,field('Descripción',description),field('Requisitos',requirements),field('Enlace HTTPS a demo/material de audición',demo),el('p','El demo es material de referencia público; no incluyas la muestra privada de un postulante.','muted'),field('Estado',state),field('Visibilidad',visibility)));
 const publish=formButton(castForm,'Guardar audición');add(cast,castForm,castList);
 submit(castForm,publish,status,async()=>{
  const characterName=character.value.trim();if(!characterName||characterName.length>150)throw Error('Escribe el nombre del personaje.');
  const projectData=projectEditor.value();
  if(!characterGenders.includes(gender.value))throw Error('Selecciona el género del personaje.');
  if(!safeSample(demo.value.trim()))throw Error('El demo debe ser un enlace HTTPS válido.');
  const images=Object.create(null);let inserted=false;
  try{if(selected){status.textContent='Cargando imagen de '+characterName+'…';images[characterName]=await uploadPortrait(selected);}
   await staffReq('/rest/v1/fv_casting',{method:'POST',data:{...projectData,character_gender:gender.value,description:description.value.trim(),requirements:requirements.value.trim(),demo_url:demo.value.trim(),characters:[characterName],character_images:images,status:state.value,is_public:visibility.value==='true'}});inserted=true;
  }catch(e){if(!inserted)await Promise.allSettled(Object.values(images).map(deletePortrait));throw e;}
  clearPhoto();castForm.reset();projectEditor.reset();status.textContent='Audición guardada.';await loadCasting();
 });
 async function loadCasting(){try{const rows=await staffReq(query('fv_casting',{select:'id,title,description,requirements,demo_url,characters,character_role,projects,character_gender,character_images,status,is_public,created_at',order:'created_at.desc'}));rows.sort(castingSort);castList.replaceChildren();
 for(const c of rows){const descriptionPreview=el('p',c.description);const card=add(el('article','','casting-card'),el('h3',c.title),el('p','Personaje(s): '+c.characters.join(', '),'muted'),descriptionPreview);
 const descriptionEditor=el('details','','character-editor'),descriptionField=area(4000),descriptionStatus=message('');descriptionField.value=c.description||'';
 const saveDescription=btn('Guardar descripción',async()=>{const value=descriptionField.value.trim();if(!value||value.length>4000){descriptionStatus.textContent='Escribe una descripción de hasta 4000 caracteres.';return;}saveDescription.disabled=descriptionField.disabled=true;descriptionStatus.textContent='Guardando…';
 try{const saved=await staffReq(query('fv_casting',{id:'eq.'+c.id,select:'id,description'}),{method:'PATCH',data:{description:value},headers:{Prefer:'return=representation'}});if(!Array.isArray(saved)||saved.length!==1||saved[0].description!==value)throw Error('No se confirmó la descripción.');c.description=saved[0].description;descriptionPreview.textContent=c.description;descriptionStatus.textContent='Descripción guardada.';}
 catch(e){descriptionStatus.textContent=e.message||'No se pudo guardar la descripción.';}finally{saveDescription.disabled=descriptionField.disabled=false;}});
 add(descriptionEditor,el('summary','Descripción del personaje'),field('Descripción del personaje',descriptionField),saveDescription,descriptionStatus);card.append(descriptionEditor);
 const genderField=genderSelect(c.character_gender||'',false),genderStatus=message(''),genderEditor=el('div','','fv-admin-gender-editor');
 const saveGender=btn('Guardar género',async()=>{if(!characterGenders.includes(genderField.value)){genderStatus.textContent='Selecciona masculino o femenino.';return;}saveGender.disabled=genderField.disabled=true;genderStatus.textContent='Guardando…';try{const saved=await staffReq(query('fv_casting',{id:'eq.'+c.id,select:'id,character_gender'}),{method:'PATCH',data:{character_gender:genderField.value},headers:{Prefer:'return=representation'}});if(!Array.isArray(saved)||saved.length!==1||saved[0].character_gender!==genderField.value)throw Error('No se confirmó el género.');c.character_gender=saved[0].character_gender;genderStatus.textContent='Género guardado.';}catch(e){genderStatus.textContent=e.message||'No se pudo guardar el género.';}finally{saveGender.disabled=genderField.disabled=false;}});
 add(genderEditor,field('Género del personaje',genderField),saveGender,genderStatus);card.append(genderEditor);
 const roleEditor=el('details','','character-editor'),existingProjects=projectRolesEditor(castingProjects(c),false);add(roleEditor,el('summary','Proyectos y roles del personaje'),existingProjects.element,btn('Guardar proyectos y roles',async()=>{try{const data=existingProjects.value();const saved=await staffReq(query('fv_casting',{id:'eq.'+c.id,select:'id'}),{method:'PATCH',data,headers:{Prefer:'return=representation'}});if(!Array.isArray(saved)||saved.length!==1)throw Error('No se confirmó la actualización.');status.textContent='Proyectos y roles actualizados.';await loadCasting();}catch(e){status.textContent=e.message;}}));card.append(roleEditor);
 const info=el('details','','character-editor'),infoSummary=el('summary','Requisitos y material de audición'),req=area(4000),demoField=input('url',1000,false);req.required=false;req.value=c.requirements||'';demoField.value=c.demo_url||'';demoField.pattern='https://.*';
 add(info,infoSummary,field('Requisitos',req),field('Enlace HTTPS a demo/material',demoField),btn('Guardar requisitos y material',async()=>{const value=demoField.value.trim();if(value&&!safeSample(value)){status.textContent='El demo debe ser HTTPS.';return;}try{await staffReq(query('fv_casting',{id:'eq.'+c.id}),{method:'PATCH',data:{requirements:req.value.trim(),demo_url:value}});status.textContent='Material actualizado.';await loadCasting();}catch(e){status.textContent=e.message;}}));card.append(info);
 const edit=el('details','','character-editor'),summary=el('summary','Imágenes de personajes');edit.append(summary);
 const grid=el('div','','character-gallery');
 for(const role of c.characters||[]){
  const old=(c.character_images||{})[role],tile=portrait(role,old,'staff'),f=fileInput(),msg=message('');
  const replace=btn('Guardar imagen',async()=>{const file=f.files?.[0];if(!file){msg.textContent='Selecciona primero una imagen.';return;}replace.disabled=true;let path;
   try{path=await uploadPortrait(file);const map={...(c.character_images||{}),[role]:path};
    await staffReq(query('fv_casting',{id:'eq.'+c.id}),{method:'PATCH',data:{character_images:map}});c.character_images=map;
    if(old&&old!==path)try{await deletePortrait(old);}catch{}
    msg.textContent='Imagen guardada.';await loadCasting();
   }catch(e){if(path&&c.character_images?.[role]!==path)try{await deletePortrait(path);}catch{}msg.textContent=e.message;}finally{replace.disabled=false;}
  });
  add(tile,field('Cargar o reemplazar imagen',f),replace,msg);
  if(old)add(tile,btn('Quitar imagen',async()=>{if(!confirm('¿Quitar imagen de '+role+'?'))return;try{const map={...(c.character_images||{})};delete map[role];await staffReq(query('fv_casting',{id:'eq.'+c.id}),{method:'PATCH',data:{character_images:map}});c.character_images=map;try{await deletePortrait(old);}catch{}await loadCasting();}catch(e){msg.textContent=e.message;}}));
  grid.append(tile);
 }
 add(edit,grid);card.append(edit);
 const statusField=el('select'),visibilityField=el('select'),controls=el('div','','fv-admin-casting-controls');
 statusField.append(option('open','Audición abierta'),option('closed','Audición finalizada'));
 visibilityField.append(option('false','Oculta para el público'),option('true','Disponible para el público'));
 statusField.value=c.status==='open'?'open':'closed';
 visibilityField.value=String(c.is_public===true && c.status!=='draft');
 const rowStatus=message('');
 async function changeSetting(control,key,value){
  const previous=key==='status'?(c.status==='open'?'open':'closed'):String(c.is_public===true && c.status!=='draft');
  statusField.disabled=visibilityField.disabled=true;rowStatus.textContent='Guardando…';
  try{
   const data={[key]:value};
   if(c.status==='draft'&&key==='is_public') data.status=statusField.value;
   const saved=await staffReq(query('fv_casting',{id:'eq.'+c.id,select:'id,status,is_public'}),{method:'PATCH',data,headers:{Prefer:'return=representation'}});
   if(!Array.isArray(saved)||saved.length!==1)throw Error('No se confirmó el cambio.');
   c.status=saved[0].status;c.is_public=saved[0].is_public;
   rowStatus.textContent='Cambio guardado.';
  }catch(e){control.value=previous;rowStatus.textContent=e.message||'No se pudo guardar el cambio.';}
  finally{statusField.disabled=visibilityField.disabled=false;}
 }
 statusField.addEventListener('change',()=>changeSetting(statusField,'status',statusField.value));
 visibilityField.addEventListener('change',()=>changeSetting(visibilityField,'is_public',visibilityField.value==='true'));
 add(controls,field('Estado',statusField),field('Visibilidad',visibilityField));add(card,controls,rowStatus);
 const remove=btn('Eliminar',async()=>{
  if(!confirm('¿Eliminar definitivamente la audición de '+c.characters.join(', ')+' ('+c.title+')? Si tiene candidaturas, primero deberás revisarlas y eliminarlas individualmente.'))return;
  remove.disabled=true;statusField.disabled=visibilityField.disabled=true;rowStatus.textContent='Eliminando…';
  try{
   const deleted=await staffReq(query('fv_casting',{id:'eq.'+c.id,select:'id'}),{method:'DELETE',headers:{Prefer:'return=representation'}});
   if(!Array.isArray(deleted)||deleted.length!==1)throw Error('No se confirmó la eliminación.');
   card.remove();status.textContent='Audición eliminada.';
  }catch(e){rowStatus.textContent=/foreign key|violates|fv_applications|23503/i.test(e.message)?'Esta audición tiene candidaturas. Revísalas antes de eliminarla.':(e.message||'No se pudo eliminar la audición.');}
  finally{remove.disabled=false;statusField.disabled=visibilityField.disabled=false;}
 },'button fv-admin-danger');
 const result=el('div');add(card,btn('Ver candidaturas privadas',async()=>{try{const rows=await staffReq(query('fv_applications',{select:'id,casting_id,alias,contact,character,sample_url,consent,created_at',casting_id:'eq.'+c.id,order:'created_at.desc',limit:'1000'}));result.replaceChildren();if(!rows.length)result.append(el('p','Sin candidaturas.'));else{add(result,btn('Descargar CSV privado',()=>download(rows)));for(const r of rows){const row=add(el('article','','comment'),el('strong',r.alias+' · '+r.character),el('p','Contacto: '+r.contact),el('p',formatDate(r.created_at),'muted'));if(safeSample(r.sample_url)){const a=el('a','Abrir muestra (sitio externo)','text-button');a.href=r.sample_url;a.target='_blank';a.rel='noopener noreferrer';row.append(a);}row.append(btn('Eliminar candidatura',async()=>{if(!confirm('¿Eliminar estos datos privados?'))return;try{await staffReq(query('fv_applications',{id:'eq.'+r.id}),{method:'DELETE'});row.remove();}catch(e){status.textContent=e.message;}}));result.append(row);}}}catch(e){status.textContent=e.message;}}),remove,result);castList.append(card);}
 }catch(e){status.textContent=e.message;}}
 const tabs=el('div','','fv-admin-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Secciones de administración');
 const noticePanel=block('Enviar avisos'),noticeList=el('div'),noticeState=message(''),noticeForm=el('form','','community-form'),noticeTitle=input('text',80),noticeBody=area(400);
 let attemptId=null,attemptPayload=null;noticeTitle.minLength=2;noticeTitle.placeholder='Ejemplo: ¡Nuevo estreno!';noticeBody.placeholder='Escribe el mensaje que recibirán los móviles.';
 add(noticeForm,field('Título de la notificación',noticeTitle),field('Mensaje',noticeBody),el('p','Solo recibirán avisos las personas que hayan activado las notificaciones. El aviso también aparecerá en el historial público. No incluyas información privada.','muted'));
 const noticeSend=formButton(noticeForm,'Enviar aviso');
 const resendAttempts=storage('fv_notice_resends')||{};
 let noticeBusy=false;
 function persistResends(){storage('fv_notice_resends',resendAttempts);}
 function noticeActions(card,n){
  const row=el('div','','casting-actions'),result=message('');
  const resend=btn('Reenviar',async()=>{
   if(noticeBusy||n.status==='pending')return;
   const warning=n.status==='uncertain'?'El envío anterior fue incierto. Verifica primero si llegó; un reenvío podría duplicarlo.\n\n':'';
   if(!confirm(warning+'¿Reenviar este aviso a los móviles suscritos? Se creará una nueva notificación.\n\n'+n.title+'\n'+n.body))return;
   noticeBusy=true;resend.disabled=remove.disabled=true;noticeSend.disabled=true;result.textContent='Reenviando…';
   const id=resendAttempts[n.id]||crypto.randomUUID();resendAttempts[n.id]=id;persistResends();
   try{const response=await staffReq('/functions/v1/fv-send-notice',{method:'POST',data:{id,title:n.title,body:n.body}});
    if(response?.status==='sent'){delete resendAttempts[n.id];persistResends();noticeState.textContent='Firebase aceptó el reenvío. Se creó un nuevo aviso.';}
    else if(response?.status==='failed'){delete resendAttempts[n.id];persistResends();noticeState.textContent='No se pudo enviar la notificación.';}
    else noticeState.textContent='Reenvío sin confirmar. Revisa el historial antes de repetirlo.';
   }catch(e){noticeState.textContent='No se confirmó el reenvío: '+e.message+' Comprueba el historial.';}
   finally{noticeBusy=false;noticeSend.disabled=false;resend.disabled=remove.disabled=false;await loadNotices();}
  });
  const remove=btn('Eliminar',async()=>{
   if(noticeBusy||n.status==='pending')return;
   if(!confirm('¿Eliminar este aviso del historial público y administrativo? Las notificaciones que ya llegaron a celulares no se pueden retirar.\n\n'+n.title))return;
   noticeBusy=true;resend.disabled=remove.disabled=true;noticeSend.disabled=true;result.textContent='Eliminando…';
   try{const saved=await staffReq(query('fv_announcements',{id:'eq.'+n.id,select:'id,hidden_at'}),{method:'PATCH',data:{hidden_at:new Date().toISOString()},headers:{Prefer:'return=representation'}});if(!Array.isArray(saved)||saved.length!==1||!saved[0].hidden_at)throw Error('No se confirmó la eliminación.');delete resendAttempts[n.id];persistResends();noticeState.textContent='Aviso eliminado del historial.';card.remove();}
   catch(e){result.textContent=e.message||'No se pudo eliminar el aviso.';}
   finally{noticeBusy=false;noticeSend.disabled=false;resend.disabled=remove.disabled=false;}
  },'button fv-admin-danger');
  resend.disabled=remove.disabled=n.status==='pending';add(row,resend,remove);add(card,row,result);
 }
 async function loadNotices(){try{const rows=await staffReq(query('fv_announcements',{select:'id,title,body,status,created_at,sent_at,hidden_at',hidden_at:'is.null',order:'created_at.desc',limit:'100'}));for(const [source,id] of Object.entries(resendAttempts)){const sent=rows.find(n=>n.id===id);if(sent&&['sent','failed'].includes(sent.status))delete resendAttempts[source];}persistResends();renderNotices(noticeList,rows,true,noticeActions);}catch(e){noticeState.textContent='No se pudieron cargar los avisos: '+e.message;}}

 submit(noticeForm,noticeSend,noticeState,async()=>{
  if(noticeBusy)return;const title=noticeTitle.value.trim(),body=noticeBody.value.trim();if(title.length<2||!body)throw Error('Escribe el título y el mensaje.');
  if(!confirm('¿Enviar este aviso público a los móviles suscritos?\n\n'+title+'\n'+body)){noticeState.textContent='Envío cancelado.';return;}
  const payload=JSON.stringify({title,body});if(attemptPayload!==payload){attemptId=crypto.randomUUID();attemptPayload=payload;}
  noticeBusy=true;
  try{const response=await staffReq('/functions/v1/fv-send-notice',{method:'POST',data:{id:attemptId,title,body}});
  if(response?.status==='sent'){noticeState.textContent='Firebase aceptó el aviso. La entrega depende de cada dispositivo.';noticeForm.reset();attemptId=null;attemptPayload=null;}
  else {noticeState.textContent='El envío no está confirmado. Revisa el historial antes de volver a intentarlo.';}
  await loadNotices();}finally{noticeBusy=false;}
 });
 add(noticePanel,noticeForm,noticeState,el('h3','Historial de avisos'),btn('Actualizar historial',loadNotices),noticeList);
 // Candidaturas: bandeja privada global, sin consultar registros de postulantes desde la web pública.
 const applicationsPanel=block('Candidaturas recibidas'),applicationList=el('div','','fv-applications-list'),applicationState=message(''),applicationSummary=el('p','','muted');
 const appSearch=input('search',150,false),appCharacter=el('select'),appProject=el('select'),appRole=el('select'),appCastingState=el('select');
 appSearch.placeholder='Alias, personaje o proyecto';
 for(const [control,label] of [[appSearch,'Buscar'],[appCharacter,'Personaje'],[appProject,'Proyecto'],[appRole,'Rol'],[appCastingState,'Estado de la audición']])control.setAttribute('aria-label',label);
 const allOptions=(select,label,items)=>{const previous=select.value;select.replaceChildren(option('',label),...items.map(item=>option(item,item)));if([...select.options].some(o=>o.value===previous))select.value=previous;};
 const norm=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
 const appFilters=el('div','','fv-applications-filters');let applicationRows=[],applicationCasting=new Map(),applicationOffset=0,appsLoading=false,applicationsReady=false;
 const appPageSize=25;
 const appProjects=r=>{const c=applicationCasting.get(r.casting_id);return c?castingProjects(c):[];};
 const appStatus=r=>{const c=applicationCasting.get(r.casting_id);return !c?'Sin ficha':c.status==='open'?'Abierta':c.status==='closed'?'Cerrada':'Sin estado';};
 function filteredApplications(){
  const searched=norm(appSearch.value);
  return applicationRows.filter(r=>{
   const pairs=appProjects(r);
   if(appCharacter.value&&r.character!==appCharacter.value)return false;
   if((appProject.value||appRole.value)&&!pairs.some(p=>(!appProject.value||p.title===appProject.value)&&(!appRole.value||p.role===appRole.value)))return false;
   if(appCastingState.value&&appStatus(r)!==appCastingState.value)return false;
   return !searched||norm([r.alias,r.character,...pairs.map(p=>p.title)].join(' ')).includes(searched);
  });
 }
 const appsExport=btn('Descargar CSV privado (filtrados)',()=>download(filteredApplications()));
 const appPrev=btn('Anterior',()=>{applicationOffset=Math.max(0,applicationOffset-appPageSize);renderApplications();}),appNext=btn('Siguiente',()=>{applicationOffset+=appPageSize;renderApplications();});
 const appPager=add(el('div','','fv-applications-pager'),appPrev,appNext);
 const appsRefresh=btn('Actualizar candidaturas',loadApplications);
 function renderApplications(){
  applicationList.replaceChildren();const rows=filteredApplications();
  applicationOffset=Math.max(0,Math.min(applicationOffset,Math.max(0,Math.floor((rows.length-1)/appPageSize)*appPageSize)));
  const shown=rows.slice(applicationOffset,applicationOffset+appPageSize);
  applicationSummary.textContent=applicationsReady?'Total de candidaturas: '+applicationRows.length+' · Coincidencias: '+rows.length+(rows.length?' · Mostrando '+(applicationOffset+1)+'–'+(applicationOffset+shown.length):''):'';
  appPrev.disabled=appsLoading||applicationOffset===0;appNext.disabled=appsLoading||applicationOffset+appPageSize>=rows.length;appsExport.disabled=appsLoading||!rows.length;
  if(!applicationsReady)return;
  if(!shown.length)applicationList.append(el('p',applicationRows.length?'No hay coincidencias para estos filtros.':'Todavía no hay candidaturas recibidas.','muted'));
  for(const r of shown){
   const c=applicationCasting.get(r.casting_id);
   const row=add(el('article','','comment fv-application-row'),el('h3',r.alias+' · '+r.character),el('p','Fecha: '+formatDate(r.created_at),'muted'));
   const pairList=el('ul','','fv-application-projects');
   for(const p of appProjects(r))pairList.append(el('li',p.title+(p.role?' — '+p.role:'')));
   if(pairList.children.length)row.append(pairList);
   else row.append(el('p','Proyecto no disponible.','muted'));
   row.append(el('p','Audición: '+appStatus(r)+(c&&!c.is_public?' · Oculta':''),'muted'),el('p','Contacto privado: '+r.contact));
   if(safeSample(r.sample_url)){const a=el('a','Abrir muestra (sitio externo)','text-button');a.href=r.sample_url;a.target='_blank';a.rel='noopener noreferrer';row.append(a);}
   const removeApplication=btn('Eliminar candidatura',async()=>{
    if(!confirm('¿Eliminar definitivamente esta candidatura y sus datos privados?'))return;
    removeApplication.disabled=true;
    try{
     if(!await isAdmin())throw Error('La sesión administrativa ha finalizado.');
     const deleted=await staffReq(query('fv_applications',{id:'eq.'+r.id,select:'id'}),{method:'DELETE',headers:{Prefer:'return=representation'}});
     if(!Array.isArray(deleted)||deleted.length!==1)throw Error('No se confirmó la eliminación.');
     await loadApplications();applicationState.textContent='Candidatura eliminada.';
    }catch(e){applicationState.textContent=e.message;removeApplication.disabled=false;}
   },'button fv-admin-danger');
   row.append(removeApplication);applicationList.append(row);
  }
 }
 async function loadApplications(){
  if(appsLoading)return;appsLoading=true;appsRefresh.disabled=true;
  applicationRows=[];applicationCasting=new Map();applicationsReady=false;applicationList.replaceChildren();applicationSummary.textContent='';renderApplications();applicationState.textContent='Cargando candidaturas privadas…';
  try{
   if(!await isAdmin())throw Error('La sesión administrativa ha finalizado.');
   async function readAll(table,select,order){
    const items=[];let offset=0;
    while(true){
     const page=await staffReq(query(table,{select,order,limit:'100',offset:String(offset)}));
     if(!Array.isArray(page))throw Error('Respuesta de datos no válida.');
     items.push(...page);offset+=page.length;
     if(page.length<100)return items;
    }
   }
   const [castRows,received]=await Promise.all([readAll('fv_casting','id,title,character_role,projects,status,is_public','id.asc'),readAll('fv_applications','id,casting_id,alias,contact,character,sample_url,consent,created_at','created_at.desc,id.desc')]);
   applicationCasting=new Map(castRows.map(c=>[c.id,c]));applicationRows=received;applicationsReady=true;
   const distinct=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'}));
   allOptions(appCharacter,'Todos los personajes',distinct(received.map(r=>r.character)));
   allOptions(appProject,'Todos los proyectos',distinct(received.flatMap(r=>appProjects(r).map(p=>p.title))));
   allOptions(appRole,'Todos los roles',distinct(received.flatMap(r=>appProjects(r).map(p=>p.role))));
   allOptions(appCastingState,'Todos los estados',distinct(received.map(appStatus)));
   applicationState.textContent='Datos privados actualizados.';
  }catch(e){applicationState.textContent=e.message||'No se pudieron cargar las candidaturas.';}
  finally{appsLoading=false;appsRefresh.disabled=false;renderApplications();}
 }
 for(const filter of [appSearch,appCharacter,appProject,appRole,appCastingState])filter.addEventListener(filter===appSearch?'input':'change',()=>{applicationOffset=0;renderApplications();});
 add(appFilters,field('Buscar',appSearch),field('Personaje',appCharacter),field('Proyecto',appProject),field('Rol',appRole),field('Estado de la audición',appCastingState));
 add(applicationsPanel,el('p','Todas las postulaciones de todos los personajes, abiertas, cerradas u ocultas. Estos datos son solo para el equipo autorizado. Una candidatura puede corresponder a varios proyectos.','muted'),appFilters,appsRefresh,appsExport,applicationState,applicationSummary,applicationList,appPager);
 allOptions(appCharacter,'Todos los personajes',[]);allOptions(appProject,'Todos los proyectos',[]);allOptions(appRole,'Todos los roles',[]);allOptions(appCastingState,'Todos los estados',[]);appsExport.disabled=true;appPrev.disabled=true;appNext.disabled=true;
 const stats=window.FVAdminStats.create(staffReq);
 const panels=[mod,cast,noticePanel,applicationsPanel,stats.panel],names=['Comentarios','Audiciones','Avisos','Candidaturas','Estadísticas'];
 const switches=names.map((name,i)=>{const b=btn(name,()=>setTab(i),'button fv-admin-tab');b.id='fv-admin-tab-'+i;b.setAttribute('role','tab');b.setAttribute('aria-controls','fv-admin-pane-'+i);panels[i].id='fv-admin-pane-'+i;panels[i].setAttribute('role','tabpanel');panels[i].setAttribute('aria-labelledby',b.id);return b;});
 let loaded=panels.map(()=>false);
 function setTab(i){switches.forEach((b,j)=>{b.setAttribute('aria-selected',String(i===j));b.tabIndex=i===j?0:-1;panels[j].hidden=i!==j;});if(!loaded[i]||i===3||i===4){loaded[i]=true;return [loadComments,loadCasting,loadNotices,loadApplications,stats.load][i]();}}
 switches.forEach((b,i)=>b.addEventListener('keydown',e=>{let j;if(e.key==='ArrowLeft')j=(i+panels.length-1)%panels.length;else if(e.key==='ArrowRight')j=(i+1)%panels.length;else if(e.key==='Home')j=0;else if(e.key==='End')j=panels.length-1;else return;e.preventDefault();setTab(j);switches[j].focus();}));
 add(tabs,...switches);add(content,tabs,...panels);await setTab(0);
 }
 if(await isAdmin())await dashboard();else await login();
}

// Reacciones públicas por capítulo. El registro aleatorio se conserva en localStorage
// sin usar cuentas, huella del dispositivo, contactos ni identificadores publicitarios.
const reactionIdentityKey='fv_reaction_identity_v1';
function reactionIdentity(create=false){
 try{
  const valid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const read=()=>{try{return JSON.parse(localStorage.getItem(reactionIdentityKey)||'null');}catch{return null;}};
  let identity=read();
  if(!identity||!valid(identity.id)||!valid(identity.secret)||identity.id===identity.secret){
   if(!create)return null;
   identity={id:imageId(),secret:imageId()};
   localStorage.setItem(reactionIdentityKey,JSON.stringify(identity));
   // No habilitar votos si el navegador no puede mantener una identidad persistente.
   identity=read();
  }
  return identity&&valid(identity.id)&&valid(identity.secret)&&identity.id!==identity.secret?identity:null;
 }catch{return null;}
}
async function episodeViewTotal(key){
 // Diferencia estrictamente "sin medición" de un total real de cero.
 const result=await request('/rest/v1/rpc/fv_episode_view_total',{method:'POST',data:{p_content:key}});
 if(result===null)return null;
 if(!result||!Number.isSafeInteger(result.total)||result.total<0)throw Error('No se pudo confirmar el total de visualizaciones.');
 return result;
}
function reactions(parent,key){
 const group=el('section','','fv-episode-reactions'),buttons=el('div','','fv-reaction-buttons'),msg=message('Consultando reacciones…');
 group.setAttribute('aria-label','Reacciones a este capítulo');
 let identity=reactionIdentity();
 let storageWorks=false;try{const probe='fv_reaction_storage_probe';localStorage.setItem(probe,'1');storageWorks=localStorage.getItem(probe)==='1';localStorage.removeItem(probe);}catch{}
 const basePayload=()=>({p_episode:key,p_browser:identity?.id||null,p_secret:identity?.secret||null});
 const controls=[],retry=btn('Actualizar reacciones',()=>load(),'text-button fv-reaction-retry');retry.hidden=true;
 let selected=null,ready=false,busy=false,cooldownUntil=0;
 const formatter=new Intl.NumberFormat('es-GT');
 for(const [kind,label,symbol] of [['like','Me gusta','👍'],['heart','Corazón','♥']]){
  const button=el('button','','fv-reaction-button fv-reaction-'+kind);button.type='button';button.disabled=true;
  button.setAttribute('aria-pressed','false');button.setAttribute('aria-label',label+', sin datos');
  const icon=el('span',symbol,'fv-reaction-icon');icon.setAttribute('aria-hidden','true');
  const count=el('span','—','fv-reaction-count');count.setAttribute('aria-hidden','true');
  add(button,icon,el('span',label,'fv-reaction-label'),count);button.addEventListener('click',()=>vote(kind));
  controls.push({kind,label,button,count});buttons.append(button);
 }
 add(group,buttons,msg,retry);parent.append(group);
 function updateEnabled(){
  for(const c of controls)c.button.disabled=!(storageWorks&&ready&&!busy&&Date.now()>=cooldownUntil);
 }
 function render(result){
  if(!result||!Number.isSafeInteger(result.like_count)||result.like_count<0||!Number.isSafeInteger(result.heart_count)||result.heart_count<0)throw Error('No se pudieron verificar las reacciones.');
  selected=['like','heart'].includes(result.my_reaction)?result.my_reaction:null;
  for(const c of controls){const n=result[c.kind+'_count'];c.count.textContent=formatter.format(n);c.button.setAttribute('aria-pressed',String(selected===c.kind));c.button.setAttribute('aria-label',c.label+', '+formatter.format(n)+(n===1?' reacción':' reacciones'));}
  ready=true;retry.hidden=true;
 }
 async function read(){return request('/rest/v1/rpc/fv_episode_reactions_get',{method:'POST',data:basePayload()});}
 async function load(){
  if(busy)return;
  busy=true;updateEnabled();
  try{render(await read());msg.textContent=storageWorks?'':'Permite el almacenamiento local para expresar tu reacción.';}
  catch{ready=false;retry.hidden=false;msg.textContent='No fue posible consultar las reacciones. Reintenta cuando tengas conexión.';}
  finally{busy=false;updateEnabled();}
 }
 async function vote(kind){
  if(busy||!ready||!storageWorks||Date.now()<cooldownUntil)return;
  // La primera visita no crea ni transmite un identificador si el usuario no reacciona.
  if(!identity)identity=reactionIdentity(true);
  if(!identity){storageWorks=false;updateEnabled();msg.textContent='Permite el almacenamiento local para expresar tu reacción.';return;}
  const desired=selected===kind?null:kind;
  busy=true;updateEnabled();msg.textContent='Guardando reacción…';
  try{
   // Se establece el valor deseado; un reintento idéntico nunca incrementa de nuevo.
   render(await request('/rest/v1/rpc/fv_episode_reactions_set',{method:'POST',data:{...basePayload(),p_reaction:desired}}));
   msg.textContent=desired?'Tu reacción se guardó.':'Tu reacción se retiró.';
  }catch{
   // Si la respuesta se perdió, consulta el valor real antes de ofrecer un nuevo cambio.
   try{render(await read());msg.textContent=selected===desired?'Tu reacción está guardada.':'No se modificó la reacción. Intenta nuevamente.';}
   catch{ready=false;retry.hidden=false;msg.textContent='No se pudo confirmar el cambio. Actualiza las reacciones antes de volver a intentar.';}
  }finally{
   busy=false;cooldownUntil=Date.now()+400;updateEnabled();setTimeout(updateEnabled,410);
  }
 }
 if(!configured){msg.textContent='Reacciones no disponibles por el momento.';return;}
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!busy)load();});
 load();
}
window.FVCommunity={comments,casting,announcements,admin,configured,reactions,episodeViewTotal};

})();
