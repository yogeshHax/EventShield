import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { PlusCircle, Sparkles } from 'lucide-react';
import { aiApi, eventsApi, getErrorMessage } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { Button, Field, PageHeader, inputCls } from '../components/common/ui';

const schema = z.object({
  name: z.string().min(2, 'Event name is required'),
  category: z.string().min(2),
  description: z.string().optional(),
  event_date: z.string().min(8, 'Pick an event date'),
  end_date: z.string().optional(),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
  expected_participants: z.coerce.number().int().min(1),
  venue_name: z.string().min(1, 'Venue name is required'),
  venue_capacity: z.coerce.number().int().min(1),
  rooms_count: z.coerce.number().int().min(1).max(200),
  organiser_name: z.string().optional(),
  organiser_email: z.string().optional(),
  organiser_phone: z.string().optional(),
  starter_template: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

export const CreateEventPage: React.FC = () => {
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { setActiveEventId, pushNotification } = useAppStore();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      category: 'Hackathon',
      event_date: '2027-04-10',
      end_date: '2027-04-10',
      start_time: '09:00',
      end_time: '19:00',
      expected_participants: 150,
      venue_capacity: 200,
      rooms_count: 4,
      starter_template: true,
    },
  });

  const handleAiExtract = async () => {
    if (aiPrompt.trim().length < 5) return;
    setAiLoading(true);
    setAiNote(null);
    try {
      const res = await aiApi.parseEvent(aiPrompt);
      if (!res.ai_available || !res.draft) {
        setAiNote(res.message || 'AI unavailable (deterministic mode). Fill fields manually below.');
      } else {
        const d = res.draft;
        if (typeof d.name === 'string') setValue('name', d.name);
        if (typeof d.category === 'string') setValue('category', d.category);
        if (typeof d.description === 'string') setValue('description', d.description);
        if (typeof d.expected_participants === 'number') setValue('expected_participants', d.expected_participants);
        if (typeof d.venue_capacity === 'number') setValue('venue_capacity', d.venue_capacity);
        if (typeof d.rooms_count === 'number') setValue('rooms_count', d.rooms_count);
        setAiNote('Structured event draft extracted by Gemini AI. Review and submit below.');
      }
    } catch (err) {
      setAiNote(getErrorMessage(err));
    } finally {
      setAiLoading(false);
    }
  };

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      const created = await eventsApi.create({
        ...values,
        end_date: values.end_date || null,
        status: 'planned',
      });
      await qc.invalidateQueries({ queryKey: ['events'] });
      setActiveEventId(created.id);
      pushNotification('Event created', `${created.name} is ready for modelling.`, 'success');
      navigate(`/app/events/${created.id}`);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        badge="New Digital Twin"
        title="Create Event"
        subtitle="Configure event parameters or optionally draft them in plain English with Gemini AI."
      />

      {/* Optional Gemini Natural Language Extractor */}
      <div className="panel-card border-[#C8794D]/35 p-5">
        <div className="mb-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#C8794D]">
          <Sparkles className="h-4 w-4" />
          Optional AI Assistant (Gemini)
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder='e.g. "Create a two-day technology hackathon for 150 participants, 30 teams, 8 mentors and 4 judges."'
            className={inputCls}
          />
          <Button type="button" variant="teal" onClick={handleAiExtract} disabled={aiLoading} className="shrink-0">
            <Sparkles className="h-4 w-4" />
            {aiLoading ? 'Extracting…' : 'Draft with AI'}
          </Button>
        </div>
        {aiNote && <p className="mt-2 text-xs text-[#C9A45C]">{aiNote}</p>}
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="panel-card space-y-5 p-6">
        {error && (
          <div className="rounded-lg border border-[#B5544B]/40 bg-[#B5544B]/10 px-3 py-2 text-xs text-[#ff8680]">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Event Name" error={errors.name?.message}>
            <input className={inputCls} placeholder="Campus Hack 2027" {...register('name')} />
          </Field>
          <Field label="Category" error={errors.category?.message}>
            <select className={inputCls} {...register('category')}>
              {['Hackathon', 'Technical Festival', 'Conference', 'Workshop', 'Summit', 'Concert', 'Exhibition', 'Sports'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Description">
          <textarea rows={3} className={inputCls} placeholder="Operational scope, tracks, critical systems…" {...register('description')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Start Date" error={errors.event_date?.message}>
            <input type="date" className={inputCls} {...register('event_date')} />
          </Field>
          <Field label="End Date">
            <input type="date" className={inputCls} {...register('end_date')} />
          </Field>
          <Field label="Start Time" error={errors.start_time?.message}>
            <input type="time" className={inputCls} {...register('start_time')} />
          </Field>
          <Field label="End Time" error={errors.end_time?.message}>
            <input type="time" className={inputCls} {...register('end_time')} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Venue Name" error={errors.venue_name?.message}>
            <input className={inputCls} placeholder="Innovation Block" {...register('venue_name')} />
          </Field>
          <Field label="Expected Participants" error={errors.expected_participants?.message}>
            <input type="number" className={inputCls} {...register('expected_participants')} />
          </Field>
          <Field label="Venue Capacity" error={errors.venue_capacity?.message}>
            <input type="number" className={inputCls} {...register('venue_capacity')} />
          </Field>
          <Field label="Rooms Count" error={errors.rooms_count?.message}>
            <input type="number" className={inputCls} {...register('rooms_count')} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Organiser Name">
            <input className={inputCls} {...register('organiser_name')} />
          </Field>
          <Field label="Organiser Email">
            <input type="email" className={inputCls} {...register('organiser_email')} />
          </Field>
          <Field label="Organiser Phone">
            <input className={inputCls} {...register('organiser_phone')} />
          </Field>
        </div>

        <label className="flex items-center gap-2.5 rounded-lg border border-[#718477]/35 bg-[#718477]/10 p-3 text-xs text-[#F4F0E8]">
          <input type="checkbox" className="accent-[#C8794D]" {...register('starter_template')} />
          Generate editable starter template (resources, backup generator, activities, dependencies &amp; ground-floor 3D layout)
        </label>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => navigate('/app/events')}>Cancel</Button>
          <Button type="submit" disabled={isSubmitting}>
            <PlusCircle className="h-4 w-4" />
            {isSubmitting ? 'Creating…' : 'Create Event'}
          </Button>
        </div>
      </form>
    </div>
  );
};
