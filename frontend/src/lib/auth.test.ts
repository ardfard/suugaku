import { describe, expect, test } from 'bun:test'
import { authErrorField, authErrorMessage, checkEmail, checkPassword, loginPath, sanitizeNext } from './auth'

describe('authErrorMessage', () => {
  test.each([
    ['invalid_credentials', 'Email atau kata sandi salah.'],
    ['email_taken', 'Email ini sudah terdaftar. Coba masuk saja.'],
    ['registration_closed', 'Pendaftaran sedang ditutup.'],
    ['weak_password', 'Kata sandi minimal 8 karakter (paling banyak 128).'],
    ['invalid_email', 'Format email belum benar. Contoh: nama@contoh.id'],
    ['rate_limited', 'Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.'],
  ])('%s', (code, msg) => {
    expect(authErrorMessage(code)).toBe(msg)
    expect(authErrorMessage({ code, status: 400, message: 'server text' })).toBe(msg)
  })

  test('429 without a code is rate limited', () => {
    expect(authErrorMessage({ code: null, status: 429 })).toContain('Terlalu banyak percobaan')
  })

  test('5xx gets a server message, unknown codes fall back to the server text', () => {
    expect(authErrorMessage({ status: 500 })).toContain('Server sedang bermasalah')
    expect(authErrorMessage({ code: 'what', status: 400, message: 'Pesan server' })).toBe('Pesan server')
    expect(authErrorMessage(null)).toBe('Terjadi kesalahan. Coba lagi sebentar.')
  })

  test('field mapping', () => {
    expect(authErrorField('email_taken')).toBe('email')
    expect(authErrorField('invalid_email')).toBe('email')
    expect(authErrorField('weak_password')).toBe('password')
    expect(authErrorField('invalid_credentials')).toBe(null)
  })
})

describe('client checks', () => {
  test('email', () => {
    expect(checkEmail('')).not.toBeNull()
    expect(checkEmail('bunda')).not.toBeNull()
    expect(checkEmail('bunda@contoh')).not.toBeNull()
    expect(checkEmail('a b@contoh.id')).not.toBeNull()
    expect(checkEmail(' Bunda@Contoh.id ')).toBeNull()
  })
  test('password', () => {
    expect(checkPassword('')).not.toBeNull()
    expect(checkPassword('1234567')).not.toBeNull()
    expect(checkPassword('12345678')).toBeNull()
    expect(checkPassword('x'.repeat(129))).not.toBeNull()
    expect(checkPassword('short', { forLogin: true })).toBeNull()
  })
})

describe('sanitizeNext', () => {
  test.each([
    ['/peta', '/peta'],
    ['/unit/bilangan-1?tab=a#x', '/unit/bilangan-1?tab=a#x'],
    ['/', '/'],
    ['  /orang-tua ', '/orang-tua'],
    ['/a/../orang-tua', '/orang-tua'],
  ])('allows %p', (raw, out) => {
    expect(sanitizeNext(raw)).toBe(out)
  })

  test.each([
    [null],
    [undefined],
    [''],
    ['peta'],
    ['https://evil.example/'],
    ['//evil.example'],
    ['///evil.example'],
    ['/\\evil.example'],
    ['\\\\evil.example'],
    ['/peta\\..\\x'],
    ['javascript:alert(1)'],
    ['/%0d%0aSet-Cookie'.replace('%0d%0a', '\r\n')],
    ['/masuk'],
    ['/daftar?next=/peta'],
  ])('rejects %p', (raw) => {
    expect(sanitizeNext(raw as string | null | undefined)).toBe('/profil')
  })

  test('custom fallback', () => {
    expect(sanitizeNext('//x', '/')).toBe('/')
  })
})

describe('loginPath', () => {
  test('encodes next', () => {
    expect(loginPath('/unit/a?b=1')).toBe('/masuk?next=%2Funit%2Fa%3Fb%3D1')
  })
  test('omits next when pointless or unsafe', () => {
    expect(loginPath('/profil')).toBe('/masuk')
    expect(loginPath('/masuk')).toBe('/masuk')
    expect(loginPath('//evil')).toBe('/masuk')
    expect(loginPath(null)).toBe('/masuk')
  })
})
