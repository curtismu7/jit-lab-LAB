// Loaded only for an owner-run PingFederate mint. Mock and injected-transport tests never import it.
import fs from 'node:fs';
import https from 'node:https';

// The shared local PingFederate presents a mkcert-signed cert; Node does not read the macOS keychain,
// so pin the CA file (default: the mkcert root; override JIT_LAB_PF_CA). Loopback only (netguard).
export const pfAgent = (env) => {
  const caPath = env.JIT_LAB_PF_CA || `${process.env.HOME}/Library/Application Support/mkcert/rootCA.pem`;
  const ca = fs.existsSync(caPath) ? fs.readFileSync(caPath) : undefined;
  return new https.Agent({ ca, rejectUnauthorized: Boolean(ca) });
};

// The guarded fetch (netguard) forwards to global fetch, which ignores init.agent; the POST
// goes through https.request so the CA-pinned agent is honored. Loopback only (netguard).
export const postForm = (url, { headers, body, agent }) => new Promise((resolve, reject) => {
  const u = new URL(url);
  const req = https.request(u, { method: 'POST', headers, agent }, (res) => {
    let data = '';
    res.on('data', (c) => { data += c; });
    res.on('end', () => resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, json: async () => { try { return JSON.parse(data || '{}'); } catch { return {}; } } }));
  });
  req.on('error', reject);
  req.end(body);
});
