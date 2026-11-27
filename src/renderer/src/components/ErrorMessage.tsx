import type { ErrorCode } from '@shared/errors'
import { errorMessages, suggestsSupport, t } from '../i18n/pl'
import { SupportButton } from './SupportButton'

interface Props {
  code: ErrorCode
  className?: string
  typedEmail?: string
}

export function ErrorMessage({ code, className, typedEmail }: Props) {
  const text = errorMessages[code]
  return (
    <p className={className ? `error ${className}` : 'error'} role="alert">
      {text}
      {suggestsSupport(text) && (
        <>
          {' '}
          <SupportButton typedEmail={typedEmail} label={t.supportShort} />
        </>
      )}
    </p>
  )
}
