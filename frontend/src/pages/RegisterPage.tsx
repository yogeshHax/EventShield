import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { UserPlus } from 'lucide-react';
import { BrandLogo, Button, Field, inputCls } from '../components/common/ui';
import { authApi, getErrorMessage } from '../services/api';
import { useAppStore } from '../store/useAppStore';

const schema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  organisation: z.string().max(160).optional(),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

type FormValues = z.infer<typeof schema>;

export const RegisterPage: React.FC = () => {
  const [error, setError] = useState<string | null>(null);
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
      const res = await authApi.register({
        name: values.name,
        email: values.email,
        organisation: values.organisation || '',
        password: values.password,
      });
      setAuth(res.access_token, res.user);
      navigate('/app/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed'));
    }
  };

  return (
    <div className="blueprint-grid flex min-h-screen items-center justify-center bg-[#171918] px-4 py-12">
      <div className="panel-card w-full max-w-md p-8 shadow-panel">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/">
            <BrandLogo />
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-widest text-[#A6A398]">Register</span>
        </div>
        <h1 className="font-display text-2xl font-bold text-[#F4F0E8]">Create Organiser Account</h1>
        <p className="mt-1 text-sm text-[#A6A398]">Start modelling event venues, dependencies and resilience plans.</p>

        {error && (
          <div className="mt-4 rounded-lg border border-[#B5544B]/40 bg-[#B5544B]/10 px-3 py-2 text-xs text-[#ff8680]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <Field label="Full Name" error={errors.name?.message}>
            <input type="text" placeholder="Nitesh Kumar" className={inputCls} {...register('name')} />
          </Field>
          <Field label="Organisation (Optional)" error={errors.organisation?.message}>
            <input type="text" placeholder="Campus Ops Committee" className={inputCls} {...register('organisation')} />
          </Field>
          <Field label="Email" error={errors.email?.message}>
            <input type="email" placeholder="you@events.org" className={inputCls} {...register('email')} />
          </Field>
          <Field label="Password (8+ chars)" error={errors.password?.message}>
            <input type="password" placeholder="Strong password" className={inputCls} {...register('password')} />
          </Field>
          <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
            <UserPlus className="h-4 w-4" />
            {isSubmitting ? 'Creating account…' : 'Create Account'}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-[#A6A398]">
          Already registered?{' '}
          <Link to="/login" className="text-[#C8794D] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
};
