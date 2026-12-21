import { run } from './bridge.mjs';

export async function demo() {
  const state = { connectionId: 'sample', threadRef: 'demo' };
  const prompts = ['Which builds passed?', 'Which one was faster?'];
  const replies = ['Both builds passed. A took 12 seconds and B took 9.', 'Build B was 3 seconds faster.'];
  console.log('Offline demo • simulated server and agent');
  for (const [i, text] of prompts.entries()) {
    await run(state, async () => true, async () => replies[i], async (_, route, payload) => {
      if (route === 'jobs/next') {
        console.log('You:', text);
        return { job: { ...state, text, id: String(i) } };
      }
      console.log('Agent:', payload.text);
    }, true);
  }
}
