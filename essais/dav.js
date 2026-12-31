const http=require('http');const files={},dirs=new Set(['/Private']);let panne=false;
http.createServer((q,r)=>{let b=[];q.on('data',d=>b.push(d)).on('end',()=>{const p=decodeURIComponent(q.url);
if(p==='/_etat'){return r.end(JSON.stringify({files:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,v.length])),csv:files['/Private/Tickets famille/Liste des tickets.csv']?.toString()}))}
if(p==='/_panne'){panne=!panne;return r.end()}
if(q.headers.authorization!=='Basic '+Buffer.from('a@b.ch:bon').toString('base64')){r.statusCode=401;return r.end()}
if(panne){r.statusCode=503;return r.end()}
if(q.method==='PROPFIND'){r.statusCode=207;return r.end('<d:response><d:href>/</d:href><d:collection/></d:response><d:response><d:href>/Private/</d:href><d:collection/></d:response>')}
if(q.method==='MKCOL'){r.statusCode=dirs.has(p)?405:201;dirs.add(p);return r.end()}
if(q.method==='PUT'){const d=p.slice(0,p.lastIndexOf('/'));if(!dirs.has(d)){r.statusCode=409;return r.end()}files[p]=Buffer.concat(b);r.statusCode=201;return r.end()}
if(q.method==='DELETE'){delete files[p];r.statusCode=204;return r.end()}r.end()})}).listen(4001)
