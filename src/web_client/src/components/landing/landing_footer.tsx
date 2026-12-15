import { Link } from 'react-router';
import {
  Footer,
  FooterBottom,
  FooterBrand,
  FooterColumn,
  FooterColumns,
  FooterCopyright,
  FooterLegal,
  FooterLink,
  FooterTagline,
  FooterTop,
} from '@/components/ui/footer';
import { BrandMark } from '../app/brand_mark';

const columns = [
  {
    title: 'Play',
    links: [
      { to: '/play/daily', label: 'Daily race' },
      { to: '/play/practice', label: 'Practice' },
      { to: '/leaderboards', label: 'Leaderboards' },
    ],
  },
  {
    title: 'Community',
    links: [
      { to: '/players', label: 'Players' },
      { to: '/achievements', label: 'Achievements' },
    ],
  },
  {
    title: 'Account',
    links: [
      { to: '/register', label: 'Create an account' },
      { to: '/login', label: 'Log in' },
    ],
  },
];

// Adapted from Koala's footer-section-1: the brand column beside grouped links, with the legal line underneath.
export function LandingFooter() {
  return (
    // the footer's own gutter is 7xl; the landing reads on a 6xl column, so the edges line up with the sections
    <Footer density="comfortable" className="border-t-0 bg-transparent [&>div]:max-w-6xl">
        <FooterTop>
          <FooterBrand>
            <BrandMark />
            <FooterTagline>A daily race through the real English Wikipedia</FooterTagline>
          </FooterBrand>
          <FooterColumns>
            {columns.map((column) => (
              <FooterColumn key={column.title} title={column.title}>
                {column.links.map((link) => (
                  <FooterLink key={link.to} asChild>
                    <Link to={link.to}>{link.label}</Link>
                  </FooterLink>
                ))}
              </FooterColumn>
            ))}
          </FooterColumns>
        </FooterTop>
        <FooterBottom className="border-t-0">
          <FooterCopyright className="max-w-2xl">
            WikiRun is an independent student project, not affiliated with the Wikimedia Foundation. Article text comes from Wikipedia under CC BY-SA 4.0
          </FooterCopyright>
          <FooterLegal>
            <FooterLink asChild>
              <Link to="/credits">Credits</Link>
            </FooterLink>
          </FooterLegal>
        </FooterBottom>
    </Footer>
  );
}
