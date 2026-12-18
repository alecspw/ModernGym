// node --test scripts/release/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bump } from './bump-version.mjs'

const texts = () => ({
  front: '{\n  "name": "x",\n  "version": "1.2.0",\n  "private": true\n}\n',
  api: '{ "version": "1.2.0" }',
  android: 'defaultConfig {\n        versionCode 20062\n        versionName "1.2.0"\n}',
  ios: 'MARKETING_VERSION = 1.2.0;\nCURRENT_PROJECT_VERSION = 91;\nMARKETING_VERSION = 1.2.0;\nCURRENT_PROJECT_VERSION = 90;',
  garmin: '<?xml version="1.0"?><iq:application id="x" version="1.2.0">',
  changelog: '# Changelog\n\n## v1.3.0 (2026-12-20)\n\n- New\n\n## v1.2.0\n',
})

test('sets the version everywhere and raises the build numbers', () => {
  const { texts: t, changes } = bump(texts(), '1.3.0')
  assert.match(t.front, /"version": "1.3.0"/)
  assert.match(t.api, /"version": "1.3.0"/)
  assert.match(t.android, /versionCode 20063\n\s+versionName "1.3.0"/)
  assert.equal(t.ios, 'MARKETING_VERSION = 1.3.0;\nCURRENT_PROJECT_VERSION = 92;\nMARKETING_VERSION = 1.3.0;\nCURRENT_PROJECT_VERSION = 92;')
  assert.match(t.garmin, /^<\?xml version="1.0"\?>/)
  assert.match(t.garmin, /version="1.3.0">$/)
  assert.equal(changes.length, 5)
})

test('refuses a version without its CHANGELOG section, or one that is not X.Y.Z', () => {
  assert.throws(() => bump(texts(), '1.4.0'), /no "## v1.4.0" section/)
  assert.throws(() => bump(texts(), 'v1.3'), /not a version/)
  assert.throws(() => bump({ ...texts(), changelog: '## v1.3.01\n' }, '1.3.0'), /no "## v1.3.0" section/)
})

test('fails loudly when a file lost its version', () => {
  assert.throws(() => bump({ ...texts(), android: 'nothing' }, '1.3.0'), /Android versionName/)
})
