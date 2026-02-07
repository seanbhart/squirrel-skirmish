import { useGameStore } from '../../game/state/gameStore';
import { WeaponId, GamePhase } from '../../game/types';
import { WEAPONS } from '../../game/constants';

const WEAPON_LIST: WeaponId[] = [
  WeaponId.Bazooka,
  WeaponId.Grenade,
  WeaponId.Shotgun,
];

export function WeaponSelector() {
  const selectedWeapon = useGameStore((s) => s.selectedWeapon);
  const selectWeapon = useGameStore((s) => s.selectWeapon);
  const phase = useGameStore((s) => s.phase);

  const isInputPhase = phase === GamePhase.PlayerInput;

  return (
    <div style={styles.container}>
      {WEAPON_LIST.map((id) => {
        const weapon = WEAPONS[id];
        const isSelected = id === selectedWeapon;

        return (
          <button
            key={id}
            onClick={() => isInputPhase && selectWeapon(id)}
            style={{
              ...styles.button,
              ...(isSelected ? styles.selected : {}),
              opacity: isInputPhase ? 1 : 0.5,
              cursor: isInputPhase ? 'pointer' : 'default',
            }}
          >
            <div style={styles.weaponName}>{weapon.name}</div>
            <div style={styles.weaponStats}>
              DMG: {weapon.baseDamage} | R: {weapon.blastRadius || '--'}
            </div>
          </button>
        );
      })}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: 'absolute',
    bottom: '16px',
    left: '50%',
    transform: 'translateX(-50%)',
    display: 'flex',
    gap: '8px',
    pointerEvents: 'auto',
  },
  button: {
    padding: '10px 16px',
    background: 'rgba(0,0,0,0.7)',
    border: '2px solid rgba(255,255,255,0.2)',
    borderRadius: '8px',
    color: '#fff',
    fontFamily: 'Arial, sans-serif',
    transition: 'all 0.1s ease',
    minWidth: '120px',
    textAlign: 'center' as const,
  },
  selected: {
    borderColor: '#f39c12',
    background: 'rgba(243, 156, 18, 0.3)',
    boxShadow: '0 0 12px rgba(243, 156, 18, 0.4)',
  },
  weaponName: {
    fontSize: '14px',
    fontWeight: 'bold',
    marginBottom: '4px',
  },
  weaponStats: {
    fontSize: '11px',
    color: '#95a5a6',
  },
};
