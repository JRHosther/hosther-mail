import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type HostherApi } from '@shared/ipc'

// Narrow, typed bridge. The renderer never gets ipcRenderer itself.
const api: HostherApi = {
  auth: {
    login: (req) => ipcRenderer.invoke(IPC.authLogin, req),
    logout: () => ipcRenderer.invoke(IPC.authLogout),
    getSession: () => ipcRenderer.invoke(IPC.authGetSession)
  },
  mail: {
    listInbox: () => ipcRenderer.invoke(IPC.mailListInbox)
  },
  support: {
    contact: () => ipcRenderer.invoke(IPC.supportContact)
  }
}

contextBridge.exposeInMainWorld('hosther', api)
