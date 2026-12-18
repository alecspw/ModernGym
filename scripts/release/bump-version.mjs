#!/usr/bin/env node
// Sets one version everywhere scripts/ci/release-check.mjs reads it, for a ModernGym release:
// both package.json files, the Android versionName (and versionCode + 1; the watch derives its
// own from it), the iOS marketing version (and build number + 1; the watch and the downloader
// targets copy them at build time) and the Garmin manifest. The CHANGELOG section is written by
// hand at release time (CONTRIBUTING.md), so a version without its "## vX.Y.Z" section is refused.
//
//   node scripts/release/bump-version.mjs 1.3.0        writes the files, prints what changed
//   node scripts/release/bump-version.mjs 1.3.0 --dry  prints only
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export const FILES = {
  front: 'frontend/package.json',
  api: 'api/package.json',
  android: 'frontend/android/app/build.gradle',
  ios: 'frontend/ios/App/App.xcodeproj/project.pbxproj',
  garmin: 'frontend/garmin/manifest.xml',
  changelog: 'CHANGELOG.md',
}

const one = (re, s, what) => {
  const m = re.exec(s)
  if (!m) throw new Error(`no ${what} found`)
  return m
}

/** The files' new text for `version`, from their current text: { texts, changes } (pure). */
export function bump(texts, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`"${version}" is not a version like 1.3.0`)
  const esc = version.replace(/\./g, '\\.')
  if (!new RegExp(`^## v${esc}([^0-9.]|$)`, 'm').test(texts.changelog || '')) {
    throw new Error(`CHANGELOG.md has no "## v${version}" section: write the release notes first`)
  }
  const out = { ...texts }, changes = []
  for (const k of ['front', 'api']) {
    const was = one(/"version":\s*"([^"]+)"/, texts[k], `version in ${FILES[k]}`)[1]
    out[k] = texts[k].replace(/("version":\s*")[^"]+(")/, `$1${version}$2`)
    changes.push(`${FILES[k]}: ${was} -> ${version}`)
  }
  const name = one(/versionName\s+"([^"]+)"/, texts.android, 'Android versionName')[1]
  const code = Number(one(/versionCode\s+(\d+)/, texts.android, 'Android versionCode')[1])
  out.android = texts.android.replace(/(versionName\s+")[^"]+(")/, `$1${version}$2`).replace(/(versionCode\s+)\d+/, `$1${code + 1}`)
  changes.push(`Android: ${name} (${code}) -> ${version} (${code + 1})`)
  const builds = [...texts.ios.matchAll(/CURRENT_PROJECT_VERSION = (\d+);/g)].map(m => Number(m[1]))
  if (!builds.length) throw new Error('no iOS CURRENT_PROJECT_VERSION found')
  const build = Math.max(...builds) + 1
  const market = one(/MARKETING_VERSION = ([^;]+);/, texts.ios, 'iOS MARKETING_VERSION')[1]
  out.ios = texts.ios.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`).replace(/CURRENT_PROJECT_VERSION = \d+;/g, `CURRENT_PROJECT_VERSION = ${build};`)
  changes.push(`iOS: ${market} (${Math.max(...builds)}) -> ${version} (${build})`)
  if (texts.garmin) {
    out.garmin = texts.garmin.replace(/(<iq:application [^>]*version=")[^"]+(")/, `$1${version}$2`)
    changes.push(`Garmin: -> ${version}`)
  }
  return { texts: out, changes }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const [version, flag] = process.argv.slice(2)
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const read = p => { try { return readFileSync(path.join(root, p), 'utf8') } catch { return '' } }
  const texts = Object.fromEntries(Object.entries(FILES).map(([k, p]) => [k, read(p)]))
  try {
    const { texts: next, changes } = bump(texts, version || '')
    for (const c of changes) console.log(c)
    if (flag !== '--dry') for (const [k, p] of Object.entries(FILES)) if (k !== 'changelog' && next[k] !== texts[k]) writeFileSync(path.join(root, p), next[k])
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
