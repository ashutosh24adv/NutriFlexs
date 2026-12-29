// Exercise real store and network logic with native dependencies stubbed in this process.
const assert = require('node:assert/strict');
const Module = require('node:module');
process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({module: 'commonjs', moduleResolution: 'node'});
require('ts-node/register/transpile-only');
const load = Module._load;
const mocks = {
  'react-native': { Platform: { OS: 'android' } },
  'expo-secure-store': {},
  '../store/useAuthStore': { useAuthStore: { getState: () => ({ token: 'qa-token' }) } },
  react: { useState: state => [state, () => {}], useEffect: () => {} },
  '../services/offlineMealDb': {},
  '../services/mealSyncService': { registerMealSyncCallbacks: () => {} },
};
global.__DEV__ = false;
Module._load = function(request, ...args) {
  return Object.hasOwn(mocks, request) ? mocks[request] : load.call(this, request, ...args);
};
const { apiRequest } = require('../mobile/src/services/apiClient');
const { diaryActions, useDiaryStore } = require('../mobile/src/store/diaryStore');
Module._load = load;

async function run() {
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    return Response.json({ success: true });
  };
  await assert.rejects(apiRequest('https://outside.invalid/'), /Untrusted API origin/);
  await assert.rejects(apiRequest('https://outside.invalid/', {
    headers: { authorization: 'Bearer explicit' },
  }), /Untrusted API origin/);
  assert.equal(calls.length, 0);
  await apiRequest('/api/mobile/auth/me');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer qa-token');

  const score = () => useDiaryStore().calculateNutritionScore(2000, 100);
  assert.equal(score(), null);
  diaryActions.addMeal({title: 'Fixture', calories: 2000, macros: {protein: 100, carbs: 250, fat: 67}});
  assert.equal(score(), 100);
  diaryActions.addMeal({title: 'Fixture', calories: 2000, macros: {protein: 100, carbs: 250, fat: 67}});
  assert.equal(score(), 0);
  assert.equal(useDiaryStore().get7DayHistory().at(-1).isToday, true);
  diaryActions.clearInMemory();
  assert.equal(useDiaryStore().todayCalories, 0);
  assert.equal(score(), null);

  // Smart Meal Note pluralization & regression assertions
  const catalog = require('../mobile/src/data/indianFoodCatalog.json');
  const { parseMealNote } = require('../mobile/src/services/meal-v2/mealNoteParser');
  const note = parseMealNote('2 rotis, 1 katori dal makhani, thoda rice', {}, catalog);
  assert.equal(note.items.length, 3);
  assert.equal(note.items[0].status, 'verified');
  assert.equal(note.items[0].unit, 'piece');
  assert.ok(note.items[0].catalogItem?.id);
  assert.equal(note.items[1].status, 'needs_size');
  assert.ok(note.items[1].catalogItem?.id);
  assert.equal(note.items[2].status, 'needs_disambiguation');
  assert.ok(note.items[2].disambiguationOptions.length > 0);

  const eggs = parseMealNote('3 boiled eggs', {}, catalog);
  assert.equal(eggs.items[0].status, 'verified');
  assert.equal(eggs.items[0].unit, 'piece');

  const chapatis = parseMealNote('2 chapatis', {}, catalog);
  assert.equal(chapatis.items[0].status, 'verified');
  assert.equal(chapatis.items[0].unit, 'piece');

  console.log('Bearer origin, diary reset, rolling history, score, and meal parser regressions passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
