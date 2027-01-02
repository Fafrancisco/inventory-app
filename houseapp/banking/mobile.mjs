import { validOrigin } from './ais.ts';

// Never receive a PEM, a pairing credential or an activation request via this page.
export function instructions(origin, headers) {
  try {
    validOrigin(origin);
  } catch {
    return new Response(null, {status:404,headers});
  }
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html>
<html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>A Minha Casa · LAB</title>
<style nonce="${nonce}">
body{font:17px/1.5 system-ui;color:#183831;background:#f4faf8;margin:auto;padding:20px;max-width:36rem}
h1{font-size:26px;margin:6px 0}h2{font-size:19px;margin:22px 0 6px}p{margin:8px 0}
input,button{box-sizing:border-box;font:inherit;border:1px solid #bad6d3;border-radius:12px;padding:12px;width:100%;margin:4px 0}
input{font:15px monospace}button{background:#006b58;color:white;font-weight:600}
</style>
<body><strong>A MINHA CASA · LAB</strong><h1>Configurar o conector</h1>
<p>Instalação concluída. A ligação bancária requer configuração. Usa apenas a tua conta Workers Free e uma aplicação pessoal restrita a AIS.</p>
<h2>1. Enable Banking</h2>
<p>Regista este endereço de retorno na tua aplicação pessoal. Se te pedirem um plano pago ou acesso a pagamentos, para aqui.</p>
<input aria-label="Retorno" readonly value="${origin}/callback"><button>Copiar retorno</button>
<h2>2. Finanças → Bancos</h2>
<p>Introduz o endereço abaixo no LAB e gera a identificação do dispositivo.</p>
<input aria-label="ORIGIN" readonly value="${origin}"><button>Copiar ORIGIN</button>
<h2>3. Cloudflare → Settings → Variables and Secrets</h2>
<p>Guarda seis valores do tipo Secret no teu Worker. Nunca coloques segredos no GitHub ou no chat.</p>
<ul><li>ORIGIN — endereço do passo 2</li><li>PAIR_HASH — identificação gerada pelo LAB</li>
<li>APP_ID — identificador da aplicação Enable Banking</li>
<li>PRIVATE_KEY — conteúdo completo do PEM da aplicação, incluindo as linhas de início e fim</li>
<li>MODE — PERSONAL_FREE_AIS</li><li>DATA_KEY — chave aleatória gerada neste navegador pelo botão abaixo</li></ul>
<p>Gera a chave uma única vez. Não substituas uma chave em uso. A página não a guarda. Não partilhes capturas com segredos.</p>
<button id="generate">Gerar e copiar DATA_KEY</button><p role="status"></p>
<h2>4. Validar no LAB</h2><p>Guarda os segredos, publica e toca em Validar conector gratuito na app. Autoriza cada banco separadamente.</p>
<script nonce="${nonce}">
let key;
for(const button of document.querySelectorAll('button')){
 button.onclick=async()=>{
  const gen=button.id==='generate';
  if(gen && !key) key=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
  const status=document.querySelector('[role=status]');
  try{
   await navigator.clipboard.writeText(gen?key:button.previousElementSibling.value);
   status.textContent=gen?'DATA_KEY copiada. Cola-a como Secret e limpa a área de transferência.':'Endereço copiado.';
   button.textContent=gen?'Copiar a mesma DATA_KEY':'Copiado';
  }catch{button.textContent='Permite copiar e tenta novamente';}
 };
}
</script></body></html>`, {headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'`,'X-Robots-Tag':'noindex, nofollow'}});
}
