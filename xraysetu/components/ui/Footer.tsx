'use client';

import Link from 'next/link';
import Image from 'next/image';

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface)] py-8 text-xs muted-copy">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div className="flex items-center gap-2.5">
          <Image
            src="/logo3.png"
            alt="MedAdapt AI Logo"
            width={24}
            height={24}
            className="rounded"
          />
          <span className="font-semibold text-[var(--foreground)]">MedAdapt AI</span>
          <span>·</span>
          <span>© {currentYear} Research Prototype</span>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-5">
          <Link href="/about" className="hover:text-[var(--foreground)] hover:underline">
            About
          </Link>
          <Link href="/about#privacy" className="hover:text-[var(--foreground)] hover:underline">
            Privacy
          </Link>
          <Link href="/about#documentation" className="hover:text-[var(--foreground)] hover:underline">
            Documentation
          </Link>
          <Link href="/about#limitations" className="hover:text-[var(--foreground)] hover:underline">
            Research limitations
          </Link>
          <Link href="/contact" className="hover:text-[var(--foreground)] hover:underline">
            Contact
          </Link>
        </nav>
      </div>
    </footer>
  );
};

export default Footer;
