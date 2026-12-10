import { autoUpdater as squirrel } from 'electron'
import electronUpdater from 'electron-updater'
import type { Log } from './log'

const CHECK_EVERY = 30 * 60_000
const INSTALL_POLL = 60_000

/**
 * Keeps release builds current with GitHub Releases, like expo-updates: checks
 * on launch and every 30 minutes, downloads silently, then restarts into the
 * update as soon as `idle()` says nothing would be interrupted. An update that
 * is ready but never installed goes in when the app quits.
 * `beforeInstall` runs right before the restart. Returns a stop function.
 */
export function autoUpdate({
  idle,
  beforeInstall,
  log,
}: {
  idle: () => boolean
  beforeInstall: () => void
  log: Log
}) {
  const { autoUpdater } = electronUpdater
  autoUpdater.logger = null
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  let version: string | null = null
  let ready = false
  let stopped = false
  autoUpdater.on('update-available', (info) => {
    version = info.version
    log(`Update ${version} downloading`)
  })
  autoUpdater.on('error', (error) => {
    log(`Update failed: ${error.message}`)
    // Try again at the next check.
    if (!ready) version = null
  })
  // electron-updater downloads the zip, then hands it to Squirrel.Mac, which
  // checks its code signature against this app's before staging it. Only
  // Squirrel's own event means the restart will succeed.
  squirrel.on('update-downloaded', () => {
    log(`Update ${version} ready`)
    ready = true
    install()
  })
  const check = () => {
    // Failures are already logged by the error event.
    if (!version)
      autoUpdater
        .checkForUpdates()
        .then((result) => result?.downloadPromise)
        .catch(() => {})
  }
  const install = () => {
    if (stopped || !ready || !idle()) return
    ready = false
    log(`Installing update ${version}`)
    beforeInstall()
    autoUpdater.quitAndInstall()
  }
  check()
  const checker = setInterval(check, CHECK_EVERY)
  const installer = setInterval(install, INSTALL_POLL)
  return () => {
    stopped = true
    clearInterval(checker)
    clearInterval(installer)
  }
}
