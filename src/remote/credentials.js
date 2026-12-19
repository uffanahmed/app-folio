const crypto = require('node:crypto');

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,32}$/;
const MIN_PASSWORD_LENGTH = 8;
const KEY_LENGTH = 64;
// scrypt cost parameters; N=16384 keeps login fast on a laptop while staying memory-hard.
const SCRYPT = { N: 16384, r: 8, p: 1 };

const isValidUsername = (username) => typeof username === 'string' && USERNAME_PATTERN.test(username);
const isValidPassword = (password) => typeof password === 'string' && password.length >= MIN_PASSWORD_LENGTH;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEY_LENGTH, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const [scheme, n, r, p, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return crypto.timingSafeEqual(actual, expected);
}

module.exports = { isValidUsername, isValidPassword, hashPassword, verifyPassword, MIN_PASSWORD_LENGTH };
