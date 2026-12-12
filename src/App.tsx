import React, { useEffect, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Cloud,
  EyeOff,
  FolderOpen,
  FolderSync,
  Gamepad2,
  HardDrive,
  ImagePlus,
  Laptop,
  LayoutGrid,
  Link2,
  Link2Off,
  List,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react'
import {
  AppConfig,
  AutoDetectedSaveMatch,
  CloudProvider,
  DetectedGameSaveItem,
  SyncMetadata,
  SyncProgressEvent,
  UpdateCheckResult,
  UpdateProgressEvent,
} from './types'
import { CreateSyncModal } from './components/CreateSyncModal'
import { IgnoreFilesModal } from './components/IgnoreFilesModal'
import { UpdateModal } from './components/UpdateModal'
import { CoverPickerModal } from './components/CoverPickerModal'
import { useLang } from './i18n'

const ALL_PROVIDERS: CloudProvider[] = ['gdrive', 'dropbox', 'onedrive']

const PROVIDER_META: Record<
  CloudProvider,
  {
    label: string
    shortDesc: string
    badgeColor: string
    accentText: string
  }
> = {
  gdrive: {
    label: 'Google Drive',
    shortDesc: 'Sincronización directa con tu unidad de Google Drive',
    badgeColor: 'from-sky-500/25 to-blue-600/25 border-sky-400/40 text-sky-300',
    accentText: 'text-sky-400',
  },
  dropbox: {
    label: 'Dropbox',
    shortDesc: 'Sincronización rápida con tus carpetas de Dropbox',
    badgeColor: 'from-indigo-500/25 to-sky-500/25 border-indigo-400/40 text-indigo-300',
    accentText: 'text-indigo-400',
  },
  onedrive: {
    label: 'OneDrive',
    shortDesc: 'Sincronización con tu nube de Microsoft OneDrive',
    badgeColor: 'from-blue-500/25 to-cyan-500/25 border-cyan-400/40 text-cyan-300',
    accentText: 'text-cyan-400',
  },
}

const ProviderIcon: React.FC<{ provider: CloudProvider; className?: string }> = ({
  provider,
  className = 'w-5 h-5',
}) => {
  if (provider === 'gdrive') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className}>
        <path
          d="M8.5 3.5L15.5 3.5L22 14.5L15 14.5L8.5 3.5Z"
          fill="#FFC107"
        />
        <path
          d="M2 14.5L8.5 3.5L12 9.5L5.5 20.5L2 14.5Z"
          fill="#00AC47"
        />
        <path
          d="M5.5 20.5L22 14.5L18.5 20.5L5.5 20.5Z"
          fill="#2684FC"
        />
      </svg>
    )
  }
  if (provider === 'dropbox') {
    return (
      <svg viewBox="0 0 24 24" fill="#0061FF" className={className}>
        <path d="M6.5 3L1 6.6L6.5 10.2L12 6.6L6.5 3ZM17.5 3L12 6.6L17.5 10.2L23 6.6L17.5 3ZM1 13.8L6.5 17.4L12 13.8L6.5 10.2L1 13.8ZM17.5 10.2L12 13.8L17.5 17.4L23 13.8L17.5 10.2ZM6.5 18.7L12 22.3L17.5 18.7L12 15.1L6.5 18.7Z" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" fill="#0078D4" className={className}>
      <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4C9.11 4 6.6 5.64 5.35 8.04C2.34 8.36 0 10.91 0 14C0 17.31 2.69 20 6 20H19C21.76 20 24 17.76 24 15C24 12.36 21.95 10.22 19.35 10.04Z" />
    </svg>
  )
}

