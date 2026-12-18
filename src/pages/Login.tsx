import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Eye, EyeOff, Lock, MessageCircle, ShieldCheck, User, AlertCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Button, Field, inputClass } from '../components/ui';
import { ApiError } from '../lib/api';
import { BrandMark } from '../components/BrandMark';

const ADMIN_WHATSAPP = 'https://wa.me/923332288877';

export default function Login() {
  const { session, profile, loading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!loading && session && profile) {
    return <Navigate to={profile.role === 'admin' ? '/admin' : '/trainee'} replace />;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!username.trim()) {
      setError('Please enter your username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setBusy(true);
    try {
      await login(username.trim(), password, remember);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError(err instanceof Error ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-[#f3f7f4] px-4 py-8 dark:bg-slate-950 sm:px-6 lg:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute -left-40 -top-44 -z-10 h-[28rem] w-[28rem] rounded-full bg-emerald-200/50 blur-3xl dark:bg-emerald-900/20" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -right-40 -z-10 h-[32rem] w-[32rem] rounded-full bg-lime-200/40 blur-3xl dark:bg-lime-900/10" />

      <div className="grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-[0_28px_90px_-35px_rgba(20,60,38,0.28)] dark:border-slate-800 dark:bg-slate-900 lg:min-h-[620px] lg:grid-cols-[1.02fr_0.98fr]">
        <section className="relative flex min-h-64 flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0d542f] via-[#146c38] to-[#21834a] p-7 text-white sm:p-10 lg:min-h-full lg:p-12">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-20 h-72 w-72 rounded-full border border-white/10" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-6 h-44 w-44 rounded-full border border-white/10" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-20 h-80 w-80 rounded-full bg-white/[0.06]" />

          <div className="relative z-10 flex items-center gap-3">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white p-1.5 shadow-lg shadow-emerald-950/15">
              <BrandMark className="h-full w-full" />
            </span>
            <div>
              <p className="text-sm font-bold tracking-wide text-emerald-50">FIRST NOBLE STEP</p>
              <p className="text-xs font-medium text-emerald-100/80">Training Programme</p>
            </div>
          </div>

          <div className="relative z-10 mt-10 max-w-md lg:mt-0">
            <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-emerald-50 backdrop-blur-sm">
              <ShieldCheck className="h-4 w-4" /> Your learning portal
            </span>
            <h1 className="text-3xl font-black leading-tight tracking-tight sm:text-4xl lg:text-[2.65rem]">
              Learn, grow,
              <br />
              make an impact.
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-6 text-emerald-50/85 sm:text-base">
              Sign in to continue your training, keep up with assignments, and see your progress.
            </p>
          </div>

          <p className="relative z-10 mt-8 text-xs font-medium text-emerald-100/70 lg:mt-0">
            First Noble Step · Training Programme
          </p>
        </section>

        <section className="flex items-center justify-center p-6 sm:p-10 lg:p-12">
          <div className="w-full max-w-md">
            <div className="mb-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#146C38] dark:text-emerald-400">Trainee &amp; Admin Portal</p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">Welcome back</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
                Enter the username and password provided by your Admin Officer.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              <Field label="Username" required>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <input
                    className={`${inputClass} min-h-12 rounded-xl pl-11`}
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="Enter your username"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </div>
              </Field>

              <Field label="Password" required>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <input
                    className={`${inputClass} min-h-12 rounded-xl pl-11 pr-12`}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </Field>

              <label className="flex cursor-pointer items-center gap-3 rounded-xl px-1 py-1">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(event) => setRemember(event.target.checked)}
                  className="h-5 w-5 rounded-md border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  Remember me on this device
                </span>
              </label>

              <Button type="submit" size="lg" block loading={busy}>
                Sign in
              </Button>
            </form>

            <div className="mt-7 border-t border-slate-100 pt-5 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                No account? Your Admin Officer creates every trainee account.
              </p>
              <p className="mt-1 text-sm leading-6 text-slate-500 dark:text-slate-400">
                Ask them for your username and password. If you don’t have your password, contact the Admin Officer.
              </p>
              <a
                href={ADMIN_WHATSAPP}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-[#146C38] transition hover:border-emerald-300 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950"
              >
                <MessageCircle className="h-4 w-4" />
                Contact Admin Officer on WhatsApp
                <ArrowUpRight className="h-4 w-4" />
              </a>
              <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">+92 333 2888877</p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
