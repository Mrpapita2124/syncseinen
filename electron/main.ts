import { app, BrowserWindow, ipcMain, dialog, shell, nativeImage, Tray, Menu, Notification, screen } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import https from 'node:https'
import crypto from 'node:crypto'
import { spawn, execFile, ChildProcess } from 'node:child_process'
import extract from 'extract-zip'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export type CloudProvider = 'gdrive' | 'dropbox' | 'onedrive'

export interface SyncMetadata {
  id: string
  provider?: CloudProvider
  isGameSave?: boolean
  emulatorName?: string | null
  systemName?: string | null
  name: string
  driveFolderPath: string
  driveFolderName: string
  createdAt: string
  createdByDevice: string
  lastPushedAt: string | null
  lastPushedByDevice: string | null
  lastPushedFileCount: number
  ignoredPaths?: string[]
  coverImage?: string | null
}

export interface AutoDetectedSaveMatch {
  syncId: string
  localPath: string
  ignoredPaths?: string[]
  emulatorName?: string | null
  systemName?: string | null
  matchType: 'exact-save' | 'emulator-root' | 'ludusavi-path'
}

export interface DetectedGameSaveItem {
  id: string
  name: string
  steamId: number | null
  localPath: string
  ignoredPaths: string[]
  coverUrl: string | null
  thumbUrl: string | null
  source?: 'ludusavi' | 'emuvault' | 'emuatlas'
  emulatorName?: string | null
  systemName?: string | null
}

export interface LocalSyncMapping {
  localPath: string
  lastPulledAt?: string
  lastPushedAt?: string
  ignoredPaths?: string[]
  executablePath?: string
  autoPullOnLaunch?: boolean
  autoPushOnExit?: boolean
}

export interface FolderEntryItem {
  name: string
  relPath: string
  isDir: boolean
  size?: number
}

export interface AppConfig {
  deviceName: string
  isConnected: boolean
  connectedServices: Record<CloudProvider, boolean>
  rcloneVersion?: string
  appVersion?: string
  platform?: string
  theme?: 'liquid' | 'flat-red' | 'material'
  closeBehavior?: 'tray' | 'quit'
  viewMode?: 'grid' | 'list'
  updateChannel?: 'stable' | 'dev-previews'
  launchOnStartup?: boolean
  localMappings: Record<string, LocalSyncMapping>
}

export interface UpdateCheckResult {
  hasUpdate: boolean
  currentVersion: string
  latestVersion: string
  releaseName: string
  releaseNotes: string
  publishedAt: string
  htmlUrl: string
  downloadUrl: string | null
  assetName: string | null
}

export interface UpdateProgressEvent {
  percent: number
  phase: string
}

export interface SyncProgressEvent {
  syncId: string
  syncName: string
  operation: 'push' | 'pull' | 'setup'
  phase: string
  current: number
  total: number
  detail?: string
}

export interface DriveFolderItem {
  path: string
  name: string
  parentPath: string
}

const CONFIG_FILENAME = 'syncseinen-config.json'
const RCLONE_CONF_FILENAME = 'rclone.conf'
const REMOTE_NAME = 'syncseinen'
const METADATA_FOLDER_NAME = '_SyncSeinen_Metadata'
const GAME_SAVES_ROOT_FOLDER = 'SyncSeinen_games_saves'
const STEAMGRIDDB_API_KEY = 'ac4b064580cac55b3050b8b2f4d42a73'
const LUDUSAVI_MANIFEST_URL =
  'https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml'
const GITHUB_REPO = 'Mrpapita2124/syncseinen'

const ALL_PROVIDERS: CloudProvider[] = ['gdrive', 'dropbox', 'onedrive']

const PROVIDER_CONFIG: Record<
  CloudProvider,
  { remoteName: string; rcloneType: string; label: string }
> = {
  gdrive: {
    remoteName: 'syncseinen',
    rcloneType: 'drive',
    label: 'Google Drive',
  },
  dropbox: {
    remoteName: 'syncseinen_dropbox',
    rcloneType: 'dropbox',
    label: 'Dropbox',
  },
  onedrive: {
    remoteName: 'syncseinen_onedrive',
    rcloneType: 'onedrive',
    label: 'OneDrive',
  },
}

function isNewerSemver(latest: string, current: string): boolean {
  const parseVer = (raw: string) => {
    const cleaned = raw.replace(/^v/i, '').trim()
    const [core, ...preParts] = cleaned.split('-')
    const nums = core.split('.').map((n) => parseInt(n, 10) || 0)
    const pre = preParts.join('-')
    return { nums, pre }
  }
  const l = parseVer(latest)
  const c = parseVer(current)
  const len = Math.max(l.nums.length, c.nums.length)
  for (let i = 0; i < len; i++) {
    const ln = l.nums[i] || 0
    const cn = c.nums[i] || 0
    if (ln > cn) return true
    if (ln < cn) return false
  }
  if (!l.pre && c.pre) return true
  if (l.pre && !c.pre) return false
  if (l.pre && c.pre) {
    const lp = l.pre.split('.')
    const cp = c.pre.split('.')
    const plen = Math.max(lp.length, cp.length)
    for (let i = 0; i < plen; i++) {
      const a = lp[i] || ''
      const b = cp[i] || ''
      const an = /^\d+$/.test(a) ? parseInt(a, 10) : null
      const bn = /^\d+$/.test(b) ? parseInt(b, 10) : null
      if (an !== null && bn !== null) {
        if (an > bn) return true
        if (an < bn) return false
      } else {
        if (a > b) return true
        if (a < b) return false
      }
    }
  }
  return false
}

function fetchJsonFromUrl(url: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'SyncSeinen-AutoUpdater',
          Accept: 'application/vnd.github+json',
        },
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          fetchJsonFromUrl(res.headers.location).then(resolve).catch(reject)
          return
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`))
          return
        }
        let body = ''
        res.on('data', (chunk) => {
          body += chunk.toString()
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(body))
          } catch (e) {
            reject(e)
          }
        })
      }
    )
    req.on('error', reject)
  })
}

function downloadFileWithProgress(
  url: string,
  destPath: string,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'SyncSeinen-AutoUpdater',
        },
      },
      (response) => {
        if (
          response.statusCode &&
          response.statusCode >= 300 &&
          response.statusCode < 400 &&
          response.headers.location
        ) {
          downloadFileWithProgress(response.headers.location, destPath, onProgress)
            .then(resolve)
            .catch(reject)
          return
        }
        if (response.statusCode !== 200) {
          reject(new Error(`Error descargando actualización (HTTP ${response.statusCode})`))
          return
        }

        const totalBytes = parseInt(response.headers['content-length'] || '0', 10)
        let downloadedBytes = 0

        const file = fs.createWriteStream(destPath)
        response.on('data', (chunk: Buffer) => {
          downloadedBytes += chunk.length
          if (totalBytes > 0 && onProgress) {
            const pct = Math.min(99, Math.round((downloadedBytes / totalBytes) * 100))
            onProgress(pct)
          }
        })

        response.pipe(file)
        file.on('finish', () => {
          file.close()
          if (onProgress) onProgress(100)
          resolve()
        })
        file.on('error', (err) => {
          fs.unlink(destPath, () => {})
          reject(err)
        })
      }
    )
    req.on('error', (err) => reject(err))
  })
}

async function checkGitHubUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion()
  const cfg = loadConfig()
  const useDevPreviews = process.platform === 'win32' && cfg.updateChannel === 'dev-previews'

  try {
    let data: Record<string, unknown> | null = null
    if (useDevPreviews) {
      const list = (await fetchJsonFromUrl(
        `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=30`
      )) as unknown as Array<Record<string, unknown>>
      if (Array.isArray(list)) {
        const candidates = list.filter(
          (rel) =>
            !rel.draft &&
            Array.isArray(rel.assets) &&
            (rel.assets as Array<{ name?: string }>).some((a) =>
              (a.name || '').toLowerCase().endsWith('.exe')
            )
        )
        const pool = candidates.length > 0 ? candidates : list.filter((rel) => !rel.draft)
        for (const rel of pool) {
          if (!data) {
            data = rel
            continue
          }
          const relVer = String(rel.tag_name || '').replace(/^v/i, '').trim()
          const bestVer = String(data.tag_name || '').replace(/^v/i, '').trim()
          if (isNewerSemver(relVer, bestVer)) {
            data = rel
          }
        }
      }
    } else {
      data = await fetchJsonFromUrl(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`)
    }

    if (!data) {
      throw new Error('No release found')
    }

    const tagName = String(data.tag_name || '')
    const latestVersion = tagName.replace(/^v/i, '').trim() || currentVersion
    const hasUpdate = isNewerSemver(latestVersion, currentVersion)

    const assets = Array.isArray(data.assets)
      ? (data.assets as Array<{ name: string; browser_download_url: string }>)
      : []

    let selectedAsset: { name: string; browser_download_url: string } | undefined

    if (process.platform === 'linux') {
      selectedAsset = assets.find((a) => a.name.toLowerCase().endsWith('.appimage'))
    } else {
      const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE)
      if (isPortable) {
        selectedAsset =
          assets.find((a) => a.name.toLowerCase().endsWith('.exe')) ||
          assets.find((a) => a.name.toLowerCase().endsWith('.zip'))
      } else {
        selectedAsset =
          assets.find((a) => a.name.toLowerCase().endsWith('.zip')) ||
          assets.find((a) => a.name.toLowerCase().endsWith('.exe'))
      }
    }

    return {
      hasUpdate,
      currentVersion,
      latestVersion,
      releaseName: String(data.name || `SyncSeinen v${latestVersion}`),
      releaseNotes: String(data.body || 'Mejoras de rendimiento y estabilidad.'),
      publishedAt: String(data.published_at || ''),
      htmlUrl: String(data.html_url || `https://github.com/${GITHUB_REPO}/releases`),
      downloadUrl: selectedAsset?.browser_download_url || null,
      assetName: selectedAsset?.name || null,
    }
  } catch {
    return {
      hasUpdate: false,
      currentVersion,
      latestVersion: currentVersion,
      releaseName: `SyncSeinen v${currentVersion}`,
      releaseNotes: '',
      publishedAt: '',
      htmlUrl: `https://github.com/${GITHUB_REPO}/releases`,
      downloadUrl: null,
      assetName: null,
    }
  }
}

async function downloadAndApplyUpdate(
  downloadUrl: string,
  assetName: string,
  onProgress: (ev: UpdateProgressEvent) => void
): Promise<void> {
  const safeName = assetName.replace(/[^a-zA-Z0-9._-]/g, '_')
  const tempDownloadPath = path.join(os.tmpdir(), `syncseinen-update-${Date.now()}-${safeName}`)

  onProgress({
    percent: 2,
    phase: `Descargando ${assetName} desde GitHub Releases...`,
  })

  await downloadFileWithProgress(downloadUrl, tempDownloadPath, (pct) => {
    onProgress({
      percent: pct,
      phase: `Descargando nueva versión (${pct}%)...`,
    })
  })

  if (process.platform === 'win32') {
    if (safeName.toLowerCase().endsWith('.exe')) {
      const targetExe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
      const batPath = path.join(os.tmpdir(), `syncseinen-updater-${Date.now()}.bat`)
      const batContent = [
        '@echo off',
        'timeout /t 2 /nobreak >nul',
        ':retry',
        `move /y "${tempDownloadPath}" "${targetExe}" >nul 2>&1`,
        'if errorlevel 1 (',
        '  timeout /t 1 /nobreak >nul',
        '  goto retry',
        ')',
        `start "" "${targetExe}"`,
        'del "%~f0"',
      ].join('\r\n')

      fs.writeFileSync(batPath, batContent, 'utf-8')
      onProgress({
        percent: 100,
        phase: 'Instalando y reiniciando aplicación...',
      })

      const child = spawn('cmd.exe', ['/c', batPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
      child.unref()
      setTimeout(() => {
        isQuitting = true
        app.quit()
      }, 400)
      return
    }

    if (safeName.toLowerCase().endsWith('.zip')) {
      const extractDir = path.join(os.tmpdir(), `syncseinen-update-extracted-${Date.now()}`)
      onProgress({
        percent: 99,
        phase: 'Descomprimiendo paquete de actualización...',
      })
      fs.mkdirSync(extractDir, { recursive: true })
      await extract(tempDownloadPath, { dir: extractDir })

      const targetDir = path.dirname(process.execPath)
      const targetExe = process.execPath
      const batPath = path.join(os.tmpdir(), `syncseinen-updater-${Date.now()}.bat`)
      const batContent = [
        '@echo off',
        'timeout /t 2 /nobreak >nul',
        `xcopy /s /e /y "${extractDir}\\*" "${targetDir}\\" >nul 2>&1`,
        `start "" "${targetExe}"`,
        `rmdir /s /q "${extractDir}" >nul 2>&1`,
        `del /f /q "${tempDownloadPath}" >nul 2>&1`,
        'del "%~f0"',
      ].join('\r\n')

      fs.writeFileSync(batPath, batContent, 'utf-8')
      onProgress({
        percent: 100,
        phase: 'Instalando y reiniciando aplicación...',
      })

      const child = spawn('cmd.exe', ['/c', batPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
      child.unref()
      setTimeout(() => {
        isQuitting = true
        app.quit()
      }, 400)
      return
    }
  } else {
    // Linux AppImage
    fs.chmodSync(tempDownloadPath, 0o755)
    const targetAppImage = process.env.APPIMAGE || process.execPath
    const shCmd = `sleep 2 && mv -f "${tempDownloadPath}" "${targetAppImage}" && chmod +x "${targetAppImage}" && "${targetAppImage}" &`
    const child = spawn('sh', ['-c', shCmd], {
      detached: true,
      stdio: 'ignore',
    })
    child.unref()
    setTimeout(() => {
      isQuitting = true
      app.quit()
    }, 400)
  }
}

function getConfigPath(): string {
  return path.join(app.getPath('userData'), CONFIG_FILENAME)
}

function getRcloneConfigPath(): string {
  return path.join(app.getPath('userData'), RCLONE_CONF_FILENAME)
}

function removeRemoteSectionFromConf(remoteName: string): void {
  const confPath = getRcloneConfigPath()
  if (!fs.existsSync(confPath)) return
  try {
    const content = fs.readFileSync(confPath, 'utf-8')
    const lines = content.split(/\r?\n/)
    const kept: string[] = []
    let skipping = false
    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        const secName = trimmed.slice(1, -1).trim()
        skipping = secName === remoteName
      }
      if (!skipping) {
        kept.push(line)
      }
    }
    const nextContent = kept.join('\n').trim()
    fs.writeFileSync(confPath, nextContent ? `${nextContent}\n` : '', 'utf-8')
  } catch {
    // ignore
  }
}

function isProviderConfigured(provider: CloudProvider): boolean {
  const confPath = getRcloneConfigPath()
  if (!fs.existsSync(confPath)) return false
  try {
    const content = fs.readFileSync(confPath, 'utf-8')
    const remoteName = PROVIDER_CONFIG[provider]?.remoteName
    if (!remoteName) return false

    const lines = content.split(/\r?\n/)
    let inSection = false
    let hasToken = false
    let hasDriveId = false
    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        const secName = trimmed.slice(1, -1).trim()
        inSection = secName === remoteName
      } else if (inSection) {
        if (/^token\s*=\s*\S+/.test(trimmed)) {
          hasToken = true
        }
        if (/^drive_id\s*=\s*\S+/.test(trimmed)) {
          hasDriveId = true
        }
      }
    }
    if (provider === 'onedrive') {
      return hasToken && hasDriveId
    }
    return hasToken
  } catch {
    return false
  }
}

function getConnectedServices(): Record<CloudProvider, boolean> {
  return {
    gdrive: isProviderConfigured('gdrive'),
    dropbox: isProviderConfigured('dropbox'),
    onedrive: isProviderConfigured('onedrive'),
  }
}

function hasRcloneRemoteConfigured(): boolean {
  const services = getConnectedServices()
  return Object.values(services).some(Boolean)
}

function loadConfig(): AppConfig {
  const configPath = getConfigPath()
  const connectedServices = getConnectedServices()
  const isConnected = Object.values(connectedServices).some(Boolean)
  const defaultConfig: AppConfig = {
    deviceName:
      os.hostname() || (process.platform === 'linux' ? 'Dispositivo-Linux' : 'Dispositivo-Windows'),
    isConnected,
    connectedServices,
    platform: process.platform,
    appVersion: app.getVersion(),
    localMappings: {},
  }
  try {
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8')
      const parsed = JSON.parse(raw)
      return {
        ...defaultConfig,
        ...parsed,
        isConnected,
        connectedServices,
        platform: process.platform,
        appVersion: app.getVersion(),
        localMappings: parsed.localMappings || {},
      }
    }
  } catch (err) {
    console.error('Error reading config:', err)
  }
  return defaultConfig
}

function saveConfig(config: AppConfig): void {
  const configPath = getConfigPath()
  try {
    fs.mkdirSync(path.dirname(configPath), { recursive: true })
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8')
  } catch (err) {
    console.error('Error writing config:', err)
  }
}

function downloadFileWithRedirects(url: string, destPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = https.get(url, (response) => {
      if (
        response.statusCode &&
        response.statusCode >= 300 &&
        response.statusCode < 400 &&
        response.headers.location
      ) {
        downloadFileWithRedirects(response.headers.location, destPath).then(resolve).catch(reject)
        return
      }
      if (response.statusCode !== 200) {
        reject(new Error(`Error descargando rclone (HTTP ${response.statusCode})`))
        return
      }
      const file = fs.createWriteStream(destPath)
      response.pipe(file)
      file.on('finish', () => {
        file.close()
        resolve()
      })
      file.on('error', (err) => {
        fs.unlink(destPath, () => {})
        reject(err)
      })
    })
    request.on('error', (err) => reject(err))
  })
}

class RcloneSyncService {
  private rcloneBinPath: string | null = null
  private activeAuthProcess: ChildProcess | null = null
  private activeAuthProvider: CloudProvider | null = null
  private loginCanceled = false
  private metadataFolderEnsured: Set<CloudProvider> = new Set()
  private metadatasCache: Map<string, SyncMetadata> = new Map()
  private listMetadatasInFlight: Promise<SyncMetadata[]> | null = null
  private onProgressCallback?: (event: SyncProgressEvent) => void

  constructor(onProgress?: (event: SyncProgressEvent) => void) {
    this.onProgressCallback = onProgress
  }

  private getRemoteName(provider: CloudProvider = 'gdrive'): string {
    return PROVIDER_CONFIG[provider]?.remoteName || REMOTE_NAME
  }

  private getProviderLabel(provider: CloudProvider = 'gdrive'): string {
    return PROVIDER_CONFIG[provider]?.label || 'Google Drive'
  }

  /**
   * Flags de aceleración para que rclone opere a máxima velocidad según el proveedor
   */
  private getSpeedFlags(provider: CloudProvider = 'gdrive'): string[] {
    if (provider === 'onedrive') {
      return [
        '--transfers',
        '8',
        '--checkers',
        '16',
        '--buffer-size',
        '32M',
        '--exclude',
        '/Personal Vault/**',
        '--exclude',
        '/Almacén personal/**',
        '--exclude',
        '/Bóveda personal/**',
      ]
    }
    const baseFlags = [
      '--fast-list',
      '--transfers',
      '16',
      '--checkers',
      '32',
      '--buffer-size',
      '32M',
    ]
    if (provider === 'gdrive') {
      return [
        ...baseFlags,
        '--drive-chunk-size',
        '64M',
        '--drive-pacer-min-sleep',
        '10ms',
        '--drive-pacer-burst',
        '200',
      ]
    }
    if (provider === 'dropbox') {
      return [...baseFlags, '--dropbox-chunk-size', '64M']
    }
    return baseFlags
  }

  private emitProgress(event: SyncProgressEvent) {
    if (this.onProgressCallback) {
      this.onProgressCallback(event)
    }
  }

