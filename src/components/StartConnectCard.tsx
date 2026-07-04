'use client';

import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import { useStaffStore } from '@/lib/useStaffStore';
import { LoggedInUser, StaffMember } from '@/lib/types';
import { getRoleConfig } from '@/lib/roles';
import { createClient } from '@/lib/supabase/client';
import { createOrganization, updateProfileOrg } from '@/lib/supabase/mutations';

interface StartConnectCardProps {
  onConnect: (user: LoggedInUser) => void;
  demoMode?: boolean;
  liveAdmin?: boolean;
  onEnableDemo?: () => void;
  onQuickSignIn?: () => void;
}

type Step = 'landing' | 'email-entry' | 'check-email' | 'org-setup' | 'name-entry' | 'pin-setup' | 'pin-entry';

export default function StartConnectCard({ onConnect, demoMode, liveAdmin, onEnableDemo, onQuickSignIn }: StartConnectCardProps) {
  const prefill = demoMode || liveAdmin;
  const [step, setStep] = useState<Step>(prefill ? 'name-entry' : 'landing');
  const { staff, setPin, findByName } = useStaffStore();

  // Email auth state
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSending, setEmailSending] = useState(false);

  // Org setup state
  const [orgName, setOrgName] = useState('');
  const [orgSetupError, setOrgSetupError] = useState('');
  const [orgCreating, setOrgCreating] = useState(false);

  // Name entry state — pre-filled in demo/liveAdmin mode
  const [firstName, setFirstName] = useState(demoMode ? 'Lauralani' : liveAdmin ? 'Admin' : '');
  const [lastName, setLastName] = useState(demoMode ? 'Reece' : liveAdmin ? 'User' : '');
  const [nameError, setNameError] = useState('');
  const [matchedMember, setMatchedMember] = useState<StaffMember | null>(null);

  // PIN state
  const [pinDigits, setPinDigits] = useState(['', '', '', '']);
  const [confirmDigits, setConfirmDigits] = useState(['', '', '', '']);
  const [pinError, setPinError] = useState('');

  // Refs for PIN auto-advance
  const pinRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const confirmRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];

  // Check for existing Supabase auth session on mount (handles magic link redirect)
  useEffect(() => {
    if (prefill) return; // Skip in demo/admin mode

    const supabase = createClient();
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        handleAuthenticatedUser(session.user.id, session.user.email || '');
      }
    });

    // Listen for auth state changes (magic link callback)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        handleAuthenticatedUser(session.user.id, session.user.email || '');
      }
    });

    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After Supabase auth, bridge to LoggedInUser
  const handleAuthenticatedUser = async (userId: string, userEmail: string) => {
    const supabase = createClient();

    // Check if profile exists — cast result to avoid RLS-typed `never`
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    const profile = data as { org_id: string | null; name: string; role: string } | null;

    if (profile && profile.org_id) {
      // Existing user with org — go straight to dashboard
      onConnect({
        staffId: userId,
        name: profile.name || userEmail.split('@')[0],
        role: (profile.role as LoggedInUser['role']) || 'ed',
        sessionCreatedAt: new Date().toISOString(),
      });
    } else if (profile && !profile.org_id) {
      // Profile exists but no org — show org setup
      setStep('org-setup');
    } else {
      // No profile at all — show org setup (profile will be created by DB trigger)
      setStep('org-setup');
    }
  };

  // Send magic link
  const handleEmailSubmit = async () => {
    if (!email.trim() || !email.includes('@')) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    setEmailSending(true);
    setEmailError('');

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: window.location.origin,
        },
      });

      if (error) {
        setEmailError(error.message);
        setEmailSending(false);
        return;
      }

      setStep('check-email');
    } catch {
      setEmailError('Something went wrong. Please try again.');
    } finally {
      setEmailSending(false);
    }
  };

  // Create organization
  const handleOrgSetup = async () => {
    if (!orgName.trim()) {
      setOrgSetupError('Please enter your organization name.');
      return;
    }
    setOrgCreating(true);
    setOrgSetupError('');

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setOrgSetupError('Authentication expired. Please sign in again.');
        setStep('landing');
        return;
      }

      // Create organization
      const slug = orgName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const orgId = await createOrganization(supabase, orgName.trim(), slug);

      if (!orgId) {
        setOrgSetupError('Could not create organization. Please try again.');
        setOrgCreating(false);
        return;
      }

      // Update profile with org_id and default ED role
      await updateProfileOrg(supabase, user.id, orgId, 'ed');

      // Connect to dashboard
      onConnect({
        staffId: user.id,
        name: user.email?.split('@')[0] || 'Admin',
        role: 'ed',
        sessionCreatedAt: new Date().toISOString(),
      });
    } catch {
      setOrgSetupError('Something went wrong. Please try again.');
    } finally {
      setOrgCreating(false);
    }
  };

  // Handle name submission (demo/PIN flow)
  const handleNameSubmit = () => {
    if (!firstName.trim() || !lastName.trim()) {
      setNameError('Please enter both first and last name.');
      return;
    }
    if (liveAdmin) {
      onConnect({
        staffId: 'admin',
        name: `${firstName.trim()} ${lastName.trim()}`,
        role: 'ed',
        sessionCreatedAt: new Date().toISOString(),
      });
      return;
    }
    const member = findByName(firstName, lastName);
    if (!member) {
      setNameError('Name not found. Check spelling or contact your administrator.');
      return;
    }
    setMatchedMember(member);
    setNameError('');
    setPinDigits(['', '', '', '']);
    setConfirmDigits(['', '', '', '']);
    setPinError('');

    if (member.pin) {
      if (demoMode) setPinDigits(['1', '2', '3', '4']);
      setStep('pin-entry');
    } else {
      setStep('pin-setup');
    }
  };

  // Handle PIN digit input with auto-advance
  const handlePinDigit = (index: number, value: string, digits: string[], setDigits: (d: string[]) => void, refs: React.RefObject<HTMLInputElement | null>[]) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const newDigits = [...digits];
    newDigits[index] = digit;
    setDigits(newDigits);
    setPinError('');

    if (digit && index < 3) {
      refs[index + 1].current?.focus();
    }
  };

  const handlePinKeyDown = (index: number, e: React.KeyboardEvent, digits: string[], setDigits: (d: string[]) => void, refs: React.RefObject<HTMLInputElement | null>[]) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      refs[index - 1].current?.focus();
      const newDigits = [...digits];
      newDigits[index - 1] = '';
      setDigits(newDigits);
    }
  };

  useEffect(() => {
    if (step === 'pin-setup' || step === 'pin-entry') {
      setTimeout(() => pinRefs[0].current?.focus(), 100);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const handlePinSetup = () => {
    if (!matchedMember) return;
    const pin = pinDigits.join('');
    const confirm = confirmDigits.join('');

    if (pin.length < 4) {
      setPinError('Please enter all 4 digits.');
      return;
    }
    if (pin !== confirm) {
      setPinError('PINs do not match. Please try again.');
      setConfirmDigits(['', '', '', '']);
      confirmRefs[0].current?.focus();
      return;
    }

    setPin(matchedMember.id, pin);
    setMatchedMember({ ...matchedMember, pin });
    setPinDigits(['', '', '', '']);
    setPinError('');
    setStep('pin-entry');
  };

  const handlePinEntry = () => {
    if (!matchedMember) return;
    const pin = pinDigits.join('');

    if (pin.length < 4) {
      setPinError('Please enter all 4 digits.');
      return;
    }
    if (pin !== matchedMember.pin) {
      setPinError('Incorrect PIN. Please try again.');
      setPinDigits(['', '', '', '']);
      pinRefs[0].current?.focus();
      return;
    }

    onConnect({
      staffId: matchedMember.id,
      name: matchedMember.name,
      role: matchedMember.role,
      sessionCreatedAt: new Date().toISOString(),
    });
  };

  const renderPinInputs = (digits: string[], setDigits: (d: string[]) => void, refs: React.RefObject<HTMLInputElement | null>[], label: string) => (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-2 text-center">
        {label}
      </label>
      <div className="flex gap-2 justify-center">
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={refs[i]}
            type="text"
            inputMode="numeric"
            maxLength={1}
            value={digit}
            onChange={(e) => handlePinDigit(i, e.target.value, digits, setDigits, refs)}
            onKeyDown={(e) => handlePinKeyDown(i, e, digits, setDigits, refs)}
            className="input-navy w-12 h-14 text-center text-xl font-mono font-bold tracking-wider"
            aria-label={`${label} digit ${i + 1}`}
          />
        ))}
      </div>
    </div>
  );

  // ── Step: Landing ────────────────────────────────────────
  if (step === 'landing') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-deep">
        <div className="max-w-md w-full mx-4 text-center">
          <div className="mb-10 flex justify-center">
            <div className="logo-glow inline-block">
              <Image
                src="/fieldvoices-logo.png"
                alt="FieldVoices"
                width={465}
                height={187}
                className="mx-auto"
                priority
                unoptimized
              />
            </div>
          </div>
          <p className="text-text-secondary text-sm leading-relaxed mb-10 max-w-xs mx-auto">
            Turns feedback into themes, themes into shared action, and shared action into trust.
          </p>
          <button
            onClick={onQuickSignIn || (() => setStep('email-entry'))}
            className="btn-gold w-full max-w-xs mx-auto py-3.5 px-8 rounded-lg text-sm block"
          >
            Sign In
          </button>
          {onEnableDemo && (
            <button
              onClick={onEnableDemo}
              className="w-full max-w-xs mx-auto mt-3 py-3 px-8 rounded-lg text-sm block border border-border-subtle text-text-secondary hover:text-gold-400 hover:border-gold-500/40 transition-all"
            >
              Explore the Demo
            </button>
          )}
          <p className="mt-6 text-center text-xs text-text-muted">
            Mission2Impact Library
          </p>
        </div>
      </div>
    );
  }

  // ── Step: Email Entry (magic link) ───────────────────────
  if (step === 'email-entry') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-deep p-4">
        <div className="card-surface max-w-md w-full overflow-hidden">
          <div className="px-6 py-5 border-b border-border-subtle text-center">
            <h1 className="text-lg font-bold text-text-primary mb-1">Sign in to FieldVoices</h1>
            <p className="text-xs text-text-muted">We&apos;ll send you a magic link — no password needed</p>
          </div>

          <div className="p-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-2">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setEmailError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') handleEmailSubmit(); }}
                placeholder="you@yourorg.org"
                className="input-navy w-full px-4 py-3 text-sm"
                autoFocus
                autoComplete="email"
              />
            </div>

            {emailError && (
              <div className="rounded-lg bg-alert-rose/10 border border-alert-rose/20 p-3">
                <p className="text-xs text-alert-rose">{emailError}</p>
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => { setStep('landing'); setEmail(''); setEmailError(''); }}
                className="px-4 py-2.5 text-xs text-text-muted hover:text-text-primary transition-colors"
              >
                &larr; Back
              </button>
              <button
                onClick={handleEmailSubmit}
                disabled={!email.trim() || emailSending}
                className="btn-gold flex-1 py-2.5 rounded-lg text-sm disabled:opacity-30 disabled:cursor-not-allowed"
              >
                {emailSending ? 'Sending...' : 'Send Magic Link'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Step: Check Email ────────────────────────────────────
  if (step === 'check-email') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-deep p-4">
        <div className="card-surface max-w-md w-full overflow-hidden">
          <div className="px-6 py-8 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-gold-500/10 border border-gold-500/20 flex items-center justify-center">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gold-400">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="M22 7l-10 7L2 7" />
              </svg>
            </div>
            <h1 className="text-lg font-bold text-text-primary">Check your email</h1>
            <p className="text-sm text-text-secondary max-w-sm mx-auto">
              We sent a magic link to <span className="text-text-primary font-medium">{email}</span>.
              Click the link in the email to sign in.
            </p>
            <p className="text-xs text-text-muted">
              Didn&apos;t get it? Check your spam folder, or try again.
            </p>
            <div className="flex gap-3 justify-center pt-2">
              <button
                onClick={() => { setStep('email-entry'); setEmailError(''); }}
                className="px-5 py-2 rounded-lg text-sm border border-border-subtle text-text-secondary hover:text-gold-400 hover:border-gold-500/40 transition-all"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Step: Org Setup (first-time user) ────────────────────
  if (step === 'org-setup') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-deep p-4">
        <div className="card-surface max-w-md w-full overflow-hidden">
          <div className="px-6 py-5 border-b border-border-subtle text-center">
            <h1 className="text-lg font-bold text-text-primary mb-1">Set up your organization</h1>
            <p className="text-xs text-text-muted">Just one thing to get started</p>
          </div>

          <div className="p-6 space-y-4">
            <div>
              <label htmlFor="org-name" className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-2">
                Organization Name
              </label>
              <input
                id="org-name"
                type="text"
                value={orgName}
                onChange={(e) => { setOrgName(e.target.value); setOrgSetupError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') handleOrgSetup(); }}
                placeholder="Your nonprofit name"
                className="input-navy w-full px-4 py-3 text-sm"
                autoFocus
              />
            </div>

            {orgSetupError && (
              <div className="rounded-lg bg-alert-rose/10 border border-alert-rose/20 p-3">
                <p className="text-xs text-alert-rose">{orgSetupError}</p>
              </div>
            )}

            <button
              onClick={handleOrgSetup}
              disabled={!orgName.trim() || orgCreating}
              className="btn-gold w-full py-2.5 rounded-lg text-sm disabled:opacity-30 disabled:cursor-not-allowed"
            >
              {orgCreating ? 'Creating...' : 'Get Started'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Step: Name Entry (demo/PIN mode) ─────────────────────
  if (step === 'name-entry') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-deep p-4">
        <div className="card-surface max-w-md w-full overflow-hidden">
          <div className="px-6 py-5 border-b border-border-subtle text-center">
            <h1 className="text-lg font-bold text-text-primary mb-1">Welcome to FieldVoices</h1>
            <p className="text-xs text-text-muted">Enter your name to sign in</p>
          </div>

          <div className="p-6 space-y-4">
            <div>
              <label htmlFor="first-name" className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-2">
                First Name
              </label>
              <input
                id="first-name"
                type="text"
                value={firstName}
                onChange={(e) => { setFirstName(e.target.value); setNameError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') document.getElementById('last-name')?.focus(); }}
                placeholder="Your first name"
                className="input-navy w-full px-4 py-3 text-sm"
                autoFocus
                autoComplete="given-name"
              />
            </div>
            <div>
              <label htmlFor="last-name" className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-2">
                Last Name
              </label>
              <input
                id="last-name"
                type="text"
                value={lastName}
                onChange={(e) => { setLastName(e.target.value); setNameError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') handleNameSubmit(); }}
                placeholder="Your last name"
                className="input-navy w-full px-4 py-3 text-sm"
                autoComplete="family-name"
              />
            </div>

            {nameError && (
              <div className="rounded-lg bg-alert-rose/10 border border-alert-rose/20 p-3">
                <p className="text-xs text-alert-rose">{nameError}</p>
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => { setStep('landing'); setFirstName(''); setLastName(''); setNameError(''); }}
                className="px-4 py-2.5 text-xs text-text-muted hover:text-text-primary transition-colors"
              >
                &larr; Back
              </button>
              <button
                onClick={handleNameSubmit}
                disabled={!firstName.trim() || !lastName.trim()}
                className="btn-gold flex-1 py-2.5 rounded-lg text-sm disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Continue
              </button>
            </div>
          </div>

          {staff.length === 0 && (
            <div className="px-6 pb-4">
              <p className="text-xs text-text-muted text-center">
                No team members configured yet. Add staff in Settings first.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Step: PIN Setup (first-time user) ─────────────────────
  if (step === 'pin-setup' && matchedMember) {
    const pinComplete = pinDigits.every((d) => d !== '');
    const confirmComplete = confirmDigits.every((d) => d !== '');
    const role = getRoleConfig(matchedMember.role);

    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-deep p-4">
        <div className="card-surface max-w-md w-full overflow-hidden">
          <div className="px-6 py-5 border-b border-border-subtle text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-navy-800 border-2 border-border-gold flex items-center justify-center">
              <span className="text-base font-bold text-gold-500">
                {matchedMember.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
              </span>
            </div>
            <h1 className="text-lg font-bold text-text-primary">
              Welcome, {matchedMember.name.split(' ')[0]}!
            </h1>
            <p className="text-xs text-gold-400">{role.label}</p>
            <p className="text-xs text-text-muted mt-1">Set up your PIN for quick sign-in</p>
          </div>

          <div className="p-6 space-y-5">
            {renderPinInputs(pinDigits, setPinDigits, pinRefs, 'Create your 4-digit PIN')}
            {renderPinInputs(confirmDigits, setConfirmDigits, confirmRefs, 'Confirm PIN')}

            {pinError && (
              <p className="text-xs text-alert-rose text-center">{pinError}</p>
            )}

            <div className="flex gap-3 pt-1">
              <button
                onClick={() => { setStep('name-entry'); setMatchedMember(null); }}
                className="px-4 py-2.5 text-xs text-text-muted hover:text-text-primary transition-colors"
              >
                &larr; Back
              </button>
              <button
                onClick={handlePinSetup}
                disabled={!pinComplete || !confirmComplete}
                className="btn-gold flex-1 py-2.5 rounded-lg text-sm disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Set PIN
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Step: PIN Entry (returning user) ──────────────────────
  if (step === 'pin-entry' && matchedMember) {
    const pinComplete = pinDigits.every((d) => d !== '');
    const role = getRoleConfig(matchedMember.role);

    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-deep p-4">
        <div className="card-surface max-w-md w-full overflow-hidden">
          <div className="px-6 py-5 border-b border-border-subtle text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-navy-800 border-2 border-border-gold flex items-center justify-center">
              <span className="text-base font-bold text-gold-500">
                {matchedMember.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
              </span>
            </div>
            <h1 className="text-lg font-bold text-text-primary">
              Welcome back, {matchedMember.name.split(' ')[0]}
            </h1>
            <p className="text-xs text-gold-400">{role.label}</p>
          </div>

          <div className="p-6 space-y-4">
            {renderPinInputs(pinDigits, setPinDigits, pinRefs, 'Enter your PIN')}

            {pinError && (
              <p className="text-xs text-alert-rose text-center">{pinError}</p>
            )}

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => { setStep('name-entry'); setMatchedMember(null); setPinDigits(['', '', '', '']); setPinError(''); }}
                className="px-4 py-2.5 text-xs text-text-muted hover:text-text-primary transition-colors"
              >
                &larr; Back
              </button>
              <button
                onClick={handlePinEntry}
                disabled={!pinComplete}
                className="btn-gold flex-1 py-2.5 rounded-lg text-sm disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Sign In
              </button>
            </div>

            <p className="text-xs text-text-muted text-center">
              Forgot your PIN? Contact your administrator to reset it.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Fallback — should not reach here
  return null;
}
