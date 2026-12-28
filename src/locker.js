// Each record is independently sealed. The route is authenticated, never taken from the ciphertext.
const bytes = new TextEncoder()
const encode = (b) => btoa(String.fromCharCode(...new Uint8Array(b)))
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export function identity(p) {
  if (p.kind === 'mongo')
    return JSON.stringify(['mongo', p.name, p.host, p.authSource, p.tls, p.direct, p.replica])
  return JSON.stringify(
    p.address !== undefined ? ['td', p.name, p.address] : ['kafka', p.id, p.name, p.brokers, p.mechanism, p.tls],
  )
}
export function envelope(v) {
  if (
    v?.version === 2 &&
    typeof v.full === 'boolean' &&
    typeof v.auto === 'boolean' &&
    [v.iv, v.data, v.wrapped].every(
      (x) => typeof x === 'string' && x.length <= 65536 && /^[A-Za-z0-9+/]+=*$/.test(x),
    )
  )
    return { version: 2, iv: v.iv, data: v.data, wrapped: v.wrapped, full: v.full, auto: v.auto }
  if (
    v?.version !== 1 ||
    ![v.iv, v.salt, v.data].every((x) => typeof x === 'string' && x.length <= 65536 && /^[a-z0-9+/]+=*$/i.test(x))
  )
    return
  return { version: 1, iv: v.iv, salt: v.salt, data: v.data }
}
async function derive(pass, salt) {
  const material = await crypto.subtle.importKey('raw', bytes.encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, hash: 'SHA-256', iterations: 600000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function lock(p, { user, password }, pass) {
  if (pass.trim().length < 10 || !user || typeof password !== 'string') throw Error('请使用至少 10 位的解锁口令')
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const data = bytes.encode(JSON.stringify({ user, password }))
  if (data.length > 48000) throw Error('凭据过长')
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: bytes.encode(identity(p)) },
    await derive(pass, salt),
    data,
  )
  return { version: 1, iv: encode(iv), salt: encode(salt), data: encode(cipher) }
}
export async function unlock(p, pass) {
  const v = envelope(p.sealed)
  if (v?.version !== 1) throw Error('无效凭据')
  const original = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(v.iv), additionalData: bytes.encode(identity(p)) },
    await derive(pass, decode(v.salt)),
    decode(v.data),
  )
  const { user, password } = JSON.parse(new TextDecoder().decode(original))
  return { user, password }
}
// The encrypted payload authenticates both the endpoint and the user's startup opt-in.
// Editing stored flags cannot turn a manually saved profile into an automatic login.
const context = (profile, v) => bytes.encode(JSON.stringify(['tao-2', identity(profile), v.full, v.auto]))
async function importKey(encoded) {
  const raw = decode(encoded)
  try {
    if (raw.length !== 32) throw Error('系统密钥长度无效')
    return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  } finally {
    raw.fill(0)
  }
}
export function secureTarget(p) {
  return p.address !== undefined ? /^https:\/\//.test(p.address) : p.tls === true
}
export async function systemLock(profile, { user, password }, auto, vault) {
  if (!user || typeof password !== 'string' || (auto && (!password || !secureTarget(profile))))
    throw Error('无法保存，请核对连接和凭据')
  const plain = bytes.encode(JSON.stringify({ user, password }))
  if (plain.length > 48000) throw Error('凭据过长')
  const { key, wrapped } = await vault({ operation: 'create' })
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const v = { version: 2, wrapped, iv: encode(iv), full: !!password, auto: !!auto }
  try {
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: context(profile, v) },
      await importKey(key),
      plain,
    )
    const result = envelope({ ...v, data: encode(cipher) })
    if (!result) throw Error('密钥保存失败')
    return result
  } finally {
    plain.fill(0)
  }
}
export async function systemUnlock(profile, vault) {
  const v = envelope(profile.sealed)
  if (v?.version !== 2) throw Error('未找到系统凭据')
  const { key } = await vault({ operation: 'open', wrapped: v.wrapped })
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(v.iv), additionalData: context(profile, v) },
    await importKey(key),
    decode(v.data),
  )
  const { user, password } = JSON.parse(new TextDecoder().decode(plain))
  if (typeof user !== 'string' || !user || typeof password !== 'string' || v.full !== !!password)
    throw Error('凭据不完整')
  return { user, password }
}
