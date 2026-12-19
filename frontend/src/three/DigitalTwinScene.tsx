import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type {
  Activity,
  Dependency,
  Participant,
  Resource,
  Simulation,
  VenueDoor,
  VenueLayout,
  VenueObject,
  VenueRoom,
} from '../types';
import { stateColor } from '../utils/format';

export type CameraPreset = 'overview' | 'stage' | 'utilities' | 'upper' | 'top';

interface TwinSceneProps {
  layout: VenueLayout;
  resources: Resource[];
  activities: Activity[];
  participants: Participant[];
  dependencies: Dependency[];
  simulation: Simulation | null;
  activeFloorId: number | 'all';
  showConduits: boolean;
  showLabels: boolean;
  showCrowd: boolean;
  nightMode: boolean;
  hiddenCategories?: string[];
  selected: { kind: 'room' | 'object'; id: number } | null;
  onSelect: (sel: { kind: 'room' | 'object'; id: number } | null) => void;
  resetSignal: number;
  cameraPreset: CameraPreset;
}

const FLOOR_SPACING = 11.5;
const WALL_T = 0.22;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [50, 42, 60], target: [0, 1.5, 0] },
  stage: { pos: [-20, 13, 20], target: [-16, 1.5, -8] },
  utilities: { pos: [34, 16, 32], target: [15, 1.5, 8] },
  upper: { pos: [-36, 30, 42], target: [-4, FLOOR_SPACING + 1.5, 0] },
  top: { pos: [0, 92, 4], target: [0, 0, 0] },
};

const C = {
  bg: '#171918',
  floor: '#202623',
  floorAlt: '#242b27',
  wall: '#3a423d',
  wallTrim: '#56675c',
  slab: '#2c332f',
  copper: '#C8794D',
  ivory: '#F4F0E8',
  stone: '#A6A398',
  sage: '#718477',
  amber: '#C9A45C',
  brick: '#B5544B',
  steel: '#6f9aa3',
  wood: '#7b6753',
  darkMetal: '#2a312d',
};

function resolveState(
  resourceId: number | null,
  roomName: string | null,
  resources: Resource[],
  simulation: Simulation | null
): { state: string; impact: number; backupActive: boolean; isTarget: boolean } {
  if (simulation) {
    if (resourceId) {
      const rs = simulation.results.resource_states.find((r) => r.id === resourceId);
      if (rs) {
        return {
          state: rs.backup_active && rs.state !== 'failed' ? 'recovery' : rs.is_target ? 'failed' : rs.state,
          impact: rs.impact,
          backupActive: rs.backup_active,
          isTarget: rs.is_target,
        };
      }
    }
    if (roomName) {
      const rm = simulation.results.affected_rooms?.find((r) => r.room === roomName);
      if (rm) return { state: rm.state, impact: rm.max_impact, backupActive: false, isTarget: false };
    }
  }
  if (resourceId) {
    const r = resources.find((x) => x.id === resourceId);
    if (r) {
      return {
        state: r.status,
        impact: r.status === 'failed' ? 1 : r.status === 'degraded' ? 0.5 : 0,
        backupActive: false,
        isTarget: false,
      };
    }
  }
  return { state: 'operational', impact: 0, backupActive: false, isTarget: false };
}

/** Pulsing beacon for failed / recovering rooms or objects. */
const PulseBeacon: React.FC<{ position: [number, number, number]; color: string }> = ({ position, color }) => {
  const ref = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ref.current) {
      const s = 1 + Math.sin(t * 3.4) * 0.18;
      ref.current.scale.set(s, s, s);
    }
    if (ringRef.current) {
      const phase = (t * 0.9) % 1.6;
      const r = 1 + phase;
      ringRef.current.scale.set(r, r, r);
      (ringRef.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.55 - phase * 0.35);
    }
  });
  return (
    <group position={position}>
      <mesh ref={ref}>
        <octahedronGeometry args={[0.34, 0]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} roughness={0.4} />
      </mesh>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.05, 0]}>
        <ringGeometry args={[0.75, 0.9, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.45} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

/** Infrastructure conduit with flow dots. */
const FlowConduit: React.FC<{
  points: [number, number, number][];
  color: string;
  failed: boolean;
  speed?: number;
}> = ({ points, color, failed, speed = 0.32 }) => {
  const curve = useMemo(
    () => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2]))),
    [points]
  );
  const dot1 = useRef<THREE.Mesh>(null);
  const dot2 = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (failed) return;
    const t1 = (clock.elapsedTime * speed) % 1;
    const t2 = (clock.elapsedTime * speed + 0.5) % 1;
    if (dot1.current) dot1.current.position.copy(curve.getPointAt(t1));
    if (dot2.current) dot2.current.position.copy(curve.getPointAt(t2));
  });
  const sampled = useMemo(
    () => curve.getPoints(20).map((v) => [v.x, v.y, v.z] as [number, number, number]),
    [curve]
  );
  return (
    <group>
      <Line
        points={sampled}
        color={color}
        lineWidth={failed ? 2.2 : 1.3}
        dashed={failed}
        dashSize={0.9}
        gapSize={0.6}
        transparent
        opacity={failed ? 0.85 : 0.45}
      />
      {!failed && (
        <>
          <mesh ref={dot1}>
            <sphereGeometry args={[0.18, 10, 10]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <mesh ref={dot2}>
            <sphereGeometry args={[0.15, 10, 10]} />
            <meshBasicMaterial color={color} />
          </mesh>
        </>
      )}
    </group>
  );
};

/** Instanced chairs — one draw call per room. */
const InstancedChairs: React.FC<{ positions: Array<[number, number, number, number]>; color: string }> = ({
  positions,
  color,
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    if (!meshRef.current) return;
    positions.forEach(([x, y, z, rot], i) => {
      dummy.position.set(x, y + 0.42, z);
      dummy.rotation.set(0, rot, 0);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [positions, dummy]);
  if (!positions.length) return null;
  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, positions.length]} castShadow receiveShadow>
      <boxGeometry args={[0.46, 0.08, 0.46]} />
      <meshStandardMaterial color={color} roughness={0.82} />
    </instancedMesh>
  );
};

