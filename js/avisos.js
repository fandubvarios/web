'use strict';
document.addEventListener('DOMContentLoaded',()=>{
 const app=document.getElementById('app');
 if(window.FVCommunity)window.FVCommunity.announcements(app);
 else app.textContent='No se pudo cargar el módulo de avisos.';
});
