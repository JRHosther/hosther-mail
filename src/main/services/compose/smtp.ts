import type { Transporter } from 'nodemailer'
import type { ServerInfo } from '../server-resolver'

async function createTransport(
  server: ServerInfo,
  auth: { user: string; pass: string },
  timeoutMs: number
): Promise<Transporter> {
  const { default: nodemailer } = await import('nodemailer')
  return nodemailer.createTransport({
    host: server.smtpHost,
    port: server.smtpPort,
    secure: true, // implicit TLS; there is deliberately no way to turn it off
    tls: { servername: server.smtpHost, minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth,
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: 120_000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false
  })
}

/**
 * Sends an already built message. A fresh connection is used per message:
 * sending is rare in a desktop client and this avoids stale pooled sockets.
 */
export async function sendRaw(
  server: ServerInfo,
  auth: { user: string; pass: string },
  envelope: { from: string; to: string[] },
  raw: Buffer
): Promise<void> {
  const transport = await createTransport(server, auth, 15_000)
  try {
    await transport.sendMail({ envelope, raw })
  } finally {
    transport.close()
  }
}

/** Connects and logs in to the SMTP server without sending anything (support diagnostics). */
export async function verifySmtp(
  server: ServerInfo,
  auth: { user: string; pass: string },
  timeoutMs: number
): Promise<void> {
  const transport = await createTransport(server, auth, timeoutMs)
  try {
    await transport.verify()
  } finally {
    transport.close()
  }
}
