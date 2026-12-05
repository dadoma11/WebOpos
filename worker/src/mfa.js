// Seguridad de la cuenta: códigos de recuperación, verificación en dos pasos (app TOTP del móvil)
// y llaves de acceso WebAuthn (Windows Hello, huella/PIN del móvil, llaves USB).
const enc = new TextEncoder();
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const sha = async (d) => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof d === 'string' ? enc.encode(d) : d));
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

/* ---------- TOTP (RFC 6238) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(u) { let bits = 0, v = 0, o = ''; for (const x of u) { v = (v << 8) | x; bits += 8; while (bits >= 5) { o += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) o += B32[(v << (5 - bits)) & 31]; return o; }
function b32dec(s) { let bits = 0, v = 0; const o = []; for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, '')) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } } return new Uint8Array(o); }
async function hotp(secret, counter) {
  const k = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']), m = new Uint8Array(8);
  new DataView(m.buffer).setUint32(4, counter >>> 0); new DataView(m.buffer).setUint32(0, Math.floor(counter / 4294967296));
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, m)), o = s[19] & 15;
  return String((((s[o] & 0x7f) << 24) | (s[o + 1] << 16) | (s[o + 2] << 8) | s[o + 3]) % 1000000).padStart(6, '0');
}
async function totpCheck(secretB32, code, lastStep) { // devuelve el paso válido (o 0); impide reutilizar un código
  code = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(code)) return 0;
  const sec = b32dec(secretB32), now = Math.floor(Date.now() / 30000);
  for (const st of [now, now - 1, now + 1]) if (st > lastStep && same(await hotp(sec, st), code)) return st;
  return 0;
}

/* ---------- Códigos de recuperación ---------- */
const RC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rcNorm = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const rcHash = async (uid, c) => hex(await sha(uid + ':' + rcNorm(c)));
function rcMake() { const r = rnd(10); let s = ''; for (const x of r) s += RC[x % 32]; return s.slice(0, 5) + '-' + s.slice(5); }
async function rcNew(env, uid) {
  const codes = Array.from({ length: 10 }, rcMake);
  await env.DB.prepare('DELETE FROM recovery_codes WHERE user_id=?').bind(uid).run();
  for (const c of codes) await env.DB.prepare('INSERT INTO recovery_codes(user_id,hash,used,created) VALUES(?,?,0,?)').bind(uid, await rcHash(uid, c), Date.now()).run();
  return codes;
}
async function rcUse(env, uid, code) {
  const h = await rcHash(uid, code), r = await env.DB.prepare('SELECT rowid id FROM recovery_codes WHERE user_id=? AND hash=? AND used=0').bind(uid, h).first();
  if (!r) return false;
  await env.DB.prepare('UPDATE recovery_codes SET used=? WHERE rowid=?').bind(Date.now(), r.id).run(); return true;
}

