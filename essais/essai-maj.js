// Bouton de mise à jour : node essai-maj.js MOT_DE_PASSE (site sur 4040, fausse source sur 4007)
const {chromium}=require('playwright'),A=require('assert'),fs=require('fs');const U='http://localhost:4040/',MDP=process.argv[2],W=process.argv[3],ok=m=>console.log('OK',m),mode=x=>fetch('http://localhost:4007/mode/'+x);
(async()=>{const b=await chromium.launch(),c=await b.newContext({viewport:{width:390,height:844}}),p=await c.newPage(),err=[];p.on('pageerror',e=>err.push(e.message));
const J=(m,r,o)=>p.evaluate(async([m,r,o])=>{const x=await fetch('api.php?r='+r,{method:m==='GET'?'GET':'POST',headers:{'X-Methode':m},body:o&&JSON.stringify(o)});return{s:x.status,o:await x.json()}},[m,r,o]);
await p.goto(U);await p.fill('#prenom','Alex');await p.fill('#mdp',MDP);await p.click('.btn');await p.waitForSelector('#haut:not([hidden])');await J('PUT','personnes',{personnes:[{nom:'Alex'}]});
A.equal((await J('POST','maj',{mdp:'x'})).s,403);A.equal((await J('PUT','maj',{mdp:MDP})).s,400);
await p.goto(U+'#/reglages');await p.waitForSelector('#vm');await p.fill('#vm','secret-des-maj');await p.click('#fv .btn');await p.waitForFunction(()=>document.querySelector('#fv .btn')?.textContent==='Mettre à jour');A.equal((await J('PUT','maj',{mdp:'un-autre-mot'})).s,403);ok('mot de passe choisi une seule fois');
await p.locator('#maj').scrollIntoViewIfNeeded();await p.screenshot({path:'maj.png'});
await p.fill('#vm','faux');await p.click('#fv .btn');await p.waitForFunction(()=>document.querySelector('#fv .erreur').textContent.includes('incorrect'));ok('mauvais mot de passe refusé');
const etat=()=>fs.readdirSync(W).filter(n=>n!=='depart.php').map(n=>n+fs.readFileSync(W+'/'+n,'base64')).join();const avant=etat();
for(const x of['php','coupe','nom','panne','depart']){await mode(x);A.equal((await J('POST','maj',{mdp:'secret-des-maj'})).s,502,x);A.equal(etat(),avant,x)}ok('mises à jour abîmées : rien ne change');
await mode('bon');fs.mkdirSync(W+'/zz.txt');A.equal((await J('POST','maj',{mdp:'secret-des-maj'})).s,500);fs.rmdirSync(W+'/zz.txt');A.equal(etat(),avant);ok('écriture impossible : ancienne version remise');
const h=fs.readFileSync(W+'/.htaccess','utf8');await p.fill('#vm','secret-des-maj');await p.click('#fv .btn');await p.waitForFunction(()=>document.querySelector('#maj')?.textContent.includes('est à jour'),null,{timeout:15000});A((await p.textContent('#maj')).includes('Version '+(1+JSON.parse(fs.readFileSync(__dirname+'/../maj.json')).version)));
A.equal(fs.readFileSync(W+'/.htaccess','utf8'),h);A(h.startsWith('# hebergeur'));A(fs.existsSync(W+'/depart.php'));A(!fs.readdirSync(W).some(n=>n.endsWith('.neuf')));A.equal((await J('GET','personnes')).o.length,1);ok('mise à jour faite depuis le bouton, données et réglages gardés');
A.equal((await J('POST','maj',{mdp:'secret-des-maj'})).o.faite,false);for(let i=0;i<10;i++)await J('POST','maj',{mdp:'non'});A.equal((await J('POST','maj',{mdp:'secret-des-maj'})).s,429);ok('blocage après trop d\'essais');
A.equal((await fetch(U+'api.php?r=maj',{method:'POST',headers:{'X-Methode':'POST'},body:'{}'})).status,401);ok('connexion obligatoire');
console.log('erreurs page :',err);await b.close()})().catch(e=>{console.error('ECHEC',e);process.exit(1)})