  /**
   * Busca el ejecutable de rclone en:
   * 1. Recursos empaquetados de la aplicación (resources/bin/rclone[.exe])
   * 2. Carpeta userData/bin/rclone[.exe]
   * 3. PATH del sistema operativo (Windows o Linux)
   * Si no existe en ninguno, lo descarga automáticamente desde downloads.rclone.org para el SO actual.
   */
  public async ensureRcloneBinary(): Promise<string> {
    if (this.rcloneBinPath && fs.existsSync(this.rcloneBinPath)) {
      return this.rcloneBinPath
    }

    const exeName = process.platform === 'win32' ? 'rclone.exe' : 'rclone'

    const candidates = [
      path.join(process.resourcesPath || '', 'bin', exeName),
      path.join(app.getAppPath(), 'resources', 'bin', exeName),
      path.join(process.cwd(), 'resources', 'bin', exeName),
      path.join(app.getPath('userData'), 'bin', exeName),
    ]

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        try {
          if (process.platform !== 'win32') {
            fs.chmodSync(candidate, 0o755)
          }
          this.rcloneBinPath = candidate
          return candidate
        } catch {
          // continuar probando candidatos
        }
      }
    }

    // Probar si rclone está instalado globalmente en el PATH del sistema (muy común en Linux y Windows)
    const systemRcloneWorks = await new Promise<boolean>((resolve) => {
      execFile('rclone', ['version'], (err) => {
        resolve(!err)
      })
    })

    if (systemRcloneWorks) {
      this.rcloneBinPath = 'rclone'
      return 'rclone'
    }

    // Descargar automáticamente rclone oficial para Windows o Linux
    const userBinDir = path.join(app.getPath('userData'), 'bin')
    fs.mkdirSync(userBinDir, { recursive: true })
    const targetBin = path.join(userBinDir, exeName)

    const arch = process.arch === 'arm64' ? 'arm64' : 'amd64'
    const osName = process.platform === 'win32' ? 'windows' : 'linux'
    const zipUrl = `https://downloads.rclone.org/rclone-current-${osName}-${arch}.zip`
    const tempZip = path.join(os.tmpdir(), `rclone-${Date.now()}.zip`)
    const tempExtractDir = path.join(os.tmpdir(), `rclone-extract-${Date.now()}`)

    this.emitProgress({
      syncId: 'setup',
      syncName: 'Motor Rclone',
      operation: 'setup',
      phase: `Descargando rclone oficial para ${osName}-${arch}...`,
      current: 1,
      total: 2,
    })

    await downloadFileWithRedirects(zipUrl, tempZip)
    fs.mkdirSync(tempExtractDir, { recursive: true })
    await extract(tempZip, { dir: tempExtractDir })

    // Buscar el binario dentro de la carpeta extraída
    const findBinary = (dir: string): string | null => {
      const entries = fs.readdirSync(dir, { withFileTypes: true })
      for (const entry of entries) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          const found = findBinary(full)
          if (found) return found
        } else if (entry.name === exeName) {
          return full
        }
      }
      return null
    }

    const extractedBin = findBinary(tempExtractDir)
    if (!extractedBin) {
      throw new Error('No se encontró el binario de rclone dentro del archivo descargado.')
    }

    fs.copyFileSync(extractedBin, targetBin)
    if (process.platform !== 'win32') {
      fs.chmodSync(targetBin, 0o755)
    }

    try {
      fs.unlinkSync(tempZip)
      fs.rmSync(tempExtractDir, { recursive: true, force: true })
    } catch {
      // ignorar limpieza
    }

    this.rcloneBinPath = targetBin
    return targetBin
  }

  private async runRclone(args: string[]): Promise<{ stdout: string; stderr: string }> {
    const bin = await this.ensureRcloneBinary()
    const confPath = getRcloneConfigPath()
    const fullArgs = [...args, '--config', confPath]

    return new Promise((resolve, reject) => {
      execFile(
        bin,
        fullArgs,
        { maxBuffer: 50 * 1024 * 1024, windowsHide: true },
        (error, stdout, stderr) => {
          if (error) {
            reject(new Error(stderr?.trim() || error.message))
            return
          }
          resolve({ stdout, stderr })
        }
      )
    })
  }

  public async getVersion(): Promise<string> {
    try {
      const { stdout } = await this.runRclone(['version'])
      const firstLine = stdout.split(/\r?\n/)[0]
      return firstLine || 'rclone activo'
    } catch {
      return 'rclone listo'
    }
  }

  private fetchGraphJson(url: string, accessToken: string): Promise<any | null> {
    return new Promise((resolve) => {
      try {
        const req = https.get(
          url,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
            timeout: 6000,
          },
          (res) => {
            let body = ''
            res.on('data', (chunk) => {
              body += chunk.toString()
            })
            res.on('end', () => {
              if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
                try {
                  resolve(JSON.parse(body))
                  return
                } catch {
                  resolve(null)
                  return
                }
              }
              resolve(null)
            })
          }
        )
        req.on('error', () => resolve(null))
        req.on('timeout', () => {
          req.destroy()
          resolve(null)
        })
      } catch {
        resolve(null)
      }
    })
  }

  private readAccessTokenFromConf(remoteName: string): string | null {
    const confPath = getRcloneConfigPath()
    if (!fs.existsSync(confPath)) return null
    try {
      const content = fs.readFileSync(confPath, 'utf-8')
      const lines = content.split(/\r?\n/)
      let inSection = false
      for (const line of lines) {
        const trimmed = line.trim()
        if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
          inSection = trimmed.slice(1, -1).trim() === remoteName
        } else if (inSection && /^token\s*=/.test(trimmed)) {
          const jsonStr = trimmed.replace(/^token\s*=\s*/, '').trim()
          const parsed = JSON.parse(jsonStr)
          if (parsed && typeof parsed.access_token === 'string' && parsed.access_token) {
            return parsed.access_token
          }
        }
      }
    } catch {
      // ignore
    }
    return null
  }

  /**
   * Obtiene y prioriza los candidatos de drive_id para OneDrive.
   * En cuentas personales de Microsoft con Personal Vault (Almacén personal),
   * /me/drives suele devolver primero un drive fantasma "b!..." que falla con
   * HTTP 400 "ObjectHandle is Invalid", mientras que el segundo drive (hexadecimal sin "b!")
   * o el devuelto por /me/drive/root es el OneDrive real del usuario.
   */
  private async resolveOneDriveCandidateDrives(
    remoteName: string,
    examples: Array<{ Value?: string; Help?: string }>
  ): Promise<string[]> {
    const highPriority: string[] = []
    const lowPriority: string[] = []

    const addCandidate = (id: unknown, preferHigh: boolean) => {
      if (typeof id !== 'string') return
      const clean = id.trim()
      if (!clean) return
      const isBHandle = clean.startsWith('b!')
      if (preferHigh && !isBHandle) {
        if (!highPriority.includes(clean)) highPriority.push(clean)
      } else if (!isBHandle) {
        if (!highPriority.includes(clean)) highPriority.push(clean)
      } else {
        if (!lowPriority.includes(clean)) lowPriority.push(clean)
      }
    }

    // 1. Clasificar los ejemplos devueltos por rclone (priorizando los que NO empiezan con "b!")
    for (const ex of examples) {
      if (ex?.Value) {
        addCandidate(ex.Value, !ex.Value.startsWith('b!'))
      }
    }

    // 2. Consultar directamente Microsoft Graph con el token recién obtenido por rclone
    const accessToken = this.readAccessTokenFromConf(remoteName)
    if (accessToken) {
      const [meDriveRoot, meDrive, meDrives] = await Promise.all([
        this.fetchGraphJson('https://graph.microsoft.com/v1.0/me/drive/root', accessToken),
        this.fetchGraphJson('https://graph.microsoft.com/v1.0/me/drive', accessToken),
        this.fetchGraphJson('https://graph.microsoft.com/v1.0/me/drives', accessToken),
      ])

      if (meDriveRoot?.parentReference?.driveId) {
        const rootDriveId = String(meDriveRoot.parentReference.driveId).trim()
        if (rootDriveId && !highPriority.includes(rootDriveId)) {
          highPriority.unshift(rootDriveId)
        }
      }

      if (meDrive?.id) {
        addCandidate(meDrive.id, true)
      }
      if (typeof meDrive?.webUrl === 'string') {
        const match = meDrive.webUrl.match(/\/personal\/([a-fA-F0-9]{12,32})(?:\/|$)/)
        if (match?.[1]) {
          addCandidate(match[1], true)
        }
      }

      if (Array.isArray(meDrives?.value)) {
        for (const d of meDrives.value) {
          if (d?.id) {
            addCandidate(d.id, !String(d.id).startsWith('b!'))
          }
          if (typeof d?.webUrl === 'string') {
            const match = d.webUrl.match(/\/personal\/([a-fA-F0-9]{12,32})(?:\/|$)/)
            if (match?.[1]) {
              addCandidate(match[1], true)
            }
          }
        }
      }
    }

    const combined: string[] = []
    for (const id of [...highPriority, ...lowPriority]) {
      if (id && !combined.includes(id)) {
        combined.push(id)
      }
    }
    return combined
  }

  /**
   * Inicia sesión con el proveedor elegido (Google Drive, Dropbox o OneDrive) mediante rclone
   * usando la máquina de estados --non-interactive para completar automáticamente preguntas post-OAuth
   * (como drive_id y drive_type en OneDrive) y sin abrir pestañas duplicadas en el navegador.
   */
  public async loginWithRclone(provider: CloudProvider = 'gdrive'): Promise<AppConfig> {
    const bin = await this.ensureRcloneBinary()
    const confPath = getRcloneConfigPath()
    fs.mkdirSync(path.dirname(confPath), { recursive: true })

    if (this.activeAuthProcess) {
      try {
        this.activeAuthProcess.kill()
      } catch {
        // ignorar
      }
      this.activeAuthProcess = null
    }

    const remoteName = this.getRemoteName(provider)
    const providerLabel = this.getProviderLabel(provider)
    this.activeAuthProvider = provider
    this.loginCanceled = false

    // Eliminar cualquier sección previa incompleta de este proveedor
    removeRemoteSectionFromConf(remoteName)

    const runStep = (args: string[]): Promise<{
      State?: string
      Error?: string
      Option?: {
        Name?: string
        DefaultStr?: string
        Examples?: Array<{ Value?: string; Help?: string }>
      }
    }> => {
      return new Promise((resolve, reject) => {
        if (this.loginCanceled) {
          reject(new Error(`Inicio de sesión en ${providerLabel} cancelado.`))
          return
        }

        const child = spawn(bin, args, { windowsHide: true })
        this.activeAuthProcess = child

        let stdoutOutput = ''
        let stderrOutput = ''

        child.stdout.on('data', (chunk: Buffer) => {
          stdoutOutput += chunk.toString()
        })

        child.stderr.on('data', (chunk: Buffer) => {
          stderrOutput += chunk.toString()
        })

        child.on('error', (err) => {
          this.activeAuthProcess = null
          reject(err)
        })

        child.on('close', (code) => {
          this.activeAuthProcess = null
          if (this.loginCanceled) {
            reject(new Error(`Inicio de sesión en ${providerLabel} cancelado.`))
            return
          }
          if (code !== 0) {
            reject(
              new Error(
                stderrOutput.trim() ||
                  `Se canceló o no se completó el inicio de sesión con ${providerLabel}.`
              )
            )
            return
          }
          const trimmedOut = stdoutOutput.trim()
          if (!trimmedOut) {
            resolve({ State: '' })
            return
          }
          try {
            const parsed = JSON.parse(trimmedOut)
            resolve(parsed)
          } catch {
            resolve({ State: '' })
          }
        })
      })
    }

    try {
      let createArgs: string[]
      if (provider === 'gdrive') {
        createArgs = [
          'config',
          'create',
          remoteName,
          'drive',
          'scope',
          'drive',
          '--non-interactive',
          '--config',
          confPath,
        ]
      } else if (provider === 'dropbox') {
        createArgs = [
          'config',
          'create',
          remoteName,
          'dropbox',
          '--non-interactive',
          '--config',
          confPath,
        ]
      } else {
        createArgs = [
          'config',
          'create',
          remoteName,
          'onedrive',
          '--non-interactive',
          '--config',
          confPath,
        ]
      }

      let step = await runStep(createArgs)

      let guard = 0
      while (step && step.State && guard < 15) {
        guard++
        if (step.Error) {
          throw new Error(step.Error)
        }

        const optName = step.Option?.Name || ''

        if (optName === 'config_driveid' && provider === 'onedrive') {
          const driveIdState = step.State
          const candidates = await this.resolveOneDriveCandidateDrives(
            remoteName,
            step.Option?.Examples || []
          )

          let resolvedStep: typeof step | null = null
          let lastErr = ''

          for (const candidateId of candidates) {
            const tryStep = await runStep([
              'config',
              'update',
              remoteName,
              '--continue',
              '--state',
              driveIdState,
              '--result',
              candidateId,
              '--non-interactive',
              '--config',
              confPath,
            ])
            if (!tryStep.Error) {
              resolvedStep = tryStep
              break
            }
            lastErr = tryStep.Error
          }

          if (!resolvedStep) {
            throw new Error(
              lastErr || 'No se pudo obtener una unidad válida de OneDrive para esta cuenta.'
            )
          }

          step = resolvedStep
          continue
        }

        let answer = ''

        if (optName === 'config_shared_client_id') {
          answer = 'true'
        } else if (optName === 'config_is_local') {
          answer = 'true'
        } else if (optName === 'config_type') {
          answer = 'onedrive'
        } else if (optName === 'config_drive_ok') {
          answer = 'true'
        } else if (optName === 'config_change_team_drive') {
          answer = 'false'
        } else if (step.Option?.DefaultStr !== undefined && step.Option.DefaultStr !== '') {
          answer = String(step.Option.DefaultStr)
        } else if (
          Array.isArray(step.Option?.Examples) &&
          step.Option.Examples.length > 0 &&
          step.Option.Examples[0].Value !== undefined
        ) {
          answer = String(step.Option.Examples[0].Value)
        }

        step = await runStep([
          'config',
          'update',
          remoteName,
          '--continue',
          '--state',
          step.State,
          '--result',
          answer,
          '--non-interactive',
          '--config',
          confPath,
        ])
      }

      if (step?.Error) {
        throw new Error(step.Error)
      }

      if (!isProviderConfigured(provider)) {
        throw new Error(
          `No se completó la configuración de ${providerLabel}. Intenta iniciar sesión nuevamente.`
        )
      }
    } catch (err) {
      removeRemoteSectionFromConf(remoteName)
      throw err
    } finally {
      this.activeAuthProvider = null
      this.activeAuthProcess = null
    }

    const cfg = loadConfig()
    cfg.rcloneVersion = await this.getVersion()
    saveConfig(cfg)
    return cfg
  }

  public cancelLogin(): void {
    this.loginCanceled = true
    const providerToClean = this.activeAuthProvider
    if (this.activeAuthProcess) {
      try {
        this.activeAuthProcess.kill()
      } catch {
        // ignorar
      }
      this.activeAuthProcess = null
    }
    if (providerToClean) {
      const remoteName = this.getRemoteName(providerToClean)
      removeRemoteSectionFromConf(remoteName)
    }
    this.activeAuthProvider = null
  }

  public async logout(provider: CloudProvider = 'gdrive'): Promise<AppConfig> {
    if (this.activeAuthProvider === provider) {
      this.cancelLogin()
    }
    const remoteName = this.getRemoteName(provider)
    removeRemoteSectionFromConf(remoteName)
    try {
      await this.runRclone(['config', 'delete', remoteName])
    } catch {
      // ignorar
    }

    this.metadataFolderEnsured.delete(provider)
    for (const [id, meta] of this.metadatasCache.entries()) {
      if ((meta.provider || 'gdrive') === provider) {
        this.metadatasCache.delete(id)
      }
    }

    const cfg = loadConfig()
    saveConfig(cfg)
    return cfg
  }

  /**
   * Asegura que exista la carpeta dedicada _SyncSeinen_Metadata en el proveedor indicado.
   * En esta carpeta NUNCA se guardan los archivos sincronizados del usuario, solo los JSON de metadata.
   */
  public async ensureMetadataFolder(provider: CloudProvider = 'gdrive'): Promise<void> {
    if (this.metadataFolderEnsured.has(provider)) return
    const remoteName = this.getRemoteName(provider)
    await this.runRclone(['mkdir', `${remoteName}:${METADATA_FOLDER_NAME}`])
    this.metadataFolderEnsured.add(provider)
  }

  public async listDriveFolders(
    parentPath = '',
    provider: CloudProvider = 'gdrive'
  ): Promise<DriveFolderItem[]> {
    const remoteName = this.getRemoteName(provider)
    const cleanParent = parentPath.replace(/^\/+|\/+$/g, '')
    const remoteTarget = cleanParent ? `${remoteName}:${cleanParent}` : `${remoteName}:`

    const extraFlags =
      provider === 'gdrive'
        ? ['--fast-list', '--drive-pacer-min-sleep', '10ms', '--drive-pacer-burst', '200']
        : provider === 'onedrive'
          ? [
              '--exclude',
              '/Personal Vault/**',
              '--exclude',
              '/Almacén personal/**',
              '--exclude',
              '/Bóveda personal/**',
            ]
          : ['--fast-list']

    const { stdout } = await this.runRclone([
      'lsjson',
      remoteTarget,
      '--dirs-only',
      '--no-modtime',
      '--no-mimetype',
      ...extraFlags,
    ])

    const vaultNames = new Set(['Personal Vault', 'Almacén personal', 'Bóveda personal'])
    const items: Array<{ Name: string; IsDir: boolean }> = JSON.parse(stdout || '[]')
    return items
      .filter(
        (item) =>
          item.IsDir &&
          item.Name !== METADATA_FOLDER_NAME &&
          !(provider === 'onedrive' && vaultNames.has(item.Name))
      )
      .map((item) => ({
        name: item.Name,
        path: cleanParent ? `${cleanParent}/${item.Name}` : item.Name,
        parentPath: cleanParent,
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  public async createDriveFolder(
    name: string,
    parentPath = '',
    provider: CloudProvider = 'gdrive'
  ): Promise<DriveFolderItem> {
    const remoteName = this.getRemoteName(provider)
    const cleanName = name.trim().replace(/^\/+|\/+$/g, '')
    const cleanParent = parentPath.replace(/^\/+|\/+$/g, '')
    const fullPath = cleanParent ? `${cleanParent}/${cleanName}` : cleanName

    await this.runRclone(['mkdir', `${remoteName}:${fullPath}`])

    return {
      name: cleanName,
      path: fullPath,
      parentPath: cleanParent,
    }
  }

  /**
   * Lee todos los archivos JSON de metadata desde la carpeta dedicada _SyncSeinen_Metadata
   * de todos los servicios conectados (Google Drive, Dropbox, OneDrive).
   */
  public async listSyncMetadatas(): Promise<SyncMetadata[]> {
    if (this.listMetadatasInFlight) {
      return this.listMetadatasInFlight
    }
    this.listMetadatasInFlight = this.doListSyncMetadatas().finally(() => {
      this.listMetadatasInFlight = null
    })
    return this.listMetadatasInFlight
  }

  private async doListSyncMetadatas(): Promise<SyncMetadata[]> {
    const connected = getConnectedServices()
    const activeProviders = ALL_PROVIDERS.filter((p) => connected[p])
    if (activeProviders.length === 0) return []

    const baseTempMetaDir = path.join(
      os.tmpdir(),
      `syncseinen-metadata-cache-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    )
    fs.mkdirSync(baseTempMetaDir, { recursive: true })

    const metadatas: SyncMetadata[] = []
    try {
      this.metadatasCache.clear()

    await Promise.all(
      activeProviders.map(async (provider) => {
        const providerDir = path.join(baseTempMetaDir, provider)
        fs.mkdirSync(providerDir, { recursive: true })
        const remoteName = this.getRemoteName(provider)

        try {
          await this.runRclone([
            'copy',
            `${remoteName}:${METADATA_FOLDER_NAME}`,
            providerDir,
            '--include',
            'sync-*.json',
            ...this.getSpeedFlags(provider),
          ])
          this.metadataFolderEnsured.add(provider)
        } catch {
          try {
            await this.ensureMetadataFolder(provider)
          } catch {
            // ignorar
          }
        }

        const files = fs
          .readdirSync(providerDir)
          .filter((f) => f.startsWith('sync-') && f.endsWith('.json'))

        for (const file of files) {
          try {
            const raw = fs.readFileSync(path.join(providerDir, file), 'utf-8')
            const parsed = JSON.parse(raw)
            if (parsed && parsed.id) {
              const driveFolderPath =
                parsed.driveFolderPath || parsed.driveFolderName || parsed.name
              const driveFolderName =
                parsed.driveFolderName ||
                driveFolderPath.split('/').filter(Boolean).pop() ||
                driveFolderPath

              const isGameSave = Boolean(
                parsed.isGameSave ||
                  (typeof driveFolderPath === 'string' &&
                    driveFolderPath.startsWith(`${GAME_SAVES_ROOT_FOLDER}/`))
              )

              const metaItem: SyncMetadata = {
                id: parsed.id,
                provider,
                isGameSave,
                emulatorName: parsed.emulatorName || null,
                systemName: parsed.systemName || null,
                name: parsed.name,
                driveFolderPath,
                driveFolderName,
                createdAt: parsed.createdAt || new Date().toISOString(),
                createdByDevice: parsed.createdByDevice || 'Dispositivo',
                lastPushedAt: parsed.lastPushedAt || null,
                lastPushedByDevice: parsed.lastPushedByDevice || null,
                lastPushedFileCount: parsed.lastPushedFileCount ?? 0,
                ignoredPaths: Array.isArray(parsed.ignoredPaths) ? parsed.ignoredPaths : [],
                coverImage: parsed.coverImage || null,
              }
              metadatas.push(metaItem)
              this.metadatasCache.set(metaItem.id, metaItem)
            }
          } catch (err) {
            console.error(`Error leyendo archivo de metadata ${file} (${provider}):`, err)
          }
        }
      })
    )

      metadatas.sort((a, b) => {
        const dateA = a.lastPushedAt || a.createdAt
        const dateB = b.lastPushedAt || b.createdAt
        return dateB.localeCompare(dateA)
      })

      return metadatas
    } finally {
      try {
        fs.rmSync(baseTempMetaDir, {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 50,
        })
      } catch {
        // ignore cleanup error
      }
    }
  }

  public async saveSyncMetadataToDrive(meta: SyncMetadata): Promise<SyncMetadata> {
    const provider: CloudProvider = meta.provider || 'gdrive'
    const remoteName = this.getRemoteName(provider)
    const fileName = `sync-${meta.id}.json`
    const tempFile = path.join(os.tmpdir(), `${fileName}-${Date.now()}`)

    const payload: SyncMetadata = {
      ...meta,
      provider,
    }

    fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2), 'utf-8')
    try {
      const extraFlags = provider === 'gdrive' ? ['--drive-pacer-min-sleep', '10ms'] : []
      await this.runRclone([
        'copyto',
        tempFile,
        `${remoteName}:${METADATA_FOLDER_NAME}/${fileName}`,
        ...extraFlags,
      ])
      this.metadataFolderEnsured.add(provider)
      this.metadatasCache.set(payload.id, payload)
    } finally {
      try {
        fs.unlinkSync(tempFile)
      } catch {
        // ignorar
      }
    }
    return payload
  }

  public async deleteSyncMetadata(syncId: string): Promise<void> {
    let meta = this.metadatasCache.get(syncId)
    if (!meta) {
      const allMetas = await this.listSyncMetadatas()
      meta = allMetas.find((m) => m.id === syncId)
    }
    const provider: CloudProvider = meta?.provider || 'gdrive'
    const remoteName = this.getRemoteName(provider)
    const fileName = `sync-${syncId}.json`
    try {
      await this.runRclone(['deletefile', `${remoteName}:${METADATA_FOLDER_NAME}/${fileName}`])
    } catch (err) {
      console.error('Error borrando metadata en la nube:', err)
    }
    this.metadatasCache.delete(syncId)
    const cfg = loadConfig()
    delete cfg.localMappings[syncId]
    saveConfig(cfg)
  }

  public listLocalFolderContents(rootPath: string, relSubPath = ''): FolderEntryItem[] {
    if (!rootPath || !fs.existsSync(rootPath)) return []
    const cleanRel = relSubPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
    const targetDir = cleanRel ? path.join(rootPath, ...cleanRel.split('/')) : rootPath
    if (!fs.existsSync(targetDir)) return []

    const entries = fs.readdirSync(targetDir, { withFileTypes: true })
    const items: FolderEntryItem[] = []

    for (const entry of entries) {
      const entryRelPath = cleanRel ? `${cleanRel}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        items.push({
          name: entry.name,
          relPath: entryRelPath,
          isDir: true,
        })
      } else if (entry.isFile()) {
        let size = 0
        try {
          size = fs.statSync(path.join(targetDir, entry.name)).size
        } catch {
          // ignorar
        }
        items.push({
          name: entry.name,
          relPath: entryRelPath,
          isDir: false,
          size,
        })
      }
    }

    items.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
      return a.name.localeCompare(b.name)
    })

    return items
  }

  public async listRemoteSyncFolderContents(
    driveFolderPath: string,
    relSubPath = '',
    provider: CloudProvider = 'gdrive'
  ): Promise<FolderEntryItem[]> {
    const remoteName = this.getRemoteName(provider)
    const cleanBase = driveFolderPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
    const cleanRel = relSubPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
    const fullRemote = [cleanBase, cleanRel].filter(Boolean).join('/')
    const remoteTarget = fullRemote ? `${remoteName}:${fullRemote}` : `${remoteName}:`

    try {
      const extraFlags =
        provider === 'gdrive'
          ? ['--fast-list', '--drive-pacer-min-sleep', '10ms']
          : provider === 'onedrive'
            ? []
            : ['--fast-list']
      const { stdout } = await this.runRclone([
        'lsjson',
        remoteTarget,
        '--no-modtime',
        '--no-mimetype',
        ...extraFlags,
      ])
      const parsed: Array<{ Name: string; IsDir: boolean; Size?: number }> = JSON.parse(stdout || '[]')
      const items: FolderEntryItem[] = parsed
        .filter((it) => it.Name !== METADATA_FOLDER_NAME)
        .map((it) => ({
          name: it.Name,
          relPath: cleanRel ? `${cleanRel}/${it.Name}` : it.Name,
          isDir: Boolean(it.IsDir),
          size: it.Size,
        }))

      items.sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
        return a.name.localeCompare(b.name)
      })
      return items
    } catch {
      return []
    }
  }

  private isPathIgnored(relPath: string, ignoredPaths: string[]): boolean {
    const cleanRel = relPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
    for (const raw of ignoredPaths) {
      const cleanPattern = raw.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
      if (!cleanPattern) continue
      if (cleanRel === cleanPattern || cleanRel.startsWith(`${cleanPattern}/`)) {
        return true
      }
    }
    return false
  }

  private countLocalFiles(
    dirPath: string,
    rootPath = dirPath,
    ignoredPaths: string[] = []
  ): number {
    if (!fs.existsSync(dirPath)) return 0
    let count = 0
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name)
      const relPath = path.relative(rootPath, fullPath).split(path.sep).join('/')
      if (this.isPathIgnored(relPath, ignoredPaths)) {
        continue
      }
      if (entry.isDirectory()) {
        count += this.countLocalFiles(fullPath, rootPath, ignoredPaths)
      } else if (entry.isFile()) {
        count++
      }
    }
    return count
  }

  /**
   * Construye un archivo temporal de exclusiones para rclone (--exclude-from).
   * Como NO se pasa --delete-excluded a rclone sync:
   * - En Push: los archivos/carpetas ignorados NO se suben a la nube.
   * - En Pull: los archivos/carpetas ignorados son completamente ignorados en ambos lados y NO se borran ni sobrescriben localmente.
   */
  private createTempExcludeFile(ignoredPaths: string[]): string | null {
    const cleaned = Array.from(
      new Set(
        ignoredPaths
          .map((p) => p.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
          .filter(Boolean)
      )
    )
    if (cleaned.length === 0) return null

    const lines: string[] = []
    for (const item of cleaned) {
      if (!item.includes('/') && (item.includes('*') || item.includes('?'))) {
        lines.push(item)
      } else {
        lines.push(`/${item}`)
        lines.push(`/${item}/**`)
      }
    }

    const tempExcludePath = path.join(
      os.tmpdir(),
      `syncseinen-exclude-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`
    )
    fs.writeFileSync(tempExcludePath, lines.join('\n') + '\n', { encoding: 'utf-8' })
    return tempExcludePath
  }

  private async runRcloneSyncWithProgress(params: {
    syncId: string
    syncName: string
    provider: CloudProvider
    operation: 'push' | 'pull'
    source: string
    destination: string
    ignoredPaths?: string[]
  }): Promise<void> {
    const bin = await this.ensureRcloneBinary()
    const confPath = getRcloneConfigPath()
    const tempExcludeFile = this.createTempExcludeFile(params.ignoredPaths || [])
    const providerLabel = this.getProviderLabel(params.provider)

    const args = [
      'sync',
      params.source,
      params.destination,
      '--create-empty-src-dirs',
      ...this.getSpeedFlags(params.provider),
      ...(tempExcludeFile ? ['--exclude-from', tempExcludeFile] : []),
      '--stats',
      '300ms',
      '--stats-one-line',
      '-v',
      '--config',
      confPath,
    ]

    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(bin, args, { windowsHide: true })
        let stderrLog = ''

        const parseProgressLine = (text: string) => {
          const lines = text.split(/\r?\n/).filter(Boolean)
          for (const line of lines) {
            const percentMatch = line.match(/(\d+)%/)
            const pct = percentMatch ? parseInt(percentMatch[1], 10) : undefined
            const cleanDetail = line
              .replace(/^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2}\s+(INFO|NOTICE)\s*:\s*/, '')
              .trim()

            this.emitProgress({
              syncId: params.syncId,
              syncName: params.syncName,
              operation: params.operation,
              phase:
                params.operation === 'push'
                  ? `Sincronizando archivos hacia ${providerLabel} con rclone...`
                  : `Descargando archivos desde ${providerLabel} con rclone...`,
              current: pct !== undefined ? pct : 50,
              total: 100,
              detail: cleanDetail.slice(0, 90),
            })
          }
        }

        child.stdout.on('data', (chunk: Buffer) => parseProgressLine(chunk.toString()))
        child.stderr.on('data', (chunk: Buffer) => {
          const str = chunk.toString()
          stderrLog += str
          parseProgressLine(str)
        })

        child.on('error', (err) => reject(err))
        child.on('close', (code) => {
          if (code === 0) {
            resolve()
          } else {
            reject(new Error(stderrLog.trim() || `rclone sync terminó con código ${code}`))
          }
        })
      })
    } finally {
      if (tempExcludeFile) {
        try {
          fs.unlinkSync(tempExcludeFile)
        } catch {
          // ignorar
        }
      }
    }
  }

  public async updateIgnoredPaths(syncId: string, ignoredPaths: string[]): Promise<SyncMetadata> {
    const cleanPaths = Array.from(
      new Set(
        ignoredPaths
          .map((p) => p.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
          .filter(Boolean)
      )
    )

    let meta = this.metadatasCache.get(syncId)
    if (!meta) {
      const allMetas = await this.listSyncMetadatas()
      meta = allMetas.find((m) => m.id === syncId)
    }
    if (!meta) {
      throw new Error('No se encontró la metadata de esta sincronización en la nube.')
    }

    meta.ignoredPaths = cleanPaths
    await this.saveSyncMetadataToDrive(meta)

    const cfg = loadConfig()
    if (cfg.localMappings[syncId]) {
      cfg.localMappings[syncId].ignoredPaths = cleanPaths
      saveConfig(cfg)
    }

    return meta
  }

  public async updateCoverImage(syncId: string, coverImage: string | null): Promise<SyncMetadata> {
    let meta = this.metadatasCache.get(syncId)
    if (!meta) {
      const allMetas = await this.listSyncMetadatas()
      meta = allMetas.find((m) => m.id === syncId)
    }
    if (!meta) {
      throw new Error('No se encontró la metadata de esta sincronización en la nube.')
    }

    meta.coverImage = coverImage
    await this.saveSyncMetadataToDrive(meta)
    return meta
  }

  public async createSyncAndInitialPush(params: {
    provider?: CloudProvider
    name: string
    driveFolderPath: string
    driveFolderName: string
    localPath: string
    ignoredPaths?: string[]
    coverImage?: string | null
    isGameSave?: boolean
    emulatorName?: string | null
    systemName?: string | null
  }): Promise<SyncMetadata> {
    const cfg = loadConfig()
    const syncId = crypto.randomUUID()
    const now = new Date().toISOString()
    const provider: CloudProvider = params.provider || 'gdrive'
    const cleanIgnored = Array.from(
      new Set(
        (params.ignoredPaths || [])
          .map((p) => p.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
          .filter(Boolean)
      )
    )

    const newMeta: SyncMetadata = {
      id: syncId,
      provider,
      isGameSave: Boolean(params.isGameSave),
      emulatorName: params.emulatorName || null,
      systemName: params.systemName || null,
      name: params.name.trim(),
      driveFolderPath: params.driveFolderPath,
      driveFolderName: params.driveFolderName,
      createdAt: now,
      createdByDevice: cfg.deviceName,
      lastPushedAt: null,
      lastPushedByDevice: null,
      lastPushedFileCount: 0,
      ignoredPaths: cleanIgnored,
      coverImage: params.coverImage || null,
    }

    cfg.localMappings[syncId] = {
      localPath: params.localPath,
      ignoredPaths: cleanIgnored,
    }
    saveConfig(cfg)

    this.metadatasCache.set(syncId, newMeta)
    return await this.pushSync(syncId)
  }

  /**
   * PUSH: Usa rclone sync para subir el contenido de la carpeta local a la carpeta elegida del servicio en la nube,
   * ignorando las rutas configuradas en ignoredPaths, y actualiza el JSON de metadata en _SyncSeinen_Metadata.
   */
  public async pushSync(syncId: string): Promise<SyncMetadata> {
    const cfg = loadConfig()
    const mapping = cfg.localMappings[syncId]

    if (!mapping || !mapping.localPath) {
      throw new Error('Esta sincronización no tiene una carpeta local asignada en este dispositivo.')
    }
    if (!fs.existsSync(mapping.localPath)) {
      throw new Error(`La carpeta local no existe en este dispositivo: ${mapping.localPath}`)
    }

    let meta = this.metadatasCache.get(syncId)
    if (!meta) {
      const allMetas = await this.listSyncMetadatas()
      meta = allMetas.find((m) => m.id === syncId)
    }
    if (!meta) {
      throw new Error('No se encontró la metadata de esta sincronización en la nube.')
    }

    const provider: CloudProvider = meta.provider || 'gdrive'
    const remoteName = this.getRemoteName(provider)
    const providerLabel = this.getProviderLabel(provider)

    const effectiveIgnored = Array.from(
      new Set([...(meta.ignoredPaths || []), ...(mapping.ignoredPaths || [])])
    )
    meta.ignoredPaths = effectiveIgnored

    const fileCount = this.countLocalFiles(mapping.localPath, mapping.localPath, effectiveIgnored)
    const remoteDest = meta.driveFolderPath
      ? `${remoteName}:${meta.driveFolderPath}`
      : `${remoteName}:`

    this.emitProgress({
      syncId,
      syncName: meta.name,
      operation: 'push',
      phase: `Iniciando Push acelerado con rclone hacia ${providerLabel}...`,
      current: 5,
      total: 100,
    })

    await this.runRcloneSyncWithProgress({
      syncId,
      syncName: meta.name,
      provider,
      operation: 'push',
      source: mapping.localPath,
      destination: remoteDest,
      ignoredPaths: effectiveIgnored,
    })

    const pushedAt = new Date().toISOString()
    meta.lastPushedAt = pushedAt
    meta.lastPushedByDevice = cfg.deviceName
    meta.lastPushedFileCount = fileCount

    this.emitProgress({
      syncId,
      syncName: meta.name,
      operation: 'push',
      phase: `Actualizando metadata en _SyncSeinen_Metadata (${providerLabel})...`,
      current: 95,
      total: 100,
    })

    await this.saveSyncMetadataToDrive(meta)

    cfg.localMappings[syncId] = {
      ...cfg.localMappings[syncId],
      lastPushedAt: pushedAt,
      ignoredPaths: effectiveIgnored,
    }
    saveConfig(cfg)

    return meta
  }

  /**
   * PULL: Usa rclone sync para descargar los archivos de la carpeta en la nube hacia el directorio local
   * asignado en esta computadora, ignorando las rutas en ignoredPaths para que NO se descarguen ni se borren localmente.
   */
  public async pullSync(syncId: string): Promise<SyncMetadata> {
    const cfg = loadConfig()
    const mapping = cfg.localMappings[syncId]

    if (!mapping || !mapping.localPath) {
      throw new Error('Selecciona primero un directorio local en esta computadora para descargar los archivos.')
    }

    fs.mkdirSync(mapping.localPath, { recursive: true })

    let meta = this.metadatasCache.get(syncId)
    if (!meta) {
      const allMetas = await this.listSyncMetadatas()
      meta = allMetas.find((m) => m.id === syncId)
    }
    if (!meta) {
      throw new Error('No se encontró la metadata de la sincronización en la nube.')
    }

    const provider: CloudProvider = meta.provider || 'gdrive'
    const remoteName = this.getRemoteName(provider)
    const providerLabel = this.getProviderLabel(provider)

    const effectiveIgnored = Array.from(
      new Set([...(meta.ignoredPaths || []), ...(mapping.ignoredPaths || [])])
    )

    const remoteSource = meta.driveFolderPath
      ? `${remoteName}:${meta.driveFolderPath}`
      : `${remoteName}:`

    this.emitProgress({
      syncId,
      syncName: meta.name,
      operation: 'pull',
      phase: `Iniciando Pull acelerado con rclone desde ${providerLabel}...`,
      current: 5,
      total: 100,
    })

    await this.runRcloneSyncWithProgress({
      syncId,
      syncName: meta.name,
      provider,
      operation: 'pull',
      source: remoteSource,
      destination: mapping.localPath,
      ignoredPaths: effectiveIgnored,
    })

    const pulledAt = new Date().toISOString()
    cfg.localMappings[syncId] = {
      ...cfg.localMappings[syncId],
      lastPulledAt: pulledAt,
      ignoredPaths: effectiveIgnored,
    }
    saveConfig(cfg)

    return meta
  }
}

interface ParsedLudusaviFileRule {
  pattern: string
  tags: string[]
  osList: string[]
}

interface ParsedLudusaviGame {
  name: string
  steamId: number | null
  gogIds: string[]
  files: ParsedLudusaviFileRule[]
  installDirs: string[]
}

interface MatchedFsItem {
  fullPath: string
  isDir: boolean
  isFile: boolean
  parentDir: string
  name: string
}

let cachedParsedManifest: ParsedLudusaviGame[] | null = null

function unquoteYamlKey(raw: string): string {
  let s = raw.trim()
  if (s.endsWith(':')) s = s.slice(0, -1).trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    const quote = s[0]
    s = s.slice(1, -1)
    if (quote === '"') {
      s = s.replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    } else {
      s = s.replace(/''/g, "'")
    }
  }
  return s
}

