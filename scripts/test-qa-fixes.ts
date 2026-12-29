import assert from 'node:assert/strict';
import { recordWalletChange } from '../lib/wallet-ledger';
import { verifyPassword, hashPassword } from '../lib/password';
import { calculateBaselineGoals } from '../lib/nutrition-baseline';
import { readFileSync } from 'node:fs';

async function run() {
  const posted: any[] = [];
  const tx: any = {
    user: { findUniqueOrThrow: async () => ({ passBalance: 0.1 + 0.2 }) },
    walletTransaction: { create: async ({ data }: any) => posted.push(data) },
  };
  const input = { type: 'REVERSAL' as const, userId: 'fixture', referenceId: 'refund' };
  for (const amount of [0, -1, NaN, Infinity]) {
    await assert.rejects(recordWalletChange(tx, { ...input, amount }), RangeError);
  }
  await recordWalletChange(tx, { ...input, amount: 0.1 });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].amount, -0.1);
  assert.equal(posted[0].balanceBefore, 0.4);
  assert.equal(posted[0].balanceAfter, 0.3);
  assert.equal(verifyPassword('sample', 'sample'), false);
  assert.equal(verifyPassword('sample', hashPassword('sample')), true);
  const baseline = (workoutFrequency: string) => calculateBaselineGoals({ workoutFrequency });
  assert.deepEqual(baseline('0-3 days/wk'), baseline('0-4 days/wk'));
  const welcome = readFileSync('mobile/app/welcome.tsx', 'utf8');
  const values = Array.from(welcome.matchAll(/macroPillVal}>(\d+)g/g), match => Number(match[1]));
  assert.equal(values.length, 3);
  assert.equal(values[0]*4 + values[1]*4 + values[2]*9, 1850);
  const catalog = JSON.parse(readFileSync('mobile/src/data/indianFoodCatalog.json', 'utf8'));
  assert.deepEqual(catalog, JSON.parse(readFileSync('lib/nutrition/indianFoodCatalog.json', 'utf8')));
  assert.equal(new Set(catalog.map((row: any) => row.id)).size, catalog.length);
  assert.ok(catalog.every((row: any) => row.caloriesPer100g <= 900 && row.fat <= 100));
  console.log('Wallet, passwords, baseline, welcome and catalog checks passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
