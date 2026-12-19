import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowRight, Play, RotateCcw } from 'lucide-react';
import AsciiVenuePanel from '../components/landing/AsciiVenuePanel';
import { CircularTypography } from '../components/common/CircularTypography';
import { ensureDemoSession } from '../hooks/useDemoSession';
import { useLandingSnapshot } from '../hooks/useLandingSnapshot';
import { usePreviewSimulation } from '../hooks/usePreviewSimulation';
import { getErrorMessage } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { EASE_OUT } from '../motion';

const KICKER = 'font-mono text-[10px] uppercase tracking-[0.26em]';

const Reveal: React.FC<{ children: React.ReactNode; delay?: number; className?: string }> = ({
  children,
  delay = 0,
  className,
}) => (
  <motion.div
    className={className}
    initial={{ opacity: 0, y: 16 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: '-70px' }}
    transition={{ duration: 0.5, ease: EASE_OUT, delay }}
  >
    {children}
  </motion.div>
);

/** Small ASCII diagram block: lines prefixed with "#" (muted), "!" (critical) or ">" (accent). */
const AsciiDiagram: React.FC<{ lines: string[]; className?: string }> = ({ lines, className }) => (
  <pre
    className={`max-w-full select-none overflow-x-auto whitespace-pre font-mono text-[10.5px] leading-[1.35] sm:text-[11px] ${className ?? ''}`}
    aria-hidden="true"
  >
    {lines.map((raw, i) => {
      const mark = raw[0];
      const text = raw.slice(1);
      const color = mark === '#' ? '#717871' : mark === '!' ? '#B5544B' : mark === '>' ? '#C8794D' : '#b8beb5';
      return (
        <div key={i} style={{ color }}>
          {text}
        </div>
      );
    })}
  </pre>
);

