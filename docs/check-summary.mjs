import { validateBlueprint } from '../packages/blueprint/src/validate.mjs';
import { fixture } from '../packages/blueprint/test/fixture.mjs';

const plan = fixture();
plan.purpose.goal = 'Publish a trail guide and a one-page summary for new hikers.';
const step = plan.workflow.find(step => step.id === 'write-summary');
step.dependsOn = [process.argv[2] ?? 'write-master'];

console.log(plan.purpose.goal);
console.log(`${step.id} depends on ${step.dependsOn[0]}`);
const result = validateBlueprint(plan);
console.log('ok:', result.ok);
console.log('errors:', JSON.stringify(result.errors));
process.exitCode = result.ok ? 0 : 1;
