import { ContactStore } from './contact-store'

/** One address book per account, created on first use. */
export class ContactsService {
  private stores = new Map<string, ContactStore>()

  storeFor(account: string): ContactStore {
    const key = account.toLowerCase()
    let store = this.stores.get(key)
    if (!store) {
      store = new ContactStore(key)
      this.stores.set(key, store)
    }
    return store
  }
}
