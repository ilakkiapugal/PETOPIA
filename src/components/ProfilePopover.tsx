import { AVATARS, type GameHudSnapshot } from '../game/types';

interface ProfilePopoverProps {
  snap: GameHudSnapshot;
  open: boolean;
  onToggle: () => void;
  onNameChange: (name: string) => void;
  onCycleAvatar: () => void;
}

export function ProfilePopover({
  snap,
  open,
  onToggle,
  onNameChange,
  onCycleAvatar,
}: ProfilePopoverProps) {
  const avatar = AVATARS[snap.profile.av % AVATARS.length];
  const xpPercent = (snap.totalBond % 20) * 5;

  return (
    <div className="relative pointer-events-auto">
      <button
        type="button"
        onClick={onToggle}
        className="petopia-btn flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-3.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
        aria-expanded={open}
        aria-label="Open trainer profile"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-base leading-none">
          {avatar}
        </span>
        <span className="tabular-nums text-xs sm:text-sm text-[#f6f2ff]">
          Lv {snap.trainerLevel}
          <span className="mx-1.5 text-white/40">·</span>
          <span className="text-[#ffd97d]">{snap.coins} coins</span>
        </span>
      </button>

      {open && (
        <div
          className="petopia-surface absolute right-0 mt-2.5 w-64 rounded-2xl p-4 shadow-2xl"
          role="dialog"
          aria-label="Trainer profile"
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onCycleAvatar}
              title="Tap to change avatar"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/12 text-2xl transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              aria-label="Change avatar"
            >
              {avatar}
            </button>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                maxLength={14}
                value={snap.profile.name}
                onChange={(e) => onNameChange(e.target.value)}
                aria-label="Player name"
                className="w-full border-b border-dashed border-white/30 bg-transparent pb-0.5 text-sm font-semibold text-[#f6f2ff] outline-none focus:border-[#ffd97d]"
              />
              <div className="mt-1 text-xs text-[#cfc2ec] tabular-nums">
                Level {snap.trainerLevel} · {Math.floor(snap.totalBond % 20)}/20 XP
              </div>
            </div>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/12">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${xpPercent}%`,
                background: 'linear-gradient(90deg, #b98cff, #7ad0ff)',
              }}
            />
          </div>

          <dl className="mt-3.5 space-y-1.5 border-t border-white/12 pt-3 text-xs text-[#e0d7f7]">
            <div className="flex justify-between">
              <dt className="text-[#b8a9dc]">Coins</dt>
              <dd className="font-semibold text-[#ffd97d] tabular-nums">{snap.coins}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#b8a9dc]">Care actions</dt>
              <dd className="font-semibold tabular-nums">{snap.profile.acts}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#b8a9dc]">Best Magic Catch</dt>
              <dd className="font-semibold tabular-nums">{snap.profile.best}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#b8a9dc]">Friendship points</dt>
              <dd className="font-semibold tabular-nums">{Math.floor(snap.totalBond)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#b8a9dc]">Time played</dt>
              <dd className="font-semibold tabular-nums">
                {Math.floor(snap.profile.secs / 60)} min
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#b8a9dc]">Day in Petopia</dt>
              <dd className="font-semibold tabular-nums">Day {snap.daysPlayed}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
