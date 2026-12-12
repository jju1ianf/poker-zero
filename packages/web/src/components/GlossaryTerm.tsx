import React, { createContext, useContext, useState } from 'react';
import { GlossaryEntry, lookupGlossaryTerm } from '@poker-zero/poker-engine';
import { BookOpen, X } from 'lucide-react';

interface GlossaryCtxValue {
  openTerm: (term: string) => void;
}

const GlossaryContext = createContext<GlossaryCtxValue>({
  openTerm: () => {},
});

export const GlossaryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeEntry, setActiveEntry] = useState<GlossaryEntry | null>(null);

  const openTerm = (term: string) => {
    const found = lookupGlossaryTerm(term);
    if (found) setActiveEntry(found);
  };

  return (
    <GlossaryContext.Provider value={{ openTerm }}>
      {children}
      {activeEntry && (
        <div
          className="glossary-popover-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Definition of ${activeEntry.term}`}
          onClick={() => setActiveEntry(null)}
        >
          <div className="glossary-popover-card stack-sm" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <div className="row-wrap">
                <BookOpen size={18} color="var(--accent-gold)" />
                <h3 style={{ fontSize: 20, textTransform: 'capitalize' }}>{activeEntry.term}</h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setActiveEntry(null)}
                aria-label="Close definition"
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: 0, fontSize: 15, color: 'var(--text-primary)' }}>
              {activeEntry.shortDefinition}
            </p>
            <div className="panel-subtle" style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--accent-gold)' }}>Example: </strong>
              {activeEntry.example}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Your place and any unfinished decision are preserved behind this card.
            </div>
          </div>
        </div>
      )}
    </GlossaryContext.Provider>
  );
};

export const Term: React.FC<{ word: string; children?: React.ReactNode }> = ({
  word,
  children,
}) => {
  const { openTerm } = useContext(GlossaryContext);
  return (
    <button
      type="button"
      className="glossary-trigger"
      onClick={(e) => {
        e.stopPropagation();
        openTerm(word);
      }}
      title={`Click for definition of "${word}"`}
    >
      {children ?? word}
    </button>
  );
};
