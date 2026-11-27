import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { IPC, type ConnectionState, type HostherApi } from '@shared/ipc'

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

// Narrow, typed bridge. The renderer never gets ipcRenderer itself.
const api: HostherApi = {
  auth: {
    login: (req) => ipcRenderer.invoke(IPC.authLogin, req),
    logout: () => ipcRenderer.invoke(IPC.authLogout),
    getSession: () => ipcRenderer.invoke(IPC.authGetSession)
  },
  mail: {
    listFolders: () => ipcRenderer.invoke(IPC.mailListFolders),
    listMessages: (req) => ipcRenderer.invoke(IPC.mailListMessages, req),
    openMessage: (ref) => ipcRenderer.invoke(IPC.mailOpenMessage, ref),
    showRemoteImages: (ref) => ipcRenderer.invoke(IPC.mailShowRemoteImages, ref),
    saveAttachment: (req) => ipcRenderer.invoke(IPC.mailSaveAttachment, req),
    move: (req) => ipcRenderer.invoke(IPC.mailMove, req),
    setFlag: (req) => ipcRenderer.invoke(IPC.mailSetFlag, req),
    remove: (ref) => ipcRenderer.invoke(IPC.mailDelete, ref),
    emptyFolder: (folder) => ipcRenderer.invoke(IPC.mailEmptyFolder, folder),
    quota: () => ipcRenderer.invoke(IPC.mailQuota),
    onChanged: (cb) => subscribe<string>(IPC.evtMailChanged, cb),
    onConnection: (cb) => subscribe<ConnectionState>(IPC.evtConnection, cb),
    onSessionExpired: (cb) => subscribe<void>(IPC.evtSessionExpired, () => cb())
  },
  compose: {
    start: (req) => ipcRenderer.invoke(IPC.composeStart, req),
    openDraft: (ref) => ipcRenderer.invoke(IPC.composeOpenDraft, ref),
    addFiles: (composeId) => ipcRenderer.invoke(IPC.composeAddFiles, composeId),
    // Dropped files: only their paths cross the bridge, the main process reads them.
    addDroppedFiles: (composeId, files) =>
      ipcRenderer.invoke(IPC.composeAddPaths, {
        composeId,
        paths: files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)
      }),
    removeAttachment: (composeId, id) =>
      ipcRenderer.invoke(IPC.composeRemoveAttachment, { composeId, id }),
    saveDraft: (req) => ipcRenderer.invoke(IPC.composeSaveDraft, req),
    discard: (composeId) => ipcRenderer.invoke(IPC.composeDiscard, composeId),
    send: (req) => ipcRenderer.invoke(IPC.composeSend, req),
    listRecovered: () => ipcRenderer.invoke(IPC.composeListRecovered),
    restore: (backupId) => ipcRenderer.invoke(IPC.composeRestore, backupId),
    dropRecovered: (backupId) => ipcRenderer.invoke(IPC.composeDropRecovered, backupId)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    set: (settings) => ipcRenderer.invoke(IPC.settingsSet, settings)
  },
  folders: {
    create: (parent, name) => ipcRenderer.invoke(IPC.folderCreate, { parent, name }),
    rename: (path, name) => ipcRenderer.invoke(IPC.folderRename, { path, name }),
    remove: (path) => ipcRenderer.invoke(IPC.folderDelete, path)
  },
  support: {
    contact: () => ipcRenderer.invoke(IPC.supportContact)
  }
}

contextBridge.exposeInMainWorld('hosther', api)