/* ---------- CBOR mínimo + WebAuthn ---------- */
function cborReader(buf, start) {
  let o = start || 0; const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const len = (ai) => { if (ai < 24) return ai; if (ai === 24) return buf[o++]; if (ai === 25) { const v = dv.getUint16(o); o += 2; return v; } if (ai === 26) { const v = dv.getUint32(o); o += 4; return v; } throw new Error('cbor'); };
  const item = () => {
    const b = buf[o++], mt = b >> 5, ai = b & 31;
    if (mt === 0) return len(ai); if (mt === 1) return -1 - len(ai);
    if (mt === 2) { const n = len(ai), r = buf.slice(o, o + n); o += n; return r; }
    if (mt === 3) { const n = len(ai), r = new TextDecoder().decode(buf.slice(o, o + n)); o += n; return r; }
    if (mt === 4) { const n = len(ai), a = []; for (let i = 0; i < n; i++) a.push(item()); return a; }
    if (mt === 5) { const n = len(ai), m = new Map(); for (let i = 0; i < n; i++) { const k = item(); m.set(k, item()); } return m; }
    if (mt === 7) { if (ai === 20) return false; if (ai === 21) return true; if (ai === 22) return null; }
    throw new Error('cbor');
  };
  return { item, pos: () => o };
}
function derToRaw(d) {
  let o = 2; if (d[1] & 0x80) o += d[1] & 0x7f;
  const int = () => { o++; const l = d[o++]; let v = d.slice(o, o + l); o += l; while (v.length > 32 && v[0] === 0) v = v.slice(1); const r = new Uint8Array(32); r.set(v, 32 - v.length); return r; };
  const r = int(), s = int(); return cat(r, s);
}
function coseToJwk(m) {
  const kty = m.get(1), alg = m.get(3);
  if (kty === 2 && (alg === -7 || alg === undefined)) return { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64u(m.get(-2)), y: b64u(m.get(-3)), ext: true } };
  if (kty === 3 && (alg === -257 || alg === undefined)) return { alg: -257, jwk: { kty: 'RSA', alg: 'RS256', n: b64u(m.get(-1)), e: b64u(m.get(-2)), ext: true } };
  throw new Error('Algoritmo de llave no admitido');
}
function rpOf(env, req) { // el origen debe estar en ALLOWED_ORIGINS; el rpId es su dominio
  const o = req.headers.get('Origin') || '', ok = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ok.includes(o)) return null; return { origin: o, rpId: new URL(o).hostname };
}
async function checkClient(cdB64, type, chal, rp) {
  const raw = unb64u(cdB64), cd = JSON.parse(new TextDecoder().decode(raw));
  if (cd.type !== type || cd.challenge !== chal || cd.origin !== rp.origin) throw new Error('Verificación de la llave no válida');
  return raw;
}
async function webauthnRegister(env, rp, chal, cred) {
  const r = cred && cred.response; if (!r) throw new Error('Datos de llave incompletos');
  await checkClient(r.clientDataJSON, 'webauthn.create', chal, rp);
  const att = cborReader(unb64u(r.attestationObject)).item(), ad = att.get('authData');
  if (!(ad instanceof Uint8Array) || ad.length < 55) throw new Error('Datos de llave no válidos');
  if (hex(ad.slice(0, 32)) !== hex(await sha(rp.rpId))) throw new Error('La llave pertenece a otro dominio');
  if (!(ad[32] & 1) || !(ad[32] & 0x40)) throw new Error('La llave no confirmó tu presencia');
  const idLen = (ad[53] << 8) | ad[54], id = ad.slice(55, 55 + idLen), rd = cborReader(ad, 55 + idLen), cose = rd.item();
  const { alg, jwk } = coseToJwk(cose);
  return { id: b64u(id), alg, jwk: JSON.stringify(jwk), counter: new DataView(ad.buffer, ad.byteOffset + 33, 4).getUint32(0) };
}
async function webauthnAssert(env, rp, chal, row, cred) {
  const r = cred && cred.response; if (!r) throw new Error('Datos de llave incompletos');
  const cdRaw = await checkClient(r.clientDataJSON, 'webauthn.get', chal, rp), ad = unb64u(r.authenticatorData), sig = unb64u(r.signature);
  if (hex(ad.slice(0, 32)) !== hex(await sha(rp.rpId)) || !(ad[32] & 1)) throw new Error('Verificación de la llave no válida');
  const counter = new DataView(ad.buffer, ad.byteOffset + 33, 4).getUint32(0);
  if (counter && row.counter && counter <= row.counter) throw new Error('Llave clonada o repetida');
  const data = cat(ad, await sha(cdRaw)), jwk = JSON.parse(row.jwk);
  let ok;
  if (row.alg === -7) { const k = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, derToRaw(sig), data); }
  else { const k = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']); ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, sig, data); }
  if (!ok) throw new Error('Firma de la llave incorrecta');
  return counter;
}

