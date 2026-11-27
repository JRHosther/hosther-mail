import { t } from '../i18n/pl'
import { contactSupport, useSupportState } from '../support'

interface Props {
  /** Address typed on the login screen, so the report can check that domain */
  typedEmail?: string
  label?: string
}

export function SupportButton({ typedEmail, label }: Props) {
  const state = useSupportState()
  return (
    <button
      type="button"
      className="link-button"
      disabled={state.phase === 'preparing'}
      onClick={() => void contactSupport(typedEmail?.trim().toLowerCase())}
    >
      {label ?? t.support}
    </button>
  )
}
