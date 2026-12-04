'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import classNames from 'classnames';
import { Menu, X, LogOut } from 'lucide-react';
import useAuth from '@/hooks/useAuth';

const Navbar = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const { isAuthenticatedUser, logout, user } = useAuth();

  const navLinks = [
    { name: 'Home', href: '/' },
    { name: 'Analyze', href: '/analyze', protected: true },
    { name: 'Review queue', href: '/review-queue', protected: true },
    { name: 'About', href: '/about' },
    { name: 'Contact', href: '/contact' },
  ];

  const toggleMobileMenu = () => setMobileMenuOpen(!mobileMenuOpen);

  const isActiveLink = (path: string) => pathname === path;

  return (
    <nav className="sticky top-0 z-50 border-b border-slate-800/90 bg-slate-950/90 shadow-lg shadow-slate-950/20 backdrop-blur-xl transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo and desktop navigation */}
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <Link href="/" className="flex items-center space-x-2 transition-transform duration-300 transform hover:scale-105">
                <Image
                  src="/logo3.png"
                  alt="MedAdapt AI Logo"
                  width={42}
                  height={42}
                  className="rounded-xl shadow-md ring-1 ring-white/10"
                />
                <span className="text-xl font-bold tracking-tight text-slate-100">MedAdapt <span className="text-cyan-300">AI</span></span>
              </Link>
            </div>

            {/* Desktop navigation with improved spacing and larger text */}
            <div className="hidden md:block ml-10">
              <div className="flex items-center space-x-8">
                {navLinks.map((link) =>
                  (!link.protected || isAuthenticatedUser) && (
                    <Link
                      key={link.name}
                      href={link.href}
                      className={classNames(
                        'relative rounded-lg px-3 py-2 text-sm font-semibold transition-colors duration-200 group',
                        {
                          'bg-slate-800/80 text-cyan-300': isActiveLink(link.href),
                          'text-slate-300 hover:bg-slate-800/60 hover:text-cyan-300': !isActiveLink(link.href),
                        }
                      )}
                    >
                      {link.name}
                      <span className={classNames(
                        'absolute bottom-0 left-0 w-full h-0.5 bg-blue-500 transition-transform duration-300 transform scale-x-0 group-hover:scale-x-100',
                        {
                          'scale-x-100': isActiveLink(link.href),
                        }
                      )} />
                    </Link>
                  )
                )}
              </div>
            </div>
          </div>

          {/* Right side: auth only */}
          <div className="hidden md:flex items-center space-x-4">
            {isAuthenticatedUser ? (
              <>
                <span className="text-sm font-semibold text-slate-200">Hi, {user?.name || 'User'}</span>
                <button
                  onClick={logout}
                  className="flex items-center space-x-1 rounded-xl px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition-all duration-200 hover:bg-cyan-300 active:scale-95"
              >
                Login
              </Link>
            )}
          </div>

          {/* Mobile menu button */}
          <div className="md:hidden">
            <button
              onClick={toggleMobileMenu}
              className="inline-flex items-center justify-center rounded-xl border border-slate-700 p-2 text-slate-200 transition-colors hover:bg-slate-800"
              aria-expanded={mobileMenuOpen}
            >
              <span className="sr-only">Open main menu</span>
              {mobileMenuOpen ? (
                <X className="block h-6 w-6" aria-hidden="true" />
              ) : (
                <Menu className="block h-6 w-6" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      <div className={classNames('md:hidden transition-all duration-300 ease-in-out', {
        'max-h-screen opacity-100': mobileMenuOpen,
        'max-h-0 opacity-0 overflow-hidden': !mobileMenuOpen,
      })}>
        <div className="px-2 pt-2 pb-3 space-y-3 sm:px-3">
          {navLinks.map((link) =>
            (!link.protected || isAuthenticatedUser) && (
              <Link
                key={link.name}
                href={link.href}
                className={classNames(
                  'block px-3 py-2 rounded-md text-base font-medium transition-colors duration-300',
                  {
                    'bg-slate-800 text-cyan-300': isActiveLink(link.href),
                    'text-slate-200 hover:bg-slate-800': !isActiveLink(link.href),
                  }
                )}
                onClick={() => setMobileMenuOpen(false)}
              >
                {link.name}
              </Link>
            )
          )}

          {isAuthenticatedUser ? (
            <button
              onClick={() => {
                logout();
                setMobileMenuOpen(false);
              }}
              className="flex w-full items-center space-x-2 rounded-xl px-3 py-2.5 text-base font-medium text-slate-200 transition-colors hover:bg-slate-800"
            >
              <LogOut className="h-5 w-5" />
              <span>Logout</span>
            </button>
          ) : (
            <Link
              href="/login"
              className="block rounded-xl px-3 py-2.5 text-base font-medium text-slate-200 transition-colors hover:bg-slate-800"
              onClick={() => setMobileMenuOpen(false)}
            >
              Login
            </Link>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;