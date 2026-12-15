// Error codes are the only error information that crosses from main to renderer.
// Raw protocol errors stay in the main process log.
export const ERROR_CODES = [
  'INVALID_EMAIL',
  'DOMAIN_NOT_HOSTHER',
  'AUTH_FAILED',
  'SESSION_EXPIRED',
  'OFFLINE',
  'SERVER_UNREACHABLE',
  'TLS_ERROR',
  'TIMEOUT',
  'TOO_MANY_ATTEMPTS',
  'NOT_LOGGED_IN',
  'FOLDER_NOT_FOUND',
  'MESSAGE_NOT_FOUND',
  'MESSAGE_TOO_LARGE',
  'SAVE_FAILED',
  // compose / send
  'NO_RECIPIENTS',
  'INVALID_RECIPIENT',
  'RECIPIENT_REJECTED',
  'SEND_TOO_LARGE',
  'SEND_TEMPORARY',
  'SMTP_AUTH_FAILED',
  'ATTACHMENT_TOO_LARGE',
  'ATTACHMENT_READ_FAILED',
  'TEMPLATE_FILE_MISSING',
  // large files as links (M19)
  'LINK_FILE_TOO_LARGE',
  'LINK_MAILBOX_FULL',
  'LINK_SERVER_FULL',
  'LINK_UPLOAD_FAILED',
  'LINK_SCHEDULE_TOO_LATE',
  'COMPOSE_EXPIRED',
  'SCHEDULE_INVALID',
  // folders / organizing
  'INVALID_FOLDER_NAME',
  'FOLDER_EXISTS',
  'FOLDER_HAS_SUBFOLDERS',
  'FOLDER_NOT_EDITABLE',
  'NO_TRASH_FOLDER',
  'MOVE_NOT_SUPPORTED',
  // contacts
  'CONTACT_INVALID',
  'CONTACT_NOT_FOUND',
  'GROUP_EXISTS',
  // settings
  'IMAGE_TOO_LARGE',
  'IMAGE_INVALID',
  // my mailbox (Hosther API)
  'CURRENT_PASSWORD_WRONG',
  'PASSWORD_TOO_WEAK',
  'PASSWORD_SAME',
  'PASSWORD_MISMATCH',
  'PANEL_UNAVAILABLE',
  'DATE_IN_PAST',
  'FORWARD_TO_SELF',
  'AUTOREPLY_EMPTY',
  'DATE_RANGE_INVALID',
  'QUOTA_UNKNOWN',
  'ACCOUNT_LIMIT',
  'ACCOUNT_EXISTS',
  // password reset (M10)
  'RESET_CODE_WRONG',
  'RECOVERY_SAME_AS_MAILBOX',
  'RESET_OFF',
  'UNKNOWN'
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]

export type Result<T> = { ok: true; data: T } | { ok: false; code: ErrorCode }
