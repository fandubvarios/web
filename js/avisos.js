'use strict';
function iniciarAvisos(){
 const app=document.getElementById('app');
 if(!app)return;
 try {
  if(typeof window.FVCommunity?.announcements==='function')window.FVCommunity.announcements(app);
  else app.textContent='No se pudo cargar el historial. Cierra y vuelve a abrir Avisos.';
 } catch(e) {app.textContent='No se pudo cargar el historial de avisos. Intenta nuevamente.';}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',iniciarAvisos,{once:true});
else iniciarAvisos();
