import React from 'react';
import { Link } from 'react-router-dom';
import { Card, Icon } from '@frontend/ui';
import { SEOHead } from '@frontend/components/SEOHead';
import {
  LEGAL_DRAFT_NOTICE,
  PRIVACY_DOCUMENT,
  TERMS_DOCUMENT,
  type LegalDocument,
} from '@/data/legalContent';

/** Khung đọc chung cho `/dieu-khoan` và `/chinh-sach-bao-mat`. */
const LegalPage: React.FC<{ doc: LegalDocument; other: LegalDocument }> = ({ doc, other }) => (
  <div className="bg-canvas px-4 py-10 sm:px-6">
    <SEOHead title={doc.title} description={doc.intro} />
    <Card as="article" variant="soft" padding="lg" className="mx-auto w-full max-w-3xl space-y-6 sm:p-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-bold tracking-tight text-fg">{doc.title}</h1>
        <p role="note" className="flex items-start gap-2 rounded-md border border-warning/20 bg-warning-tint p-3 text-sm font-semibold text-warning">
          <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
          <span>{LEGAL_DRAFT_NOTICE}</span>
        </p>
        <p className="text-sm leading-relaxed text-fg-muted">{doc.intro}</p>
      </header>

      {doc.sections.map((section) => (
        <section key={section.title} className="space-y-2">
          <h2 className="text-base font-semibold text-fg">{section.title}</h2>
          {section.paragraphs?.map((text) => (
            <p key={text} className="text-sm leading-relaxed text-fg-muted">{text}</p>
          ))}
          {section.items && (
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-fg-muted">
              {section.items.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <footer className="border-t border-line-subtle pt-4 text-sm">
        <Link to={other.path} className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline">
          <span>Xem {other.title}</span>
          <Icon name="arrow_forward" size={16} />
        </Link>
      </footer>
    </Card>
  </div>
);

export const TermsView: React.FC = () => <LegalPage doc={TERMS_DOCUMENT} other={PRIVACY_DOCUMENT} />;
export const PrivacyView: React.FC = () => <LegalPage doc={PRIVACY_DOCUMENT} other={TERMS_DOCUMENT} />;
