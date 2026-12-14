const ITERATIONS = 120_000;

function bytesToBase64(bytes) {
  let text = '';
  for (const value of bytes) text += String.fromCharCode(value);
  return btoa(text);
}

function base64ToBytes(value) {
  const text = atob(value);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return bytes;
}

export function normalizePasscode(value) {
  return String(value ?? '').replace(/\D/g, '').slice(0, 6);
}

export function isValidPasscode(value) {
  return /^\d{6}$/.test(normalizePasscode(value));
}

async function derive(passcode, saltBytes, iterations = ITERATIONS) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(normalizePasscode(passcode)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes,
      iterations,
    },
    material,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

export async function createLock(passcode) {
  const clean = normalizePasscode(passcode);
  if (!isValidPasscode(clean)) return null;
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(clean, saltBytes);
  return {
    salt: bytesToBase64(saltBytes),
    hash,
    iterations: ITERATIONS,
  };
}

export async function verifyLock(lock, passcode) {
  if (!lock?.salt || !lock?.hash) return false;
  const clean = normalizePasscode(passcode);
  if (!isValidPasscode(clean)) return false;
  try {
    const hash = await derive(clean, base64ToBytes(lock.salt), lock.iterations || ITERATIONS);
    return hash === lock.hash;
  } catch {
    return false;
  }
}

export function sanitizeLock(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.salt !== 'string' || typeof raw.hash !== 'string') return null;
  if (!raw.salt || !raw.hash) return null;
  return {
    salt: raw.salt,
    hash: raw.hash,
    iterations: Number(raw.iterations) || ITERATIONS,
  };
}
