import { useState } from 'react'
import { t } from '../i18n/pl'
import { buildSignatureHtml, hasSignatureContent, type SignatureFields } from '../signature-wizard'

interface Props {
  initial: SignatureFields
  onPickImage(): Promise<string | null>
  /** The finished signature HTML; the fields are kept for the next time */
  onInsert(html: string, fields: SignatureFields): void
  onCancel(): void
}

const FIELDS: {
  key: Exclude<keyof SignatureFields, 'logo'>
  label: string
  placeholder: string
}[] = [
  { key: 'name', label: t.sigName, placeholder: 'Anna Kowalska' },
  { key: 'role', label: t.sigRole, placeholder: 'Właścicielka' },
  { key: 'company', label: t.sigCompany, placeholder: 'Pracownia Florystyczna Róża' },
  { key: 'phone', label: t.sigPhone, placeholder: '+48 600 100 200' },
  { key: 'website', label: t.sigWebsite, placeholder: 'www.roza.pl' },
  { key: 'email', label: t.sigEmail, placeholder: 'anna@roza.pl' },
  { key: 'address', label: t.sigAddress, placeholder: 'ul. Kwiatowa 5, 00-001 Warszawa' }
]

/** "Kreator stopki": fill in what you want (everything is optional), see it, insert it. */
export function SignatureWizard({ initial, onPickImage, onInsert, onCancel }: Props) {
  const [fields, setFields] = useState(initial)
  const html = buildSignatureHtml(fields)
  const set = (change: Partial<SignatureFields>) => setFields((f) => ({ ...f, ...change }))

  return (
    <section className="signature-wizard" aria-labelledby="sig-wizard-title">
      <h3 id="sig-wizard-title">{t.sigWizardTitle}</h3>
      <p className="muted hint">{t.sigWizardHint}</p>
      <div className="sig-wizard-grid">
        {FIELDS.map((f) => (
          <label key={f.key} className="sig-field">
            <span>{f.label}</span>
            <input
              type="text"
              value={fields[f.key]}
              placeholder={f.placeholder}
              maxLength={200}
              onChange={(e) => set({ [f.key]: e.target.value })}
            />
          </label>
        ))}
        <div className="sig-field">
          <span>{t.sigLogo}</span>
          <div className="inline-row">
            <button
              type="button"
              onClick={() =>
                void onPickImage().then((url) => {
                  if (url) set({ logo: url })
                })
              }
            >
              {fields.logo ? t.sigLogoChange : t.sigLogoAdd}
            </button>
            {fields.logo && (
              <button type="button" className="link-button" onClick={() => set({ logo: '' })}>
                {t.sigLogoRemove}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="muted hint">{t.signaturePreview}</div>
      {hasSignatureContent(fields) ? (
        // Built from escaped text and a checked data: image only.
        <div className="sig-wizard-preview" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p className="sig-wizard-preview muted">{t.sigWizardEmpty}</p>
      )}

      <p className="muted hint">{t.sigWizardReplaces}</p>
      <div className="modal-actions">
        <button type="button" onClick={onCancel}>
          {t.cancel}
        </button>
        <button
          type="button"
          className="primary-inline"
          disabled={!html}
          onClick={() => onInsert(html, fields)}
        >
          {t.sigWizardInsert}
        </button>
      </div>
    </section>
  )
}
