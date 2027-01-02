import test from 'node:test';
import assert from 'node:assert/strict';
import { screenGate, lifetime } from '../src/security.ts';

test('closed by default, OS errors and cancellations fail closed', async () => {
  const g = screenGate(Date.now);
  assert(!g.allowed());
  assert(!(await g.unlock(async () => false)));
  assert(
    !(await g.unlock(async () => {
      throw Error();
    })),
  );
  assert(!g.allowed());
});
test('idle timeout, renewal, clock regression and hard lock', async () => {
  let t = 1000;
  const g = screenGate(() => t);
  await g.unlock(async () => true);
  t += lifetime - 1;
  g.touch();
  t++;
  assert(g.allowed());
  t += lifetime;
  g.touch();
  assert(!g.allowed());
  await g.unlock(async () => true);
  t--;
  assert(!g.allowed());
  await g.unlock(async () => true);
  g.lock();
  assert(!g.allowed());
});
test('screen exit or newer attempt cancels pending prompt', async () => {
  const g = screenGate(Date.now);
  let resolve;
  const request = () => g.unlock(() => new Promise((r) => (resolve = r)));
  const pending = request();
  assert(!g.allowed());
  g.lock();
  resolve(true);
  assert(!(await pending));
  const old = request();
  await g.unlock(async () => false);
  resolve(true);
  assert(!(await old));
  assert(!g.allowed());
});
test('timer polling does not cancel an active challenge', async () => {
  const g = screenGate(Date.now);
  const pending = g.unlock(async () => true);
  assert(!g.allowed());
  assert(await pending);
});
