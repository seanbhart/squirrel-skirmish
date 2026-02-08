import { useState } from 'react';
import { useGameStore } from '../../game/state/gameStore';
import { WeaponId, GamePhase } from '../../game/types';
import { WEAPONS } from '../../game/constants';

const WEAPON_LIST: WeaponId[] = [
  WeaponId.Bazooka,
  WeaponId.Grenade,
  WeaponId.Shotgun,
  WeaponId.MachineGun,
  WeaponId.ClusterBomb,
  WeaponId.SniperRifle,
  WeaponId.Dynamite,
  WeaponId.Mortar,
  WeaponId.Missile,
];

export function WeaponSelector() {
  const selectedWeapon = useGameStore((s) => s.selectedWeapon);
  const selectWeapon = useGameStore((s) => s.selectWeapon);
  const phase = useGameStore((s) => s.phase);
  const teamAmmo = useGameStore((s) => s.teamAmmo);
  const currentTeamIndex = useGameStore((s) => s.turnState.currentTeamIndex);
  const isAITeam = useGameStore((s) => s.config.teams[s.turnState.currentTeamIndex]?.isAI === true);
  const [pressedId, setPressedId] = useState<WeaponId | null>(null);

  const isInputPhase = phase === GamePhase.PlayerInput && !isAITeam;

  // Split into 3 rows of 3
  const row1 = WEAPON_LIST.slice(0, 3);
  const row2 = WEAPON_LIST.slice(3, 6);
  const row3 = WEAPON_LIST.slice(6, 9);

  const renderButton = (id: WeaponId) => {
    const weapon = WEAPONS[id];
    const isSelected = id === selectedWeapon;
    const isPressed = id === pressedId;
    const ammo = teamAmmo[currentTeamIndex]?.[id] ?? -1;
    const isOutOfAmmo = ammo === 0;

    return (
      <button
        key={id}
        onClick={() => isInputPhase && !isOutOfAmmo && selectWeapon(id)}
        onMouseDown={() => setPressedId(id)}
        onMouseUp={() => setPressedId(null)}
        onMouseLeave={() => pressedId === id && setPressedId(null)}
        style={{
          ...styles.button,
          ...(isSelected && !isOutOfAmmo ? styles.selected : {}),
          ...(isPressed && isInputPhase && !isOutOfAmmo ? styles.pressed : {}),
          opacity: isOutOfAmmo ? 0.25 : isInputPhase ? 1 : 0.4,
          cursor: isInputPhase && !isOutOfAmmo ? 'pointer' : 'default',
        }}
      >
        <div style={styles.weaponName}>{weapon.name}</div>
        <div style={styles.weaponStats}>
          DMG:{weapon.baseDamage}{' '}
          <span style={ammo >= 0 && ammo <= 1 ? styles.ammoLow : undefined}>
            {ammo >= 0 ? `x${ammo}` : '\u221E'}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div style={styles.container}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>ARMORY</span>
      </div>
      <div style={styles.grid}>
        <div style={styles.row}>{row1.map(renderButton)}</div>
        <div style={styles.row}>{row2.map(renderButton)}</div>
        <div style={styles.row}>{row3.map(renderButton)}</div>
      </div>
    </div>
  );
}

const bevelRaised = {
  borderTop: '2px solid #555',
  borderLeft: '2px solid #555',
  borderBottom: '2px solid #111',
  borderRight: '2px solid #111',
};

const bevelSunken = {
  borderTop: '2px solid #111',
  borderLeft: '2px solid #111',
  borderBottom: '2px solid #444',
  borderRight: '2px solid #444',
};

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: 'absolute',
    bottom: '12px',
    left: '50%',
    transform: 'translateX(-50%)',
    pointerEvents: 'auto',
    background: 'linear-gradient(180deg, #2a2a20 0%, #1a1a14 100%)',
    ...bevelRaised,
    padding: '0',
    zIndex: 20,
  },
  panelHeader: {
    padding: '3px 10px',
    background: 'linear-gradient(180deg, #333328 0%, #28281e 100%)',
    borderBottom: '1px solid #111',
  },
  panelTitle: {
    color: '#999',
    fontSize: '9px',
    fontWeight: 'bold',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '3px',
    textTransform: 'uppercase' as const,
  },
  grid: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    padding: '4px',
  },
  row: {
    display: 'flex',
    gap: '2px',
  },
  button: {
    padding: '6px 8px',
    background: 'linear-gradient(180deg, #1e1e18 0%, #141410 100%)',
    ...bevelSunken,
    color: '#aaa',
    fontFamily: '"Courier New", monospace',
    transition: 'none',
    minWidth: '95px',
    textAlign: 'center' as const,
    flexShrink: 0,
    outline: 'none',
  },
  selected: {
    borderTop: '2px solid #d4820a',
    borderLeft: '2px solid #d4820a',
    borderBottom: '2px solid #6a4005',
    borderRight: '2px solid #6a4005',
    background: 'linear-gradient(180deg, #2a2010 0%, #1e1808 100%)',
    color: '#e8a020',
    boxShadow: 'inset 0 0 8px rgba(212,130,10,0.15)',
  },
  pressed: {
    borderTop: '2px solid #0a0a00',
    borderLeft: '2px solid #0a0a00',
    borderBottom: '2px solid #555540',
    borderRight: '2px solid #555540',
    transform: 'translate(1px, 1px)',
  },
  weaponName: {
    fontSize: '12px',
    fontWeight: 'bold',
    marginBottom: '2px',
    letterSpacing: '1px',
    textTransform: 'uppercase' as const,
  },
  weaponStats: {
    fontSize: '9px',
    color: '#33cc33',
    textShadow: '0 0 4px rgba(51,204,51,0.3)',
    letterSpacing: '1px',
  },
  ammoLow: {
    color: '#cc3333',
    textShadow: '0 0 4px rgba(204,51,51,0.4)',
  },
};
