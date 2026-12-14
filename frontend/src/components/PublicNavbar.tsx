import { useEffect, useRef, useState } from 'react';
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
] as const;

type NavHref = (typeof NAV_LINKS)[number]['href'];

export default function PublicNavbar({
  onOpenWorkspace,
  hasActiveAnalysis,
}: PublicNavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<NavHref | null>(null);

  const headerRef = useRef<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const updateScrollState = () => {
      const y = window.scrollY;
      setIsScrolled(y > 12);

      if (y < 140) {
        setActiveSection(null);
        return;
      }

      const probeY = y + 140;
      let current: NavHref | null = null;
      for (const link of NAV_LINKS) {
        const el = document.getElementById(link.href.slice(1));
        if (el && el.offsetTop <= probeY) {
          current = link.href;
        }
      }
      setActiveSection(current);
    };

    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('hashchange', updateScrollState);
    return () => {
      window.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('hashchange', updateScrollState);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [mobileMenuOpen]);

  const handleLinkClick = (href: NavHref) => {
    setActiveSection(href);
    setMobileMenuOpen(false);
  };

  const ctaLabel = hasActiveAnalysis ? 'Return to Workspace' : 'Open Workspace';

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 px-3 sm:px-6 pt-3 pb-2 pointer-events-none"
    >
      <div
        className={`pointer-events-auto max-w-7xl mx-auto rounded-2xl border transition-all duration-200 motion-reduce:transition-none ${
          isScrolled
            ? 'bg-cream/95 backdrop-blur-md border-umber/30 shadow-[0_10px_28px_-10px_rgba(64,38,59,0.18)]'
            : 'bg-cream/85 backdrop-blur-md border-umber/20 shadow-[0_2px_12px_-4px_rgba(64,38,59,0.08)]'
        }`}
      >
        <div className="px-3.5 sm:px-5 h-14 sm:h-[60px] flex items-center justify-between gap-3">
          {/* Left: Brand */}
          <a
            href="#top"
            onClick={() => {
              setActiveSection(null);
              setMobileMenuOpen(false);
            }}
            className="shrink-0 rounded-lg px-1 py-1 transition-opacity duration-150 hover:opacity-90 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
            aria-label="BriefReady home"
          >
            <BriefReadyBrand />
          </a>

          {/* Center: Editorial Navigation Rail (Desktop / Tablet md+) */}
          <nav
            aria-label="Homepage navigation"
            className="hidden md:flex items-center gap-1 px-1.5 py-1 rounded-full bg-parchment/70 border border-umber/15"
          >
            {NAV_LINKS.map((item) => {
              const isActive = activeSection === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'location' : undefined}
                  onClick={() => handleLinkClick(item.href)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs lg:text-sm transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                    isActive
                      ? 'bg-cream text-plum font-semibold border border-umber/20 shadow-sm'
                      : 'text-charcoal/80 font-medium border border-transparent hover:text-plum hover:bg-cream/60'
                  }`}
                >
                  {isActive && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-terracotta shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>

          {/* Right: Primary Workspace CTA + Mobile Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 min-h-[38px] sm:min-h-[40px] rounded-xl bg-terracotta hover:bg-umber text-cream text-xs sm:text-sm font-semibold shadow-[0_2px_8px_-2px_rgba(198,93,59,0.42)] transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 focus-visible:ring-offset-2 focus-visible:ring-offset-cream"
            >
              <span className="sm:hidden">
                {hasActiveAnalysis ? 'Workspace' : 'Workspace'}
              </span>
              <span className="hidden sm:inline">{ctaLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>

            <button
              ref={menuButtonRef}
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="public-mobile-nav"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl border border-umber/25 bg-parchment/70 text-plum hover:bg-parchment transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Panel */}
        {mobileMenuOpen && (
          <nav
            id="public-mobile-nav"
            aria-label="Mobile homepage navigation"
            className="nav-panel-enter md:hidden border-t border-umber/15 px-3.5 py-3 space-y-1.5"
          >
            {NAV_LINKS.map((item) => {
              const isActive = activeSection === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'location' : undefined}
                  onClick={() => handleLinkClick(item.href)}
                  className={`flex items-center justify-between min-h-[44px] px-3.5 rounded-xl text-sm transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                    isActive
                      ? 'bg-parchment text-plum font-semibold border border-umber/20'
                      : 'text-charcoal font-medium border border-transparent hover:bg-parchment/70 hover:text-plum'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      className="w-2 h-2 rounded-full bg-terracotta shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </a>
              );
            })}

            <div className="pt-2 border-t border-umber/15">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenWorkspace();
                }}
                className="w-full flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-terracotta hover:bg-umber text-cream text-sm font-semibold shadow-[0_2px_8px_-2px_rgba(198,93,59,0.42)] transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
              >
                <span>{ctaLabel}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}