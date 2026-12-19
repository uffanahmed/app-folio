const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const run = promisify(execFile);
const OPENSSL = '/usr/bin/openssl';

// Creates a self-signed certificate valid for localhost and the current LAN addresses.
// It is regenerated whenever the set of addresses changes, so the browser warning only appears once per network.
async function ensureCertificate(dir, addresses) {
  const certFile = path.join(dir, 'cert.pem');
  const keyFile = path.join(dir, 'key.pem');
  const hostsFile = path.join(dir, 'hosts.txt');
  const hosts = ['localhost', ...addresses].join(',');

  await fs.mkdir(dir, { recursive: true });
  const previous = await fs.readFile(hostsFile, 'utf8').catch(() => '');
  const exists = await Promise.all([certFile, keyFile].map((file) => fs.access(file).then(() => true, () => false)));
  if (exists.every(Boolean) && previous === hosts) {
    return { cert: await fs.readFile(certFile), key: await fs.readFile(keyFile) };
  }

  const config = [
    '[req]',
    'distinguished_name = dn',
    'x509_extensions = v3',
    'prompt = no',
    '[dn]',
    'CN = Folio Remote Access',
    '[v3]',
    'basicConstraints = critical,CA:FALSE',
    'keyUsage = critical,digitalSignature,keyEncipherment',
    'extendedKeyUsage = serverAuth',
    'subjectAltName = @alt_names',
    '[alt_names]',
    'DNS.1 = localhost',
    ...addresses.map((address, index) => `IP.${index + 1} = ${address}`),
    `IP.${addresses.length + 1} = 127.0.0.1`,
    '',
  ].join('\n');
  const configFile = path.join(dir, 'openssl.cnf');
  await fs.writeFile(configFile, config);

  await run(OPENSSL, [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-days', '825',
    '-keyout', keyFile,
    '-out', certFile,
    '-config', configFile,
  ]);
  await fs.writeFile(hostsFile, hosts);
  await fs.rm(configFile, { force: true });
  return { cert: await fs.readFile(certFile), key: await fs.readFile(keyFile) };
}

module.exports = { ensureCertificate };
