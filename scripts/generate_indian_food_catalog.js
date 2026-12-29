// The reviewed selection lives in mobile/src/data. Regenerate the API copy with
// this script. Never generate combinations of foods, brands or preparations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const foods = require('../mobile/src/data/indianFoodCatalog.json');
const database = require('./data/comprehensive-nutrition-database.json');
const sourceByName = new Map(database.map(item => [item.name, item]));
const ids = new Set();

assert(foods.length > 0, 'Empty catalog');
for (const food of foods) {
  const { id, name, protein, carbohydrates, fat, fiber, sugar, caloriesPer100g } = food;
  assert(id && id.length <= 100 && !ids.has(id), 'Invalid or duplicate ID: ' + id);
  ids.add(id);
  assert(name && !/Chef Special|High Protein Enriched|Diet \/ Low Calorie/.test(name), name);
  assert(food.isVerified === false && !food.verifiedSource, 'Unsupported verification: ' + name);
  if (food.source === 'database-estimate') {
    const source = sourceByName.get(name);
    assert(source, 'Missing database estimate: ' + name);
    for (const key of ['caloriesPer100g', 'protein', 'carbohydrates', 'fat', 'fiber', 'sugar']) {
      assert.equal(food[key], source[key], name + ' ' + key);
    }
  } else {
    assert.equal(food.source, 'catalog-estimate', name);
  }

  const macros = [protein, carbohydrates, fat, fiber];
  assert(macros.every(value => Number.isFinite(value) && value >= 0 && value <= 100), name);
  assert(protein + carbohydrates + fat <= 100, name);
  assert(sugar == null || (Number.isFinite(sugar) && sugar >= 0 && sugar <= carbohydrates), name);
  assert(Number.isFinite(caloriesPer100g) && caloriesPer100g > 0 && caloriesPer100g <= 900, name);
  const energy = 4 * (protein + carbohydrates) + 9 * fat;
  // Whole fruit carbohydrate includes fibre. Check its lower energy contribution.
  const fruit = sourceByName.get(name)?.category === 'Fruits';
  const expected = fruit ? energy - 2 * fiber : energy;
  assert(Math.abs(expected - caloriesPer100g) <= caloriesPer100g * 0.1, 'Energy mismatch: ' + name);

  const units = new Set();
  for (const portion of food.portionUnits) {
    assert(portion.unit && portion.name && !units.has(portion.unit), name);
    assert(Number.isFinite(portion.grams) && portion.grams > 0, name);
    units.add(portion.unit);
  }
  assert.equal(food.portionUnits[0].unit, food.defaultServingUnit, name);
  assert.equal(food.portionUnits[0].grams, food.defaultServingSize, name);
}

const target = path.resolve(__dirname, '../lib/nutrition/indianFoodCatalog.json');
if (process.argv.includes('--check')) {
  assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), foods, 'API catalog is stale');
} else {
  fs.writeFileSync(target, JSON.stringify(foods, null, 2) + '\n');
}
console.log('Validated ' + foods.length + ' food estimates.');
