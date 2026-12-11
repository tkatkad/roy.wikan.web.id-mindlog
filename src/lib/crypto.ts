/**
 * Partial Client-Side Encryption Engine
 * Menggunakan Web Crypto API standar browser:
 * - Key Derivation: PBKDF2 (SHA-256, 210.000 iterasi, 16-byte random salt)
 * - Symmetric Cipher: AES-GCM 256-bit dengan 12-byte random IV
 *
 * Format payload terenkripsi:
 *   ENC_V1:<base64_salt>:<base64_iv>:<base64_ciphertext>
 */

const PBKDF2_ITERATIONS = 210_000;
const ENCRYPTED_PREFIX = 'ENC_V1:';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(password: string, salt: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    usages
  );
}

export async function encryptSecretText(
  plaintext: string,
  password: string,
  en = false
): Promise<string> {
  if (!password || password.length < 4) {
    throw new Error(
      en ? 'Lock password must be at least 4 characters.' : 'Password gembok minimal 4 karakter.'
    );
  }
  if (!plaintext.trim()) {
    throw new Error(
      en ? 'Content to lock cannot be empty.' : 'Konten yang akan dikunci tidak boleh kosong.'
    );
  }

  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt, ['encrypt']);

  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
    },
    key,
    encoded
  );

  const cipherBytes = new Uint8Array(cipherBuffer);
  return `${ENCRYPTED_PREFIX}${toBase64(salt)}:${toBase64(iv)}:${toBase64(cipherBytes)}`;
}

export async function decryptSecretText(
  payload: string,
  password: string,
  en = false
): Promise<string> {
  const trimmed = payload.trim();
  if (!trimmed.startsWith(ENCRYPTED_PREFIX)) {
    throw new Error(
      en ? 'Unrecognized encrypted block format.' : 'Format blok terenkripsi tidak dikenali.'
    );
  }

  const body = trimmed.slice(ENCRYPTED_PREFIX.length);
  const parts = body.split(':');
  if (parts.length !== 3) {
    throw new Error(
      en
        ? 'Encrypted payload is corrupted or incomplete.'
        : 'Payload terenkripsi rusak atau tidak lengkap.'
    );
  }

  const [saltB64, ivB64, cipherB64] = parts;
  const salt = fromBase64(saltB64);
  const iv = fromBase64(ivB64);
  const cipherBytes = fromBase64(cipherB64);

  const key = await deriveAesKey(password, salt, ['decrypt']);

  try {
    const plainBuffer = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
      },
      key,
      cipherBytes as BufferSource
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error(
      en
        ? 'Incorrect password or data has been modified.'
        : 'Password salah atau data telah dimodifikasi.'
    );
  }
}

export function isEncryptedPayload(text: string): boolean {
  return text.trim().startsWith(ENCRYPTED_PREFIX);
}

/**
 * Helper SHA-256 untuk kompatibilitas verifikasi hash lama
 */
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

const ADMIN_HASH_PREFIX = 'PBKDF2_V1:';

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Menghasilkan hash password Editor Room yang kuat terhadap brute-force offline
 * menggunakan PBKDF2-HMAC-SHA256 (210.000 iterasi + 16-byte random salt).
 */
export async function hashAdminPassphrase(password: string): Promise<string> {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  const hashBytes = new Uint8Array(bits);
  return `${ADMIN_HASH_PREFIX}${toBase64(salt)}:${toBase64(hashBytes)}`;
}

/**
 * Memverifikasi password Editor Room (mendukung PBKDF2_V1 maupun hash SHA-256 lama)
 * menggunakan perbandingan constant-time.
 */
export async function verifyAdminPassphrase(password: string, storedHash: string): Promise<boolean> {
  const clean = (storedHash || '').trim();
  if (!password || !clean) return false;

  if (clean.startsWith(ADMIN_HASH_PREFIX)) {
    const parts = clean.slice(ADMIN_HASH_PREFIX.length).split(':');
    if (parts.length !== 2) return false;
    try {
      const salt = fromBase64(parts[0]);
      const expectedBytes = fromBase64(parts[1]);
      const keyMaterial = await window.crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const bits = await window.crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: salt as BufferSource,
          iterations: PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      return constantTimeEqualBytes(new Uint8Array(bits), expectedBytes);
    } catch {
      return false;
    }
  }

  // Fallback kompatibilitas SHA-256 hex (64 karakter)
  if (/^[a-f0-9]{64}$/i.test(clean)) {
    const candidate = await sha256Hex(password);
    const enc = new TextEncoder();
    return constantTimeEqualBytes(enc.encode(candidate), enc.encode(clean.toLowerCase()));
  }

  return false;
}
