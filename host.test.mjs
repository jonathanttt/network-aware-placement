import test from 'node:test';
import assert from 'node:assert/strict';
import { hostCapacity, connectHostInput } from './host.mjs';

const input = {schema:'compute-lab.host.v1', capturedAt:'2026-01-01T00:00:00.000Z',
  ready:true, issue:null, freeMiB:13000, totalMiB:16000};
test('a single capacity snapshot keeps 2 GiB headroom and rounds down', () => {
  assert.equal(hostCapacity(input).usableGiB, 10);
  assert.equal(hostCapacity({...input, freeMiB:512}).usableGiB, 0);
});
test('reported driver errors, absent evidence or impossible capacity never grant a budget', () => {
  for (const change of [{issue:'WINDOWS_CODE_43'}, {freeMiB:null}, {freeMiB:16001},
    {schema:'wrong'}, {ready:false}, {issue:undefined}, {capturedAt:'bad'}]) {
    const r = hostCapacity({...input, ...change});
    assert.equal(r.ok, false);
    assert.equal(r.usableGiB, 0);
  }
});
test('clearing an in-flight file read cannot resurrect a stale budget', async () => {
  let resolve, last;
  const file = {size:120, text:() => new Promise(done=>{resolve=done})};
  const field = {files:[file]}, clear = {};
  connectHostInput(field, clear, value => { last = value; });
  const pending = field.onchange();
  assert.equal(last.ok, false);
  clear.onclick();
  resolve(JSON.stringify(input));
  await pending;
  assert.equal(last, null);
});