const NAV_LINKS = [
  { href: '#overview', label: 'Overview' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#simulation', label: 'Simulation' },
];

const STAGES = [
  {
    n: '01',
    code: 'MODEL',
    title: 'Model',
    subtitle: 'Build the digital twin',
    body: 'Give the event a spatial body. Rooms and floors, power, bandwidth, water, equipment, staff and every session on the programme become one connected model.',
    points: ['Floor plans measured in metres', 'Resources tracked by unit', 'Dependencies mapped link by link'],
    diagram: [
      '#   +----------------+',
      '    |   MAIN HALL    |',
      '    |  [STAGE]       |',
      '    +--------+-------+',
      '#            | conduit',
      '    +--------+-------+',
      '    |  POWER + NET   |',
      '    +----------------+',
    ],
  },
  {
    n: '02',
    code: 'DISRUPT',
    title: 'Disrupt',
    subtitle: 'Introduce a failure',
    body: 'Remove a room, cut the fibre link, fail the mains supply or shorten a delivery. The simulation engine propagates impact through the exact dependency graph that you built.',
    points: ['Loss, shortage and unavailability', 'Impact strength and duration weighted', 'Rooms, resources and sessions resolved'],
    diagram: [
      '    INTERNET CONNECTION',
      '        ! fails',
      '        +--> Registration computers  # 90%',
      '        +--> Coding Hackathon        ! 100%',
      '        +--> Tech Talks              ! 80%',
      '        +--> Esports Showcase        ! 100%',
      '#      offline-capable sessions stay green',
    ],
  },
  {
    n: '03',
    code: 'RECOVER',
    title: 'Recover',
    subtitle: 'Find a feasible arrangement',
    body: 'Check which standby backups actually exist. Validate alternative rooms against capacity, availability, equipment, staff, schedule conflicts and activity order before anything moves.',
    points: ['Feasible relocation and rescheduling', 'Standby backup activation', 'Apply, verify and restore the baseline'],
    diagram: [
      '    Coding Hackathon          10:00 - 17:00',
      '    Seminar Hall A                  ! blocked',
      '            |',
      '            +--> reschedule 10:30 - 17:30',
      '                 same room, 30 min shift',
      '#      backup: Backup 4G internet link (150 Mbps)',
      '#      result: impact falls, resilience recovers',
    ],
  },
];

const SYSTEMS = [
  {
    id: 'spatial',
    n: '01',
    name: 'Spatial intelligence',
    tag: 'VENUE / GEOMETRY',
    description:
      'Rooms, floors, doors and equipment placements are measured in metres and kept in one consistent venue model. The 2D editor and the 3D twin read the same persisted layout.',
    diagram: [
      '# L0 / 64.0 x 42.0 M',
      '  +----------------------+------+',
      '  |    MAIN AUDITORIUM   |      |',
      '  |  28.0 x 22.0 M       |ATRIUM|',
      '  +----------------------+      |',
      '  +---------+ +--------+ |      |',
      '  |  REG    | | MEDICAL| +------+',
      '  +---------+ +--------+ | FOOD |',
      '                         +------+',
    ],
  },
  {
    id: 'resource',
    n: '02',
    name: 'Resource intelligence',
    tag: 'SUPPLY / DEMAND',
    description:
      'Electricity, bandwidth, water, meals, equipment and people are tracked in their own units. EVENTSHIELD compares available supply, allocated stock and required demand per item.',
    diagram: [
      '# UNIT-SPECIFIC SUPPLY',
      '  ELECTRICITY   1000 kW   ########## 100%',
      '  INTERNET       600 Mbps #######...  88%',
      '  WATER         2500 L    #####.....  63%',
      '  FOOD          1200 meal #######...  80%',
      '  STAFF           30 ppl  ########..  83%',
      '# shortages stay visible in their own units',
    ],
  },
  {
    id: 'dependency',
    n: '03',
    name: 'Dependency intelligence',
    tag: 'GRAPH / EXPOSURE',
    description:
      'Infrastructure supports equipment, equipment supports sessions. EVENTSHIELD builds the directed graph, finds single points of failure, critical paths and cycles.',
    diagram: [
      '  [MAIN POWER] --1.0--> [SOUND SYSTEM]',
      '       |                      |',
      '       | 0.9                  | 0.9',
      '       v                      v',
      '  [KEYNOTE] -----------> [CULTURAL NIGHT]',
      '  [MAIN AUDITORIUM] --1.0--> [KEYNOTE]',
      '# 36 edges / strengths / critical paths',
    ],
  },
  {
    id: 'temporal',
    n: '04',
    name: 'Temporal intelligence',
    tag: 'TIME / ORDER',
    description:
      'The scheduler respects the event window, room capacity, attendance, overlaps, precedence links and shared equipment or personnel limits when it proposes a revised programme.',
    diagram: [
      '# L0 09:00                13:00                19:00',
      '  INAUG  ######',
      '  KEYNOTE    ######',
      '  CODING     ####################',
      '  LUNCH                ######',
      '  PITCH                      ######',
      '  CULTURAL                        ######',
      '# precedes links and room capacity enforced',
    ],
  },
  {
    id: 'failure',
    n: '05',
    name: 'Failure simulation',
    tag: 'FAULT / CASCADE',
    description:
      'Fail one resource or several at once. Impact moves through dependencies with strength and duration; unaffected activities remain untouched and standby backups are evaluated honestly.',
    diagram: [
      '  TARGET   Main electricity supply',
      '    ! FAIL 100%',
      '    +--> Stage lighting          100%',
      '    +--> Sound system            100%',
      '    +--> Inauguration Ceremony   90%',
      '    +--> Keynote: Future of AI  100%',
      '  BACKUP   Backup generator 850 kW / standby',
    ],
  },
  {
    id: 'recovery',
    n: '06',
    name: 'Recovery planning',
    tag: 'RECOVERY / PLAN',
    description:
      'Activate verified backups, move sessions into rooms that exist and fit, or shift times without breaking order. Rejected options are discarded, not hidden, and an applied plan can be restored.',
    diagram: [
      '  CHECK    room capacity / availability',
      '  CHECK    equipment & staff limits',
      '  CHECK    schedule overlaps & precedes',
      '  APPLY    database + 3D twin + schedule',
      '  VERIFY   conflict guard before write',
      '  RESTORE  original activities & backups',
      '# no silent double-booking',
    ],
  },
];

const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { snapshot, isLoading, isError, error, refetch } = useLandingSnapshot();
  const setEntering = useAppStore((s) => s.setEntering);
  const activeEventId = useAppStore((s) => s.activeEventId);
  const setActiveEventId = useAppStore((s) => s.setActiveEventId);
  const [enteringBusy, setEnteringBusy] = useState(false);
  const [enterError, setEnterError] = useState<string | null>(null);
  const [activeSystem, setActiveSystem] = useState(0);

  const heroSimulation = usePreviewSimulation(snapshot?.event.id ?? null);

  useEffect(() => {
    if (snapshot && (!activeEventId || !snapshot.events.some((e) => e.id === activeEventId))) {
      setActiveEventId(snapshot.event.id);
    }
  }, [snapshot, activeEventId, setActiveEventId]);

  const stats = useMemo(() => {
    if (!snapshot) return null;
    const liveRooms = snapshot.venue.rooms.filter((r) => r.room_type !== 'corridor');
    return {
      rooms: liveRooms.length,
      floors: snapshot.venue.floors.length,
      resources: snapshot.resources.length,
      links: snapshot.dependencies.length,
      activities: snapshot.activities.length,
      objects: snapshot.venue.objects.length,
    };
  }, [snapshot]);

  const enterWorkspace = async (e?: React.MouseEvent) => {
    e?.preventDefault();
    if (enteringBusy) return;
    setEnteringBusy(true);
    setEnterError(null);
    setEntering(true);
    try {
      await ensureDemoSession();
      const targetEventId = useAppStore.getState().activeEventId ?? snapshot?.event.id ?? null;
      if (targetEventId) setActiveEventId(targetEventId);
      await new Promise((resolve) => window.setTimeout(resolve, 540));
      navigate('/app/digital-twin');
      window.setTimeout(() => setEntering(false), 640);
    } catch (err) {
      setEntering(false);
      setEnterError(getErrorMessage(err, 'Could not open the workspace. Check that the backend is running.'));
    } finally {
      setEnteringBusy(false);
    }
  };

  const scrollToSimulation = () => {
    document.getElementById('simulation')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const activeSystemData = SYSTEMS[activeSystem];

  return (
    <div id="overview" className="min-h-screen bg-[#F1EEE6] text-[#171918]">
      {/* Minimal top navigation */}
      <header className="sticky top-0 z-40 border-b border-[#171918]/12 bg-[#F1EEE6]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
          <a href="#overview" className="group flex items-center gap-3" aria-label="EVENTSHIELD overview">
            <span className="flex h-8 items-center border border-[#171918] px-1.5 font-mono text-[10px] font-bold tracking-[0.08em] text-[#171918] transition-colors group-hover:bg-[#171918] group-hover:text-[#F1EEE6]">
              [ES]
            </span>
            <span className="leading-none">
              <span className="block font-sans text-[13px] font-extrabold tracking-[0.2em] text-[#171918]">
                EVENT<span className="text-[#C8794D]">SHIELD</span>
              </span>
              <span className="mt-1 hidden font-mono text-[8px] uppercase tracking-[0.24em] text-[#171918]/50 sm:block">
                Event Resilience System / 001
              </span>
            </span>
          </a>
          <nav className="hidden items-center gap-7 md:flex" aria-label="Homepage navigation">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="group relative py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[#171918]/65 transition-colors hover:text-[#171918]"
              >
                {link.label}
                <span className="absolute -bottom-0.5 left-0 h-px w-0 bg-[#C8794D] transition-all duration-300 group-hover:w-full" />
              </a>
            ))}
          </nav>
          <button
            type="button"
            onClick={enterWorkspace}
            disabled={enteringBusy}
            className="inline-flex items-center gap-2 border border-[#171918] bg-[#171918] px-3.5 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#F1EEE6] transition-colors hover:bg-[#C8794D] hover:text-[#171918] active:translate-y-px disabled:opacity-60"
          >
            Enter workspace
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* HERO — editorial left / ASCII right */}
      <section className="grid min-h-[calc(100vh-4rem)] border-b border-[#171918]/15 lg:grid-cols-[46fr_54fr]">
        <div className="cream-grain relative flex flex-col justify-between gap-10 overflow-hidden px-5 py-10 sm:px-8 lg:px-10 lg:py-12 xl:px-14">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[#171918]/10" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#171918]/15 pb-4">
              <div className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 bg-[#C8794D]" />
                <span className={`${KICKER} text-[#171918]/70`}>Event Resilience System / 001</span>
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-[#171918]/45">Demo Workspace · Open Access</span>
            </div>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE_OUT }}
              className="mt-8 font-display text-[clamp(3.1rem,6.1vw,5.9rem)] leading-[0.9] tracking-[-0.025em] text-[#171918]"
            >
              Every event
              <br />
              has a breaking
              <br />
              <span className="text-[#C8794D]">point.</span>
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: EASE_OUT, delay: 0.12 }}
              className="mt-5 max-w-lg font-display text-[clamp(1.55rem,2.6vw,2.45rem)] leading-[1.04] text-[#171918]/78"
            >
              Find it before the event does.
            </motion.p>
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: EASE_OUT, delay: 0.2 }}
              className="mt-6 max-w-md text-[14px] leading-relaxed text-[#171918]/68 sm:text-[15px]"
            >
              Model your venue. Test your resources. Simulate failures. Discover whether your event can survive them.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE_OUT, delay: 0.28 }}
              className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center"
            >
              <button
                type="button"
                onClick={enterWorkspace}
                disabled={enteringBusy}
                data-testid="hero-enter-workspace"
                className="group inline-flex items-center gap-3 border border-[#171918] bg-[#171918] px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F1EEE6] transition-all duration-200 hover:bg-[#C8794D] hover:text-[#171918] active:translate-y-px disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                {enteringBusy ? 'Opening workspace…' : 'Enter EVENTSHIELD'}
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </button>
              <button
                type="button"
                onClick={scrollToSimulation}
                className="group inline-flex items-center gap-2 border-b border-[#171918]/30 px-1 py-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[#171918]/75 transition-colors hover:border-[#C8794D] hover:text-[#171918]"
              >
                Explore the simulation
                <ArrowDown className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-y-0.5" />
              </button>
            </motion.div>

            {(enterError || isError) && (
              <div className="mt-4 max-w-md border-l-2 border-[#B5544B] bg-[#B5544B]/[0.07] px-3 py-2 text-xs text-[#7c3530]" role="alert">
                {enterError || getErrorMessage(error, 'The demo workspace could not load.')}{' '}
                {isError && !enterError && (
                  <button type="button" onClick={() => refetch()} className="underline underline-offset-2">
                    Retry
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Compact technical details */}
          <div>
            <div className="grid grid-cols-2 border-y border-[#171918]/15 sm:grid-cols-4">
              {[
                { k: 'Rooms / floors', v: stats ? `${stats.rooms} / ${stats.floors}` : '— / —' },
                { k: 'Resources', v: stats ? `${stats.resources}` : '—' },
                { k: 'Sessions', v: stats ? `${stats.activities}` : '—' },
                { k: 'Dependency links', v: stats ? `${stats.links}` : '—' },
              ].map((item, i) => (
                <div
                  key={item.k}
                  className={`px-3 py-3 first:pl-0 ${i < 3 ? 'border-r border-[#171918]/12' : ''} ${i === 1 ? 'sm:border-r' : ''}`}
                >
                  <div className="font-mono text-[8px] uppercase tracking-[0.18em] text-[#171918]/50">{item.k}</div>
                  <div className="mt-1 font-display text-[22px] leading-none tabular-nums text-[#171918]">{item.v}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-[#171918]/50">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#718477]" />
                {isLoading ? 'Loading demo workspace…' : snapshot ? `${snapshot.event.name} · Fictional sample data` : 'Demo workspace'}
              </span>
              <span>No sign-in required</span>
            </div>
          </div>
        </div>

        {/* Right visual area */}
        <div className="relative flex flex-col justify-center overflow-hidden bg-[#171918] px-4 py-7 text-[#F4F0E8] sm:px-6 lg:px-8 lg:py-10">
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <CircularTypography
              className="spin-slow max-w-none"
              size={880}
              tone="light"
              opacity={0.055}
              text="EVENTSHIELD · SPATIAL RESILIENCE · MODEL · DISRUPT · RECOVER · "
            />
          </div>
          <div className="relative">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="font-mono text-[9px] uppercase tracking-[0.26em] text-[#C8794D]">ASCII architectural twin</div>
                <div className="mt-1 font-display text-[26px] leading-none text-[#F4F0E8] sm:text-[30px]">
                  {snapshot ? snapshot.event.venue_name || snapshot.event.name : 'Event venue model'}
                </div>
              </div>
              <div className="text-right font-mono text-[8px] uppercase leading-relaxed tracking-[0.16em] text-[#A6A398]">
                <div>Derived from live event data</div>
                <div>
                  {snapshot && snapshot.venue.floors[0]
                    ? `${snapshot.venue.floors[0].width_m.toFixed(1)} × ${snapshot.venue.floors[0].depth_m.toFixed(1)} m · ${snapshot.venue.objects.length} objects`
                    : 'connecting to model…'}
                </div>
              </div>
            </div>

            <AsciiVenuePanel
              snapshot={snapshot}
              loading={isLoading}
              loadError={isError ? getErrorMessage(error, 'Could not load the demo workspace.') : null}
              onRetry={() => refetch()}
              simulation={heroSimulation.simulation}
              targetId={heroSimulation.targetId}
              running={heroSimulation.running}
              simError={heroSimulation.error}
              onSimulate={(resource) => {
                heroSimulation.run(resource, { scenarioName: `Homepage preview — ${resource.name}` });
              }}
              onReset={heroSimulation.reset}
            />

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[8px] uppercase tracking-[0.18em] text-[#7f8780]">
              <span>Grid: real room coordinates · Hover / click rooms · Select a node for a real failure run</span>
              <span className="hidden sm:inline">Preview runs are removed from simulation history</span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION A — HOW IT WORKS */}
      <section id="how-it-works" className="cream-grain border-b border-[#171918]/15 px-5 py-20 sm:px-8 lg:px-10 lg:py-28">
        <div className="mx-auto max-w-[1320px]">
          <Reveal className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <div className={`${KICKER} flex items-center gap-2 text-[#C8794D]`}>
                <span className="h-px w-6 bg-[#C8794D]" />
                A / How it works
              </div>
              <h2 className="mt-4 max-w-3xl font-display text-[clamp(2.4rem,4.6vw,4.2rem)] leading-[0.95] tracking-[-0.02em] text-[#171918]">
                From floor plan to failure in three moves.
              </h2>
            </div>
            <p className="max-w-sm text-[14px] leading-relaxed text-[#171918]/65 lg:col-span-5 lg:justify-self-end">
              One model, three operating modes. The same venue geometry, resource inventory and dependency graph drive
              every step — nothing is re-typed for the simulation.
            </p>
          </Reveal>

          <div className="mt-12 border-t border-[#171918]/20">
            {STAGES.map((stage, idx) => (
              <Reveal key={stage.n} delay={idx * 0.05}>
                <article className="group grid gap-6 border-b border-[#171918]/15 py-8 transition-colors duration-300 hover:bg-[#171918]/[0.035] sm:py-10 lg:grid-cols-12 lg:gap-8">
                  <div className="flex items-start gap-3 lg:col-span-2 lg:flex-col lg:gap-2">
                    <span className="font-display text-[54px] leading-none text-[#C8794D] sm:text-[64px]">{stage.n}</span>
                    <span className="mt-2 border border-[#171918]/30 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.18em] text-[#171918]/65 lg:mt-1">
                      {stage.code}
                    </span>
                  </div>
                  <div className="lg:col-span-5">
                    <h3 className="font-display text-[clamp(1.8rem,3vw,2.6rem)] leading-none text-[#171918]">{stage.title}</h3>
                    <div className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#C8794D]">{stage.subtitle}</div>
                    <p className="mt-4 max-w-lg text-[14px] leading-relaxed text-[#171918]/72">{stage.body}</p>
                    <ul className="mt-4 space-y-1.5">
                      {stage.points.map((p) => (
                        <li key={p} className="flex items-start gap-2 text-[12px] text-[#171918]/65">
                          <span className="mt-[7px] h-1 w-1 shrink-0 bg-[#171918]/50" />
                          {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="lg:col-span-5">
                    <div className="border border-[#171918]/15 bg-[#171918] p-4 sm:p-5">
                      <div className="mb-3 flex items-center justify-between font-mono text-[8px] uppercase tracking-[0.2em] text-[#7f8780]">
                        <span>Stage {stage.n} / schematic</span>
                        <span className="text-[#C8794D]">Deterministic</span>
                      </div>
                      <AsciiDiagram lines={stage.diagram} />
                    </div>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION B — THE SYSTEM */}
      <section id="system" className="blueprint-grid relative border-b border-[#F4F0E8]/10 px-5 py-20 text-[#F4F0E8] sm:px-8 lg:px-10 lg:py-28">
        <div className="mx-auto max-w-[1320px]">
          <Reveal className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <div className={`${KICKER} flex items-center gap-2 text-[#C8794D]`}>
                <span className="h-px w-6 bg-[#C8794D]" />
                B / The system
              </div>
              <h2 className="mt-4 max-w-3xl font-display text-[clamp(2.4rem,4.6vw,4.2rem)] leading-[0.95] tracking-[-0.02em] text-[#F4F0E8]">
                Six engines. One spatial model.
              </h2>
            </div>
            <p className="max-w-sm text-[14px] leading-relaxed text-[#A6A398] lg:col-span-5 lg:justify-self-end">
              Hover or select an engine to inspect its working. Each one runs on the same persisted event
              model and the same deterministic rules as the workspace.
            </p>
          </Reveal>

          <div className="mt-12 grid gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-5">
              <div className="border-t border-[#F4F0E8]/20">
                {SYSTEMS.map((sys, idx) => {
                  const active = idx === activeSystem;
                  return (
                    <button
                      key={sys.id}
                      type="button"
                      onMouseEnter={() => setActiveSystem(idx)}
                      onFocus={() => setActiveSystem(idx)}
                      onClick={() => setActiveSystem(idx)}
                      aria-pressed={active}
                      className={`group flex w-full items-start gap-4 border-b border-[#F4F0E8]/12 px-1 py-4 text-left transition-colors duration-200 ${
                        active ? 'bg-[#F4F0E8]/[0.055]' : 'hover:bg-[#F4F0E8]/[0.03]'
                      }`}
                    >
                      <span className={`font-mono text-[10px] tabular-nums tracking-[0.12em] transition-colors ${active ? 'text-[#C8794D]' : 'text-[#A6A398]/60'}`}>
                        {sys.n}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block font-display text-[24px] leading-none transition-colors sm:text-[27px] ${active ? 'text-[#F4F0E8]' : 'text-[#F4F0E8]/72'}`}>
                          {sys.name}
                        </span>
                        <span className="mt-1.5 flex items-center justify-between gap-2">
                          <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[#A6A398]/70">{sys.tag}</span>
                          <span
                            className={`h-px transition-all duration-300 ${active ? 'w-10 bg-[#C8794D]' : 'w-3 bg-[#F4F0E8]/20 group-hover:w-6'}`}
                          />
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="panel-card flex min-h-[340px] flex-col border border-[#F4F0E8]/12 bg-[#141715] p-5 sm:p-6">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeSystemData.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: EASE_OUT }}
                    className="flex flex-1 flex-col"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#F4F0E8]/10 pb-3 font-mono text-[9px] uppercase tracking-[0.2em]">
                      <span className="text-[#C8794D]">
                        {activeSystemData.n} / {activeSystemData.tag}
                      </span>
                      <span className="text-[#7f8780]">EVENTSHIELD CORE</span>
                    </div>
                    <div className="grid flex-1 gap-5 pt-5 md:grid-cols-[1fr_1.15fr]">
                      <div>
                        <h3 className="font-display text-[30px] leading-[1.02] text-[#F4F0E8]">{activeSystemData.name}</h3>
                        <p className="mt-3 text-[13px] leading-relaxed text-[#A6A398]">{activeSystemData.description}</p>
                      </div>
                      <div className="border border-[#F4F0E8]/10 bg-[#101311] p-3.5">
                        <AsciiDiagram lines={activeSystemData.diagram} />
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION C — EXPERIENCE A FAILURE */}
      <FailureDemoSection snapshot={snapshot} loading={isLoading} />

      {/* SECTION D — ENTER THE WORKSPACE */}
      <section id="enter" className="blueprint-grid relative overflow-hidden border-t border-[#F4F0E8]/10 px-5 py-20 text-[#F4F0E8] sm:px-8 lg:px-10 lg:py-28">
        <div className="mx-auto grid max-w-[1320px] gap-10 lg:grid-cols-12 lg:items-end">
          <Reveal className="lg:col-span-8">
            <div className={`${KICKER} flex items-center gap-2 text-[#C8794D]`}>
              <span className="h-px w-6 bg-[#C8794D]" />
              D / Enter the workspace
            </div>
            <h2 className="mt-4 max-w-4xl font-display text-[clamp(2.8rem,6vw,5.6rem)] leading-[0.9] tracking-[-0.025em] text-[#F4F0E8]">
              Your event is only as resilient as its next <span className="text-[#C8794D]">breaking point.</span>
            </h2>
            <p className="mt-5 max-w-xl text-[14px] leading-relaxed text-[#A6A398] sm:text-[15px]">
              Open the live workspace with the demo event already loaded. Inspect the 3D venue, run a real failure,
              check affected sessions and apply a recovery plan.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={enterWorkspace}
                disabled={enteringBusy}
                data-testid="final-enter-workspace"
                className="group inline-flex items-center gap-3 border border-[#C8794D] bg-[#C8794D] px-6 py-4 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#171918] transition-all duration-200 hover:bg-[#F4F0E8] hover:text-[#171918] active:translate-y-px disabled:opacity-60"
              >
                {enteringBusy ? 'Opening workspace…' : 'Enter EVENTSHIELD'}
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </button>
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#A6A398]/75">
                Demo session · real persisted data · no password
              </span>
            </div>
          </Reveal>
          <Reveal delay={0.08} className="lg:col-span-4">
            <div className="border border-[#F4F0E8]/12 bg-[#141715] p-5 font-mono text-[10px] leading-relaxed text-[#A6A398]">
              <div className="mb-3 border-b border-[#F4F0E8]/10 pb-2 text-[8px] uppercase tracking-[0.22em] text-[#C8794D]">
                Loaded when you enter
              </div>
              {[
                ['Event', snapshot?.event.name ?? 'TECHFEST 2027'],
                ['Venue', snapshot ? `${stats?.floors ?? 0} floors · ${stats?.rooms ?? 0} rooms · ${stats?.objects ?? 0} objects` : 'Digital twin'],
                ['Model', snapshot ? `${stats?.resources ?? 0} resources · ${stats?.activities ?? 0} activities` : 'Event model'],
                ['Graph', snapshot ? `${stats?.links ?? 0} dependency links` : 'Dependency graph'],
                ['Engines', 'simulation · recovery · scheduler'],
                ['Mode', 'deterministic core'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-[#F4F0E8]/[0.06] py-1.5 last:border-b-0">
                  <span className="uppercase tracking-[0.14em] text-[#7f8780]">{k}</span>
                  <span className="text-right text-[#F4F0E8]">{v}</span>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="border-t border-[#F4F0E8]/10 bg-[#101311] px-5 py-7 text-[#A6A398] sm:px-8 lg:px-10">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 font-mono text-[9px] uppercase tracking-[0.18em]">
            <span className="border border-[#F4F0E8]/25 px-1.5 py-0.5 text-[#F4F0E8]">[ES]</span>
            <span>EVENTSHIELD / EVENT RESILIENCE SYSTEM / 001</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[9px] uppercase tracking-[0.16em]">
            <Link to="/about" className="transition-colors hover:text-[#F4F0E8]">
              About
            </Link>
            <Link to="/login" className="transition-colors hover:text-[#F4F0E8]">
              Organiser sign in
            </Link>
            <Link to="/register" className="transition-colors hover:text-[#F4F0E8]">
              Create account
            </Link>
          </div>
        </div>
        <p className="mx-auto mt-4 max-w-[1320px] text-[10px] leading-relaxed text-[#7f8780]">
          Demo data is fictional. Scores, simulations and recovery plans are deterministic planning aids, not certified
          safety predictions.
        </p>
      </footer>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* SECTION C — real simulation demonstration                           */
/* ------------------------------------------------------------------ */

const FailureDemoSection: React.FC<{ snapshot: ReturnType<typeof useLandingSnapshot>['snapshot']; loading: boolean }> = ({
  snapshot,
  loading,
}) => {
  const { simulation, running, error, run, reset } = usePreviewSimulation(snapshot?.event.id ?? null);
  const internet = snapshot?.resources.find((r) => r.category === 'internet' && !r.is_backup) ?? null;
  const backup = snapshot?.resources.find((r) => r.is_backup && r.backup_for === 'internet') ?? null;
  const results = simulation?.results ?? null;
  const affectedActs = results
    ? results.activity_states.filter((a) => a.state !== 'operational' || a.impact > 0.001)
    : [];
  const safeActs = results
    ? results.activity_states.filter((a) => a.state === 'operational' && a.impact <= 0.001)
    : [];
  const affectedResources = results
    ? results.affected_resource_ids
        .map((id) => results.resource_states.find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
    : [];
  const alternatives = results
    ? results.recovery_plan.filter((a) => a.resource_available || a.category === 'backup' || a.category === 'reschedule').slice(0, 4)
    : [];
  const isRecovery = results?.overall_state === 'recovery';

  const triggerFailure = () => {
    if (!internet || running) return;
    run(internet, { scenarioName: 'Homepage demo — Internet outage' });
  };
  const triggerBackup = () => {
    if (!internet || !backup || running) return;
    run(internet, { scenarioName: 'Homepage demo — Internet outage + 4G backup', backupIds: [backup.id] });
  };

  return (
    <section id="simulation" className="border-b border-[#171918]/15 bg-[#E9E5DA] px-5 py-20 text-[#171918] sm:px-8 lg:px-10 lg:py-28">
      <div className="mx-auto grid max-w-[1320px] gap-10 lg:grid-cols-12 lg:gap-12">
        <Reveal className="min-w-0 lg:col-span-5">
          <div className={`${KICKER} flex items-center gap-2 text-[#C8794D]`}>
            <span className="h-px w-6 bg-[#C8794D]" />
            C / Experience a failure
          </div>
          <h2 className="mt-4 font-display text-[clamp(2.4rem,4.5vw,4rem)] leading-[0.93] tracking-[-0.02em] text-[#171918]">
            What happens if the internet disappears?
          </h2>
          <p className="mt-5 max-w-md text-[14px] leading-relaxed text-[#171918]/70">
            Do not guess. Trigger the outage against the real TECHFEST 2027 model. The deterministic engine propagates
            impact from the fibre link through every dependency, then shows which sessions fail, which stay offline-capable
            and which backup exists.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={triggerFailure}
              disabled={running || !internet}
              data-testid="demo-internet-failure"
              className="group inline-flex items-center justify-center gap-2.5 border border-[#171918] bg-[#171918] px-4 py-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F1EEE6] transition-colors hover:bg-[#B5544B] hover:text-[#F4F0E8] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#B5544B] group-hover:bg-[#F4F0E8]" />
              {running ? 'Running engine…' : results ? 'Run outage again' : 'Activate internet failure'}
            </button>
            {simulation && backup && !isRecovery && (
              <button
                type="button"
                onClick={triggerBackup}
                disabled={running}
                data-testid="demo-activate-backup"
                className="inline-flex items-center justify-center gap-2 border border-[#171918]/35 bg-transparent px-4 py-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#171918] transition-colors hover:border-[#C8794D] hover:bg-[#C8794D]/15 disabled:opacity-50"
              >
                Activate 4G backup
              </button>
            )}
            {simulation && (
              <button
                type="button"
                onClick={reset}
                disabled={running}
                data-testid="demo-reset"
                className="inline-flex items-center justify-center gap-2 border border-transparent px-2 py-3 font-mono text-[10px] uppercase tracking-[0.16em] text-[#171918]/60 transition-colors hover:text-[#171918]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>

          <div className="mt-4 font-mono text-[9px] uppercase leading-relaxed tracking-[0.14em] text-[#171918]/45">
            Live simulation · runs on the backend deterministic engine with persisted event data
            {internet ? ` · target: ${internet.name} (${internet.available_quantity} ${internet.unit})` : ''}
            {backup ? ` · standby: ${backup.name}` : ''}
          </div>
          {error && (
            <div className="mt-4 border-l-2 border-[#B5544B] bg-[#B5544B]/[0.08] px-3 py-2 text-xs text-[#7c3530]" role="alert">
              {error}
            </div>
          )}
          {!internet && !loading && (
            <div className="mt-4 border-l-2 border-[#B5544B] bg-[#B5544B]/[0.08] px-3 py-2 text-xs text-[#7c3530]">
              No primary internet resource is configured for this event.
            </div>
          )}
        </Reveal>

        <Reveal delay={0.08} className="min-w-0 lg:col-span-7">
          <div className="flex min-h-[430px] min-w-0 flex-col border border-[#171918] bg-[#171918] font-mono text-[11px] text-[#F4F0E8]">
            <div className="flex items-center justify-between gap-3 border-b border-[#F4F0E8]/12 px-4 py-3 text-[9px] uppercase tracking-[0.2em]">
              <span className="text-[#C8794D]">SIMULATION OUTPUT // INTERNET CONNECTION</span>
              <span
                className="flex items-center gap-1.5"
                style={{ color: results ? (isRecovery ? '#E09A6E' : '#D98C84') : '#8fa595' }}
                data-testid="demo-status"
              >
                <span
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: results ? (isRecovery ? '#E09A6E' : '#D98C84') : '#8fa595' }}
                />
                {running ? 'COMPUTING' : results ? (isRecovery ? 'RECOVERY' : 'FAILURE') : 'NOMINAL'}
              </span>
            </div>

            {!results && !running && (
              <div className="flex flex-1 flex-col justify-center gap-4 px-5 py-8 sm:px-8">
                <div className="text-[#7f8780]">{'>'} AWAITING FAULT INJECTION</div>
                <div className="space-y-1.5 text-[11px] leading-relaxed text-[#A6A398]">
                  <div>
                    <span className="text-[#7f8780]">EVENT     </span>
                    {snapshot ? snapshot.event.name.toUpperCase() : 'LOADING…'}
                  </div>
                  <div>
                    <span className="text-[#7f8780]">TARGET    </span>
                    {internet ? `${internet.name.toUpperCase()} / ${internet.available_quantity} ${internet.unit}` : '—'}
                  </div>
                  <div>
                    <span className="text-[#7f8780]">BACKUP    </span>
                    {backup ? `${backup.name.toUpperCase()} / ${backup.available_quantity} ${backup.unit} / ${backup.status.toUpperCase()}` : 'NONE CONFIGURED'}
                  </div>
                  <div>
                    <span className="text-[#7f8780]">SESSIONS  </span>
                    {snapshot ? `${snapshot.activities.length} ACTIVITIES MONITORED` : '—'}
                  </div>
                </div>
                <AsciiDiagram
                  className="mt-2 opacity-80"
                  lines={[
                    '#  [ INTERNET ] ---> [ REGISTRATION ] ---> [ CODING HACKATHON ]',
                    '#       |                                     [ TECH TALKS ]',
                    '#       +------------> [ ESPORTS SHOWCASE ]',
                    '#  Press the fault trigger to compute the real cascade.',
                  ]}
                />
              </div>
            )}

            {running && (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#718477]/30 border-t-[#C8794D]" />
                <div className="text-[10px] uppercase tracking-[0.22em] text-[#A6A398]">
                  Running deterministic cascade analysis…
                </div>
              </div>
            )}

            {results && simulation && !running && (
              <div className="flex-1" data-testid="failure-demo-result">
                <div className="grid grid-cols-2 border-b border-[#F4F0E8]/10 sm:grid-cols-4">
                  {[
                    { k: 'Impact score', v: simulation.impact_score.toFixed(1), color: '#D98C84' },
                    {
                      k: 'Resilience',
                      v: `${simulation.resilience_before.toFixed(1)} → ${simulation.resilience_after.toFixed(1)}`,
                      color: isRecovery ? '#E09A6E' : '#D8B56E',
                    },
                    {
                      k: 'Activities hit',
                      v: `${results.affected_counts.activities} / ${results.affected_counts.total_activities}`,
                      color: '#F4F0E8',
                    },
                    { k: 'Rooms affected', v: `${results.affected_counts.rooms}`, color: '#F4F0E8' },
                  ].map((m, i) => (
                    <div key={m.k} className={`px-4 py-3.5 ${i < 3 ? 'border-r border-[#F4F0E8]/10' : ''} ${i < 2 ? 'border-b border-[#F4F0E8]/10 sm:border-b-0' : ''}`}>
                      <div className="text-[8px] uppercase tracking-[0.18em] text-[#7f8780]">{m.k}</div>
                      <div className="mt-1 font-display text-[25px] leading-none tabular-nums" style={{ color: m.color }}>
                        {m.v}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-0 md:grid-cols-2">
                  <div className="min-w-0 border-b border-[#F4F0E8]/10 px-4 py-4 md:border-b-0 md:border-r">
                    <div className="mb-3 text-[8px] uppercase tracking-[0.2em] text-[#D98C84]">
                      Internet-dependent · affected ({affectedActs.length})
                    </div>
                    <ul className="space-y-2">
                      {affectedActs.map((a) => (
                        <li key={a.id} className="flex items-start justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block truncate text-[11px] text-[#F4F0E8]">{a.name}</span>
                            <span className="block text-[9px] uppercase tracking-[0.12em] text-[#7f8780]">
                              {a.room}
                            </span>
                          </span>
                          <span
                            className="shrink-0 text-right text-[9px] uppercase tracking-[0.1em]"
                            style={{ color: a.state === 'failed' ? '#D98C84' : '#D8B56E' }}
                          >
                            {a.state}
                            <span className="block tabular-nums text-[10px]">{Math.round(a.impact * 100)}%</span>
                          </span>
                        </li>
                      ))}
                      {affectedActs.length === 0 && <li className="text-[10px] text-[#7f8780]">No sessions affected.</li>}
                    </ul>
                  </div>

                  <div className="min-w-0 border-b border-[#F4F0E8]/10 px-4 py-4 md:border-b-0">
                    <div className="mb-3 text-[8px] uppercase tracking-[0.2em] text-[#8fa595]">
                      Offline-capable · unaffected ({safeActs.length})
                    </div>
                    <ul className="space-y-1.5">
                      {safeActs.map((a) => (
                        <li key={a.id} className="flex items-start justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block truncate text-[11px] text-[#F4F0E8]/85">{a.name}</span>
                            <span className="block text-[9px] uppercase tracking-[0.12em] text-[#7f8780]">{a.room}</span>
                          </span>
                          <span className="shrink-0 text-[9px] uppercase tracking-[0.1em] text-[#8fa595]">clear</span>
                        </li>
                      ))}
                      {safeActs.length === 0 && <li className="text-[10px] text-[#7f8780]">All sessions affected.</li>}
                    </ul>
                  </div>
                </div>

                                <div className="grid gap-0 border-t border-[#F4F0E8]/10 md:grid-cols-2">
                  <div className="min-w-0 border-b border-[#F4F0E8]/10 px-4 py-4 md:border-b-0 md:border-r">
                    <div className="mb-2 text-[8px] uppercase tracking-[0.2em] text-[#7f8780]">Affected resources</div>
                    {affectedResources.length > 0 ? (
                      <ul className="space-y-1">
                        {affectedResources.map((r) => (
                          <li key={r.id} className="flex justify-between gap-3 text-[10px]">
                            <span className="truncate text-[#F4F0E8]/85">{r.name}</span>
                            <span className="shrink-0 tabular-nums" style={{ color: r.is_target ? '#D98C84' : '#D8B56E' }}>
                              {r.state} · {Math.round(r.impact * 100)}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="text-[10px] text-[#7f8780]">None.</div>
                    )}
                  </div>
                                    <div className="min-w-0 px-4 py-4">
                    <div className="mb-2 text-[8px] uppercase tracking-[0.2em] text-[#E09A6E]">Possible alternatives · engine output</div>
                    {alternatives.length > 0 ? (
                      <ul className="space-y-1.5">
                        {alternatives.map((a) => (
                          <li key={a.id} className="text-[10px] leading-snug text-[#A6A398]">
                            <span className="text-[#E09A6E]">→ </span>
                            {a.action}
                            {a.resource_available === false && (
                              <span className="block pl-3 text-[9px] uppercase tracking-[0.1em] text-[#7f8780]">
                                resource not configured
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="text-[10px] text-[#7f8780]">No feasible alternative returned.</div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  );
};

export { LandingPage };
export default LandingPage;
