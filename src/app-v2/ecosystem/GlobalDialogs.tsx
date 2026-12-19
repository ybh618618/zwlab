import { useEffect, useState } from 'react'
import { useV2 } from '../state/store'
import { applyV2ExtrasToDocument, loadV2Extras, normalizeV2Extras, V2_EXTRAS_EVENT, type V2Extras } from './settings'
import { restoreInstalledPacks } from './plugins'
import { ConsoleDialog } from './dialogs/ConsoleDialog'
import { TasksDialog } from './dialogs/TasksDialog'
import { PluginsDialog } from './dialogs/PluginsDialog'
import { SensorsDialog } from './dialogs/SensorsDialog'
import { SettingsDialog } from './dialogs/SettingsDialog'
import { HelpDialog } from './dialogs/HelpDialog'
import { ReportDialog } from './dialogs/ReportDialog'
import { OnboardingDialog } from './dialogs/OnboardingDialog'
import './ecosystem.css'

/**
 * Global v2 dialogs: render one modal according to useV2().dialog.
 * Supported: console | tasks | plugins | sensors | settings | help | report | onboarding.
 */
export function GlobalDialogs() {
  const dialog = useV2((s) => s.dialog)
  const [extras, setExtras] = useState<V2Extras>(() => loadV2Extras())

  useEffect(() => {
    applyV2ExtrasToDocument(loadV2Extras())
    restoreInstalledPacks()
    const onExtras = (event: Event) => {
      setExtras(normalizeV2Extras((event as CustomEvent<V2Extras>).detail))
    }
    window.addEventListener(V2_EXTRAS_EVENT, onExtras as EventListener)
    return () => window.removeEventListener(V2_EXTRAS_EVENT, onExtras as EventListener)
  }, [])

  return (
    <>
      {extras.cobaltGlass ? <div className="v2-cobaltGlass" aria-hidden="true" data-v2-role="cobalt-glass" /> : null}
      {dialog === 'console' && <ConsoleDialog />}
      {dialog === 'tasks' && <TasksDialog />}
      {dialog === 'plugins' && <PluginsDialog />}
      {dialog === 'sensors' && <SensorsDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'help' && <HelpDialog />}
      {dialog === 'report' && <ReportDialog />}
      {dialog === 'onboarding' && <OnboardingDialog />}
    </>
  )
}

export default GlobalDialogs
