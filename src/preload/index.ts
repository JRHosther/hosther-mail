import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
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
    onChanged: (cb) => subscribe<string>(IPC.evtMailChanged, cb),
    onConnection: (cb) => subscribe<ConnectionState>(IPC.evtConnection, cb),
    onSessionExpired: (cb) => subscribe<void>(IPC.evtSessionExpired, () => cb())
  },
  support: {
    contact: () => ipcRenderer.invoke(IPC.supportContact)
  }
}

contextBridge.exposeInMainWorld('hosther', api)
