import { useState } from 'react';
import { useGameStore } from '../../game/state/gameStore';
import { GamePhase, MapType, AIDifficulty } from '../../game/types';
import { MAP_TYPE_LIST, getMapTypeName } from '../../game/terrain/TerrainGenerator';

export function MainMenu() {
  const setPhase = useGameStore((s) => s.setPhase);
  const selectedMapType = useGameStore((s) => s.selectedMapType);
  const setSelectedMapType = useGameStore((s) => s.setSelectedMapType);
  const teamConfigs = useGameStore((s) => s.config.teams);
  const setTeamAI = useGameStore((s) => s.setTeamAI);
  const setTeamAIDifficulty = useGameStore((s) => s.setTeamAIDifficulty);
  const [btnPressed, setBtnPressed] = useState(false);

  return (
    <div style={styles.container}>
      {/* Scanline overlay */}
      <div style={styles.scanlines} />

      <div style={styles.content}>
        {/* Title block */}
        <div style={styles.titleBlock}>
          <h1 style={styles.title}>SQUIRREL SKIRMISH</h1>
          <div style={styles.titleUnderline} />
        </div>

        <p style={styles.subtitle}>
          {'>'} ARTILLERY TACTICS SYSTEM v1.0 {'<'}
        </p>
        <p style={styles.subtitle2}>
          WORMS-STYLE COMBAT // 2 TEAMS // DESTRUCTIBLE TERRAIN
        </p>

        {/* Map type selector */}
        <div style={styles.mapSelector}>
          <label style={styles.mapLabel}>MAP TYPE:</label>
          <select
            style={styles.mapSelect}
            value={selectedMapType}
            onChange={(e) => setSelectedMapType(e.target.value as MapType)}
          >
            {MAP_TYPE_LIST.map((mt) => (
              <option key={mt} value={mt}>
                {getMapTypeName(mt).toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        {/* Team configuration */}
        <div style={styles.teamConfigSection}>
          {teamConfigs.map((tc, i) => {
            const colorHex = `#${tc.color.toString(16).padStart(6, '0')}`;
            const isAI = tc.isAI ?? false;
            return (
              <div key={i} style={styles.teamConfigRow}>
                <span style={{ ...styles.teamConfigName, color: colorHex, textShadow: `0 0 6px ${colorHex}80` }}>
                  {tc.name.toUpperCase()}
                </span>
                <button
                  style={{
                    ...styles.toggleButton,
                    ...(isAI ? styles.toggleButtonCPU : styles.toggleButtonHuman),
                  }}
                  onClick={() => setTeamAI(i, !isAI)}
                >
                  {isAI ? '[ CPU ]' : '[ HUMAN ]'}
                </button>
                {isAI && (
                  <select
                    style={styles.difficultySelect}
                    value={tc.aiDifficulty ?? AIDifficulty.Medium}
                    onChange={(e) => setTeamAIDifficulty(i, e.target.value as AIDifficulty)}
                  >
                    <option value={AIDifficulty.Easy}>EASY</option>
                    <option value={AIDifficulty.Medium}>MEDIUM</option>
                    <option value={AIDifficulty.Hard}>HARD</option>
                  </select>
                )}
              </div>
            );
          })}
        </div>

        <div style={styles.buttonWrapper}>
          <button
            style={{
              ...styles.button,
              ...(btnPressed ? styles.buttonPressed : {}),
            }}
            onClick={() => setPhase(GamePhase.MapGeneration)}
            onMouseDown={() => setBtnPressed(true)}
            onMouseUp={() => setBtnPressed(false)}
            onMouseLeave={() => setBtnPressed(false)}
          >
            {'>>> START MISSION <<<'}
          </button>
        </div>

        <div style={styles.footer}>
          <span style={styles.footerText}>
            PRESS START TO BEGIN // ALL SYSTEMS NOMINAL
          </span>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(180deg, #0a0a0a 0%, #1a1a10 40%, #0d0d08 100%)',
    position: 'relative',
    overflow: 'hidden',
  },
  scanlines: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background:
      'repeating-linear-gradient(0deg, transparent 0px, transparent 1px, rgba(0,0,0,0.08) 1px, rgba(0,0,0,0.08) 2px)',
    pointerEvents: 'none',
    zIndex: 1,
  },
  content: {
    textAlign: 'center',
    position: 'relative',
    zIndex: 2,
  },
  titleBlock: {
    marginBottom: '8px',
  },
  title: {
    fontSize: '72px',
    fontWeight: 'bold',
    color: '#c8a832',
    fontFamily: 'Impact, "Arial Black", Arial, sans-serif',
    textShadow:
      '3px 3px 0 #000, -1px -1px 0 #5a4a10, 0 0 20px rgba(200,168,50,0.3)',
    margin: 0,
    letterSpacing: '6px',
    textTransform: 'uppercase',
    lineHeight: 1,
  },
  titleUnderline: {
    width: '80%',
    height: '3px',
    margin: '8px auto 0',
    background: 'linear-gradient(90deg, transparent 0%, #c8a832 20%, #c8a832 80%, transparent 100%)',
  },
  subtitle: {
    fontSize: '16px',
    color: '#33cc33',
    marginTop: '16px',
    marginBottom: '4px',
    fontFamily: '"Courier New", monospace',
    textShadow: '0 0 8px rgba(51,204,51,0.5)',
    letterSpacing: '3px',
  },
  subtitle2: {
    fontSize: '12px',
    color: '#559955',
    marginTop: '0',
    marginBottom: '32px',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '2px',
  },
  mapSelector: {
    marginBottom: '32px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
  },
  mapLabel: {
    fontSize: '14px',
    color: '#33cc33',
    fontFamily: '"Courier New", monospace',
    textShadow: '0 0 6px rgba(51,204,51,0.4)',
    letterSpacing: '2px',
  },
  mapSelect: {
    padding: '8px 16px',
    fontSize: '14px',
    fontFamily: '"Courier New", monospace',
    color: '#33cc33',
    backgroundColor: '#0d0d08',
    borderTop: '2px solid #1a1200',
    borderLeft: '2px solid #1a1200',
    borderBottom: '2px solid #4a3800',
    borderRight: '2px solid #4a3800',
    cursor: 'pointer',
    letterSpacing: '1px',
    outline: 'none',
    minWidth: '220px',
    textAlign: 'center',
  },
  teamConfigSection: {
    marginBottom: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    alignItems: 'center',
  },
  teamConfigRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '6px 12px',
    background: 'linear-gradient(180deg, #1e1e18 0%, #141410 100%)',
    borderTop: '2px solid #111',
    borderLeft: '2px solid #111',
    borderBottom: '2px solid #444',
    borderRight: '2px solid #444',
    minWidth: '360px',
  },
  teamConfigName: {
    fontSize: '13px',
    fontWeight: 'bold',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '1px',
    flex: 1,
    textAlign: 'left',
  },
  toggleButton: {
    padding: '4px 12px',
    fontSize: '12px',
    fontWeight: 'bold',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '1px',
    cursor: 'pointer',
    border: 'none',
    outline: 'none',
    minWidth: '90px',
  },
  toggleButtonHuman: {
    color: '#33cc33',
    backgroundColor: '#0d0d08',
    borderTop: '2px solid #1a1200',
    borderLeft: '2px solid #1a1200',
    borderBottom: '2px solid #4a3800',
    borderRight: '2px solid #4a3800',
    textShadow: '0 0 6px rgba(51,204,51,0.4)',
  },
  toggleButtonCPU: {
    color: '#d4820a',
    backgroundColor: '#1a1200',
    borderTop: '2px solid #4a3800',
    borderLeft: '2px solid #4a3800',
    borderBottom: '2px solid #1a1200',
    borderRight: '2px solid #1a1200',
    textShadow: '0 0 6px rgba(212,130,10,0.4)',
  },
  difficultySelect: {
    padding: '4px 8px',
    fontSize: '11px',
    fontFamily: '"Courier New", monospace',
    color: '#d4820a',
    backgroundColor: '#0d0d08',
    borderTop: '2px solid #1a1200',
    borderLeft: '2px solid #1a1200',
    borderBottom: '2px solid #4a3800',
    borderRight: '2px solid #4a3800',
    cursor: 'pointer',
    letterSpacing: '1px',
    outline: 'none',
    minWidth: '80px',
  },
  buttonWrapper: {
    marginBottom: '40px',
  },
  button: {
    padding: '14px 48px',
    fontSize: '20px',
    fontWeight: 'bold',
    color: '#fff',
    background: 'linear-gradient(180deg, #4a3800 0%, #332600 100%)',
    borderTop: '3px solid #8a7830',
    borderLeft: '3px solid #8a7830',
    borderBottom: '3px solid #1a1200',
    borderRight: '3px solid #1a1200',
    cursor: 'pointer',
    fontFamily: 'Impact, "Arial Black", Arial, sans-serif',
    letterSpacing: '3px',
    textShadow: '1px 1px 0 #000',
    boxShadow: '4px 4px 0 #000',
    transition: 'none',
    textTransform: 'uppercase',
  },
  buttonPressed: {
    borderTop: '3px solid #1a1200',
    borderLeft: '3px solid #1a1200',
    borderBottom: '3px solid #8a7830',
    borderRight: '3px solid #8a7830',
    boxShadow: '1px 1px 0 #000',
    transform: 'translate(2px, 2px)',
  },
  footer: {
    marginTop: '0',
  },
  footerText: {
    fontSize: '11px',
    color: '#3a5a3a',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '2px',
  },
};