/** Procedural furniture / equipment library. Reusable, correctly scaled. */
const FurnitureModel: React.FC<{
  type: string;
  w: number;
  d: number;
  h: number;
  tint: string;
  failed: boolean;
  recovering: boolean;
  powerDown: boolean;
  backupActive: boolean;
  waterFill?: number;
  resourceCategory?: string;
}> = ({ type, w, d, h, tint, failed, recovering, powerDown, backupActive, waterFill = 0.72, resourceCategory }) => {
  const t = type.toLowerCase();
  const emissive = failed ? C.brick : recovering ? C.copper : '#000000';
  const emissiveIntensity = failed ? 0.35 : recovering ? 0.22 : 0;

  if (t === 'water_tank') {
    const r = Math.min(w, d) / 2;
    return (
      <group>
        <mesh position={[0, 0, 0]} castShadow>
          <cylinderGeometry args={[r, r, h, 28]} />
          <meshStandardMaterial color="#b9c4bf" transparent opacity={0.22} roughness={0.25} metalness={0.1} />
        </mesh>
        <mesh position={[0, -h / 2 + (h * waterFill) / 2, 0]}>
          <cylinderGeometry args={[r - 0.12, r - 0.12, Math.max(0.1, h * waterFill), 24]} />
          <meshStandardMaterial
            color={failed ? C.brick : C.steel}
            emissive={failed ? C.brick : C.steel}
            emissiveIntensity={0.18}
            transparent
            opacity={0.78}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[0, h / 2 + 0.06, 0]}>
          <cylinderGeometry args={[r * 0.98, r * 0.98, 0.1, 24]} />
          <meshStandardMaterial color={C.darkMetal} roughness={0.6} metalness={0.5} />
        </mesh>
      </group>
    );
  }

  if (t === 'stage') {
    return (
      <group>
        <mesh position={[0, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color={tint} roughness={0.75} />
        </mesh>
        <mesh position={[0, -h / 2 + 0.15, d / 2 + 0.45]}>
          <boxGeometry args={[w * 0.36, 0.3, 0.9]} />
          <meshStandardMaterial color={C.wall} roughness={0.8} />
        </mesh>
        <mesh position={[0, h / 2 + 1.35, -d / 2 + 0.22]} castShadow>
          <boxGeometry args={[w * 0.78, 2.5, 0.16]} />
          <meshStandardMaterial
            color={powerDown ? '#121615' : '#1f2b27'}
            emissive={powerDown ? '#000000' : backupActive ? C.copper : C.sage}
            emissiveIntensity={powerDown ? 0 : 0.45}
            roughness={0.5}
          />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * (w / 2 - 0.5), h / 2 + 0.55, -d / 2 + 0.9]}>
            <boxGeometry args={[0.28, 0.42, 1.3]} />
            <meshStandardMaterial color={C.darkMetal} roughness={0.5} metalness={0.4} />
          </mesh>
        ))}
      </group>
    );
  }

  if (t === 'table' || t === 'desk' || t === 'workstation') {
    const topH = 0.08;
    const legH = Math.max(0.5, h - topH);
    return (
      <group>
        <mesh position={[0, h / 2 - topH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, topH, d]} />
          <meshStandardMaterial color={tint} roughness={0.72} />
        </mesh>
        {[
          [-w / 2 + 0.12, -d / 2 + 0.12],
          [w / 2 - 0.12, -d / 2 + 0.12],
          [-w / 2 + 0.12, d / 2 - 0.12],
          [w / 2 - 0.12, d / 2 - 0.12],
        ].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, -h / 2 + legH / 2, lz]}>
            <boxGeometry args={[0.07, legH, 0.07]} />
            <meshStandardMaterial color={C.darkMetal} roughness={0.6} metalness={0.4} />
          </mesh>
        ))}
        {t === 'workstation' && (
          <group position={[0, h / 2 + 0.28, -d / 2 + 0.28]}>
            <mesh>
              <boxGeometry args={[Math.min(1.0, w * 0.5), 0.58, 0.05]} />
              <meshStandardMaterial color="#141817" emissive={powerDown ? '#000000' : C.sage} emissiveIntensity={powerDown ? 0 : 0.3} />
            </mesh>
            <mesh position={[0, -0.32, 0.08]}>
              <boxGeometry args={[0.3, 0.06, 0.2]} />
              <meshStandardMaterial color={C.darkMetal} />
            </mesh>
          </group>
        )}
      </group>
    );
  }

  if (t === 'chair') {
    return (
      <group>
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[w * 0.9, 0.08, d * 0.9]} />
          <meshStandardMaterial color={tint} roughness={0.82} />
        </mesh>
        <mesh position={[0, h / 2 - 0.25, -d * 0.42]}>
          <boxGeometry args={[w * 0.9, Math.max(0.35, h - 0.55), 0.06]} />
          <meshStandardMaterial color={tint} roughness={0.82} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * w * 0.36, -h / 2 + 0.2, 0]}>
            <boxGeometry args={[0.05, 0.4, 0.05]} />
            <meshStandardMaterial color={C.darkMetal} />
          </mesh>
        ))}
      </group>
    );
  }

  if (t === 'registration' || t === 'food_counter' || t === 'food_station' || t === 'counter') {
    return (
      <group>
        <mesh position={[0, -h / 2 + h * 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h * 0.84, d]} />
          <meshStandardMaterial color={tint} roughness={0.72} />
        </mesh>
        <mesh position={[0, h / 2 - 0.04, 0]}>
          <boxGeometry args={[w + 0.12, 0.08, d + 0.12]} />
          <meshStandardMaterial color="#d8d2c4" roughness={0.55} />
        </mesh>
        {t !== 'registration' && (
          <mesh position={[0, h / 2 + 0.12, 0]}>
            <boxGeometry args={[w * 0.55, 0.14, d * 0.5]} />
            <meshStandardMaterial color={C.amber} roughness={0.65} />
          </mesh>
        )}
      </group>
    );
  }

  if (t === 'screen' || t === 'presentation_screen' || t === 'projector') {
    if (t === 'projector') {
      return (
        <group>
          <mesh position={[0, -h / 2 + 0.16, 0]}>
            <boxGeometry args={[0.06, 0.32, 0.06]} />
            <meshStandardMaterial color={C.darkMetal} metalness={0.5} />
          </mesh>
          <mesh position={[0, h / 2, 0]} castShadow>
            <boxGeometry args={[w * 0.7, 0.3, d * 0.8]} />
            <meshStandardMaterial color={C.darkMetal} roughness={0.45} metalness={0.45} />
          </mesh>
          <mesh position={[0, h / 2, d * 0.42]}>
            <cylinderGeometry args={[0.12, 0.12, 0.12, 12]} />
            <meshBasicMaterial color={powerDown ? '#202623' : '#e9e2cf'} />
          </mesh>
        </group>
      );
    }
    return (
      <group>
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[w, h, 0.1]} />
          <meshStandardMaterial
            color={powerDown ? '#111514' : '#202b27'}
            emissive={powerDown ? '#000000' : C.sage}
            emissiveIntensity={powerDown ? 0 : 0.32}
            roughness={0.4}
          />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * w * 0.42, -h / 2 - 0.45, 0]}>
            <boxGeometry args={[0.08, 0.9, 0.08]} />
            <meshStandardMaterial color={C.darkMetal} metalness={0.5} />
          </mesh>
        ))}
      </group>
    );
  }

  if (t === 'generator') {
    return (
      <group>
        <mesh position={[0, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color={tint} roughness={0.58} metalness={0.35} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
        <mesh position={[w * 0.32, h / 2 + 0.45, 0]} castShadow>
          <cylinderGeometry args={[0.14, 0.18, 0.9, 10]} />
          <meshStandardMaterial color={C.darkMetal} metalness={0.6} roughness={0.35} />
        </mesh>
        {[-0.28, 0, 0.28].map((o) => (
          <mesh key={o} position={[o * w, 0, d / 2 + 0.02]}>
            <boxGeometry args={[w * 0.16, h * 0.42, 0.04]} />
            <meshStandardMaterial color="#1b211e" roughness={0.8} />
          </mesh>
        ))}
      </group>
    );
  }

  if (t === 'server_rack' || t === 'network_rack') {
    const rackColor = stateColorEmissive(failed, recovering);
    return (
      <group>
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color="#232b27" roughness={0.55} metalness={0.35} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
        {[0.25, 0.05, -0.15].map((y, i) => (
          <mesh key={i} position={[0, y * h, d / 2 + 0.02]}>
            <boxGeometry args={[w * 0.72, 0.05, 0.03]} />
            <meshStandardMaterial color={rackColor} emissive={rackColor} emissiveIntensity={0.9} />
          </mesh>
        ))}
      </group>
    );
  }

  if (t === 'sound_system' || t === 'speaker') {
    return (
      <group>
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[w * 0.6, h, d * 0.7]} />
          <meshStandardMaterial color={C.darkMetal} roughness={0.6} />
        </mesh>
        <mesh position={[0, h * 0.22, d * 0.36]}>
          <cylinderGeometry args={[w * 0.2, w * 0.2, 0.04, 16]} />
          <meshStandardMaterial color="#4a534d" roughness={0.7} />
        </mesh>
      </group>
    );
  }

  if (t === 'lighting_rig' || t === 'lighting') {
    return (
      <group>
        <mesh position={[0, h / 2 - 0.1, 0]} castShadow>
          <boxGeometry args={[w, 0.1, 0.12]} />
          <meshStandardMaterial color={C.darkMetal} metalness={0.5} roughness={0.4} />
        </mesh>
        {[-0.32, 0, 0.32].map((o) => (
          <mesh key={o} position={[o * w, h / 2 - 0.35, 0]} rotation={[Math.PI / 4, 0, 0]}>
            <coneGeometry args={[0.16, 0.34, 12]} />
            <meshStandardMaterial
              color={C.darkMetal}
              emissive={powerDown ? '#000000' : backupActive ? C.amber : C.ivory}
              emissiveIntensity={powerDown ? 0 : 0.55}
            />
          </mesh>
        ))}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * w * 0.46, -h / 2 + 0.2, 0]}>
            <boxGeometry args={[0.06, h - 0.4, 0.06]} />
            <meshStandardMaterial color={C.darkMetal} metalness={0.5} />
          </mesh>
        ))}
      </group>
    );
  }

  if (t === 'bus') {
    return (
      <group>
        <mesh position={[0, -h * 0.12, 0]} castShadow>
          <boxGeometry args={[w, h * 0.72, d]} />
          <meshStandardMaterial color="#b9b6ab" roughness={0.5} metalness={0.25} />
        </mesh>
        <mesh position={[w * 0.22, h * 0.12, 0]}>
          <boxGeometry args={[w * 0.46, h * 0.3, d + 0.04]} />
          <meshStandardMaterial color="#1c2220" roughness={0.25} metalness={0.5} />
        </mesh>
        {[-w * 0.3, w * 0.3].map((x) => (
          <mesh key={x} position={[x, -h / 2 + 0.18, d / 2]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.34, 0.34, 0.18, 14]} />
            <meshStandardMaterial color="#151917" roughness={0.9} />
          </mesh>
        ))}
      </group>
    );
  }

  if (t === 'first_aid' || t === 'emergency') {
    return (
      <group>
        <mesh castShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color="#d9d5c9" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, d / 2 + 0.02]}>
          <boxGeometry args={[w * 0.5, h * 0.16, 0.02]} />
          <meshStandardMaterial color={C.brick} />
        </mesh>
        <mesh position={[0, 0, d / 2 + 0.02]}>
          <boxGeometry args={[w * 0.16, h * 0.5, 0.02]} />
          <meshStandardMaterial color={C.brick} />
        </mesh>
      </group>
    );
  }

  if (t === 'exit_sign' || t === 'door') {
    return (
      <group>
        <mesh castShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color={tint} roughness={0.65} />
        </mesh>
        {t === 'exit_sign' && (
          <mesh position={[0, 0, d / 2 + 0.02]}>
            <boxGeometry args={[w * 0.7, h * 0.4, 0.02]} />
            <meshStandardMaterial color={C.sage} emissive={powerDown ? C.brick : C.sage} emissiveIntensity={0.8} />
          </mesh>
        )}
      </group>
    );
  }

  // generic / equipment fallback
  return (
    <group>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial
          color={tint}
          roughness={0.65}
          metalness={resourceCategory === 'equipment' ? 0.25 : 0.1}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
    </group>
  );
};

