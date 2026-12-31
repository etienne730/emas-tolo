// Faux service de notifications : vérifie la signature et déchiffre comme un téléphone
const PORT=+process.argv[2]||4005,c=require('crypto'),http=require('http');const tel=c.createECDH('prime256v1');tel.generateKeys();const auth=c.randomBytes(16),recus=[];let mort=false;
const hk=(s,i,info,n)=>Buffer.from(c.hkdfSync('sha256',i,s,info,n));
http.createServer((q,r)=>{r.setHeader('access-control-allow-origin','*');const b=[];q.on('data',d=>b.push(d)).on('end',()=>{
if(q.url==='/cles')return r.end(JSON.stringify({cle:tel.getPublicKey('base64url'),secret:auth.toString('base64url')}));if(q.url==='/recus'){r.end(JSON.stringify(recus));recus.length=0;return}if(q.url==='/mort'){mort=!mort;return r.end()}
if(mort){r.statusCode=410;return r.end()}
try{const m=/^vapid t=(.+?)\.(.+?)\.(.+?), k=(.+)$/.exec(q.headers.authorization),k=Buffer.from(m[4],'base64url'),pub=c.createPublicKey({key:{kty:'EC',crv:'P-256',x:k.subarray(1,33).toString('base64url'),y:k.subarray(33).toString('base64url')},format:'jwk'});
if(!c.verify('sha256',Buffer.from(m[1]+'.'+m[2]),{key:pub,dsaEncoding:'ieee-p1363'},Buffer.from(m[3],'base64url')))throw'signature';const cl=JSON.parse(Buffer.from(m[2],'base64url'));if(cl.aud!=='http://localhost:'+PORT||!cl.sub.startsWith('https://')||q.headers['content-encoding']!=='aes128gcm')throw'entetes';
const d=Buffer.concat(b),sel=d.subarray(0,16),as=d.subarray(21,86),ikm=hk(auth,tel.computeSecret(as),Buffer.concat([Buffer.from('WebPush: info\0'),tel.getPublicKey(),as]),32),x=c.createDecipheriv('aes-128-gcm',hk(sel,ikm,'Content-Encoding: aes128gcm\0',16),hk(sel,ikm,'Content-Encoding: nonce\0',12));
x.setAuthTag(d.subarray(-16));const t=Buffer.concat([x.update(d.subarray(86,-16)),x.final()]);if(t.at(-1)!==2)throw'fin';recus.push({a:q.url,...JSON.parse(t.subarray(0,-1))});r.statusCode=201;r.end()}catch(e){console.error('REFUS',e);r.statusCode=400;r.end()}})}).listen(PORT)
