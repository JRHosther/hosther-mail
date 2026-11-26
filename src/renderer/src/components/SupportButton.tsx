import { t } from '../i18n/pl'

export function SupportButton() {
  return (
    <button
      type="button"
      className="link-button"
      onClick={() => void window.hosther.support.contact()}
    >
      {t.support}
    </button>
  )
}
