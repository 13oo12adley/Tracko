import { inOtherApp, install, isApple, isInstalled, isPhone, useInstall } from '../lib/install'

const Steps = ({ items }: { items: string[] }) => <ol className="mt-1 list-decimal pl-5">{items.map((s) => <li key={s}>{s}</li>)}</ol>

/** Shown only in a browser tab. Disappears once Tracko is opened from its icon. */
export function InstallCard() {
  const state = useInstall()
  if (isInstalled || (!isPhone && state === 'manual')) return null
  return (
    <section aria-label="Install Tracko" className="mb-4 rounded-xl bg-lift p-3">
      {inOtherApp ? (
        <p>You are inside another app’s browser, where your log may not be kept. Open this page in {isApple ? 'Safari' : 'Chrome'} to install Tracko.</p>
      ) : state === 'done' ? (
        <p role="status">Tracko is installed. Close this tab and open it from the new icon.</p>
      ) : isApple ? (
        <>
          <p className="font-semibold">Install Tracko before you log anything</p>
          <Steps items={['Tap the Share button in Safari. It may be under the ••• menu.', 'Choose Add to Home Screen, then Add.', 'Open Tracko from the new icon.']} />
          <p className="mt-1 text-sm text-soft">The installed app keeps its own log, separate from this tab.</p>
        </>
      ) : state === 'manual' ? (
        <>
          <p className="font-semibold">You are in a browser tab</p>
          <p>If Tracko is already installed, open it from its icon. Otherwise open Chrome’s ⋮ menu, tap Add to Home screen, then Install. Do not use Download, which only saves a picture of the page.</p>
        </>
      ) : (
        <>
          <p>Install Tracko to open it from its own icon and use it offline.</p>
          <button className="btn btn-main mt-2 w-full" disabled={state === 'installing'} onClick={install}>{state === 'installing' ? 'Installing…' : 'Install Tracko'}</button>
        </>
      )}
    </section>
  )
}
