import { describe, it, expect, afterEach } from 'vitest'
import { t, tn, tnf, _setLangState } from './i18n-core.ts'
import { BRAND, UPSTREAM } from './brand.js'

describe('brand substitution in t()', () => {
  afterEach(() => _setLangState('en', {}, null, null))
  it('shows the fork name for source strings and pack values', () => {
    expect(BRAND).toBe('ModernGym')
    expect(t('Welcome to openGym')).toBe('Welcome to ModernGym')
    _setLangState('de', { 'Hi': 'Hallo bei openGym' }, null, null)
    expect(t('Hi')).toBe('Hallo bei ModernGym')
  })
  it('never rewrites arguments or user content', () => {
    expect(t('openGym: {0}', 'my openGym plan')).toBe('ModernGym: my openGym plan')
  })
  it('fixes the article before the name, and only as a whole word', () => {
    expect(t('Start an openGym plan')).toBe('Start a ModernGym plan')
    expect(t('something other than openGym data')).toBe('something other than ModernGym data')
  })
  it('covers tn and tnf', () => {
    expect(tn('{0} openGym set', '{0} openGym sets', 2)).toBe('2 ModernGym sets')
    expect(tnf('{0} openGym set', '{0} openGym sets', 1, '1')).toBe('1 ModernGym set')
  })
  it('an upstream credit built outside t() keeps the upstream name', () => {
    const credit = `${BRAND} · ${t('based on')} ${UPSTREAM}`
    expect(credit).toBe('ModernGym · based on openGym')
  })
})
