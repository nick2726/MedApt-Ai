'use client';

import Link from 'next/link';
import Image from 'next/image';

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-slate-800 bg-slate-950/80 py-10 text-slate-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row justify-between items-center text-center md:text-left">
          {/* Logo and Copyright */}
          <div className="flex flex-col items-center md:flex-row md:items-center mb-4 md:mb-0 space-y-2 md:space-y-0 md:space-x-4">
            <Link href="/" className="flex items-center space-x-2 transition-transform duration-300 transform hover:scale-105">
              <Image
                src="/logo3.png"
                alt="MedAdapt AI Logo"
                width={40}
                height={40}
                className="rounded-xl shadow-sm ring-1 ring-white/10"
              />
              <span className="text-lg font-bold tracking-tight text-slate-100">MedAdapt <span className="text-cyan-300">AI</span></span>
            </Link>
            <span className="text-sm text-slate-400">
              © {currentYear} MedAdapt AI. All rights reserved.
            </span>
          </div>

          {/* Links */}
          <div className="flex flex-wrap justify-center md:justify-start space-x-4 md:space-x-6">
            <Link href="/about" className="relative font-medium text-slate-300 transition-colors duration-200 hover:text-cyan-300 group">
              About
              <span className="absolute -bottom-1 left-0 w-full h-0.5 bg-cyan-400 transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300"></span>
            </Link>
            <Link href="/contact" className="relative font-medium text-slate-300 transition-colors duration-200 hover:text-cyan-300 group">
              Contact
              <span className="absolute -bottom-1 left-0 w-full h-0.5 bg-cyan-400 transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300"></span>
            </Link>
            <a href="#" className="relative font-medium text-slate-300 transition-colors duration-200 hover:text-cyan-300 group">
              Privacy Policy
              <span className="absolute -bottom-1 left-0 w-full h-0.5 bg-cyan-400 transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300"></span>
            </a>
            <a href="#" className="relative font-medium text-slate-300 transition-colors duration-200 hover:text-cyan-300 group">
              Terms of Use
              <span className="absolute -bottom-1 left-0 w-full h-0.5 bg-cyan-400 transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300"></span>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;