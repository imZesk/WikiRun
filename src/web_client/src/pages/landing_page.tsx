import { useEffect } from 'react';
import { use_document_title } from '../hooks/use_document_title';
import { ClosingCta } from '../components/landing/closing_cta';
import { HowItWorks } from '../components/landing/how_it_works';
import { LandingFooter } from '../components/landing/landing_footer';
import { LandingHero } from '../components/landing/landing_hero';
import { LandingNav } from '../components/landing/landing_nav';
import { MedalsShowcase } from '../components/landing/medals_showcase';
import { RankedSection } from '../components/landing/ranked_section';
import { SocialSection } from '../components/landing/social_section';

/** The welcome page: full-bleed, outside the app shell, always dark on black. */
export function LandingPage() {
  use_document_title(null);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('landing_active');
    window.scrollTo({ top: 0 });
    return () => root.classList.remove('landing_active');
  }, []);
  return (
    <div className="dark landing_page min-h-dvh">
      <LandingNav />
      <main>
        <LandingHero />
        <HowItWorks />
        <MedalsShowcase />
        <SocialSection />
        <RankedSection />
        <ClosingCta />
      </main>
      <LandingFooter />
    </div>
  );
}
