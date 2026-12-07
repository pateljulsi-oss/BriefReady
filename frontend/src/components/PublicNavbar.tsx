import { useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import BriefReadyBrand from './BriefReadyMark';

interface PublicNavbarProps {
  onOpenWorkspace: () => void;
  hasActiveAnalysis: boolean;
}

const NAV_LINKS = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#why-briefready', label: 'Why BriefReady' },
];

export default function PublicNavbar({
  onOpenWorkspace,
  hasActiveAnalysis,
}: PublicNavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLinkClick = () => {
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-cream/95 backdrop-blur-sm border-b border-umber/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <a
          href="#top"
          className="rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
          aria-label="BriefReady home"
        >
          <BriefReadyBrand />
        </a>

        {/* Desktop Public Navigation */}
        <nav
          aria-label="Homepage navigation"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-charcoal/80 hover:text-plum transition-colors rounded px-1 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Desktop Workspace CTA + Mobile Toggle */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenWorkspace}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-terracotta hover:bg-umber text-cream text-xs sm:text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
          >
            <span>{hasActiveAnalysis ? 'Return to Workspace' : 'Workspace'}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-nav"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-md border border-umber/25 bg-parchment/60 text-plum hover:bg-parchment focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <nav
          id="public-mobile-nav"
          aria-label="Mobile homepage navigation"
          className="md:hidden border-t border-umber/15 bg-cream px-4 py-3 space-y-1"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={handleLinkClick}
              className="flex items-center min-h-[44px] px-3 rounded-md text-sm font-medium text-charcoal hover:bg-parchment hover:text-plum transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenWorkspace();
            }}
            className="w-full mt-2 flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-md bg-plum text-cream text-sm font-semibold"
          >
            <span>{hasActiveAnalysis ? 'Return to Workspace' : 'Open Workspace'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </header>
  );
}