function stateColorEmissive(failed: boolean, recovering: boolean) {
  return failed ? C.brick : recovering ? C.copper : C.sage;
}

function objectTint(type: string, state: string, isSelected: boolean) {
  if (isSelected) return C.copper;
  if (state !== 'operational') return stateColor(state);
  switch (type) {
    case 'generator':
      return '#8a5c3d';
    case 'water_tank':
      return C.steel;
    case 'server_rack':
    case 'network_rack':
      return '#35423c';
    case 'food_station':
    case 'food_counter':
      return '#9c8354';
    case 'registration':
      return '#4c5b52';
    case 'stage':
      return '#2c332f';
    case 'table':
    case 'desk':
    case 'workstation':
      return C.wood;
    case 'chair':
      return '#59635c';
    case 'bus':
      return '#b9b6ab';
    case 'screen':
    case 'presentation_screen':
      return '#1f2a26';
    default:
      return '#6b736c';
  }
}

/** Wall segment with a door opening on one side of a room. */
const RoomWalls: React.FC<{ room: VenueRoom; wallH: number; targetColor: THREE.Color }> = ({
  room,
  wallH,
  targetColor,
}) => {
  const matRefs = useRef<Record<string, THREE.MeshStandardMaterial | null>>({});
  useFrame((_, dt) => {
    const k = Math.min(1, dt * 4.5);
    Object.values(matRefs.current).forEach((m) => {
      if (m) m.color.lerp(targetColor, k);
    });
  });
  const walls: Array<{ side: 'north' | 'south' | 'east' | 'west'; length: number; x: number; z: number; rotY: number }> = [
    { side: 'north', length: room.width, x: 0, z: -room.depth / 2, rotY: 0 },
    { side: 'south', length: room.width, x: 0, z: room.depth / 2, rotY: 0 },
    { side: 'west', length: room.depth, x: -room.width / 2, z: 0, rotY: Math.PI / 2 },
    { side: 'east', length: room.depth, x: room.width / 2, z: 0, rotY: Math.PI / 2 },
  ];
  const doorsBySide = (side: string): VenueDoor[] =>
    (room.doors || []).filter((d) => d.wall === side && d.width > 0 && d.width < 6);

  return (
    <group>
      {walls.map((w) => {
        const doors = doorsBySide(w.side);
        const segments: Array<{ start: number; end: number }> = [];
        if (doors.length === 0) {
          segments.push({ start: -w.length / 2, end: w.length / 2 });
        } else {
          let cursor = -w.length / 2;
          for (const d of [...doors].sort((a, b) => a.offset - b.offset)) {
            const dc = -w.length / 2 + Math.max(0, Math.min(1, d.offset)) * w.length;
            const s = Math.max(-w.length / 2, dc - d.width / 2);
            const e = Math.min(w.length / 2, dc + d.width / 2);
            if (s > cursor + 0.05) segments.push({ start: cursor, end: s });
            cursor = e;
          }
          if (cursor < w.length / 2 - 0.05) segments.push({ start: cursor, end: w.length / 2 });
        }
        return (
          <group key={w.side} position={[w.x, 0, w.z]} rotation={[0, w.rotY, 0]}>
            {segments.map((seg, i) => {
              const len = seg.end - seg.start;
              return (
                <mesh key={i} position={[(seg.start + seg.end) / 2, wallH / 2, 0]} castShadow receiveShadow>
                  <boxGeometry args={[len, wallH, WALL_T]} />
                  <meshStandardMaterial
                    ref={(m) => {
                      matRefs.current[`${w.side}-${i}`] = m;
                    }}
                    color={targetColor}
                    roughness={0.88}
                    metalness={0.02}
                  />
                </mesh>
              );
            })}
            {/* threshold sill over the doorway */}
            {doors.map((d, i) => {
              const dc = -w.length / 2 + Math.max(0, Math.min(1, d.offset)) * w.length;
              return (
                <mesh key={`door-${i}`} position={[dc, wallH - 0.16, 0]}>
                  <boxGeometry args={[d.width, 0.32, WALL_T + 0.02]} />
                  <meshStandardMaterial color={C.wallTrim} roughness={0.8} />
                </mesh>
              );
            })}
          </group>
        );
      })}
    </group>
  );
};

