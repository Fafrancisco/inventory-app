import assert from 'node:assert/strict';
const name = 'houseapp-isolated-lab',
  owner = 'fafrancisco';
const token = process.env.EXPO_TOKEN;
if (!token) throw Error('Missing Expo credentials');
delete process.env.EXPO_TOKEN;
async function api(query, variables = {}) {
  const res = await fetch('https://api.expo.dev/graphql', {
    method: 'POST',
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw Error('Expo HTTP ' + res.status);
  const { data, errors } = await res.json();
  if (errors)
    throw Error(
      'Expo API: ' +
        errors
          .map(
            (e) =>
              e.extensions?.errorCode ?? e.extensions?.code ?? 'query failed',
          )
          .join(','),
    );
  return data;
}
const account = (
  await api(
    'query {account {byName(accountName:"fafrancisco"){id name subscription{id planId name} apps(limit:50,offset:0,includeUnpublished:true){id fullName}}}}',
  )
).account.byName;
assert.equal(account.name, owner);
const plan = account.subscription?.planId;
console.log('Expo plan', plan);
if (!['price_free', 'free'].includes(plan)) throw Error('Requires Free plan');
const fullName = '@' + owner + '/' + name;
const existing = account.apps.find((x) => x.fullName === fullName);
if (existing?.id !== 'a7df1392-07ad-4e3f-a712-7070cd78f495')
  throw Error('Missing LAB project');
const project = existing;
if (process.argv[2] === 'plan') process.exit(0);
console.log('LAB project', project.id);
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const pkg = 'pt.fafrancisco.houseapp.lab';
const alias = 'houseapp-lab';
const dir = mkdtempSync(tmpdir() + '/lab-');
const store = dir + '/lab.jks';
async function credentials() {
  const app = (
    await api(
      'query($name:String!,$pkg:String!){app{byFullName(fullName:$name){id androidAppCredentials(filter:{applicationIdentifier:$pkg,legacyOnly:false}){id applicationIdentifier androidAppBuildCredentialsList{id name isDefault androidKeystore{keyAlias keystore keystorePassword keyPassword}}}}}}',
      { name: fullName, pkg },
    )
  ).app.byFullName;
  assert.equal(app.id, project.id);
  assert(app.androidAppCredentials.length <= 1);
  const cred = app.androidAppCredentials[0];
  if (cred) assert.equal(cred.applicationIdentifier, pkg);
  return cred;
}
try {
  const cred = await credentials();
  const key = cred?.androidAppBuildCredentialsList.find(
    (c) => c.name === alias && c.isDefault,
  )?.androidKeystore;
  if (key?.keyAlias !== alias) throw Error('Unexpected LAB alias');
  writeFileSync(store, Buffer.from(key.keystore, 'base64'), {
    mode: 0o600,
    flag: 'wx',
  });
  const env = {
    PATH: process.env.PATH,
    LAB_PASS: key.keystorePassword,
    LAB_KEY: key.keyPassword || key.keystorePassword,
  };
  const cert = execFileSync(
    'keytool',
    [
      '-exportcert',
      '-keystore',
      store,
      '-storepass:env',
      'LAB_PASS',
      '-alias',
      alias,
    ],
    { env },
  );
  const fingerprint = new X509Certificate(cert).fingerprint256
    .replaceAll(':', '')
    .toLowerCase();
  console.log('LAB certificate', fingerprint);
  if (
    fingerprint !==
    'c3937697fbff71db51451bfb7f17343d03174658389a995a10afafa22338a131'
  )
    throw Error('LAB signing certificate changed');
  execFileSync(
    process.argv[2],
    [
      'sign',
      '--ks',
      store,
      '--ks-key-alias',
      alias,
      '--ks-pass',
      'env:LAB_PASS',
      '--key-pass',
      'env:LAB_KEY',
      '--out',
      process.argv[3],
      'app-release.apk',
    ],
    { env, stdio: 'inherit' },
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
