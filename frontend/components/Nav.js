'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const LINKS = [
  { href: '/', label: 'Home' },
  { href: '/search/', label: 'AI Search' },
  { href: '/upload/', label: 'Upload' },
  { href: '/architecture/', label: 'Architecture' },
];

export default function Nav() {
  const path = usePathname();
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`nav ${solid ? 'nav--solid' : ''}`}>
      <Link href="/" className="logo" aria-label="StreamVault home">
        <span className="logo__mark">▲</span>
        <span>Stream<b>Vault</b></span>
      </Link>
      <nav className="nav__links">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={path === l.href || (l.href !== '/' && path?.startsWith(l.href)) ? 'active' : ''}>
            {l.label}
          </Link>
        ))}
      </nav>
      <Link href="/upload/" className="btn btn--primary btn--sm nav__cta">+ Upload</Link>
    </header>
  );
}