/* ---------- Retos temporales ---------- */
async function newChallenge(env, uid, kind, chal) {
  const ticket = b64u(rnd(24)), id = hex(await sha(ticket));
  await env.DB.prepare('DELETE FROM mfa_challenges WHERE expires<?').bind(Date.now()).run();
  await env.DB.prepare('INSERT INTO mfa_challenges(id,user_id,kind,chal,fails,expires) VALUES(?,?,?,?,0,?)').bind(id, uid, kind, chal || '', Date.now() + 5 * 60000).run();
  return ticket;
}
async function getChallenge(env, ticket, kind) {
  const id = hex(await sha(String(ticket || ''))), r = await env.DB.prepare('SELECT * FROM mfa_challenges WHERE id=? AND kind=? AND expires>?').bind(id, kind, Date.now()).first();
  return r || null;
}
const dropChallenge = (env, ch) => env.DB.prepare('DELETE FROM mfa_challenges WHERE id=?').bind(ch.id).run();
async function failChallenge(env, ch) { // 5 fallos y el reto se destruye (hay que volver a poner la contraseña)
  if (ch.fails + 1 >= 5) await dropChallenge(env, ch); else await env.DB.prepare('UPDATE mfa_challenges SET fails=fails+1 WHERE id=?').bind(ch.id).run();
}

export async function mfaState(env, uid) {
  const t = await env.DB.prepare('SELECT enabled FROM mfa_totp WHERE user_id=?').bind(uid).first();
  const k = await env.DB.prepare('SELECT id,name,created,last FROM mfa_keys WHERE user_id=? ORDER BY created').bind(uid).all();
  const c = await env.DB.prepare('SELECT COUNT(*) n FROM recovery_codes WHERE user_id=? AND used=0').bind(uid).first();
  return { totp: !!(t && t.enabled), keys: k.results, codes: c.n };
}
export const hasCodes = async (env, uid) => (await env.DB.prepare('SELECT COUNT(*) n FROM recovery_codes WHERE user_id=? AND used=0').bind(uid).first()).n > 0;
export { rcNew };

// Tras una contraseña correcta: si la cuenta tiene 2FA devuelve el reto; si no, null.
export async function loginChallenge(env, req, uid) {
  const st = await mfaState(env, uid); if (!st.totp && !st.keys.length) return null;
  const rp = rpOf(env, req), chal = b64u(rnd(32)), ticket = await newChallenge(env, uid, 'login', chal), out = { mfa: true, ticket, totp: st.totp, keys: st.keys.length, recovery: st.codes > 0 };
  if (st.keys.length && rp) {
    const ks = await env.DB.prepare('SELECT id FROM mfa_keys WHERE user_id=?').bind(uid).all();
    out.webauthn = { challenge: chal, rpId: rp.rpId, timeout: 60000, userVerification: 'preferred', allowCredentials: ks.results.map((k) => ({ type: 'public-key', id: k.id })) };
  } else out.keys = 0;
  return out;
}

// Segundo paso del login (público: se identifica con el ticket)
export async function loginMfa(X) {
  const { env, req, H, json, newSession } = X, b = await req.json(), ch = await getChallenge(env, b.ticket, 'login');
  if (!ch) return json({ error: 'La verificación caducó. Vuelve a poner tu contraseña.' }, 401, H);
  const uid = ch.user_id, bad = async (m) => { await failChallenge(env, ch); return json({ error: m }, 401, H); };
  const user = await env.DB.prepare('SELECT name FROM users WHERE id=?').bind(uid).first();
  if (b.type === 'totp') {
    const t = await env.DB.prepare('SELECT secret,last_step FROM mfa_totp WHERE user_id=? AND enabled=1').bind(uid).first();
    const st = t ? await totpCheck(t.secret, b.code, t.last_step) : 0;
    if (!st) return bad('Código incorrecto o caducado');
    await env.DB.prepare('UPDATE mfa_totp SET last_step=? WHERE user_id=?').bind(st, uid).run();
  } else if (b.type === 'recovery') {
    if (!(await rcUse(env, uid, b.code))) return bad('Código de recuperación incorrecto');
  } else if (b.type === 'webauthn') {
    const rp = rpOf(env, req); if (!rp) return json({ error: 'Origen no permitido' }, 403, H);
    const row = await env.DB.prepare('SELECT * FROM mfa_keys WHERE user_id=? AND id=?').bind(uid, String((b.credential || {}).id || '')).first();
    if (!row) return bad('Esa llave no está registrada en tu cuenta');
    let counter; try { counter = await webauthnAssert(env, rp, ch.chal, row, b.credential); } catch (e) { return bad(e.message || 'Llave no válida'); }
    await env.DB.prepare('UPDATE mfa_keys SET counter=?,last=? WHERE user_id=? AND id=?').bind(counter, Date.now(), uid, row.id).run();
  } else return json({ error: 'Método no válido' }, 400, H);
  await dropChallenge(env, ch);
  return json({ token: await newSession(env, req, uid, b.dev), user: user.name }, 200, H);
}

