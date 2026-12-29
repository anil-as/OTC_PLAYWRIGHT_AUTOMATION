// File role: Checks packaged or release behavior in feature_check.cjs.

const fs = require('node:fs');
const path = require('node:path');
const { Parser, AstBuilder, GherkinClassicTokenMatcher } = require('@cucumber/gherkin');
const { IdGenerator } = require('@cucumber/messages');

// Validate optional adapters without importing them or starting a live workflow.
const project_root = path.resolve(__dirname, '..', '..');
const feature_directory = path.join(project_root, 'src/features/otc/48');
const step_directory = path.join(project_root, 'src/steps');
const definitions = new Map();
for (const name of fs.readdirSync(step_directory).filter(name => name.endsWith('.step.ts'))) {
  const source = fs.readFileSync(path.join(step_directory, name), 'utf8');
  // Project adapters use one literal phrase on the registration line. This is
  // deliberately a contract check, not a TypeScript parser or BDD generator.
  for (const match of source.matchAll(/^(?:Given|When|Then)\((['"])(.*?)\1\s*,/gm)) {
    const text = match[2];
    definitions.set(text, [...(definitions.get(text) || []), name]);
  }
}

const failures = [];
let scenarios = 0;
let adapted_steps = 0;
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
  // The orchestration specification maps directly to TypeScript workflows and
  // tests in readme.md. It intentionally has no second, BDD execution entry point.
  const orchestration_specification = name === '00_otc48_workflow.feature';
  if (!orchestration_specification && !fs.existsSync(path.join(step_directory, name.replace('.feature', '.step.ts')))) {
    failures.push(`${name}: missing matching process adapter`);
  }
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
      for (const step of steps) {
        if (!orchestration_specification) {
          const matches = definitions.get(step.text) || [];
          if (matches.length !== 1) failures.push(`${name}:${step.location.line}: expected one adapter for '${step.text}', found ${matches.length}`);
          adapted_steps++;
        }
      }
    }
    for (const tag of node.tags || []) if (!/^@[a-z][a-z0-9_]*$/.test(tag.name)) failures.push(`${name}: invalid snake_case tag ${tag.name}`);
    Object.values(node).forEach(inspect);
  }
  inspect(feature);
}
if (failures.length) throw new Error(failures.join('\n'));
console.log(`Validated ${files.length} features, ${scenarios} scenarios and ${adapted_steps} process-step bindings. Orchestration remains specified against the root TypeScript runner.`);
