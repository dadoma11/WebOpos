/* Ayudas de cliente para llaves de acceso (WebAuthn): Windows Hello, huella/PIN del móvil, llaves USB */
(function(){
var SEC=window.SEC={
 b64u:function(b){var s='',u=new Uint8Array(b);for(var i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')},
 unb64u:function(s){s=String(s).replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u.buffer},
 supported:function(){return !!(window.PublicKeyCredential&&navigator.credentials&&window.isSecureContext)},
 get:function(w){var pk={challenge:SEC.unb64u(w.challenge),rpId:w.rpId,timeout:w.timeout,userVerification:w.userVerification,allowCredentials:(w.allowCredentials||[]).map(function(c){return{type:c.type,id:SEC.unb64u(c.id)}})};
  return navigator.credentials.get({publicKey:pk}).then(function(c){var r=c.response;return{id:c.id,response:{clientDataJSON:SEC.b64u(r.clientDataJSON),authenticatorData:SEC.b64u(r.authenticatorData),signature:SEC.b64u(r.signature)}}})},
 create:function(o){var pk=Object.assign({},o,{challenge:SEC.unb64u(o.challenge),user:Object.assign({},o.user,{id:SEC.unb64u(o.user.id)}),excludeCredentials:(o.excludeCredentials||[]).map(function(c){return{type:c.type,id:SEC.unb64u(c.id)}})});
  return navigator.credentials.create({publicKey:pk}).then(function(c){var r=c.response;return{id:c.id,response:{clientDataJSON:SEC.b64u(r.clientDataJSON),attestationObject:SEC.b64u(r.attestationObject)}}})},
 err:function(e){var n=e&&e.name;if(n==='NotAllowedError')return 'Se canceló o caducó la verificación del dispositivo.';if(n==='InvalidStateError')return 'Esta llave ya está registrada en tu cuenta.';if(n==='SecurityError')return 'El navegador no permite llaves de acceso en esta dirección.';return (e&&e.message)||'No se pudo usar la llave de acceso'},
 /* muestra y permite copiar/descargar códigos de recuperación */
 codesHtml:function(codes){return '<div class="rcgrid">'+codes.map(function(c){return '<code>'+c+'</code>'}).join('')+'</div>'},
 download:function(codes,user){var t='WebOpos TAI — códigos de recuperación de "'+user+'"\nCada código sirve UNA vez para cambiar tu contraseña o entrar si pierdes tu 2º factor.\nGuárdalos en un lugar seguro (no en esta web).\n\n'+codes.join('\n')+'\n',a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/plain'}));a.download='webopos_codigos_recuperacion_'+user+'.txt';a.click()}
};
})();
