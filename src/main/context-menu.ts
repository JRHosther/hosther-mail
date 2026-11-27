import { Menu, type MenuItemConstructorOptions, type WebContents } from 'electron'

/**
 * Right-click menu in Polish. Electron has none by default, and without it
 * people who paste with the mouse cannot paste at all. Includes spelling
 * suggestions while writing.
 */
export function attachContextMenu(contents: WebContents): void {
  contents.on('context-menu', (_event, params) => {
    const items: MenuItemConstructorOptions[] = []
    const { editFlags } = params

    if (params.isEditable && params.misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
        items.push({ label: suggestion, click: () => contents.replaceMisspelling(suggestion) })
      }
      if (params.dictionarySuggestions.length === 0) {
        items.push({ label: 'Brak podpowiedzi', enabled: false })
      }
      items.push({
        label: 'Dodaj do słownika',
        click: () => contents.session.addWordToSpellCheckerDictionary(params.misspelledWord)
      })
      items.push({ type: 'separator' })
    }

    if (params.isEditable) {
      items.push(
        { label: 'Cofnij', role: 'undo', enabled: editFlags.canUndo },
        { label: 'Ponów', role: 'redo', enabled: editFlags.canRedo },
        { type: 'separator' },
        { label: 'Wytnij', role: 'cut', enabled: editFlags.canCut },
        { label: 'Kopiuj', role: 'copy', enabled: editFlags.canCopy },
        { label: 'Wklej', role: 'paste', enabled: editFlags.canPaste },
        { type: 'separator' },
        { label: 'Zaznacz wszystko', role: 'selectAll', enabled: editFlags.canSelectAll }
      )
    } else if (params.selectionText.trim()) {
      items.push({ label: 'Kopiuj', role: 'copy', enabled: editFlags.canCopy })
    }

    if (items.length > 0) Menu.buildFromTemplate(items).popup()
  })
}