/** Dimension lines around a selected room (width / depth). */
const RoomDimensions: React.FC<{ room: VenueRoom; wallH: number }> = ({ room, wallH }) => {
  const y = 0.12;
  const off = 0.7;
  const x0 = -room.width / 2;
  const x1 = room.width / 2;
  const z0 = -room.depth / 2;
  const z1 = room.depth / 2;
  const lineColor = C.copper;
  return (
    <group>
      <Line points={[[x0, y, z1 + off], [x1, y, z1 + off]]} color={lineColor} lineWidth={1.4} />
      <Line points={[[x0, y, z1 + off - 0.25], [x0, y, z1 + off + 0.25]]} color={lineColor} lineWidth={1.4} />
      <Line points={[[x1, y, z1 + off - 0.25], [x1, y, z1 + off + 0.25]]} color={lineColor} lineWidth={1.4} />
      <Line points={[[x1 + off, y, z0], [x1 + off, y, z1]]} color={lineColor} lineWidth={1.4} />
      <Line points={[[x1 + off - 0.25, y, z0], [x1 + off + 0.25, y, z0]]} color={lineColor} lineWidth={1.4} />
      <Line points={[[x1 + off - 0.25, y, z1], [x1 + off + 0.25, y, z1]]} color={lineColor} lineWidth={1.4} />
      <Html position={[(x0 + x1) / 2, 0.4, z1 + off + 0.55]} center zIndexRange={[4, 0]}>
        <div className="pointer-events-none whitespace-nowrap border border-[#C8794D]/60 bg-[#171918]/92 px-1.5 py-0.5 font-mono text-[9px] tracking-wider text-[#F4F0E8]">
          {room.width.toFixed(1)} m
        </div>
      </Html>
      <Html position={[x1 + off + 0.55, 0.4, (z0 + z1) / 2]} center zIndexRange={[4, 0]}>
        <div className="pointer-events-none whitespace-nowrap border border-[#C8794D]/60 bg-[#171918]/92 px-1.5 py-0.5 font-mono text-[9px] tracking-wider text-[#F4F0E8]">
          {room.depth.toFixed(1)} m
        </div>
      </Html>
      <Html position={[0, wallH + 0.2, 0]} center zIndexRange={[4, 0]}>
        <div className="pointer-events-none whitespace-nowrap font-mono text-[8px] tracking-[0.18em] text-[#C8794D]">
          H {room.height.toFixed(1)} m · CAP {room.capacity}
        </div>
      </Html>
    </group>
  );
};

/** A small activity marker token shown only while a simulation is active. */
const ActivityMarker: React.FC<{
  position: [number, number, number];
  state: string;
  impact: number;
}> = ({ position, state, impact }) => {
  const groupRef = useRef<THREE.Group>(null);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const born = useRef<number | null>(null);
  const target = useMemo(
    () => new THREE.Color(state === 'failed' ? C.brick : state === 'degraded' || state === 'warning' ? C.amber : C.sage),
    [state]
  );
  useFrame(({ clock }, dt) => {
    if (born.current === null) born.current = clock.elapsedTime;
    const age = clock.elapsedTime - born.current;
    const grow = Math.min(1, age / 0.45);
    const eased = 1 - Math.pow(1 - grow, 3);
    if (groupRef.current) {
      const amp = 0.05 + Math.min(0.06, impact * 0.05);
      const pulse = state === 'failed' && age > 0.5 ? 1 + Math.sin(age * 5.2) * amp : 1;
      groupRef.current.scale.setScalar(Math.max(0.001, eased * pulse));
    }
    if (matRef.current) {
      const k = Math.min(1, dt * 5);
      matRef.current.color.lerp(target, k);
      matRef.current.emissive.lerp(target, k);
    }
  });
  return (
    <group ref={groupRef} position={position} scale={0.001}>
      <mesh position={[0, 0.3, 0]}>
        <octahedronGeometry args={[0.21, 0]} />
        <meshStandardMaterial ref={matRef} color={C.sage} emissive={C.sage} emissiveIntensity={0.9} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[0.016, 0.016, 0.6, 6]} />
        <meshStandardMaterial color="#5b625c" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.17, 0.21, 18]} />
        <meshBasicMaterial color={target} transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

