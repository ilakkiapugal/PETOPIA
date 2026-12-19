import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Droplets,
  Gamepad2,
  Home,
  Moon,
  RotateCcw,
  Sparkles,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PetopiaEngine } from './game/PetopiaEngine';
import {
  createDefaultProfile,
  PET_ORDER,
  PET_TRICKS,
  PETS,
  type GameHudSnapshot,
  type InteractionMode,
  type PetAction,
} from './game/types';
import { ProfilePopover } from './components/ProfilePopover';

const INITIAL_SNAPSHOT: GameHudSnapshot = {
  scene: 'home',
  mode: 'idle',
  activeAction: 'none',
  bathTool: 'sponge',
  coins: 20,
  musicOn: true,
  message: '',
  fading: false,
  stats: null,
  profile: createDefaultProfile(),
  totalBond: 0,
  trainerLevel: 1,
  daysPlayed: 1,
  magicGame: null,
  webglError: null,
};

const STAT_ROWS = [
  { key: 'hun' as const, label: 'Hunger', color: '#ff9d6e' },
  { key: 'hap' as const, label: 'Happy', color: '#ff7eb6' },
  { key: 'ene' as const, label: 'Energy', color: '#ffe27a' },
  { key: 'cle' as const, label: 'Clean', color: '#7ad0ff' },
];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PetopiaEngine | null>(null);
  const [snap, setSnap] = useState<GameHudSnapshot>(INITIAL_SNAPSHOT);
  const [profileOpen, setProfileOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new PetopiaEngine(el, (nextSnap) => {
      setSnap(nextSnap);
    });
    engineRef.current = engine;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const currentMeta = snap.scene === 'home' ? null : PETS[snap.scene];

  const handleMode = (mode: InteractionMode) => {
    setProfileOpen(false);
    engineRef.current?.setMode(mode);
  };

  const handleTrick = (action: PetAction) => {
    setProfileOpen(false);
    engineRef.current?.triggerAction(action);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b061d]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Graceful fallback if WebGL fails */}
      {snap.webglError && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0b061d] p-6 text-center">
          <div className="petopia-surface max-w-md rounded-2xl p-6">
            <h2 className="font-display text-2xl font-bold text-white">3D View Unavailable</h2>
            <p className="mt-2 text-sm text-[#cfc2ec]">{snap.webglError}</p>
          </div>
        </div>
      )}

      {/* Scene transition veil */}
      <div
        className="pointer-events-none absolute inset-0 z-20 bg-[#09041f] transition-opacity duration-300"
        style={{ opacity: snap.fading ? 1 : 0 }}
      />

      {/* Home floating title */}
      {snap.scene === 'home' && (
        <div className="pointer-events-none absolute inset-x-0 top-12 z-10 flex flex-col items-center px-4 text-center sm:top-10">
          <h1 className="font-display title-gradient animate-float-slow text-5xl font-bold tracking-[0.14em] sm:text-7xl">
            PETOPIA
          </h1>
          <p className="font-display hud-text-shadow mt-1 text-sm italic text-[#ede1ff] sm:text-lg">
            Where Little Paws Find Magic.
          </p>
        </div>
      )}

      {/* Magic Catch live score & timer */}
      {snap.magicGame && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-10 flex justify-center sm:top-5">
          <div className="petopia-surface flex items-center gap-5 rounded-full px-5 py-2 text-lg font-bold tabular-nums shadow-lg">
            <span className="text-[#ffd97d]">Score {snap.magicGame.score}</span>
            <span className="text-white/30">|</span>
            <span className="text-[#9fd8ff]">{snap.magicGame.timeLeft}s</span>
          </div>
        </div>
      )}

      {/* Top minimal HUD bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-2.5">
          <div className="pointer-events-auto flex items-center gap-3">
            <div className="text-sm font-medium text-[#f6f2ff] hud-text-shadow whitespace-nowrap sm:text-base">
              {currentMeta ? (
                <span>
                  <span className="font-display font-bold">{currentMeta.name}</span>
                  <span className="mx-2 text-white/50">·</span>
                  <span className="text-[#ddd2f5]">{currentMeta.biome}</span>
                </span>
              ) : (
                <span className="font-display font-semibold tracking-wide text-[#f2eaff]">
                  The Enchanted Manor
                </span>
              )}
            </div>
          </div>

          {/* Compact pet needs readout in pet worlds */}
          {snap.stats && currentMeta && (
            <div className="pointer-events-none petopia-surface w-48 space-y-1.5 rounded-2xl p-3 sm:w-52">
              {STAT_ROWS.map((row) => (
                <div key={row.key} className="flex items-center gap-2.5 text-xs">
                  <span className="w-12 text-[#e0d7f7]">{row.label}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/12">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${Math.round(snap.stats![row.key])}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-white/12 pt-1.5 text-xs text-[#e7dcff] tabular-nums">
                <span>Friendship Lv {Math.floor(snap.stats.bond / 10) + 1}</span>
                <span className="text-[#ffb7d5]">{Math.floor(snap.stats.bond % 10)}/10</span>
              </div>
            </div>
          )}
        </div>

        {/* Right cluster: Reset camera (in pet world), Music toggle, Profile */}
        <div className="pointer-events-auto flex items-center gap-2">
          {snap.scene !== 'home' && (
            <button
              type="button"
              onClick={() => engineRef.current?.resetCamera()}
              title="Reset camera angle"
              aria-label="Reset camera angle"
              className="petopia-btn flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => engineRef.current?.toggleMusic()}
            title={snap.musicOn ? 'Mute music' : 'Unmute music'}
            aria-label={snap.musicOn ? 'Mute music' : 'Unmute music'}
            className="petopia-btn flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            {snap.musicOn ? (
              <Volume2 className="h-3.5 w-3.5 text-[#b9e6ff]" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-[#a99ec4]" />
            )}
            <span className="hidden sm:inline">{snap.musicOn ? 'Music' : 'Muted'}</span>
          </button>
          <ProfilePopover
            snap={snap}
            open={profileOpen}
            onToggle={() => setProfileOpen((prev) => !prev)}
            onNameChange={(name) => engineRef.current?.updatePlayerName(name)}
            onCycleAvatar={() => engineRef.current?.cycleAvatar()}
          />
        </div>
      </header>

      {/* Bottom collapsible unified control dock */}
      <div
        className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-3 pb-4 transition-transform duration-300 ease-out sm:pb-5 ${
          dockCollapsed ? 'translate-y-[calc(100%-2.6rem)]' : 'translate-y-0'
        }`}
      >
        {/* Contextual transient status message */}
        {!dockCollapsed && snap.message && (
          <div className="hud-text-shadow mb-2.5 max-w-xl text-center text-sm font-medium text-[#f8f3ff] sm:text-base">
            {snap.message}
          </div>
        )}

        {/* Contextual Bath tool switcher */}
        {!dockCollapsed && snap.scene !== 'home' && snap.mode === 'bathe' && (
          <div className="pointer-events-auto mb-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => engineRef.current?.setBathTool('sponge')}
              className={`petopia-btn rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                snap.bathTool === 'sponge' ? 'petopia-btn-active' : ''
              }`}
            >
              Scrub Sponge
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.setBathTool('shower')}
              className={`petopia-btn rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                snap.bathTool === 'shower' ? 'petopia-btn-active' : ''
              }`}
            >
              Rinse Shower
            </button>
          </div>
        )}

        {/* Contextual Pet Tricks / Animations row */}
        {!dockCollapsed &&
          snap.scene !== 'home' &&
          snap.mode !== 'bathe' &&
          snap.mode !== 'game' &&
          snap.mode !== 'sleep' && (
            <div className="pointer-events-auto mb-2 flex max-w-[min(940px,96vw)] flex-wrap items-center justify-center gap-1.5">
              {PET_TRICKS.map((trick) => (
                <button
                  key={trick.id}
                  type="button"
                  onClick={() => handleTrick(trick.id)}
                  className={`petopia-btn rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    snap.activeAction === trick.id ? 'petopia-btn-active' : ''
                  }`}
                >
                  {trick.label}
                </button>
              ))}
            </div>
          )}

        {/* Collapse / expand handle */}
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          aria-label={dockCollapsed ? 'Show controls' : 'Hide controls'}
          className="petopia-btn pointer-events-auto mb-1.5 flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[#dfd5f7] cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide</span>
            </>
          )}
        </button>

        {/* Main action dock */}
        <nav
          aria-label="Pet actions"
          className="petopia-surface pointer-events-auto flex max-w-[min(940px,96vw)] flex-wrap items-center justify-center gap-1.5 rounded-full p-1.5 sm:gap-2 sm:p-2"
        >
          {snap.scene === 'home' ? (
            PET_ORDER.map((id) => {
              const p = PETS[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => engineRef.current?.goToScene(id)}
                  className="petopia-btn flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer sm:text-sm"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: p.accentHex }}
                    aria-hidden="true"
                  />
                  <span>{p.name}</span>
                  <span className="hidden text-xs font-normal text-[#cfc2ec] sm:inline">
                    {p.title}
                  </span>
                </button>
              );
            })
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleMode('feed')}
                className={`petopia-btn flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer sm:px-4 sm:text-sm ${
                  snap.mode === 'feed' ? 'petopia-btn-active' : ''
                }`}
              >
                <Utensils className="h-3.5 w-3.5" />
                <span>Feed</span>
              </button>
              <button
                type="button"
                onClick={() => handleMode('bathe')}
                className={`petopia-btn flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer sm:px-4 sm:text-sm ${
                  snap.mode === 'bathe' ? 'petopia-btn-active' : ''
                }`}
              >
                <Droplets className="h-3.5 w-3.5" />
                <span>Bathe</span>
              </button>
              <button
                type="button"
                onClick={() => handleMode('play')}
                className={`petopia-btn flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer sm:px-4 sm:text-sm ${
                  snap.mode === 'play' ? 'petopia-btn-active' : ''
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span>Play</span>
              </button>
              <button
                type="button"
                onClick={() => handleMode('game')}
                className={`petopia-btn flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer sm:px-4 sm:text-sm ${
                  snap.mode === 'game' ? 'petopia-btn-active' : ''
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Magic Catch</span>
              </button>
              <button
                type="button"
                onClick={() => handleMode('sleep')}
                className={`petopia-btn flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer sm:px-4 sm:text-sm ${
                  snap.mode === 'sleep' ? 'petopia-btn-active' : ''
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>Sleep</span>
              </button>
              <span className="mx-0.5 hidden h-5 w-px bg-white/15 sm:block" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  engineRef.current?.goToScene('home');
                }}
                className="petopia-btn flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer sm:px-4 sm:text-sm"
              >
                <Home className="h-3.5 w-3.5" />
                <span>Home</span>
              </button>
            </>
          )}
        </nav>
      </div>
    </div>
  );
}
