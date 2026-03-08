'use client';

import { useEffect, useRef } from 'react';

interface AboutPanelProps {
  open: boolean;
  onClose: () => void;
}

export default function AboutPanel({ open, onClose }: AboutPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Escape to close
  useEffect(() => {
    if (!open) return;
    function handler(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  // Click outside to close
  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      className="absolute left-2 top-14 z-50 w-80 rounded-xl border border-border-subtle bg-navy-800/50 backdrop-blur-md shadow-lg"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border-subtle">
        <h2 className="text-xs font-bold text-gold-400">About FieldVoices</h2>
        <button
          onClick={onClose}
          className="text-text-muted hover:text-text-primary transition-colors p-0.5"
          aria-label="Close about panel"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Content */}
      <div className="px-4 py-3 space-y-3">

        {/* Photo + bio side by side */}
        <div className="flex gap-3 items-start">
          <div className="w-24 h-24 rounded-lg border border-border-gold overflow-hidden bg-navy-800 shrink-0">
            <img
              src="/aidedeq-team.png"
              alt="JoYi and Alison with horse statue"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-gold-400 mb-0.5">The Builders</h3>
            <p className="text-text-primary font-medium text-[11px] mb-0.5">JoYi Rhyss &amp; Alison Wagner</p>
            <p className="text-[10px] text-text-secondary leading-snug">MFers, moxie chicks doing mindfulness, forgiveness, &amp; attitudinal work through helpful techish tools. We need help please.</p>
          </div>
        </div>

        {/* Links */}
        <div className="flex flex-col items-center gap-1 text-[10px]">
          <div className="flex items-center gap-4">
            <a href="https://aidedEQ.com" target="_blank" rel="noopener noreferrer" className="text-gold-400 hover:text-gold-300 underline transition-colors">AIdedEQ.com</a>
            <a href="https://thepracticenter.org" target="_blank" rel="noopener noreferrer" className="text-gold-400 hover:text-gold-300 underline transition-colors">thepracticenter.org</a>
          </div>
          <a href="mailto:admin@thepracticenter.org" className="text-amber-300 hover:text-amber-200 underline transition-colors">admin@thepracticenter.org</a>
        </div>

      </div>
    </div>
  );
}
