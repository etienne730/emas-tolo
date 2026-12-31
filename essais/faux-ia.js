// Fausse IA pour les essais : vérifie la demande, puis répond selon le mode choisi par /_mode?x
let mode='ok',dernier=null,n=0;const http=require('http');
http.createServer((q,r)=>{let c='';q.on('data',d=>c+=d).on('end',()=>{const rep=(s,o)=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(o))};
if(q.url.startsWith('/_mode')){mode=q.url.split('?')[1];n=0;return rep(200,{})}if(q.url==='/_dernier')return rep(200,{dernier,n});
if(q.headers['x-api-key']!=='sk-ant-bonne-cle-pour-les-essais-1234')return rep(401,{error:{message:'invalid x-api-key'}});
if(q.headers['anthropic-version']!=='2026-10-21')return rep(400,{error:{message:'version'}});if(q.method==='GET')return rep(200,{id:'claude-opus-5-6'});
n++;const o=JSON.parse(c);dernier={...o,messages:o.messages.map(m=>({...m,content:m.content.map(x=>x.source?{type:x.type,media_type:x.source.media_type,taille:x.source.data.length}:x)}))};
const dit=t=>rep(200,{stop_reason:'end_turn',content:[{type:'thinking',thinking:''},{type:'text',text:JSON.stringify(t)}]}),t={magasin:'Migros',date:'2026-12-28',total:87.35,devise:'CHF',categorie:'Nourriture',objet:'Courses'};
if(mode==='credit')return rep(400,{error:{message:'Your credit balance is too low'}});if(mode==='surcharge')return rep(529,{error:{message:'overloaded'}});if(mode==='refus')return rep(200,{stop_reason:'refusal',content:[]});
if(mode==='schema'&&n===1)return rep(200,{stop_reason:'schema_enforcement_failed',content:[]});if(mode==='vide')return dit({magasin:null,date:'2031-02-31',total:null,devise:null,categorie:'Autre',objet:null});
if(mode==='euro')return dit({...t,devise:'EUR',total:42.1});if(mode==='achat')return dit({...t,magasin:'Fust',total:899,categorie:'Électroménager',objet:'Machine à laver'});if(mode==='lent')return setTimeout(()=>dit(t),1200);dit(t)})}).listen(4009);
