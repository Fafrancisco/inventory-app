import assert from 'node:assert/strict';
const name='houseapp-isolated-lab', owner='fafrancisco';
const token=process.env.EXPO_TOKEN;
if(!token) throw Error('Missing Expo credentials');
delete process.env.EXPO_TOKEN;
async function api(query,variables={}){
 const res=await fetch('https://api.expo.dev/graphql',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({query,variables})});
 if(!res.ok) throw Error('Expo HTTP '+res.status);
 const {data,errors}=await res.json();
 if(errors) throw Error('Expo API: '+errors.map(e=>e.extensions?.errorCode??e.extensions?.code??'query failed').join(','));
 return data;
}
const account=(await api('query {account {byName(accountName:"fafrancisco"){id name subscription{id planId name} apps(limit:50,offset:0,includeUnpublished:true){id fullName}}}}')).account.byName;
assert.equal(account.name,owner);
const plan=account.subscription?.planId??'free';
console.log('Expo plan',plan);
if(!/^free($|[-_])/i.test(plan))throw Error('Requires Free plan');
const fullName='@'+owner+'/'+name;
const existing=account.apps.find(x=>x.fullName===fullName);
if(!existing && account.apps.length===50)throw Error('Account list incomplete');
const project=existing??(await api('mutation($input:AppInput!){app{createApp(appInput:$input){id}}}',{input:{accountId:account.id,projectName:name,appInfo:{displayName:'A Minha Casa LAB'}}})).app.createApp;
console.log('LAB project',project.id);
