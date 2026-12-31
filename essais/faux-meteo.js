// Faux MétéoSuisse : /_mode?retard (dernière heure absente) ou /_mode?panne ; compte les demandes
let mode='ok',n=0;const J=i=>new Date(Date.now()+i*864e5).toISOString().slice(0,10).replaceAll('-','');
const V={jp2000d0:[17,20,3,1,99,2],tre200px:[6.4,4.6,3.2,-1.2,2,2],tre200pn:[1.2,0.4,-2.6,-6.1,0,0],rka150p0:[4.2,11.6,0.3,0,0,0]};
require('http').createServer((q,r)=>{if(q.url.startsWith('/_mode')){mode=q.url.split('?')[1];n=0;return r.end()}if(q.url==='/_n')return r.end(String(n));n++;
if(mode==='panne'){r.statusCode=500;return r.end()}if(q.url.includes('meta_point'))return r.end(Buffer.from('point_id;x\r\n48;1;PUY;;Pully;Station;\r\n100300;2;;1003;Lausanne;Centre;\r\n109600;2;;1096;Cully;Centre;\r\n109602;2;;1096;Villette (Lavaux);Centre;\r\n126900;2;;1269;Bassins-Épalinges;Centre;\r\n','latin1'));
const m=/^\/(\d{8})-ch\/vnut12\.lssw\.(\d{10})00\.(\w+)\.csv$/.exec(q.url),h=new Date().toISOString().replace(/\D/g,'').slice(0,10);if(!m||!V[m[3]]||m[1]!==m[2].slice(0,8)||(mode==='retard'&&m[2]===h)){r.statusCode=404;return r.end()}
r.end(`point_id;point_type_id;Date;${m[3]}\n`+[1100300,100300,109602].map(p=>V[m[3]].map((v,i)=>`${p};2;${J(i)}0000;${p>1e6?77:v}`).join('\n')).join('\n')+'\n\n')}).listen(4011);
