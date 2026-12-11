import { connect } from 'node:net'

/** How one port answered: open, actively refused by the machine, or nothing at all. */
export type PortAnswer = 'open' | 'refused' | 'failed'

export interface ServerProbe {
  /** The notice file (GitHub) answered: this computer's internet works */
  internet: boolean
  /** IMAP (993) and SMTP (465) on every name the app uses for the server */
  mail: PortAnswer[]
  /** The server's website (443): the machine itself is up */
  web: PortAnswer
}

/**
 * "Serwer poczty nie odpowiada" — only when it is certain enough not to blame Hosther
 * for the customer's own network: the internet works, no mail port answers, and either
 * the whole machine is silent or it actively refuses mail (the mail service is down).
 * A mail port that times out while the website answers is more likely a network that
 * blocks mail ports, so it is not reported as a server problem.
 */
export function serverDown(p: ServerProbe): boolean {
  if (!p.internet || p.mail.length === 0) return false
  if (p.mail.some((a) => a === 'open')) return false
  return p.web !== 'open' || p.mail.some((a) => a === 'refused')
}

const PROBE_TIMEOUT_MS = 6000

/** Plain TCP connect, no data sent, no login: whether something answers on the port. */
export function probePort(host: string, port: number): Promise<PortAnswer> {
  return new Promise((resolve) => {
    const socket = connect({ host, port })
    const done = (answer: PortAnswer) => {
      socket.destroy()
      resolve(answer)
    }
    socket.setTimeout(PROBE_TIMEOUT_MS, () => done('failed'))
    socket.once('connect', () => done('open'))
    socket.once('error', (err: NodeJS.ErrnoException) =>
      done(err.code === 'ECONNREFUSED' ? 'refused' : 'failed')
    )
  })
}
