import { createHash } from 'node:crypto';
import {
  deriveAndroidIdentity,
  validateApkManifest,
} from '@fafrancisco/release';
import assert from 'node:assert/strict';
// Tag house-lab-v0.1.3. Fingerprint covers the Expo and React Native lock entries,
// independent of npm hoisting. It does not claim a new physical device observation.
const baseline = validateApkManifest({
  schema: 1,
  buildSha: '77eef3bf049a2abbea56ac99dda9a147b7abce75',
  apkSha256: '53cb94cfe14dbc3973e19022184a36cf26be7a1056623d7eff24f58c26a8c69d',
  applicationId: 'pt.fafrancisco.houseapp.lab',
  channel: 'lab',
  environment: 'preview',
  projectId: 'a7df1392-07ad-4e3f-a712-7070cd78f495',
  runtimeVersion: 'house-lab-013',
  appVersion: '0.1.3',
  certificateSha256:
    'c3937697fbff71db51451bfb7f17343d03174658389a995a10afafa22338a131',
  fingerprint:
    '318e18040848c16718831afe729e03e68456d78c280d4e55c67aee5c550108e0',
});
export function checkAndroid(config, lock) {
  const native = Object.entries(lock.packages)
    .filter(([k]) =>
      /\/(expo(-[^/]+)?|react-native(-[^/]+)?|@expo\/vector-icons)$/.test(k),
    )
    .map(([k, v]) => [k.split('node_modules/').pop(), v.version, v.integrity])
    .sort();
  const hash = createHash('sha256')
    .update(JSON.stringify(native))
    .digest('hex');
  const expected = {
    ...baseline,
    runtimeVersion: 'house-lab-014',
    appVersion: '0.1.4',
  };
  assert.equal(config.android.versionCode, 5);
  assert.ok(config.plugins.includes('./native/withDeviceKeys.js'));
  const current = deriveAndroidIdentity(config, { hash }, expected);
  for (const k of Object.keys(current))
    assert.equal(current[k], expected[k], 'Incompatible LAB ' + k);
  return current;
}