async function ensureLudusaviManifestGames(): Promise<ParsedLudusaviGame[]> {
  if (cachedParsedManifest && cachedParsedManifest.length > 0) {
    return cachedParsedManifest
  }

  const cacheFile = path.join(app.getPath('userData'), 'ludusavi-manifest.yaml')
  let yamlText = ''

  let needDownload = !fs.existsSync(cacheFile)
  if (!needDownload) {
    try {
      const stat = fs.statSync(cacheFile)
      // Refrescar si tiene más de 48 horas
      if (Date.now() - stat.mtimeMs > 48 * 3600 * 1000 || stat.size < 100000) {
        needDownload = true
      }
    } catch {
      needDownload = true
    }
  }

  if (needDownload) {
    try {
      const res = await fetch(LUDUSAVI_MANIFEST_URL, {
        headers: {
          'User-Agent': 'SyncSeinen-LudusaviScanner',
        },
      })
      if (res.ok) {
        yamlText = await res.text()
        if (yamlText.length > 100000) {
          fs.mkdirSync(path.dirname(cacheFile), { recursive: true })
          fs.writeFileSync(cacheFile, yamlText, 'utf-8')
        }
      }
    } catch {
      // Fallback al cache en disco si existe
    }
  }

  if (!yamlText && fs.existsSync(cacheFile)) {
    yamlText = fs.readFileSync(cacheFile, 'utf-8')
  }

  if (!yamlText) {
    throw new Error(
      'No se pudo descargar el manifest de Ludusavi. Verifica tu conexión a internet.'
    )
  }

  const lines = yamlText.split(/\r?\n/)
  const games: ParsedLudusaviGame[] = []
  let currentGame: ParsedLudusaviGame | null = null
  let section = ''
  let currentFile: ParsedLudusaviFileRule | null = null
  let fileSubSection = ''

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line || line === '---') continue
    const indent = line.search(/\S/)
    if (indent === 0) {
      if (currentGame && currentGame.files.length > 0) games.push(currentGame)
      currentGame = { name: unquoteYamlKey(line), steamId: null, gogIds: [], files: [], installDirs: [] }
      section = ''
      currentFile = null
      fileSubSection = ''
    } else if (indent === 2 && currentGame) {
      const trimmed = line.trim()
      if (trimmed === 'files:') section = 'files'
      else if (trimmed === 'steam:') section = 'steam'
      else if (trimmed === 'gog:') section = 'gog'
      else if (trimmed === 'id:') section = 'id'
      else if (trimmed === 'installDir:') section = 'installDir'
      else section = 'other'
      currentFile = null
      fileSubSection = ''
    } else if (indent === 4 && currentGame) {
      if (section === 'files') {
        const cleaned = line.trim().replace(/:\s*\{\}\s*$/, ':')
        currentFile = { pattern: unquoteYamlKey(cleaned), tags: [], osList: [] }
        currentGame.files.push(currentFile)
        fileSubSection = ''
      } else if (section === 'steam') {
        const m = line.trim().match(/^id:\s*(\d+)/)
        if (m) currentGame.steamId = Number(m[1])
      } else if (section === 'gog') {
        const m = line.trim().match(/^id:\s*(\d+)/)
        if (m && !currentGame.gogIds.includes(m[1])) currentGame.gogIds.push(m[1])
      } else if (section === 'id') {
        fileSubSection = line.trim() === 'gogExtra:' ? 'gogExtra' : ''
      } else if (section === 'installDir') {
        const cleaned = line.trim().replace(/:\s*\{\}\s*$/, ':')
        const dirName = unquoteYamlKey(cleaned)
        if (dirName) currentGame.installDirs.push(dirName)
      }
    } else if (indent === 6 && currentGame) {
      const trimmed = line.trim()
      if (currentFile && section === 'files') {
        if (trimmed === 'tags:') fileSubSection = 'tags'
        else if (trimmed === 'when:') fileSubSection = 'when'
        else fileSubSection = ''
      } else if (section === 'id' && fileSubSection === 'gogExtra' && trimmed.startsWith('- ')) {
        const gid = trimmed.slice(2).trim().replace(/^["']|["']$/g, '')
        if (gid && !currentGame.gogIds.includes(gid)) currentGame.gogIds.push(gid)
      }
    } else if (indent >= 8 && currentFile && section === 'files') {
      const trimmed = line.trim()
      if (fileSubSection === 'tags' && trimmed.startsWith('- ')) {
        currentFile.tags.push(trimmed.slice(2).trim())
      } else if (fileSubSection === 'when') {
        const m = trimmed.match(/^(?:-\s*)?os:\s*(\S+)/)
        if (m) currentFile.osList.push(m[1])
      }
    }
  }
  if (currentGame && currentGame.files.length > 0) games.push(currentGame)

  cachedParsedManifest = games
  return games
}

function globSegmentToRegex(globSeg: string): RegExp {
  let re = '^'
  for (let i = 0; i < globSeg.length; i++) {
    const c = globSeg[i]
    if (c === '*') re += '.*'
    else if (c === '?') re += '.'
    else if ('+()^$.{}[]|\\'.includes(c)) re += '\\' + c
    else re += c
  }
  re += '$'
  return new RegExp(re, 'i')
}

function hasAnyRealFile(targetPath: string, maxDepth = 4): boolean {
  if (maxDepth < 0) return false
  try {
    const stat = fs.statSync(targetPath)
    if (stat.isFile()) return stat.size >= 0
    if (stat.isDirectory()) {
      const entries = fs.readdirSync(targetPath, { withFileTypes: true })
      for (const e of entries) {
        if (e.isFile()) return true
        if (e.isDirectory() && hasAnyRealFile(path.join(targetPath, e.name), maxDepth - 1)) {
          return true
        }
      }
    }
  } catch {
    return false
  }
  return false
}

async function fetchSteamGridDbCoverForGame(
  gameName: string,
  steamId: number | null,
  cacheObj: Record<string, { coverUrl: string | null; thumbUrl: string | null }>
): Promise<{ coverUrl: string | null; thumbUrl: string | null }> {
  const cacheKey = steamId ? `steam:${steamId}` : `name:${gameName.toLowerCase()}`
  if (cacheObj[cacheKey] !== undefined) {
    return cacheObj[cacheKey]
  }

  const headers = {
    Authorization: `Bearer ${STEAMGRIDDB_API_KEY}`,
    Accept: 'application/json',
  }

  const pickBestGrid = (
    items: Array<{ url?: string; thumb?: string; width?: number; height?: number }>
  ): { coverUrl: string | null; thumbUrl: string | null } | null => {
    if (!Array.isArray(items) || items.length === 0) return null
    // Preferir formato horizontal (banner / card header) si existe, o el primero disponible
    const horizontal = items.find((it) => it.width && it.height && it.width > it.height)
    const chosen = horizontal || items[0]
    if (!chosen?.url && !chosen?.thumb) return null
    return {
      coverUrl: chosen.url || chosen.thumb || null,
      thumbUrl: chosen.thumb || chosen.url || null,
    }
  }

  try {
    if (steamId) {
      const r1 = await fetch(
        `https://www.steamgriddb.com/api/v2/grids/steam/${steamId}?dimensions=460x215,920x430`,
        { headers }
      )
      if (r1.ok) {
        const j1 = (await r1.json()) as { data?: Array<any> }
        const picked1 = pickBestGrid(j1.data || [])
        if (picked1) {
          cacheObj[cacheKey] = picked1
          return picked1
        }
      }

      const r2 = await fetch(`https://www.steamgriddb.com/api/v2/grids/steam/${steamId}`, {
        headers,
      })
      if (r2.ok) {
        const j2 = (await r2.json()) as { data?: Array<any> }
        const picked2 = pickBestGrid(j2.data || [])
        if (picked2) {
          cacheObj[cacheKey] = picked2
          return picked2
        }
      }
    }

    // Buscar por nombre en SteamGridDB
    const searchRes = await fetch(
      `https://www.steamgriddb.com/api/v2/search/autocomplete/${encodeURIComponent(gameName)}`,
      { headers }
    )
    if (searchRes.ok) {
      const searchJson = (await searchRes.json()) as { data?: Array<{ id?: number }> }
      const firstGameId = searchJson.data?.[0]?.id
      if (firstGameId) {
        const gRes1 = await fetch(
          `https://www.steamgriddb.com/api/v2/grids/game/${firstGameId}?dimensions=460x215,920x430`,
          { headers }
        )
        if (gRes1.ok) {
          const gJson1 = (await gRes1.json()) as { data?: Array<any> }
          const pickedG1 = pickBestGrid(gJson1.data || [])
          if (pickedG1) {
            cacheObj[cacheKey] = pickedG1
            return pickedG1
          }
        }

        const gRes2 = await fetch(`https://www.steamgriddb.com/api/v2/grids/game/${firstGameId}`, {
          headers,
        })
        if (gRes2.ok) {
          const gJson2 = (await gRes2.json()) as { data?: Array<any> }
          const pickedG2 = pickBestGrid(gJson2.data || [])
          if (pickedG2) {
            cacheObj[cacheKey] = pickedG2
            return pickedG2
          }
        }
      }
    }
  } catch {
    // ignore network errors for individual covers
  }

  const empty = { coverUrl: null, thumbUrl: null }
  cacheObj[cacheKey] = empty
  return empty
}

const KNOWN_SWITCH_TITLES: Record<string, string> = {
  '0100000000010000': 'Super Mario Odyssey',
  '0100152000022000': 'Mario Kart 8 Deluxe',
  '01006A800016E000': 'Super Smash Bros. Ultimate',
  '010015100B514000': 'Super Mario Bros. Wonder',
  '010028600EBDA000': "Super Mario 3D World + Bowser's Fury",
  '0100FD8022DAA000': 'Super Mario Galaxy 2',
  '0100EA80032EA000': 'New Super Mario Bros. U Deluxe',
  '01009B90006DC000': 'Super Mario Maker 2',
  '01009B90006DC800': 'Super Mario Maker 2',
  '01007EF00011E000': 'The Legend of Zelda: Breath of the Wild',
  '0100F2C0115B6000': 'The Legend of Zelda: Tears of the Kingdom',
  '01008CF01BAAC000': 'The Legend of Zelda: Echoes of Wisdom',
  '01006BB00C6F0000': "The Legend of Zelda: Link's Awakening",
  '01002DA013484000': 'Metroid Dread',
  '010012F017576000': 'Metroid Prime Remastered',
  '01006F8002326000': 'Animal Crossing: New Horizons',
  '0100ABF008968000': 'Pokémon Sword',
  '01008DB008C2C000': 'Pokémon Shield',
  '0100A3D008C5C000': 'Pokémon Scarlet',
  '01008F6008C5E000': 'Pokémon Violet',
  '01001F5010DFA000': 'Pokémon Legends: Arceus',
  '010003F003A34000': "Pokémon: Let's Go, Pikachu!",
  '0100187003A36000': "Pokémon: Let's Go, Eevee!",
  '0100000011D90000': 'Pokémon Brilliant Diamond',
  '010018E011D92000': 'Pokémon Shining Pearl',
  '010086C00AF7C000': "Luigi's Mansion 3",
  '01004AD008F7B000': 'Kirby and the Forgotten Land',
  '010049900F546001': 'Super Mario 3D All-Stars',
  '0100F43008C44000': 'Fire Emblem: Three Houses',
  '0100A6301214E000': 'Fire Emblem Engage',
  '0100E95004038000': 'Xenoblade Chronicles 2',
  '010074F013262000': 'Xenoblade Chronicles 3',
  '0100FF500E34A000': 'Xenoblade Chronicles: Definitive Edition',
  '0100C2500FC20000': 'Splatoon 3',
  '01003BC0000A0000': 'Splatoon 2',
  '010057D00ECE4000': 'Paper Mario: The Origami King',
  '01006B0018BF2000': 'Paper Mario: The Thousand-Year Door',
  '01008F2005154000': 'Donkey Kong Country: Tropical Freeze',
  '0100A3900C3E2000': 'Super Mario Party',
  '01006FE013472000': 'Mario Party Superstars',
}

const KNOWN_3DS_TITLES: Record<string, string> = {
  '0004000000030700': 'Mario Kart 7',
  '0004000000030800': 'Mario Kart 7',
  '0004000000030600': 'Mario Kart 7',
  '0004000000053f00': 'Super Mario 3D Land',
  '0004000000054000': 'Super Mario 3D Land',
  '0004000000054100': 'Super Mario 3D Land',
  '000400000007af00': 'New Super Mario Bros. 2',
  '000400000007ad00': 'New Super Mario Bros. 2',
  '000400000007ae00': 'New Super Mario Bros. 2',
  '0004000000055d00': 'Pokémon X',
  '0004000000055e00': 'Pokémon Y',
  '000400000011c400': 'Pokémon Omega Ruby',
  '000400000011c500': 'Pokémon Alpha Sapphire',
  '0004000000164800': 'Pokémon Sun',
  '0004000000175e00': 'Pokémon Moon',
  '00040000001b5000': 'Pokémon Ultra Sun',
  '00040000001b5100': 'Pokémon Ultra Moon',
  '0004000000033500': 'The Legend of Zelda: Ocarina of Time 3D',
  '0004000000033600': 'The Legend of Zelda: Ocarina of Time 3D',
  '0004000000125500': "The Legend of Zelda: Majora's Mask 3D",
  '0004000000125600': "The Legend of Zelda: Majora's Mask 3D",
  '00040000000ec300': 'The Legend of Zelda: A Link Between Worlds',
  '00040000000ec400': 'The Legend of Zelda: A Link Between Worlds',
  '0004000000086300': 'Animal Crossing: New Leaf',
  '0004000000086400': 'Animal Crossing: New Leaf',
  '00040000000edf00': 'Super Smash Bros. for Nintendo 3DS',
  '00040000000ee000': 'Super Smash Bros. for Nintendo 3DS',
  '00040000000a0500': 'Fire Emblem Awakening',
  '0004000000076500': "Luigi's Mansion: Dark Moon",
}

const KNOWN_WIIU_TITLES: Record<string, string> = {
  '101c9400': 'The Legend of Zelda: Breath of the Wild',
  '101c9500': 'The Legend of Zelda: Breath of the Wild',
  '101c9300': 'The Legend of Zelda: Breath of the Wild',
  '1010ec00': 'Mario Kart 8',
  '1010ed00': 'Mario Kart 8',
  '10144f00': 'Super Smash Bros. for Wii U',
  '10145000': 'Super Smash Bros. for Wii U',
  '10145d00': 'Super Mario 3D World',
  '10101e00': 'New Super Mario Bros. U',
  '10199500': 'The Legend of Zelda: The Wind Waker HD',
  '101c4d00': 'Xenoblade Chronicles X',
  '10110e00': 'Splatoon',
  '1018dc00': 'Super Mario Maker',
}

function cleanRomOrSaveTitle(rawFileName: string): string {
  let base = rawFileName
    .replace(/\.(state\d*|state\.auto|srm|sav|dsv|sra|gci|mcd|mcr|ps2|bin|raw|nsp|xci|nsz|cci|3ds|cia|nds|gba|gbc|gb|sfc|smc|nes|iso|rvz|wbfs|cso|chd)$/i, '')
    .replace(/\.(state\d*|srm|sav|dsv|sra|gci)$/i, '')

  // Si es archivo .gci de Dolphin tipo "01-GMSE-super_mario_sunshine"
  const gciMatch = base.match(/^\d{2}-[A-Z0-9]{4}-(.+)$/i)
  if (gciMatch) {
    base = gciMatch[1].replace(/_/g, ' ')
  }

  // Quitar prefijos numéricos de ROMs (ej. "0434 - New Super Mario Bros.")
  base = base.replace(/^\d{3,4}\s*-\s*/, '')

  // Quitar etiquetas entre corchetes o paréntesis como (USA), (Europe), (En,Ja), [0100...], [v0], [!]
  base = base
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/™|®/g, '')
    .replace(/[_\s]+/g, ' ')
    .trim()

  if (!base) return rawFileName

  // Si todo está en minúsculas (como "super mario sunshine"), capitalizar palabras
  if (base === base.toLowerCase()) {
    base = base
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
  }

  if (base.toLowerCase() === 'smw-extrawide-raw') {
    return 'Super Mario World'
  }

  return base
}

function parseParamSfoTitle(sfoPath: string): string | null {
  try {
    if (!fs.existsSync(sfoPath)) return null
    const buf = fs.readFileSync(sfoPath)
    if (buf.length < 20 || buf.toString('ascii', 0, 4) !== '\x00PSF') return null
    const keyTableStart = buf.readUInt32LE(8)
    const dataTableStart = buf.readUInt32LE(12)
    const tablesEntries = buf.readUInt32LE(16)
    for (let i = 0; i < tablesEntries; i++) {
      const entryOffset = 20 + i * 16
      if (entryOffset + 16 > buf.length) break
      const keyOffset = buf.readUInt16LE(entryOffset)
      const dataLen = buf.readUInt32LE(entryOffset + 4)
      const dataOffset = buf.readUInt32LE(entryOffset + 12)

      let keyEnd = keyTableStart + keyOffset
      while (keyEnd < buf.length && buf[keyEnd] !== 0) keyEnd++
      const key = buf.toString('utf8', keyTableStart + keyOffset, keyEnd)
      if (key === 'TITLE') {
        const rawTitle = buf
          .toString('utf8', dataTableStart + dataOffset, dataTableStart + dataOffset + dataLen)
          .replace(/\0+$/g, '')
          .replace(/\r?\n/g, ' ')
          .trim()
        if (rawTitle) return rawTitle
      }
    }
  } catch {
    // ignore
  }
  return null
}

function computeFileGroupIgnoresInFolder(
  dirPath: string,
  includedFileNames: string[]
): string[] {
  const includedLower = new Set(includedFileNames.map((n) => n.toLowerCase()))
  const ignores: string[] = []
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const e of entries) {
      if (!includedLower.has(e.name.toLowerCase())) {
        ignores.push(e.name)
      }
    }
  } catch {
    // ignore
  }
  return ignores
}

