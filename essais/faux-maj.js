// Fausse source de mises à jour : version suivante, saine ou abîmée selon le mode
const z=require('zlib'),o=JSON.parse(require('fs').readFileSync(__dirname+'/../maj.json')),g=s=>z.deflateRawSync(s).toString('base64'),un=n=>z.inflateRawSync(Buffer.from(o.fichiers[n],'base64')).toString();let mode='bon';
o.version++;o.nouveautes='Essai';o.fichiers['maj.php']=g(un('maj.php').replace(/VERSION = \d+/,'VERSION = '+o.version));o.fichiers['zz.txt']=g('x');
require('http').createServer((q,r)=>{if(q.url.startsWith('/mode/')){mode=q.url.slice(6);return r.end()}if(mode==='panne'){r.statusCode=503;return r.end()}const f={...o.fichiers};if(mode==='php')f['api.php']=g('<?php function (');if(mode==='nom')f['../x.php']=g('<?php');if(mode==='depart')f['depart.php']=g('<?php');
let s=JSON.stringify({...o,fichiers:f});if(mode==='coupe')s=s.slice(0,9000);r.end(s)}).listen(4007)
