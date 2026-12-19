import { useEffect } from 'react'
import { actions, useV2 } from '../state/store'
import { applyV2ExtrasToDocument, loadV2Extras } from './settings'
import { restoreInstalledPacks } from './plugins'
import { ConsoleDialog } from './dialogs/ConsoleDialog'
import { PluginsDialog } from './dialogs/PluginsDialog'
import { SensorsPanel } from './dialogs/SensorsDialog'
import { MicroPanel } from './dialogs/MicroPanel'
import { CrystalDialog } from './dialogs/CrystalDialog'
import { SettingsDialog } from './dialogs/SettingsDialog'
import { HelpDialog } from './dialogs/HelpDialog'
import { ReportDialog } from './dialogs/ReportDialog'
import { OnboardingDialog } from './dialogs/OnboardingDialog'
import './ecosystem.css'

/**
 * Global ecosystem windows & non-blocking live panels:
 * - Floating live panels: SensorsPanel, MicroPanel, cobalt glass optical status pill
 * - Modals: console | plugins | crystal | settings | help | report | onboarding
 */
export function GlobalDialogs() {
  const dialog = useV2((s) => s.dialog)
  const sensorsPanelOpen = useV2((s) => s.sensorsPanelOpen)
  const microVesselId = useV2((s) => s.microVesselId)
  const crystalOpen = useV2((s) => s.crystalOpen)
  const cobaltGlass = useV2((s) => s.cobaltGlass)

  useEffect(() => {
    applyV2ExtrasToDocument(loadV2Extras())
    restoreInstalledPacks()
  }, [])

  const showSensors = sensorsPanelOpen || dialog === 'sensors'
  const showMicro = microVesselId !== null || dialog === 'micro'
  const showCrystal = crystalOpen || dialog === 'crystal'

  return (
    <>
      {cobaltGlass ? (
        <button
          type="button"
          className="v2-cobaltPill"
          data-v2-role="cobalt-glass-pill"
          aria-label="蓝色钴玻璃已开启，点击关闭"
          onClick={() => actions.toggleCobaltGlass()}
        >
          <span className="v2-cobaltDot" aria-hidden="true" />
          蓝色钴玻璃已开启 · 点击关闭
        </button>
      ) : null}

      {showMicro && <MicroPanel />}
      {showSensors && <SensorsPanel />}

      {dialog === 'console' && <ConsoleDialog />}
      {dialog === 'plugins' && <PluginsDialog />}
      {showCrystal && <CrystalDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'help' && <HelpDialog />}
      {dialog === 'report' && <ReportDialog />}
      {dialog === 'onboarding' && <OnboardingDialog />}
    </>
  )
}

export default GlobalDialogs
