import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { webauthnOK, passkeyLogin, passkeyRegister, passkeyError, bio } from '../lib/api.js'
import { hasData } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { DEMO, REPO } from '../lib/demo.js'
import { guestAllowed } from '../lib/guest.js'
import { useState, useRef, useEffect } from 'react'
import WelcomeHero from '../components/WelcomeHero.jsx'
import { Button, Segmented } from '../components/ui.jsx'
import OtherWays from '../components/OtherWays.jsx'
import '../components/Onboarding.css'
import { askAddDeviceData } from '../sheets.jsx'
import { passwordOn, PasswordRegisterForm, openPasswordSignIn } from '../components/PasswordAuth.jsx'
import { openDeviceLinkRedeem } from '../components/Passkeys.jsx'
import { openLostAccess } from '../components/LostAccess.jsx'
import { connectionView } from '../components/ServerSync.jsx'
import { oidcOn, oidcOnly, oidcLabel, startWebSignIn, oidcArrival, clearOidcArrival, oidcErrorText } from '../lib/oidc.js'

function RegisterSheet({ close }) {
  const { setUser, pushState, pullState, loadConfig } = useStore()
  const config = useStore(s => s.config)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const inviteOnly = !!config?.invite_only
  // A password is offered only where the instance allows it (#118), and is the only choice in a
  // browser that cannot make a passkey. Where both work, the passkey stays the first one.
  const pwOn = passwordOn(config)
  const [how, setHow] = useState(webauthnOK() ? 'passkey' : 'password')
  const ref = useRef(null)
  useEffect(() => { setTimeout(() => ref.current?.focus(), 250) }, [])
  // Boot already fetched this; retry here only if that attempt failed, so the invite field still
  // appears on an instance whose config arrived late rather than never.
  useEffect(() => { loadConfig() }, [loadConfig])
  const go = async () => {
    const n = name.trim()
    if (!n) { useUI.getState().toast(t('Enter a name')); return }
    if (inviteOnly && !code.trim()) { useUI.getState().toast(t('An invite code is required')); return }
    try {
      const u = await passkeyRegister(n, code.trim())
      setUser(u); close()
      if (hasData(useStore.getState().S)) { await pushState(); useUI.getState().toast(t('Profile created, and this device’s data moved into it')) }
      else { await pullState(); useUI.getState().toast(t('Welcome, {0}', u.name)) }
    } catch (e) { if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') useUI.getState().toast(passkeyError(e, t('Registration failed'))) }
  }
  const choose = pwOn && webauthnOK() && <>
    <Segmented options={[{ value: 'passkey', label: t('Passkey'), icon: 'fingerprint' }, { value: 'password', label: t('Password'), icon: 'key' }]}
      value={how} onChange={setHow} />
    <div style={{ height: 12 }} />
  </>
  if (pwOn && how === 'password') return <>
    <h3>{t('Create your profile')}</h3>
    {choose}
    <div className="muted small" style={{ marginBottom: 14 }}>{t('Pick a name and a password. You sign in with both.')}</div>
    <PasswordRegisterForm close={close} inviteOnly={inviteOnly} name={name} setName={setName} code={code} setCode={setCode} />
  </>
  return <>
    <h3>{t('Create your profile')}</h3>
    {choose}
    <div className="muted small" style={{ marginBottom: 14 }}>{t('Pick a name, then confirm with {0}. The passkey lives on your device, so no password needed.', bio())}</div>
    <input ref={ref} className="input" placeholder={t('Your name')} maxLength={40} value={name} onChange={e => setName(e.target.value)} />
    {inviteOnly && <>
      <div style={{ height: 10 }} />
      <input className="input" placeholder={t('Invite code')} maxLength={40} value={code}
        onChange={e => setCode(e.target.value.toUpperCase())} style={{ letterSpacing: '.14em', fontWeight: 600, textAlign: 'center' }} />
      <div className="dim small" style={{ marginTop: 6 }}>{t('This app is invite-only. Enter the code you were given.')}</div>
    </>}
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={go}>{t('Create passkey')}</Button>
  </>
}

export default function Login() {
  const { setUser, adoptProfile, setGuest } = useStore()
  const config = useStore(s => s.config)
  const sync = useStore(s => s.sync)
  const canGuest = guestAllowed(config)
  const pwOn = passwordOn(config)
  const register = () => useUI.getState().openSheet(close => <RegisterSheet close={close} />)
  // Sign in with the identity provider (OIDC): first where the server offers it, the only button
  // with OIDC_ONLY, where passkeys are left for admins one tap further down.
  const sso = oidcOn(config)
  const ssoOnly = oidcOnly(config)
  const label = oidcLabel(config)
  const [ssoBack] = useState(() => oidcArrival()?.error || null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => { if (ssoBack) clearOidcArrival() }, [ssoBack])
  // Back from the provider with the browser's back button: the page comes out of the cache as it
  // was left, so the button wakes up again.
  useEffect(() => { const f = () => setLeaving(false); window.addEventListener('pageshow', f); return () => window.removeEventListener('pageshow', f) }, [])
  const ssoGo = () => { setLeaving(true); startWebSignIn() }
  const ssoButton = sso && <Button variant="primary" icon="shield" onClick={ssoGo} disabled={leaving} aria-busy={leaving || undefined}>
    {leaving ? t('Off to {0}…', label) : t('Sign in with {0}', label)}
  </Button>
  const ssoNote = ssoBack && ssoBack !== 'cancelled' && <div className="card small" role="alert" style={{ textAlign: 'start', marginBottom: 14, color: 'var(--red)' }}>{oidcErrorText(ssoBack, label)}</div>
  const signIn = async () => {
    try { const u = await passkeyLogin(); setUser(u, { adopt: true }); await adoptProfile(askAddDeviceData); useUI.getState().toast(t('Welcome back, {0}', u.name)) }
    catch (e) { if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') useUI.getState().toast(passkeyError(e, t('Sign-in failed'))) }
  }
  const head = <WelcomeHero />
  // The server ended this browser's session: say so where the way back in is, not in a banner.
  const authLine = sync?.status === 'auth' && <div className="muted small" role="status" style={{ marginBottom: 14 }}>{connectionView(sync).banner}</div>
  const guestButton = canGuest && <Button variant="ghost" className="dim" onClick={() => setGuest(true)}>{t('Continue as guest')}</Button>

  // Demo build: no backend to sign in against — the only way in is the local guest profile.
  if (DEMO) return (
    <div className="narrow ob ob-w">
      {head}
      <div className="ob-card">
        <Button variant="primary" icon="play" onClick={() => setGuest(true)}>{t('Start the demo')}</Button>
        <div className="card small muted ob-note" style={{ marginTop: 16 }}>
          {t('This demo runs entirely in your browser on example data. Nothing is sent anywhere. Passkey sign-in and sync across your devices come with the openGym server, which you get by self-hosting it.')}
        </div>
        <div className="dim small" style={{ lineHeight: 1.6 }}>
          <a href={REPO} target="_blank" rel="noopener">{t('Self-host it in a minute →')}</a>
        </div>
      </div>
    </div>
  )

  const canPk = webauthnOK()
  const pk = variant => <Button key="pk" variant={variant} icon="fingerprint" onClick={signIn}>{t('Sign in with a passkey')}</Button>
  const pw = variant => <Button key="pw" variant={variant} icon="key" onClick={() => openPasswordSignIn()}>{t('Sign in with password')}</Button>
  // The one big button: the identity provider where there is one, else a passkey, else (a browser
  // or address that cannot make passkeys) the password.
  const primary = sso ? ssoButton : canPk ? pk('primary') : pwOn ? pw('primary') : null
  const hasAccounts = canPk || pwOn
  const other = ssoOnly
    // The break-glass way: an admin's passkey still works when the provider is down.
    ? [canPk && <Button key="admin" variant="ghost" icon="fingerprint" onClick={signIn}>{t('Admin? Use your passkey')}</Button>]
    : [
      sso && canPk && pk(),
      (sso || canPk) && pwOn && pw(),
      // Already signed in on another device: a code from there gives this one a passkey of its
      // own (#95), instead of a new, empty profile.
      canPk && <Button key="link" variant="ghost" onClick={openDeviceLinkRedeem}>{t('Use a code from your other device')}</Button>,
      // No device signs you in any more (#584): what to try, and where a recovery code goes.
      hasAccounts && <Button key="lost" variant="ghost" onClick={openLostAccess}>{t('Lost access?')}</Button>,
    ]

  return (
    <div className="narrow ob ob-w">
      {head}
      <div className="ob-card">
        {ssoNote}
        {authLine}
        {!ssoOnly && !canPk && pwOn && <div className="card small muted ob-note">{t("This browser doesn't support passkeys. Sign in with your name and password instead.")}</div>}
        {!ssoOnly && !sso && !hasAccounts && <div className="card small muted ob-note">{canGuest
          ? t("This browser doesn't do passkeys, but you can still use openGym locally on this device.")
          // Without passkeys and without the guest entrance there is no way in from this browser,
          // so say that plainly instead of offering a local profile that cannot be created.
          : t("This browser doesn't support passkeys, and this instance requires an account. Try a browser or device with passkey support.")}</div>}
        {primary}
        {/* What a passkey is, in one line, right under the button that uses it. */}
        {!ssoOnly && canPk && <p className="ob-pk">{pwOn ? t('Passkeys use {0}. A password works too, where passkeys do not.', bio()) : t('Passkeys use {0}. No passwords to remember.', bio())}</p>}
        {!ssoOnly && hasAccounts && <div className="ob-sep" role="presentation"><span>{t('New here?')}</span></div>}
        {!ssoOnly && hasAccounts && <Button variant="tonal" icon="plusCircle" onClick={register}>{t('Create a profile')}</Button>}
        {guestButton}
        <OtherWays>{other}</OtherWays>
      </div>
      <div className="dim small ob-foot ob-fine">
        {ssoOnly ? t('This server signs everyone in with {0}. New here? Signing in makes your profile.', label)
          : <>{!canPk && (pwOn ? t('Passkeys use {0}. A password works too, where passkeys do not.', bio()) : t('Passkeys use {0}. No passwords to remember.', bio()))}{!canPk && <br />}{t('Each profile keeps its own plan, workouts & body weight.')}</>}
      </div>
    </div>
  )
}
