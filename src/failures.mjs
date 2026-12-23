// Never forward provider messages, stdout, stderr, paths or account identifiers.
export const failures = new Set(['quota_exceeded','rate_limited','auth_required','permission_denied',
  'timeout','thread_lost','agent_unavailable','context_full','agent_error']);
export function failure(code) {
  return Object.assign(new Error('Agent request failed'),{code:failures.has(code)?code:'agent_error'});
}
export function providerFailure(value) {
  const hint = typeof value==='string' ? value : JSON.stringify(value ?? {});
  const text = hint.slice(0,8192);
  if (/usage.?limit|quota.?exceeded|insufficient.?quota|out.of.credits|credit balance|reached your .*limit/i.test(text)) return failure('quota_exceeded');
  if (/rate.?limit|too many requests|\b429\b/i.test(text)) return failure('rate_limited');
  if (/unauthori[sz]ed|unauthenticated|authentication.?error|not logged in|please (sign|log) in|invalid.?api.?key|token expired|\b401\b/i.test(text)) return failure('auth_required');
  if (/permission.?denied|permission.?error|forbidden|access.?denied|\b403\b/i.test(text)) return failure('permission_denied');
  if (/context.?window.?exceeded|context.?length.?exceeded/i.test(text)) return failure('context_full');
  if (/timed? ?out|deadline exceeded/i.test(text)) return failure('timeout');
  if (/(session|thread|conversation).{0,40}(not found|does not exist|missing)|no conversation found/i.test(text)) return failure('thread_lost');
  return failure('agent_error');
}
