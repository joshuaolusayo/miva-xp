'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { GraduationCap, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { LoginBrandPanel } from '@/components/auth/login-brand-panel';
import { api, ApiError } from '@/lib/api-client';
import { useAuthStore, type PortalUser } from '@/store/auth-store';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});
type FormValues = z.infer<typeof schema>;

const darkFieldClass =
  'h-11 bg-white/[0.06] border-white/15 text-white placeholder:text-white/35 focus-visible:ring-accent focus-visible:ring-offset-0 focus-visible:border-accent/50';

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    setServerError(null);
    setSubmitting(true);
    try {
      const result = await api.post<{ accessToken: string; user: PortalUser }>('/auth/login', values);
      setAuth({ user: result.user, accessToken: result.accessToken });
      const returnUrl = searchParams.get('returnUrl');
      router.replace(returnUrl && returnUrl.startsWith('/') ? returnUrl : '/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-primary">
      {/* Left: form panel */}
      <div className="flex w-full flex-col justify-center px-6 py-12 sm:px-12 lg:w-[46%] lg:px-16 xl:px-20">
        <div className="mx-auto w-full max-w-sm">
          <div className="flex items-center gap-3 mb-12">
            <div
              className="h-11 w-11 flex items-center justify-center rounded-2xl flex-shrink-0"
              style={{ background: 'rgba(189,158,127,0.15)', border: '1px solid rgba(189,158,127,0.3)' }}
            >
              <GraduationCap className="h-5 w-5 text-accent" />
            </div>
            <div>
              <p className="text-white font-bold text-[15px] leading-tight tracking-tight">MIVA CBT Platform</p>
              <p className="text-accent text-[10px] uppercase tracking-[0.2em] font-bold">Management Portal</p>
            </div>
          </div>

          <h1 className="text-white text-[28px] font-bold tracking-tight mb-2">Welcome back</h1>
          <p className="text-white/45 text-sm mb-10">Sign in to manage centres, examinations, and platform users.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-white/70 text-xs font-medium">
                Email address
              </Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@miva.university"
                className={darkFieldClass}
                {...register('email')}
              />
              {errors.email && <p className="text-xs text-red-300">{errors.email.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-white/70 text-xs font-medium">
                Password
              </Label>
              <PasswordInput
                id="password"
                autoComplete="current-password"
                className={darkFieldClass}
                {...register('password')}
              />
              {errors.password && <p className="text-xs text-red-300">{errors.password.message}</p>}
            </div>
            {serverError && (
              <p className="text-sm text-red-200 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2.5">
                {serverError}
              </p>
            )}
            <Button type="submit" variant="accent" size="lg" className="w-full font-bold" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign in
            </Button>
          </form>

          <p className="text-white/30 text-xs mt-10 text-center">
            Examination &amp; CBT Centre Management Platform &middot; MIVA University
          </p>
        </div>
      </div>

      <LoginBrandPanel />
    </div>
  );
}
