// Child process of outcome.mjs: node react-step.mjs <runReact options as JSON> <result file>
import fs from 'node:fs';
import { runReact } from './react.mjs';

const [, , json, out] = process.argv;
try {
  if (process.env.ARCWISE_TEST_REACT_FAIL && fs.existsSync(process.env.ARCWISE_TEST_REACT_FAIL)) throw new Error('forced failure (test)'); // tests/react-fail.mjs
  const { react } = await runReact({ ...JSON.parse(json), onStep: (n) => console.log(`@step ${n}`) });
  fs.writeFileSync(out, JSON.stringify({ react }));
} catch (e) {
  console.error(e.stack || e.message);
  fs.writeFileSync(out, JSON.stringify({ error: String(e.message) }));
}
