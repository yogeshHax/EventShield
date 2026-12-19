import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Play, LogIn } from 'lucide-react';
import { BrandLogo, Button, Field, inputCls } from '../components/common/ui';
import { authApi, getErrorMessage } from '../services/api';
import { useAppStore } from '../store/useAppStore';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type FormValues = z.infer<typeof schema>;

export const LoginPage: React.FC = () => {
  const [error, setError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const setAuth = useAppStore((s) => s.setAuth);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      const res = await authApi.login(values.email, values.password);
      setAuth(res.access_token, res.user);
      navigate('/app/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Invalid email or password'));
    }
  };

  const handleDemo = async () => {
    setDemoLoading(true);
    setError(null);
    try {
      const res = await authApi.demo();
      setAuth(res.access_token, res.user);
      navigate('/app/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Demo access failed'));
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="blueprint-grid flex min-h-screen items-center justify-center bg-[#171918] px-4 py-12">
      <div className="panel-card w-full max-w-md p-8 shadow-panel">
        <div className="mb-6 flex justify-between items-center">
          <Link to="/">
            <BrandLogo />
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-widest text-[#A6A398]">Auth Portal</span>
        </div>
        <h1 className="font-display text-2xl font-bold text-[#F4F0E8]">Sign in to Command Centre</h1>
        <p className="mt-1 text-sm text-[#A6A398]">Access your events, digital twins and failure simulations.</p>

        {error && (
          <div className="mt-4 rounded-lg border border-[#B5544B]/40 bg-[#B5544B]/10 px-3 py-2 text-xs text-[#ff8680]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <Field label="Email" error={errors.email?.message}>
            <input type="email" placeholder="organiser@events.org" className={inputCls} {...register('email')} />
          </Field>
          <Field label="Password" error={errors.password?.message}>
            <input type="password" placeholder="••••••••" className={inputCls} {...register('password')} />
          </Field>
          <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
            <LogIn className="h-4 w-4" />
            {isSubmitting ? 'Signing in…' : 'Sign In'}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3 text-[11px] font-mono uppercase text-[#A6A398]">
          <div className="h-px flex-1 bg-[#A6A398]/25" />
          or
          <div className="h-px flex-1 bg-[#A6A398]/25" />
        </div>

        <Button variant="teal" className="w-full" onClick={handleDemo} disabled={demoLoading}>
          <Play className="h-4 w-4" />
          {demoLoading ? 'Launching TECHFEST 2027…' : 'Try Live Demo (No Password Needed)'}
        </Button>

        <p className="mt-6 text-center text-xs text-[#A6A398]">
          New organiser?{' '}
          <Link to="/register" className="text-[#C8794D] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
};
