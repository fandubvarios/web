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
   refresh.disabled=true;state.textContent='Consultando estadísticas…';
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
