const assert = require('node:assert/strict');
const { verifyReleaseSchema } = require('./check-release-schema');

async function run() {
  await assert.rejects(verifyReleaseSchema({ $queryRaw: async () => [] }), /Missing migration/);
  let calls = 0;
  await verifyReleaseSchema({ $queryRaw: async strings => {
    assert.match(strings.join(''), /^\s*SELECT/);
    calls++;
    return [{}];
  } });
  assert.equal(calls, 2);
  await assert.rejects(verifyReleaseSchema({
    $queryRaw: async strings => {
      if (strings[0].includes('WHERE FALSE')) throw new Error('Missing column');
      return [{}];
    },
  }), /Missing column/);
  console.log('Release schema guard tests passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