// Recuperar contraseña con un código de recuperación (público)
export async function recover(X) {
  const { env, req, H, json, ip, tooMany, note, pbkdf2, hex: hx } = X, b = await req.json(), name = String(b.user || '').trim(), pw = String(b.password || '');
  if (pw.length < 6 || pw.length > 200) return json({ error: 'La contraseña nueva necesita al menos 6 caracteres' }, 400, H);
  const k = 'rec:' + ip;
  if (await tooMany(env, k, 12, 3600000)) return json({ error: 'Demasiados intentos de recuperación desde tu red. Espera una hora.' }, 429, H);
  const u = await env.DB.prepare('SELECT id FROM users WHERE name=?').bind(name).first();
  if (!u || !(await rcUse(env, u.id, b.code))) { await note(env, k); return json({ error: 'Usuario o código de recuperación incorrectos' }, 401, H); }
  const salt = rnd(16);
  await env.DB.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').bind(hx(salt), await pbkdf2(pw, salt), u.id).run();
  await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id).run();
  const c = await env.DB.prepare('SELECT COUNT(*) n FROM recovery_codes WHERE user_id=? AND used=0').bind(u.id).first();
  return json({ ok: 1, left: c.n }, 200, H);
}

// Rutas con sesión: /api/security/*
export async function security(X) {
  const { env, req, H, p, m, json, a, pbkdf2, unhex, same: sm } = X;
  if (!p.startsWith('/api/security')) return null;
  const pwOk = async (pw) => { const u = await env.DB.prepare('SELECT salt,hash FROM users WHERE id=?').bind(a.uid).first(); return u && sm(await pbkdf2(String(pw || ''), unhex(u.salt)), u.hash); };
  const needPw = async (b) => { if (await pwOk(b.password)) return null; return json({ error: 'Contraseña actual incorrecta' }, 403, H); };
  if (p === '/api/security' && m === 'GET') return json(await mfaState(env, a.uid), 200, H);
  const b = m === 'GET' ? {} : await req.json().catch(() => ({}));
  if (p === '/api/security/password' && m === 'POST') {
    const e = await needPw({ password: b.current }); if (e) return e;
    const nw = String(b.password || ''); if (nw.length < 6 || nw.length > 200) return json({ error: 'La contraseña nueva necesita al menos 6 caracteres' }, 400, H);
    const salt = rnd(16);
    await env.DB.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').bind(hex(salt), await pbkdf2(nw, salt), a.uid).run();
    await env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').bind(a.uid, a.sid).run();
    return json({ ok: 1 }, 200, H);
  }
  if (p === '/api/security/codes' && m === 'POST') { const e = await needPw(b); if (e) return e; return json({ codes: await rcNew(env, a.uid) }, 200, H); }
  if (p === '/api/security/totp/setup' && m === 'POST') {
    const st = await mfaState(env, a.uid); if (st.totp) return json({ error: 'Ya tienes activada la verificación con app. Desactívala primero para cambiarla.' }, 409, H);
    const sec = b32enc(rnd(20));
    await env.DB.prepare('INSERT INTO mfa_totp(user_id,secret,enabled,last_step,created) VALUES(?,?,0,0,?) ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,enabled=0,last_step=0,created=excluded.created').bind(a.uid, sec, Date.now()).run();
    const issuer = 'WebOpos TAI', uri = 'otpauth://totp/' + encodeURIComponent(issuer + ':' + a.name) + '?secret=' + sec + '&issuer=' + encodeURIComponent(issuer) + '&algorithm=SHA1&digits=6&period=30';
    return json({ secret: sec, uri }, 200, H);
  }
  if (p === '/api/security/totp/enable' && m === 'POST') {
    const t = await env.DB.prepare('SELECT secret,enabled FROM mfa_totp WHERE user_id=?').bind(a.uid).first();
    if (!t || t.enabled) return json({ error: 'Empieza de nuevo la configuración' }, 400, H);
    const st = await totpCheck(t.secret, b.code, 0); if (!st) return json({ error: 'Ese código no es correcto. Revisa la hora de tu móvil e inténtalo otra vez.' }, 400, H);
    await env.DB.prepare('UPDATE mfa_totp SET enabled=1,last_step=? WHERE user_id=?').bind(st, a.uid).run();
    const out = { ok: 1 }; if (!(await hasCodes(env, a.uid))) out.codes = await rcNew(env, a.uid);
    return json(out, 200, H);
  }
  if (p === '/api/security/totp/disable' && m === 'POST') { const e = await needPw(b); if (e) return e; await env.DB.prepare('DELETE FROM mfa_totp WHERE user_id=?').bind(a.uid).run(); return json({ ok: 1 }, 200, H); }
  if (p === '/api/security/key/begin' && m === 'POST') {
    const rp = rpOf(env, req); if (!rp) return json({ error: 'Origen no permitido' }, 403, H);
    const chal = b64u(rnd(32)), ticket = await newChallenge(env, a.uid, 'reg', chal), ex = await env.DB.prepare('SELECT id FROM mfa_keys WHERE user_id=?').bind(a.uid).all();
    return json({ ticket, publicKey: { challenge: chal, rp: { name: 'WebOpos TAI', id: rp.rpId }, user: { id: b64u(enc.encode('u' + a.uid)), name: a.name, displayName: a.name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60000, attestation: 'none',
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' }, excludeCredentials: ex.results.map((k) => ({ type: 'public-key', id: k.id })) } }, 200, H);
  }
  if (p === '/api/security/key/finish' && m === 'POST') {
    const rp = rpOf(env, req); if (!rp) return json({ error: 'Origen no permitido' }, 403, H);
    const ch = await getChallenge(env, b.ticket, 'reg'); if (!ch || ch.user_id !== a.uid) return json({ error: 'La operación caducó. Inténtalo de nuevo.' }, 400, H);
    let r; try { r = await webauthnRegister(env, rp, ch.chal, b.credential); } catch (e) { return json({ error: e.message || 'No se pudo registrar la llave' }, 400, H); }
    const n = (await env.DB.prepare('SELECT COUNT(*) n FROM mfa_keys WHERE user_id=?').bind(a.uid).first()).n; if (n >= 8) return json({ error: 'Máximo 8 llaves por cuenta' }, 400, H);
    const name = String(b.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) || 'Llave ' + (n + 1);
    try { await env.DB.prepare('INSERT INTO mfa_keys(id,user_id,jwk,alg,counter,name,created,last) VALUES(?,?,?,?,?,?,?,0)').bind(r.id, a.uid, r.jwk, r.alg, r.counter, name, Date.now()).run(); }
    catch (e) { return json({ error: 'Esa llave ya está registrada' }, 409, H); }
    await dropChallenge(env, ch);
    const out = { ok: 1 }; if (!(await hasCodes(env, a.uid))) out.codes = await rcNew(env, a.uid);
    return json(out, 200, H);
  }
  if (p === '/api/security/key/delete' && m === 'POST') { const e = await needPw(b); if (e) return e; await env.DB.prepare('DELETE FROM mfa_keys WHERE user_id=? AND id=?').bind(a.uid, String(b.id || '')).run(); return json({ ok: 1 }, 200, H); }
  return null;
}
