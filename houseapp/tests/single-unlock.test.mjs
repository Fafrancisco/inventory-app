import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { screenGate, lifetime } from '../src/security.ts';

test('returning to Finance reuses app access and the wallet locks the whole app', async () => {
  let focused = true,
    prompts = 0,
    time = 1,
    captures = 0;
  const gate = screenGate(() => time);
  await gate.unlock(async () => {
    prompts++;
    return true;
  });
  const listeners = new Map();
  const element = (type, props) =>
    typeof type === 'function' ? type(props) : props;
  const modules = {
    react: { useState: (v) => [v, () => {}], useEffect: (fn) => fn() },
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': {
      View: 'View',
      AppState: { addEventListener: (event, fn) => listeners.set(event, fn) },
    },
    'expo-router': { useIsFocused: () => focused },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-screen-capture': { usePreventScreenCapture: () => captures++ },
    '../access': { useAppLock: () => gate.lock },
    '../money/Wallet': { Wallet: 'Wallet' },
    '../inventory/theme': { s: {} },
  };
  const exports = {};
  const code = ts.transpileModule(
    readFileSync(new URL('../src/app/finance.tsx', import.meta.url), 'utf8'),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  runInNewContext(code, {
    exports,
    require: (name) => {
      assert.ok(Object.hasOwn(modules, name), 'Unexpected dependency ' + name);
      return modules[name];
    },
  });
  const finance = exports.default;
  assert.equal(finance().children.children.lock, gate.lock);
  focused = false;
  assert.equal(finance(), null);
  time += lifetime - 1;
  gate.touch();
  focused = true;
  const wallet = finance().children.children;
  listeners.get('blur')();
  listeners.get('focus')();
  time += 2;
  assert.ok(gate.allowed());
  assert.equal(captures, 2);
  assert.equal(prompts, 1);
  wallet.lock();
  assert.equal(gate.allowed(), false);
});
test('app background invalidates the house and requires a fresh unlock', async () => {
  const state = [],
    refs = [],
    timers = new Map();
  let i,
    j,
    setup,
    background,
    verified = 0,
    closed = 0;
  const element = (type, props) => ({ type, ...props });
  const modules = {
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    react: {
      createContext: () => ({ Provider: 'Access' }),
      useRef: (value) => (refs[j++] ??= { current: value }),
      useState: (value) => {
        const index = i++;
        state[index] ??= value;
        return [state[index], (v) => (state[index] = v)];
      },
      useEffect: (fn) => {
        setup = fn;
      },
    },
    'react-native': {
      AppState: {
        currentState: 'active',
        addEventListener: (event, fn) => {
          background = fn;
          return { remove() {} };
        },
      },
    },
    '@fafrancisco/core': await import('@fafrancisco/core'),
    './security': { screenGate },
    './device': {
      verifyDevice: async () => {
        verified++;
        return true;
      },
    },
    './google': {
      hasSession: async () => true,
      openHouse: async () => ({ uid: 'test' }),
      closeHouse: () => closed++,
    },
    './profile': { selectProfile() {} },
    './sync': { engine: () => async () => {} },
    './inventory/theme': { s: {} },
    './inventory/ui': { Button: 'Button' },
  };
  const exports = {};
  const code = ts.transpileModule(
    readFileSync(new URL('../src/access.tsx', import.meta.url), 'utf8'),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  runInNewContext(code, {
    exports,
    require: (name) => modules[name] ?? {},
    setInterval: (fn, delay) => timers.set(delay, fn),
    clearInterval: () => {},
  });
  const render = () => {
    i = j = 0;
    return exports.Profiles({ children: 'tabs' });
  };
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  function findButton(v) {
    if (v?.label === 'Desbloquear') return v;
    return [v?.children]
      .flat()
      .filter(Boolean)
      .map((child) => (typeof child === 'object' ? findButton(child) : null))
      .find(Boolean);
  }
  render();
  const clean = setup();
  await flush();
  findButton(render()).onPress();
  await flush();
  assert.equal(render().type, 'Access');
  background('background');
  assert.equal(closed, 1);
  background('active');
  assert.equal(verified, 1);
  findButton(render()).onPress();
  await flush();
  assert.equal(render().type, 'Access');
  assert.equal(verified, 2);
  clean();
});
