'use strict';
(() => {
 const el=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
 const fmt=n=>Number.isInteger(n)&&n>=0?n.toLocaleString('es-GT'):'—';
 const date=t=>t&&Number.isFinite(Date.parse(t))?new Date(t).toLocaleString('es-GT'):'—';
 const status=(text='')=>{const e=el('p',text,'community-status');e.setAttribute('role','status');return e;};
 function create(staffReq){
  const panel=el('section','','community fv-stats-panel'), overview=el('div','','fv-stats-grid'), histories=el('div'), state=status(), analyticsState=status();
  const refresh=el('button','Actualizar estadísticas','button secondary');refresh.type='button';
  const link=el('a','Consultar informes de Firebase ↗','button secondary'); link.href='https://console.firebase.google.com/';link.target='_blank';link.rel='noopener noreferrer';
  panel.append(el('h2','Estadísticas de la aplicación','section-title'),el('p','Cobertura parcial: solo instalaciones que aceptaron estadísticas desde la versión 0.1.5. Las versiones anteriores y quienes no aceptaron pueden seguir recibiendo avisos, pero no se contabilizan aquí.','muted'),overview,state,refresh,
   el('h3','Alcance por aviso'),el('p','La estimación indica los dispositivos registrados con permiso y suscripción confirmados durante los últimos 30 días, al crear el aviso. Los datos de Analytics son eventos registrados hasta ayer; no equivalen a dispositivos únicos y pueden tardar 24–48 horas.','muted'),analyticsState,link,histories);
  const syncGrid=el('div','','fv-sync-grid'),syncState=status();
  const connect=el('button','Vincular sincronizador','button secondary');connect.type='button';
  const syncRefresh=el('button','Consultar estado','button secondary');syncRefresh.type='button';
  const codeWrap=el('div','','fv-sync-code');codeWrap.hidden=true;
  const code=el('input');code.type='password';code.readOnly=true;code.setAttribute('aria-label','Código de vinculación');
  const copy=el('button','Copiar código','button secondary');copy.type='button';
  const close=el('button','Cerrar','button secondary');close.type='button';
  codeWrap.append(el('p','Pegá este código únicamente en la extensión de Opera. No lo compartas.','muted'),code,copy,close);
  panel.append(el('h3','Sincronización de visualizaciones'),el('p','Lectura automática a medianoche de Guatemala.','muted'),syncGrid,syncState,syncRefresh,connect,codeWrap);
  const names={sendvid:'Sendvid',rumble:'Rumble',ok:'OK.ru'},labels={ok:'Correcto',partial:'Parcial',error:'Error',pending:'Pendiente'};
  function showSync(data){
   syncGrid.replaceChildren();
   for(const provider of Object.keys(names)){
    const r=data.find(x=>x.provider===provider)||{state:'pending'};
    const item=el('article','','fv-sync-indicator');
    const badge=el('span',labels[r.state]||'Pendiente','fv-sync-badge fv-sync-'+(Object.hasOwn(labels,r.state)?r.state:'pending'));
    item.append(el('h4',names[provider]),badge,el('p','Última consulta: '+date(r.last_attempt),'muted'),el('p','Última correcta: '+date(r.last_success),'muted'));
    if(r.state!=='ok'&&r.note)item.append(el('p',r.note,'muted'));
    syncGrid.append(item);
   }
  }
  async function syncLoad(){
   syncRefresh.disabled=true;syncState.textContent='Consultando…';
   try{const result=await staffReq('/rest/v1/rpc/fv_admin_video_sync_status',{method:'POST',data:{}});if(!Array.isArray(result))throw Error('Respuesta inválida');showSync(result);syncState.textContent='';}
   catch{showSync([]);syncState.textContent='Estado no disponible. Comprobá que la migración 10 esté instalada.';}
   finally{syncRefresh.disabled=false;}
  }
  syncRefresh.addEventListener('click',syncLoad);
  connect.addEventListener('click',async()=>{
   if(!confirm('Generar un nuevo código de vinculación invalida cualquier código anterior. ¿Continuar?'))return;
   connect.disabled=true;
   try{const token=await staffReq('/rest/v1/rpc/fv_admin_video_sync_pair',{method:'POST',data:{}});if(typeof token!=='string'||! /^[a-f0-9]{64}$/.test(token))throw Error('Código inválido');code.value=token;codeWrap.hidden=false;syncState.textContent='Código generado.';}
   catch{syncState.textContent='No se pudo generar el código. Verificá tu sesión.';}
   finally{connect.disabled=false;}
  });
  copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(code.value);syncState.textContent='Código copiado.';}catch{code.type='text';code.select();syncState.textContent='Copiá el código seleccionado.';}});
  close.addEventListener('click',()=>{code.value='';code.type='password';codeWrap.hidden=true;});
  function card(title,n,description){const e=el('article','','fv-stats-card');e.append(el('h4',title),el('strong',fmt(n)),el('p',description,'muted'));return e;}
  function metrics(data,analytics){
   overview.replaceChildren(
    card('Instalaciones vigentes estimadas',data.recent,'Informaron durante los últimos 30 días.'),
    card('Avisos habilitados',data.enabled,'Permiso y suscripción confirmados en el último informe.'),
    card('Estado no confirmado',data.stale,'Sin informes en 30 días; no implica desinstalación.'),
    card('Registros acumulados',data.registered,'Instalaciones registradas, incluidas las no confirmadas.'),
    card('Desinstalaciones registradas',analytics.uninstalls,'Analytics: últimos 30 días. — = no disponible.')
   );
   state.textContent='Consulta: '+date(data.as_of)+' · Último dispositivo registrado: '+date(data.latest);
   analyticsState.textContent=analytics.note||'Analytics no disponible. — = sin datos confirmados.';
   histories.replaceChildren();
   if(!Array.isArray(data.notices)||!data.notices.length){histories.append(el('p','Todavía no hay avisos registrados.','muted'));return;}
   for(const n of data.notices){
    const item=el('article','','casting-card'), label='fv_'+String(n.id).replace(/-/g,'').toLowerCase(), counts=analytics.notices?.[label]||{};
    const stat=el('div','','fv-stats-grid fv-stats-grid-small');
    const received=Number.isInteger(counts.notification_receive)?counts.notification_receive:null, foreground=Number.isInteger(counts.notification_foreground)?counts.notification_foreground:null;
    item.append(el('h4',n.title),el('p',date(n.sent_at||n.created_at)+' · '+({sent:'Aceptado por Firebase',failed:'No enviado',pending:'Pendiente',uncertain:'Sin confirmación'}[n.status]||n.status),'muted'),stat);
    stat.append(card('Alcance estimado',n.estimated_devices,n.measured_at?'Registrados 0.1.5+ al crear el aviso; no garantiza entrega.':'Aviso anterior a la medición.'));
    stat.append(card('Recepciones en segundo plano',received,'Eventos de Analytics.'));
    stat.append(card('Recepciones en primer plano',foreground,'Eventos de Analytics.'));
    stat.append(card('Notificaciones mostradas',counts.notification_impression,'Eventos registrados, si disponibles.'));
    const opened=[counts.notification_open,counts.fv_notice_open].filter(Number.isInteger);
    stat.append(card('Notificaciones abiertas',opened.length?opened.reduce((a,b)=>a+b,0):null,'Toques registrados desde la notificación.'));
    histories.append(item);
   }
  }
  async function load(){
   refresh.disabled=true;state.textContent='Consultando estadísticas…';syncLoad();
   try{
    const data=await staffReq('/rest/v1/rpc/fv_admin_app_stats',{method:'POST',data:{}});
    if(!data||typeof data!=='object'||!Array.isArray(data.notices))throw Error('Respuesta inválida');
    let analytics={uninstalls:null,notices:{},note:'Los datos de Analytics todavía no están conectados.'};
    metrics(data,analytics);
    try{const result=await staffReq('/functions/v1/fv-analytics-report',{method:'POST',data:{}});if(result&&typeof result==='object')analytics={...analytics,...result};}catch{}
    metrics(data,analytics);
   } catch(e){overview.replaceChildren();histories.replaceChildren();analyticsState.textContent='';state.textContent='No se pudo consultar. Verifica la sesión administrativa y la migración de estadísticas. '+(e.message||'');}
   finally{refresh.disabled=false;}
  }
  refresh.addEventListener('click',load);return {panel,load};
 }
 window.FVAdminStats={create};
})();