export const App: React.FC = () => {
  const [lang, setLang, tr] = useLang()
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [metadatas, setMetadatas] = useState<SyncMetadata[]>([])
  const [loadingInit, setLoadingInit] = useState(true)
  const [loadingSyncs, setLoadingSyncs] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [progress, setProgress] = useState<SyncProgressEvent | null>(null)
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  const [loggingInProvider, setLoggingInProvider] = useState<CloudProvider | null>(null)
  const [hasEnteredDashboard, setHasEnteredDashboard] = useState(false)

  const [deviceNameInput, setDeviceNameInput] = useState('')
  const [editingDevice, setEditingDevice] = useState(false)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [createModalProvider, setCreateModalProvider] = useState<CloudProvider>('gdrive')
  const [editingIgnoreSync, setEditingIgnoreSync] = useState<SyncMetadata | null>(null)
  const [editingCoverSync, setEditingCoverSync] = useState<SyncMetadata | null>(null)
  const [editingGameSyncId, setEditingGameSyncId] = useState<string | null>(null)

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [activeSection, setActiveSection] = useState<'files' | 'games'>('files')
  const [theme, setTheme] = useState<'liquid' | 'flat-red' | 'material'>('liquid')
  const [closeBehavior, setCloseBehavior] = useState<'tray' | 'quit'>('tray')
  const [updateChannel, setUpdateChannel] = useState<'stable' | 'dev-previews'>('stable')
  const [launchOnStartup, setLaunchOnStartup] = useState<boolean>(false)
  const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null)
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false)
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null)

  // Estados del menú sobrepuesto de Saves de Videojuegos (PC, Emuladores y SteamGridDB)
  const [isGameScannerOpen, setIsGameScannerOpen] = useState(false)
  const [gameScannerStep, setGameScannerStep] = useState<'select' | 'configure'>('select')
  const [scanningGames, setScanningGames] = useState(false)
  const [detectedGames, setDetectedGames] = useState<DetectedGameSaveItem[]>([])
  const [gameSearchQuery, setGameSearchQuery] = useState('')
  const [gameScannerSourceFilter, setGameScannerSourceFilter] = useState<'all' | 'pc' | 'emulators'>('all')
  const [isCloudSyncsModalOpen, setIsCloudSyncsModalOpen] = useState(false)
  const [cloudSyncSearchQuery, setCloudSyncSearchQuery] = useState('')
  const [cloudGameStep, setCloudGameStep] = useState<'select' | 'configure'>('select')
  const [selectedCloudGameIds, setSelectedCloudGameIds] = useState<string[]>([])
  const [syncingCloudGameId, setSyncingCloudGameId] = useState<string | null>(null)
  const [selectedGameIds, setSelectedGameIds] = useState<string[]>([])
  const [gameProviderChoices, setGameProviderChoices] = useState<Record<string, CloudProvider>>({})
  const [syncingGameId, setSyncingGameId] = useState<string | null>(null)
  const [syncedGameIds, setSyncedGameIds] = useState<Record<string, CloudProvider>>({})

  // Auto-detección de rutas locales en otro dispositivo para saves sin vincular
  const [autoSaveMatches, setAutoSaveMatches] = useState<Record<string, AutoDetectedSaveMatch>>({})
  const [scanningAutoPaths, setScanningAutoPaths] = useState(false)
  const [manualPathInputs, setManualPathInputs] = useState<Record<string, string>>({})

  const connectedServices: Record<CloudProvider, boolean> = config?.connectedServices || {
    gdrive: Boolean(config?.isConnected),
    dropbox: false,
    onedrive: false,
  }
  const activeProviders = ALL_PROVIDERS.filter((p) => connectedServices[p])
  const isAuthenticated = activeProviders.length > 0

  useEffect(() => {
    document.body.classList.remove('theme-light', 'theme-dark', 'theme-liquid', 'theme-flat-red', 'theme-material')
    document.body.classList.add(
      theme === 'flat-red' ? 'theme-flat-red' : theme === 'material' ? 'theme-material' : 'theme-liquid'
    )
  }, [theme])

  // Si el usuario desconecta todos los servicios, volver a la pantalla de inicio de sesión
  useEffect(() => {
    if (!loadingInit && !isAuthenticated) {
      setHasEnteredDashboard(false)
    }
  }, [loadingInit, isAuthenticated])

  const showBanner = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text })
    if (type === 'success') {
      setTimeout(() => {
        setStatusMessage((prev) => (prev?.text === text ? null : prev))
      }, 6000)
    }
  }

  const runAutoSavePathScan = async (
    metasList: SyncMetadata[],
    cfgOverride?: AppConfig | null
  ) => {
    const activeCfg = cfgOverride ?? config
    const unlinkedGames = metasList.filter(
      (m) => Boolean(m.isGameSave) && !activeCfg?.localMappings[m.id]?.localPath
    )
    if (unlinkedGames.length === 0) {
      setAutoSaveMatches({})
      return
    }
    setScanningAutoPaths(true)
    try {
      const found = await window.syncApi.findAutoSavePaths(unlinkedGames)
      setAutoSaveMatches(found || {})
    } catch {
      // ignore auto-scan errors
    } finally {
      setScanningAutoPaths(false)
    }
  }

  const refreshMetadatas = async (cfgOverride?: AppConfig | null) => {
    setLoadingSyncs(true)
    try {
      const list = await window.syncApi.listSyncMetadatas()
      setMetadatas(list)
      runAutoSavePathScan(list, cfgOverride)
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error ? err.message : 'Error al leer las metadatas de tus servicios en la nube'
      )
    } finally {
      setLoadingSyncs(false)
    }
  }

  useEffect(() => {
    const unsubscribeProgress = window.syncApi.onProgress((ev) => {
      if (!ev) {
        setProgress(null)
        window.syncApi.getConfig().then((cfg) => setConfig(cfg)).catch(() => {})
        refreshMetadatas().catch(() => {})
        return
      }
      setProgress(ev)
    })
    const unsubscribeUpdate = window.syncApi.onUpdateProgress((ev) => {
      setUpdateProgress(ev)
    })

    window.syncApi
      .checkForUpdates()
      .then((res) => {
        if (res && res.hasUpdate) {
          setUpdateInfo(res)
        }
      })
      .catch(() => {})

    ;(async () => {
      try {
        const cfg = await window.syncApi.getConfig()
        setConfig(cfg)
        setDeviceNameInput(cfg.deviceName)
        if (cfg.viewMode) setViewMode(cfg.viewMode)
        if (cfg.theme === 'flat-red' || cfg.theme === 'liquid' || cfg.theme === 'material') setTheme(cfg.theme)
        if (cfg.closeBehavior === 'tray' || cfg.closeBehavior === 'quit') {
          setCloseBehavior(cfg.closeBehavior)
        }
        if (cfg.platform === 'win32' && cfg.updateChannel === 'dev-previews') {
          setUpdateChannel('dev-previews')
        } else {
          setUpdateChannel('stable')
        }
        setLaunchOnStartup(Boolean(cfg.platform === 'win32' && cfg.launchOnStartup))

        const anyConnected =
          cfg.isConnected ||
          Boolean(
            cfg.connectedServices &&
              Object.values(cfg.connectedServices).some(Boolean)
          )

        if (anyConnected) {
          setHasEnteredDashboard(true)
          await refreshMetadatas(cfg)
        } else {
          setHasEnteredDashboard(false)
        }
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingInit(false)
      }
    })()

    return () => {
      unsubscribeProgress()
      unsubscribeUpdate()
    }
  }, [])

  const handleChangeViewMode = async (mode: 'grid' | 'list') => {
    setViewMode(mode)
    const updated = await window.syncApi.setPreferences({ viewMode: mode })
    setConfig(updated)
  }

  const handleChangeTheme = async (nextTheme: 'liquid' | 'flat-red' | 'material') => {
    setTheme(nextTheme)
    const updated = await window.syncApi.setPreferences({ theme: nextTheme })
    setConfig(updated)
  }

  const handleChangeUpdateChannel = async (nextChannel: 'stable' | 'dev-previews') => {
    if (config?.platform !== 'win32') return
    setUpdateChannel(nextChannel)
    const updated = await window.syncApi.setPreferences({ updateChannel: nextChannel })
    setConfig(updated)
    try {
      const res = await window.syncApi.checkForUpdates()
      if (res && res.hasUpdate) {
        setUpdateInfo(res)
        setIsUpdateModalOpen(true)
      } else {
        setUpdateInfo(null)
        showBanner(
          'success',
          nextChannel === 'dev-previews'
            ? tr('Switched to Dev Previews channel (already up to date).', 'Cambiado al canal Dev Previews (ya estás al día).')
            : tr('Switched to Stable channel (already up to date).', 'Cambiado al canal Estable (ya estás al día).')
        )
      }
    } catch {
      // ignore check error
    }
  }

  const handlePickGameExecutable = async (sync: SyncMetadata) => {
    const exePath = await window.syncApi.pickGameExecutable()
    if (!exePath) return
    try {
      const updated = await window.syncApi.setGameExecutable(sync.id, exePath)
      setConfig(updated)
      showBanner(
        'success',
        tr(
          `Executable attached to "${sync.name}".`,
          `Ejecutable adjuntado a "${sync.name}".`
        )
      )
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error ? err.message : tr('Could not attach executable.', 'No se pudo adjuntar el ejecutable.')
      )
    }
  }

  const handleRemoveGameExecutable = async (sync: SyncMetadata) => {
    try {
      const updated = await window.syncApi.setGameExecutable(sync.id, null)
      setConfig(updated)
      showBanner(
        'success',
        tr(
          `Executable removed from "${sync.name}".`,
          `Ejecutable eliminado de "${sync.name}".`
        )
      )
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error ? err.message : tr('Could not remove executable.', 'No se pudo quitar el ejecutable.')
      )
    }
  }

  const handleToggleGameAutoSync = async (
    sync: SyncMetadata,
    field: 'autoPullOnLaunch' | 'autoPushOnExit',
    nextValue: boolean
  ) => {
    try {
      const updated = await window.syncApi.setGameAutoSync(sync.id, { [field]: nextValue })
      setConfig(updated)
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error ? err.message : tr('Could not update auto-sync option.', 'No se pudo actualizar la opción.')
      )
    }
  }

  const handleAutoDetectSinglePath = async (sync: SyncMetadata) => {
    setBusyAction(`autodetect-${sync.id}`)
    try {
      const found = await window.syncApi.findAutoSavePaths([sync])
      const match = found?.[sync.id]
      if (match?.localPath) {
        setAutoSaveMatches((prev) => ({ ...prev, [sync.id]: match }))
        setManualPathInputs((prev) => ({ ...prev, [sync.id]: match.localPath }))
        showBanner(
          'success',
          tr(
            `Path detected for "${sync.name}": ${match.localPath}`,
            `Ruta detectada para "${sync.name}": ${match.localPath}`
          )
        )
      } else {
        showBanner(
          'error',
          tr(
            `Could not automatically detect a save path for "${sync.name}".`,
            `No se pudo autodetectar una ruta de guardado para "${sync.name}".`
          )
        )
      }
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error ? err.message : tr('Auto-detection failed.', 'Error al autodetectar la ruta.')
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleChangeCloseBehavior = async (nextBehavior: 'tray' | 'quit') => {
    setCloseBehavior(nextBehavior)
    const updated = await window.syncApi.setPreferences({ closeBehavior: nextBehavior })
    setConfig(updated)
  }

  const handleChangeLaunchOnStartup = async (enabled: boolean) => {
    if (config?.platform !== 'win32') return
    setLaunchOnStartup(enabled)
    const updated = await window.syncApi.setPreferences({ launchOnStartup: enabled })
    setConfig(updated)
  }

  const handleLoginWithProvider = async (provider: CloudProvider) => {
    setLoggingInProvider(provider)
    setStatusMessage(null)
    const label = PROVIDER_META[provider].label
    try {
      const updatedCfg = await window.syncApi.login(provider)
      setConfig(updatedCfg)
      setDeviceNameInput(updatedCfg.deviceName)
      showBanner('success', `¡Sesión iniciada en ${label} con éxito mediante rclone!`)
      await refreshMetadatas(updatedCfg)
    } catch (err: unknown) {
      const freshCfg = await window.syncApi.getConfig()
      setConfig(freshCfg)
      const msg = err instanceof Error ? err.message : `No se completó el inicio de sesión en ${label}`
      if (!msg.toLowerCase().includes('cancelado')) {
        showBanner('error', msg)
      }
    } finally {
      setLoggingInProvider(null)
      setProgress(null)
    }
  }

  const handleCancelLogin = async () => {
    const cfg = await window.syncApi.cancelLogin()
    setConfig(cfg)
    setLoggingInProvider(null)
    setStatusMessage(null)
  }

  const handleLogoutProvider = async (provider: CloudProvider) => {
    const label = PROVIDER_META[provider].label
    const cfg = await window.syncApi.logout(provider)
    setConfig(cfg)
    await refreshMetadatas()
    showBanner('success', `Sesión de ${label} cerrada correctamente.`)
  }

  const handleEnterDashboard = async () => {
    if (!isAuthenticated) return
    setHasEnteredDashboard(true)
    await refreshMetadatas()
  }

  const handleOpenCreateModal = (defaultProv?: CloudProvider) => {
    const chosen =
      defaultProv && connectedServices[defaultProv]
        ? defaultProv
        : activeProviders[0] || 'gdrive'
    setCreateModalProvider(chosen)
    setIsCreateModalOpen(true)
  }

  const handleSaveDeviceName = async () => {
    if (!deviceNameInput.trim()) return
    const cfg = await window.syncApi.setDeviceName(deviceNameInput.trim())
    setConfig(cfg)
    setDeviceNameInput(cfg.deviceName)
    setEditingDevice(false)
    showBanner('success', `Nombre de este dispositivo actualizado a "${cfg.deviceName}".`)
  }

  const handleCreateSync = async (params: {
    provider: CloudProvider
    name: string
    driveFolderPath: string
    driveFolderName: string
    localPath: string
    ignoredPaths?: string[]
    coverImage?: string | null
    isGameSave?: boolean
  }) => {
    setBusyAction('create')
    const label = PROVIDER_META[params.provider]?.label || 'la nube'
    try {
      const { meta, config: updatedConfig } = await window.syncApi.createSync(params)
      setConfig(updatedConfig)
      await refreshMetadatas()
      if (params.isGameSave) {
        setActiveSection('games')
      }
      showBanner(
        'success',
        `Sincronización "${meta.name}" creada en ${label}, archivos subidos a "/${meta.driveFolderPath}" y metadata guardada.`
      )
    } finally {
      setBusyAction(null)
      setProgress(null)
    }
  }

  const runGameSavesScan = async () => {
    setScanningGames(true)
    try {
      const results = await window.syncApi.scanGameSaves()
      setDetectedGames(results)
      const defaultProv = activeProviders[0] || 'gdrive'
      setGameProviderChoices((prev) => {
        const next = { ...prev }
        for (const g of results) {
          if (!next[g.id] || !connectedServices[next[g.id]]) {
            next[g.id] = defaultProv
          }
        }
        return next
      })
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error
          ? err.message
          : 'No se pudo escanear los saves de videojuegos y emuladores'
      )
    } finally {
      setScanningGames(false)
    }
  }

  const handleOpenGameScanner = () => {
    setIsGameScannerOpen(true)
    setGameScannerStep('select')
    setGameScannerSourceFilter('all')
    setGameSearchQuery('')
    if (detectedGames.length === 0 && !scanningGames) {
      runGameSavesScan()
    }
  }

  const handleOpenCloudModal = () => {
    setIsCloudSyncsModalOpen(true)
    setCloudSyncSearchQuery('')
    setCloudGameStep('select')
    setSelectedCloudGameIds([])
  }

  const handleToggleCloudGameSelect = (syncId: string) => {
    setSelectedCloudGameIds((prev) =>
      prev.includes(syncId) ? prev.filter((id) => id !== syncId) : [...prev, syncId]
    )
  }

  const handleFinishCloudGamesPull = async () => {
    const selected = unlinkedCloudGames.filter((m) => selectedCloudGameIds.includes(m.id))
    if (selected.length === 0) {
      setIsCloudSyncsModalOpen(false)
      return
    }

    setBusyAction('cloud-games-batch')
    setStatusMessage(null)
    let linkedCount = 0
    const errors: string[] = []

    try {
      for (const sync of selected) {
        const manual = (manualPathInputs[sync.id] || '').trim()
        const auto = autoSaveMatches[sync.id]?.localPath || ''
        const targetPath = manual || auto
        if (!targetPath) {
          errors.push(`${sync.name}: ${tr('Missing local path', 'Falta asignar ruta local')}`)
          continue
        }

        setSyncingCloudGameId(sync.id)
        try {
          await window.syncApi.assignLocalFolder(sync.id, targetPath)
          const pullRes = await window.syncApi.pullSync(sync.id)
          setConfig(pullRes.config)
          linkedCount++
        } catch (err: unknown) {
          errors.push(`${sync.name}: ${err instanceof Error ? err.message : 'Error'}`)
        }
      }

      await refreshMetadatas()
      if (errors.length === 0) {
        setSelectedCloudGameIds([])
        setIsCloudSyncsModalOpen(false)
        showBanner(
          'success',
          tr(
            `Linked and pulled ${linkedCount} game(s) successfully!`,
            `¡Se vincularon y descargaron ${linkedCount} juego(s) correctamente!`
          )
        )
      } else {
        showBanner('error', `${tr('Linked', 'Vinculados')}: ${linkedCount}. ${errors.join(' | ')}`)
      }
    } finally {
      setSyncingCloudGameId(null)
      setBusyAction(null)
      setProgress(null)
    }
  }

  const handleToggleGameSelect = (gameId: string) => {
    setSelectedGameIds((prev) =>
      prev.includes(gameId) ? prev.filter((id) => id !== gameId) : [...prev, gameId]
    )
  }

  const handleSyncAllSelectedGames = async () => {
    const gamesToSync = detectedGames.filter((g) => selectedGameIds.includes(g.id))
    if (gamesToSync.length === 0) {
      setIsGameScannerOpen(false)
      return
    }

    setBusyAction('game-sync-batch')
    setStatusMessage(null)
    let syncedCount = 0
    const errors: string[] = []

    try {
      for (const game of gamesToSync) {
        const chosenProvider =
          gameProviderChoices[game.id] && connectedServices[gameProviderChoices[game.id]]
            ? gameProviderChoices[game.id]
            : activeProviders[0] || 'gdrive'

        setSyncingGameId(game.id)
        try {
          const existingUnlinkedCloudMeta = metadatas.find(
            (m) =>
              Boolean(m.isGameSave) &&
              m.name.toLowerCase() === game.name.toLowerCase() &&
              !config?.localMappings[m.id]?.localPath
          )

          if (existingUnlinkedCloudMeta) {
            await window.syncApi.assignLocalFolder(existingUnlinkedCloudMeta.id, game.localPath)
            const pullRes = await window.syncApi.pullSync(existingUnlinkedCloudMeta.id)
            setConfig(pullRes.config)
            setSyncedGameIds((prev) => ({
              ...prev,
              [game.id]: existingUnlinkedCloudMeta.provider || chosenProvider,
            }))
          } else {
            const { config: updatedCfg } = await window.syncApi.createGameSaveSync({
              provider: chosenProvider,
              name: game.name,
              localPath: game.localPath,
              ignoredPaths: game.ignoredPaths,
              coverUrl: game.coverUrl || null,
              thumbUrl: game.thumbUrl || null,
              emulatorName: game.emulatorName || null,
              systemName: game.systemName || null,
            })
            setConfig(updatedCfg)
            setSyncedGameIds((prev) => ({
              ...prev,
              [game.id]: chosenProvider,
            }))
          }
          syncedCount++
        } catch (err: unknown) {
          errors.push(
            `${game.name}: ${err instanceof Error ? err.message : 'Error al sincronizar'}`
          )
        }
      }

      await refreshMetadatas()
      setActiveSection('games')

      if (errors.length === 0) {
        setSelectedGameIds([])
        setIsGameScannerOpen(false)
        showBanner(
          'success',
          `¡Se sincronizaron ${syncedCount} videojuego(s) correctamente en /SyncSeinen_games_saves!`
        )
      } else {
        showBanner(
          'error',
          `Se sincronizaron ${syncedCount} de ${gamesToSync.length}. Errores: ${errors.join(' | ')}`
        )
      }
    } finally {
      setSyncingGameId(null)
      setBusyAction(null)
      setProgress(null)
    }
  }

  const handleChangeCoverForSync = (sync: SyncMetadata) => {
    setEditingCoverSync(sync)
  }

  const handleApplyCoverForSync = async (sync: SyncMetadata, dataUrl: string) => {
    setBusyAction(`cover-${sync.id}`)
    try {
      const { meta, config: updatedCfg } = await window.syncApi.updateCoverImage(sync.id, dataUrl)
      setConfig(updatedCfg)
      setMetadatas((prev) => prev.map((m) => (m.id === meta.id ? meta : m)))
      showBanner(
        'success',
        `Carátula actualizada en la metadata de "${meta.name}". Ahora se verá en todos tus dispositivos.`
      )
    } catch (err: unknown) {
      showBanner('error', err instanceof Error ? err.message : 'No se pudo actualizar la carátula')
    } finally {
      setBusyAction(null)
    }
  }

  const handleRemoveCoverForSync = async (sync: SyncMetadata) => {
    setBusyAction(`cover-${sync.id}`)
    try {
      const { meta, config: updatedCfg } = await window.syncApi.updateCoverImage(sync.id, null)
      setConfig(updatedCfg)
      setMetadatas((prev) => prev.map((m) => (m.id === meta.id ? meta : m)))
      showBanner('success', `Carátula eliminada de "${meta.name}".`)
    } catch (err: unknown) {
      showBanner('error', err instanceof Error ? err.message : 'No se pudo quitar la carátula')
    } finally {
      setBusyAction(null)
    }
  }

  const handleSaveIgnoredForSync = async (sync: SyncMetadata, newIgnoredPaths: string[]) => {
    setBusyAction(`ignore-${sync.id}`)
    try {
      const { meta, config: updatedCfg } = await window.syncApi.updateIgnoredPaths(
        sync.id,
        newIgnoredPaths
      )
      setConfig(updatedCfg)
      setMetadatas((prev) => prev.map((m) => (m.id === meta.id ? meta : m)))
      showBanner(
        'success',
        `Lista de archivos ignorados actualizada para "${meta.name}" (${newIgnoredPaths.length} ruta(s) ignorada(s)).`
      )
    } catch (err: unknown) {
      showBanner('error', err instanceof Error ? err.message : 'Error al guardar archivos ignorados')
    } finally {
      setBusyAction(null)
    }
  }

  const handleAssignLocalFolderAndPull = async (sync: SyncMetadata, autoPull: boolean) => {
    const picked = await window.syncApi.pickLocalFolder()
    if (!picked) return

    setBusyAction(`assign-${sync.id}`)
    try {
      const updatedCfg = await window.syncApi.assignLocalFolder(sync.id, picked)
      setConfig(updatedCfg)
      if (autoPull) {
        const res = await window.syncApi.pullSync(sync.id)
        setConfig(res.config)
        await refreshMetadatas(res.config)
        showBanner(
          'success',
          `Directorio asignado y archivos descargados con rclone (Pull) en "${picked}".`
        )
      } else {
        showBanner('success', `Directorio local asignado a "${sync.name}": ${picked}`)
      }
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error ? err.message : 'Error al vincular carpeta y descargar archivos'
      )
    } finally {
      setBusyAction(null)
      setProgress(null)
    }
  }

  const handleAutoPullWithDetectedPath = async (
    sync: SyncMetadata,
    match: AutoDetectedSaveMatch
  ) => {
    setBusyAction(`assign-${sync.id}`)
    setStatusMessage(null)
    try {
      const updatedCfg = await window.syncApi.assignLocalFolder(sync.id, match.localPath)
      setConfig(updatedCfg)
      const res = await window.syncApi.pullSync(sync.id)
      setConfig(res.config)
      await refreshMetadatas(res.config)
      showBanner(
        'success',
        `Sincronización automática (Pull) completada para "${sync.name}" en "${match.localPath}".`
      )
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error
          ? err.message
          : `Error al sincronizar automáticamente "${sync.name}"`
      )
    } finally {
      setBusyAction(null)
      setProgress(null)
    }
  }

  const handleBrowseManualPath = async (sync: SyncMetadata) => {
    const picked = await window.syncApi.pickLocalFolder()
    if (!picked) return
    setManualPathInputs((prev) => ({
      ...prev,
      [sync.id]: picked,
    }))
  }

  const handleLinkManualPathAndPull = async (sync: SyncMetadata, autoPull: boolean) => {
    let targetPath = (manualPathInputs[sync.id] || '').trim()
    if (!targetPath) {
      const picked = await window.syncApi.pickLocalFolder()
      if (!picked) return
      targetPath = picked
      setManualPathInputs((prev) => ({ ...prev, [sync.id]: picked }))
    }

    setBusyAction(`assign-${sync.id}`)
    setStatusMessage(null)
    try {
      const updatedCfg = await window.syncApi.assignLocalFolder(sync.id, targetPath)
      setConfig(updatedCfg)
      if (autoPull) {
        const res = await window.syncApi.pullSync(sync.id)
        setConfig(res.config)
        await refreshMetadatas(res.config)
        showBanner(
          'success',
          `Ruta vinculada y archivos descargados (Pull) en "${targetPath}".`
        )
      } else {
        showBanner('success', `Ruta local asignada a "${sync.name}": ${targetPath}`)
      }
    } catch (err: unknown) {
      showBanner(
        'error',
        err instanceof Error ? err.message : 'Error al vincular la ruta ingresada'
      )
    } finally {
      setBusyAction(null)
      setProgress(null)
    }
  }

  const handleUnlinkLocal = async (sync: SyncMetadata) => {
    const updatedCfg = await window.syncApi.unlinkLocalFolder(sync.id)
    setConfig(updatedCfg)
    if (editingGameSyncId === sync.id) {
      setEditingGameSyncId(null)
    }
    showBanner(
      'success',
      tr(
        `Unlinked "${sync.name}" from this device.`,
        `Se desvinculó la ruta local de "${sync.name}" en este dispositivo.`
      )
    )
  }

  const handleDeleteSyncMetadata = async (sync: SyncMetadata) => {
    const providerLabel = PROVIDER_META[sync.provider || 'gdrive']?.label || 'la nube'
    const confirmDelete = window.confirm(
      `¿Eliminar la metadata de la sincronización "${sync.name}"?\n\nNota: Los archivos dentro de la carpeta "/${sync.driveFolderPath}" en tu ${providerLabel} NO se borrarán, únicamente se eliminará el registro en _SyncSeinen_Metadata.`
    )
    if (!confirmDelete) return

    setBusyAction(`delete-${sync.id}`)
    try {
      const updatedCfg = await window.syncApi.deleteSyncMetadata(sync.id)
      setConfig(updatedCfg)
      await refreshMetadatas()
      showBanner('success', `Metadata de sincronización "${sync.name}" eliminada.`)
    } catch (err: unknown) {
      showBanner('error', err instanceof Error ? err.message : 'No se pudo eliminar la metadata')
    } finally {
      setBusyAction(null)
    }
  }

  const handlePushOne = async (sync: SyncMetadata) => {
    setBusyAction(`push-${sync.id}`)
    setStatusMessage(null)
    try {
      const { meta, config: updatedCfg } = await window.syncApi.pushSync(sync.id)
      setConfig(updatedCfg)
      setMetadatas((prev) => prev.map((m) => (m.id === meta.id ? meta : m)))
      showBanner(
        'success',
        `Push completado en "${meta.name}" con rclone (${meta.lastPushedFileCount} archivos subidos por ${meta.lastPushedByDevice}).`
      )
    } catch (err: unknown) {
      showBanner('error', err instanceof Error ? err.message : 'Error durante el Push con rclone')
    } finally {
      setBusyAction(null)
      setProgress(null)
    }
  }

  const handlePullOne = async (sync: SyncMetadata) => {
    setBusyAction(`pull-${sync.id}`)
    setStatusMessage(null)
    try {
      const { meta, config: updatedCfg } = await window.syncApi.pullSync(sync.id)
      setConfig(updatedCfg)
      setMetadatas((prev) => prev.map((m) => (m.id === meta.id ? meta : m)))
      showBanner('success', `Pull completado en "${meta.name}" con rclone.`)
    } catch (err: unknown) {
      showBanner('error', err instanceof Error ? err.message : 'Error durante el Pull con rclone')
    } finally {
      setBusyAction(null)
      setProgress(null)
    }
  }

  const handlePushAll = async (provider?: CloudProvider) => {
    const actionKey = provider ? `push-all-${provider}` : 'push-all'
    const label = provider ? PROVIDER_META[provider].label : 'todos los servicios'
    setBusyAction(actionKey)
    setStatusMessage(null)
    try {
      const res = await window.syncApi.pushAll(provider)
      setConfig(res.config)
      setMetadatas(res.metas)
      showBanner(
        'success',
        `Push en ${label} finalizado: ${res.processedCount} sincronización(es) vinculadas subidas desde ${res.config.deviceName}.`
      )
    } catch (err: unknown) {
      showBanner('error', err instanceof Error ? err.message : `Error al ejecutar Push en ${label}`)
    } finally {
      setBusyAction(null)
      setProgress(null)
    }
  }

  const handlePullAll = async (provider?: CloudProvider) => {
    const actionKey = provider ? `pull-all-${provider}` : 'pull-all'
    const label = provider ? PROVIDER_META[provider].label : 'todos los servicios'
    setBusyAction(actionKey)
    setStatusMessage(null)
    try {
      const res = await window.syncApi.pullAll(provider)
      setConfig(res.config)
      setMetadatas(res.metas)
      showBanner(
        'success',
        `Pull en ${label} finalizado: ${res.processedCount} sincronización(es) vinculadas descargadas en esta PC.`
      )
    } catch (err: unknown) {
      showBanner('error', err instanceof Error ? err.message : `Error al ejecutar Pull en ${label}`)
    } finally {
      setBusyAction(null)
      setProgress(null)
    }
  }

  useEffect(() => {
    const unsubscribeTray = window.syncApi.onTrayAction((action) => {
      if (action === 'pushAll') {
        handlePushAll()
      } else if (action === 'pullAll') {
        handlePullAll()
      }
    })
    return () => {
      unsubscribeTray()
    }
  })

  const formatDate = (iso: string | null | undefined) => {
    if (!iso) return 'Sin registro aún'
    try {
      return new Date(iso).toLocaleString('es-MX', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    } catch {
      return iso
    }
  }

  /**
   * Vista en FILAS de los servicios en la nube (para el menú de Configuración)
   */
  const renderServicesRowsList = () => {
    return (
      <div className="flex flex-col gap-2.5">
        {ALL_PROVIDERS.map((provider) => {
          const info = PROVIDER_META[provider]
          const isConn = Boolean(connectedServices[provider])
          const isThisLoggingIn = loggingInProvider === provider
          const isOtherLoggingIn = loggingInProvider !== null && loggingInProvider !== provider

          return (
            <div
              key={provider}
              className={`rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-4 border transition ${
                isConn
                  ? theme === 'flat-red'
                    ? 'bg-[#18181c] border-red-500 shadow'
                    : 'liquid-glass-sub border-emerald-400/45 shadow'
                  : 'liquid-glass-sub border-white/10'
              }`}
            >
              {/* Izquierda: Icono + Nombre + Estado */}
              <div className="flex items-center gap-3.5 min-w-[220px]">
                <div className="w-10 h-10 rounded-xl liquid-glass flex items-center justify-center flex-shrink-0">
                  <ProviderIcon provider={provider} className="w-5 h-5" />
                </div>
                <div className="text-left">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-extrabold liquid-text-primary">{info.label}</h4>
                    {isConn ? (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        {tr('Signed in', 'Sesión iniciada')}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/5 liquid-text-muted border border-white/10">
                        {tr('Not linked', 'Sin vincular')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs liquid-text-muted mt-0.5">
                    {provider === 'gdrive'
                      ? tr('Direct sync with your Google Drive', 'Sincronización directa con tu unidad de Google Drive')
                      : provider === 'dropbox'
                        ? tr('Fast sync with your Dropbox folders', 'Sincronización rápida con tus carpetas de Dropbox')
                        : tr('Sync with your Microsoft OneDrive cloud', 'Sincronización con tu nube de Microsoft OneDrive')}
                  </p>
                </div>
              </div>

              {/* Derecha: Botón de Acción */}
              <div className="flex items-center gap-2 ml-auto">
                {isThisLoggingIn ? (
                  <div className="flex items-center gap-2">
                    <div className="py-2 px-3 rounded-xl liquid-glass text-sky-400 font-semibold text-xs flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
                      <span>{tr('Authorize in browser...', 'Autoriza en el navegador...')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelLogin}
                      className="py-2 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {tr('Cancel', 'Cancelar')}
                    </button>
                  </div>
                ) : isConn ? (
                  <div className="flex items-center gap-2">
                    <div className="py-2 px-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5" />
                      {tr('Connected', 'Conectado')}
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(loggingInProvider) || Boolean(busyAction)}
                      onClick={() => handleLogoutProvider(provider)}
                      title={tr(`Sign out of ${info.label}`, `Cerrar sesión de ${info.label}`)}
                      className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/30 text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-40"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {tr('Sign out', 'Cerrar sesión')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isOtherLoggingIn || Boolean(busyAction)}
                    onClick={() => handleLoginWithProvider(provider)}
                    className={`py-2 px-4 rounded-xl text-xs font-bold flex items-center gap-2 transition shadow ${
                      theme === 'flat-red'
                        ? 'bg-red-600 hover:bg-red-500 text-white disabled:opacity-40'
                        : 'bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 hover:from-indigo-400 hover:via-sky-400 hover:to-emerald-400 text-white disabled:opacity-40'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {tr('Sign in', 'Iniciar sesión')}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  /**
   * Vista en Tarjetas para la pantalla de bienvenida inicial
   */
  const renderOnboardingServiceCards = () => {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {ALL_PROVIDERS.map((provider) => {
          const info = PROVIDER_META[provider]
          const isConn = Boolean(connectedServices[provider])
          const isThisLoggingIn = loggingInProvider === provider
          const isOtherLoggingIn = loggingInProvider !== null && loggingInProvider !== provider

          return (
            <div
              key={provider}
              className={`rounded-2xl p-4 flex flex-col justify-between gap-4 border transition ${
                isConn
                  ? theme === 'flat-red'
                    ? 'bg-[#18181c] border-red-500 shadow-lg'
                    : 'liquid-glass-sub border-emerald-400/50 shadow-lg shadow-emerald-500/10'
                  : 'liquid-glass-sub border-white/10'
              }`}
            >
              <div className="space-y-2 text-left">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl liquid-glass flex items-center justify-center">
                      <ProviderIcon provider={provider} className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-extrabold liquid-text-primary">{info.label}</h4>
                  </div>

                  {isConn ? (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      {tr('Signed in', 'Sesión iniciada')}
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/5 liquid-text-muted border border-white/10">
                      {tr('Not linked', 'Sin vincular')}
                    </span>
                  )}
                </div>

                <p className="text-xs liquid-text-secondary leading-relaxed">
                  {provider === 'gdrive'
                    ? tr('Direct sync with your Google Drive', 'Sincronización directa con tu unidad de Google Drive')
                    : provider === 'dropbox'
                      ? tr('Fast sync with your Dropbox folders', 'Sincronización rápida con tus carpetas de Dropbox')
                      : tr('Sync with your Microsoft OneDrive cloud', 'Sincronización con tu nube de Microsoft OneDrive')}
                </p>
              </div>

              <div>
                {isThisLoggingIn ? (
                  <div className="space-y-2">
                    <div className="w-full py-2 px-3 rounded-xl liquid-glass text-sky-400 font-semibold text-xs flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
                      <span>{tr('Authorize in browser...', 'Autoriza en el navegador...')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelLogin}
                      className="w-full py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {tr('Cancel', 'Cancelar')}
                    </button>
                  </div>
                ) : isConn ? (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5">
                      <Check className="w-3.5 h-3.5" />
                      {tr('Connected', 'Conectado')}
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(loggingInProvider) || Boolean(busyAction)}
                      onClick={() => handleLogoutProvider(provider)}
                      title={tr(`Sign out of ${info.label}`, `Cerrar sesión de ${info.label}`)}
                      className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/30 text-rose-400 transition disabled:opacity-40"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isOtherLoggingIn || Boolean(busyAction)}
                    onClick={() => handleLoginWithProvider(provider)}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition shadow ${
                      theme === 'flat-red'
                        ? 'bg-red-600 hover:bg-red-500 text-white disabled:opacity-40'
                        : 'bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 hover:from-indigo-400 hover:via-sky-400 hover:to-emerald-400 text-white disabled:opacity-40'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {tr(`Sign in to ${info.label}`, `Iniciar sesión en ${info.label}`)}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  if (loadingInit) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center liquid-text-primary gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-sky-400" />
        <p className="text-sm font-medium">
          {tr('Starting SyncSeinen and checking rclone engine...', 'Iniciando SyncSeinen y verificando motor rclone...')}
        </p>
      </div>
    )
  }

  const showOnboardingLoginView = !hasEnteredDashboard || !isAuthenticated
  const editingGameSync = editingGameSyncId
    ? metadatas.find((m) => m.id === editingGameSyncId) || null
    : null
  const sectionMetadatas = metadatas.filter(
    (m) => Boolean(m.isGameSave) === (activeSection === 'games')
  )
  const linkedSectionMetadatas = sectionMetadatas.filter((m) =>
    Boolean(config?.localMappings[m.id]?.localPath)
  )
  const unlinkedCloudGames = metadatas.filter(
    (m) => Boolean(m.isGameSave) && !config?.localMappings[m.id]?.localPath
  )
  const unlinkedCloudFiles = metadatas.filter(
    (m) => !m.isGameSave && !config?.localMappings[m.id]?.localPath
  )
  const isGameInCloud = (gameName: string) =>
    metadatas.some(
      (m) => Boolean(m.isGameSave) && m.name.toLowerCase() === gameName.toLowerCase()
    )
  const availableDetectedGames = detectedGames.filter((g) => !isGameInCloud(g.name))
  const pcDetectedCount = availableDetectedGames.filter(
    (g) => !g.source || g.source === 'ludusavi'
  ).length
  const emulatorDetectedCount = availableDetectedGames.filter(
    (g) => g.source === 'emuatlas' || g.source === 'emuvault' || Boolean(g.emulatorName)
  ).length
  const filteredDetectedGames = availableDetectedGames.filter((g) => {
    const isEmu = g.source === 'emuatlas' || g.source === 'emuvault' || Boolean(g.emulatorName)
    if (gameScannerSourceFilter === 'pc' && isEmu) return false
    if (gameScannerSourceFilter === 'emulators' && !isEmu) return false

    const q = gameSearchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      g.name.toLowerCase().includes(q) ||
      g.localPath.toLowerCase().includes(q) ||
      Boolean(g.emulatorName && g.emulatorName.toLowerCase().includes(q)) ||
      Boolean(g.systemName && g.systemName.toLowerCase().includes(q))
    )
  })
  const filteredUnlinkedCloudGames = unlinkedCloudGames.filter((m) => {
    const q = cloudSyncSearchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      m.name.toLowerCase().includes(q) ||
      m.driveFolderPath.toLowerCase().includes(q) ||
      (m.lastPushedByDevice || '').toLowerCase().includes(q)
    )
  })
  const filteredUnlinkedCloudFiles = unlinkedCloudFiles.filter((m) => {
    const q = cloudSyncSearchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      m.name.toLowerCase().includes(q) ||
      m.driveFolderPath.toLowerCase().includes(q) ||
      PROVIDER_META[m.provider || 'gdrive'].label.toLowerCase().includes(q)
    )
  })
  const selectedGameObjects = availableDetectedGames.filter((g) => selectedGameIds.includes(g.id))

  return (
    <div
      className={`h-screen overflow-hidden flex relative ${
        theme === 'flat-red' ? 'theme-flat-red' : theme === 'material' ? 'theme-material' : 'theme-liquid'
      }`}
    >
      {/* Ambient Liquid Glass Light Orbs */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div
          className="absolute -top-28 -left-24 w-[480px] h-[480px] rounded-full blur-[110px] animate-orb-1"
          style={{ background: 'var(--orb-1)' }}
        />
        <div
          className="absolute top-1/3 -right-32 w-[520px] h-[520px] rounded-full blur-[125px] animate-orb-2"
          style={{ background: 'var(--orb-2)' }}
        />
        <div
          className="absolute -bottom-32 left-1/3 w-[440px] h-[440px] rounded-full blur-[115px] animate-orb-1"
          style={{ background: 'var(--orb-3)' }}
        />
      </div>

      {/* Zen Browser-style Left Sidebar (fixed, non-scrolling) */}
      <aside
        className={`w-60 flex-shrink-0 h-full z-30 flex flex-col justify-between p-4 border-r ${
          theme === 'flat-red'
            ? 'bg-[#101013] border-zinc-800'
            : 'liquid-glass border-t-0 border-b-0 border-l-0 border-white/15'
        }`}
      >
        <div className="space-y-6">
          {/* Top: Logo + SyncSeinen */}
          <div className="flex items-center gap-3 px-2 pt-1">
            <img
              src="./app-icon.png"
              alt="SyncSeinen"
              className="w-10 h-10 rounded-2xl object-cover shadow-lg border border-white/20 flex-shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-base font-extrabold tracking-tight liquid-text-primary truncate">
                SyncSeinen
              </h1>
              <p className="text-[11px] liquid-text-muted font-mono truncate">
                v{config?.appVersion || '1.5.2-dev.5'}
              </p>
            </div>
          </div>

          {/* Sections: Syncs & Games */}
          <nav className="space-y-1.5">
            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={() => {
                setIsSettingsMenuOpen(false)
                setEditingGameSyncId(null)
                setActiveSection('files')
                if (isAuthenticated) setHasEnteredDashboard(true)
              }}
              className={`w-full px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-3 transition disabled:opacity-40 disabled:cursor-not-allowed ${
                !isSettingsMenuOpen && !showOnboardingLoginView && activeSection === 'files'
                  ? theme === 'flat-red'
                    ? 'bg-red-600 text-white shadow-lg shadow-red-600/20'
                    : 'liquid-glass-sub border border-sky-400/50 text-sky-300 shadow'
                  : 'liquid-text-secondary hover:bg-white/10 hover:liquid-text-primary'
              }`}
            >
              <FolderSync className="w-4 h-4 text-sky-400 flex-shrink-0" />
              <span className="truncate">{tr('Syncs', 'Sincronizaciones')}</span>
            </button>

            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={() => {
                setIsSettingsMenuOpen(false)
                setEditingGameSyncId(null)
                setActiveSection('games')
                if (isAuthenticated) setHasEnteredDashboard(true)
              }}
              className={`w-full px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-3 transition disabled:opacity-40 disabled:cursor-not-allowed ${
                !isSettingsMenuOpen && !showOnboardingLoginView && activeSection === 'games'
                  ? theme === 'flat-red'
                    ? 'bg-red-600 text-white shadow-lg shadow-red-600/20'
                    : 'liquid-glass-sub border border-emerald-400/50 text-emerald-300 shadow'
                  : 'liquid-text-secondary hover:bg-white/10 hover:liquid-text-primary'
              }`}
            >
              <Gamepad2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span className="truncate">{tr('Games', 'Juegos')}</span>
            </button>
          </nav>
        </div>

        {/* Bottom of Sidebar: User (Sessions) on bottom-left, Gear (Settings) on bottom-right */}
        <div
          className={`pt-3 border-t flex items-center justify-between gap-2 ${
            theme === 'flat-red' ? 'border-zinc-800' : 'border-white/15'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setIsSettingsMenuOpen(false)
              setEditingGameSyncId(null)
              setHasEnteredDashboard(false)
            }}
            title={tr('Cloud sessions (sign in / sign out)', 'Sesiones en la nube (iniciar / cerrar sesión)')}
            className={`relative w-10 h-10 rounded-2xl flex items-center justify-center transition ${
              !isSettingsMenuOpen && showOnboardingLoginView
                ? theme === 'flat-red'
                  ? 'bg-red-600 text-white shadow'
                  : 'liquid-glass-sub border border-sky-400/60 text-sky-300 shadow'
                : 'liquid-glass-sub hover:bg-white/10 liquid-text-primary'
            }`}
          >
            <User className="w-5 h-5" />
            {activeProviders.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-[9px] font-extrabold text-slate-950 flex items-center justify-center shadow">
                {activeProviders.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingGameSyncId(null)
              setIsSettingsMenuOpen(true)
            }}
            title={tr('Settings', 'Configuración')}
            className={`w-10 h-10 rounded-2xl flex items-center justify-center transition ${
              isSettingsMenuOpen
                ? theme === 'flat-red'
                  ? 'bg-red-600 text-white shadow'
                  : 'liquid-glass-sub border border-sky-400/60 text-sky-300 shadow'
                : 'liquid-glass-sub hover:bg-white/10 liquid-text-primary'
            }`}
          >
            <Settings
              className={`w-5 h-5 transition-transform duration-300 ${
                isSettingsMenuOpen ? 'rotate-90' : ''
              }`}
            />
          </button>
        </div>
      </aside>

      {/* Right Content Column (ONLY this column scrolls) */}
      <div className="flex-1 min-w-0 h-full overflow-y-auto flex flex-col">
        {/* Compact Top Bar */}
        <header className="liquid-glass border-x-0 border-t-0 sticky top-0 z-20">
          <div className="max-w-6xl mx-auto px-6 py-3 flex flex-wrap items-center justify-end gap-2.5">
            {updateInfo?.hasUpdate && (
              <button
                type="button"
                onClick={() => setIsUpdateModalOpen(true)}
                className="px-3.5 py-1.5 rounded-2xl bg-gradient-to-r from-emerald-500/25 via-sky-500/25 to-indigo-500/25 hover:from-emerald-500/40 hover:to-indigo-500/40 border border-emerald-400/50 flex items-center gap-2 text-xs font-extrabold text-emerald-300 shadow-lg shadow-emerald-500/15 transition animate-pulse"
                title={tr('Click to see release notes and install update', 'Haz clic para ver qué cambia e instalar la nueva versión')}
              >
                <Rocket className="w-4 h-4 text-emerald-400" />
                <span>{tr(`New version v${updateInfo.latestVersion}!`, `¡Nueva versión v${updateInfo.latestVersion}!`)}</span>
              </button>
            )}

            {/* Device Name */}
            <div className="flex items-center gap-2 liquid-glass-sub rounded-2xl px-3.5 py-1.5">
              <Laptop className="w-4 h-4 text-emerald-400" />
              <span className="text-xs liquid-text-muted">{tr('Device:', 'Dispositivo:')}</span>
              {editingDevice ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={deviceNameInput}
                    onChange={(e) => setDeviceNameInput(e.target.value)}
                    className="liquid-glass rounded-lg px-2 py-0.5 text-xs liquid-text-primary focus:outline-none w-36"
                  />
                  <button
                    onClick={handleSaveDeviceName}
                    className="text-xs px-2.5 py-0.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white font-semibold"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setEditingDevice(true)}
                  className="text-xs font-bold text-emerald-400 hover:underline"
                  title={tr('Click to rename this device', 'Haz clic para cambiar el nombre de este dispositivo')}
                >
                  {config?.deviceName}
                </button>
              )}
            </div>
          </div>
        </header>

      {/* Menú Sobrepuesto de Saves de Videojuegos (Estilo Pausa • SteamGridDB) */}
      {isGameScannerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !syncingGameId) {
              setIsGameScannerOpen(false)
            }
          }}
        >
          <div
            className={`w-full max-w-5xl rounded-3xl overflow-hidden flex flex-col max-h-[90vh] ${
              theme === 'flat-red'
                ? 'bg-[#121215] border-2 border-red-600 shadow-2xl'
                : 'liquid-glass-modal shadow-2xl border border-sky-400/35'
            }`}
          >
            {/* Header del Menú de Pausa de Saves de Videojuegos */}
            <div className="px-7 py-5 border-b border-white/15 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`p-2.5 rounded-2xl ${
                    theme === 'flat-red'
                      ? 'bg-red-600/20 border border-red-500 text-red-400'
                      : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-400'
                  }`}
                >
                  <Gamepad2 className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] liquid-text-muted block">
                    {gameScannerStep === 'select'
                      ? tr(
                          'STEP 1 • GAME & EMULATOR SAVE SCANNER',
                          'PASO 1 • ESCÁNER DE SAVES DE VIDEOJUEGOS Y EMULADORES'
                        )
                      : tr(
                          'STEP 2 • PER-GAME SYNC (SYNCSEINEN_GAMES_SAVES)',
                          'PASO 2 • SINCRONIZACIÓN POR JUEGO (SYNCSEINEN_GAMES_SAVES)'
                        )}
                  </span>
                  <h2 className="text-xl font-black tracking-tight liquid-text-primary">
                    {gameScannerStep === 'select'
                      ? tr(
                          'Game & Emulator Saves Found on Your PC',
                          'Saves de Videojuegos y Emuladores Encontrados en tu PC'
                        )
                      : tr('Sync Selected Games', 'Sincronizar Videojuegos Seleccionados')}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {gameScannerStep === 'select' && (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(syncingGameId)}
                      onClick={() => {
                        setIsGameScannerOpen(false)
                        handleOpenCreateModal()
                      }}
                      className="px-3.5 py-2 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                      title={tr('Add a game save manually', 'Agregar un save de juego manualmente')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {tr('Add manually', 'Agregar manual')}
                    </button>
                    <button
                      type="button"
                      disabled={scanningGames}
                      onClick={runGameSavesScan}
                      className="px-3.5 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${scanningGames ? 'animate-spin text-sky-400' : ''}`} />
                      {tr('Rescan PC', 'Reescanear PC')}
                    </button>
                  </>
                )}

                {gameScannerStep === 'configure' && (
                  <button
                    type="button"
                    disabled={Boolean(syncingGameId)}
                    onClick={() => setGameScannerStep('select')}
                    className="px-3.5 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {tr('Back to selection', 'Volver a selección')}
                  </button>
                )}

                <button
                  type="button"
                  disabled={Boolean(syncingGameId)}
                  onClick={() => setIsGameScannerOpen(false)}
                  className="px-4 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                  {tr('Close', 'Cerrar')}
                </button>
              </div>
            </div>

            {gameScannerStep === 'select' ? (
              /* ==================== PASO 1: FILTRAR Y SELECCIONAR JUEGOS ==================== */
              <>
                {/* Barra de búsqueda de texto, filtro de origen (PC vs Emuladores) y contador de seleccionados */}
                <div className="px-7 py-4 border-b border-white/10 flex flex-col gap-3 bg-black/20">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[240px]">
                      <Search className="w-4 h-4 liquid-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={gameSearchQuery}
                        onChange={(e) => setGameSearchQuery(e.target.value)}
                        placeholder={tr('Search by game name, emulator, console or path...', 'Buscar por nombre del juego, emulador, consola o ruta...')}
                        className="w-full liquid-glass-sub rounded-2xl pl-10 pr-4 py-2.5 text-sm liquid-text-primary placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                      />
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold px-3 py-1.5 rounded-xl liquid-glass-sub liquid-text-secondary">
                        {filteredDetectedGames.length} {tr('found', 'encontrado(s)')} &bull;{' '}
                        <strong className="text-emerald-400">
                          {selectedGameIds.length} {tr('selected', 'seleccionado(s)')}
                        </strong>
                      </span>

                      {filteredDetectedGames.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const allVisibleSelected = filteredDetectedGames.every((g) =>
                              selectedGameIds.includes(g.id)
                            )
                            if (allVisibleSelected) {
                              const visibleSet = new Set(filteredDetectedGames.map((g) => g.id))
                              setSelectedGameIds((prev) => prev.filter((id) => !visibleSet.has(id)))
                            } else {
                              setSelectedGameIds((prev) =>
                                Array.from(new Set([...prev, ...filteredDetectedGames.map((g) => g.id)]))
                              )
                            }
                          }}
                          className="px-3 py-2 rounded-xl liquid-glass-sub hover:bg-white/10 text-xs font-semibold liquid-text-primary transition"
                        >
                          {filteredDetectedGames.every((g) => selectedGameIds.includes(g.id))
                            ? tr('Unselect visible', 'Deseleccionar visibles')
                            : tr('Select visible', 'Seleccionar visibles')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Filtros por origen */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setGameScannerSourceFilter('all')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
                        gameScannerSourceFilter === 'all'
                          ? theme === 'flat-red'
                            ? 'bg-red-600 border-red-500 text-white shadow'
                            : 'bg-sky-500/25 border-sky-400 text-sky-300 shadow'
                          : 'liquid-glass-sub border-white/10 liquid-text-secondary hover:bg-white/10'
                      }`}
                    >
                      {tr('All', 'Todos')} ({availableDetectedGames.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameScannerSourceFilter('pc')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
                        gameScannerSourceFilter === 'pc'
                          ? theme === 'flat-red'
                            ? 'bg-red-600 border-red-500 text-white shadow'
                            : 'bg-emerald-500/25 border-emerald-400 text-emerald-300 shadow'
                          : 'liquid-glass-sub border-white/10 liquid-text-secondary hover:bg-white/10'
                      }`}
                    >
                      {tr('PC Games', 'Juegos de PC')} ({pcDetectedCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameScannerSourceFilter('emulators')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
                        gameScannerSourceFilter === 'emulators'
                          ? theme === 'flat-red'
                            ? 'bg-red-600 border-red-500 text-white shadow'
                            : 'bg-indigo-500/25 border-indigo-400 text-indigo-300 shadow'
                          : 'liquid-glass-sub border-white/10 liquid-text-secondary hover:bg-white/10'
                      }`}
                    >
                      {tr('Emulators & PC Ports', 'Emuladores y Ports PC')} ({emulatorDetectedCount})
                    </button>
                  </div>
                </div>

                {/* Cuerpo con secciones por emulador / PC y cuadrícula de juegos detectados */}
                <div className="p-7 overflow-y-auto flex-1 min-h-[340px]">
                  {scanningGames ? (
                    <div className="h-72 flex flex-col items-center justify-center gap-3 text-center">
                      <Loader2 className="w-9 h-9 animate-spin text-sky-400" />
                      <div className="space-y-1">
                        <p className="text-sm font-extrabold liquid-text-primary">
                          {tr('Scanning game, emulator and PC port saves...', 'Escaneando saves de videojuegos, emuladores y ports de PC...')}
                        </p>
                        <p className="text-xs liquid-text-muted">
                          {tr(
                            'Searching for save files on your computer and fetching SteamGridDB covers.',
                            'Buscando partidas guardadas en tu computadora y obteniendo carátulas desde SteamGridDB.'
                          )}
                        </p>
                      </div>
                    </div>
                  ) : filteredDetectedGames.length === 0 ? (
                    <div className="h-72 flex flex-col items-center justify-center gap-3 text-center">
                      <Gamepad2 className="w-10 h-10 liquid-text-muted" />
                      <p className="text-sm font-bold liquid-text-primary">
                        {detectedGames.length === 0
                          ? tr('No game or emulator saves were automatically detected on this PC.', 'No se detectaron saves de videojuegos ni emuladores automáticamente en esta PC.')
                          : tr(
                              `No results for current filter${gameSearchQuery ? ` ("${gameSearchQuery}")` : ''}.`,
                              `No hay resultados para el filtro actual${gameSearchQuery ? ` ("${gameSearchQuery}")` : ''}.`
                            )}
                      </p>
                      <p className="text-xs liquid-text-muted max-w-md">
                        {tr('You can also add any game manually using ', 'También puedes agregar cualquier juego manualmente usando el botón ')}
                        <strong>+ {tr('New Sync', 'Nueva Sincronización')}</strong>
                        {tr(' and checking Mark as Game.', ' y activando la casilla de videojuego.')}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-7">
                      {(() => {
                        const renderGameCard = (game: DetectedGameSaveItem) => {
                          const isSelected = selectedGameIds.includes(game.id)
                          const alreadySynced = metadatas.some(
                            (m) =>
                              Boolean(m.isGameSave) &&
                              m.name.toLowerCase() === game.name.toLowerCase()
                          )
                          const isEmulatorSave =
                            game.source === 'emuatlas' ||
                            game.source === 'emuvault' ||
                            Boolean(game.emulatorName)

                          return (
                            <div
                              key={game.id}
                              onClick={() => handleToggleGameSelect(game.id)}
                              className={`rounded-2xl overflow-hidden cursor-pointer border transition flex flex-col justify-between group ${
                                isSelected
                                  ? theme === 'flat-red'
                                    ? 'bg-[#1a1416] border-2 border-red-500 shadow-lg shadow-red-600/20'
                                    : 'liquid-glass-sub border-2 border-emerald-400 shadow-lg shadow-emerald-500/15'
                                  : 'liquid-glass-sub border-white/10 hover:border-white/30'
                              }`}
                            >
                              {/* Carátula de SteamGridDB */}
                              <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-indigo-500/20 via-slate-900 to-emerald-500/20 border-b border-white/10">
                                {game.thumbUrl || game.coverUrl ? (
                                  <img
                                    src={game.thumbUrl || game.coverUrl || ''}
                                    alt={game.name}
                                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                                  />
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-sky-400/70">
                                    <Gamepad2 className="w-8 h-8" />
                                    <span className="text-[10px] liquid-text-muted">SteamGridDB</span>
                                  </div>
                                )}

                                {/* Etiqueta de Emulador / Origen arriba a la izquierda */}
                                <div className="absolute top-2.5 left-2.5 flex items-center gap-1 max-w-[65%]">
                                  {isEmulatorSave ? (
                                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-950/85 text-indigo-300 border border-indigo-400/50 backdrop-blur-md truncate">
                                      {game.emulatorName || 'Emulador'}
                                      {game.systemName ? ` • ${game.systemName}` : ''}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/70 text-emerald-300 border border-emerald-400/40 backdrop-blur-md truncate">
                                      PC
                                    </span>
                                  )}
                                </div>

                                {/* Indicador de Selección arriba a la derecha */}
                                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                                  {alreadySynced && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/70 text-sky-300 border border-sky-400/40 backdrop-blur-md">
                                      {tr('Already in cloud', 'Ya en tu nube')}
                                    </span>
                                  )}
                                  <div
                                    className={`w-7 h-7 rounded-xl flex items-center justify-center border transition ${
                                      isSelected
                                        ? theme === 'flat-red'
                                          ? 'bg-red-600 border-red-400 text-white shadow'
                                          : 'bg-emerald-500 border-emerald-300 text-slate-950 shadow'
                                        : 'bg-black/60 border-white/30 text-white/70'
                                    }`}
                                  >
                                    <Check className="w-4 h-4 stroke-[3]" />
                                  </div>
                                </div>

                                {/* Nombre sobrepuesto abajo */}
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-3 pt-7">
                                  <h4 className="text-sm font-extrabold text-white truncate drop-shadow">
                                    {game.name}
                                  </h4>
                                </div>
                              </div>

                              {/* Ruta local del save */}
                              <div className="p-3 flex items-center gap-2 text-xs">
                                <HardDrive className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
                                <code
                                  className="text-[11px] liquid-text-secondary font-mono truncate"
                                  title={game.localPath}
                                >
                                  {game.localPath}
                                </code>
                              </div>
                            </div>
                          )
                        }

                        if (gameScannerSourceFilter === 'all') {
                          const sortedGames = [...filteredDetectedGames].sort((a, b) =>
                            a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
                          )
                          return (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                              {sortedGames.map(renderGameCard)}
                            </div>
                          )
                        }

                        const groupedMap = new Map<
                          string,
                          { label: string; isPc: boolean; items: DetectedGameSaveItem[] }
                        >()
                        for (const g of filteredDetectedGames) {
                          const isEmu =
                            g.source === 'emuatlas' ||
                            g.source === 'emuvault' ||
                            Boolean(g.emulatorName)
                          const groupKey = isEmu
                            ? (g.emulatorName || tr('Emulators', 'Emuladores')).trim()
                            : '__PC_GAMES__'
                          const groupLabel = isEmu ? groupKey : tr('PC Games', 'Juegos de PC')
                          if (!groupedMap.has(groupKey)) {
                            groupedMap.set(groupKey, {
                              label: groupLabel,
                              isPc: !isEmu,
                              items: [],
                            })
                          }
                          groupedMap.get(groupKey)!.items.push(g)
                        }

                        const groups = Array.from(groupedMap.values()).sort((a, b) => {
                          if (a.isPc !== b.isPc) return a.isPc ? 1 : -1
                          return a.label.localeCompare(b.label)
                        })

                        return groups.map((group) => (
                          <section key={group.label} className="space-y-3.5">
                            {/* Encabezado limpio por emulador/categoría (igual que por servicio en el panel) */}
                            <div className="flex items-center gap-3 px-1">
                              <div className="flex items-center gap-2.5 flex-shrink-0">
                                <div className="w-7 h-7 rounded-xl liquid-glass-sub flex items-center justify-center">
                                  {group.isPc ? (
                                    <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />
                                  )}
                                </div>
                                <h3 className="text-sm font-extrabold liquid-text-primary tracking-tight">
                                  {group.label}
                                </h3>
                              </div>

                              <div
                                className={`flex-1 h-px ${
                                  theme === 'flat-red' ? 'bg-zinc-800' : 'bg-white/15'
                                }`}
                              />

                              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full liquid-glass-sub liquid-text-secondary flex-shrink-0">
                                {group.items.length} {tr('game(s)', 'juego(s)')}
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                              {group.items.map(renderGameCard)}
                            </div>
                          </section>
                        ))
                      })()}
                    </div>
                  )}
                </div>

                {/* Footer Paso 1 */}
                <div className="px-7 py-4 border-t border-white/15 flex items-center justify-between gap-4">
                  <span className="text-xs liquid-text-muted">
                    {tr('Select the games whose saves you want to back up and press ', 'Selecciona los videojuegos cuyos saves quieras respaldar y presiona ')}
                    <strong>{tr('Continue', 'Continuar')}</strong>.
                  </span>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsGameScannerOpen(false)}
                      className="px-4 py-2.5 rounded-2xl liquid-glass-sub liquid-text-secondary text-xs font-bold hover:opacity-90 transition"
                    >
                      {tr('Cancel', 'Cancelar')}
                    </button>

                    <button
                      type="button"
                      disabled={selectedGameIds.length === 0 || scanningGames}
                      onClick={() => setGameScannerStep('configure')}
                      className={`px-6 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg disabled:opacity-40 ${
                        theme === 'flat-red'
                          ? 'bg-red-600 hover:bg-red-500 text-white'
                          : 'bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 hover:from-emerald-400 hover:to-indigo-400 text-white'
                      }`}
                    >
                      <span>{tr('Continue', 'Continuar')} ({selectedGameIds.length})</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              /* ==================== PASO 2: LISTA DE JUEGOS SELECCIONADOS PARA SINCRONIZAR UNO POR UNO ==================== */
              <>
                {/* Barra de progreso en vivo cuando se está sincronizando un juego en la lista */}
                {(syncingGameId || progress) && (
                  <div className="bg-indigo-600/20 backdrop-blur-xl border-b border-indigo-400/30 px-7 py-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Loader2 className="w-4 h-4 animate-spin text-sky-400 flex-shrink-0" />
                          <span className="font-bold liquid-text-primary truncate">
                            {progress
                              ? `${progress.syncName}: ${progress.phase}`
                              : 'Subiendo archivos de guardado a SyncSeinen_games_saves...'}
                          </span>
                        </div>
                        <span className="text-sky-400 font-mono font-bold">
                          {progress ? `${progress.current}%` : '0%'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/30 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-indigo-500 via-sky-400 to-emerald-400 transition-all duration-200"
                          style={{
                            width: `${progress ? Math.min(100, Math.max(8, progress.current)) : 12}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="p-7 overflow-y-auto flex-1 space-y-3 min-h-[340px]">
                  <p className="text-xs liquid-text-secondary mb-2">
                    {tr('Choose the cloud service in each row dropdown and press ', 'Elige el servicio en el menú desplegable de cada fila y presiona ')}
                    <strong>{tr('Finish & sync', 'Finalizar y sincronizar')} ({selectedGameObjects.length})</strong>{' '}
                    {tr('below to start backing up your saves in ', 'abajo para comenzar a respaldar tus partidas en ')}
                    <code className="text-sky-400 font-mono font-bold">/SyncSeinen_games_saves/&lt;{tr('Game', 'Juego')}&gt;</code>.
                  </p>

                  {selectedGameObjects.map((game) => {
                    const selectedProv =
                      gameProviderChoices[game.id] && connectedServices[gameProviderChoices[game.id]]
                        ? gameProviderChoices[game.id]
                        : activeProviders[0] || 'gdrive'
                    const isThisSyncing = syncingGameId === game.id
                    const syncedProv = syncedGameIds[game.id]

                    return (
                      <div
                        key={game.id}
                        className={`rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 border transition ${
                          isThisSyncing
                            ? 'liquid-glass-sub border-sky-400/70 shadow-lg shadow-sky-500/10'
                            : syncedProv
                              ? theme === 'flat-red'
                                ? 'bg-[#18181c] border-red-500/80'
                                : 'liquid-glass-sub border-emerald-400/50'
                              : 'liquid-glass-sub border-white/10'
                        }`}
                      >
                        {/* Izquierda: Carátula + Nombre + Ruta destino */}
                        <div className="flex items-center gap-3.5 min-w-[240px] flex-1">
                          <div className="w-20 h-14 rounded-xl overflow-hidden liquid-glass flex-shrink-0 border border-white/15">
                            {game.thumbUrl || game.coverUrl ? (
                              <img
                                src={game.thumbUrl || game.coverUrl || ''}
                                alt={game.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-sky-400/70">
                                <Gamepad2 className="w-5 h-5" />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-extrabold liquid-text-primary truncate">
                                {game.name}
                              </h4>
                              {(game.source === 'emuatlas' ||
                                game.source === 'emuvault' ||
                                Boolean(game.emulatorName)) && (
                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/40">
                                  {game.emulatorName || 'Emulador'}
                                  {game.systemName ? ` • ${game.systemName}` : ''}
                                </span>
                              )}
                              {isThisSyncing && (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40 flex items-center gap-1">
                                  <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
                                  {tr('Syncing...', 'Sincronizando...')}
                                </span>
                              )}
                              {!isThisSyncing && syncedProv && (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                  {tr(`Synced to ${PROVIDER_META[syncedProv].label}`, `Sincronizado en ${PROVIDER_META[syncedProv].label}`)}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-sky-400 font-mono truncate mt-0.5">
                              /SyncSeinen_games_saves/{game.name}
                            </p>
                            <p className="text-[11px] liquid-text-muted font-mono truncate">
                              {game.localPath}
                            </p>
                          </div>
                        </div>

                        {/* Derecha: Solamente el menú desplegable de Servicio */}
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <select
                            disabled={Boolean(syncingGameId) || busyAction === 'game-sync-batch'}
                            value={selectedProv}
                            onChange={(e) => {
                              const nextProv = e.target.value as CloudProvider
                              setGameProviderChoices((prev) => ({
                                ...prev,
                                [game.id]: nextProv,
                              }))
                            }}
                            className={`rounded-xl px-3.5 py-2.5 text-xs font-bold border focus:outline-none cursor-pointer ${
                              theme === 'flat-red'
                                ? 'bg-[#18181c] border-zinc-700 text-white'
                                : 'liquid-glass text-white border-white/20 bg-slate-900/90'
                            }`}
                          >
                            {activeProviders.map((prov) => (
                              <option
                                key={prov}
                                value={prov}
                                className="bg-slate-900 text-white"
                              >
                                {PROVIDER_META[prov].label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Footer Paso 2 */}
                <div className="px-7 py-4 border-t border-white/15 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    disabled={Boolean(syncingGameId) || busyAction === 'game-sync-batch'}
                    onClick={() => setGameScannerStep('select')}
                    className="px-4 py-2.5 rounded-2xl liquid-glass-sub liquid-text-primary text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition disabled:opacity-40"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    {tr('Pick more games', 'Elegir más juegos')}
                  </button>

                  <button
                    type="button"
                    disabled={
                      Boolean(syncingGameId) ||
                      busyAction === 'game-sync-batch' ||
                      selectedGameObjects.length === 0
                    }
                    onClick={handleSyncAllSelectedGames}
                    className={`px-6 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg disabled:opacity-40 ${
                      theme === 'flat-red'
                        ? 'bg-red-600 hover:bg-red-500 text-white'
                        : 'bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 hover:from-indigo-400 hover:to-emerald-400 text-white'
                    }`}
                  >
                    {Boolean(syncingGameId) || busyAction === 'game-sync-batch' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{tr('Syncing selected games...', 'Sincronizando juegos seleccionados...')}</span>
                      </>
                    ) : (
                      <>
                        <ArrowUpFromLine className="w-4 h-4" />
                        <span>{tr('Finish & sync', 'Finalizar y sincronizar')} ({selectedGameObjects.length})</span>
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal de Sincronizaciones en la Nube (Juegos o Archivos normales sin vincular en esta PC) */}
      {isCloudSyncsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyAction) {
              setIsCloudSyncsModalOpen(false)
            }
          }}
        >
          <div
            className={`w-full max-w-5xl rounded-3xl overflow-hidden flex flex-col max-h-[90vh] ${
              theme === 'flat-red'
                ? 'bg-[#101013] border border-red-600/80 shadow-2xl'
                : 'liquid-glass-modal'
            }`}
          >
            <div className="px-7 py-5 border-b border-white/15 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`p-3 rounded-2xl ${
                    theme === 'flat-red'
                      ? 'bg-red-600/20 border border-red-500 text-red-400'
                      : 'bg-sky-500/20 border border-sky-400/40 text-sky-400'
                  }`}
                >
                  <Cloud className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] liquid-text-muted block">
                    {activeSection === 'games'
                      ? tr('CLOUD GAMES • SYNC HERE', 'JUEGOS EN LA NUBE • SINCRONIZAR AQUÍ')
                      : tr('CLOUD FOLDERS', 'CARPETAS EN LA NUBE')}
                  </span>
                  <h2 className="text-xl font-black tracking-tight liquid-text-primary">
                    {activeSection === 'games'
                      ? cloudGameStep === 'select'
                        ? tr('Game Saves Available in Your Clouds', 'Juegos Disponibles en tus Nubes')
                        : tr('Confirm Save Paths Before Pulling', 'Confirma las Rutas antes de Descargar')
                      : tr('Unlinked Syncs in Your Clouds', 'Sincronizaciones en la Nube sin Vincular')}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={loadingSyncs || Boolean(busyAction)}
                  onClick={() => refreshMetadatas()}
                  className="px-4 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 disabled:opacity-40 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSyncs ? 'animate-spin text-sky-400' : ''}`} />
                  {tr('Refresh', 'Actualizar')}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => setIsCloudSyncsModalOpen(false)}
                  className="px-4 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-secondary text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <X className="w-4 h-4" />
                  {tr('Close', 'Cerrar')}
                </button>
              </div>
            </div>

            {activeSection === 'games' ? (
              cloudGameStep === 'select' ? (
                <>
                  <div className="px-7 py-4 border-b border-white/10 bg-black/20 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[240px]">
                      <Search className="w-4 h-4 liquid-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={cloudSyncSearchQuery}
                        onChange={(e) => setCloudSyncSearchQuery(e.target.value)}
                        placeholder={tr('Search cloud games by name or device...', 'Buscar juegos en la nube por nombre o dispositivo...')}
                        className="w-full liquid-glass-sub rounded-2xl pl-10 pr-4 py-2.5 text-sm liquid-text-primary placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-3 py-1.5 rounded-xl liquid-glass-sub liquid-text-secondary">
                        {filteredUnlinkedCloudGames.length} {tr('found', 'encontrado(s)')} &bull;{' '}
                        <strong className="text-emerald-400">
                          {selectedCloudGameIds.length} {tr('selected', 'seleccionado(s)')}
                        </strong>
                      </span>
                      {filteredUnlinkedCloudGames.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const allSelected = filteredUnlinkedCloudGames.every((m) =>
                              selectedCloudGameIds.includes(m.id)
                            )
                            if (allSelected) {
                              const set = new Set(filteredUnlinkedCloudGames.map((m) => m.id))
                              setSelectedCloudGameIds((prev) => prev.filter((id) => !set.has(id)))
                            } else {
                              setSelectedCloudGameIds((prev) =>
                                Array.from(new Set([...prev, ...filteredUnlinkedCloudGames.map((m) => m.id)]))
                              )
                            }
                          }}
                          className="px-3 py-2 rounded-xl liquid-glass-sub hover:bg-white/10 text-xs font-semibold liquid-text-primary transition"
                        >
                          {filteredUnlinkedCloudGames.every((m) => selectedCloudGameIds.includes(m.id))
                            ? tr('Unselect visible', 'Deseleccionar visibles')
                            : tr('Select visible', 'Seleccionar visibles')}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-7 overflow-y-auto flex-1 min-h-[340px]">
                    {filteredUnlinkedCloudGames.length === 0 ? (
                      <div className="h-72 flex flex-col items-center justify-center gap-3 text-center">
                        <Cloud className="w-10 h-10 liquid-text-muted" />
                        <p className="text-sm font-bold liquid-text-primary">
                          {unlinkedCloudGames.length === 0
                            ? tr('All your cloud games are already linked on this PC.', 'Todos tus juegos en la nube ya están vinculados en esta PC.')
                            : tr('No cloud games match your search.', 'Ningún juego en la nube coincide con tu búsqueda.')}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {filteredUnlinkedCloudGames.map((sync) => {
                          const isSelected = selectedCloudGameIds.includes(sync.id)
                          const pInfo = PROVIDER_META[sync.provider || 'gdrive']
                          return (
                            <div
                              key={sync.id}
                              onClick={() => handleToggleCloudGameSelect(sync.id)}
                              className={`rounded-2xl overflow-hidden cursor-pointer border transition flex flex-col justify-between group ${
                                isSelected
                                  ? theme === 'flat-red'
                                    ? 'bg-[#1a1416] border-2 border-red-500 shadow-lg shadow-red-600/20'
                                    : 'liquid-glass-sub border-2 border-emerald-400 shadow-lg shadow-emerald-500/15'
                                  : 'liquid-glass-sub border-white/10 hover:border-white/30'
                              }`}
                            >
                              <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-indigo-500/20 via-slate-900 to-emerald-500/20 border-b border-white/10">
                                {sync.coverImage ? (
                                  <img
                                    src={sync.coverImage}
                                    alt={sync.name}
                                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                                  />
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-sky-400/70">
                                    <Gamepad2 className="w-8 h-8" />
                                  </div>
                                )}

                                <div className="absolute top-2.5 left-2.5">
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/75 border backdrop-blur-md ${pInfo.accentText} border-white/20`}>
                                    {pInfo.label}
                                  </span>
                                </div>

                                <div className="absolute top-2.5 right-2.5">
                                  <div
                                    className={`w-7 h-7 rounded-xl flex items-center justify-center border transition ${
                                      isSelected
                                        ? theme === 'flat-red'
                                          ? 'bg-red-600 border-red-400 text-white shadow'
                                          : 'bg-emerald-500 border-emerald-300 text-slate-950 shadow'
                                        : 'bg-black/60 border-white/30 text-white/70'
                                    }`}
                                  >
                                    <Check className="w-4 h-4 stroke-[3]" />
                                  </div>
                                </div>

                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-3 pt-7">
                                  <h4 className="text-sm font-extrabold text-white truncate drop-shadow">
                                    {sync.name}
                                  </h4>
                                </div>
                              </div>

                              <div className="p-3 flex items-center justify-between gap-2 text-[11px] liquid-text-secondary">
                                <span className="truncate flex items-center gap-1">
                                  <Laptop className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                                  {sync.lastPushedByDevice || sync.createdByDevice || 'N/A'}
                                </span>
                                <span className="flex-shrink-0">
                                  {sync.lastPushedFileCount} {tr('files', 'arch.')}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  <div className="px-7 py-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 bg-black/25">
                    <span className="text-xs liquid-text-muted">
                      {tr(
                        'Select the cloud games you want to link on this PC and press Continue.',
                        'Selecciona los juegos en la nube que quieres vincular en esta PC y presiona Continuar.'
                      )}
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setIsCloudSyncsModalOpen(false)}
                        className="px-4 py-2.5 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-secondary text-xs font-bold transition"
                      >
                        {tr('Cancel', 'Cancelar')}
                      </button>
                      <button
                        type="button"
                        disabled={selectedCloudGameIds.length === 0}
                        onClick={() => setCloudGameStep('configure')}
                        className={`px-5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg disabled:opacity-40 ${
                          theme === 'flat-red'
                            ? 'bg-red-600 hover:bg-red-500 text-white'
                            : 'bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 text-white'
                        }`}
                      >
                        <span>{tr('Continue', 'Continuar')} ({selectedCloudGameIds.length})</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-7 overflow-y-auto flex-1 min-h-[340px] space-y-3">
                    {unlinkedCloudGames
                      .filter((m) => selectedCloudGameIds.includes(m.id))
                      .map((sync) => {
                        const autoMatch = autoSaveMatches[sync.id]
                        const manualVal = manualPathInputs[sync.id] || ''
                        const resolvedPath = manualVal.trim() || autoMatch?.localPath || ''
                        const isThisSyncing = syncingCloudGameId === sync.id

                        return (
                          <div
                            key={sync.id}
                            className="liquid-glass-sub rounded-2xl p-4 space-y-3 border border-white/10"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900/60 border border-white/15 flex items-center justify-center flex-shrink-0">
                                  {sync.coverImage ? (
                                    <img
                                      src={sync.coverImage}
                                      alt={sync.name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Gamepad2 className="w-5 h-5 text-emerald-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="text-sm font-extrabold liquid-text-primary truncate">
                                      {sync.name}
                                    </h4>
                                    {isThisSyncing ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40 flex items-center gap-1">
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                        {tr('Pulling...', 'Descargando...')}
                                      </span>
                                    ) : autoMatch && !manualVal.trim() ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                                        <Sparkles className="w-3 h-3" />
                                        {tr('Path auto-detected', 'Ruta autodetectada')}
                                      </span>
                                    ) : resolvedPath ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40">
                                        {tr('Manual path ready', 'Ruta manual lista')}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                                        {tr('Needs local path', 'Requiere ruta local')}
                                      </span>
                                    )}
                                  </div>
                                  {autoMatch && !manualVal.trim() && (
                                    <code className="block text-[11px] text-emerald-300 font-mono truncate mt-1">
                                      {autoMatch.localPath}
                                    </code>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                disabled={Boolean(busyAction)}
                                value={manualVal}
                                onChange={(e) =>
                                  setManualPathInputs((prev) => ({
                                    ...prev,
                                    [sync.id]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  autoMatch
                                    ? autoMatch.localPath
                                    : tr('Enter or browse local save path...', 'Ingresa o selecciona la ruta local...')
                                }
                                className="flex-1 min-w-[220px] liquid-glass rounded-xl px-3 py-2 text-xs font-mono liquid-text-primary focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleBrowseManualPath(sync)}
                                className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-sky-400 text-xs font-bold flex items-center gap-1.5 transition"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                                {tr('Browse', 'Examinar')}
                              </button>
                              {!autoMatch && (
                                <button
                                  type="button"
                                  disabled={Boolean(busyAction)}
                                  onClick={() => handleAutoDetectSinglePath(sync)}
                                  className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-emerald-400 text-xs font-bold flex items-center gap-1.5 transition"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  {tr('Auto-detect', 'Autodetectar')}
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                  </div>

                  <div className="px-7 py-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 bg-black/25">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => setCloudGameStep('select')}
                      className="px-4 py-2.5 rounded-2xl liquid-glass-sub hover:bg-white/10 disabled:opacity-40 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      {tr('Back', 'Atrás')}
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={handleFinishCloudGamesPull}
                      className={`px-6 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg disabled:opacity-40 ${
                        theme === 'flat-red'
                          ? 'bg-red-600 hover:bg-red-500 text-white'
                          : 'bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 text-white'
                      }`}
                    >
                      {busyAction === 'cloud-games-batch' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{tr('Linking & pulling...', 'Vinculando y descargando...')}</span>
                        </>
                      ) : (
                        <>
                          <ArrowDownToLine className="w-4 h-4" />
                          <span>{tr('Finish & Pull', 'Finalizar y Pull')} ({selectedCloudGameIds.length})</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )
            ) : (
              <>
                <div className="px-7 py-4 border-b border-white/10 bg-black/20 flex items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 liquid-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={cloudSyncSearchQuery}
                      onChange={(e) => setCloudSyncSearchQuery(e.target.value)}
                      placeholder={tr('Search by sync name, cloud folder or service...', 'Buscar por nombre, carpeta en la nube o servicio...')}
                      className="w-full liquid-glass-sub rounded-2xl pl-10 pr-4 py-2.5 text-sm liquid-text-primary placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                    />
                  </div>
                  <span className="text-xs font-bold px-3 py-1.5 rounded-xl liquid-glass-sub liquid-text-secondary">
                    {filteredUnlinkedCloudFiles.length} {tr('found', 'encontrada(s)')}
                  </span>
                </div>

                <div className="p-7 overflow-y-auto flex-1 min-h-[300px] space-y-3">
                  {filteredUnlinkedCloudFiles.length === 0 ? (
                    <div className="h-60 flex flex-col items-center justify-center gap-3 text-center">
                      <Cloud className="w-10 h-10 liquid-text-muted" />
                      <p className="text-sm font-bold liquid-text-primary">
                        {unlinkedCloudFiles.length === 0
                          ? tr('All your cloud folder syncs are already linked on this device.', 'Todas tus sincronizaciones de archivos en la nube ya están vinculadas en este dispositivo.')
                          : tr('No cloud syncs match your search.', 'Ninguna sincronización coincide con tu búsqueda.')}
                      </p>
                    </div>
                  ) : (
                    filteredUnlinkedCloudFiles.map((sync) => {
                      const pInfo = PROVIDER_META[sync.provider || 'gdrive']
                      return (
                        <div
                          key={sync.id}
                          className="liquid-glass-sub rounded-2xl p-4 space-y-3 border border-white/10"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900/60 border border-white/15 flex items-center justify-center flex-shrink-0">
                                {sync.coverImage ? (
                                  <img
                                    src={sync.coverImage}
                                    alt={sync.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <FolderSync className="w-5 h-5 text-sky-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="text-sm font-extrabold liquid-text-primary truncate">
                                    {sync.name}
                                  </h4>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-gradient-to-r border ${pInfo.badgeColor}`}>
                                    {pInfo.label}
                                  </span>
                                </div>
                                <p className="text-[11px] text-sky-400 font-mono truncate mt-0.5">
                                  /{sync.driveFolderPath}
                                </p>
                                <p className="text-[11px] liquid-text-muted">
                                  {tr('Last push:', 'Último push:')} {sync.lastPushedByDevice || sync.createdByDevice || 'N/A'} &bull; {sync.lastPushedFileCount} {tr('files', 'arch.')} &bull; {formatDate(sync.lastPushedAt)}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={manualPathInputs[sync.id] || ''}
                              onChange={(e) =>
                                setManualPathInputs((prev) => ({
                                  ...prev,
                                  [sync.id]: e.target.value,
                                }))
                              }
                              placeholder={tr('Select local folder on this PC...', 'Selecciona la carpeta local en esta PC...')}
                              className="flex-1 min-w-[220px] liquid-glass rounded-xl px-3 py-2 text-xs font-mono liquid-text-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleBrowseManualPath(sync)}
                              disabled={Boolean(busyAction)}
                              className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-sky-400 text-xs font-bold flex items-center gap-1.5 transition"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              {tr('Browse', 'Examinar')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLinkManualPathAndPull(sync, true)}
                              disabled={Boolean(busyAction)}
                              className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition"
                            >
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                              {tr('Link & Pull', 'Vincular y Pull')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLinkManualPathAndPull(sync, false)}
                              disabled={Boolean(busyAction)}
                              className="px-3 py-2 rounded-xl liquid-glass liquid-text-primary text-xs font-bold transition"
                            >
                              {tr('Assign path only', 'Solo asignar ruta')}
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Progress Bar Banner (cuando el cuadro modal de creación no está abierto) */}
      {(progress || busyAction === 'create') && !isCreateModalOpen && (
        <div className="liquid-glass border-x-0 border-t-0 px-6 py-3 z-20">
          <div className="max-w-6xl mx-auto flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Loader2 className="w-4 h-4 animate-spin text-sky-400 flex-shrink-0" />
                <span className="font-bold liquid-text-primary flex-shrink-0">
                  {progress
                    ? `[${progress.operation.toUpperCase()}] ${progress.syncName}:`
                    : '[PUSH] Sincronizando:'}
                </span>
                <span className="liquid-text-secondary flex-shrink-0">
                  {progress ? progress.phase : 'Subiendo archivos a la nube con rclone...'}
                </span>
                {progress?.detail && (
                  <span className="liquid-text-muted font-mono truncate">({progress.detail})</span>
                )}
              </div>
              <span className="text-sky-400 font-mono font-bold flex-shrink-0 ml-2">
                {progress ? `${progress.current}%` : '0%'}
              </span>
            </div>
            <div className="w-full h-2 bg-black/25 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 via-sky-400 to-emerald-400 transition-all duration-200"
                style={{
                  width: `${progress ? Math.min(100, Math.max(5, progress.current)) : 10}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal de Sincronizaciones en la Nube (Juegos o Archivos normales sin vincular en esta PC) */}
      {isCloudSyncsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyAction) {
              setIsCloudSyncsModalOpen(false)
            }
          }}
        >
          <div
            className={`w-full max-w-5xl rounded-3xl overflow-hidden flex flex-col max-h-[90vh] ${
              theme === 'flat-red'
                ? 'bg-[#101013] border border-red-600/80 shadow-2xl'
                : 'liquid-glass-modal'
            }`}
          >
            <div className="px-7 py-5 border-b border-white/15 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`p-3 rounded-2xl ${
                    theme === 'flat-red'
                      ? 'bg-red-600/20 border border-red-500 text-red-400'
                      : 'bg-sky-500/20 border border-sky-400/40 text-sky-400'
                  }`}
                >
                  <Cloud className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] liquid-text-muted block">
                    {activeSection === 'games'
                      ? tr('CLOUD GAMES • SYNC HERE', 'JUEGOS EN LA NUBE • SINCRONIZAR AQUÍ')
                      : tr('CLOUD FOLDERS', 'CARPETAS EN LA NUBE')}
                  </span>
                  <h2 className="text-xl font-black tracking-tight liquid-text-primary">
                    {activeSection === 'games'
                      ? cloudGameStep === 'select'
                        ? tr('Game Saves Available in Your Clouds', 'Juegos Disponibles en tus Nubes')
                        : tr('Confirm Save Paths Before Pulling', 'Confirma las Rutas antes de Descargar')
                      : tr('Unlinked Syncs in Your Clouds', 'Sincronizaciones en la Nube sin Vincular')}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={loadingSyncs || Boolean(busyAction)}
                  onClick={() => refreshMetadatas()}
                  className="px-4 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 disabled:opacity-40 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSyncs ? 'animate-spin text-sky-400' : ''}`} />
                  {tr('Refresh', 'Actualizar')}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => setIsCloudSyncsModalOpen(false)}
                  className="px-4 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-secondary text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <X className="w-4 h-4" />
                  {tr('Close', 'Cerrar')}
                </button>
              </div>
            </div>

            {activeSection === 'games' ? (
              cloudGameStep === 'select' ? (
                <>
                  <div className="px-7 py-4 border-b border-white/10 bg-black/20 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[240px]">
                      <Search className="w-4 h-4 liquid-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={cloudSyncSearchQuery}
                        onChange={(e) => setCloudSyncSearchQuery(e.target.value)}
                        placeholder={tr('Search cloud games by name or device...', 'Buscar juegos en la nube por nombre o dispositivo...')}
                        className="w-full liquid-glass-sub rounded-2xl pl-10 pr-4 py-2.5 text-sm liquid-text-primary placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-3 py-1.5 rounded-xl liquid-glass-sub liquid-text-secondary">
                        {filteredUnlinkedCloudGames.length} {tr('found', 'encontrado(s)')} &bull;{' '}
                        <strong className="text-emerald-400">
                          {selectedCloudGameIds.length} {tr('selected', 'seleccionado(s)')}
                        </strong>
                      </span>
                      {filteredUnlinkedCloudGames.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const allSelected = filteredUnlinkedCloudGames.every((m) =>
                              selectedCloudGameIds.includes(m.id)
                            )
                            if (allSelected) {
                              const set = new Set(filteredUnlinkedCloudGames.map((m) => m.id))
                              setSelectedCloudGameIds((prev) => prev.filter((id) => !set.has(id)))
                            } else {
                              setSelectedCloudGameIds((prev) =>
                                Array.from(new Set([...prev, ...filteredUnlinkedCloudGames.map((m) => m.id)]))
                              )
                            }
                          }}
                          className="px-3 py-2 rounded-xl liquid-glass-sub hover:bg-white/10 text-xs font-semibold liquid-text-primary transition"
                        >
                          {filteredUnlinkedCloudGames.every((m) => selectedCloudGameIds.includes(m.id))
                            ? tr('Unselect visible', 'Deseleccionar visibles')
                            : tr('Select visible', 'Seleccionar visibles')}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-7 overflow-y-auto flex-1 min-h-[340px]">
                    {filteredUnlinkedCloudGames.length === 0 ? (
                      <div className="h-72 flex flex-col items-center justify-center gap-3 text-center">
                        <Cloud className="w-10 h-10 liquid-text-muted" />
                        <p className="text-sm font-bold liquid-text-primary">
                          {unlinkedCloudGames.length === 0
                            ? tr('All your cloud games are already linked on this PC.', 'Todos tus juegos en la nube ya están vinculados en esta PC.')
                            : tr('No cloud games match your search.', 'Ningún juego en la nube coincide con tu búsqueda.')}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {filteredUnlinkedCloudGames.map((sync) => {
                          const isSelected = selectedCloudGameIds.includes(sync.id)
                          const pInfo = PROVIDER_META[sync.provider || 'gdrive']
                          return (
                            <div
                              key={sync.id}
                              onClick={() => handleToggleCloudGameSelect(sync.id)}
                              className={`rounded-2xl overflow-hidden cursor-pointer border transition flex flex-col justify-between group ${
                                isSelected
                                  ? theme === 'flat-red'
                                    ? 'bg-[#1a1416] border-2 border-red-500 shadow-lg shadow-red-600/20'
                                    : 'liquid-glass-sub border-2 border-emerald-400 shadow-lg shadow-emerald-500/15'
                                  : 'liquid-glass-sub border-white/10 hover:border-white/30'
                              }`}
                            >
                              <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-indigo-500/20 via-slate-900 to-emerald-500/20 border-b border-white/10">
                                {sync.coverImage ? (
                                  <img
                                    src={sync.coverImage}
                                    alt={sync.name}
                                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                                  />
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-sky-400/70">
                                    <Gamepad2 className="w-8 h-8" />
                                  </div>
                                )}

                                <div className="absolute top-2.5 left-2.5">
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/75 border backdrop-blur-md ${pInfo.accentText} border-white/20`}>
                                    {pInfo.label}
                                  </span>
                                </div>

                                <div className="absolute top-2.5 right-2.5">
                                  <div
                                    className={`w-7 h-7 rounded-xl flex items-center justify-center border transition ${
                                      isSelected
                                        ? theme === 'flat-red'
                                          ? 'bg-red-600 border-red-400 text-white shadow'
                                          : 'bg-emerald-500 border-emerald-300 text-slate-950 shadow'
                                        : 'bg-black/60 border-white/30 text-white/70'
                                    }`}
                                  >
                                    <Check className="w-4 h-4 stroke-[3]" />
                                  </div>
                                </div>

                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-3 pt-7">
                                  <h4 className="text-sm font-extrabold text-white truncate drop-shadow">
                                    {sync.name}
                                  </h4>
                                </div>
                              </div>

                              <div className="p-3 flex items-center justify-between gap-2 text-[11px] liquid-text-secondary">
                                <span className="truncate flex items-center gap-1">
                                  <Laptop className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                                  {sync.lastPushedByDevice || sync.createdByDevice || 'N/A'}
                                </span>
                                <span className="flex-shrink-0">
                                  {sync.lastPushedFileCount} {tr('files', 'arch.')}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  <div className="px-7 py-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 bg-black/25">
                    <span className="text-xs liquid-text-muted">
                      {tr(
                        'Select the cloud games you want to link on this PC and press Continue.',
                        'Selecciona los juegos en la nube que quieres vincular en esta PC y presiona Continuar.'
                      )}
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setIsCloudSyncsModalOpen(false)}
                        className="px-4 py-2.5 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-secondary text-xs font-bold transition"
                      >
                        {tr('Cancel', 'Cancelar')}
                      </button>
                      <button
                        type="button"
                        disabled={selectedCloudGameIds.length === 0}
                        onClick={() => setCloudGameStep('configure')}
                        className={`px-5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg disabled:opacity-40 ${
                          theme === 'flat-red'
                            ? 'bg-red-600 hover:bg-red-500 text-white'
                            : 'bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 text-white'
                        }`}
                      >
                        <span>{tr('Continue', 'Continuar')} ({selectedCloudGameIds.length})</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-7 overflow-y-auto flex-1 min-h-[340px] space-y-3">
                    {unlinkedCloudGames
                      .filter((m) => selectedCloudGameIds.includes(m.id))
                      .map((sync) => {
                        const autoMatch = autoSaveMatches[sync.id]
                        const manualVal = manualPathInputs[sync.id] || ''
                        const resolvedPath = manualVal.trim() || autoMatch?.localPath || ''
                        const isThisSyncing = syncingCloudGameId === sync.id

                        return (
                          <div
                            key={sync.id}
                            className="liquid-glass-sub rounded-2xl p-4 space-y-3 border border-white/10"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900/60 border border-white/15 flex items-center justify-center flex-shrink-0">
                                  {sync.coverImage ? (
                                    <img
                                      src={sync.coverImage}
                                      alt={sync.name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Gamepad2 className="w-5 h-5 text-emerald-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="text-sm font-extrabold liquid-text-primary truncate">
                                      {sync.name}
                                    </h4>
                                    {isThisSyncing ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40 flex items-center gap-1">
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                        {tr('Pulling...', 'Descargando...')}
                                      </span>
                                    ) : autoMatch && !manualVal.trim() ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                                        <Sparkles className="w-3 h-3" />
                                        {tr('Path auto-detected', 'Ruta autodetectada')}
                                      </span>
                                    ) : resolvedPath ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40">
                                        {tr('Manual path ready', 'Ruta manual lista')}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                                        {tr('Needs local path', 'Requiere ruta local')}
                                      </span>
                                    )}
                                  </div>
                                  {autoMatch && !manualVal.trim() && (
                                    <code className="block text-[11px] text-emerald-300 font-mono truncate mt-1">
                                      {autoMatch.localPath}
                                    </code>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                disabled={Boolean(busyAction)}
                                value={manualVal}
                                onChange={(e) =>
                                  setManualPathInputs((prev) => ({
                                    ...prev,
                                    [sync.id]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  autoMatch
                                    ? autoMatch.localPath
                                    : tr('Enter or browse local save path...', 'Ingresa o selecciona la ruta local...')
                                }
                                className="flex-1 min-w-[220px] liquid-glass rounded-xl px-3 py-2 text-xs font-mono liquid-text-primary focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleBrowseManualPath(sync)}
                                className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-sky-400 text-xs font-bold flex items-center gap-1.5 transition"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                                {tr('Browse', 'Examinar')}
                              </button>
                              {!autoMatch && (
                                <button
                                  type="button"
                                  disabled={Boolean(busyAction)}
                                  onClick={() => handleAutoDetectSinglePath(sync)}
                                  className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-emerald-400 text-xs font-bold flex items-center gap-1.5 transition"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  {tr('Auto-detect', 'Autodetectar')}
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                  </div>

                  <div className="px-7 py-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 bg-black/25">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => setCloudGameStep('select')}
                      className="px-4 py-2.5 rounded-2xl liquid-glass-sub hover:bg-white/10 disabled:opacity-40 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      {tr('Back', 'Atrás')}
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={handleFinishCloudGamesPull}
                      className={`px-6 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg disabled:opacity-40 ${
                        theme === 'flat-red'
                          ? 'bg-red-600 hover:bg-red-500 text-white'
                          : 'bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 text-white'
                      }`}
                    >
                      {busyAction === 'cloud-games-batch' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{tr('Linking & pulling...', 'Vinculando y descargando...')}</span>
                        </>
                      ) : (
                        <>
                          <ArrowDownToLine className="w-4 h-4" />
                          <span>{tr('Finish & Pull', 'Finalizar y Pull')} ({selectedCloudGameIds.length})</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )
            ) : (
              <>
                <div className="px-7 py-4 border-b border-white/10 bg-black/20 flex items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 liquid-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={cloudSyncSearchQuery}
                      onChange={(e) => setCloudSyncSearchQuery(e.target.value)}
                      placeholder={tr('Search by sync name, cloud folder or service...', 'Buscar por nombre, carpeta en la nube o servicio...')}
                      className="w-full liquid-glass-sub rounded-2xl pl-10 pr-4 py-2.5 text-sm liquid-text-primary placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                    />
                  </div>
                  <span className="text-xs font-bold px-3 py-1.5 rounded-xl liquid-glass-sub liquid-text-secondary">
                    {filteredUnlinkedCloudFiles.length} {tr('found', 'encontrada(s)')}
                  </span>
                </div>

                <div className="p-7 overflow-y-auto flex-1 min-h-[300px] space-y-3">
                  {filteredUnlinkedCloudFiles.length === 0 ? (
                    <div className="h-60 flex flex-col items-center justify-center gap-3 text-center">
                      <Cloud className="w-10 h-10 liquid-text-muted" />
                      <p className="text-sm font-bold liquid-text-primary">
                        {unlinkedCloudFiles.length === 0
                          ? tr('All your cloud folder syncs are already linked on this device.', 'Todas tus sincronizaciones de archivos en la nube ya están vinculadas en este dispositivo.')
                          : tr('No cloud syncs match your search.', 'Ninguna sincronización coincide con tu búsqueda.')}
                      </p>
                    </div>
                  ) : (
                    filteredUnlinkedCloudFiles.map((sync) => {
                      const pInfo = PROVIDER_META[sync.provider || 'gdrive']
                      return (
                        <div
                          key={sync.id}
                          className="liquid-glass-sub rounded-2xl p-4 space-y-3 border border-white/10"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900/60 border border-white/15 flex items-center justify-center flex-shrink-0">
                                {sync.coverImage ? (
                                  <img
                                    src={sync.coverImage}
                                    alt={sync.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <FolderSync className="w-5 h-5 text-sky-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="text-sm font-extrabold liquid-text-primary truncate">
                                    {sync.name}
                                  </h4>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-gradient-to-r border ${pInfo.badgeColor}`}>
                                    {pInfo.label}
                                  </span>
                                </div>
                                <p className="text-[11px] text-sky-400 font-mono truncate mt-0.5">
                                  /{sync.driveFolderPath}
                                </p>
                                <p className="text-[11px] liquid-text-muted">
                                  {tr('Last push:', 'Último push:')} {sync.lastPushedByDevice || sync.createdByDevice || 'N/A'} &bull; {sync.lastPushedFileCount} {tr('files', 'arch.')} &bull; {formatDate(sync.lastPushedAt)}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={manualPathInputs[sync.id] || ''}
                              onChange={(e) =>
                                setManualPathInputs((prev) => ({
                                  ...prev,
                                  [sync.id]: e.target.value,
                                }))
                              }
                              placeholder={tr('Select local folder on this PC...', 'Selecciona la carpeta local en esta PC...')}
                              className="flex-1 min-w-[220px] liquid-glass rounded-xl px-3 py-2 text-xs font-mono liquid-text-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleBrowseManualPath(sync)}
                              disabled={Boolean(busyAction)}
                              className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-sky-400 text-xs font-bold flex items-center gap-1.5 transition"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              {tr('Browse', 'Examinar')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLinkManualPathAndPull(sync, true)}
                              disabled={Boolean(busyAction)}
                              className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition"
                            >
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                              {tr('Link & Pull', 'Vincular y Pull')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLinkManualPathAndPull(sync, false)}
                              disabled={Boolean(busyAction)}
                              className="px-3 py-2 rounded-xl liquid-glass liquid-text-primary text-xs font-bold transition"
                            >
                              {tr('Assign path only', 'Solo asignar ruta')}
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Status Notification */}
      {statusMessage && (
        <div className="max-w-6xl w-full mx-auto px-6 pt-4 relative z-10">
          <div
            className={`p-3.5 rounded-2xl liquid-glass flex items-center justify-between gap-3 text-sm ${
              statusMessage.type === 'success' ? 'border-emerald-400/50' : 'border-rose-400/50'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2
                className={`w-4 h-4 flex-shrink-0 ${
                  statusMessage.type === 'success' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              />
              <span className="liquid-text-primary font-medium">{statusMessage.text}</span>
            </div>
            <button
              onClick={() => setStatusMessage(null)}
              className="text-xs liquid-text-muted hover:liquid-text-primary underline"
            >
              {tr('Close', 'Cerrar')}
            </button>
          </div>
        </div>
      )}

      {/* Modal de Sincronizaciones en la Nube (Juegos o Archivos normales sin vincular en esta PC) */}
      {isCloudSyncsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyAction) {
              setIsCloudSyncsModalOpen(false)
            }
          }}
        >
          <div
            className={`w-full max-w-5xl rounded-3xl overflow-hidden flex flex-col max-h-[90vh] ${
              theme === 'flat-red'
                ? 'bg-[#101013] border border-red-600/80 shadow-2xl'
                : 'liquid-glass-modal'
            }`}
          >
            <div className="px-7 py-5 border-b border-white/15 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`p-3 rounded-2xl ${
                    theme === 'flat-red'
                      ? 'bg-red-600/20 border border-red-500 text-red-400'
                      : 'bg-sky-500/20 border border-sky-400/40 text-sky-400'
                  }`}
                >
                  <Cloud className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] liquid-text-muted block">
                    {activeSection === 'games'
                      ? tr('CLOUD GAMES • SYNC HERE', 'JUEGOS EN LA NUBE • SINCRONIZAR AQUÍ')
                      : tr('CLOUD FOLDERS', 'CARPETAS EN LA NUBE')}
                  </span>
                  <h2 className="text-xl font-black tracking-tight liquid-text-primary">
                    {activeSection === 'games'
                      ? cloudGameStep === 'select'
                        ? tr('Game Saves Available in Your Clouds', 'Juegos Disponibles en tus Nubes')
                        : tr('Confirm Save Paths Before Pulling', 'Confirma las Rutas antes de Descargar')
                      : tr('Unlinked Syncs in Your Clouds', 'Sincronizaciones en la Nube sin Vincular')}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={loadingSyncs || Boolean(busyAction)}
                  onClick={() => refreshMetadatas()}
                  className="px-4 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 disabled:opacity-40 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSyncs ? 'animate-spin text-sky-400' : ''}`} />
                  {tr('Refresh', 'Actualizar')}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => setIsCloudSyncsModalOpen(false)}
                  className="px-4 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-secondary text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <X className="w-4 h-4" />
                  {tr('Close', 'Cerrar')}
                </button>
              </div>
            </div>

            {activeSection === 'games' ? (
              cloudGameStep === 'select' ? (
                <>
                  <div className="px-7 py-4 border-b border-white/10 bg-black/20 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[240px]">
                      <Search className="w-4 h-4 liquid-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={cloudSyncSearchQuery}
                        onChange={(e) => setCloudSyncSearchQuery(e.target.value)}
                        placeholder={tr('Search cloud games by name or device...', 'Buscar juegos en la nube por nombre o dispositivo...')}
                        className="w-full liquid-glass-sub rounded-2xl pl-10 pr-4 py-2.5 text-sm liquid-text-primary placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-3 py-1.5 rounded-xl liquid-glass-sub liquid-text-secondary">
                        {filteredUnlinkedCloudGames.length} {tr('found', 'encontrado(s)')} &bull;{' '}
                        <strong className="text-emerald-400">
                          {selectedCloudGameIds.length} {tr('selected', 'seleccionado(s)')}
                        </strong>
                      </span>
                      {filteredUnlinkedCloudGames.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const allSelected = filteredUnlinkedCloudGames.every((m) =>
                              selectedCloudGameIds.includes(m.id)
                            )
                            if (allSelected) {
                              const set = new Set(filteredUnlinkedCloudGames.map((m) => m.id))
                              setSelectedCloudGameIds((prev) => prev.filter((id) => !set.has(id)))
                            } else {
                              setSelectedCloudGameIds((prev) =>
                                Array.from(new Set([...prev, ...filteredUnlinkedCloudGames.map((m) => m.id)]))
                              )
                            }
                          }}
                          className="px-3 py-2 rounded-xl liquid-glass-sub hover:bg-white/10 text-xs font-semibold liquid-text-primary transition"
                        >
                          {filteredUnlinkedCloudGames.every((m) => selectedCloudGameIds.includes(m.id))
                            ? tr('Unselect visible', 'Deseleccionar visibles')
                            : tr('Select visible', 'Seleccionar visibles')}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-7 overflow-y-auto flex-1 min-h-[340px]">
                    {filteredUnlinkedCloudGames.length === 0 ? (
                      <div className="h-72 flex flex-col items-center justify-center gap-3 text-center">
                        <Cloud className="w-10 h-10 liquid-text-muted" />
                        <p className="text-sm font-bold liquid-text-primary">
                          {unlinkedCloudGames.length === 0
                            ? tr('All your cloud games are already linked on this PC.', 'Todos tus juegos en la nube ya están vinculados en esta PC.')
                            : tr('No cloud games match your search.', 'Ningún juego en la nube coincide con tu búsqueda.')}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {filteredUnlinkedCloudGames.map((sync) => {
                          const isSelected = selectedCloudGameIds.includes(sync.id)
                          const pInfo = PROVIDER_META[sync.provider || 'gdrive']
                          return (
                            <div
                              key={sync.id}
                              onClick={() => handleToggleCloudGameSelect(sync.id)}
                              className={`rounded-2xl overflow-hidden cursor-pointer border transition flex flex-col justify-between group ${
                                isSelected
                                  ? theme === 'flat-red'
                                    ? 'bg-[#1a1416] border-2 border-red-500 shadow-lg shadow-red-600/20'
                                    : 'liquid-glass-sub border-2 border-emerald-400 shadow-lg shadow-emerald-500/15'
                                  : 'liquid-glass-sub border-white/10 hover:border-white/30'
                              }`}
                            >
                              <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-indigo-500/20 via-slate-900 to-emerald-500/20 border-b border-white/10">
                                {sync.coverImage ? (
                                  <img
                                    src={sync.coverImage}
                                    alt={sync.name}
                                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                                  />
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-sky-400/70">
                                    <Gamepad2 className="w-8 h-8" />
                                  </div>
                                )}

                                <div className="absolute top-2.5 left-2.5">
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/75 border backdrop-blur-md ${pInfo.accentText} border-white/20`}>
                                    {pInfo.label}
                                  </span>
                                </div>

                                <div className="absolute top-2.5 right-2.5">
                                  <div
                                    className={`w-7 h-7 rounded-xl flex items-center justify-center border transition ${
                                      isSelected
                                        ? theme === 'flat-red'
                                          ? 'bg-red-600 border-red-400 text-white shadow'
                                          : 'bg-emerald-500 border-emerald-300 text-slate-950 shadow'
                                        : 'bg-black/60 border-white/30 text-white/70'
                                    }`}
                                  >
                                    <Check className="w-4 h-4 stroke-[3]" />
                                  </div>
                                </div>

                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-3 pt-7">
                                  <h4 className="text-sm font-extrabold text-white truncate drop-shadow">
                                    {sync.name}
                                  </h4>
                                </div>
                              </div>

                              <div className="p-3 flex items-center justify-between gap-2 text-[11px] liquid-text-secondary">
                                <span className="truncate flex items-center gap-1">
                                  <Laptop className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                                  {sync.lastPushedByDevice || sync.createdByDevice || 'N/A'}
                                </span>
                                <span className="flex-shrink-0">
                                  {sync.lastPushedFileCount} {tr('files', 'arch.')}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  <div className="px-7 py-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 bg-black/25">
                    <span className="text-xs liquid-text-muted">
                      {tr(
                        'Select the cloud games you want to link on this PC and press Continue.',
                        'Selecciona los juegos en la nube que quieres vincular en esta PC y presiona Continuar.'
                      )}
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setIsCloudSyncsModalOpen(false)}
                        className="px-4 py-2.5 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-secondary text-xs font-bold transition"
                      >
                        {tr('Cancel', 'Cancelar')}
                      </button>
                      <button
                        type="button"
                        disabled={selectedCloudGameIds.length === 0}
                        onClick={() => setCloudGameStep('configure')}
                        className={`px-5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg disabled:opacity-40 ${
                          theme === 'flat-red'
                            ? 'bg-red-600 hover:bg-red-500 text-white'
                            : 'bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 text-white'
                        }`}
                      >
                        <span>{tr('Continue', 'Continuar')} ({selectedCloudGameIds.length})</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-7 overflow-y-auto flex-1 min-h-[340px] space-y-3">
                    {unlinkedCloudGames
                      .filter((m) => selectedCloudGameIds.includes(m.id))
                      .map((sync) => {
                        const autoMatch = autoSaveMatches[sync.id]
                        const manualVal = manualPathInputs[sync.id] || ''
                        const resolvedPath = manualVal.trim() || autoMatch?.localPath || ''
                        const isThisSyncing = syncingCloudGameId === sync.id

                        return (
                          <div
                            key={sync.id}
                            className="liquid-glass-sub rounded-2xl p-4 space-y-3 border border-white/10"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900/60 border border-white/15 flex items-center justify-center flex-shrink-0">
                                  {sync.coverImage ? (
                                    <img
                                      src={sync.coverImage}
                                      alt={sync.name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Gamepad2 className="w-5 h-5 text-emerald-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="text-sm font-extrabold liquid-text-primary truncate">
                                      {sync.name}
                                    </h4>
                                    {isThisSyncing ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40 flex items-center gap-1">
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                        {tr('Pulling...', 'Descargando...')}
                                      </span>
                                    ) : autoMatch && !manualVal.trim() ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                                        <Sparkles className="w-3 h-3" />
                                        {tr('Path auto-detected', 'Ruta autodetectada')}
                                      </span>
                                    ) : resolvedPath ? (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40">
                                        {tr('Manual path ready', 'Ruta manual lista')}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                                        {tr('Needs local path', 'Requiere ruta local')}
                                      </span>
                                    )}
                                  </div>
                                  {autoMatch && !manualVal.trim() && (
                                    <code className="block text-[11px] text-emerald-300 font-mono truncate mt-1">
                                      {autoMatch.localPath}
                                    </code>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                disabled={Boolean(busyAction)}
                                value={manualVal}
                                onChange={(e) =>
                                  setManualPathInputs((prev) => ({
                                    ...prev,
                                    [sync.id]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  autoMatch
                                    ? autoMatch.localPath
                                    : tr('Enter or browse local save path...', 'Ingresa o selecciona la ruta local...')
                                }
                                className="flex-1 min-w-[220px] liquid-glass rounded-xl px-3 py-2 text-xs font-mono liquid-text-primary focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleBrowseManualPath(sync)}
                                className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-sky-400 text-xs font-bold flex items-center gap-1.5 transition"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                                {tr('Browse', 'Examinar')}
                              </button>
                              {!autoMatch && (
                                <button
                                  type="button"
                                  disabled={Boolean(busyAction)}
                                  onClick={() => handleAutoDetectSinglePath(sync)}
                                  className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-emerald-400 text-xs font-bold flex items-center gap-1.5 transition"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  {tr('Auto-detect', 'Autodetectar')}
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                  </div>

                  <div className="px-7 py-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 bg-black/25">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => setCloudGameStep('select')}
                      className="px-4 py-2.5 rounded-2xl liquid-glass-sub hover:bg-white/10 disabled:opacity-40 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      {tr('Back', 'Atrás')}
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={handleFinishCloudGamesPull}
                      className={`px-6 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg disabled:opacity-40 ${
                        theme === 'flat-red'
                          ? 'bg-red-600 hover:bg-red-500 text-white'
                          : 'bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 text-white'
                      }`}
                    >
                      {busyAction === 'cloud-games-batch' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{tr('Linking & pulling...', 'Vinculando y descargando...')}</span>
                        </>
                      ) : (
                        <>
                          <ArrowDownToLine className="w-4 h-4" />
                          <span>{tr('Finish & Pull', 'Finalizar y Pull')} ({selectedCloudGameIds.length})</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )
            ) : (
              <>
                <div className="px-7 py-4 border-b border-white/10 bg-black/20 flex items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 liquid-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={cloudSyncSearchQuery}
                      onChange={(e) => setCloudSyncSearchQuery(e.target.value)}
                      placeholder={tr('Search by sync name, cloud folder or service...', 'Buscar por nombre, carpeta en la nube o servicio...')}
                      className="w-full liquid-glass-sub rounded-2xl pl-10 pr-4 py-2.5 text-sm liquid-text-primary placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                    />
                  </div>
                  <span className="text-xs font-bold px-3 py-1.5 rounded-xl liquid-glass-sub liquid-text-secondary">
                    {filteredUnlinkedCloudFiles.length} {tr('found', 'encontrada(s)')}
                  </span>
                </div>

                <div className="p-7 overflow-y-auto flex-1 min-h-[300px] space-y-3">
                  {filteredUnlinkedCloudFiles.length === 0 ? (
                    <div className="h-60 flex flex-col items-center justify-center gap-3 text-center">
                      <Cloud className="w-10 h-10 liquid-text-muted" />
                      <p className="text-sm font-bold liquid-text-primary">
                        {unlinkedCloudFiles.length === 0
                          ? tr('All your cloud folder syncs are already linked on this device.', 'Todas tus sincronizaciones de archivos en la nube ya están vinculadas en este dispositivo.')
                          : tr('No cloud syncs match your search.', 'Ninguna sincronización coincide con tu búsqueda.')}
                      </p>
                    </div>
                  ) : (
                    filteredUnlinkedCloudFiles.map((sync) => {
                      const pInfo = PROVIDER_META[sync.provider || 'gdrive']
                      return (
                        <div
                          key={sync.id}
                          className="liquid-glass-sub rounded-2xl p-4 space-y-3 border border-white/10"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900/60 border border-white/15 flex items-center justify-center flex-shrink-0">
                                {sync.coverImage ? (
                                  <img
                                    src={sync.coverImage}
                                    alt={sync.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <FolderSync className="w-5 h-5 text-sky-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="text-sm font-extrabold liquid-text-primary truncate">
                                    {sync.name}
                                  </h4>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-gradient-to-r border ${pInfo.badgeColor}`}>
                                    {pInfo.label}
                                  </span>
                                </div>
                                <p className="text-[11px] text-sky-400 font-mono truncate mt-0.5">
                                  /{sync.driveFolderPath}
                                </p>
                                <p className="text-[11px] liquid-text-muted">
                                  {tr('Last push:', 'Último push:')} {sync.lastPushedByDevice || sync.createdByDevice || 'N/A'} &bull; {sync.lastPushedFileCount} {tr('files', 'arch.')} &bull; {formatDate(sync.lastPushedAt)}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={manualPathInputs[sync.id] || ''}
                              onChange={(e) =>
                                setManualPathInputs((prev) => ({
                                  ...prev,
                                  [sync.id]: e.target.value,
                                }))
                              }
                              placeholder={tr('Select local folder on this PC...', 'Selecciona la carpeta local en esta PC...')}
                              className="flex-1 min-w-[220px] liquid-glass rounded-xl px-3 py-2 text-xs font-mono liquid-text-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleBrowseManualPath(sync)}
                              disabled={Boolean(busyAction)}
                              className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-sky-400 text-xs font-bold flex items-center gap-1.5 transition"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              {tr('Browse', 'Examinar')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLinkManualPathAndPull(sync, true)}
                              disabled={Boolean(busyAction)}
                              className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition"
                            >
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                              {tr('Link & Pull', 'Vincular y Pull')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLinkManualPathAndPull(sync, false)}
                              disabled={Boolean(busyAction)}
                              className="px-3 py-2 rounded-xl liquid-glass liquid-text-primary text-xs font-bold transition"
                            >
                              {tr('Assign path only', 'Solo asignar ruta')}
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-6 relative z-10">
        {isSettingsMenuOpen ? (
          /* Sección de Configuración (extendida a toda la vista) */
          <div className="w-full space-y-6">
            <div
              className={`pb-5 border-b flex items-center gap-3 ${
                theme === 'flat-red' ? 'border-zinc-800' : 'border-white/15'
              }`}
            >
              <div
                className={`p-2.5 rounded-2xl ${
                  theme === 'flat-red'
                    ? 'bg-red-600/20 border border-red-500 text-red-400'
                    : 'bg-sky-500/20 border border-sky-400/40 text-sky-400'
                }`}
              >
                <Settings className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] liquid-text-muted block">
                  {tr('SYSTEM', 'SISTEMA')}
                </span>
                <h2 className="text-xl font-black tracking-tight liquid-text-primary">
                  {tr('Settings', 'Configuración')}
                </h2>
              </div>
            </div>

            <div className="space-y-6">
              <div className="space-y-2.5">
                <span className="block text-xs font-extrabold uppercase tracking-wider liquid-text-primary">
                  {tr('1. When closing the app', '1. Al cerrar la aplicación')}
                </span>
                <p className="text-xs liquid-text-muted">
                  {tr(
                    'Choose whether SyncSeinen stays running in the background or quits completely.',
                    'Elige si SyncSeinen permanece activo en segundo plano o se cierra por completo.'
                  )}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleChangeCloseBehavior('tray')}
                    className={`w-full px-4 py-3 rounded-2xl text-xs font-bold flex items-center justify-between transition ${
                      closeBehavior === 'tray'
                        ? theme === 'flat-red'
                          ? 'bg-red-600 text-white border border-red-500'
                          : 'liquid-glass-sub text-sky-400 border border-sky-400/50'
                        : theme === 'flat-red'
                          ? 'bg-[#18181c] text-zinc-300 border border-zinc-800 hover:border-red-500/60 hover:text-white'
                          : 'liquid-glass-sub liquid-text-secondary hover:bg-white/10'
                    }`}
                  >
                    <span>{tr('Keep in background (Tray)', 'Quedarse en segundo plano (Bandeja)')}</span>
                    {closeBehavior === 'tray' && <Check className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleChangeCloseBehavior('quit')}
                    className={`w-full px-4 py-3 rounded-2xl text-xs font-bold flex items-center justify-between transition ${
                      closeBehavior === 'quit'
                        ? theme === 'flat-red'
                          ? 'bg-red-600 text-white border border-red-500'
                          : 'liquid-glass-sub text-sky-400 border border-sky-400/50'
                        : theme === 'flat-red'
                          ? 'bg-[#18181c] text-zinc-300 border border-zinc-800 hover:border-red-500/60 hover:text-white'
                          : 'liquid-glass-sub liquid-text-secondary hover:bg-white/10'
                    }`}
                  >
                    <span>{tr('Quit completely', 'Cerrarse por completo')}</span>
                    {closeBehavior === 'quit' && <Check className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div
                className={`border-t ${
                  theme === 'flat-red' ? 'border-zinc-800' : 'border-white/10'
                }`}
              />

              <div className="space-y-2.5">
                <span className="block text-xs font-extrabold uppercase tracking-wider liquid-text-primary">
                  {tr('2. Visual theme', '2. Tema visual')}
                </span>
                <p className="text-xs liquid-text-muted">
                  {tr('Select the app visual style:', 'Selecciona el estilo visual de la aplicación:')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleChangeTheme('liquid')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-2.5 border transition ${
                      theme === 'liquid'
                        ? 'liquid-glass-sub border-sky-400 text-sky-300 shadow-lg shadow-sky-500/15'
                        : theme === 'flat-red'
                          ? 'bg-[#18181c] border-zinc-800 text-zinc-300 hover:border-zinc-600'
                          : 'liquid-glass-sub border-white/10 liquid-text-secondary hover:bg-white/10'
                    }`}
                  >
                    <div
                      className="w-12 h-12 rounded-xl border border-white/25 shadow-md flex-shrink-0"
                      style={{
                        background:
                          'linear-gradient(135deg, #38bdf8 0%, #6366f1 52%, #a855f7 100%)',
                      }}
                    />
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <span>{tr('Liquid Glass', 'Cristal Líquido')}</span>
                      {theme === 'liquid' && <Check className="w-3.5 h-3.5 text-sky-400" />}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleChangeTheme('flat-red')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-2.5 border transition ${
                      theme === 'flat-red'
                        ? 'bg-[#18181c] border-red-500 text-white shadow-lg shadow-red-600/20'
                        : 'liquid-glass-sub border-white/10 liquid-text-secondary hover:bg-white/10'
                    }`}
                  >
                    <div
                      className="w-12 h-12 rounded-xl border border-white/25 shadow-md flex-shrink-0"
                      style={{
                        background:
                          'linear-gradient(135deg, #09090b 0%, #09090b 49.5%, #dc2626 50.5%, #dc2626 100%)',
                      }}
                    />
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <span>{tr('Black & Red', 'Negro y Rojo')}</span>
                      {theme === 'flat-red' && <Check className="w-3.5 h-3.5 text-red-500" />}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleChangeTheme('material')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-2.5 border transition ${
                      theme === 'material'
                        ? 'bg-[#361940] border-[#cf9fff] text-[#f7ebff]'
                        : 'liquid-glass-sub border-white/10 liquid-text-secondary hover:bg-white/10'
                    }`}
                  >
                    <div
                      className="w-12 h-12 rounded-2xl border border-[#cf9fff]/50 flex flex-col items-center justify-center gap-1 p-1.5 flex-shrink-0"
                      style={{ backgroundColor: '#24102b' }}
                    >
                      <div className="w-full h-3 rounded-full" style={{ backgroundColor: '#cf9fff' }} />
                      <div className="w-3/4 h-2.5 rounded-full self-end" style={{ backgroundColor: '#ff9e9d' }} />
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <span>Material</span>
                      {theme === 'material' && <Check className="w-3.5 h-3.5 text-[#cf9fff]" />}
                    </div>
                  </button>
                </div>
              </div>

              <div
                className={`border-t ${
                  theme === 'flat-red' ? 'border-zinc-800' : 'border-white/10'
                }`}
              />

              <div className="space-y-2.5">
                <span className="block text-xs font-extrabold uppercase tracking-wider liquid-text-primary">
                  {tr('3. Language / Idioma', '3. Idioma / Language')}
                </span>
                <p className="text-xs liquid-text-muted">
                  {tr('Choose the display language for SyncSeinen:', 'Elige el idioma de la interfaz de SyncSeinen:')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between transition ${
                      lang === 'en'
                        ? theme === 'flat-red'
                          ? 'bg-red-600 text-white border border-red-500'
                          : 'liquid-glass-sub text-sky-400 border border-sky-400/50'
                        : theme === 'flat-red'
                          ? 'bg-[#18181c] text-zinc-300 border border-zinc-800 hover:border-red-500/60 hover:text-white'
                          : 'liquid-glass-sub liquid-text-secondary hover:bg-white/10'
                    }`}
                  >
                    <span>English</span>
                    {lang === 'en' && <Check className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('es')}
                    className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between transition ${
                      lang === 'es'
                        ? theme === 'flat-red'
                          ? 'bg-red-600 text-white border border-red-500'
                          : 'liquid-glass-sub text-sky-400 border border-sky-400/50'
                        : theme === 'flat-red'
                          ? 'bg-[#18181c] text-zinc-300 border border-zinc-800 hover:border-red-500/60 hover:text-white'
                          : 'liquid-glass-sub liquid-text-secondary hover:bg-white/10'
                    }`}
                  >
                    <span>Español</span>
                    {lang === 'es' && <Check className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {config?.platform === 'win32' && (
                <>
                  <div
                    className={`border-t ${
                      theme === 'flat-red' ? 'border-zinc-800' : 'border-white/10'
                    }`}
                  />

                  <div className="space-y-2.5">
                    <span className="block text-xs font-extrabold uppercase tracking-wider liquid-text-primary">
                      {tr('4. Update channel (Windows only)', '4. Canal de actualizaciones (Solo Windows)')}
                    </span>
                    <p className="text-xs liquid-text-muted">
                      {tr(
                        'Choose whether SyncSeinen updates only on Stable releases or also receives Dev Previews:',
                        'Elige si SyncSeinen se actualiza solo en versiones Estables o también recibe Dev Previews:'
                      )}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => handleChangeUpdateChannel('stable')}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between transition ${
                          updateChannel === 'stable'
                            ? theme === 'flat-red'
                              ? 'bg-red-600 text-white border border-red-500'
                              : 'liquid-glass-sub text-sky-400 border border-sky-400/50'
                            : theme === 'flat-red'
                              ? 'bg-[#18181c] text-zinc-300 border border-zinc-800 hover:border-red-500/60 hover:text-white'
                              : 'liquid-glass-sub liquid-text-secondary hover:bg-white/10'
                        }`}
                      >
                        <span>{tr('Stable releases', 'Versiones estables')}</span>
                        {updateChannel === 'stable' && <Check className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleChangeUpdateChannel('dev-previews')}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between transition ${
                          updateChannel === 'dev-previews'
                            ? theme === 'flat-red'
                              ? 'bg-red-600 text-white border border-red-500'
                            : 'liquid-glass-sub text-amber-400 border border-amber-400/50'
                            : theme === 'flat-red'
                              ? 'bg-[#18181c] text-zinc-300 border border-zinc-800 hover:border-red-500/60 hover:text-white'
                              : 'liquid-glass-sub liquid-text-secondary hover:bg-white/10'
                        }`}
                      >
                        <span>Dev Previews</span>
                        {updateChannel === 'dev-previews' && <Check className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div
                    className={`border-t ${
                      theme === 'flat-red' ? 'border-zinc-800' : 'border-white/10'
                    }`}
                  />

                  <div className="space-y-2.5">
                    <span className="block text-xs font-extrabold uppercase tracking-wider liquid-text-primary">
                      {tr('5. Start with Windows', '5. Iniciar con Windows')}
                    </span>
                    <p className="text-xs liquid-text-muted">
                      {tr(
                        'Automatically launch SyncSeinen in the background (system tray) when Windows starts:',
                        'Inicia SyncSeinen automáticamente en segundo plano (bandeja del sistema) al encender Windows:'
                      )}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => handleChangeLaunchOnStartup(true)}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between transition ${
                          launchOnStartup
                            ? theme === 'flat-red'
                              ? 'bg-red-600 text-white border border-red-500'
                              : 'liquid-glass-sub text-emerald-400 border border-emerald-400/50'
                            : theme === 'flat-red'
                              ? 'bg-[#18181c] text-zinc-300 border border-zinc-800 hover:border-red-500/60 hover:text-white'
                              : 'liquid-glass-sub liquid-text-secondary hover:bg-white/10'
                        }`}
                      >
                        <span>{tr('Enabled (start in background)', 'Activado (iniciar en segundo plano)')}</span>
                        {launchOnStartup && <Check className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleChangeLaunchOnStartup(false)}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between transition ${
                          !launchOnStartup
                            ? theme === 'flat-red'
                              ? 'bg-red-600 text-white border border-red-500'
                              : 'liquid-glass-sub text-sky-400 border border-sky-400/50'
                            : theme === 'flat-red'
                              ? 'bg-[#18181c] text-zinc-300 border border-zinc-800 hover:border-red-500/60 hover:text-white'
                              : 'liquid-glass-sub liquid-text-secondary hover:bg-white/10'
                        }`}
                      >
                        <span>{tr('Disabled', 'Desactivado')}</span>
                        {!launchOnStartup && <Check className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div
              className={`pt-4 border-t flex items-center justify-between ${
                theme === 'flat-red' ? 'border-zinc-800' : 'border-white/15'
              }`}
            >
              <span className="text-xs liquid-text-muted font-mono">
                {config?.rcloneVersion || tr('Rclone engine active', 'Motor Rclone activo')}
              </span>
            </div>
          </div>
        ) : showOnboardingLoginView ? (
          /* Vista de Inicio de Sesión Multi-Servicio (extendida a toda la vista) */
          <div className="w-full py-2 text-center space-y-6">
            <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-sky-400/20 to-indigo-500/20 border border-sky-400/40 text-sky-400 flex items-center justify-center mx-auto shadow-lg shadow-sky-500/15">
              <Cloud className="w-8 h-8" />
            </div>

            <div className="max-w-2xl mx-auto">
              <h2 className="text-2xl font-extrabold liquid-text-primary">
                {tr('Connect your cloud services', 'Conecta tus servicios en la nube')}
              </h2>
              <p className="text-sm liquid-text-secondary mt-2 leading-relaxed">
                {tr('Sign in with ', 'Inicia sesión con ')}
                <strong>Google Drive</strong>, <strong>Dropbox</strong> {tr('or', 'o')}{' '}
                <strong>OneDrive</strong>.{' '}
                {tr('Each service you sign in to will be marked as ', 'Cada servicio en el que inicies sesión se marcará como ')}
                <span className="text-emerald-400 font-semibold">{tr('Signed in', 'Sesión iniciada')}</span>{' '}
                {tr('so you can link multiple accounts before continuing to your syncs.', 'para que puedas vincular varios a la vez antes de pasar a la vista de sincronizaciones.')}
              </p>
            </div>

            {renderOnboardingServiceCards()}

            {/* Botón para ir a la vista de sincronizaciones */}
            <div className="pt-4 border-t border-white/10 flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={!isAuthenticated || Boolean(loggingInProvider)}
                onClick={handleEnterDashboard}
                className={`px-8 py-4 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2.5 transition shadow-xl ${
                  isAuthenticated
                    ? theme === 'flat-red'
                      ? 'bg-red-600 hover:bg-red-500 text-white shadow-red-600/25 cursor-pointer'
                      : 'bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 hover:from-emerald-400 hover:via-sky-400 hover:to-indigo-400 text-white shadow-sky-500/25 cursor-pointer'
                    : 'liquid-glass-sub liquid-text-muted opacity-50 cursor-not-allowed'
                }`}
              >
                <span>{tr('Go to syncs', 'Ir a la vista de sincronizaciones')}</span>
                <ArrowRight className="w-5 h-5" />
              </button>
              <span className="text-xs liquid-text-muted">
                {isAuthenticated
                  ? tr(
                      `You have ${activeProviders.length} linked service(s). You can also add more later from the settings gear.`,
                      `Tienes ${activeProviders.length} servicio(s) vinculado(s). También podrás agregar más después desde el engrane de configuración.`
                    )
                  : tr(
                      'Link at least one service above to access your syncs.',
                      'Vincula al menos un servicio arriba para habilitar el acceso a tus sincronizaciones.'
                    )}
              </span>
            </div>
          </div>
        ) : editingGameSync ? (
          /* Pantalla de edición individual de un videojuego */
          (() => {
            const localMapping = config?.localMappings[editingGameSync.id]
            const isLinked = Boolean(localMapping?.localPath)
            const autoMatch = !isLinked ? autoSaveMatches[editingGameSync.id] : undefined
            const effectiveIgnored = Array.from(
              new Set([
                ...(editingGameSync.ignoredPaths || []),
                ...(localMapping?.ignoredPaths || []),
              ])
            )
            const pInfo = PROVIDER_META[editingGameSync.provider || 'gdrive']
            const isThisBusy =
              busyAction === `push-${editingGameSync.id}` ||
              busyAction === `pull-${editingGameSync.id}` ||
              busyAction === `assign-${editingGameSync.id}` ||
              busyAction === `delete-${editingGameSync.id}` ||
              busyAction === `ignore-${editingGameSync.id}` ||
              busyAction === `cover-${editingGameSync.id}`

            return (
              <div className="max-w-4xl mx-auto mt-2 liquid-glass rounded-3xl overflow-hidden flex flex-col">
                {/* Header con botón de ir para atrás */}
                <div className="px-7 py-5 border-b border-white/15 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setEditingGameSyncId(null)}
                      className="px-3.5 py-2 rounded-2xl liquid-glass-sub hover:bg-white/10 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition flex-shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      {tr('Back', 'Atrás')}
                    </button>

                    <div className="w-11 h-11 rounded-2xl overflow-hidden bg-slate-900/60 border border-white/15 flex items-center justify-center flex-shrink-0">
                      {editingGameSync.coverImage ? (
                        <img
                          src={editingGameSync.coverImage}
                          alt={editingGameSync.name}
                          className="w-full h-full object-cover"
                        />
                      ) : editingGameSync.isGameSave ? (
                        <Gamepad2 className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <FolderSync className="w-5 h-5 text-sky-400" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] liquid-text-muted block">
                        {editingGameSync.isGameSave
                          ? tr('GAME OPTIONS', 'OPCIONES DEL JUEGO')
                          : tr('SYNC OPTIONS', 'OPCIONES DE SINCRONIZACIÓN')}
                      </span>
                      <h2 className="text-xl font-black tracking-tight liquid-text-primary truncate">
                        {editingGameSync.name}
                      </h2>
                    </div>
                  </div>

                  <span
                    className={`text-xs font-bold px-3 py-1 rounded-full bg-gradient-to-r border ${pInfo.badgeColor}`}
                  >
                    {pInfo.label}
                  </span>
                </div>

                {/* Cuerpo de opciones del juego */}
                <div className="p-7 space-y-6">
                  {/* Carátula + Resumen */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="liquid-glass-sub rounded-2xl p-4 flex flex-col items-center justify-between gap-3">
                      <div className="w-full h-32 rounded-xl overflow-hidden bg-slate-950/60 border border-white/10 flex items-center justify-center">
                        {editingGameSync.coverImage ? (
                          <img
                            src={editingGameSync.coverImage}
                            alt={editingGameSync.name}
                            className="w-full h-full object-cover"
                          />
                        ) : editingGameSync.isGameSave ? (
                          <Gamepad2 className="w-10 h-10 text-emerald-400/60" />
                        ) : (
                          <FolderSync className="w-10 h-10 text-sky-400/60" />
                        )}
                      </div>
                      <div className="flex items-center gap-2 w-full">
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => handleChangeCoverForSync(editingGameSync)}
                          className="flex-1 px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 liquid-text-primary text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                        >
                          <ImagePlus className="w-3.5 h-3.5 text-sky-400" />
                          {editingGameSync.coverImage
                            ? tr('Change cover', 'Cambiar carátula')
                            : tr('Add cover', 'Agregar carátula')}
                        </button>
                        {editingGameSync.coverImage && (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleRemoveCoverForSync(editingGameSync)}
                            className="p-2 rounded-xl liquid-glass hover:bg-rose-500/20 text-rose-400 transition"
                            title={tr('Remove cover', 'Quitar carátula')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="liquid-glass-sub rounded-2xl p-4 sm:col-span-2">
                        <span className="liquid-text-muted block text-[11px] font-semibold uppercase tracking-wider">
                          {tr(`Cloud Path (${pInfo.label})`, `Ruta en la nube (${pInfo.label})`)}
                        </span>
                        <span className="text-sky-400 font-semibold font-mono text-xs flex items-center gap-1.5 mt-1 break-all">
                          <Cloud className="w-4 h-4 flex-shrink-0" />/{editingGameSync.driveFolderPath}
                        </span>
                      </div>

                      <div className="liquid-glass-sub rounded-2xl p-4">
                        <span className="liquid-text-muted block text-[11px] font-semibold uppercase tracking-wider">
                          {tr('Last Push', 'Último Push')}
                        </span>
                        <span className="text-emerald-400 font-bold text-sm flex items-center gap-1.5 mt-1 truncate">
                          <Laptop className="w-4 h-4 flex-shrink-0" />
                          {editingGameSync.lastPushedByDevice || editingGameSync.createdByDevice || 'N/A'}
                        </span>
                      </div>

                      <div className="liquid-glass-sub rounded-2xl p-4">
                        <span className="liquid-text-muted block text-[11px] font-semibold uppercase tracking-wider">
                          {tr('Files / Date', 'Archivos / Fecha')}
                        </span>
                        <span className="liquid-text-primary font-semibold text-sm block mt-1 truncate">
                          {editingGameSync.lastPushedFileCount} {tr('files', 'arch.')} &bull;{' '}
                          {formatDate(editingGameSync.lastPushedAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Ruta Local y Opciones */}
                  {isLinked ? (
                    <div className="liquid-glass-sub rounded-2xl p-5 space-y-4">
                      <div className="space-y-1">
                        <span className="liquid-text-muted block text-[11px] font-semibold uppercase tracking-wider">
                          {tr('Local path on this PC', 'Ruta local en esta PC')}
                        </span>
                        <div className="flex items-center gap-2 text-xs min-w-0 bg-black/25 rounded-xl px-3 py-2.5 border border-white/10">
                          <HardDrive className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                          <code className="liquid-text-primary font-mono break-all">
                            {localMapping?.localPath}
                          </code>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => window.syncApi.openLocalPath(localMapping!.localPath)}
                          className="px-4 py-2 rounded-xl liquid-glass hover:bg-white/10 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <FolderOpen className="w-4 h-4 text-sky-400" />
                          {tr('Open', 'Abrir')}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAssignLocalFolderAndPull(editingGameSync, false)}
                          disabled={Boolean(busyAction)}
                          className="px-4 py-2 rounded-xl liquid-glass hover:bg-white/10 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <HardDrive className="w-4 h-4 text-indigo-400" />
                          {tr('Path', 'Ruta')}
                        </button>

                        <button
                          type="button"
                          onClick={() => setEditingIgnoreSync(editingGameSync)}
                          disabled={Boolean(busyAction)}
                          className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-400 text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <EyeOff className="w-4 h-4" />
                          {tr('Ignore', 'Ignorar')} ({effectiveIgnored.length})
                        </button>

                        <button
                          type="button"
                          onClick={() => handleUnlinkLocal(editingGameSync)}
                          disabled={Boolean(busyAction)}
                          className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-400 text-xs font-bold flex items-center gap-1.5 transition ml-auto"
                        >
                          <Link2Off className="w-4 h-4" />
                          {tr('Unlink from this PC', 'Desvincular de esta PC')}
                        </button>
                      </div>

                      {editingGameSync.isGameSave && config?.platform === 'win32' && (
                        <div className="pt-4 border-t border-white/10 space-y-2.5">
                          <span className="liquid-text-muted block text-[11px] font-semibold uppercase tracking-wider">
                            {tr('Game Executable (Auto-sync before launch)', 'Ejecutable del juego (Sincronizar antes de abrir)')}
                          </span>
                          <div className="flex items-center gap-2 text-xs min-w-0 bg-black/25 rounded-xl px-3 py-2.5 border border-white/10">
                            <Rocket className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                            <code className="liquid-text-primary font-mono break-all">
                              {localMapping?.executablePath ||
                                tr('No executable attached', 'Sin ejecutable adjunto')}
                            </code>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handlePickGameExecutable(editingGameSync)}
                              disabled={Boolean(busyAction)}
                              className="px-4 py-2 rounded-xl liquid-glass hover:bg-white/10 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                            >
                              <Rocket className="w-4 h-4 text-emerald-400" />
                              {localMapping?.executablePath
                                ? tr('Change .exe', 'Cambiar .exe')
                                : tr('Attach .exe', 'Adjuntar .exe')}
                            </button>
                            {localMapping?.executablePath && (
                              <button
                                type="button"
                                onClick={() => handleRemoveGameExecutable(editingGameSync)}
                                disabled={Boolean(busyAction)}
                                className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-400 text-xs font-bold flex items-center gap-1.5 transition"
                              >
                                <Trash2 className="w-4 h-4" />
                                {tr('Remove .exe', 'Eliminar .exe')}
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                            <label className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-black/25 border border-white/10 cursor-pointer">
                              <span className="text-xs font-semibold liquid-text-primary">
                                {tr('Auto Pull on launch', 'Pull automático al abrir')}
                              </span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={localMapping?.autoPullOnLaunch !== false}
                                onClick={() =>
                                  handleToggleGameAutoSync(
                                    editingGameSync,
                                    'autoPullOnLaunch',
                                    localMapping?.autoPullOnLaunch === false
                                  )
                                }
                                className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors ${
                                  localMapping?.autoPullOnLaunch !== false
                                    ? theme === 'flat-red'
                                      ? 'bg-red-600'
                                      : 'bg-sky-500'
                                    : 'bg-white/20'
                                }`}
                              >
                                <span
                                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                                    localMapping?.autoPullOnLaunch !== false
                                      ? 'translate-x-4 ml-0.5'
                                      : 'translate-x-0.5'
                                  }`}
                                />
                              </button>
                            </label>

                            <label className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-black/25 border border-white/10 cursor-pointer">
                              <span className="text-xs font-semibold liquid-text-primary">
                                {tr('Auto Push on close', 'Push automático al cerrar')}
                              </span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={localMapping?.autoPushOnExit !== false}
                                onClick={() =>
                                  handleToggleGameAutoSync(
                                    editingGameSync,
                                    'autoPushOnExit',
                                    localMapping?.autoPushOnExit === false
                                  )
                                }
                                className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors ${
                                  localMapping?.autoPushOnExit !== false
                                    ? theme === 'flat-red'
                                      ? 'bg-red-600'
                                      : 'bg-emerald-500'
                                    : 'bg-white/20'
                                }`}
                              >
                                <span
                                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                                    localMapping?.autoPushOnExit !== false
                                      ? 'translate-x-4 ml-0.5'
                                      : 'translate-x-0.5'
                                  }`}
                                />
                              </button>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : autoMatch ? (
                    <div className="liquid-glass-sub rounded-2xl p-5 space-y-3 border border-emerald-400/35">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4" />
                          {tr('Path detected on this PC:', 'Ruta detectada en esta PC:')}
                        </span>
                        {autoMatch.emulatorName && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                            {autoMatch.emulatorName}
                          </span>
                        )}
                      </div>
                      <code className="block text-xs liquid-text-secondary font-mono break-all bg-black/25 px-3 py-2 rounded-xl">
                        {autoMatch.localPath}
                      </code>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAutoPullWithDetectedPath(editingGameSync, autoMatch)}
                          disabled={Boolean(busyAction)}
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition shadow"
                        >
                          <ArrowDownToLine className="w-4 h-4" />
                          {tr('Auto sync', 'Sincronizar automático')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAssignLocalFolderAndPull(editingGameSync, true)}
                          disabled={Boolean(busyAction)}
                          className="px-4 py-2 rounded-xl liquid-glass hover:bg-white/10 liquid-text-primary text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <FolderOpen className="w-4 h-4" />
                          {tr('Pick path manually', 'Elegir ruta manualmente')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="liquid-glass-sub rounded-2xl p-5 space-y-3 border border-amber-400/30">
                      <span className="text-xs font-bold text-amber-400 block">
                        {tr('Assign local path on this PC', 'Asignar ruta local en esta PC')}
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={manualPathInputs[editingGameSync.id] || ''}
                          onChange={(e) =>
                            setManualPathInputs((prev) => ({
                              ...prev,
                              [editingGameSync.id]: e.target.value,
                            }))
                          }
                          placeholder="C:\path\to\save..."
                          className="flex-1 min-w-0 liquid-glass rounded-xl px-3 py-2 text-xs font-mono liquid-text-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleBrowseManualPath(editingGameSync)}
                          disabled={Boolean(busyAction)}
                          className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-sky-400 text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <FolderOpen className="w-4 h-4" />
                          {tr('Browse', 'Examinar')}
                        </button>
                        {editingGameSync.isGameSave && (
                          <button
                            type="button"
                            onClick={() => handleAutoDetectSinglePath(editingGameSync)}
                            disabled={Boolean(busyAction)}
                            className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-emerald-400 text-xs font-bold flex items-center gap-1.5 transition"
                          >
                            {busyAction === `autodetect-${editingGameSync.id}` ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Sparkles className="w-4 h-4" />
                            )}
                            {tr('Auto-detect path', 'Autodetectar ruta')}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleLinkManualPathAndPull(editingGameSync, true)}
                          disabled={Boolean(busyAction)}
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition"
                        >
                          <ArrowDownToLine className="w-4 h-4" />
                          {tr('Link & Pull', 'Vincular y Pull')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLinkManualPathAndPull(editingGameSync, false)}
                          disabled={Boolean(busyAction)}
                          className="px-4 py-2 rounded-xl liquid-glass liquid-text-primary text-xs font-bold transition"
                        >
                          {tr('Assign path only', 'Solo asignar ruta')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer de acciones rápidas y eliminar */}
                <div className="px-7 py-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {isLinked && (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePullOne(editingGameSync)}
                          disabled={Boolean(busyAction)}
                          className="px-5 py-2.5 rounded-2xl bg-sky-500/20 hover:bg-sky-500 border border-sky-400/40 text-sky-400 hover:text-white disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          {busyAction === `pull-${editingGameSync.id}` ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ArrowDownToLine className="w-4 h-4" />
                          )}
                          Pull
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePushOne(editingGameSync)}
                          disabled={Boolean(busyAction)}
                          className="px-5 py-2.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/40 text-emerald-400 hover:text-white disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          {busyAction === `push-${editingGameSync.id}` ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ArrowUpFromLine className="w-4 h-4" />
                          )}
                          Push
                        </button>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteSyncMetadata(editingGameSync)}
                    disabled={Boolean(busyAction) || isThisBusy}
                    className="px-4 py-2.5 rounded-2xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/30 text-rose-400 text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                    {editingGameSync.isGameSave
                      ? tr('Delete game', 'Eliminar juego')
                      : tr('Delete sync', 'Eliminar sincronización')}
                  </button>
                </div>
              </div>
            )
          })()
        ) : (
          /* Vista de Sincronizaciones Dividida en 2: Archivos Normales y Saves de Juegos */
          <div className="space-y-8">
            {/* Barra Superior General */}
            <div className="liquid-glass rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-extrabold liquid-text-primary flex items-center gap-2.5">
                  {activeSection === 'games' ? (
                    <>
                      <Gamepad2 className="w-5 h-5 text-emerald-400" />
                      <span>{tr('Game Saves by Service', 'Saves de Videojuegos por Servicio')}</span>
                    </>
                  ) : (
                    <span>{tr('Regular Files by Service', 'Archivos Normales por Servicio')}</span>
                  )}
                </h2>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {/* View Mode Toggle: Grid vs List */}
                <div className="flex items-center liquid-glass-sub rounded-2xl p-1">
                  <button
                    type="button"
                    onClick={() => handleChangeViewMode('grid')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                      viewMode === 'grid'
                        ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-md'
                        : 'liquid-text-muted hover:liquid-text-primary'
                    }`}
                    title={tr('Card grid view', 'Vista en cuadrícula de cartas')}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    {tr('Cards', 'Cartas')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeViewMode('list')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                      viewMode === 'list'
                        ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-md'
                        : 'liquid-text-muted hover:liquid-text-primary'
                    }`}
                    title={tr('List row view', 'Vista en filas')}
                  >
                    <List className="w-3.5 h-3.5" />
                    {tr('Rows', 'Filas')}
                  </button>
                </div>

                <button
                  onClick={() => refreshMetadatas()}
                  disabled={loadingSyncs || Boolean(busyAction)}
                  className="px-3.5 py-2.5 rounded-2xl liquid-glass-sub hover:opacity-90 disabled:opacity-50 liquid-text-primary text-xs font-semibold flex items-center gap-1.5 transition"
                  title={tr('Reload metadata from all connected services', 'Volver a leer metadatas de todos los servicios conectados')}
                >
                  <RefreshCw className={`w-4 h-4 ${loadingSyncs ? 'animate-spin text-sky-400' : ''}`} />
                  {tr('Refresh all', 'Actualizar todo')}
                </button>

                <button
                  type="button"
                  onClick={handleOpenCloudModal}
                  disabled={Boolean(busyAction)}
                  className="px-3.5 py-2.5 rounded-2xl liquid-glass-sub hover:opacity-90 disabled:opacity-50 liquid-text-primary text-xs font-semibold flex items-center gap-1.5 transition"
                  title={
                    activeSection === 'games'
                      ? tr('Games in your clouds not yet linked on this PC', 'Juegos en tu nube sin vincular en esta PC')
                      : tr('Folder syncs in your clouds not yet linked on this PC', 'Sincronizaciones en tu nube sin vincular en esta PC')
                  }
                >
                  <Cloud className="w-4 h-4 text-sky-400" />
                  <span>{tr('In Cloud', 'En la nube')}</span>
                  {(activeSection === 'games' ? unlinkedCloudGames.length : unlinkedCloudFiles.length) > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-sky-500/25 text-sky-300 text-[10px] font-extrabold">
                      {activeSection === 'games' ? unlinkedCloudGames.length : unlinkedCloudFiles.length}
                    </span>
                  )}
                </button>

                <button
                  onClick={() =>
                    activeSection === 'games' ? handleOpenGameScanner() : handleOpenCreateModal()
                  }
                  disabled={Boolean(busyAction)}
                  className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 hover:from-indigo-400 hover:via-sky-400 hover:to-emerald-400 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-sky-500/25 transition"
                >
                  <Plus className="w-4 h-4" />
                  {tr('New Sync', 'Nueva Sincronización')}
                </button>
              </div>
            </div>

            {activeSection === 'games' && linkedSectionMetadatas.length === 0 ? (
              /* Pantalla vacía de Saves de Videojuegos: al pulsar donde deberían ir las sincronizaciones se abre el menú estilo pausa de escaneo */
              <div
                onClick={() => !busyAction && handleOpenGameScanner()}
                className={`rounded-3xl p-14 text-center cursor-pointer border-2 border-dashed transition group flex flex-col items-center justify-center gap-4 min-h-[360px] ${
                  theme === 'flat-red'
                    ? 'bg-[#121215]/90 border-red-500/50 hover:border-red-500 hover:bg-[#18181c]'
                    : 'liquid-glass border-emerald-400/40 hover:border-emerald-400/80 hover:bg-white/5'
                }`}
                title="Haz clic aquí para escanear los saves de videojuegos instalados en tu PC"
              >
                <div
                  className={`w-20 h-20 rounded-3xl flex items-center justify-center transition group-hover:scale-110 ${
                    theme === 'flat-red'
                      ? 'bg-red-600/20 border border-red-500 text-red-400'
                      : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 shadow-lg shadow-emerald-500/15'
                  }`}
                >
                  <Gamepad2 className="w-10 h-10" />
                </div>

                <div className="max-w-lg space-y-2">
                  <h3 className="text-xl font-black liquid-text-primary">
                    {tr('Click here to scan for Game & Emulator Saves on your PC', 'Haz clic aquí para buscar Saves de Videojuegos y Emuladores en tu PC')}
                  </h3>
                  <p className="text-xs liquid-text-secondary leading-relaxed">
                    {tr(
                      'Clicking here opens automatic save detection for PC games, emulators, and ports with covers from ',
                      'Al pulsar en esta área se abrirá el menú de detección automática de partidas guardadas en videojuegos de PC, emuladores y ports/recompilaciones con carátulas de '
                    )}
                    <strong>SteamGridDB</strong>{' '}
                    {tr('so you can select and sync your saves.', 'para que selecciones y sincronices tus saves.')}
                  </p>
                </div>

                <span
                  className={`mt-1 px-5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 shadow-lg transition ${
                    theme === 'flat-red'
                      ? 'bg-red-600 group-hover:bg-red-500 text-white'
                      : 'bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 text-white'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{tr('Scan Game & Emulator Saves', 'Escanear Saves de Videojuegos y Emuladores')}</span>
                </span>
              </div>
            ) : (
              <>
                {activeSection === 'files' && linkedSectionMetadatas.length === 0 && (
                  <div className="liquid-glass rounded-3xl p-10 text-center space-y-3">
                    <FolderSync className="w-10 h-10 text-sky-400 mx-auto" />
                    <h3 className="text-lg font-extrabold liquid-text-primary">
                      {tr('No regular syncs linked on this PC yet', 'Aún no hay sincronizaciones vinculadas en esta PC')}
                    </h3>
                    <p className="text-xs liquid-text-muted max-w-md mx-auto">
                      {tr(
                        'Create a new sync with + New Sync or browse your cloud accounts above to link an existing folder.',
                        'Crea una nueva con + Nueva Sincronización o explora tus nubes arriba para vincular una carpeta existente.'
                      )}
                    </p>
                  </div>
                )}

                {/* Secciones Divididas por Cada Servicio Conectado */}
                {activeProviders.map((provider) => {
                  const pInfo = PROVIDER_META[provider]
                  const isSyncPendingPull = (sync: SyncMetadata): boolean => {
                    const currentDev = (config?.deviceName || '').trim()
                    const lastDev = (sync.lastPushedByDevice || sync.createdByDevice || '').trim()
                    if (!currentDev || !lastDev || currentDev === lastDev) return false
                    const localMapping = config?.localMappings[sync.id]
                    if (localMapping?.lastPulledAt && sync.lastPushedAt) {
                      const pulledMs = Date.parse(localMapping.lastPulledAt)
                      const pushedMs = Date.parse(sync.lastPushedAt)
                      if (!Number.isNaN(pulledMs) && !Number.isNaN(pushedMs) && pulledMs >= pushedMs) {
                        return false
                      }
                    }
                    return true
                  }
                  const serviceMetas = linkedSectionMetadatas
                    .filter((m) => (m.provider || 'gdrive') === provider)
                    .sort((a, b) => {
                      const aPending = isSyncPendingPull(a) ? 1 : 0
                      const bPending = isSyncPendingPull(b) ? 1 : 0
                      return bPending - aPending
                    })
                  if (serviceMetas.length === 0) return null
                  const serviceLinkedCount = serviceMetas.length

                  return (
                    <section key={provider} className="space-y-4">
                      {/* Encabezado limpio en línea: (icono) Nombre -------- Pull  Push */}
                      <div className="flex items-center gap-3.5 px-1">
                        <div className="flex items-center gap-2.5 flex-shrink-0">
                          <div className="w-8 h-8 rounded-xl liquid-glass-sub flex items-center justify-center">
                            <ProviderIcon provider={provider} className="w-4 h-4" />
                          </div>
                          <h3 className="text-base font-extrabold liquid-text-primary tracking-tight">
                            {pInfo.label}
                          </h3>
                        </div>

                        {/* Línea divisoria horizontal */}
                        <div
                          className={`flex-1 h-px ${
                            theme === 'flat-red' ? 'bg-zinc-800' : 'bg-white/15'
                          }`}
                        />

                        {/* Botones de Pull y Push para toda la sección del servicio */}
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            onClick={() => handlePullAll(provider)}
                            disabled={serviceLinkedCount === 0 || Boolean(busyAction)}
                            className="px-3.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500 border border-sky-400/40 text-sky-400 hover:text-white disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 transition"
                            title={`Hacer Pull a todas las sincronizaciones vinculadas en ${pInfo.label}`}
                          >
                            {busyAction === `pull-all-${provider}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                            )}
                            Pull
                          </button>

                          <button
                            onClick={() => handlePushAll(provider)}
                            disabled={serviceLinkedCount === 0 || Boolean(busyAction)}
                            className="px-3.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/40 text-emerald-400 hover:text-white disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 transition"
                            title={`Hacer Push a todas las sincronizaciones vinculadas en ${pInfo.label}`}
                          >
                            {busyAction === `push-all-${provider}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ArrowUpFromLine className="w-3.5 h-3.5" />
                            )}
                            Push
                          </button>
                        </div>
                      </div>

                      {/* Lista o Cuadrícula de Sincronizaciones de este Servicio */}
                      {loadingSyncs && serviceMetas.length === 0 ? (
                        <div className="liquid-glass rounded-3xl p-8 flex flex-col items-center justify-center liquid-text-muted gap-3">
                          <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                          <p className="text-xs font-medium">
                            {tr(`Checking syncs in ${pInfo.label}...`, `Consultando sincronizaciones en ${pInfo.label}...`)}
                          </p>
                        </div>
                      ) : serviceMetas.length === 0 ? (
                        activeSection === 'games' ? (
                          <div
                            onClick={() => !busyAction && handleOpenGameScanner()}
                            className="liquid-glass rounded-3xl p-6 text-center cursor-pointer border border-dashed border-emerald-400/35 hover:border-emerald-400 transition"
                          >
                            <p className="text-xs liquid-text-secondary">
                              {tr('No game saves synced in ', 'No hay saves de videojuegos sincronizados en ')}
                              <strong>{pInfo.label}</strong>.{' '}
                              <span className="text-emerald-400 font-bold underline">
                                {tr('Click here to scan your installed games', 'Haz clic aquí para escanear tus juegos instalados')}
                              </span>
                              .
                            </p>
                          </div>
                        ) : (
                          <div className="liquid-glass rounded-3xl p-6 text-center">
                            <p className="text-xs liquid-text-muted">
                              {tr('No syncs registered in ', 'No hay sincronizaciones registradas en ')}
                              <strong>{pInfo.label}</strong>.{' '}
                              {tr('Use the top button ', 'Usa el botón superior ')}
                              <strong>+ {tr('New Sync', 'Nueva Sincronización')}</strong>{' '}
                              {tr('to add one.', 'para agregar una.')}
                            </p>
                          </div>
                        )
                      ) : viewMode === 'grid' ? (
                        /* VISTA EN CUADRÍCULA DE CARTAS (GRID VIEW) */
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                          {serviceMetas.map((sync) => {
                            const localMapping = config?.localMappings[sync.id]
                            const isLinked = Boolean(localMapping?.localPath)
                            const isGame = Boolean(sync.isGameSave) || activeSection === 'games'
                            const isPendingPull = isSyncPendingPull(sync)
                            const autoMatch = !isLinked ? autoSaveMatches[sync.id] : undefined
                            const effectiveIgnored = Array.from(
                              new Set([
                                ...(sync.ignoredPaths || []),
                                ...(localMapping?.ignoredPaths || []),
                              ])
                            )
                            const isThisBusy =
                              busyAction === `push-${sync.id}` ||
                              busyAction === `pull-${sync.id}` ||
                              busyAction === `assign-${sync.id}` ||
                              busyAction === `delete-${sync.id}` ||
                              busyAction === `ignore-${sync.id}` ||
                              busyAction === `cover-${sync.id}`

                            return (
                              <div
                                key={sync.id}
                                className={`liquid-glass-card rounded-3xl overflow-hidden flex flex-col justify-between group ${
                                  isPendingPull
                                    ? theme === 'flat-red'
                                      ? 'ring-2 ring-red-500/80'
                                      : 'ring-2 ring-sky-400/70 shadow-lg shadow-sky-500/15'
                                    : ''
                                }`}
                              >
                                <div>
                                  {/* Cover Image Header */}
                                  <div className="relative h-44 w-full overflow-hidden bg-gradient-to-br from-indigo-500/25 via-sky-500/20 to-emerald-500/25 border-b border-white/15">
                                    {sync.coverImage ? (
                                      <img
                                        src={sync.coverImage}
                                        alt={sync.name}
                                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-sky-400/70">
                                        {isGame ? (
                                          <Gamepad2 className="w-10 h-10 stroke-[1.5]" />
                                        ) : (
                                          <FolderSync className="w-10 h-10 stroke-[1.5]" />
                                        )}
                                        <span className="text-xs font-medium liquid-text-muted">
                                          {tr('No cover', 'Sin carátula')}
                                        </span>
                                      </div>
                                    )}

                                    {/* Top Floating Badges on Cover */}
                                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {isPendingPull && (
                                          <span className="text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-sky-500/90 text-white border border-sky-300/60 flex items-center gap-1 shadow">
                                            <ArrowDownToLine className="w-3 h-3" />
                                            {tr('Pending Pull', 'Pendiente de Pull')}
                                          </span>
                                        )}
                                        {!isLinked && (
                                          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-amber-300 border border-amber-400/40 shadow">
                                            {tr('Not linked on PC', 'Sin vincular en PC')}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    {/* Bottom Title Overlay on Cover */}
                                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 pt-8">
                                      <h3 className="text-base font-extrabold text-white truncate drop-shadow">
                                        {sync.name}
                                      </h3>
                                      {!isGame && (
                                        <p className="text-[11px] text-sky-300 font-mono truncate flex items-center gap-1">
                                          <Cloud className="w-3 h-3 flex-shrink-0" />/{sync.driveFolderPath}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  {/* Card Body */}
                                  <div className="p-4 space-y-3">
                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                      <div className="liquid-glass-sub rounded-2xl p-2.5">
                                        <span className="liquid-text-muted block text-[10px]">
                                          {tr('Last Push', 'Último Push')}
                                        </span>
                                        <span className="text-emerald-400 font-bold flex items-center gap-1 mt-0.5 truncate">
                                          <Laptop className="w-3 h-3 flex-shrink-0" />
                                          {sync.lastPushedByDevice || sync.createdByDevice || 'N/A'}
                                        </span>
                                      </div>

                                      <div className="liquid-glass-sub rounded-2xl p-2.5">
                                        <span className="liquid-text-muted block text-[10px]">
                                          {tr('Files / Date', 'Archivos / Fecha')}
                                        </span>
                                        <span className="liquid-text-primary font-semibold block mt-0.5 truncate">
                                          {sync.lastPushedFileCount} {tr('files', 'arch.')} &bull;{' '}
                                          {formatDate(sync.lastPushedAt)}
                                        </span>
                                      </div>
                                    </div>

                                    {isLinked ? null : autoMatch ? (
                                      <div className="liquid-glass-sub rounded-2xl p-3 space-y-2 border border-emerald-400/35">
                                        <div className="flex items-center justify-between gap-1.5">
                                          <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                                            <Sparkles className="w-3 h-3" />
                                            {tr('Path detected on this PC:', 'Ruta detectada en esta PC:')}
                                          </span>
                                          {autoMatch.emulatorName && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                                              {autoMatch.emulatorName}
                                            </span>
                                          )}
                                        </div>
                                        <code
                                          className="block text-[10px] liquid-text-secondary font-mono truncate bg-black/25 px-2 py-1 rounded-lg"
                                          title={autoMatch.localPath}
                                        >
                                          {autoMatch.localPath}
                                        </code>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => handleAutoPullWithDetectedPath(sync, autoMatch)}
                                            disabled={Boolean(busyAction)}
                                            className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1 transition shadow"
                                          >
                                            {busyAction === `assign-${sync.id}` ? (
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              <ArrowDownToLine className="w-3.5 h-3.5" />
                                            )}
                                            {tr('Auto sync', 'Sincronizar automático')}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleAssignLocalFolderAndPull(sync, true)}
                                            disabled={Boolean(busyAction)}
                                            title={tr('Pick path manually', 'Elegir ruta manualmente')}
                                            className="px-2 py-1.5 rounded-xl liquid-glass hover:bg-white/10 liquid-text-secondary text-[11px] font-semibold flex items-center gap-1 transition"
                                          >
                                            <FolderOpen className="w-3 h-3" />
                                            Manual
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="liquid-glass-sub rounded-2xl p-3 space-y-2 border-amber-400/30">
                                        <p className="text-[11px] liquid-text-secondary flex items-center gap-1.5">
                                          {scanningAutoPaths && isGame ? (
                                            <>
                                              <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
                                              <span>{tr('Searching path on this PC...', 'Buscando ruta en esta PC...')}</span>
                                            </>
                                          ) : (
                                            <span>{tr('Enter or select the path on this PC:', 'Ingresa o selecciona la ruta en esta PC:')}</span>
                                          )}
                                        </p>
                                        <div className="flex items-center gap-1">
                                          <input
                                            type="text"
                                            value={manualPathInputs[sync.id] || ''}
                                            onChange={(e) =>
                                              setManualPathInputs((prev) => ({
                                                ...prev,
                                                [sync.id]: e.target.value,
                                              }))
                                            }
                                            placeholder="C:\path\to\save..."
                                            className="flex-1 min-w-0 liquid-glass rounded-lg px-2 py-1 text-[11px] font-mono liquid-text-primary focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => handleBrowseManualPath(sync)}
                                            disabled={Boolean(busyAction)}
                                            title={tr('Select folder from your computer', 'Seleccionar carpeta desde tu computadora')}
                                            className="p-1.5 rounded-lg liquid-glass hover:bg-white/10 text-sky-400 transition"
                                          >
                                            <FolderOpen className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => handleLinkManualPathAndPull(sync, true)}
                                            disabled={Boolean(busyAction)}
                                            className="flex-1 py-1.5 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1 transition"
                                          >
                                            <ArrowDownToLine className="w-3.5 h-3.5" />
                                            {tr('Link & Pull', 'Vincular y Pull')}
                                          </button>
                                          {!isGame && (
                                            <button
                                              onClick={() => setEditingIgnoreSync(sync)}
                                              disabled={Boolean(busyAction)}
                                              className="p-1.5 rounded-xl liquid-glass text-amber-400"
                                              title="Ignorar archivos"
                                            >
                                              <EyeOff className="w-4 h-4" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Card Footer Controls */}
                                <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                                  {isLinked && (
                                    <>
                                      <button
                                        onClick={() => handlePullOne(sync)}
                                        disabled={Boolean(busyAction)}
                                        className="flex-1 py-2.5 rounded-2xl bg-sky-500/20 hover:bg-sky-500 border border-sky-400/40 text-sky-400 hover:text-white disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                                      >
                                        {busyAction === `pull-${sync.id}` ? (
                                          <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                          <ArrowDownToLine className="w-4 h-4" />
                                        )}
                                        Pull
                                      </button>

                                      <button
                                        onClick={() => handlePushOne(sync)}
                                        disabled={Boolean(busyAction)}
                                        className="flex-1 py-2.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/40 text-emerald-400 hover:text-white disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                                      >
                                        {busyAction === `push-${sync.id}` ? (
                                          <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                          <ArrowUpFromLine className="w-4 h-4" />
                                        )}
                                        Push
                                      </button>
                                    </>
                                  )}

                                  <button
                                    onClick={() => setEditingGameSyncId(sync.id)}
                                    disabled={Boolean(busyAction) || isThisBusy}
                                    className="p-2.5 rounded-2xl liquid-glass-sub hover:bg-sky-500/20 liquid-text-muted hover:text-sky-400 transition ml-auto"
                                    title={isGame ? tr('Edit game', 'Editar juego') : tr('Edit sync', 'Editar sincronización')}
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        /* VISTA EN FILA / LISTA (ROW VIEW) */
                        <div className="grid grid-cols-1 gap-4">
                          {serviceMetas.map((sync) => {
                            const localMapping = config?.localMappings[sync.id]
                            const isLinked = Boolean(localMapping?.localPath)
                            const isGame = Boolean(sync.isGameSave) || activeSection === 'games'
                            const isPendingPull = isSyncPendingPull(sync)
                            const autoMatch = !isLinked ? autoSaveMatches[sync.id] : undefined
                            const effectiveIgnored = Array.from(
                              new Set([
                                ...(sync.ignoredPaths || []),
                                ...(localMapping?.ignoredPaths || []),
                              ])
                            )
                            const isThisBusy =
                              busyAction === `push-${sync.id}` ||
                              busyAction === `pull-${sync.id}` ||
                              busyAction === `assign-${sync.id}` ||
                              busyAction === `delete-${sync.id}` ||
                              busyAction === `ignore-${sync.id}` ||
                              busyAction === `cover-${sync.id}`

                            return (
                              <div
                                key={sync.id}
                                className={`liquid-glass-card rounded-3xl p-5 ${
                                  isPendingPull
                                    ? theme === 'flat-red'
                                      ? 'ring-2 ring-red-500/80'
                                      : 'ring-2 ring-sky-400/70 shadow-lg shadow-sky-500/15'
                                    : ''
                                }`}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-4">
                                  {/* Cover Thumbnail on the left of the row */}
                                  <div className="relative w-28 h-28 rounded-2xl overflow-hidden liquid-glass-sub flex-shrink-0 border border-white/15">
                                    {sync.coverImage ? (
                                      <img
                                        src={sync.coverImage}
                                        alt={sync.name}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex flex-col items-center justify-center text-sky-400/75 gap-1">
                                        {isGame ? (
                                          <Gamepad2 className="w-6 h-6" />
                                        ) : (
                                          <FolderSync className="w-6 h-6" />
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  <div className="space-y-2 flex-1 min-w-[260px]">
                                    <div className="flex items-center gap-2.5 flex-wrap">
                                      <h3 className="text-base font-extrabold liquid-text-primary">
                                        {sync.name}
                                      </h3>
                                      {isPendingPull && (
                                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/50 flex items-center gap-1">
                                          <ArrowDownToLine className="w-3 h-3" />
                                          {tr('Pending Pull', 'Pendiente de Pull')}
                                        </span>
                                      )}
                                      {!isLinked && (
                                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-400/30">
                                          {tr(`Available on ${pInfo.label} • No local path assigned`, `Disponible en ${pInfo.label} • Sin ruta local asignada`)}
                                        </span>
                                      )}
                                      {!isGame && effectiveIgnored.length > 0 && (
                                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-400/30 flex items-center gap-1">
                                          <EyeOff className="w-3 h-3" />
                                          {effectiveIgnored.length} {tr('ignored', 'ignorado(s)')}
                                        </span>
                                      )}
                                    </div>

                                    {/* Metadata info badges */}
                                    <div className={`grid grid-cols-1 ${isGame ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-2.5 pt-1 text-xs`}>
                                      {!isGame && (
                                        <div className="liquid-glass-sub rounded-2xl p-2.5">
                                          <span className="liquid-text-muted block text-[11px]">
                                            {tr(`Folder in ${pInfo.label}`, `Carpeta en ${pInfo.label}`)}
                                          </span>
                                          <span
                                            className="text-sky-400 font-semibold font-mono flex items-center gap-1.5 mt-0.5 truncate"
                                            title={`/${sync.driveFolderPath}`}
                                          >
                                            <Cloud className="w-3.5 h-3.5 flex-shrink-0" />/
                                            {sync.driveFolderPath}
                                          </span>
                                        </div>
                                      )}

                                      <div className="liquid-glass-sub rounded-2xl p-2.5">
                                        <span className="liquid-text-muted block text-[11px]">
                                          {tr('Last push device', 'Último dispositivo que subió (Push)')}
                                        </span>
                                        <span className="text-emerald-400 font-bold flex items-center gap-1.5 mt-0.5 truncate">
                                          <Laptop className="w-3.5 h-3.5 flex-shrink-0" />
                                          {sync.lastPushedByDevice || sync.createdByDevice || 'N/A'}
                                        </span>
                                      </div>

                                      <div className="liquid-glass-sub rounded-2xl p-2.5">
                                        <span className="liquid-text-muted block text-[11px]">
                                          {tr('Last upload / Files', 'Última subida / Archivos')}
                                        </span>
                                        <span className="liquid-text-primary font-semibold block mt-0.5 truncate">
                                          {formatDate(sync.lastPushedAt)} ({sync.lastPushedFileCount}{' '}
                                          {tr('files', 'arch.')})
                                        </span>
                                      </div>
                                    </div>

                                    {/* Local folder section */}
                                    {isLinked ? null : autoMatch ? (
                                      <div className="mt-3 p-3.5 rounded-2xl liquid-glass-sub border border-emerald-400/35 flex flex-wrap items-center justify-between gap-3">
                                        <div className="space-y-1 min-w-[220px] flex-1">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                                              <Sparkles className="w-3.5 h-3.5" />
                                              {tr('Path automatically detected on this PC:', 'Ruta detectada automáticamente en esta PC:')}
                                            </span>
                                            {autoMatch.emulatorName && (
                                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/40">
                                                {autoMatch.emulatorName}
                                                {autoMatch.systemName ? ` • ${autoMatch.systemName}` : ''}
                                              </span>
                                            )}
                                          </div>
                                          <code className="block text-xs liquid-text-primary font-mono truncate">
                                            {autoMatch.localPath}
                                          </code>
                                        </div>

                                        <div className="flex items-center gap-2 flex-wrap">
                                          <button
                                            type="button"
                                            onClick={() => handleAutoPullWithDetectedPath(sync, autoMatch)}
                                            disabled={Boolean(busyAction)}
                                            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition shadow-md"
                                          >
                                            {busyAction === `assign-${sync.id}` ? (
                                              <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : (
                                              <ArrowDownToLine className="w-4 h-4" />
                                            )}
                                            {tr('Auto sync (Pull)', 'Sincronizar automático (Pull)')}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleAssignLocalFolderAndPull(sync, true)}
                                            disabled={Boolean(busyAction)}
                                            title={tr('Pick path manually', 'Elegir ruta manualmente')}
                                            className="px-2.5 py-2 rounded-xl liquid-glass hover:bg-white/10 liquid-text-secondary text-[11px] font-semibold flex items-center gap-1 transition"
                                          >
                                            <FolderOpen className="w-3.5 h-3.5" />
                                            Manual
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="mt-3 p-3 rounded-2xl liquid-glass-sub border-amber-400/30 space-y-2.5">
                                        <p className="text-xs liquid-text-secondary flex items-center gap-2">
                                          {scanningAutoPaths && isGame ? (
                                            <>
                                              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                                              <span>{tr('Automatically searching save path on this computer...', 'Buscando ruta de guardado automáticamente en esta computadora...')}</span>
                                            </>
                                          ) : (
                                            <span>
                                              {tr('Path not found automatically. Enter or select it from your computer to download files:', 'No se encontró la ruta automáticamente. Ingrésala o selecciónala desde tu computadora para descargar los archivos:')}
                                            </span>
                                          )}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <div className="flex items-center gap-1.5 flex-1 min-w-[220px]">
                                            <input
                                              type="text"
                                              value={manualPathInputs[sync.id] || ''}
                                              onChange={(e) =>
                                                setManualPathInputs((prev) => ({
                                                  ...prev,
                                                  [sync.id]: e.target.value,
                                                }))
                                              }
                                              placeholder={tr('Enter or select path on this computer...', 'Ingresa o selecciona la ruta en esta computadora...')}
                                              className="flex-1 min-w-0 liquid-glass rounded-xl px-3 py-2 text-xs font-mono liquid-text-primary focus:outline-none"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleBrowseManualPath(sync)}
                                              disabled={Boolean(busyAction)}
                                              className="px-3 py-2 rounded-xl liquid-glass hover:bg-white/10 text-sky-400 text-xs font-semibold flex items-center gap-1.5 transition"
                                              title={tr('Select folder from your computer', 'Seleccionar carpeta desde tu computadora')}
                                            >
                                              <FolderOpen className="w-3.5 h-3.5" />
                                              {tr('Browse', 'Examinar')}
                                            </button>
                                          </div>
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <button
                                              onClick={() => setEditingIgnoreSync(sync)}
                                              disabled={Boolean(busyAction)}
                                              className="px-3 py-2 rounded-xl liquid-glass text-amber-400 text-xs font-semibold flex items-center gap-1.5 transition"
                                            >
                                              <EyeOff className="w-3.5 h-3.5" />
                                              {tr('Ignore', 'Ignorar')} ({effectiveIgnored.length})
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleLinkManualPathAndPull(sync, true)}
                                              disabled={Boolean(busyAction)}
                                              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition shadow-md"
                                            >
                                              <ArrowDownToLine className="w-4 h-4" />
                                              {tr('Link & Pull', 'Vincular y Hacer Pull')}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleLinkManualPathAndPull(sync, false)}
                                              disabled={Boolean(busyAction)}
                                              className="px-3 py-2 rounded-xl liquid-glass liquid-text-primary text-xs font-semibold transition"
                                            >
                                              {tr('Assign path only', 'Solo asignar ruta')}
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Individual Pull / Push & Delete Controls */}
                                  <div className="flex items-center gap-2 self-center">
                                    {isLinked && (
                                      <>
                                        <button
                                          onClick={() => handlePullOne(sync)}
                                          disabled={Boolean(busyAction)}
                                          className="px-4 py-2.5 rounded-2xl bg-sky-500/20 hover:bg-sky-500 border border-sky-400/40 text-sky-400 hover:text-white disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 shadow-md transition"
                                        >
                                          {busyAction === `pull-${sync.id}` ? (
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                          ) : (
                                            <ArrowDownToLine className="w-4 h-4" />
                                          )}
                                          Pull
                                        </button>

                                        <button
                                          onClick={() => handlePushOne(sync)}
                                          disabled={Boolean(busyAction)}
                                          className="px-4 py-2.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/40 text-emerald-400 hover:text-white disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 shadow-md transition"
                                        >
                                          {busyAction === `push-${sync.id}` ? (
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                          ) : (
                                            <ArrowUpFromLine className="w-4 h-4" />
                                          )}
                                          Push
                                        </button>
                                      </>
                                    )}

                                    <button
                                      onClick={() => setEditingGameSyncId(sync.id)}
                                      disabled={Boolean(busyAction) || isThisBusy}
                                      className="p-2.5 rounded-2xl liquid-glass-sub hover:bg-sky-500/20 liquid-text-muted hover:text-sky-400 transition"
                                      title={isGame ? tr('Edit game', 'Editar juego') : tr('Edit sync', 'Editar sincronización')}
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </section>
                  )
                })}
              </>
            )}
          </div>
        )}
      </main>
      </div>

      <CreateSyncModal
        isOpen={isCreateModalOpen}
        initialProvider={createModalProvider}
        defaultIsGameSave={activeSection === 'games'}
        connectedServices={connectedServices}
        onClose={() => setIsCreateModalOpen(false)}
        progress={progress}
        isCreating={busyAction === 'create'}
        onCreated={handleCreateSync}
      />

      {editingIgnoreSync && (
        <IgnoreFilesModal
          isOpen={Boolean(editingIgnoreSync)}
          title={editingIgnoreSync.name}
          provider={editingIgnoreSync.provider || 'gdrive'}
          localPath={config?.localMappings[editingIgnoreSync.id]?.localPath}
          driveFolderPath={editingIgnoreSync.driveFolderPath}
          initialIgnoredPaths={Array.from(
            new Set([
              ...(editingIgnoreSync.ignoredPaths || []),
              ...(config?.localMappings[editingIgnoreSync.id]?.ignoredPaths || []),
            ])
          )}
          onClose={() => setEditingIgnoreSync(null)}
          onSave={async (newPaths) => {
            await handleSaveIgnoredForSync(editingIgnoreSync, newPaths)
          }}
        />
      )}

      {updateInfo && (
        <UpdateModal
          isOpen={isUpdateModalOpen}
          updateInfo={updateInfo}
          updateProgress={updateProgress}
          onClose={() => setIsUpdateModalOpen(false)}
        />
      )}

      {editingCoverSync && (
        <CoverPickerModal
          isOpen={Boolean(editingCoverSync)}
          onClose={() => setEditingCoverSync(null)}
          onSelectCover={async (dataUrl) => {
            await handleApplyCoverForSync(editingCoverSync, dataUrl)
          }}
        />
      )}
    </div>
  )
}

export default App
