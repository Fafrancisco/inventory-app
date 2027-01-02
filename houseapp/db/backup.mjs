import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

// Caller provides an independent 32-byte key. Never persist it in this archive.
const version = Buffer.from('houseapp-pglite-v1');
export async function backup(db, key) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(version);
  const dump = await db.dumpDataDir('gzip');
  const encrypted = cipher.update(Buffer.from(await dump.arrayBuffer()));
  return Buffer.concat([
    version,
    nonce,
    encrypted,
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
export async function restore(archive, key) {
  const off = version.length;
  if (!archive.subarray(0, off).equals(version))
    throw Error('Unsupported backup');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    archive.subarray(off, off + 12),
  );
  decipher.setAAD(version);
  decipher.setAuthTag(archive.subarray(-16));
  const data = Buffer.concat([
    decipher.update(archive.subarray(off + 12, -16)),
    decipher.final(),
  ]);
  const restored = new PGlite({ loadDataDir: new Blob([data]) });
  try {
    await restored.exec(
      'update house_lab.modules set finance=false; update house_lab.devices set revoked_at=now() where revoked_at is null;',
    );
    return restored;
  } catch (e) {
    await restored.close();
    throw e;
  }
}
