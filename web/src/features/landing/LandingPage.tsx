/**
 * The public home page. Explains what KeyRelay does and how roles, delivery and the access lifecycle work,
 * without requiring an account. It is loaded on demand, so people who go straight to the app never download it.
 */
import { useEffect } from 'react';
import { ClosingSection, LandingFooter } from './ClosingSection';
import { DeliveryModes } from './DeliveryModes';
import { Hero } from './Hero';
import { HowItWorks } from './HowItWorks';
import { LandingNav } from './LandingNav';
import { LifecycleSection } from './LifecycleSection';
import { OrganizationSection } from './OrganizationSection';
import { RolesSection } from './RolesSection';
import { ScrollRail } from './ScrollRail';
import { SecuritySection } from './SecuritySection';
import './landing.css';

export function LandingPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = 'KeyRelay: grant access, not secrets';
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <div className="kr-landing min-h-dvh bg-canvas">
      <a
        href="#content"
        className="sr-only z-50 rounded-control bg-ink px-3 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <LandingNav />
      <ScrollRail />
      <main id="content">
        <Hero />
        <HowItWorks />
        <DeliveryModes />
        <RolesSection />
        <LifecycleSection />
        <OrganizationSection />
        <SecuritySection />
        <ClosingSection />
      </main>
      <LandingFooter />
    </div>
  );
}
