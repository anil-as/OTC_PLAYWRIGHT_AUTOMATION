// File role: Checks packaged or release behavior in feature_check.cjs.

const fs = require('node:fs');
const path = require('node:path');
const { Parser, AstBuilder, GherkinClassicTokenMatcher } = require('@cucumber/gherkin');
const { IdGenerator } = require('@cucumber/messages');

// Validate readable Gherkin specifications without creating another test runner.
const project_root = path.resolve(__dirname, '..', '..');
const feature_directory = path.join(project_root, 'src/features/otc/48');
const failures = [];
let scenarios = 0;
const files = fs.readdirSync(feature_directory).filter(name => name.endsWith('.feature')).sort();
for (let process_number = 0; process_number <= 15; process_number++) {
  const prefix = `${String(process_number).padStart(2, '0')}_`;
  if (files.filter(name => name.startsWith(prefix)).length !== 1) failures.push(`Expected exactly one ${prefix} feature`);
}
for (const name of files) {
  const parser = new Parser(new AstBuilder(IdGenerator.incrementing()), new GherkinClassicTokenMatcher());
  const document = parser.parse(fs.readFileSync(path.join(feature_directory, name), 'utf8'));
  const feature = document.feature;
  if (!feature) { failures.push(`${name}: missing Feature`); continue; }
  function inspect(node) {
    if (Array.isArray(node)) { node.forEach(inspect); return; }
    if (!node || typeof node !== 'object') return;
    if (node.scenario) {
      scenarios++;
      const steps = node.scenario.steps;
      if (!steps.length || steps[0].keyword.trim() !== 'Given') failures.push(`${name}: scenario must state its starting conditions`);
      if (!steps.some(step => step.keyword.trim() === 'Then')) failures.push(`${name}: scenario needs an expected result`);
      // A session-readiness scenario may assert the result of its Given setup.
      if (!steps.some(step => step.keyword.trim() === 'When') && !name.startsWith('01_')) failures.push(`${name}: scenario needs an action`);
    }
    for (const tag of node.tags || []) if (!/^@[a-z][a-z0-9_]*$/.test(tag.name)) failures.push(`${name}: invalid snake_case tag ${tag.name}`);
    Object.values(node).forEach(inspect);
  }
  inspect(feature);
}
if (failures.length) throw new Error(failures.join('\n'));
console.log(`Validated ${files.length} Gherkin specifications and ${scenarios} scenarios. Runtime execution remains in the root TypeScript Playwright runner.`);