const RoomMesh: React.FC<{
  room: VenueRoom;
  floorOffsetY: number;
  floorW: number;
  floorD: number;
  stateInfo: { state: string; impact: number; backupActive: boolean };
  isSelected: boolean;
  showLabels: boolean;
  showCrowd: boolean;
  powerDown: boolean;
  occupancyCount: number;
  onSelect: () => void;
  simActivities?: Array<{ id: number; name: string; state: string; impact: number }>;
}> = ({
  room,
  floorOffsetY,
  floorW,
  floorD,
  stateInfo,
  isSelected,
  showLabels,
  showCrowd,
  powerDown,
  occupancyCount,
  onSelect,
  simActivities = [],
}) => {
  const cx = room.x + room.width / 2 - floorW / 2;
  const cz = room.y + room.depth / 2 - floorD / 2;
  const wallH = Math.min(room.height || 4, 3.4);
  const isCorridor = room.room_type === 'corridor';
  const baseFloor =
    stateInfo.state === 'operational'
      ? isCorridor
        ? '#232a26'
        : mixHex(room.color || C.sage, C.floorAlt, 0.62)
      : stateColor(stateInfo.state);
  const wallTarget = useMemo(() => new THREE.Color(isSelected ? C.copper : mixHex(baseFloor, C.wall, 0.55)), [baseFloor, isSelected]);
  const floorRef = useRef<THREE.MeshStandardMaterial>(null);
  const selMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const floorGoal = useMemo(
    () => new THREE.Color(powerDown && room.room_type !== 'power' ? '#151a18' : isSelected ? mixHex(baseFloor, C.copper, 0.55) : baseFloor),
    [powerDown, baseFloor, isSelected, room.room_type]
  );
  useFrame((_, dt) => {
    if (floorRef.current) floorRef.current.color.lerp(floorGoal, Math.min(1, dt * 5));
    if (selMatRef.current) {
      const goal = isSelected ? 0.4 : 0;
      selMatRef.current.opacity += (goal - selMatRef.current.opacity) * Math.min(1, dt * 6);
      selMatRef.current.visible = selMatRef.current.opacity > 0.015;
    }
  });

  // Generated seating layout for large session rooms (instanced)
  const generatedChairs = useMemo(() => {
    if (isCorridor || room.room_type === 'corridor') return [] as Array<[number, number, number, number]>;
    if (!['hall', 'seminar', 'lab', 'auditorium', 'training'].includes(room.room_type)) return [];
    const cols = Math.max(2, Math.min(8, Math.floor((room.width - 3) / 1.1)));
    const rows = Math.max(1, Math.min(6, Math.floor((room.depth - 3) / 1.3)));
    const out: Array<[number, number, number, number]> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = -((cols - 1) * 1.1) / 2 + c * 1.1;
        const z = -((rows - 1) * 1.3) / 2 + r * 1.3 + 0.6;
        if (z < room.depth / 2 - 1.0) out.push([x, 0.16, z, 0]);
      }
    }
    return out;
  }, [room.room_type, room.width, room.depth, isCorridor]);

  const crowdedRatio = room.capacity > 0 ? occupancyCount / room.capacity : 0;

  return (
    <group
      position={[cx, floorOffsetY, cz]}
      rotation={[0, (-room.rotation * Math.PI) / 180, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Room floor slab with thin skirting */}
      <mesh position={[0, 0.1, 0]} receiveShadow>
        <boxGeometry args={[room.width, 0.2, room.depth]} />
        <meshStandardMaterial ref={floorRef} color={baseFloor} roughness={0.78} metalness={0.04} />
      </mesh>
      {!isCorridor && (
        <mesh position={[0, 0.22, 0]} receiveShadow>
          <boxGeometry args={[room.width - 0.3, 0.04, room.depth - 0.3]} />
          <meshStandardMaterial color={powerDown && room.room_type !== 'power' ? '#1c2320' : mixHex(baseFloor, C.ivory, 0.06)} roughness={0.86} />
        </mesh>
      )}

      {/* Walls with door openings */}
      {!isCorridor && <RoomWalls room={room} wallH={wallH} targetColor={wallTarget} />}

      {/* Corridor guide line */}
      {isCorridor && (
        <mesh position={[0, 0.14, 0]}>
          <boxGeometry args={[Math.max(0.4, room.width - 1.2), 0.03, Math.max(0.4, room.depth - 1.2)]} />
          <meshStandardMaterial color={powerDown ? C.brick : '#2c3530'} emissive={powerDown ? C.brick : '#000000'} emissiveIntensity={powerDown ? 0.3 : 0} />
        </mesh>
      )}

      {/* Generated instanced seating */}
      {generatedChairs.length > 0 && <InstancedChairs positions={generatedChairs} color="#4e5952" />}

      {/* Live crowd occupancy markers */}
      {showCrowd && occupancyCount > 0 && !isCorridor && (
        <group position={[0, 0.42, 0]}>
          {Array.from({ length: Math.min(14, Math.max(2, Math.round(occupancyCount / 40))) }).map((_, i) => {
            const cols = 4;
            const gx = -room.width * 0.28 + (i % cols) * (room.width * 0.18);
            const gz = -room.depth * 0.2 + Math.floor(i / cols) * (room.depth * 0.16);
            return (
              <mesh key={i} position={[gx, 0, gz]}>
                <capsuleGeometry args={[0.12, 0.3, 3, 6]} />
                <meshStandardMaterial color={crowdedRatio >= 0.9 ? C.brick : crowdedRatio >= 0.7 ? C.amber : C.ivory} roughness={0.7} />
              </mesh>
            );
          })}
        </group>
      )}

      {isSelected && <RoomDimensions room={room} wallH={wallH} />}
      <mesh position={[0, 0.24, 0]} visible={false}>
        <boxGeometry args={[room.width + 0.3, 0.06, room.depth + 0.3]} />
        <meshBasicMaterial ref={selMatRef} color={C.copper} transparent opacity={0} depthWrite={false} />
      </mesh>

      {simActivities.length > 0 && !isCorridor && (
        <group position={[0, 0.95, -room.depth / 2 + 1.15]}>
          {simActivities.map((a, i) => {
            const n = simActivities.length;
            const spacing = Math.min(1.5, Math.max(0.85, (room.width - 2.4) / Math.max(1, n)));
            const x = (i - (n - 1) / 2) * spacing;
            return (
              <ActivityMarker
                key={a.id}
                position={[x, 0, 0]}
                state={a.state}
                impact={a.impact}
              />
            );
          })}
        </group>
      )}

      {(stateInfo.state === 'failed' || stateInfo.state === 'recovery') && (
        <PulseBeacon position={[0, wallH + 0.9, 0]} color={stateColor(stateInfo.state)} />
      )}

      {showLabels && !isCorridor && (
        <Html position={[0, wallH + 0.55, 0]} center zIndexRange={[5, 0]}>
          <div
            className="pointer-events-none whitespace-nowrap px-1.5 py-[2px] font-mono text-[9px] tracking-[0.08em]"
            style={{
              backgroundColor: isSelected ? 'rgba(200,121,77,0.92)' : 'rgba(23,25,24,0.82)',
              color: isSelected ? '#171918' : '#F4F0E8',
              border: `1px solid ${isSelected ? C.copper : 'rgba(244,240,232,0.16)'}`,
            }}
          >
            {room.name}
            {stateInfo.impact >= 0.25 && (
              <span className="ml-1 font-bold" style={{ color: isSelected ? '#171918' : stateColor(stateInfo.state) }}>
                {Math.round(stateInfo.impact * 100)}%
              </span>
            )}
          </div>
        </Html>
      )}
    </group>
  );
};