function scanEmulatorSavesWithEmuAtlasAndEmuVault(ctx: {
  home: string
  appData: string
  localAppData: string
  xdgData: string
  xdgConfig: string
  docCandidates: string[]
}): Array<{
  name: string
  searchTitle: string
  steamId: number | null
  localPath: string
  ignoredPaths: string[]
  source: 'ludusavi' | 'emuvault' | 'emuatlas'
  emulatorName: string | null
  systemName: string | null
}> {
  const results: Array<{
    name: string
    searchTitle: string
    steamId: number | null
    localPath: string
    ignoredPaths: string[]
    source: 'ludusavi' | 'emuvault' | 'emuatlas'
    emulatorName: string | null
    systemName: string | null
  }> = []
  const seenKeys = new Set<string>()

  const pushUnique = (item: {
    name: string
    searchTitle: string
    steamId: number | null
    localPath: string
    ignoredPaths: string[]
    source: 'ludusavi' | 'emuvault' | 'emuatlas'
    emulatorName: string | null
    systemName: string | null
  }) => {
    const normPath = path.resolve(item.localPath)
    const key = `${item.name.toLowerCase()}::${normPath.toLowerCase()}`
    if (seenKeys.has(key)) return
    seenKeys.add(key)
    results.push({
      ...item,
      localPath: normPath,
    })
  }

  // 1. Descubrir raíces de Emulación (EmuAtlas / EmuDeck / EmuVault)
  const emulationRoots = new Set<string>()
  const savesRoots = new Set<string>()
  const romsRoots = new Set<string>()

  // Leer %APPDATA%/EmuDeck/settings.ps1 si existe
  const emuDeckSettings = path.join(ctx.appData, 'EmuDeck', 'settings.ps1')
  if (fs.existsSync(emuDeckSettings)) {
    try {
      const content = fs.readFileSync(emuDeckSettings, 'utf-8')
      const mEmu = content.match(/\$emulationPath\s*=\s*"([^"]+)"/i)
      const mSaves = content.match(/\$savesPath\s*=\s*"([^"]+)"/i)
      const mRoms = content.match(/\$romsPath\s*=\s*"([^"]+)"/i)
      if (mEmu?.[1] && fs.existsSync(mEmu[1])) emulationRoots.add(path.resolve(mEmu[1]))
      if (mSaves?.[1] && fs.existsSync(mSaves[1])) savesRoots.add(path.resolve(mSaves[1]))
      if (mRoms?.[1] && fs.existsSync(mRoms[1])) romsRoots.add(path.resolve(mRoms[1]))
    } catch {
      // ignore
    }
  }

  // Escanear letras de unidad comunes en Windows y rutas en Home para EmuAtlas / Emulation
  const driveLetters = ['C', 'D', 'E', 'F', 'G', 'H']
  for (const letter of driveLetters) {
    for (const folder of ['Emulation', 'EmuAtlas', 'Games\\Emulation', 'Games\\EmuAtlas']) {
      const candidate = `${letter}:\\${folder}`
      if (fs.existsSync(candidate)) {
        emulationRoots.add(path.resolve(candidate))
      }
    }
  }
  for (const folder of ['Emulation', 'EmuAtlas']) {
    const candidate = path.join(ctx.home, folder)
    if (fs.existsSync(candidate)) {
      emulationRoots.add(path.resolve(candidate))
    }
  }

  for (const root of emulationRoots) {
    const sDir = path.join(root, 'saves')
    const rDir = path.join(root, 'roms')
    if (fs.existsSync(sDir)) savesRoots.add(sDir)
    if (fs.existsSync(rDir)) romsRoots.add(rDir)
  }

  // 2. Construir mapas dinámicos de TitleID -> Nombre de Juego a partir de ROMs locales y configs
  const switchTitleMap = new Map<string, string>(
    Object.entries(KNOWN_SWITCH_TITLES).map(([k, v]) => [k.toUpperCase(), v])
  )
  const n3dsTitleMap = new Map<string, string>(
    Object.entries(KNOWN_3DS_TITLES).map(([k, v]) => [k.toLowerCase(), v])
  )

  const registerSwitchFileTitle = (fileOrPath: string) => {
    const base = path.basename(fileOrPath)
    const tidMatch = base.match(/\[(0100[0-9A-Fa-f]{12})\]/)
    if (tidMatch) {
      const tid = tidMatch[1].toUpperCase()
      const clean = cleanRomOrSaveTitle(base)
      if (clean && ! tid.startsWith(clean.toUpperCase())) {
        switchTitleMap.set(tid, clean)
      }
    }
  }

  for (const rRoot of romsRoots) {
    // Switch ROMs
    const swDir = path.join(rRoot, 'switch')
    if (fs.existsSync(swDir)) {
      try {
        for (const f of fs.readdirSync(swDir)) {
          registerSwitchFileTitle(f)
        }
      } catch {
        // ignore
      }
    }

    // Nintendo 3DS ROMs (.cci / .3ds NCSD header offset 0x108 -> 8-byte LE TitleID)
    for (const sub of ['n3ds', '3ds']) {
      const ds3Dir = path.join(rRoot, sub)
      if (fs.existsSync(ds3Dir)) {
        try {
          for (const f of fs.readdirSync(ds3Dir)) {
            if (!/\.(cci|3ds|cxi)$/i.test(f)) continue
            const fullRom = path.join(ds3Dir, f)
            const fd = fs.openSync(fullRom, 'r')
            try {
              const buf = Buffer.alloc(8)
              const bytesRead = fs.readSync(fd, buf, 0, 8, 0x108)
              if (bytesRead === 8) {
                const tidHex = buf.readBigUInt64LE(0).toString(16).padStart(16, '0').toLowerCase()
                if (tidHex.startsWith('00040000')) {
                  n3dsTitleMap.set(tidHex, cleanRomOrSaveTitle(f))
                }
              }
            } finally {
              fs.closeSync(fd)
            }
          }
        } catch {
          // ignore
        }
      }
    }
  }

  // Leer qt-config.ini de Eden / Yuzu / Suyu / Sudachi para extraer recentFiles y gamedirs de Switch
  for (const swEmu of ['eden', 'yuzu', 'suyu', 'sudachi', 'citron']) {
    const iniPath = path.join(ctx.appData, swEmu, 'config', 'qt-config.ini')
    if (fs.existsSync(iniPath)) {
      try {
        const iniText = fs.readFileSync(iniPath, 'utf-8')
        const matches = iniText.matchAll(/([^,"=\r\n]+\[(0100[0-9A-Fa-f]{12})\][^,"=\r\n]*)/g)
        for (const m of matches) {
          registerSwitchFileTitle(m[1])
        }
      } catch {
        // ignore
      }
    }
  }

  // ==========================================================================
  // 3. ESCANEAR EMULADORES DE SWITCH (Eden / Eden-NX2 / Yuzu / Suyu / Sudachi)
  // ==========================================================================
  const switchEmulators = [
    { id: 'eden', label: 'Eden' },
    { id: 'yuzu', label: 'Yuzu' },
    { id: 'suyu', label: 'Suyu' },
    { id: 'sudachi', label: 'Sudachi' },
    { id: 'citron', label: 'Citron' },
  ]

  for (const swEmu of switchEmulators) {
    const candidateSaveBases: string[] = [
      path.join(ctx.appData, swEmu.id, 'nand', 'user', 'save', '0000000000000000'),
      path.join(ctx.xdgData, swEmu.id, 'nand', 'user', 'save', '0000000000000000'),
    ]
    for (const sRoot of savesRoots) {
      candidateSaveBases.push(path.join(sRoot, swEmu.id, 'saves', '0000000000000000'))
      candidateSaveBases.push(path.join(sRoot, swEmu.id, 'nand', 'user', 'save', '0000000000000000'))
    }

    for (const baseDir of candidateSaveBases) {
      if (!fs.existsSync(baseDir)) continue
      try {
        const profiles = fs.readdirSync(baseDir, { withFileTypes: true }).filter((d) => d.isDirectory())
        for (const prof of profiles) {
          const profPath = path.join(baseDir, prof.name)
          const titleDirs = fs
            .readdirSync(profPath, { withFileTypes: true })
            .filter((d) => d.isDirectory() && /^0100[0-9A-Fa-f]{12}$/.test(d.name))

          for (const tDir of titleDirs) {
            const fullSaveDir = path.join(profPath, tDir.name)
            if (!hasAnyRealFile(fullSaveDir)) continue
            const tid = tDir.name.toUpperCase()
            // Ignorar carpeta interna de Mii de sistema si no es un juego real
            if (tid === '0100000000001009' || tid === '0100000000001000') continue
            const cleanTitle = switchTitleMap.get(tid) || `Switch Title ${tid}`
            pushUnique({
              name: `${cleanTitle} (${swEmu.label})`,
              searchTitle: cleanTitle,
              steamId: null,
              localPath: fullSaveDir,
              ignoredPaths: [],
              source: 'emuatlas',
              emulatorName: swEmu.label,
              systemName: 'Nintendo Switch',
            })
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // ==========================================================================
  // 4. ESCANEAR RYUJINX (Nintendo Switch)
  // ==========================================================================
  const ryujinxSaveBases: string[] = [
    path.join(ctx.appData, 'Ryujinx', 'bis', 'user', 'save'),
    path.join(ctx.xdgConfig, 'Ryujinx', 'bis', 'user', 'save'),
  ]
  for (const sRoot of savesRoots) {
    ryujinxSaveBases.push(path.join(sRoot, 'ryujinx', 'saves'))
    ryujinxSaveBases.push(path.join(sRoot, 'Ryujinx', 'bis', 'user', 'save'))
  }

  for (const ryuBase of ryujinxSaveBases) {
    if (!fs.existsSync(ryuBase)) continue
    try {
      const entries = fs.readdirSync(ryuBase, { withFileTypes: true }).filter((d) => d.isDirectory())
      const seenRyuTidsInBase = new Set<string>()

      for (const entry of entries) {
        const slotPath = path.join(ryuBase, entry.name)
        // Caso A: subcarpeta 0000000000000000/<profile>/<titleId>
        if (entry.name === '0000000000000000') {
          const subProfiles = fs
            .readdirSync(slotPath, { withFileTypes: true })
            .filter((d) => d.isDirectory())
          for (const sp of subProfiles) {
            const spPath = path.join(slotPath, sp.name)
            const tDirs = fs
              .readdirSync(spPath, { withFileTypes: true })
              .filter((d) => d.isDirectory() && /^0100[0-9A-Fa-f]{12}$/.test(d.name))
            for (const td of tDirs) {
              const fullSave = path.join(spPath, td.name)
              if (!hasAnyRealFile(fullSave)) continue
              const tid = td.name.toUpperCase()
              if (seenRyuTidsInBase.has(tid)) continue
              seenRyuTidsInBase.add(tid)
              const cleanTitle = switchTitleMap.get(tid) || `Switch Title ${tid}`
              pushUnique({
                name: `${cleanTitle} (Ryujinx)`,
                searchTitle: cleanTitle,
                steamId: null,
                localPath: fullSave,
                ignoredPaths: [],
                source: 'emuatlas',
                emulatorName: 'Ryujinx',
                systemName: 'Nintendo Switch',
              })
            }
          }
          continue
        }

        // Caso B: carpeta numerada 0000000000000001.. con archivo ExtraData0 (primeros 8 bytes = TitleID LE)
        const extraDataPath = path.join(slotPath, 'ExtraData0')
        if (fs.existsSync(extraDataPath)) {
          try {
            const buf = fs.readFileSync(extraDataPath)
            if (buf.length >= 8) {
              const tid = buf.readBigUInt64LE(0).toString(16).padStart(16, '0').toUpperCase()
              if (tid.startsWith('0100') && !seenRyuTidsInBase.has(tid)) {
                const subZero = path.join(slotPath, '0')
                const targetFolder =
                  fs.existsSync(subZero) && hasAnyRealFile(subZero) ? slotPath : slotPath
                if (hasAnyRealFile(targetFolder)) {
                  seenRyuTidsInBase.add(tid)
                  const cleanTitle = switchTitleMap.get(tid) || `Switch Title ${tid}`
                  pushUnique({
                    name: `${cleanTitle} (Ryujinx)`,
                    searchTitle: cleanTitle,
                    steamId: null,
                    localPath: targetFolder,
                    ignoredPaths: [],
                    source: 'emuatlas',
                    emulatorName: 'Ryujinx',
                    systemName: 'Nintendo Switch',
                  })
                }
              }
            }
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }
  }

  // ==========================================================================
  // 5. ESCANEAR CEMU (Wii U - EmuAtlas)
  // ==========================================================================
  const cemuBases: string[] = [
    path.join(ctx.appData, 'Cemu', 'mlc01', 'usr', 'save', '00050000'),
    path.join(ctx.xdgData, 'Cemu', 'mlc01', 'usr', 'save', '00050000'),
  ]
  for (const sRoot of savesRoots) {
    cemuBases.push(path.join(sRoot, 'Cemu', 'saves', '00050000'))
    cemuBases.push(path.join(sRoot, 'cemu', 'saves', '00050000'))
  }
  for (const rRoot of romsRoots) {
    cemuBases.push(path.join(rRoot, 'wiiu', 'mlc01', 'usr', 'save', '00050000'))
  }

  const seenCemuTids = new Set<string>()
  for (const cBase of cemuBases) {
    if (!fs.existsSync(cBase)) continue
    try {
      const tDirs = fs.readdirSync(cBase, { withFileTypes: true }).filter((d) => d.isDirectory())
      for (const td of tDirs) {
        const tidLow = td.name.toLowerCase()
        if (seenCemuTids.has(tidLow)) continue
        const fullSaveDir = path.join(cBase, td.name)
        const userDir = path.join(fullSaveDir, 'user')
        if (!fs.existsSync(userDir) || !hasAnyRealFile(userDir)) continue

        let gameTitle = KNOWN_WIIU_TITLES[tidLow] || ''
        const metaXml = path.join(fullSaveDir, 'meta', 'meta.xml')
        if (fs.existsSync(metaXml)) {
          try {
            const xml = fs.readFileSync(metaXml, 'utf-8')
            const mLong = xml.match(/<longname_en[^>]*>([\s\S]*?)<\/longname_en>/i)
            const mShort = xml.match(/<shortname_en[^>]*>([\s\S]*?)<\/shortname_en>/i)
            const rawName = (mLong?.[1] || mShort?.[1] || '').replace(/\r?\n/g, ': ').replace(/\s+/g, ' ').trim()
            if (rawName) gameTitle = rawName
          } catch {
            // ignore
          }
        }
        if (!gameTitle) gameTitle = `Wii U Title ${tidLow.toUpperCase()}`
        seenCemuTids.add(tidLow)

        pushUnique({
          name: `${gameTitle} (Cemu)`,
          searchTitle: gameTitle,
          steamId: null,
          localPath: fullSaveDir,
          ignoredPaths: [],
          source: 'emuatlas',
          emulatorName: 'Cemu',
          systemName: 'Wii U',
        })
      }
    } catch {
      // ignore
    }
  }

  // ==========================================================================
  // 6. ESCANEAR AZAHAR / CITRA / LIME3DS (Nintendo 3DS - EmuAtlas)
  // ==========================================================================
  const n3dsEmus = [
    { id: 'azahar', label: 'Azahar' },
    { id: 'Citra', label: 'Citra' },
    { id: 'Lime3DS', label: 'Lime3DS' },
  ]
  for (const emu3ds of n3dsEmus) {
    const sdmcRoots: string[] = [
      path.join(ctx.appData, emu3ds.id, 'sdmc', 'Nintendo 3DS'),
      path.join(ctx.xdgData, emu3ds.id.toLowerCase(), 'sdmc', 'Nintendo 3DS'),
    ]
    for (const sRoot of savesRoots) {
      sdmcRoots.push(path.join(sRoot, emu3ds.id.toLowerCase(), 'saves', 'Nintendo 3DS'))
    }

    for (const n3dsRoot of sdmcRoots) {
      if (!fs.existsSync(n3dsRoot)) continue
      try {
        const id0Dirs = fs.readdirSync(n3dsRoot, { withFileTypes: true }).filter((d) => d.isDirectory())
        for (const id0 of id0Dirs) {
          const id0Path = path.join(n3dsRoot, id0.name)
          const id1Dirs = fs.readdirSync(id0Path, { withFileTypes: true }).filter((d) => d.isDirectory())
          for (const id1 of id1Dirs) {
            const title00040000 = path.join(id0Path, id1.name, 'title', '00040000')
            if (!fs.existsSync(title00040000)) continue
            const gameDirs = fs
              .readdirSync(title00040000, { withFileTypes: true })
              .filter((d) => d.isDirectory())
            for (const gd of gameDirs) {
              const dataDir = path.join(title00040000, gd.name, 'data', '00000001')
              const fallbackDataDir = path.join(title00040000, gd.name, 'data')
              const targetSaveDir = fs.existsSync(dataDir) ? dataDir : fallbackDataDir
              if (!fs.existsSync(targetSaveDir) || !hasAnyRealFile(targetSaveDir)) continue

              const fullTid = `00040000${gd.name.toLowerCase()}`
              const cleanTitle =
                n3dsTitleMap.get(fullTid) || `Nintendo 3DS (${gd.name.toUpperCase()})`

              pushUnique({
                name: `${cleanTitle} (${emu3ds.label})`,
                searchTitle: cleanTitle,
                steamId: null,
                localPath: targetSaveDir,
                ignoredPaths: [],
                source: 'emuatlas',
                emulatorName: emu3ds.label,
                systemName: 'Nintendo 3DS',
              })
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // ==========================================================================
  // 7. ESCANEAR DOLPHIN (GameCube & Wii - EmuVault & EmuAtlas)
  // ==========================================================================
  const dolphinGcBases: string[] = [
    path.join(ctx.appData, 'Dolphin Emulator', 'GC'),
    path.join(ctx.xdgData, 'dolphin-emu', 'GC'),
    ...ctx.docCandidates.map((d) => path.join(d, 'Dolphin Emulator', 'GC')),
  ]
  for (const sRoot of savesRoots) {
    dolphinGcBases.push(path.join(sRoot, 'dolphin', 'GC'))
  }

  for (const gcBase of dolphinGcBases) {
    if (!fs.existsSync(gcBase)) continue
    for (const region of ['USA', 'EUR', 'JAP']) {
      for (const card of ['Card A', 'Card B']) {
        const cardDir = path.join(gcBase, region, card)
        if (!fs.existsSync(cardDir)) continue
        try {
          const files = fs
            .readdirSync(cardDir)
            .filter(
              (f) =>
                f.toLowerCase().endsWith('.gci') &&
                !f.toLowerCase().includes('.sync-conflict-')
            )
          const groupedByGame = new Map<string, string[]>()
          for (const f of files) {
            const gameTitle = cleanRomOrSaveTitle(f)
            if (!groupedByGame.has(gameTitle)) groupedByGame.set(gameTitle, [])
            groupedByGame.get(gameTitle)!.push(f)
          }

          for (const [gameTitle, gciFiles] of groupedByGame.entries()) {
            const ignores = computeFileGroupIgnoresInFolder(cardDir, gciFiles)
            pushUnique({
              name: `${gameTitle} (Dolphin GC)`,
              searchTitle: gameTitle,
              steamId: null,
              localPath: cardDir,
              ignoredPaths: ignores,
              source: 'emuvault',
              emulatorName: 'Dolphin',
              systemName: 'GameCube',
            })
          }
        } catch {
          // ignore
        }
      }
    }
  }

  // ==========================================================================
  // 8. ESCANEAR RETROARCH (Saves .srm/.sav y States - EmuVault & EmuAtlas)
  // ==========================================================================
  const retroArchDirs: Array<{ dir: string; kind: 'Save' | 'State' }> = [
    { dir: path.join(ctx.appData, 'RetroArch', 'saves'), kind: 'Save' },
    { dir: path.join(ctx.appData, 'RetroArch', 'states'), kind: 'State' },
    { dir: path.join(ctx.appData, 'EmuDeck', 'Emulators', 'RetroArch', 'saves'), kind: 'Save' },
    { dir: path.join(ctx.appData, 'EmuDeck', 'Emulators', 'RetroArch', 'states'), kind: 'State' },
    { dir: path.join(ctx.xdgConfig, 'retroarch', 'saves'), kind: 'Save' },
    { dir: path.join(ctx.xdgConfig, 'retroarch', 'states'), kind: 'State' },
  ]
  for (const sRoot of savesRoots) {
    retroArchDirs.push({ dir: path.join(sRoot, 'retroarch', 'saves'), kind: 'Save' })
    retroArchDirs.push({ dir: path.join(sRoot, 'retroarch', 'states'), kind: 'State' })
  }

  const scanFlatEmulatorSaveDir = (
    dirPath: string,
    emulatorName: string,
    systemName: string,
    source: 'emuvault' | 'emuatlas',
    validExtRegex: RegExp
  ) => {
    if (!fs.existsSync(dirPath)) return
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true })
      const grouped = new Map<string, string[]>()

      for (const e of entries) {
        if (e.isFile() && validExtRegex.test(e.name) && !e.name.includes('.sync-conflict-')) {
          const cleanTitle = cleanRomOrSaveTitle(e.name)
          if (!grouped.has(cleanTitle)) grouped.set(cleanTitle, [])
          grouped.get(cleanTitle)!.push(e.name)
        } else if (e.isDirectory()) {
          // Algunos núcleos de RetroArch guardan en subcarpetas por núcleo (ej. states/Snes9x, saves/mGBA)
          const subDir = path.join(dirPath, e.name)
          const subEntries = fs.readdirSync(subDir, { withFileTypes: true })
          const subGrouped = new Map<string, string[]>()
          for (const se of subEntries) {
            if (se.isFile() && validExtRegex.test(se.name) && !se.name.includes('.sync-conflict-')) {
              const cleanTitle = cleanRomOrSaveTitle(se.name)
              if (!subGrouped.has(cleanTitle)) subGrouped.set(cleanTitle, [])
              subGrouped.get(cleanTitle)!.push(se.name)
            }
          }
          for (const [cleanTitle, fileList] of subGrouped.entries()) {
            const ignores = computeFileGroupIgnoresInFolder(subDir, fileList)
            pushUnique({
              name: `${cleanTitle} (${emulatorName} • ${e.name})`,
              searchTitle: cleanTitle,
              steamId: null,
              localPath: subDir,
              ignoredPaths: ignores,
              source,
              emulatorName,
              systemName: e.name,
            })
          }
        }
      }

      for (const [cleanTitle, fileList] of grouped.entries()) {
        const ignores = computeFileGroupIgnoresInFolder(dirPath, fileList)
        pushUnique({
          name: `${cleanTitle} (${emulatorName})`,
          searchTitle: cleanTitle,
          steamId: null,
          localPath: dirPath,
          ignoredPaths: ignores,
          source,
          emulatorName,
          systemName,
        })
      }
    } catch {
      // ignore
    }
  }

  for (const ra of retroArchDirs) {
    scanFlatEmulatorSaveDir(
      ra.dir,
      ra.kind === 'State' ? 'RetroArch States' : 'RetroArch',
      'RetroArch',
      'emuvault',
      /\.(srm|sav|sra|gci|bin|dsv|mcr|mcd|state\d*|state\.auto)$/i
    )
  }

  // ==========================================================================
  // 9. ESCANEAR mGBA, melonDS, Snes9x, DuckStation, PCSX2, PPSSPP, RPCS3, shadPS4
  // ==========================================================================
  // mGBA (EmuVault)
  const mgbaDirs = [
    path.join(ctx.appData, 'mGBA'),
    path.join(ctx.xdgConfig, 'mgba'),
    ...Array.from(savesRoots).map((r) => path.join(r, 'mgba')),
  ]
  for (const d of mgbaDirs) {
    scanFlatEmulatorSaveDir(d, 'mGBA', 'Game Boy Advance', 'emuvault', /\.(sav|srm|ss\d+)$/i)
  }

  // melonDS (EmuVault & EmuAtlas)
  const melonDirs = [
    path.join(ctx.appData, 'melonDS'),
    path.join(ctx.xdgConfig, 'melonDS'),
    ...Array.from(savesRoots).map((r) => path.join(r, 'melonds', 'saves')),
  ]
  for (const d of melonDirs) {
    scanFlatEmulatorSaveDir(d, 'melonDS', 'Nintendo DS', 'emuvault', /\.(sav|dsv|ml\d+)$/i)
  }

  // Snes9x (EmuVault)
  const snes9xDirs = [
    path.join(ctx.appData, 'Snes9x'),
    path.join(ctx.home, '.snes9x'),
    ...Array.from(savesRoots).map((r) => path.join(r, 'snes9x')),
  ]
  for (const d of snes9xDirs) {
    scanFlatEmulatorSaveDir(d, 'Snes9x', 'SNES', 'emuvault', /\.(srm|sav|00\d)$/i)
  }

  // DuckStation (EmuVault & EmuAtlas)
  const duckDirs = [
    path.join(ctx.appData, 'DuckStation', 'memcards'),
    path.join(ctx.xdgData, 'duckstation', 'memcards'),
    ...ctx.docCandidates.map((d) => path.join(d, 'DuckStation', 'memcards')),
    ...Array.from(savesRoots).map((r) => path.join(r, 'duckstation', 'saves')),
  ]
  for (const d of duckDirs) {
    scanFlatEmulatorSaveDir(d, 'DuckStation', 'PlayStation 1', 'emuvault', /\.(mcd|mcr)$/i)
  }

  // PCSX2 (EmuVault & EmuAtlas)
  const pcsx2Dirs = [
    path.join(ctx.appData, 'PCSX2', 'memcards'),
    path.join(ctx.xdgConfig, 'PCSX2', 'memcards'),
    ...ctx.docCandidates.map((d) => path.join(d, 'PCSX2', 'memcards')),
    ...Array.from(savesRoots).map((r) => path.join(r, 'pcsx2', 'saves')),
  ]
  for (const d of pcsx2Dirs) {
    if (!fs.existsSync(d)) continue
    try {
      const ps2Cards = fs.readdirSync(d).filter((f) => /\.ps2$/i.test(f))
      if (ps2Cards.length > 0) {
        // Si el usuario tiene ROMs de PS2 en roms/ps2, usar el primer juego representativo para la carátula o "PlayStation 2"
        let coverSearch = 'PlayStation 2'
        for (const rRoot of romsRoots) {
          const ps2RomDir = path.join(rRoot, 'ps2')
          if (fs.existsSync(ps2RomDir)) {
            const roms = fs
              .readdirSync(ps2RomDir)
              .filter((f) => /\.(iso|chd|bin|gz)$/i.test(f))
            if (roms.length > 0) {
              coverSearch = cleanRomOrSaveTitle(roms[0])
              break
            }
          }
        }
        const ignores = computeFileGroupIgnoresInFolder(d, ps2Cards)
        pushUnique({
          name: `Memory Cards PS2 (PCSX2)`,
          searchTitle: coverSearch,
          steamId: null,
          localPath: d,
          ignoredPaths: ignores,
          source: 'emuvault',
          emulatorName: 'PCSX2',
          systemName: 'PlayStation 2',
        })
      }
    } catch {
      // ignore
    }
  }

  // PPSSPP (EmuVault & EmuAtlas)
  const ppssppDirs = [
    path.join(ctx.appData, 'PPSSPP', 'PSP', 'SAVEDATA'),
    path.join(ctx.xdgConfig, 'ppsspp', 'PSP', 'SAVEDATA'),
    ...ctx.docCandidates.map((d) => path.join(d, 'PPSSPP', 'PSP', 'SAVEDATA')),
    ...Array.from(savesRoots).map((r) => path.join(r, 'ppsspp', 'saves', 'PSP', 'SAVEDATA')),
    ...Array.from(savesRoots).map((r) => path.join(r, 'ppsspp', 'saves')),
  ]
  for (const d of ppssppDirs) {
    if (!fs.existsSync(d)) continue
    try {
      const subDirs = fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory())
      for (const sd of subDirs) {
        if (sd.name === 'PSP' || sd.name === 'SAVEDATA') continue
        const fullSd = path.join(d, sd.name)
        if (!hasAnyRealFile(fullSd)) continue
        const sfoTitle = parseParamSfoTitle(path.join(fullSd, 'PARAM.SFO'))
        const cleanTitle = sfoTitle || sd.name
        pushUnique({
          name: `${cleanTitle} (PPSSPP)`,
          searchTitle: cleanTitle,
          steamId: null,
          localPath: fullSd,
          ignoredPaths: [],
          source: 'emuvault',
          emulatorName: 'PPSSPP',
          systemName: 'PSP',
        })
      }
    } catch {
      // ignore
    }
  }

  // RPCS3 (PlayStation 3 - EmuAtlas)
  const rpcs3Dirs = [
    path.join(ctx.appData, 'rpcs3', 'dev_hdd0', 'home', '00000001', 'savedata'),
    path.join(ctx.xdgConfig, 'rpcs3', 'dev_hdd0', 'home', '00000001', 'savedata'),
    ...Array.from(savesRoots).map((r) => path.join(r, 'rpcs3', 'saves')),
    ...Array.from(emulationRoots).map((r) =>
      path.join(r, 'storage', 'rpcs3', 'dev_hdd0', 'home', '00000001', 'savedata')
    ),
  ]
  for (const d of rpcs3Dirs) {
    if (!fs.existsSync(d)) continue
    try {
      const subDirs = fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory())
      for (const sd of subDirs) {
        const fullSd = path.join(d, sd.name)
        if (!hasAnyRealFile(fullSd)) continue
        const sfoTitle = parseParamSfoTitle(path.join(fullSd, 'PARAM.SFO'))
        const cleanTitle = sfoTitle || sd.name
        pushUnique({
          name: `${cleanTitle} (RPCS3)`,
          searchTitle: cleanTitle,
          steamId: null,
          localPath: fullSd,
          ignoredPaths: [],
          source: 'emuatlas',
          emulatorName: 'RPCS3',
          systemName: 'PlayStation 3',
        })
      }
    } catch {
      // ignore
    }
  }

  // EmuVault GameScanner: Buscar archivos de guardado (.sav, .srm, .dsv, .sra) junto a las ROMs en roms/<system>
  const emuVaultSystems: Record<string, string> = {
    nes: 'NES',
    snes: 'SNES',
    gb: 'Game Boy',
    gbc: 'Game Boy Color',
    gba: 'Game Boy Advance',
    nds: 'Nintendo DS',
    genesis: 'Sega Genesis',
    sms: 'Master System',
    gg: 'Game Gear',
    psx: 'PlayStation 1',
    n64: 'Nintendo 64',
    arcade: 'Arcade',
  }
  for (const rRoot of romsRoots) {
    for (const [sysKey, sysLabel] of Object.entries(emuVaultSystems)) {
      const sysDir = path.join(rRoot, sysKey)
      if (!fs.existsSync(sysDir)) continue
      scanFlatEmulatorSaveDir(
        sysDir,
        sysLabel,
        sysLabel,
        'emuvault',
        /\.(sav|srm|dsv|sra|eep|fla|mcr|mcd)$/i
      )
    }
  }

  // Recompilaciones y Ports a PC (BanjoRecompiled, Zelda64Recompiled, Ship of Harkinian, UnleashedRecomp, OpenGOAL, etc.)
  const pcRecompProfiles: Array<{
    name: string
    searchTitle: string
    candidates: string[]
  }> = [
    {
      name: 'Banjo-Kazooie (Banjo: Recompiled)',
      searchTitle: 'Banjo-Kazooie',
      candidates: [
        path.join(ctx.localAppData, 'BanjoRecompiled', 'saves'),
        path.join(ctx.localAppData, 'BanjoRecompiled'),
        path.join(ctx.appData, 'BanjoRecompiled'),
      ],
    },
    {
      name: "Majora's Mask (Zelda 64: Recompiled)",
      searchTitle: "The Legend of Zelda: Majora's Mask",
      candidates: [
        path.join(ctx.localAppData, 'Zelda64Recompiled', 'saves'),
        path.join(ctx.localAppData, 'Zelda64Recompiled'),
        path.join(ctx.appData, 'Zelda64Recompiled'),
      ],
    },
    {
      name: 'Ocarina of Time (Ship of Harkinian)',
      searchTitle: 'The Legend of Zelda: Ocarina of Time',
      candidates: [
        path.join(ctx.appData, 'soh', 'Save'),
        path.join(ctx.localAppData, 'soh', 'Save'),
        path.join(ctx.appData, 'Ship of Harkinian', 'Save'),
      ],
    },
    {
      name: "Majora's Mask (2Ship2Harkinian)",
      searchTitle: "The Legend of Zelda: Majora's Mask",
      candidates: [
        path.join(ctx.appData, '2ship', 'Save'),
        path.join(ctx.localAppData, '2ship', 'Save'),
        path.join(ctx.appData, '2Ship2Harkinian', 'Save'),
      ],
    },
    {
      name: 'Sonic Unleashed (UnleashedRecomp)',
      searchTitle: 'Sonic Unleashed',
      candidates: [
        path.join(ctx.appData, 'UnleashedRecomp', 'save'),
        path.join(ctx.localAppData, 'UnleashedRecomp', 'save'),
        path.join(ctx.appData, 'UnleashedRecomp'),
      ],
    },
    {
      name: 'Star Fox 64 (Starship)',
      searchTitle: 'Star Fox 64',
      candidates: [
        path.join(ctx.localAppData, 'Starship', 'saves'),
        path.join(ctx.appData, 'Starship', 'saves'),
      ],
    },
    {
      name: 'Mario Kart 64 (SpaghettiKart)',
      searchTitle: 'Mario Kart 64',
      candidates: [
        path.join(ctx.localAppData, 'SpaghettiKart'),
        path.join(ctx.appData, 'SpaghettiKart'),
      ],
    },
    {
      name: 'Super Mario 64 PC (sm64ex / Render96ex)',
      searchTitle: 'Super Mario 64',
      candidates: [
        path.join(ctx.appData, 'sm64ex'),
        path.join(ctx.appData, 'sm64pc'),
        path.join(ctx.appData, 'Render96ex'),
      ],
    },
    {
      name: 'Dinosaur Planet: Recompiled',
      searchTitle: 'Dinosaur Planet',
      candidates: [
        path.join(ctx.localAppData, 'DinoPlanetRecompiled', 'saves'),
        path.join(ctx.localAppData, 'DinoPlanetRecompiled'),
      ],
    },
    {
      name: 'Goemon 64: Recompiled',
      searchTitle: 'Mystical Ninja Starring Goemon',
      candidates: [
        path.join(ctx.localAppData, 'Goemon64Recomp', 'saves'),
        path.join(ctx.localAppData, 'Goemon64Recomp'),
      ],
    },
    {
      name: 'Perfect Dark (PC Port)',
      searchTitle: 'Perfect Dark',
      candidates: [
        path.join(ctx.localAppData, 'perfectdark'),
        path.join(ctx.appData, 'perfectdark'),
      ],
    },
    {
      name: 'Jak and Daxter (OpenGOAL)',
      searchTitle: 'Jak and Daxter: The Precursor Legacy',
      candidates: [
        path.join(ctx.appData, 'OpenGOAL', 'jak1', 'saves'),
        path.join(ctx.appData, 'OpenGOAL', 'jak2', 'saves'),
        path.join(ctx.xdgConfig, 'OpenGOAL', 'jak1', 'saves'),
      ],
    },
  ]

  for (const prof of pcRecompProfiles) {
    const foundDir = prof.candidates.find((c) => fs.existsSync(c))
    if (foundDir) {
      pushUnique({
        name: prof.name,
        searchTitle: prof.searchTitle,
        steamId: null,
        localPath: foundDir,
        ignoredPaths: [],
        source: 'emuatlas',
        emulatorName: 'Ports y Recompilaciones PC',
        systemName: 'Port / Recomp PC',
      })
    }
  }

  return results
}

interface LinuxWinePrefixContext {
  prefixRoot: string
  driveC: string
  userDirs: string[]
  programData: string
  winPublic: string
  winDir: string
  isShared: boolean
}

interface LinuxInstalledGame {
  key: string
  name: string
  steamId: number | null
  gogId: string | null
  storeGameId: string | null
  installPath: string | null
  prefix: LinuxWinePrefixContext | null
  storeLabel: string
  isLinuxNative: boolean
  isSteam: boolean
}

function safeRealpath(targetPath: string): string {
  try {
    return fs.realpathSync(targetPath)
  } catch {
    return path.resolve(targetPath)
  }
}

function readJsonFileSafe<T = unknown>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T
  } catch {
    return null
  }
}

function resolveWinePrefixContext(
  prefixDir: string,
  osUserName: string,
  isShared = false
): LinuxWinePrefixContext | null {
  if (!prefixDir || !fs.existsSync(prefixDir)) return null
  let driveC = path.join(prefixDir, 'drive_c')
  if (!fs.existsSync(driveC)) {
    const pfxDriveC = path.join(prefixDir, 'pfx', 'drive_c')
    if (fs.existsSync(pfxDriveC)) {
      driveC = pfxDriveC
    } else {
      return null
    }
  }
  const realDriveC = safeRealpath(driveC)
  const usersRoot = path.join(realDriveC, 'users')
  const userDirs: string[] = []
  const seenUsers = new Set<string>()
  const addUserDir = (u: string) => {
    if (!fs.existsSync(u)) return
    const real = safeRealpath(u)
    if (!seenUsers.has(real)) {
      seenUsers.add(real)
      userDirs.push(real)
    }
  }

  addUserDir(path.join(usersRoot, 'steamuser'))
  if (osUserName) addUserDir(path.join(usersRoot, osUserName))
  try {
    if (fs.existsSync(usersRoot)) {
      for (const e of fs.readdirSync(usersRoot, { withFileTypes: true })) {
        const low = e.name.toLowerCase()
        if (low === 'public' || low === 'default' || low.startsWith('.')) continue
        const full = path.join(usersRoot, e.name)
        try {
          if (fs.statSync(full).isDirectory()) addUserDir(full)
        } catch {
          // ignore broken symlink
        }
      }
    }
  } catch {
    // ignore
  }

  return {
    prefixRoot: safeRealpath(prefixDir),
    driveC: realDriveC,
    userDirs,
    programData: path.join(realDriveC, 'ProgramData'),
    winPublic: path.join(usersRoot, 'Public'),
    winDir: path.join(realDriveC, 'windows'),
    isShared,
  }
}

function discoverSteamRoots(home: string): string[] {
  const candidates: string[] =
    process.platform === 'linux'
      ? [
          path.join(home, '.local', 'share', 'Steam'),
          path.join(home, '.steam', 'steam'),
          path.join(home, '.steam', 'root'),
          path.join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'),
        ]
      : [
          'C:\\Program Files (x86)\\Steam',
          'C:\\Program Files\\Steam',
          'D:\\Steam',
          'D:\\SteamLibrary',
          'E:\\SteamLibrary',
          'F:\\SteamLibrary',
        ]

  if (process.platform === 'linux') {
    const launcherCfgPaths = [
      path.join(home, '.local', 'share', 'heronite', 'config.json'),
      path.join(home, '.config', 'heronite', 'config.json'),
      path.join(home, '.config', 'heroic', 'config.json'),
      path.join(home, '.var', 'app', 'com.heroicgameslauncher.hgl', 'config', 'heroic', 'config.json'),
    ]
    for (const cfgPath of launcherCfgPaths) {
      const cfg = readJsonFileSafe<{ defaultSettings?: { defaultSteamPath?: string } }>(cfgPath)
      const sp = cfg?.defaultSettings?.defaultSteamPath
      if (sp && typeof sp === 'string') candidates.push(sp)
    }

    const mediaRoot = '/run/media'
    if (fs.existsSync(mediaRoot)) {
      try {
        for (const entry of fs.readdirSync(mediaRoot, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue
          const p1 = path.join(mediaRoot, entry.name)
          candidates.push(p1, path.join(p1, 'SteamLibrary'))
          try {
            for (const sub of fs.readdirSync(p1, { withFileTypes: true })) {
              if (!sub.isDirectory()) continue
              const p2 = path.join(p1, sub.name)
              candidates.push(p2, path.join(p2, 'SteamLibrary'))
            }
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
    }
  }

  const roots: string[] = []
  const seen = new Set<string>()
  const addRoot = (dir: string) => {
    if (!dir || !fs.existsSync(dir)) return
    const steamapps = path.join(dir, 'steamapps')
    if (!fs.existsSync(steamapps)) return
    const real = safeRealpath(dir)
    const key = process.platform === 'win32' ? real.toLowerCase() : real
    if (!seen.has(key)) {
      seen.add(key)
      roots.push(real)
    }
  }

  for (const c of candidates) addRoot(c)

  for (const sr of [...roots]) {
    const vdf = path.join(sr, 'steamapps', 'libraryfolders.vdf')
    if (fs.existsSync(vdf)) {
      try {
        const content = fs.readFileSync(vdf, 'utf-8')
        const matches = content.matchAll(/"path"\s+"([^"]+)"/g)
        for (const m of matches) {
          const libPath = m[1].replace(/\\\\/g, '\\').trim()
          addRoot(libPath)
        }
      } catch {
        // ignore
      }
    }
  }

  return roots
}

const STEAM_TOOL_NAME_REGEX =
  /^(proton\b|steam linux runtime|steamworks common redistributables|steamvr\b|lossless scaling\b|wallpaper engine\b|steam controller)/i

function discoverInstalledSteamGamesLinux(
  steamRoots: string[],
  osUserName: string
): LinuxInstalledGame[] {
  const results: LinuxInstalledGame[] = []
  const seenAppIds = new Set<number>()

  for (const sr of steamRoots) {
    const steamapps = path.join(sr, 'steamapps')
    if (!fs.existsSync(steamapps)) continue
    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(steamapps, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.startsWith('appmanifest_') || !entry.name.endsWith('.acf')) {
        continue
      }
      try {
        const text = fs.readFileSync(path.join(steamapps, entry.name), 'utf-8')
        const appidM = text.match(/"appid"\s+"(\d+)"/)
        const nameM = text.match(/"name"\s+"([^"]+)"/)
        const installDirM = text.match(/"installdir"\s+"([^"]+)"/)
        if (!appidM || !nameM) continue
        const appid = Number(appidM[1])
        const name = nameM[1].trim()
        if (!appid || !name || seenAppIds.has(appid)) continue
        if (STEAM_TOOL_NAME_REGEX.test(name)) continue
        seenAppIds.add(appid)

        const installPathCandidate = installDirM
          ? path.join(steamapps, 'common', installDirM[1].trim())
          : null
        const installPath =
          installPathCandidate && fs.existsSync(installPathCandidate) ? installPathCandidate : null

        let prefix: LinuxWinePrefixContext | null = null
        for (const lib of [sr, ...steamRoots]) {
          const compatDir = path.join(lib, 'steamapps', 'compatdata', String(appid))
          const ctx = resolveWinePrefixContext(compatDir, osUserName, false)
          if (ctx) {
            prefix = ctx
            break
          }
        }

        results.push({
          key: `steam:${appid}`,
          name,
          steamId: appid,
          gogId: null,
          storeGameId: String(appid),
          installPath,
          prefix,
          storeLabel: prefix ? 'Steam / Proton' : 'Steam / Linux',
          isLinuxNative: !prefix,
          isSteam: true,
        })
      } catch {
        // ignore broken acf
      }
    }
  }

  return results
}

function discoverHeroniteAndHeroicGamesLinux(
  home: string,
  osUserName: string
): {
  games: LinuxInstalledGame[]
  extraPrefixes: Array<{ label: string; prefix: LinuxWinePrefixContext }>
} {
  const launcherRoots: Array<{ label: string; dir: string }> = [
    { label: 'Heronite', dir: path.join(home, '.local', 'share', 'heronite') },
    { label: 'Heronite', dir: path.join(home, '.config', 'heronite') },
    {
      label: 'Heronite',
      dir: path.join(home, '.var', 'app', 'app.heronite.Heronite', 'data', 'heronite'),
    },
    {
      label: 'Heronite',
      dir: path.join(home, '.var', 'app', 'app.heronite.Heronite', 'config', 'heronite'),
    },
    { label: 'Heroic', dir: path.join(home, '.config', 'heroic') },
    {
      label: 'Heroic',
      dir: path.join(home, '.var', 'app', 'com.heroicgameslauncher.hgl', 'config', 'heroic'),
    },
  ].filter((r) => fs.existsSync(r.dir))

  const games: LinuxInstalledGame[] = []
  const seenKeys = new Set<string>()
  const extraPrefixes: Array<{ label: string; prefix: LinuxWinePrefixContext }> = []
  const seenExtraPrefixes = new Set<string>()

  const isSharedPrefixName = (dirPath: string) => {
    const base = path.basename(dirPath).toLowerCase()
    return /^(shared|default|ubisoft|ea\s*app|battle\.?net|epic|gog|amazon|heroic|heronite)/.test(base)
  }

  for (const launcher of launcherRoots) {
    const cfg = readJsonFileSafe<{
      defaultSettings?: {
        defaultWinePrefix?: string
        defaultWinePrefixDir?: string
        winePrefix?: string
        defaultInstallPath?: string
      }
    }>(path.join(launcher.dir, 'config.json'))

    const defaultPrefixBase =
      cfg?.defaultSettings?.defaultWinePrefixDir ||
      cfg?.defaultSettings?.defaultWinePrefix ||
      path.join(home, 'Games', launcher.label, 'Prefixes')
    const sharedWinePrefix = cfg?.defaultSettings?.winePrefix || ''

    // Leer GamesConfig/<appName>.json -> winePrefix
    const gamePrefixMap = new Map<string, string>()
    const gamesConfigDir = path.join(launcher.dir, 'GamesConfig')
    if (fs.existsSync(gamesConfigDir)) {
      try {
        for (const e of fs.readdirSync(gamesConfigDir, { withFileTypes: true })) {
          if (!e.isFile() || !e.name.endsWith('.json')) continue
          const appName = e.name.slice(0, -5)
          const parsed = readJsonFileSafe<Record<string, { winePrefix?: string }>>(
            path.join(gamesConfigDir, e.name)
          )
          const wp = parsed?.[appName]?.winePrefix
          if (wp && typeof wp === 'string') {
            gamePrefixMap.set(appName, wp)
          }
        }
      } catch {
        // ignore
      }
    }

    // Leer local_library/library.json de Heronite para enriquecer source/storeGameId/steamAppId
    const localLibMap = new Map<
      string,
      { title?: string; source?: string; runner?: string; storeGameId?: string; steamAppId?: string }
    >()
    const localLib = readJsonFileSafe<{
      games?: Record<
        string,
        {
          appName?: string
          title?: string
          source?: string
          runner?: string
          storeGameId?: string
          steamAppId?: string
        }
      >
    }>(path.join(launcher.dir, 'local_library', 'library.json'))
    if (localLib?.games && typeof localLib.games === 'object') {
      for (const item of Object.values(localLib.games)) {
        if (item?.appName) localLibMap.set(item.appName, item)
      }
    }

    // Indexar subdirectorios reales dentro de defaultPrefixBase para match insensible a mayúsculas
    const prefixDirLookup = new Map<string, string>()
    if (defaultPrefixBase && fs.existsSync(defaultPrefixBase)) {
      try {
        for (const e of fs.readdirSync(defaultPrefixBase, { withFileTypes: true })) {
          if (!e.isDirectory()) continue
          const full = path.join(defaultPrefixBase, e.name)
          prefixDirLookup.set(e.name.toLowerCase(), full)
          prefixDirLookup.set(normalizeGameMatchKey(e.name), full)
        }
      } catch {
        // ignore
      }
    }

    const resolveGamePrefix = (
      appName: string,
      title: string,
      folderName?: string | null
    ): LinuxWinePrefixContext | null => {
      const candidates: Array<{ dir: string; shared: boolean }> = []
      const explicit = gamePrefixMap.get(appName)
      if (explicit) {
        candidates.push({ dir: explicit, shared: isSharedPrefixName(explicit) })
      }
      for (const key of [
        title.toLowerCase(),
        normalizeGameMatchKey(title),
        (folderName || '').toLowerCase(),
        normalizeGameMatchKey(folderName || ''),
        appName.toLowerCase(),
      ]) {
        if (!key) continue
        const found = prefixDirLookup.get(key)
        if (found) candidates.push({ dir: found, shared: isSharedPrefixName(found) })
      }
      if (sharedWinePrefix) {
        candidates.push({ dir: sharedWinePrefix, shared: true })
      }

      for (const c of candidates) {
        const ctx = resolveWinePrefixContext(c.dir, osUserName, c.shared)
        if (ctx) return ctx
      }
      return null
    }

    const pushGame = (item: LinuxInstalledGame) => {
      if (seenKeys.has(item.key)) return
      seenKeys.add(item.key)
      games.push(item)
    }

    // 1. Epic Games (Legendary)
    const epicInstalledPaths = [
      path.join(launcher.dir, 'legendaryConfig', 'legendary', 'installed.json'),
      path.join(home, '.config', 'legendary', 'installed.json'),
    ]
    for (const p of epicInstalledPaths) {
      const installed = readJsonFileSafe<
        Record<
          string,
          { app_name?: string; title?: string; install_path?: string; platform?: string }
        >
      >(p)
      if (!installed || typeof installed !== 'object') continue
      for (const [appKey, info] of Object.entries(installed)) {
        if (!info || typeof info !== 'object') continue
        const appName = info.app_name || appKey
        const title = info.title || localLibMap.get(appName)?.title || appName
        const installPath =
          info.install_path && fs.existsSync(info.install_path) ? info.install_path : null
        const isLinuxNative = (info.platform || '').toLowerCase() === 'linux'
        const prefix = isLinuxNative ? null : resolveGamePrefix(appName, title)
        pushGame({
          key: `${launcher.label.toLowerCase()}:epic:${appName}`,
          name: title,
          steamId: null,
          gogId: null,
          storeGameId: appName,
          installPath,
          prefix,
          storeLabel: `${launcher.label} • Epic`,
          isLinuxNative,
          isSteam: false,
        })
      }
    }

    const legendaryCache = readJsonFileSafe<{
      library?: Array<{
        app_name?: string
        title?: string
        is_installed?: boolean
        folder_name?: string
        install?: { install_path?: string; platform?: string }
      }>
    }>(path.join(launcher.dir, 'store_cache', 'legendary_library.json'))
    for (const g of legendaryCache?.library || []) {
      if (!g?.app_name || !g.is_installed) continue
      const title = g.title || g.app_name
      const installPath =
        g.install?.install_path && fs.existsSync(g.install.install_path)
          ? g.install.install_path
          : null
      const isLinuxNative = (g.install?.platform || '').toLowerCase() === 'linux'
      const prefix = isLinuxNative ? null : resolveGamePrefix(g.app_name, title, g.folder_name)
      pushGame({
        key: `${launcher.label.toLowerCase()}:epic:${g.app_name}`,
        name: title,
        steamId: null,
        gogId: null,
        storeGameId: g.app_name,
        installPath,
        prefix,
        storeLabel: `${launcher.label} • Epic`,
        isLinuxNative,
        isSteam: false,
      })
    }

    // 2. GOG
    const gogCache = readJsonFileSafe<{
      games?: Array<{
        app_name?: string
        title?: string
        is_installed?: boolean
        folder_name?: string
        install?: { install_path?: string; platform?: string }
      }>
    }>(path.join(launcher.dir, 'store_cache', 'gog_library.json'))
    const gogTitleById = new Map<string, { title: string; folder_name?: string }>()
    for (const g of gogCache?.games || []) {
      if (g?.app_name && g.title) {
        gogTitleById.set(String(g.app_name), { title: g.title, folder_name: g.folder_name })
      }
    }

    const gogInstalled = readJsonFileSafe<{
      installed?: Array<{
        appName?: string
        app_name?: string
        install_path?: string
        platform?: string
      }>
    }>(path.join(launcher.dir, 'gog_store', 'installed.json'))
    for (const g of gogInstalled?.installed || []) {
      const appName = String(g?.appName || g?.app_name || '')
      if (!appName) continue
      const meta = gogTitleById.get(appName)
      const title = meta?.title || localLibMap.get(appName)?.title || appName
      const installPath =
        g.install_path && fs.existsSync(g.install_path) ? g.install_path : null
      const isLinuxNative = (g.platform || '').toLowerCase() === 'linux'
      const prefix = isLinuxNative ? null : resolveGamePrefix(appName, title, meta?.folder_name)
      pushGame({
        key: `${launcher.label.toLowerCase()}:gog:${appName}`,
        name: title,
        steamId: null,
        gogId: appName,
        storeGameId: appName,
        installPath,
        prefix,
        storeLabel: `${launcher.label} • GOG`,
        isLinuxNative,
        isSteam: false,
      })
    }

    for (const g of gogCache?.games || []) {
      if (!g?.app_name || !g.is_installed) continue
      const appName = String(g.app_name)
      const title = g.title || appName
      const installPath =
        g.install?.install_path && fs.existsSync(g.install.install_path)
          ? g.install.install_path
          : null
      const isLinuxNative = (g.install?.platform || '').toLowerCase() === 'linux'
      const prefix = isLinuxNative ? null : resolveGamePrefix(appName, title, g.folder_name)
      pushGame({
        key: `${launcher.label.toLowerCase()}:gog:${appName}`,
        name: title,
        steamId: null,
        gogId: appName,
        storeGameId: appName,
        installPath,
        prefix,
        storeLabel: `${launcher.label} • GOG`,
        isLinuxNative,
        isSteam: false,
      })
    }

    // 3. Amazon Games (Nile)
    const nileCache = readJsonFileSafe<{
      library?: Array<{
        app_name?: string
        title?: string
        is_installed?: boolean
        folder_name?: string
        install?: { install_path?: string; platform?: string }
      }>
    }>(path.join(launcher.dir, 'store_cache', 'nile_library.json'))
    const nileTitleById = new Map<string, { title: string; folder_name?: string }>()
    for (const g of nileCache?.library || []) {
      if (g?.app_name && g.title) {
        nileTitleById.set(String(g.app_name), { title: g.title, folder_name: g.folder_name })
      }
    }

    const nileInstalledPaths = [
      path.join(launcher.dir, 'nile_config', 'nile', 'installed.json'),
      path.join(home, '.config', 'nile', 'installed.json'),
    ]
    for (const p of nileInstalledPaths) {
      const raw = readJsonFileSafe<
        | Array<{ id?: string; app_name?: string; path?: string; install_path?: string }>
        | Record<string, { id?: string; path?: string; install_path?: string }>
      >(p)
      if (!raw) continue
      const list = Array.isArray(raw)
        ? raw
        : Object.entries(raw).map(([k, v]) => ({ id: k, ...(v || {}) }))
      for (const g of list) {
        const appName = String(g?.id || (g as { app_name?: string })?.app_name || '')
        if (!appName) continue
        const meta = nileTitleById.get(appName)
        const title = meta?.title || localLibMap.get(appName)?.title || appName
        const rawPath = g.path || g.install_path
        const installPath = rawPath && fs.existsSync(rawPath) ? rawPath : null
        const prefix = resolveGamePrefix(appName, title, meta?.folder_name)
        pushGame({
          key: `${launcher.label.toLowerCase()}:amazon:${appName}`,
          name: title,
          steamId: null,
          gogId: null,
          storeGameId: appName,
          installPath,
          prefix,
          storeLabel: `${launcher.label} • Amazon`,
          isLinuxNative: false,
          isSteam: false,
        })
      }
    }

    for (const g of nileCache?.library || []) {
      if (!g?.app_name || !g.is_installed) continue
      const appName = String(g.app_name)
      const title = g.title || appName
      const installPath =
        g.install?.install_path && fs.existsSync(g.install.install_path)
          ? g.install.install_path
          : null
      const prefix = resolveGamePrefix(appName, title, g.folder_name)
      pushGame({
        key: `${launcher.label.toLowerCase()}:amazon:${appName}`,
        name: title,
        steamId: null,
        gogId: null,
        storeGameId: appName,
        installPath,
        prefix,
        storeLabel: `${launcher.label} • Amazon`,
        isLinuxNative: false,
        isSteam: false,
      })
    }

    // 4. Sideload / Ubisoft / EA / Manual apps (excluyendo steam_* que ya escanea Steam)
    const sideload = readJsonFileSafe<{
      games?: Array<{
        app_name?: string
        title?: string
        is_installed?: boolean
        is_linux_native?: boolean
        folder_name?: string | null
        install?: { executable?: string; platform?: string; install_path?: string }
      }>
      apps?: Array<{
        app_name?: string
        title?: string
        is_installed?: boolean
        is_linux_native?: boolean
        folder_name?: string | null
        install?: { executable?: string; platform?: string; install_path?: string }
      }>
    }>(path.join(launcher.dir, 'sideload_apps', 'library.json'))
    const sideloadList = [...(sideload?.games || []), ...(sideload?.apps || [])]
    for (const g of sideloadList) {
      if (!g?.app_name || g.app_name.startsWith('steam_')) continue
      if (g.is_installed === false) continue
      const libInfo = localLibMap.get(g.app_name)
      const title = g.title || libInfo?.title || g.app_name
      const rawPlatform = (g.install?.platform || '').toLowerCase()
      const isLinuxNative =
        Boolean(g.is_linux_native) || (rawPlatform === 'linux' && !gamePrefixMap.has(g.app_name))
      const installPathCandidate =
        g.install?.install_path ||
        g.folder_name ||
        (g.install?.executable ? path.dirname(g.install.executable) : null)
      const installPath =
        installPathCandidate && fs.existsSync(installPathCandidate) ? installPathCandidate : null
      const prefix = isLinuxNative ? null : resolveGamePrefix(g.app_name, title, g.folder_name)
      const source = (libInfo?.source || '').toLowerCase()
      let storeLabel = launcher.label
      if (source === 'epic') storeLabel = `${launcher.label} • Epic`
      else if (source === 'gog') storeLabel = `${launcher.label} • GOG`
      else if (source === 'amazon') storeLabel = `${launcher.label} • Amazon`
      else if (source === 'ubisoft') storeLabel = `${launcher.label} • Ubisoft`
      else if (source === 'ea') storeLabel = `${launcher.label} • EA`
      else if (source === 'recomp') storeLabel = `${launcher.label} • Recomp`

      pushGame({
        key: `${launcher.label.toLowerCase()}:sideload:${g.app_name}`,
        name: title,
        steamId: libInfo?.steamAppId ? Number(libInfo.steamAppId) || null : null,
        gogId: null,
        storeGameId: libInfo?.storeGameId || g.app_name,
        installPath,
        prefix,
        storeLabel,
        isLinuxNative,
        isSteam: false,
      })
    }

    // 5. Prefijos standalone / compartidos en defaultPrefixBase (ej. shared, Ubisoft Connect, etc.)
    const prefixCandidatesToRegister: string[] = []
    if (sharedWinePrefix && fs.existsSync(sharedWinePrefix)) {
      prefixCandidatesToRegister.push(sharedWinePrefix)
    }
    if (defaultPrefixBase && fs.existsSync(defaultPrefixBase)) {
      try {
        for (const e of fs.readdirSync(defaultPrefixBase, { withFileTypes: true })) {
          if (e.isDirectory()) {
            prefixCandidatesToRegister.push(path.join(defaultPrefixBase, e.name))
          }
        }
      } catch {
        // ignore
      }
    }
    for (const pdir of prefixCandidatesToRegister) {
      const ctx = resolveWinePrefixContext(pdir, osUserName, isSharedPrefixName(pdir))
      if (!ctx) continue
      if (seenExtraPrefixes.has(ctx.driveC)) continue
      seenExtraPrefixes.add(ctx.driveC)
      const baseLower = path.basename(pdir).toLowerCase()
      const label = baseLower.includes('ubisoft')
        ? `${launcher.label} • Ubisoft`
        : baseLower.includes('ea')
          ? `${launcher.label} • EA`
          : launcher.label
      extraPrefixes.push({ label, prefix: ctx })
    }
  }

  // Si varios juegos apuntan al mismo prefijo, marcarlo como compartido
  const prefixUsageCount = new Map<string, number>()
  for (const g of games) {
    if (g.prefix) {
      prefixUsageCount.set(g.prefix.driveC, (prefixUsageCount.get(g.prefix.driveC) || 0) + 1)
    }
  }
  for (const g of games) {
    if (g.prefix && (prefixUsageCount.get(g.prefix.driveC) || 0) > 1) {
      g.prefix.isShared = true
    }
  }

  return { games, extraPrefixes }
}

const WINE_PREFIX_IGNORE_DIRS = new Set([
  'microsoft',
  'steam',
  'valve',
  'vulkan',
  'nvidia',
  'amd',
  'temp',
  'cache',
  'packages',
  'windows',
  'crashdumps',
  'intel',
  'google',
  'pip',
  'wine',
  'openxr',
  'khronos',
  'directx',
  'd3dscache',
  'mesa',
  'mesa_shader_cache',
  'fontconfig',
  'dxvk',
  'vkd3d',
  'my games',
  'public',
  'templates',
  'package cache',
  'unrealengine',
  'crashreportclient',
  'epic',
  'epic games',
  'ubisoft',
  'ubisoft game launcher',
  'downloads',
  'music',
  'pictures',
  'videos',
  'desktop',
  'favorites',
  'contacts',
  'links',
  'searches',
  'appdata',
  'local settings',
  'application data',
  'my documents',
  'common files',
  'internet explorer',
  'windows nt',
  'windows media player',
])

function getPrefixSearchRoots(prefix: LinuxWinePrefixContext): string[] {
  const roots: string[] = []
  for (const u of prefix.userDirs) {
    roots.push(
      path.join(u, 'Saved Games'),
      path.join(u, 'Documents', 'My Games'),
      path.join(u, 'Documents'),
      path.join(u, 'AppData', 'LocalLow'),
      path.join(u, 'AppData', 'Local'),
      path.join(u, 'AppData', 'Roaming')
    )
  }
  roots.push(prefix.programData)
  return roots
}

function collectPrefixTopFolderNames(prefix: LinuxWinePrefixContext): Set<string> {
  const names = new Set<string>()
  for (const root of getPrefixSearchRoots(prefix)) {
    if (!fs.existsSync(root)) continue
    try {
      for (const e of fs.readdirSync(root, { withFileTypes: true })) {
        const low = e.name.toLowerCase()
        if (low.startsWith('.') || WINE_PREFIX_IGNORE_DIRS.has(low)) continue
        const full = path.join(root, e.name)
        try {
          if (!fs.statSync(full).isDirectory()) continue
        } catch {
          continue
        }
        names.add(low)
        // También recoger un nivel hijo (ej. PopCap Games/PlantsVsZombies, SEGA/SonicSuperstars)
        try {
          for (const sub of fs.readdirSync(full, { withFileTypes: true })) {
            const subLow = sub.name.toLowerCase()
            if (subLow.startsWith('.') || WINE_PREFIX_IGNORE_DIRS.has(subLow)) continue
            names.add(subLow)
          }
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }
  return names
}

function getPrefixForbiddenRoots(prefix: LinuxWinePrefixContext): string[] {
  const list: string[] = [
    prefix.prefixRoot,
    prefix.driveC,
    path.join(prefix.driveC, 'users'),
    prefix.winPublic,
    prefix.programData,
    prefix.winDir,
  ]
  for (const u of prefix.userDirs) {
    list.push(
      u,
      path.join(u, 'AppData'),
      path.join(u, 'AppData', 'Local'),
      path.join(u, 'AppData', 'Roaming'),
      path.join(u, 'AppData', 'LocalLow'),
      path.join(u, 'Documents'),
      path.join(u, 'Documents', 'My Games'),
      path.join(u, 'Saved Games')
    )
  }
  return list
}

function findSaveDirInDedicatedPrefix(
  prefix: LinuxWinePrefixContext,
  gameName: string
): string | null {
  if (prefix.isShared) return null
  const normGame = normalizeGameMatchKey(gameName)
  const tokens = normGame.split(/\s+/).filter((t) => t.length >= 3)

  let bestPath: string | null = null
  let bestScore = 0
  let fallbackPath: string | null = null

  const refineCandidateDir = (dirPath: string): string => {
    // Si es un juego Unreal Engine (<Game>/Saved/SaveGames), apuntar directo a SaveGames
    const ueSaveGames = path.join(dirPath, 'Saved', 'SaveGames')
    if (fs.existsSync(ueSaveGames) && hasAnyRealFile(ueSaveGames, 3)) {
      return ueSaveGames
    }
    // Si la carpeta solo contiene un único subdirectorio (ej. publisher/GameTitle como HARDlight/SonicDreamTeam)
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true })
      const files = entries.filter((e) => e.isFile())
      const dirs = entries.filter((e) => {
        if (e.name.startsWith('.')) return false
        if (e.isDirectory()) return true
        if (e.isSymbolicLink()) {
          try {
            return fs.statSync(path.join(dirPath, e.name)).isDirectory()
          } catch {
            return false
          }
        }
        return false
      })
      if (files.length === 0 && dirs.length === 1) {
        const child = path.join(dirPath, dirs[0].name)
        if (hasAnyRealFile(child, 3)) return child
      }
    } catch {
      // ignore
    }
    return dirPath
  }

  for (const root of getPrefixSearchRoots(prefix)) {
    if (!fs.existsSync(root)) continue
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        const low = entry.name.toLowerCase()
        if (low.startsWith('.') || WINE_PREFIX_IGNORE_DIRS.has(low)) continue
        const full = path.join(root, entry.name)
        let isDir = entry.isDirectory()
        if (!isDir && entry.isSymbolicLink()) {
          try {
            isDir = fs.statSync(full).isDirectory()
          } catch {
            isDir = false
          }
        }
        if (!isDir || !hasAnyRealFile(full, 4)) continue

        if (!fallbackPath) fallbackPath = full

        const normDir = normalizeGameMatchKey(entry.name)
        if (!normDir) continue
        let score = 0
        if (normDir === normGame) {
          score = 100
        } else if (normGame && (normDir.includes(normGame) || normGame.includes(normDir))) {
          score = 70
        } else {
          const matchedTokens = tokens.filter((t) => normDir.includes(t)).length
          if (matchedTokens > 0) score = matchedTokens * 25
        }
        if (score > bestScore) {
          bestScore = score
          bestPath = full
        }
      }
    } catch {
      // ignore
    }
  }

  const chosen = bestPath || fallbackPath
  return chosen ? refineCandidateDir(chosen) : null
}

function findSteamUserdataOrNativeSaveLinux(
  home: string,
  steamRoots: string[],
  steamId: number | null,
  gameName: string
): string | null {
  // 1. Steam userdata/<uid>/<appid>/remote
  if (steamId) {
    for (const sr of steamRoots) {
      const userdataDir = path.join(sr, 'userdata')
      if (!fs.existsSync(userdataDir)) continue
      try {
        for (const u of fs.readdirSync(userdataDir, { withFileTypes: true })) {
          if (!u.isDirectory()) continue
          const remoteDir = path.join(userdataDir, u.name, String(steamId), 'remote')
          if (fs.existsSync(remoteDir) && hasAnyRealFile(remoteDir, 3)) {
            return remoteDir
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // 2. Carpeta nativa Linux en ~/.local/share o ~/.config
  const normGame = normalizeGameMatchKey(gameName)
  if (!normGame || normGame.length < 4) return null
  const tokens = normGame.split(/\s+/).filter((t) => t.length >= 3)
  const nativeIgnore = new Set([
    'steam',
    'heronite',
    'heroic',
    'applications',
    'icons',
    'themes',
    'fonts',
    'mime',
    'vulkan',
    'mesa_shader_cache',
    'sync-seinen',
    'bedrock-on-linux',
  ])
  for (const base of [path.join(home, '.local', 'share'), path.join(home, '.config')]) {
    if (!fs.existsSync(base)) continue
    try {
      for (const e of fs.readdirSync(base, { withFileTypes: true })) {
        if (!e.isDirectory()) continue
        const low = e.name.toLowerCase()
        if (low.startsWith('.') || nativeIgnore.has(low)) continue
        const normDir = normalizeGameMatchKey(e.name)
        if (!normDir || normDir.length < 4) continue
        const exactOrSub =
          normDir === normGame ||
          (normDir.length >= 5 && (normGame.includes(normDir) || normDir.includes(normGame)))
        const allTokens = tokens.length > 0 && tokens.every((t) => normDir.includes(t))
        if (exactOrSub || allTokens) {
          const full = path.join(base, e.name)
          // Si existe subcarpeta dedicada de saves (ej. profile/save o saves), preferirla
          for (const sub of ['profile/save', 'saves', 'save', 'SaveGames', 'savedata']) {
            const subPath = path.join(full, ...sub.split('/'))
            if (fs.existsSync(subPath) && hasAnyRealFile(subPath, 3)) {
              return subPath
            }
          }
          if (hasAnyRealFile(full, 2)) return full
        }
      }
    } catch {
      // ignore
    }
  }
  return null
}

async function scanInstalledGameSavesOnPc(): Promise<DetectedGameSaveItem[]> {
  const games = await ensureLudusaviManifestGames()

  const dirCache = new Map<
    string,
    {
      realPath: string
      entries: Map<string, { name: string; isDir: boolean; isFile: boolean }>
    } | null
  >()

  const getDirEntries = (dirPath: string) => {
    const norm = path.resolve(dirPath)
    const key = norm.toLowerCase()
    if (dirCache.has(key)) return dirCache.get(key) || null
    try {
      const entries = fs.readdirSync(norm, { withFileTypes: true })
      const map = new Map<string, { name: string; isDir: boolean; isFile: boolean }>()
      for (const e of entries) {
        let isDir = e.isDirectory()
        let isFile = e.isFile()
        if (e.isSymbolicLink()) {
          try {
            const st = fs.statSync(path.join(norm, e.name))
            isDir = st.isDirectory()
            isFile = st.isFile()
          } catch {
            // broken symlink
          }
        }
        map.set(e.name.toLowerCase(), {
          name: e.name,
          isDir,
          isFile,
        })
      }
      const res = { realPath: norm, entries: map }
      dirCache.set(key, res)
      return res
    } catch {
      dirCache.set(key, null)
      return null
    }
  }

  const resolvePatternMatches = (patternStr: string): MatchedFsItem[] => {
    const normalized = patternStr.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '')
    const parts = normalized.split('/')
    if (parts.length < 2) return []

    let rootPrefix = parts[0]
    if (/^[a-zA-Z]:$/.test(rootPrefix)) {
      rootPrefix += '\\'
    } else if (rootPrefix === '') {
      rootPrefix = '/'
    }

    let currentDirs = [rootPrefix]
    for (let i = 1; i < parts.length; i++) {
      const seg = parts[i]
      const isLast = i === parts.length - 1
      if (seg === '.' || seg === '') continue

      if (seg === '**') {
        const expanded = [...currentDirs]
        for (const d of currentDirs) {
          const info1 = getDirEntries(d)
          if (!info1) continue
          for (const e1 of info1.entries.values()) {
            if (e1.isDir) {
              const p1 = path.join(info1.realPath, e1.name)
              expanded.push(p1)
              const info2 = getDirEntries(p1)
              if (info2) {
                for (const e2 of info2.entries.values()) {
                  if (e2.isDir) expanded.push(path.join(info2.realPath, e2.name))
                }
              }
            }
          }
        }
        currentDirs = expanded
        continue
      }

      const hasWildcard = seg.includes('*') || seg.includes('?')
      const nextDirs: string[] = []
      const matchedItems: MatchedFsItem[] = []

      if (!hasWildcard) {
        const segLower = seg.toLowerCase()
        for (const d of currentDirs) {
          const info = getDirEntries(d)
          if (!info) continue
          const found = info.entries.get(segLower)
          if (found) {
            const full = path.join(info.realPath, found.name)
            if (isLast) {
              matchedItems.push({
                fullPath: full,
                isDir: found.isDir,
                isFile: found.isFile,
                parentDir: info.realPath,
                name: found.name,
              })
            } else if (found.isDir) {
              nextDirs.push(full)
            }
          }
        }
      } else {
        const rx = globSegmentToRegex(seg)
        for (const d of currentDirs) {
          const info = getDirEntries(d)
          if (!info) continue
          for (const found of info.entries.values()) {
            if (rx.test(found.name)) {
              const full = path.join(info.realPath, found.name)
              if (isLast) {
                matchedItems.push({
                  fullPath: full,
                  isDir: found.isDir,
                  isFile: found.isFile,
                  parentDir: info.realPath,
                  name: found.name,
                })
              } else if (found.isDir) {
                nextDirs.push(full)
              }
            }
          }
        }
      }

      if (isLast) return matchedItems
      currentDirs = nextDirs
      if (currentDirs.length === 0) return []
    }
    return []
  }

  const computeSyncRootAndIgnores = (
    matches: MatchedFsItem[],
    forbiddenRootsSet: Set<string>
  ): { localPath: string; ignoredPaths: string[] } | null => {
    const valid = matches.filter((m) => m.isFile || (m.isDir && hasAnyRealFile(m.fullPath)))
    if (valid.length === 0) return null

    const groups = new Map<string, MatchedFsItem[]>()
    for (const m of valid) {
      const targetDir = m.isDir ? m.fullPath : m.parentDir
      const parts = path.resolve(targetDir).split(path.sep)
      const groupKey = parts.slice(0, Math.min(parts.length, 6)).join(path.sep).toLowerCase()
      if (!groups.has(groupKey)) groups.set(groupKey, [])
      groups.get(groupKey)!.push(m)
    }

    let bestGroup: MatchedFsItem[] | null = null
    for (const g of groups.values()) {
      if (!bestGroup || g.length > bestGroup.length) {
        bestGroup = g
      }
    }
    if (!bestGroup) return null

    if (bestGroup.length === 1 && bestGroup[0].isDir) {
      return {
        localPath: bestGroup[0].fullPath,
        ignoredPaths: [],
      }
    }

    const dirLists = bestGroup.map((m) =>
      path.resolve(m.isDir ? m.fullPath : m.parentDir).split(path.sep)
    )
    let commonParts = [...dirLists[0]]
    for (let i = 1; i < dirLists.length; i++) {
      const cur = dirLists[i]
      let j = 0
      while (
        j < commonParts.length &&
        j < cur.length &&
        commonParts[j].toLowerCase() === cur[j].toLowerCase()
      ) {
        j++
      }
      commonParts = commonParts.slice(0, j)
    }

    let localPath = commonParts.join(path.sep)
    if (
      bestGroup.every(
        (m) => m.isDir && path.resolve(m.fullPath).toLowerCase() === localPath.toLowerCase()
      )
    ) {
      return {
        localPath,
        ignoredPaths: [],
      }
    }

    if (forbiddenRootsSet.has(localPath.toLowerCase())) {
      const first = bestGroup[0]
      localPath = first.isDir ? first.fullPath : first.parentDir
      if (first.isDir) {
        return { localPath, ignoredPaths: [] }
      }
    }

    const ignoredPaths: string[] = []
    const normLocal = path.resolve(localPath)

    const matchedRels = bestGroup
      .map((m) => ({
        rel: path.relative(normLocal, path.resolve(m.fullPath)).split(path.sep).join('/'),
        isDir: m.isDir,
      }))
      .filter((r) => r.rel && !r.rel.startsWith('..'))

    if (matchedRels.length === 0) {
      return { localPath: normLocal, ignoredPaths: [] }
    }

    const scanDirForIgnores = (currentRel: string) => {
      const absDir = currentRel ? path.join(normLocal, ...currentRel.split('/')) : normLocal
      const info = getDirEntries(absDir)
      if (!info) return
      for (const entry of info.entries.values()) {
        const childRel = currentRel ? `${currentRel}/${entry.name}` : entry.name
        const childRelLower = childRel.toLowerCase()

        const exactMatch = matchedRels.find((m) => m.rel.toLowerCase() === childRelLower)
        if (exactMatch) continue

        const isAncestorOfMatch =
          entry.isDir && matchedRels.some((m) => m.rel.toLowerCase().startsWith(`${childRelLower}/`))
        if (isAncestorOfMatch) {
          scanDirForIgnores(childRel)
          continue
        }

        ignoredPaths.push(childRel)
      }
    }

    scanDirForIgnores('')

    return {
      localPath: normLocal,
      ignoredPaths,
    }
  }

  const home = os.homedir()
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const localAppDataLow = path.join(home, 'AppData', 'LocalLow')
  const winPublic = process.env.PUBLIC || 'C:\\Users\\Public'
  const programData = process.env.PROGRAMDATA || 'C:\\ProgramData'
  const winDir = process.env.WINDIR || 'C:\\Windows'
  const osUserName = os.userInfo().username
  const xdgData = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share')
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config')

  const docCandidates = [
    path.join(home, 'Documents'),
    path.join(home, 'Documentos'),
    path.join(home, 'OneDrive', 'Documents'),
    path.join(home, 'OneDrive', 'Documentos'),
  ].filter((p) => fs.existsSync(p))

  const steamRoots = discoverSteamRoots(home)

  const forbiddenRootsSet = new Set(
    [
      home,
      appData,
      localAppData,
      localAppDataLow,
      winPublic,
      programData,
      winDir,
      xdgData,
      xdgConfig,
      path.join(home, 'Saved Games'),
      ...docCandidates,
      ...docCandidates.map((d) => path.join(d, 'My Games')),
      ...steamRoots,
    ].map((p) => path.resolve(p).toLowerCase())
  )

  const currentOs = process.platform === 'linux' ? 'linux' : 'windows'

  const rawDetected: Array<{
    name: string
    searchTitle: string
    steamId: number | null
    localPath: string
    ignoredPaths: string[]
    source: 'ludusavi' | 'emuvault' | 'emuatlas'
    emulatorName: string | null
    systemName: string | null
  }> = []

  const seenRealPaths = new Set<string>()
  const seenSteamIds = new Set<number>()
  const seenNormNames = new Set<string>()

  const registerDetectedGame = (item: {
    name: string
    searchTitle: string
    steamId: number | null
    localPath: string
    ignoredPaths: string[]
    source: 'ludusavi' | 'emuvault' | 'emuatlas'
    emulatorName: string | null
    systemName: string | null
  }): boolean => {
    const real = safeRealpath(item.localPath).toLowerCase()
    const normName = normalizeGameMatchKey(item.name)
    if (seenRealPaths.has(real)) return false
    if (item.steamId && seenSteamIds.has(item.steamId)) return false
    if (normName && seenNormNames.has(normName)) return false
    seenRealPaths.add(real)
    if (item.steamId) seenSteamIds.add(item.steamId)
    if (normName) seenNormNames.add(normName)
    rawDetected.push(item)
    return true
  }

  // ============================================================================
  // ESCÁNER LINUX: STEAM / PROTON + HERONITE / HEROIC (EPIC, GOG, AMAZON, SIDELOAD)
  // ============================================================================
  if (process.platform === 'linux') {
    const bySteamId = new Map<number, ParsedLudusaviGame>()
    const byGogId = new Map<string, ParsedLudusaviGame>()
    const byNormName = new Map<string, ParsedLudusaviGame>()
    const byInstallDir = new Map<string, ParsedLudusaviGame>()

    for (const g of games) {
      if (g.steamId && !bySteamId.has(g.steamId)) bySteamId.set(g.steamId, g)
      for (const gid of g.gogIds) {
        if (!byGogId.has(gid)) byGogId.set(gid, g)
      }
      const nk = normalizeGameMatchKey(g.name)
      if (nk && !byNormName.has(nk)) byNormName.set(nk, g)
      for (const dn of g.installDirs) {
        const dk = dn.toLowerCase()
        if (dk && !byInstallDir.has(dk)) byInstallDir.set(dk, g)
      }
    }

    const expandAndMatchLudusaviGame = (
      game: ParsedLudusaviGame,
      prefix: LinuxWinePrefixContext | null,
      installPaths: string[],
      storeGameId: string | null,
      onlySaveTags: boolean,
      onlySaveLikePatterns = false
    ): { localPath: string; ignoredPaths: string[] } | null => {
      const combinedForbidden = new Set(forbiddenRootsSet)
      if (prefix) {
        for (const p of getPrefixForbiddenRoots(prefix)) {
          combinedForbidden.add(path.resolve(p).toLowerCase())
          combinedForbidden.add(safeRealpath(p).toLowerCase())
        }
      }

      const matchedPaths: MatchedFsItem[] = []
      const allBases = [...installPaths]
      const dirNames = game.installDirs.length > 0 ? game.installDirs : [game.name]
      for (const sr of steamRoots) {
        for (const dn of dirNames) {
          const cand = path.join(sr, 'steamapps', 'common', dn)
          if (!allBases.includes(cand)) allBases.push(cand)
        }
      }

      const runExpansion = (
        pat: string,
        tokens: Record<string, string[]>
      ) => {
        let expandedList = [pat]
        const replaceToken = (token: string, values: string[]) => {
          if (!expandedList.some((s) => s.includes(token))) return
          const next: string[] = []
          for (const item of expandedList) {
            if (item.includes(token)) {
              for (const v of values) next.push(item.split(token).join(v))
            } else {
              next.push(item)
            }
          }
          expandedList = next
        }

        for (const [tok, vals] of Object.entries(tokens)) {
          if (vals.length > 0) replaceToken(tok, vals)
        }
        if (expandedList.some((s) => s.includes('<'))) return

        for (const exp of expandedList) {
          for (const m of resolvePatternMatches(exp)) {
            const normLower = path.resolve(m.fullPath).toLowerCase()
            const realLower = safeRealpath(m.fullPath).toLowerCase()
            if (!combinedForbidden.has(normLower) && !combinedForbidden.has(realLower)) {
              matchedPaths.push(m)
            }
          }
        }
      }

      const pfxAppData = prefix ? prefix.userDirs.map((u) => path.join(u, 'AppData', 'Roaming')) : []
      const pfxLocalAppData = prefix ? prefix.userDirs.map((u) => path.join(u, 'AppData', 'Local')) : []
      const pfxLocalAppDataLow = prefix ? prefix.userDirs.map((u) => path.join(u, 'AppData', 'LocalLow')) : []
      const pfxDocs = prefix ? prefix.userDirs.map((u) => path.join(u, 'Documents')) : []
      const effectiveStoreGameId = storeGameId || (game.steamId ? String(game.steamId) : null)

      for (const f of game.files) {
        if (onlySaveTags && f.tags.length > 0 && !f.tags.includes('save')) continue
        if (!onlySaveTags && onlySaveLikePatterns && !/save|slot|profile|userdata/i.test(f.pattern)) {
          continue
        }
        const pat = f.pattern
        if (pat.includes('<registry>') || pat.startsWith('HKEY_')) continue

        const allowsWin =
          f.osList.length === 0 || f.osList.includes('windows') || f.osList.includes('dos')
        const allowsLinux =
          f.osList.length === 0 || f.osList.includes('linux') || f.osList.includes('dos')

        if (allowsWin && (prefix || pat.includes('<base>') || pat.includes('<root>'))) {
          runExpansion(pat, {
            '<home>': prefix ? prefix.userDirs : [],
            '<winAppData>': pfxAppData,
            '<winLocalAppData>': pfxLocalAppData,
            '<winLocalAppDataLow>': pfxLocalAppDataLow,
            '<winDocuments>': pfxDocs,
            '<winPublic>': prefix ? [prefix.winPublic] : [],
            '<winProgramData>': prefix ? [prefix.programData] : [],
            '<winDir>': prefix ? [prefix.winDir] : [],
            '<osUserName>': ['steamuser', osUserName],
            '<storeUserId>': ['*'],
            '<storeGameId>': effectiveStoreGameId ? [effectiveStoreGameId] : [],
            '<base>': allBases,
            '<root>': steamRoots,
          })
        }

        if (allowsLinux) {
          runExpansion(pat, {
            '<home>': [home],
            '<xdgData>': [xdgData],
            '<xdgConfig>': [xdgConfig],
            '<osUserName>': [osUserName],
            '<storeUserId>': ['*'],
            '<storeGameId>': effectiveStoreGameId ? [effectiveStoreGameId] : [],
            '<base>': allBases,
            '<root>': steamRoots,
          })
        }
      }

      if (matchedPaths.length === 0) return null
      return computeSyncRootAndIgnores(matchedPaths, combinedForbidden)
    }

    const scanPrefixAgainstLudusaviCatalog = (
      prefix: LinuxWinePrefixContext,
      storeLabel: string,
      installPaths: string[]
    ): number => {
      const topFolders = collectPrefixTopFolderNames(prefix)
      if (topFolders.size === 0) return 0
      const folderTokens = Array.from(topFolders).filter((f) => f.length >= 3)
      if (folderTokens.length === 0) return 0

      let foundCount = 0
      for (const g of games) {
        // Pre-filtro ultra rápido: el juego debe mencionar alguna carpeta real del prefijo
        let maybeMatches = false
        for (const f of g.files) {
          if (f.tags.length > 0 && !f.tags.includes('save')) continue
          if (f.osList.length > 0 && !f.osList.includes('windows') && !f.osList.includes('dos')) {
            continue
          }
          const patLower = f.pattern.toLowerCase().replace(/\\/g, '/')
          for (const folder of folderTokens) {
            if (patLower.includes(`/${folder}/`) || patLower.endsWith(`/${folder}`)) {
              maybeMatches = true
              break
            }
          }
          if (maybeMatches) break
        }
        if (!maybeMatches) continue

        const computed = expandAndMatchLudusaviGame(g, prefix, installPaths, null, true)
        if (computed) {
          const added = registerDetectedGame({
            name: g.name,
            searchTitle: g.name,
            steamId: g.steamId,
            localPath: computed.localPath,
            ignoredPaths: computed.ignoredPaths,
            source: 'ludusavi',
            emulatorName: null,
            systemName: storeLabel,
          })
          if (added) foundCount++
        }
      }
      return foundCount
    }

    const steamInstalled = discoverInstalledSteamGamesLinux(steamRoots, osUserName)
    const heroniteData = discoverHeroniteAndHeroicGamesLinux(home, osUserName)
    const allInstalledLinuxGames: LinuxInstalledGame[] = [
      ...steamInstalled,
      ...heroniteData.games,
    ]
    const matchedDedicatedPrefixDriveCs = new Set<string>()

    for (const instGame of allInstalledLinuxGames) {
      const installPaths = instGame.installPath ? [instGame.installPath] : []
      const installBasename = instGame.installPath
        ? path.basename(instGame.installPath).toLowerCase()
        : ''

      const ludusaviGame =
        (instGame.steamId ? bySteamId.get(instGame.steamId) : undefined) ||
        (instGame.gogId ? byGogId.get(instGame.gogId) : undefined) ||
        byNormName.get(normalizeGameMatchKey(instGame.name)) ||
        (installBasename ? byInstallDir.get(installBasename) : undefined) ||
        null

      let resolved: { localPath: string; ignoredPaths: string[] } | null = null
      let resolvedName = ludusaviGame?.name || instGame.name
      let resolvedSteamId = ludusaviGame?.steamId || instGame.steamId

      if (ludusaviGame) {
        resolved = expandAndMatchLudusaviGame(
          ludusaviGame,
          instGame.prefix,
          installPaths,
          instGame.storeGameId,
          true
        )
        // Fallback si Ludusavi etiquetó un archivo save como 'config' (ej. Tomb Raider I-III Remastered)
        if (!resolved) {
          resolved = expandAndMatchLudusaviGame(
            ludusaviGame,
            instGame.prefix,
            installPaths,
            instGame.storeGameId,
            false,
            true
          )
        }
      }

      // Si es un juego no-Steam sin match directo por nombre (ej. nombre renombrado en español) y tiene prefijo dedicado
      if (!resolved && !ludusaviGame && instGame.prefix && !instGame.prefix.isShared) {
        const catalogHits = scanPrefixAgainstLudusaviCatalog(
          instGame.prefix,
          instGame.storeLabel,
          installPaths
        )
        if (catalogHits > 0) {
          matchedDedicatedPrefixDriveCs.add(instGame.prefix.driveC)
          continue
        }
      }

      // Fallback heurístico en prefijo dedicado (igual que Deck-Seinen para juegos nuevos o fuera de Ludusavi)
      if (!resolved && instGame.prefix && !instGame.prefix.isShared) {
        const heuristicDir = findSaveDirInDedicatedPrefix(instGame.prefix, resolvedName)
        if (heuristicDir) {
          resolved = { localPath: heuristicDir, ignoredPaths: [] }
        }
      }

      // Fallback Steam userdata o carpeta nativa Linux
      if (!resolved && (instGame.isSteam || instGame.isLinuxNative)) {
        const nativeOrUserdata = findSteamUserdataOrNativeSaveLinux(
          home,
          steamRoots,
          instGame.steamId,
          resolvedName
        )
        if (nativeOrUserdata) {
          resolved = { localPath: nativeOrUserdata, ignoredPaths: [] }
        }
      }

      if (resolved) {
        if (instGame.prefix && !instGame.prefix.isShared) {
          matchedDedicatedPrefixDriveCs.add(instGame.prefix.driveC)
        }
        const lowerNameAndPath = `${resolvedName} ${resolved.localPath}`.toLowerCase()
        const isRecompOrPort =
          /recompiled|recomp|ship of harkinian|2ship2harkinian|opengoal|sm64ex|sm64pc|render96|spaghettikart|perfectdark|devilutionx/.test(
            lowerNameAndPath
          )
        registerDetectedGame({
          name: resolvedName,
          searchTitle: resolvedName,
          steamId: resolvedSteamId,
          localPath: resolved.localPath,
          ignoredPaths: resolved.ignoredPaths,
          source: isRecompOrPort ? 'emuatlas' : 'ludusavi',
          emulatorName: isRecompOrPort ? 'Ports y Recompilaciones PC' : null,
          systemName: isRecompOrPort ? 'Port / Recomp PC' : instGame.storeLabel,
        })
      }
    }

    // Escanear prefijos compartidos o standalone de Heronite/Heroic (ej. shared, Ubisoft Connect, EA App, etc.)
    for (const extra of heroniteData.extraPrefixes) {
      if (!extra.prefix.isShared && matchedDedicatedPrefixDriveCs.has(extra.prefix.driveC)) {
        continue
      }
      scanPrefixAgainstLudusaviCatalog(extra.prefix, extra.label, [])
    }
  }

  for (const game of games) {
    if (game.steamId && seenSteamIds.has(game.steamId)) continue
    const normGameName = normalizeGameMatchKey(game.name)
    if (normGameName && seenNormNames.has(normGameName)) continue

    const matchedPaths: MatchedFsItem[] = []
    for (const f of game.files) {
      if (f.osList.length > 0 && !f.osList.includes(currentOs) && !f.osList.includes('dos')) {
        continue
      }
      if (f.tags.length > 0 && !f.tags.includes('save')) {
        continue
      }

      const pat = f.pattern
      if (pat.includes('<registry>') || pat.startsWith('HKEY_')) continue

      let expandedList = [pat]
      const replaceToken = (token: string, values: string[]) => {
        if (!expandedList.some((s) => s.includes(token))) return
        const next: string[] = []
        for (const item of expandedList) {
          if (item.includes(token)) {
            for (const v of values) next.push(item.split(token).join(v))
          } else {
            next.push(item)
          }
        }
        expandedList = next
      }

      replaceToken('<home>', [home])
      replaceToken('<winAppData>', [appData])
      replaceToken('<winLocalAppData>', [localAppData])
      replaceToken('<winLocalAppDataLow>', [localAppDataLow])
      replaceToken('<winDocuments>', docCandidates)
      replaceToken('<winPublic>', [winPublic])
      replaceToken('<winProgramData>', [programData])
      replaceToken('<winDir>', [winDir])
      replaceToken('<xdgData>', [xdgData])
      replaceToken('<xdgConfig>', [xdgConfig])
      replaceToken('<osUserName>', [osUserName])
      replaceToken('<storeUserId>', ['*'])
      if (game.steamId) {
        replaceToken('<storeGameId>', [String(game.steamId)])
      }

      if (expandedList.some((s) => s.includes('<base>'))) {
        const dirNames = game.installDirs.length > 0 ? game.installDirs : [game.name]
        const bases: string[] = []
        for (const sr of steamRoots) {
          for (const dn of dirNames) {
            bases.push(path.join(sr, 'steamapps', 'common', dn))
          }
        }
        replaceToken('<base>', bases)
      }

      if (expandedList.some((s) => s.includes('<root>'))) {
        replaceToken('<root>', steamRoots)
      }

      if (expandedList.some((s) => s.includes('<'))) continue

      for (const exp of expandedList) {
        for (const m of resolvePatternMatches(exp)) {
          if (!forbiddenRootsSet.has(path.resolve(m.fullPath).toLowerCase())) {
            matchedPaths.push(m)
          }
        }
      }
    }

    if (matchedPaths.length > 0) {
      const computed = computeSyncRootAndIgnores(matchedPaths, forbiddenRootsSet)
      if (computed) {
        const lowerNameAndPath = `${game.name} ${computed.localPath}`.toLowerCase()
        const isRecompOrPort =
          /recompiled|recomp|ship of harkinian|2ship2harkinian|opengoal|sm64ex|sm64pc|render96|spaghettikart|perfectdark|devilutionx/.test(
            lowerNameAndPath
          )
        registerDetectedGame({
          name: game.name,
          searchTitle: game.name,
          steamId: game.steamId,
          localPath: computed.localPath,
          ignoredPaths: computed.ignoredPaths,
          source: isRecompOrPort ? 'emuatlas' : 'ludusavi',
          emulatorName: isRecompOrPort ? 'Ports y Recompilaciones PC' : null,
          systemName: isRecompOrPort ? 'Port / Recomp PC' : 'PC',
        })
      }
    }
  }

  // ============================================================================
  // ESCÁNER DE EMULADORES (COMPATIBILIDAD CON EMUVAULT Y EMUATLAS)
  // ============================================================================
  const emuDetected = scanEmulatorSavesWithEmuAtlasAndEmuVault({
    home,
    appData,
    localAppData,
    xdgData,
    xdgConfig,
    docCandidates,
  })
  const existingPaths = new Set(
    rawDetected.map((r) => path.resolve(r.localPath).toLowerCase())
  )
  for (const emuItem of emuDetected) {
    const normEmu = path.resolve(emuItem.localPath).toLowerCase()
    if (
      emuItem.emulatorName === 'Ports y Recompilaciones PC' &&
      (existingPaths.has(normEmu) ||
        Array.from(existingPaths).some(
          (p) => p.startsWith(normEmu + path.sep) || normEmu.startsWith(p + path.sep)
        ))
    ) {
      continue
    }
    rawDetected.push(emuItem)
  }

  // Cargar caché local de carátulas de SteamGridDB
  const sgdbCachePath = path.join(app.getPath('userData'), 'steamgriddb-cache.json')
  let sgdbCache: Record<string, { coverUrl: string | null; thumbUrl: string | null }> = {}
  try {
    if (fs.existsSync(sgdbCachePath)) {
      sgdbCache = JSON.parse(fs.readFileSync(sgdbCachePath, 'utf-8')) || {}
    }
  } catch {
    sgdbCache = {}
  }

  const results: DetectedGameSaveItem[] = []
  const batchSize = 8
  for (let i = 0; i < rawDetected.length; i += batchSize) {
    const batch = rawDetected.slice(i, i + batchSize)
    const batchResolved = await Promise.all(
      batch.map(async (item) => {
        const cover = await fetchSteamGridDbCoverForGame(
          item.searchTitle || item.name,
          item.steamId,
          sgdbCache
        )
        return {
          id: `${item.name}-${item.localPath}`,
          name: item.name,
          steamId: item.steamId,
          localPath: item.localPath,
          ignoredPaths: item.ignoredPaths,
          coverUrl: cover.coverUrl,
          thumbUrl: cover.thumbUrl,
          source: item.source,
          emulatorName: item.emulatorName,
          systemName: item.systemName,
        }
      })
    )
    results.push(...batchResolved)
  }

  try {
    fs.writeFileSync(sgdbCachePath, JSON.stringify(sgdbCache, null, 2), 'utf-8')
  } catch {
    // ignore
  }

  results.sort((a, b) => a.name.localeCompare(b.name))
  return results
}

function normalizeGameMatchKey(raw: string): string {
  return (raw || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase()
}

function inferEmulatorFromSyncMeta(sync: SyncMetadata): string | null {
  if (sync.emulatorName) return sync.emulatorName
  const n = (sync.name || '').toLowerCase()
  if (n.includes('(wii u)') || n.includes('cemu')) return 'Cemu'
  if (n.includes('(switch)') || n.includes('eden') || n.includes('yuzu') || n.includes('ryujinx')) return 'Switch'
  if (n.includes('(3ds)') || n.includes('azahar') || n.includes('citra')) return 'Azahar'
  if (n.includes('(gamecube)') || n.includes('dolphin')) return 'Dolphin'
  if (n.includes('(ps2)') || n.includes('pcsx2')) return 'PCSX2'
  if (n.includes('(psp)') || n.includes('ppsspp')) return 'PPSSPP'
  if (n.includes('(ps3)') || n.includes('rpcs3')) return 'RPCS3'
  if (n.includes('(ps1)') || n.includes('duckstation')) return 'DuckStation'
  if (n.includes('(gba)') || n.includes('mgba')) return 'mGBA'
  if (n.includes('(nds)') || n.includes('melonds')) return 'melonDS'
  if (n.includes('(snes)') || n.includes('snes9x')) return 'Snes9x'
  if (n.includes('retroarch')) return 'RetroArch'
  return null
}

async function findAutoSavePathsForSyncs(
  syncs: SyncMetadata[]
): Promise<Record<string, AutoDetectedSaveMatch>> {
  const matches: Record<string, AutoDetectedSaveMatch> = {}
  const targetSyncs = syncs.filter((s) => Boolean(s.isGameSave))
  if (targetSyncs.length === 0) return matches

  const home = os.homedir()
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const localAppDataLow = path.join(home, 'AppData', 'LocalLow')
  const winPublic = process.env.PUBLIC || 'C:\\Users\\Public'
  const programData = process.env.PROGRAMDATA || 'C:\\ProgramData'
  const winDir = process.env.WINDIR || 'C:\\Windows'
  const osUserName = os.userInfo().username
  const xdgData = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share')
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config')

  const docCandidates = [
    path.join(home, 'Documents'),
    path.join(home, 'Documentos'),
    path.join(home, 'OneDrive', 'Documents'),
    path.join(home, 'OneDrive', 'Documentos'),
  ].filter((p) => fs.existsSync(p))

  const steamRoots = discoverSteamRoots(home)

  // 1. Escanear emuladores en esta PC (sin llamadas de red a SteamGridDB)
  const emuDetected = scanEmulatorSavesWithEmuAtlasAndEmuVault({
    home,
    appData,
    localAppData,
    xdgData,
    xdgConfig,
    docCandidates,
  })

  for (const sync of targetSyncs) {
    const syncKey = normalizeGameMatchKey(sync.name)
    if (!syncKey) continue
    const wantedEmu = inferEmulatorFromSyncMeta(sync)?.toLowerCase() || ''

    const candidates = emuDetected.filter((item) => {
      const k1 = normalizeGameMatchKey(item.name)
      const k2 = normalizeGameMatchKey(item.searchTitle)
      return k1 === syncKey || k2 === syncKey
    })

    if (candidates.length > 0) {
      const best =
        (wantedEmu
          ? candidates.find((c) => (c.emulatorName || '').toLowerCase().includes(wantedEmu))
          : null) || candidates[0]

      matches[sync.id] = {
        syncId: sync.id,
        localPath: best.localPath,
        ignoredPaths: best.ignoredPaths,
        emulatorName: best.emulatorName,
        systemName: best.systemName,
        matchType: 'exact-save',
      }
    }
  }

  // 2. Para los que faltan, buscar en Ludusavi Manifest filtrando solo los juegos pendientes
  const remainingForLudusavi = targetSyncs.filter((s) => !matches[s.id])
  if (remainingForLudusavi.length > 0) {
    try {
      const games = await ensureLudusaviManifestGames()
      const currentOs = process.platform === 'linux' ? 'linux' : 'windows'

      const forbiddenRootsSet = new Set(
        [
          home,
          appData,
          localAppData,
          localAppDataLow,
          winPublic,
          programData,
          winDir,
          xdgData,
          xdgConfig,
          path.join(home, 'Saved Games'),
          ...docCandidates,
          ...docCandidates.map((d) => path.join(d, 'My Games')),
          ...steamRoots,
        ].map((p) => path.resolve(p).toLowerCase())
      )

      const resolveExistingPattern = (pat: string): string | null => {
        const clean = pat
          .replace(/<home>/g, home)
          .replace(/<winAppData>/g, appData)
          .replace(/<winLocalAppData>/g, localAppData)
          .replace(/<winLocalAppDataLow>/g, localAppDataLow)
          .replace(/<winDocuments>/g, docCandidates[0] || path.join(home, 'Documents'))
          .replace(/<winPublic>/g, winPublic)
          .replace(/<winProgramData>/g, programData)
          .replace(/<winDir>/g, winDir)
          .replace(/<osUserName>/g, osUserName)
          .replace(/<xdgData>/g, xdgData)
          .replace(/<xdgConfig>/g, xdgConfig)

        if (clean.includes('<')) return null
        const noGlob = clean.split('*')[0].split('?')[0].replace(/[\\/]+$/, '')
        if (!noGlob) return null
        const resolved = path.resolve(noGlob)
        if (forbiddenRootsSet.has(resolved.toLowerCase())) return null
        if (fs.existsSync(resolved)) {
          try {
            return fs.statSync(resolved).isFile() ? path.dirname(resolved) : resolved
          } catch {
            return null
          }
        }
        return null
      }

      const resolveConcreteLudusaviPath = (pat: string): string | null => {
        if (pat.includes('*') || pat.includes('?')) return null
        const clean = pat
          .replace(/<home>/g, home)
          .replace(/<winAppData>/g, appData)
          .replace(/<winLocalAppData>/g, localAppData)
          .replace(/<winLocalAppDataLow>/g, localAppDataLow)
          .replace(/<winDocuments>/g, docCandidates[0] || path.join(home, 'Documents'))
          .replace(/<winPublic>/g, winPublic)
          .replace(/<winProgramData>/g, programData)
          .replace(/<winDir>/g, winDir)
          .replace(/<osUserName>/g, osUserName)
          .replace(/<xdgData>/g, xdgData)
          .replace(/<xdgConfig>/g, xdgConfig)

        if (clean.includes('<')) return null
        const resolved = path.resolve(clean)
        if (forbiddenRootsSet.has(resolved.toLowerCase())) return null
        const parent = path.dirname(resolved)
        if (fs.existsSync(parent)) {
          return resolved
        }
        return null
      }

      const linuxHeroniteData =
        process.platform === 'linux' ? discoverHeroniteAndHeroicGamesLinux(home, osUserName) : null
      const linuxInstalledGames: LinuxInstalledGame[] =
        process.platform === 'linux'
          ? [
              ...discoverInstalledSteamGamesLinux(steamRoots, osUserName),
              ...(linuxHeroniteData?.games || []),
            ]
          : []
      const linuxExtraPrefixes = linuxHeroniteData?.extraPrefixes || []

      const resolvePatternInWinePrefix = (
        pat: string,
        prefix: LinuxWinePrefixContext,
        installPath: string | null,
        storeGameId: string | null,
        requireExists: boolean
      ): string | null => {
        const pfxForbidden = new Set(
          [...forbiddenRootsSet, ...getPrefixForbiddenRoots(prefix).map((p) => path.resolve(p).toLowerCase())]
        )
        const userDir = prefix.userDirs[0]
        if (!userDir) return null
        const clean = pat
          .replace(/<home>/g, userDir)
          .replace(/<winAppData>/g, path.join(userDir, 'AppData', 'Roaming'))
          .replace(/<winLocalAppData>/g, path.join(userDir, 'AppData', 'Local'))
          .replace(/<winLocalAppDataLow>/g, path.join(userDir, 'AppData', 'LocalLow'))
          .replace(/<winDocuments>/g, path.join(userDir, 'Documents'))
          .replace(/<winPublic>/g, prefix.winPublic)
          .replace(/<winProgramData>/g, prefix.programData)
          .replace(/<winDir>/g, prefix.winDir)
          .replace(/<osUserName>/g, 'steamuser')
          .replace(/<storeGameId>/g, storeGameId || '')
          .replace(/<base>/g, installPath || '')
          .replace(/<root>/g, steamRoots[0] || '')

        if (clean.includes('<storeUserId>')) {
          const before = clean.split('<storeUserId>')[0].replace(/[\\/]+$/, '')
          if (!before || !fs.existsSync(before)) return null
          try {
            const subDirs = fs.readdirSync(before, { withFileTypes: true }).filter((e) => e.isDirectory())
            for (const sub of subDirs) {
              const expanded = clean.replace(/<storeUserId>/g, sub.name)
              const noGlob = expanded.split('*')[0].split('?')[0].replace(/[\\/]+$/, '')
              if (!noGlob || noGlob.includes('<')) continue
              const resolved = path.resolve(noGlob)
              if (pfxForbidden.has(resolved.toLowerCase())) continue
              if (fs.existsSync(resolved)) {
                return fs.statSync(resolved).isFile() ? path.dirname(resolved) : resolved
              }
            }
          } catch {
            // ignore
          }
          return null
        }

        if (clean.includes('<')) return null
        if (!requireExists && (clean.includes('*') || clean.includes('?'))) return null
        const noGlob = clean.split('*')[0].split('?')[0].replace(/[\\/]+$/, '')
        if (!noGlob) return null
        const resolved = path.resolve(noGlob)
        if (pfxForbidden.has(resolved.toLowerCase())) return null
        if (fs.existsSync(resolved)) {
          try {
            return fs.statSync(resolved).isFile() ? path.dirname(resolved) : resolved
          } catch {
            return null
          }
        }
        if (!requireExists) {
          const parent = path.dirname(resolved)
          if (fs.existsSync(parent)) return resolved
        }
        return null
      }

      for (const sync of remainingForLudusavi) {
        const syncKey = normalizeGameMatchKey(sync.name)
        const game = games.find((g) => normalizeGameMatchKey(g.name) === syncKey)

        // En Linux, primero intentar detectar dentro de prefijos Proton / Heronite / Heroic instalados
        if (process.platform === 'linux') {
          const matchedInstalled = linuxInstalledGames.find(
            (ig) =>
              (game?.steamId && ig.steamId === game.steamId) ||
              (game?.gogIds && ig.gogId && game.gogIds.includes(ig.gogId)) ||
              normalizeGameMatchKey(ig.name) === syncKey
          )

          let linuxFoundExisting: string | null = null
          let linuxConcreteFallback: string | null = null

          if (matchedInstalled?.prefix && game) {
            for (const f of game.files) {
              if (f.tags.length > 0 && !f.tags.includes('save')) continue
              if (f.osList.length > 0 && !f.osList.includes('windows') && !f.osList.includes('dos')) {
                continue
              }
              if (f.pattern.includes('<registry>') || f.pattern.startsWith('HKEY_')) continue
              const existing = resolvePatternInWinePrefix(
                f.pattern,
                matchedInstalled.prefix,
                matchedInstalled.installPath,
                matchedInstalled.storeGameId,
                true
              )
              if (existing) {
                linuxFoundExisting = existing
                break
              }
              if (!linuxConcreteFallback) {
                linuxConcreteFallback = resolvePatternInWinePrefix(
                  f.pattern,
                  matchedInstalled.prefix,
                  matchedInstalled.installPath,
                  matchedInstalled.storeGameId,
                  false
                )
              }
            }
          }

          if (!linuxFoundExisting && matchedInstalled?.prefix && !matchedInstalled.prefix.isShared) {
            linuxFoundExisting = findSaveDirInDedicatedPrefix(matchedInstalled.prefix, sync.name)
          }

          if (!linuxFoundExisting && game) {
            for (const extra of linuxExtraPrefixes) {
              for (const f of game.files) {
                if (f.tags.length > 0 && !f.tags.includes('save')) continue
                if (f.osList.length > 0 && !f.osList.includes('windows') && !f.osList.includes('dos')) {
                  continue
                }
                if (f.pattern.includes('<registry>') || f.pattern.startsWith('HKEY_')) continue
                const existing = resolvePatternInWinePrefix(f.pattern, extra.prefix, null, null, true)
                if (existing) {
                  linuxFoundExisting = existing
                  break
                }
              }
              if (linuxFoundExisting) break
            }
          }

          if (!linuxFoundExisting && matchedInstalled) {
            linuxFoundExisting = findSteamUserdataOrNativeSaveLinux(
              home,
              steamRoots,
              matchedInstalled.steamId,
              sync.name
            )
          }

          if (linuxFoundExisting) {
            matches[sync.id] = {
              syncId: sync.id,
              localPath: linuxFoundExisting,
              systemName: matchedInstalled?.storeLabel || 'Steam / Proton',
              matchType: 'exact-save',
            }
            continue
          }
          if (linuxConcreteFallback) {
            matches[sync.id] = {
              syncId: sync.id,
              localPath: linuxConcreteFallback,
              systemName: matchedInstalled?.storeLabel || 'Steam / Proton',
              matchType: 'ludusavi-path',
            }
            continue
          }
        }

        if (!game) continue

        // Primero verificar si el juego tiene carpeta de save existente o está instalado en Steam
        let foundExisting: string | null = null
        let concreteFallback: string | null = null

        const isGameInstalledInSteam = game.installDirs.some((dirName) =>
          steamRoots.some((sr) => fs.existsSync(path.join(sr, 'steamapps', 'common', dirName)))
        )

        for (const f of game.files) {
          if (f.osList.length > 0 && !f.osList.includes(currentOs) && !f.osList.includes('dos')) {
            continue
          }
          if (f.tags.length > 0 && !f.tags.includes('save')) continue
          if (f.pattern.includes('<registry>') || f.pattern.startsWith('HKEY_')) continue

          const existing = resolveExistingPattern(f.pattern)
          if (existing) {
            foundExisting = existing
            break
          }
          if (!concreteFallback && isGameInstalledInSteam) {
            concreteFallback = resolveConcreteLudusaviPath(f.pattern)
          }
        }

        if (foundExisting) {
          matches[sync.id] = {
            syncId: sync.id,
            localPath: foundExisting,
            matchType: 'exact-save',
          }
        } else if (concreteFallback) {
          matches[sync.id] = {
            syncId: sync.id,
            localPath: concreteFallback,
            matchType: 'ludusavi-path',
          }
        }
      }
    } catch {
      // ignore manifest lookup errors
    }
  }

  // 3. Fallback para emuladores con carpeta compartida instalada en esta PC aunque aún no exista el save del juego
  const remainingForEmuRoot = targetSyncs.filter((s) => !matches[s.id])
  if (remainingForEmuRoot.length > 0) {
    const emuSaveRoots: Array<{ keys: string[]; dirs: string[] }> = [
      {
        keys: ['retroarch'],
        dirs: [
          'D:\\Emulation\\saves\\retroarch\\saves',
          'C:\\Emulation\\saves\\retroarch\\saves',
          path.join(appData, 'RetroArch', 'saves'),
          path.join(home, 'Emulation', 'saves', 'retroarch', 'saves'),
          path.join(xdgConfig, 'retroarch', 'saves'),
        ],
      },
      {
        keys: ['dolphin', 'gamecube'],
        dirs: [
          'D:\\Emulation\\saves\\dolphin\\User\\GC\\USA\\Card A',
          'C:\\Emulation\\saves\\dolphin\\User\\GC\\USA\\Card A',
          ...docCandidates.map((d) => path.join(d, 'Dolphin Emulator', 'GC', 'USA', 'Card A')),
          path.join(appData, 'Dolphin Emulator', 'GC', 'USA', 'Card A'),
        ],
      },
      {
        keys: ['pcsx2', 'ps2'],
        dirs: [
          'D:\\Emulation\\saves\\pcsx2\\memcards',
          'C:\\Emulation\\saves\\pcsx2\\memcards',
          ...docCandidates.map((d) => path.join(d, 'PCSX2', 'memcards')),
          path.join(appData, 'PCSX2', 'memcards'),
        ],
      },
      {
        keys: ['duckstation', 'ps1'],
        dirs: [
          'D:\\Emulation\\saves\\duckstation\\memcards',
          ...docCandidates.map((d) => path.join(d, 'DuckStation', 'memcards')),
          path.join(appData, 'DuckStation', 'memcards'),
        ],
      },
      {
        keys: ['ppsspp', 'psp'],
        dirs: [
          'D:\\Emulation\\saves\\ppsspp\\PSP\\SAVEDATA',
          ...docCandidates.map((d) => path.join(d, 'PPSSPP', 'PSP', 'SAVEDATA')),
          path.join(appData, 'PPSSPP', 'PSP', 'SAVEDATA'),
        ],
      },
      {
        keys: ['mgba', 'gba'],
        dirs: [
          'D:\\Emulation\\saves\\mgba',
          path.join(appData, 'mGBA', 'saves'),
        ],
      },
      {
        keys: ['melonds', 'nds'],
        dirs: [
          'D:\\Emulation\\saves\\melonds',
          path.join(appData, 'melonDS', 'saves'),
        ],
      },
      {
        keys: ['snes9x', 'snes'],
        dirs: [
          'D:\\Emulation\\saves\\snes9x',
          ...docCandidates.map((d) => path.join(d, 'Snes9x', 'Saves')),
        ],
      },
    ]

    for (const sync of remainingForEmuRoot) {
      const emu = inferEmulatorFromSyncMeta(sync)?.toLowerCase()
      if (!emu) continue
      const entry = emuSaveRoots.find((r) => r.keys.some((k) => emu.includes(k)))
      if (!entry) continue
      const existingDir = entry.dirs.find((d) => fs.existsSync(d))
      if (existingDir) {
        matches[sync.id] = {
          syncId: sync.id,
          localPath: path.resolve(existingDir),
          emulatorName: sync.emulatorName || inferEmulatorFromSyncMeta(sync),
          systemName: sync.systemName || null,
          matchType: 'emulator-root',
        }
      }
    }
  }

  return matches
}

process.env.DIST = path.join(__dirname, '../dist')
process.env.VITE_PUBLIC = app.isPackaged ? process.env.DIST : path.join(process.env.DIST, '../public')

let win: BrowserWindow | null = null
let tray: Tray | null = null
let trayMenuWin: BrowserWindow | null = null
let launchSyncWin: BrowserWindow | null = null
let gameExeWatcherProc: ChildProcess | null = null
let isQuitting = false
let rcloneService: RcloneSyncService | null = null

function resolveAppIconPath(): string {
  const publicDir = process.env.VITE_PUBLIC || path.join(__dirname, '../dist')
  const icoPath = path.join(publicDir, 'app-icon.ico')
  const pngPath = path.join(publicDir, 'app-icon.png')
  if (process.platform === 'win32' && fs.existsSync(icoPath)) {
    return icoPath
  }
  return pngPath
}

function getAppIconDataUrl(): string {
  try {
    const publicDir = process.env.VITE_PUBLIC || path.join(__dirname, '../dist')
    const pngPath = path.join(publicDir, 'app-icon.png')
    if (fs.existsSync(pngPath)) {
      const buf = fs.readFileSync(pngPath)
      return `data:image/png;base64,${buf.toString('base64')}`
    }
  } catch {
    // ignore
  }
  return ''
}

function showMainWindow() {
  if (!win || win.isDestroyed()) {
    createWindow()
    return
  }
  if (win.isMinimized()) {
    win.restore()
  }
  win.show()
  win.focus()
}

function quitAppCompletely() {
  isQuitting = true
  stopGameExeWatcher()
  closeLaunchSyncWindow()
  try {
    if (trayMenuWin && !trayMenuWin.isDestroyed()) {
      trayMenuWin.destroy()
      trayMenuWin = null
    }
  } catch {
    // ignore
  }
  try {
    if (tray) {
      tray.destroy()
      tray = null
    }
  } catch {
    // ignore
  }
  try {
    if (win && !win.isDestroyed()) {
      win.destroy()
      win = null
    }
  } catch {
    // ignore
  }
  app.quit()
  app.exit(0)
}

function handleTrayMenuAction(action: string) {
  const iconPath = resolveAppIconPath()
  if (trayMenuWin && !trayMenuWin.isDestroyed()) {
    trayMenuWin.hide()
  }

  if (action === 'open') {
    showMainWindow()
  } else if (action === 'pushAll') {
    if (win && !win.isDestroyed()) {
      win.webContents.send('tray:action', 'pushAll')
      if (Notification.isSupported()) {
        new Notification({
          title: 'SyncSeinen',
          body: 'Iniciando Push a todas tus sincronizaciones en segundo plano...',
          icon: iconPath,
        }).show()
      }
    }
  } else if (action === 'pullAll') {
    if (win && !win.isDestroyed()) {
      win.webContents.send('tray:action', 'pullAll')
      if (Notification.isSupported()) {
        new Notification({
          title: 'SyncSeinen',
          body: 'Iniciando Pull a todas tus sincronizaciones en segundo plano...',
          icon: iconPath,
        }).show()
      }
    }
  } else if (action === 'quit') {
    quitAppCompletely()
  }
}

function buildTrayMenuHtml(initialTheme: 'liquid' | 'flat-red' | 'material', iconDataUrl: string): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<style>
  * {
    box-sizing: border-box;
    user-select: none;
    margin: 0;
    padding: 0;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  }
  html, body {
    width: 100%;
    height: 100%;
    background: transparent;
    overflow: hidden;
  }
  .menu-card {
    width: 100%;
    height: 100%;
    border-radius: 18px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  /* Tema Actual: Liquid Glass */
  body.theme-liquid .menu-card {
    background: linear-gradient(155deg, rgba(12, 20, 38, 0.96), rgba(7, 11, 24, 0.98));
    border: 1px solid rgba(56, 189, 248, 0.28);
    box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.18);
    color: #f8fafc;
  }
  /* Tema Negro y Rojo Plano */
  body.theme-flat-red .menu-card {
    background: #121215;
    border: 1px solid #dc2626;
    color: #fafafa;
  }
  /* Tema Material Expressive */
  body.theme-material .menu-card {
    background: #24102b;
    border: 1px solid #4a2557;
    border-radius: 22px;
    color: #f7ebff;
  }
  .header {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 6px 8px 9px 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  }
  body.theme-flat-red .header {
    border-bottom: 1px solid #27272a;
  }
  body.theme-material .header {
    border-bottom: 1px solid #4a2557;
  }
  .header img {
    width: 26px;
    height: 26px;
    border-radius: 8px;
    object-fit: cover;
  }
  .header-title {
    font-size: 13px;
    font-weight: 800;
    letter-spacing: -0.01em;
  }
  .header-sub {
    font-size: 10px;
    color: #94a3b8;
  }
  body.theme-flat-red .header-sub {
    color: #a1a1aa;
  }
  body.theme-material .header-sub {
    color: #b79bc9;
  }
  .items {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 6px;
  }
  .item-btn {
    width: 100%;
    border: 1px solid transparent;
    background: rgba(255, 255, 255, 0.03);
    color: #e2e8f0;
    border-radius: 11px;
    padding: 8px 11px;
    font-size: 12px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 9px;
    cursor: pointer;
    text-align: left;
    transition: all 0.15s ease;
  }
  body.theme-flat-red .item-btn {
    background: #18181c;
    border-color: #27272a;
    color: #f4f4f5;
  }
  body.theme-material .item-btn {
    background: #361940;
    border-color: transparent;
    border-radius: 999px;
    color: #f7ebff;
  }
  body.theme-liquid .item-btn:hover {
    background: rgba(56, 189, 248, 0.18);
    border-color: rgba(56, 189, 248, 0.4);
    color: #ffffff;
  }
  body.theme-flat-red .item-btn:hover {
    background: #dc2626;
    border-color: #ef4444;
    color: #ffffff;
  }
  body.theme-material .item-btn:hover {
    background: #cf9fff;
    border-color: #cf9fff;
    color: #1d0826;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    flex-shrink: 0;
  }
  body.theme-liquid .dot-open { background: #38bdf8; }
  body.theme-liquid .dot-push { background: #34d399; }
  body.theme-liquid .dot-pull { background: #818cf8; }
  body.theme-liquid .dot-quit { background: #fb7185; }

  body.theme-flat-red .dot-open,
  body.theme-flat-red .dot-push,
  body.theme-flat-red .dot-pull,
  body.theme-flat-red .dot-quit {
    background: #ef4444;
  }
  body.theme-flat-red .item-btn:hover .dot {
    background: #ffffff;
  }
  body.theme-material .dot-open { background: #cf9fff; }
  body.theme-material .dot-push { background: #cf9fff; }
  body.theme-material .dot-pull { background: #dfbaff; }
  body.theme-material .dot-quit { background: #ff9e9d; }
  body.theme-material .item-btn:hover .dot {
    background: #1d0826;
  }
  body.theme-material .item-quit:hover {
    background: #ff9e9d;
    border-color: #ff9e9d;
    color: #2b090e;
  }
  .sep {
    height: 1px;
    background: rgba(255, 255, 255, 0.08);
    margin: 2px 4px;
  }
  body.theme-flat-red .sep {
    background: #27272a;
  }
  body.theme-material .sep {
    background: #4a2557;
  }
  body.theme-liquid .item-quit:hover {
    background: rgba(244, 63, 94, 0.22);
    border-color: rgba(251, 113, 133, 0.45);
    color: #fecdd3;
  }
</style>
</head>
<body class="${initialTheme === 'flat-red' ? 'theme-flat-red' : initialTheme === 'material' ? 'theme-material' : 'theme-liquid'}">
  <div class="menu-card">
    <div class="header">
      ${iconDataUrl ? `<img src="${iconDataUrl}" alt="SyncSeinen" />` : ''}
      <div>
        <div class="header-title">SyncSeinen</div>
        <div class="header-sub">Menú rápido en segundo plano</div>
      </div>
    </div>
    <div class="items">
      <button class="item-btn" onclick="trigger('open')">
        <span class="dot dot-open"></span>
        <span>Abrir la aplicación</span>
      </button>
      <button class="item-btn" onclick="trigger('pushAll')">
        <span class="dot dot-push"></span>
        <span>Hacer push a todo</span>
      </button>
      <button class="item-btn" onclick="trigger('pullAll')">
        <span class="dot dot-pull"></span>
        <span>Hacer pull a todo</span>
      </button>
      <div class="sep"></div>
      <button class="item-btn item-quit" onclick="trigger('quit')">
        <span class="dot dot-quit"></span>
        <span>Cerrarla por completo</span>
      </button>
    </div>
  </div>
  <script>
    function trigger(action) {
      if (window.syncApi && window.syncApi.triggerTrayMenuAction) {
        window.syncApi.triggerTrayMenuAction(action);
      }
    }
    window.setTrayTheme = function(t) {
      document.body.className = t === 'flat-red' ? 'theme-flat-red' : t === 'material' ? 'theme-material' : 'theme-liquid';
    };
  </script>
</body>
</html>`
}

function ensureTrayMenuWindow(): BrowserWindow {
  if (trayMenuWin && !trayMenuWin.isDestroyed()) {
    return trayMenuWin
  }

  const cfg = loadConfig()
  const initialTheme = cfg.theme === 'flat-red' ? 'flat-red' : cfg.theme === 'material' ? 'material' : 'liquid'
  const iconDataUrl = getAppIconDataUrl()

  trayMenuWin = new BrowserWindow({
    width: 246,
    height: 236,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const html = buildTrayMenuHtml(initialTheme, iconDataUrl)
  trayMenuWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

  trayMenuWin.on('blur', () => {
    if (trayMenuWin && !trayMenuWin.isDestroyed()) {
      trayMenuWin.hide()
    }
  })

  return trayMenuWin
}

function updateTrayMenuWindowTheme(theme: 'liquid' | 'flat-red' | 'material') {
  if (trayMenuWin && !trayMenuWin.isDestroyed()) {
    trayMenuWin.webContents
      .executeJavaScript(`window.setTrayTheme && window.setTrayTheme(${JSON.stringify(theme)})`)
      .catch(() => {})
  }
}

function buildLaunchSyncHtml(
  gameName: string,
  theme: 'liquid' | 'flat-red' | 'material'
): string {
  const palette =
    theme === 'flat-red'
      ? {
          bg: 'rgba(16, 16, 20, 0.96)',
          border: 'rgba(239, 68, 68, 0.5)',
          bar: 'linear-gradient(90deg, #dc2626, #f87171)',
          accent: '#f87171',
        }
      : theme === 'material'
        ? {
            bg: 'rgba(36, 16, 43, 0.96)',
            border: 'rgba(207, 159, 255, 0.45)',
            bar: 'linear-gradient(90deg, #cf9fff, #ff9e9d)',
            accent: '#cf9fff',
          }
        : {
            bg: 'rgba(10, 16, 32, 0.92)',
            border: 'rgba(56, 189, 248, 0.4)',
            bar: 'linear-gradient(90deg, #6366f1, #38bdf8, #34d399)',
            accent: '#38bdf8',
          }
  const safeName = gameName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    background: transparent;
    overflow: hidden;
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    user-select: none;
  }
  .box {
    width: 100%;
    height: 100%;
    border-radius: 18px;
    background: ${palette.bg};
    border: 1px solid ${palette.border};
    backdrop-filter: blur(22px);
    padding: 16px 20px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 10px;
    box-shadow: 0 18px 45px rgba(0, 0, 0, 0.6);
    color: #f8fafc;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .title {
    font-size: 13px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pct {
    font-size: 12px;
    font-weight: 800;
    font-family: Consolas, monospace;
    color: ${palette.accent};
    flex-shrink: 0;
  }
  .track {
    width: 100%;
    height: 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    width: 12%;
    border-radius: 999px;
    background: ${palette.bar};
    transition: width 180ms ease;
  }
</style>
</head>
<body>
  <div class="box">
    <div class="top">
      <div class="title" id="gameName">SyncSeinen &bull; ${safeName}</div>
      <div class="pct" id="pct">0%</div>
    </div>
    <div class="track">
      <div class="fill" id="fill"></div>
    </div>
  </div>
  <script>
    window.updateLaunchProgress = function(percent) {
      var p = Math.max(5, Math.min(100, Number(percent) || 0));
      document.getElementById('fill').style.width = p + '%';
      document.getElementById('pct').textContent = Math.round(p) + '%';
    };
  </script>
</body>
</html>`
}

function showLaunchSyncWindow(gameName: string) {
  closeLaunchSyncWindow()
  const cfg = loadConfig()
  const theme = cfg.theme === 'flat-red' ? 'flat-red' : cfg.theme === 'material' ? 'material' : 'liquid'

  launchSyncWin = new BrowserWindow({
    width: 380,
    height: 86,
    center: true,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const html = buildLaunchSyncHtml(gameName, theme)
  launchSyncWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  launchSyncWin.once('ready-to-show', () => {
    if (launchSyncWin && !launchSyncWin.isDestroyed()) {
      launchSyncWin.center()
      launchSyncWin.show()
    }
  })
}

function updateLaunchSyncProgress(progress: SyncProgressEvent) {
  if (launchSyncWin && !launchSyncWin.isDestroyed()) {
    const pct = Math.max(5, Math.min(100, Number(progress.current) || 0))
    launchSyncWin.webContents
      .executeJavaScript(`window.updateLaunchProgress && window.updateLaunchProgress(${pct})`)
      .catch(() => {})
  }
}

function closeLaunchSyncWindow() {
  try {
    if (launchSyncWin && !launchSyncWin.isDestroyed()) {
      launchSyncWin.destroy()
    }
  } catch {
    // ignore
  }
  launchSyncWin = null
}

function stopGameExeWatcher() {
  if (gameExeWatcherProc) {
    try {
      gameExeWatcherProc.stdin?.end()
      gameExeWatcherProc.kill()
    } catch {
      // ignore
    }
    gameExeWatcherProc = null
  }
}

async function handleInterceptedGameLaunch(pid: number, exePath: string) {
  const resumeTarget = () => {
    try {
      if (gameExeWatcherProc && !gameExeWatcherProc.killed && gameExeWatcherProc.stdin?.writable) {
        gameExeWatcherProc.stdin.write(`RESUME ${pid}\n`)
      }
    } catch {
      // ignore
    }
  }

  try {
    if (!rcloneService) {
      resumeTarget()
      return
    }
    const cfg = loadConfig()
    const normalizedExe = path.normalize(exePath).toLowerCase()
    const entry = Object.entries(cfg.localMappings || {}).find(([, mapping]) => {
      if (!mapping?.executablePath) return false
      return path.normalize(mapping.executablePath).toLowerCase() === normalizedExe
    })

    if (!entry) {
      resumeTarget()
      return
    }

    const [syncId, mapping] = entry
    if (mapping.autoPullOnLaunch === false) {
      resumeTarget()
      return
    }
    let metas: SyncMetadata[] = []
    try {
      metas = await rcloneService.listSyncMetadatas()
    } catch {
      metas = []
    }
    const meta = metas.find((m) => m.id === syncId)
    if (!meta || !meta.isGameSave) {
      resumeTarget()
      return
    }

    const currentDev = (cfg.deviceName || '').trim()
    const lastPushDev = (meta.lastPushedByDevice || meta.createdByDevice || '').trim()
    const pushedMs = meta.lastPushedAt ? Date.parse(meta.lastPushedAt) : NaN
    const pulledMs = mapping.lastPulledAt ? Date.parse(mapping.lastPulledAt) : NaN

    const needsPull =
      Boolean(currentDev && lastPushDev && currentDev !== lastPushDev) &&
      (Number.isNaN(pulledMs) || (!Number.isNaN(pushedMs) && pulledMs < pushedMs))

    if (!needsPull) {
      resumeTarget()
      return
    }

    showLaunchSyncWindow(meta.name)
    await rcloneService.pullSync(syncId)
    if (win && !win.isDestroyed()) {
      win.webContents.send('sync:progress', {
        syncId,
        syncName: meta.name,
        operation: 'pull',
        phase: 'Completado',
        current: 100,
        total: 100,
      })
    }
  } catch (err) {
    console.error('Error intercepting game launch:', err)
  } finally {
    if (win && !win.isDestroyed()) {
      win.webContents.send('sync:progress', null)
    }
    closeLaunchSyncWindow()
    resumeTarget()
  }
}

async function handleInterceptedGameExit(exePath: string) {
  try {
    if (!rcloneService) return
    const cfg = loadConfig()
    const normalizedExe = path.normalize(exePath).toLowerCase()
    const entry = Object.entries(cfg.localMappings || {}).find(([, mapping]) => {
      if (!mapping?.executablePath) return false
      return path.normalize(mapping.executablePath).toLowerCase() === normalizedExe
    })

    if (!entry) return
    const [syncId, mapping] = entry
    if (mapping.autoPushOnExit === false) return
    if (!mapping.localPath || !fs.existsSync(mapping.localPath)) return

    let metas: SyncMetadata[] = []
    try {
      metas = await rcloneService.listSyncMetadatas()
    } catch {
      metas = []
    }
    const meta = metas.find((m) => m.id === syncId)
    if (!meta || !meta.isGameSave) return

    showLaunchSyncWindow(`${meta.name} (Push)`)
    await rcloneService.pushSync(syncId)
    if (win && !win.isDestroyed()) {
      win.webContents.send('sync:progress', {
        syncId,
        syncName: meta.name,
        operation: 'push',
        phase: 'Completado',
        current: 100,
        total: 100,
      })
    }
  } catch (err) {
    console.error('Error pushing game save on exit:', err)
  } finally {
    if (win && !win.isDestroyed()) {
      win.webContents.send('sync:progress', null)
    }
    closeLaunchSyncWindow()
  }
}

function refreshGameExeWatcher() {
  stopGameExeWatcher()
  if (process.platform !== 'win32' || isQuitting) return

  const cfg = loadConfig()
  const watchedTargetsMap = new Map<string, boolean>()
  for (const m of Object.values(cfg.localMappings || {})) {
    if (!m?.executablePath) continue
    const pullEnabled = m.autoPullOnLaunch !== false
    const pushEnabled = m.autoPushOnExit !== false
    if (!pullEnabled && !pushEnabled) continue
    const norm = path.normalize(m.executablePath).toLowerCase()
    watchedTargetsMap.set(norm, (watchedTargetsMap.get(norm) ?? false) || pullEnabled)
  }

  if (watchedTargetsMap.size === 0) return

  const watchedPaths = Array.from(watchedTargetsMap.entries()).map(([p, suspend]) => ({
    path: p,
    suspend,
  }))
  const pathsJson = JSON.stringify(watchedPaths)
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class SyncSeinenExeNative {
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);

  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool CloseHandle(IntPtr h);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool QueryFullProcessImageName(IntPtr hProcess, int flags, StringBuilder exeName, ref int size);

  [DllImport("ntdll.dll")]
  public static extern int NtSuspendProcess(IntPtr processHandle);

  [DllImport("ntdll.dll")]
  public static extern int NtResumeProcess(IntPtr processHandle);

  public static string GetPath(int pid) {
    IntPtr h = OpenProcess(0x1000, false, pid);
    if (h == IntPtr.Zero) return null;
    try {
      StringBuilder sb = new StringBuilder(1024);
      int sz = sb.Capacity;
      if (QueryFullProcessImageName(h, 0, sb, ref sz)) {
        return sb.ToString(0, sz);
      }
      return null;
    } finally {
      CloseHandle(h);
    }
  }

  public static bool Suspend(int pid) {
    IntPtr h = OpenProcess(0x0800, false, pid);
    if (h == IntPtr.Zero) return false;
    try {
      return NtSuspendProcess(h) == 0;
    } finally {
      CloseHandle(h);
    }
  }

  public static bool Resume(int pid) {
    IntPtr h = OpenProcess(0x0800, false, pid);
    if (h == IntPtr.Zero) return false;
    try {
      return NtResumeProcess(h) == 0;
    } finally {
      CloseHandle(h);
    }
  }

  public static void StartStdinListener() {
    Thread t = new Thread(() => {
      try {
        string line;
        while ((line = Console.In.ReadLine()) != null) {
          line = line.Trim();
          if (line.StartsWith("RESUME ")) {
            int rpid;
            if (int.TryParse(line.Substring(7).Trim(), out rpid)) {
              Resume(rpid);
            }
          }
        }
      } catch {}
      Environment.Exit(0);
    });
    t.IsBackground = true;
    t.Start();
  }
}
"@

[SyncSeinenExeNative]::StartStdinListener()
$targets = ConvertFrom-Json '${pathsJson.replace(/'/g, "''")}'
$targetMap = New-Object 'System.Collections.Generic.Dictionary[string, bool]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($t in $targets) { $targetMap[$t.path] = [bool]$t.suspend }

$seenPids = New-Object 'System.Collections.Generic.HashSet[int]'
foreach ($p in [System.Diagnostics.Process]::GetProcesses()) {
  [void]$seenPids.Add($p.Id)
}
$watchedActive = New-Object 'System.Collections.Generic.Dictionary[int, string]'

while ($true) {
  $currentPids = New-Object 'System.Collections.Generic.HashSet[int]'
  foreach ($p in [System.Diagnostics.Process]::GetProcesses()) {
    $procId = $p.Id
    [void]$currentPids.Add($procId)
    if (-not $seenPids.Contains($procId)) {
      [void]$seenPids.Add($procId)
      $exe = [SyncSeinenExeNative]::GetPath($procId)
      if ($exe -and $targetMap.ContainsKey($exe)) {
        if ($targetMap[$exe]) {
          [void][SyncSeinenExeNative]::Suspend($procId)
        }
        $watchedActive[$procId] = $exe
        if ($targetMap[$exe]) {
          $payload = @{ event = 'launched'; pid = $procId; exePath = $exe } | ConvertTo-Json -Compress
          [Console]::Out.WriteLine($payload)
          [Console]::Out.Flush()
        }
      }
    }
  }
  $seenPids.IntersectWith($currentPids)
  $closedPids = New-Object 'System.Collections.Generic.List[int]'
  foreach ($kv in $watchedActive.GetEnumerator()) {
    if (-not $currentPids.Contains($kv.Key)) {
      [void]$closedPids.Add($kv.Key)
    }
  }
  foreach ($cpid in $closedPids) {
    $cexe = $watchedActive[$cpid]
    [void]$watchedActive.Remove($cpid)
    $payload = @{ event = 'exited'; pid = $cpid; exePath = $cexe } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($payload)
    [Console]::Out.Flush()
  }
  Start-Sleep -Milliseconds 80
}
`

  const encoded = Buffer.from(psScript, 'utf16le').toString('base64')
  const proc = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    }
  )
  gameExeWatcherProc = proc

  let stdoutBuf = ''
  proc.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuf += chunk.toString('utf8')
    const lines = stdoutBuf.split(/\r?\n/)
    stdoutBuf = lines.pop() || ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      try {
        const msg = JSON.parse(trimmed) as { event?: string; pid?: number; exePath?: string }
        if (msg.event === 'launched' && typeof msg.pid === 'number' && msg.exePath) {
          void handleInterceptedGameLaunch(msg.pid, msg.exePath)
        } else if (msg.event === 'exited' && msg.exePath) {
          void handleInterceptedGameExit(msg.exePath)
        }
      } catch {
        // ignore
      }
    }
  })

  proc.on('exit', () => {
    if (gameExeWatcherProc === proc) {
      gameExeWatcherProc = null
    }
  })
}

function showCustomTrayMenu() {
  const menuWin = ensureTrayMenuWindow()
  const cfg = loadConfig()
  const currentTheme = cfg.theme === 'flat-red' ? 'flat-red' : cfg.theme === 'material' ? 'material' : 'liquid'
  updateTrayMenuWindowTheme(currentTheme)

  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const workArea = display.workArea
  const menuWidth = 246
  const menuHeight = 236

  let x = Math.round(cursor.x - menuWidth / 2)
  let y = Math.round(cursor.y - menuHeight - 10)

  if (x < workArea.x + 8) x = workArea.x + 8
  if (x + menuWidth > workArea.x + workArea.width - 8) {
    x = workArea.x + workArea.width - menuWidth - 8
  }
  if (y < workArea.y + 8) {
    y = Math.min(cursor.y + 10, workArea.y + workArea.height - menuHeight - 8)
  }

  menuWin.setPosition(x, y, false)
  menuWin.show()
  menuWin.focus()
}

function createTray() {
  if (tray) return

  const iconPath = resolveAppIconPath()
  const iconImg = nativeImage.createFromPath(iconPath)
  tray = new Tray(iconImg)
  tray.setToolTip('SyncSeinen')

  ensureTrayMenuWindow()

  // Al dar clic izquierdo o derecho en el icono de la bandeja del sistema, abrir el menú tematizado
  tray.on('click', () => {
    showCustomTrayMenu()
  })
  tray.on('right-click', () => {
    showCustomTrayMenu()
  })
}

function createWindow() {
  const iconPath = resolveAppIconPath()
  const startInBackground = process.argv.includes('--background')

  win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 940,
    minHeight: 660,
    show: !startInBackground,
    title: 'SyncSeinen',
    icon: iconPath,
    backgroundColor: '#020617',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  win.on('page-title-updated', (event) => {
    event.preventDefault()
  })

  // Al cerrar con la X, respetar la preferencia del usuario: quedarse en segundo plano o cerrarse por completo
  win.on('close', (event) => {
    if (!isQuitting) {
      const cfg = loadConfig()
      const behavior = cfg.closeBehavior || 'tray'
      if (behavior === 'tray') {
        event.preventDefault()
        win?.hide()
      } else {
        event.preventDefault()
        quitAppCompletely()
      }
    }
  })

  rcloneService = new RcloneSyncService((progress) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('sync:progress', progress)
    }
    updateLaunchSyncProgress(progress)
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(process.env.DIST!, 'index.html'))
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  isQuitting = true
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })
}

app.on('before-quit', () => {
  isQuitting = true
})

app.on('window-all-closed', () => {
  if (isQuitting && process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})

app.on('activate', () => {
  showMainWindow()
})

app.setName('SyncSeinen')
if (process.platform === 'win32') {
  app.setAppUserModelId('SyncSeinen')
}

app.whenReady().then(() => {
  createWindow()
  createTray()
  refreshGameExeWatcher()

  ipcMain.on('tray-menu:action', (_e, action: string) => {
    handleTrayMenuAction(action)
  })

  ipcMain.handle('config:get', async () => {
    const cfg = loadConfig()
    cfg.appVersion = app.getVersion()
    cfg.platform = process.platform
    cfg.updateChannel =
      process.platform === 'win32' && cfg.updateChannel === 'dev-previews'
        ? 'dev-previews'
        : 'stable'
    try {
      cfg.rcloneVersion = await rcloneService!.getVersion()
    } catch {
      // ignorar
    }
    return cfg
  })

  ipcMain.handle('config:setDeviceName', async (_e, name: string) => {
    const cfg = loadConfig()
    cfg.deviceName = name.trim() || cfg.deviceName
    saveConfig(cfg)
    return cfg
  })

  ipcMain.handle(
    'config:setPreferences',
    async (
      _e,
      prefs: {
        viewMode?: 'grid' | 'list'
        theme?: 'liquid' | 'flat-red' | 'material'
        closeBehavior?: 'tray' | 'quit'
        updateChannel?: 'stable' | 'dev-previews'
        launchOnStartup?: boolean
      }
    ) => {
      const cfg = loadConfig()
      if (prefs.viewMode) cfg.viewMode = prefs.viewMode
      if (prefs.theme) {
        cfg.theme = prefs.theme
        updateTrayMenuWindowTheme(prefs.theme)
      }
      if (prefs.closeBehavior) cfg.closeBehavior = prefs.closeBehavior
      if (prefs.updateChannel && process.platform === 'win32') {
        cfg.updateChannel = prefs.updateChannel === 'dev-previews' ? 'dev-previews' : 'stable'
      }
      if (typeof prefs.launchOnStartup === 'boolean' && process.platform === 'win32') {
        cfg.launchOnStartup = prefs.launchOnStartup
        const exePath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
        try {
          app.setLoginItemSettings({
            openAtLogin: prefs.launchOnStartup,
            path: exePath,
            args: ['--background'],
          })
        } catch (err) {
          console.error('Error setting Windows startup login item:', err)
        }
      }
      saveConfig(cfg)
      cfg.appVersion = app.getVersion()
      cfg.platform = process.platform
      return cfg
    }
  )

  ipcMain.handle('dialog:pickGameExecutable', async () => {
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: 'Seleccionar ejecutable del juego (.exe)',
      filters: [
        {
          name: 'Executables',
          extensions: ['exe'],
        },
      ],
      properties: ['openFile'],
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle(
    'sync:setGameExecutable',
    async (_e, syncId: string, executablePath: string | null) => {
      const cfg = loadConfig()
      const mapping = cfg.localMappings[syncId]
      if (!mapping) {
        throw new Error('Primero vincula la carpeta local de este juego en esta PC.')
      }
      if (executablePath && executablePath.trim()) {
        cfg.localMappings[syncId] = {
          ...mapping,
          executablePath: executablePath.trim(),
        }
      } else {
        const updated = { ...mapping }
        delete updated.executablePath
        cfg.localMappings[syncId] = updated
      }
      saveConfig(cfg)
      refreshGameExeWatcher()
      cfg.appVersion = app.getVersion()
      cfg.platform = process.platform
      return cfg
    }
  )

  ipcMain.handle(
    'sync:setGameAutoSync',
    async (
      _e,
      syncId: string,
      prefs: { autoPullOnLaunch?: boolean; autoPushOnExit?: boolean }
    ) => {
      const cfg = loadConfig()
      const mapping = cfg.localMappings[syncId]
      if (!mapping) {
        throw new Error('Primero vincula la carpeta local de este juego en esta PC.')
      }
      cfg.localMappings[syncId] = {
        ...mapping,
        ...(typeof prefs.autoPullOnLaunch === 'boolean'
          ? { autoPullOnLaunch: prefs.autoPullOnLaunch }
          : {}),
        ...(typeof prefs.autoPushOnExit === 'boolean'
          ? { autoPushOnExit: prefs.autoPushOnExit }
          : {}),
      }
      saveConfig(cfg)
      refreshGameExeWatcher()
      cfg.appVersion = app.getVersion()
      cfg.platform = process.platform
      return cfg
    }
  )

  ipcMain.handle('update:check', async () => {
    return await checkGitHubUpdates()
  })

  ipcMain.handle(
    'update:downloadAndInstall',
    async (_e, params: { downloadUrl: string; assetName: string }) => {
      await downloadAndApplyUpdate(params.downloadUrl, params.assetName, (ev) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('update:progress', ev)
        }
      })
      return true
    }
  )

  ipcMain.handle('dialog:pickCoverImage', async () => {
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: 'Seleccionar imagen de carátula para la sincronización',
      filters: [
        {
          name: 'Imágenes',
          extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        },
      ],
      properties: ['openFile'],
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const filePath = result.filePaths[0]

    const img = nativeImage.createFromPath(filePath)
    if (img.isEmpty()) {
      // Fallback: leer directamente como base64 si nativeImage no reconoce algún formato como webp
      const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'jpeg'
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
      const rawBuf = fs.readFileSync(filePath)
      return `data:${mime};base64,${rawBuf.toString('base64')}`
    }

    const size = img.getSize()
    const maxWidth = 640
    const resized =
      size.width > maxWidth
        ? img.resize({ width: maxWidth, quality: 'good' })
        : img

    const jpegBuf = resized.toJPEG(82)
    return `data:image/jpeg;base64,${jpegBuf.toString('base64')}`
  })

  ipcMain.handle('cover:searchOnline', async (_e, query: string) => {
    const cleanQuery = (query || '').trim()
    if (!cleanQuery) return []

    const browserHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
    }
    const encoded = encodeURIComponent(cleanQuery)

    // 1. Intentar DuckDuckGo Images (si no bloquea con 403 / 202)
    try {
      const ddgHeaders = {
        ...browserHeaders,
        Accept: '*/*',
        Referer: 'https://duckduckgo.com/',
      }
      const tokenRes = await fetch(`https://duckduckgo.com/?q=${encoded}&iax=images&ia=images`, {
        headers: ddgHeaders,
      })
      if (tokenRes.ok) {
        const tokenHtml = await tokenRes.text()
        const vqdMatch = tokenHtml.match(/vqd=['"]?([\d-]+)['"]?/)
        if (vqdMatch && vqdMatch[1]) {
          const apiRes = await fetch(
            `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encoded}&vqd=${vqdMatch[1]}&f=,,,,,&p=1`,
            { headers: ddgHeaders }
          )
          if (apiRes.status === 200) {
            const data = (await apiRes.json()) as {
              results?: Array<{
                title?: string
                image?: string
                thumbnail?: string
                width?: number
                height?: number
              }>
            }
            const rawResults = Array.isArray(data.results) ? data.results : []
            const mapped = rawResults
              .filter((item) => item && (item.thumbnail || item.image))
              .slice(0, 60)
              .map((item, idx) => ({
                id: `${idx}-${item.thumbnail || item.image}`,
                title: item.title || cleanQuery,
                thumbnail: item.thumbnail || item.image || '',
                image: item.image || item.thumbnail || '',
                width: item.width || 0,
                height: item.height || 0,
              }))
            if (mapped.length > 0) return mapped
          }
        }
      }
    } catch {
      // Continuar con el fallback de Bing Images
    }

    // 2. Fallback a Bing Images cuando DuckDuckGo devuelve 403 / 202 o bloquea la petición
    const bingRes = await fetch(
      `https://www.bing.com/images/async?q=${encoded}&first=1&count=60&adlt=moderate`,
      {
        headers: {
          ...browserHeaders,
          Referer: 'https://www.bing.com/',
        },
      }
    )
    if (!bingRes.ok) {
      throw new Error(`No se pudieron obtener resultados de imágenes (HTTP ${bingRes.status})`)
    }

    const bingHtml = await bingRes.text()
    const decodeHtml = (s: string) =>
      s
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')

    const results: Array<{
      id: string
      title: string
      thumbnail: string
      image: string
      width: number
      height: number
    }> = []

    const seen = new Set<string>()
    for (const match of bingHtml.matchAll(/m="(\{[^"]+\})"/g)) {
      if (results.length >= 60) break
      try {
        const parsed = JSON.parse(match[1].replace(/&quot;/g, '"')) as {
          murl?: string
          turl?: string
          t?: string
        }
        const image = parsed.murl ? decodeHtml(parsed.murl) : ''
        const thumbnail = parsed.turl ? decodeHtml(parsed.turl) : ''
        const title = parsed.t ? decodeHtml(parsed.t) : cleanQuery
        if (!image && !thumbnail) continue
        const key = image || thumbnail
        if (seen.has(key)) continue
        seen.add(key)
        results.push({
          id: `${results.length}-${key}`,
          title,
          thumbnail: thumbnail || image,
          image: image || thumbnail,
          width: 0,
          height: 0,
        })
      } catch {
        // Ignorar entradas malformadas
      }
    }

    return results
  })

  const downloadImageAsDataUrl = async (params: {
    imageUrl?: string | null
    thumbnailUrl?: string | null
  }): Promise<string> => {
    const fetchImageBuffer = async (url: string): Promise<{ buf: Buffer; contentType: string }> => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 9000)
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          },
          signal: controller.signal,
        })
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`)
        }
        const arrayBuf = await res.arrayBuffer()
        const buf = Buffer.from(arrayBuf)
        if (buf.length < 128) {
          throw new Error('Imagen vacía o inválida')
        }
        return {
          buf,
          contentType: res.headers.get('content-type') || 'image/jpeg',
        }
      } finally {
        clearTimeout(timer)
      }
    }

    const convertBufferToDataUrl = (buf: Buffer, contentType: string): string | null => {
      const img = nativeImage.createFromBuffer(buf)
      if (!img.isEmpty()) {
        const size = img.getSize()
        const maxWidth = 640
        const resized =
          size.width > maxWidth ? img.resize({ width: maxWidth, quality: 'good' }) : img
        const jpegBuf = resized.toJPEG(82)
        return `data:image/jpeg;base64,${jpegBuf.toString('base64')}`
      }
      if (contentType.includes('image/')) {
        const cleanMime = contentType.split(';')[0].trim()
        return `data:${cleanMime};base64,${buf.toString('base64')}`
      }
      return null
    }

    const urlsToTry = [params.imageUrl, params.thumbnailUrl].filter((u): u is string =>
      Boolean(u && u.trim())
    )

    let lastErr: unknown = null
    for (const targetUrl of urlsToTry) {
      try {
        const { buf, contentType } = await fetchImageBuffer(targetUrl)
        const dataUrl = convertBufferToDataUrl(buf, contentType)
        if (dataUrl) return dataUrl
      } catch (err) {
        lastErr = err
      }
    }

    throw new Error(
      lastErr instanceof Error
        ? `No se pudo descargar la imagen seleccionada: ${lastErr.message}`
        : 'No se pudo descargar la imagen seleccionada.'
    )
  }

  ipcMain.handle(
    'cover:downloadOnline',
    async (_e, params: { imageUrl: string; thumbnailUrl?: string }) => {
      return await downloadImageAsDataUrl(params)
    }
  )

  ipcMain.handle('games:scanSaves', async () => {
    return await scanInstalledGameSavesOnPc()
  })

  ipcMain.handle('games:findAutoSavePaths', async (_e, syncs: SyncMetadata[]) => {
    return await findAutoSavePathsForSyncs(syncs || [])
  })

  ipcMain.handle(
    'games:createSaveSync',
    async (
      _e,
      params: {
        provider: CloudProvider
        name: string
        localPath: string
        ignoredPaths?: string[]
        coverUrl?: string | null
        thumbUrl?: string | null
        emulatorName?: string | null
        systemName?: string | null
      }
    ) => {
      const provider: CloudProvider = params.provider || 'gdrive'
      const safeFolderName =
        params.name
          .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
          .replace(/\s+/g, ' ')
          .trim() || 'GameSave'

      const driveFolderPath = `${GAME_SAVES_ROOT_FOLDER}/${safeFolderName}`

      let coverImage: string | null = null
      if (params.coverUrl || params.thumbUrl) {
        try {
          coverImage = await downloadImageAsDataUrl({
            imageUrl: params.coverUrl,
            thumbnailUrl: params.thumbUrl,
          })
        } catch {
          coverImage = null
        }
      }

      const meta = await rcloneService!.createSyncAndInitialPush({
        provider,
        name: params.name.trim(),
        driveFolderPath,
        driveFolderName: safeFolderName,
        localPath: params.localPath,
        ignoredPaths: params.ignoredPaths || [],
        coverImage,
        isGameSave: true,
        emulatorName: params.emulatorName || null,
        systemName: params.systemName || null,
      })

      return {
        meta,
        config: loadConfig(),
      }
    }
  )

  ipcMain.handle('auth:login', async (_e, provider: CloudProvider = 'gdrive') => {
    const cfg = await rcloneService!.loginWithRclone(provider)
    return cfg
  })

  ipcMain.handle('auth:cancelLogin', async () => {
    rcloneService?.cancelLogin()
    return loadConfig()
  })

  ipcMain.handle('auth:logout', async (_e, provider: CloudProvider = 'gdrive') => {
    return await rcloneService!.logout(provider)
  })

  ipcMain.handle('dialog:pickLocalFolder', async () => {
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: 'Seleccionar carpeta en esta computadora',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('shell:openLocalPath', async (_e, folderPath: string) => {
    if (folderPath && fs.existsSync(folderPath)) {
      await shell.openPath(folderPath)
    }
  })

  ipcMain.handle(
    'drive:listFolders',
    async (_e, parentPath = '', provider: CloudProvider = 'gdrive') => {
      return await rcloneService!.listDriveFolders(parentPath, provider)
    }
  )

  ipcMain.handle(
    'drive:createFolder',
    async (_e, name: string, parentPath = '', provider: CloudProvider = 'gdrive') => {
      return await rcloneService!.createDriveFolder(name, parentPath, provider)
    }
  )

  ipcMain.handle('sync:listMetadatas', async () => {
    return await rcloneService!.listSyncMetadatas()
  })

  ipcMain.handle(
    'sync:create',
    async (
      _e,
      params: {
        provider?: CloudProvider
        name: string
        driveFolderPath: string
        driveFolderName: string
        localPath: string
        ignoredPaths?: string[]
        coverImage?: string | null
        isGameSave?: boolean
      }
    ) => {
      const meta = await rcloneService!.createSyncAndInitialPush(params)
      return {
        meta,
        config: loadConfig(),
      }
    }
  )

  ipcMain.handle(
    'sync:updateCoverImage',
    async (_e, syncId: string, coverImage: string | null) => {
      const meta = await rcloneService!.updateCoverImage(syncId, coverImage)
      return {
        meta,
        config: loadConfig(),
      }
    }
  )

  ipcMain.handle(
    'local:listFolderContents',
    async (_e, rootPath: string, relSubPath = '') => {
      return rcloneService!.listLocalFolderContents(rootPath, relSubPath)
    }
  )

  ipcMain.handle(
    'drive:listSyncFolderContents',
    async (_e, driveFolderPath: string, relSubPath = '', provider: CloudProvider = 'gdrive') => {
      return await rcloneService!.listRemoteSyncFolderContents(
        driveFolderPath,
        relSubPath,
        provider
      )
    }
  )

  ipcMain.handle(
    'sync:updateIgnoredPaths',
    async (_e, syncId: string, ignoredPaths: string[]) => {
      const meta = await rcloneService!.updateIgnoredPaths(syncId, ignoredPaths)
      return {
        meta,
        config: loadConfig(),
      }
    }
  )

  ipcMain.handle('sync:assignLocalFolder', async (_e, syncId: string, localPath: string) => {
    const cfg = loadConfig()
    cfg.localMappings[syncId] = {
      ...(cfg.localMappings[syncId] || {}),
      localPath,
    }
    saveConfig(cfg)
    return cfg
  })

  ipcMain.handle('sync:unlinkLocalFolder', async (_e, syncId: string) => {
    const cfg = loadConfig()
    delete cfg.localMappings[syncId]
    saveConfig(cfg)
    refreshGameExeWatcher()
    return cfg
  })

  ipcMain.handle('sync:deleteMetadata', async (_e, syncId: string) => {
    await rcloneService!.deleteSyncMetadata(syncId)
    refreshGameExeWatcher()
    return loadConfig()
  })

  ipcMain.handle('sync:push', async (_e, syncId: string) => {
    const meta = await rcloneService!.pushSync(syncId)
    return {
      meta,
      config: loadConfig(),
    }
  })

  ipcMain.handle('sync:pull', async (_e, syncId: string) => {
    const meta = await rcloneService!.pullSync(syncId)
    return {
      meta,
      config: loadConfig(),
    }
  })

  ipcMain.handle('sync:pushAll', async (_e, provider?: CloudProvider) => {
    const cfg = loadConfig()
    const allMetas = await rcloneService!.listSyncMetadatas()
    const targetMetas = provider
      ? allMetas.filter((m) => (m.provider || 'gdrive') === provider)
      : allMetas
    let processedCount = 0

    for (const meta of targetMetas) {
      const mapping = cfg.localMappings[meta.id]
      if (mapping && mapping.localPath && fs.existsSync(mapping.localPath)) {
        await rcloneService!.pushSync(meta.id)
        processedCount++
      }
    }

    return {
      metas: await rcloneService!.listSyncMetadatas(),
      config: loadConfig(),
      processedCount,
    }
  })

  ipcMain.handle('sync:pullAll', async (_e, provider?: CloudProvider) => {
    const cfg = loadConfig()
    const allMetas = await rcloneService!.listSyncMetadatas()
    const targetMetas = provider
      ? allMetas.filter((m) => (m.provider || 'gdrive') === provider)
      : allMetas
    let processedCount = 0

    for (const meta of targetMetas) {
      const mapping = cfg.localMappings[meta.id]
      if (mapping && mapping.localPath) {
        await rcloneService!.pullSync(meta.id)
        processedCount++
      }
    }

    return {
      metas: await rcloneService!.listSyncMetadatas(),
      config: loadConfig(),
      processedCount,
    }
  })
})
