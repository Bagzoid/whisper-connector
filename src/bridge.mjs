export function origin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) throw new Error('Expected HTTPS origin');
  return url.origin;
}

export function devicePost(server, route, payload, token, signal) {
  return request(server, '/api/v1/connectors/' + route, payload, token, signal);
}

async function request(server, path, payload, token, signal) {
  const deadline = AbortSignal.timeout(path.endsWith('/poll') ? 30000 : 15000);
  const res = await fetch(origin(server) + path, {
    method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal,deadline]) : deadline,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const result = await res.json();
  if (result?.ok !== true) throw new Error('Invalid response');
  return result;
}