const ObjectMesh: React.FC<{
  obj: VenueObject;
  floorOffsetY: number;
  floorW: number;
  floorD: number;
  stateInfo: { state: string; impact: number; backupActive: boolean };
  linkedResource?: Resource;
  powerDown: boolean;
  isSelected: boolean;
  showLabel: boolean;
  onSelect: () => void;
}> = ({ obj, floorOffsetY, floorW, floorD, stateInfo, linkedResource, powerDown, isSelected, showLabel, onSelect }) => {
  const cx = obj.x + obj.width / 2 - floorW / 2;
  const cz = obj.y + obj.depth / 2 - floorD / 2;
  const cy = floorOffsetY + 0.2 + obj.z + obj.height / 2;
  const tint = objectTint(obj.object_type, stateInfo.state, isSelected);
  const waterFill =
    obj.object_type === 'water_tank' && linkedResource && linkedResource.required_quantity > 0
      ? Math.max(0.12, Math.min(1, linkedResource.available_quantity / linkedResource.required_quantity))
      : 0.72;

  return (
    <group
      position={[cx, cy, cz]}
      rotation={[0, (-obj.rotation * Math.PI) / 180, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <FurnitureModel
        type={obj.object_type}
        w={obj.width}
        d={obj.depth}
        h={obj.height}
        tint={tint}
        failed={stateInfo.state === 'failed'}
        recovering={stateInfo.state === 'recovery'}
        powerDown={powerDown}
        backupActive={stateInfo.backupActive}
        waterFill={waterFill}
        resourceCategory={linkedResource?.category}
      />
      {isSelected && (
        <mesh position={[0, -obj.height / 2 - 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[Math.max(obj.width, obj.depth) * 0.6, Math.max(obj.width, obj.depth) * 0.6 + 0.14, 32]} />
          <meshBasicMaterial color={C.copper} side={THREE.DoubleSide} />
        </mesh>
      )}
      {(stateInfo.state === 'failed' || stateInfo.state === 'recovery') && (
        <PulseBeacon position={[0, obj.height / 2 + 0.9, 0]} color={stateColor(stateInfo.state)} />
      )}
      {showLabel && isSelected && (
        <Html position={[0, obj.height / 2 + 0.45, 0]} center zIndexRange={[5, 0]}>
          <div className="pointer-events-none whitespace-nowrap bg-[#C8794D] px-1.5 py-[2px] font-mono text-[9px] text-[#171918]">
            {obj.name}
          </div>
        </Html>
      )}
    </group>
  );
};

function mixHex(a: string, b: string, t: number): string {
  try {
    const ca = new THREE.Color(a);
    const cb = new THREE.Color(b);
    return `#${ca.lerp(cb, t).getHexString()}`;
  } catch {
    return a;
  }
}

const CameraRig: React.FC<{
  resetSignal: number;
  preset: CameraPreset;
  selected: { kind: 'room' | 'object'; id: number } | null;
  layout: VenueLayout;
  activeFloorId: number | 'all';
}> = ({ resetSignal, preset, selected, layout, activeFloorId }) => {
  const controlsRef = useRef<any>(null);
  const { camera, invalidate } = useThree();
  const goalPos = useRef(new THREE.Vector3(...PRESETS.overview.pos));
  const goalTarget = useRef(new THREE.Vector3(...PRESETS.overview.target));
  const animating = useRef(false);
  const layoutRef = useRef(layout);
  const floorModeRef = useRef(activeFloorId);

  useEffect(() => {
    layoutRef.current = layout;
    floorModeRef.current = activeFloorId;
  }, [layout, activeFloorId]);

  useEffect(() => {
    const p = PRESETS[preset] || PRESETS.overview;
    goalPos.current.set(...p.pos);
    goalTarget.current.set(...p.target);
    if (prefersReducedMotion()) {
      animating.current = false;
      camera.position.copy(goalPos.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(goalTarget.current);
        controlsRef.current.update();
      }
      invalidate();
      return;
    }
    animating.current = true;
    invalidate();
  }, [preset, resetSignal, invalidate, camera]);

  const selKey = selected ? `${selected.kind}-${selected.id}` : '';
  useEffect(() => {
    if (!selected) return;
    const currentLayout = layoutRef.current;
    const floorMode = floorModeRef.current;
    let target: THREE.Vector3 | null = null;
    let dist = 18;
    if (selected.kind === 'room') {
      const room = currentLayout.rooms.find((r) => r.id === selected.id);
      const floor = room ? currentLayout.floors.find((f) => f.id === room.floor_id) : undefined;
      if (room && floor) {
        const fy = floorMode === 'all' ? floor.level * FLOOR_SPACING : 0;
        target = new THREE.Vector3(
          room.x + room.width / 2 - floor.width_m / 2,
          fy + 1.2,
          room.y + room.depth / 2 - floor.depth_m / 2
        );
        dist = Math.min(44, Math.max(17, Math.max(room.width, room.depth) * 1.15 + 8));
      }
    } else {
      const obj = currentLayout.objects.find((o) => o.id === selected.id);
      const floor = obj ? currentLayout.floors.find((f) => f.id === obj.floor_id) : undefined;
      if (obj && floor) {
        const fy = floorMode === 'all' ? floor.level * FLOOR_SPACING : 0;
        target = new THREE.Vector3(
          obj.x + obj.width / 2 - floor.width_m / 2,
          fy + 1.2,
          obj.y + obj.depth / 2 - floor.depth_m / 2
        );
        dist = 16;
      }
    }
    if (target) {
      goalTarget.current.copy(target);
      goalPos.current.set(target.x + dist * 0.62, target.y + dist * 0.58, target.z + dist * 0.95);
      if (prefersReducedMotion()) {
        animating.current = false;
        camera.position.copy(goalPos.current);
        if (controlsRef.current) {
          controlsRef.current.target.copy(goalTarget.current);
          controlsRef.current.update();
        }
        invalidate();
        return;
      }
      animating.current = true;
      invalidate();
    }
    // Only react to a new selection. Preset and reset changes are handled above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey, invalidate, camera]);

  useFrame((_, dt) => {
    if (!animating.current || !controlsRef.current) return;
    const k = 1 - Math.exp(-dt * 4.2);
    camera.position.lerp(goalPos.current, k);
    controlsRef.current.target.lerp(goalTarget.current, k);
    controlsRef.current.update();
    const settled =
      camera.position.distanceTo(goalPos.current) < 0.12 &&
      controlsRef.current.target.distanceTo(goalTarget.current) < 0.08;
    if (settled) {
      animating.current = false;
    } else {
      invalidate();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2.02}
      minDistance={8}
      maxDistance={150}
      onStart={() => {
        animating.current = false;
      }}
    />
  );
};

/** Smoothly interpolates light levels for blackout / night / backup transitions. */
const LightingRig: React.FC<{ ambient: number; sun: number; hemi: number; sunColor: string }> = ({
  ambient,
  sun,
  hemi,
  sunColor,
}) => {
  const ambRef = useRef<THREE.AmbientLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const sunGoal = useMemo(() => new THREE.Color(sunColor), [sunColor]);
  useFrame((_, dt) => {
    const k = Math.min(1, dt * 4);
    if (ambRef.current) ambRef.current.intensity += (ambient - ambRef.current.intensity) * k;
    if (hemiRef.current) hemiRef.current.intensity += (hemi - hemiRef.current.intensity) * k;
    if (sunRef.current) {
      sunRef.current.intensity += (sun - sunRef.current.intensity) * k;
      sunRef.current.color.lerp(sunGoal, k);
    }
  });
  return (
    <>
      <hemisphereLight ref={hemiRef} args={['#dfe6dd', '#2a2f2b', hemi]} />
      <ambientLight ref={ambRef} intensity={ambient} />
      <directionalLight
        ref={sunRef}
        position={[42, 62, 38]}
        intensity={sun}
        color={sunColor}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={55}
        shadow-camera-bottom={-55}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-38, 24, -30]} intensity={0.3} color="#9ab0a3" />
    </>
  );
};

/**
 * Demand-mode render driver: renders on state changes and while a simulation is active.
 * The nominal scene stops rendering when idle instead of running a permanent loop.
 */
const SceneDriver: React.FC<{ depKey: string; continuous: boolean }> = ({ depKey, continuous }) => {
  const invalidate = useThree((s) => s.invalidate);
  const warmUntil = useRef(0);
  useEffect(() => {
    warmUntil.current = performance.now() + 1500;
    invalidate();
  }, [depKey, continuous, invalidate]);
  useFrame(() => {
    if (continuous || performance.now() < warmUntil.current) invalidate();
  });
  return null;
};

/** Smooth entrance for a floor when the visible floor set changes. */
const FloorGroup: React.FC<{ floorKey: string; children: React.ReactNode }> = ({ floorKey, children }) => {
  const ref = useRef<THREE.Group>(null);
  const progress = useRef(0);
  useEffect(() => {
    if (prefersReducedMotion()) {
      progress.current = 1;
      if (ref.current) ref.current.position.y = 0;
      return;
    }
    progress.current = 0;
    if (ref.current) ref.current.position.y = -1.4;
  }, [floorKey]);
  useFrame((_, dt) => {
    if (!ref.current || progress.current >= 1) return;
    progress.current = Math.min(1, progress.current + dt * 2.4);
    const e = 1 - Math.pow(1 - progress.current, 3);
    ref.current.position.y = -(1 - e) * 1.4;
  });
  return (
    <group ref={ref} position={[0, -1.4, 0]}>
      {children}
    </group>
  );
};

export const DigitalTwinScene: React.FC<TwinSceneProps> = ({
  layout,
  resources,
  activities,
  participants,
  dependencies,
  simulation,
  activeFloorId,
  showConduits,
  showLabels,
  showCrowd,
  nightMode,
  hiddenCategories = [],
  selected,
  onSelect,
  resetSignal,
  cameraPreset,
}) => {
  const visibleFloors = useMemo(
    () => (activeFloorId === 'all' ? layout.floors : layout.floors.filter((f) => f.id === activeFloorId)),
    [layout.floors, activeFloorId]
  );

  const powerRes = resources.find((r) => r.category === 'electricity' && !r.is_backup);
  const powerSim = simulation && powerRes ? simulation.results.resource_states.find((s) => s.id === powerRes.id) : null;
  const powerBlackout = Boolean(powerSim && powerSim.is_target && !powerSim.backup_active);
  const backupPower = Boolean(powerSim && powerSim.is_target && powerSim.backup_active);

  const occupancyByRoom = useMemo(() => {
    const map: Record<string, number> = {};
    activities.forEach((a) => {
      if (a.room) map[a.room] = Math.max(map[a.room] || 0, a.expected_attendance || 0);
    });
    participants.forEach((p) => {
      if (p.assigned_room) {
        const roomObj = layout.rooms.find((r) => r.name === p.assigned_room);
        if (roomObj) map[p.assigned_room] = Math.max(map[p.assigned_room] || 0, Math.round(roomObj.capacity * 0.15));
      }
    });
    return map;
  }, [activities, participants, layout.rooms]);

  const conduits = useMemo(() => {
    if (!showConduits) return [];
    const anchor = new Map<number, [number, number, number]>();
    layout.objects.forEach((o) => {
      if (!o.resource_id) return;
      const fl = layout.floors.find((f) => f.id === o.floor_id);
      if (!fl || (activeFloorId !== 'all' && fl.id !== activeFloorId)) return;
      const fy = activeFloorId === 'all' ? fl.level * FLOOR_SPACING : 0;
      anchor.set(o.resource_id, [o.x + o.width / 2 - fl.width_m / 2, fy + 1.8 + o.z, o.y + o.depth / 2 - fl.depth_m / 2]);
    });
    layout.rooms.forEach((r) => {
      if (!r.resource_id || anchor.has(r.resource_id)) return;
      const fl = layout.floors.find((f) => f.id === r.floor_id);
      if (!fl || (activeFloorId !== 'all' && fl.id !== activeFloorId)) return;
      const fy = activeFloorId === 'all' ? fl.level * FLOOR_SPACING : 0;
      anchor.set(r.resource_id, [r.x + r.width / 2 - fl.width_m / 2, fy + 1.2, r.y + r.depth / 2 - fl.depth_m / 2]);
    });

    const out: Array<{ key: string; points: [number, number, number][]; color: string; failed: boolean }> = [];
    dependencies.forEach((d) => {
      if (d.source_type === 'resource' && d.target_type === 'resource') {
        const a = anchor.get(d.source_id);
        const b = anchor.get(d.target_id);
        if (!a || !b) return;
        const src = resources.find((r) => r.id === d.source_id);
        const srcState = simulation?.results.resource_states.find((s) => s.id === d.source_id);
        const failed = Boolean(srcState && (srcState.state === 'failed' || srcState.state === 'degraded') && !srcState.backup_active);
        const baseColor = failed
          ? C.brick
          : srcState?.backup_active
          ? C.copper
          : src?.category === 'electricity'
          ? C.copper
          : src?.category === 'water'
          ? C.steel
          : C.sage;
        const mid: [number, number, number] = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 3.1, (a[2] + b[2]) / 2];
        out.push({ key: `dep-${d.id}`, points: [a, mid, b], color: baseColor, failed });
      }
    });
    return out;
  }, [showConduits, layout, dependencies, resources, simulation, activeFloorId]);

  const ambientIntensity = powerBlackout ? 0.26 : nightMode ? 0.42 : backupPower ? 0.55 : 0.78;
  const sunIntensity = powerBlackout ? 0.35 : nightMode ? 0.55 : backupPower ? 0.85 : 1.35;
  const sceneDepKey = [
    activeFloorId,
    showConduits,
    showLabels,
    showCrowd,
    nightMode,
    cameraPreset,
    resetSignal,
    hiddenCategories.join('|'),
    selected ? `${selected.kind}-${selected.id}` : 'none',
    simulation?.id ?? 0,
    layout.rooms.length,
    layout.objects.length,
    activities.length,
    resources.length,
  ].join(':');

  return (
    <Canvas
      shadows
      frameloop="demand"
      dpr={[1, 1.75]}
      camera={{ position: PRESETS.overview.pos, fov: 38, near: 0.5, far: 420 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onPointerMissed={() => onSelect(null)}
    >
      <color attach="background" args={[powerBlackout ? '#101312' : C.bg]} />
      <fog attach="fog" args={[powerBlackout ? '#101312' : C.bg, 110, 240]} />

      <LightingRig
        ambient={ambientIntensity}
        sun={sunIntensity}
        hemi={powerBlackout ? 0.35 : 0.55}
        sunColor={backupPower ? '#e8c8a0' : nightMode ? '#b8c9d8' : '#fff4e2'}
      />

      {/* Ground plane and approach road */}
      <mesh position={[0, -0.34, 0]} receiveShadow>
        <boxGeometry args={[110, 0.2, 86]} />
        <meshStandardMaterial color="#1c211e" roughness={0.96} />
      </mesh>
      <mesh position={[0, -0.22, 34]} receiveShadow>
        <boxGeometry args={[104, 0.06, 5.5]} />
        <meshStandardMaterial color="#262c28" roughness={0.92} />
      </mesh>

      {/* Architectural context: trees and bollard lamps */}
      {[
        [-44, -30], [-44, -8], [-44, 14],
        [44, -30], [44, -10], [44, 12],
        [-26, -32], [0, -32], [26, -32],
      ].map(([x, z], idx) => (
        <group key={idx} position={[x, -0.24, z]}>
          <mesh position={[0, 0.9, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.2, 1.8, 7]} />
            <meshStandardMaterial color="#4a3f35" roughness={0.95} />
          </mesh>
          <mesh position={[0, 2.4, 0]} castShadow>
            <icosahedronGeometry args={[1.1, 0]} />
            <meshStandardMaterial color={nightMode || powerBlackout ? '#2b3a34' : '#465a4e'} roughness={0.9} />
          </mesh>
        </group>
      ))}
      {[[-26, 31], [0, 31], [26, 31]].map(([x, z], idx) => (
        <group key={idx} position={[x, -0.24, z]}>
          <mesh position={[0, 1.9, 0]}>
            <cylinderGeometry args={[0.06, 0.08, 3.8, 8]} />
            <meshStandardMaterial color="#39413c" metalness={0.5} roughness={0.45} />
          </mesh>
          <mesh position={[0, 3.85, 0]}>
            <sphereGeometry args={[0.2, 12, 12]} />
            <meshStandardMaterial
              color={nightMode || powerBlackout ? '#5a6057' : '#e6d9bd'}
              emissive={!powerBlackout && (nightMode || backupPower) ? '#C9A45C' : '#000000'}
              emissiveIntensity={!powerBlackout && (nightMode || backupPower) ? 1.4 : 0}
            />
          </mesh>
        </group>
      ))}

      <gridHelper args={[200, 100, '#39423c', '#252b27']} position={[0, -0.23, 0]} />

      {visibleFloors.map((floor) => {
        const fy = activeFloorId === 'all' ? floor.level * FLOOR_SPACING : 0;
        const floorRooms = layout.rooms.filter((r) => r.floor_id === floor.id);
        const floorObjects = layout.objects.filter((o) => o.floor_id === floor.id);
        return (
          <FloorGroup key={floor.id} floorKey={`${floor.id}-${activeFloorId}`}>
            {/* Floor plate + perimeter edge */}
            <mesh position={[0, fy - 0.14, 0]} receiveShadow>
              <boxGeometry args={[floor.width_m + 1.2, 0.28, floor.depth_m + 1.2]} />
              <meshStandardMaterial color={C.slab} roughness={0.88} metalness={0.06} />
            </mesh>
            <mesh position={[0, fy - 0.02, 0]}>
              <boxGeometry args={[floor.width_m, 0.04, floor.depth_m]} />
              <meshStandardMaterial color={C.floor} roughness={0.9} />
            </mesh>
            {activeFloorId === 'all' && (
              <Html position={[-floor.width_m / 2 - 1.2, fy + 0.4, -floor.depth_m / 2 + 0.4]} center zIndexRange={[3, 0]}>
                <div className="pointer-events-none whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.22em] text-[#A6A398]">
                  L{floor.level} — {floor.name}
                </div>
              </Html>
            )}

            {floorRooms.map((r) => (
              <RoomMesh
                key={r.id}
                room={r}
                floorOffsetY={fy}
                floorW={floor.width_m}
                floorD={floor.depth_m}
                stateInfo={resolveState(r.resource_id, r.name, resources, simulation)}
                isSelected={selected?.kind === 'room' && selected.id === r.id}
                showLabels={showLabels}
                showCrowd={showCrowd}
                powerDown={powerBlackout}
                occupancyCount={occupancyByRoom[r.name] || 0}
                simActivities={simulation ? simulation.results.activity_states.filter((a) => a.room === r.name) : []}
                onSelect={() => onSelect({ kind: 'room', id: r.id })}
              />
            ))}

            {floorObjects
              .filter((o) => {
                if (!o.resource_id || hiddenCategories.length === 0) return true;
                const r = resources.find((x) => x.id === o.resource_id);
                return !r || !hiddenCategories.includes(r.category);
              })
              .map((o) => (
                <ObjectMesh
                  key={o.id}
                  obj={o}
                  floorOffsetY={fy}
                  floorW={floor.width_m}
                  floorD={floor.depth_m}
                  stateInfo={resolveState(o.resource_id, null, resources, simulation)}
                  linkedResource={resources.find((x) => x.id === o.resource_id)}
                  powerDown={powerBlackout}
                  isSelected={selected?.kind === 'object' && selected.id === o.id}
                  showLabel={showLabels}
                  onSelect={() => onSelect({ kind: 'object', id: o.id })}
                />
              ))}
          </FloorGroup>
        );
      })}

      {conduits.map((c) => (
        <FlowConduit key={c.key} points={c.points} color={c.color} failed={c.failed} />
      ))}

      <SceneDriver depKey={sceneDepKey} continuous={Boolean(simulation)} />
      <CameraRig
        resetSignal={resetSignal}
        preset={cameraPreset}
        selected={selected}
        layout={layout}
        activeFloorId={activeFloorId}
      />
    </Canvas>
  );
};
