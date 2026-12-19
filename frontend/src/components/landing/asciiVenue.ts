import type { Activity, Floor, VenueLayout, VenueRoom } from '../../types';

export type AsciiSize = 'wide' | 'medium' | 'compact';

export interface AsciiSpec {
  cols: number;
  rows: number;
  compact: boolean;
  fontSize: number;
  lineHeight: number;
}

export const ASCII_SPECS: Record<AsciiSize, AsciiSpec> = {
  wide: { cols: 82, rows: 32, compact: false, fontSize: 11, lineHeight: 1.14 },
  medium: { cols: 66, rows: 28, compact: false, fontSize: 10, lineHeight: 1.15 },
  compact: { cols: 46, rows: 26, compact: true, fontSize: 9, lineHeight: 1.18 },
};

export function pickAsciiSize(containerWidth: number): AsciiSize {
  if (containerWidth >= 560) return 'wide';
  if (containerWidth >= 420) return 'medium';
  return 'compact';
}

interface RoomLabel {
  names: string[];
  subs: string[];
}

const LABELS: Record<string, RoomLabel> = {
  'Main Auditorium': { names: ['MAIN AUDITORIUM', 'MAIN HALL', 'HALL'], subs: ['800 SEATS / 28x22 M', '800 SEATS', 'HALL'] },
  'Central Atrium': { names: ['CENTRAL ATRIUM', 'ATRIUM', 'ATR'], subs: ['CIRCULATION', 'ATRIUM'] },
  'Registration Desk': { names: ['REGISTRATION', 'CHECK-IN', 'REG'], subs: ['120 / CHECK-IN', 'CHECK-IN'] },
  'Medical Post': { names: ['MEDICAL POST', 'MEDICAL', 'MED'], subs: ['FIRST AID', 'FIRST-AID', 'AID'] },
  'Food Court': { names: ['FOOD COURT', 'FOOD'], subs: ['400 / CATERING', '400 SEATS', 'CATERING'] },
  'Power Room': { names: ['POWER ROOM', 'POWER', 'PWR'], subs: ['[PWR] 1000KW', '[PWR] 1000 KW', '[PWR]'] },
  'Network Room': { names: ['NETWORK ROOM', 'NETWORK', 'NET'], subs: ['[NET] 600 MBPS', '[NET] FIBRE', '[NET]'] },
  'Water Utility Bay': { names: ['WATER UTILITY BAY', 'WATER BAY', 'WATER', 'H2O'], subs: ['[H2O] 2500 L', '[H2O] 2500L', '[H2O]'] },
  'Transit Bay': { names: ['TRANSIT BAY', 'TRANSIT', 'BUS'], subs: ['[BUS] 400 SEATS', '[BUS] 400', '[BUS]'] },
  'Seminar Hall A': { names: ['SEMINAR HALL A', 'HALL A', 'HALL-A'], subs: ['300 / HACKATHON', '300 SEATS', 'HALL A'] },
  'Seminar Hall B': { names: ['SEMINAR HALL B', 'HALL B', 'HALL-B'], subs: ['200 / TECH TALKS', '200 SEATS', 'HALL B'] },
  'Workshop Lab': { names: ['WORKSHOP LAB', 'WORKSHOP', 'LAB'], subs: ['120 / ROBOTICS', '120 SEATS', 'LAB'] },
  'Upper Gallery': { names: ['UPPER GALLERY', 'GALLERY', 'UPPER'], subs: ['CIRCULATION', 'UPPER'] },
};

const COMPACT_TYPES = new Set(['hall', 'food', 'registration', 'seminar', 'lab', 'corridor']);

export interface AsciiRect {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

export interface AsciiVenue {
  lines: string[];
  owner: Array<Array<number | null>>;
  rects: Record<number, AsciiRect>;
  spec: AsciiSpec;
  floorId: number;
}

function fitOption(options: string[] | undefined, fallback: string, width: number): string {
  if (width <= 0) return '';
  const match = options?.find((o) => o.length <= width);
  if (match) return match;
  return fallback.slice(0, width);
}

/**
 * Rasterises a real venue floor into an ASCII architectural plan.
 * Room rectangles are derived from the actual x/y/width/depth values of the venue rooms.
 * Activity labels come from the real activities assigned to each room.
 */
export function buildAsciiVenue(
  layout: VenueLayout,
  floor: Floor,
  activities: Activity[],
  spec: AsciiSpec
): AsciiVenue {
  const { cols, rows, compact } = spec;
  const grid: string[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ' '));
  const owner: Array<Array<number | null>> = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
  const rects: Record<number, AsciiRect> = {};

  // Outer blueprint frame.
  for (let c = 0; c < cols; c++) {
    grid[0][c] = c === 0 || c === cols - 1 ? '+' : '-';
    grid[rows - 1][c] = c === 0 || c === cols - 1 ? '+' : '-';
  }
  for (let r = 0; r < rows; r++) {
    grid[r][0] = '|';
    grid[r][cols - 1] = '|';
  }

  const fw = floor.width_m || 1;
  const fd = floor.depth_m || 1;
  const sx = (cols - 2) / fw;
  const sy = (rows - 2) / fd;

  let rooms = layout.rooms.filter((r) => r.floor_id === floor.id);
  if (compact) {
    const filtered = rooms.filter((r) => COMPACT_TYPES.has(r.room_type));
    rooms = filtered.length >= 2 ? filtered : rooms;
  }

  const placed: Array<{ room: VenueRoom; rect: AsciiRect }> = [];
  for (const room of rooms) {
    let c0 = 1 + Math.round(room.x * sx);
    let c1 = 1 + Math.round((room.x + room.width) * sx) - 1;
    let r0 = 1 + Math.round(room.y * sy);
    let r1 = 1 + Math.round((room.y + room.depth) * sy) - 1;
    c0 = Math.max(1, Math.min(cols - 4, c0));
    c1 = Math.max(c0 + 2, Math.min(cols - 2, c1));
    r0 = Math.max(1, Math.min(rows - 4, r0));
    r1 = Math.max(r0 + 2, Math.min(rows - 2, r1));
    placed.push({ room, rect: { c0, c1, r0, r1 } });
  }

  // Coordinate ruler derived from the real floor width.
  const topFree = placed.every((p) => p.rect.r0 >= 3);
  if (!compact && topFree) {
    const step = fw >= 60 ? 16 : Math.max(1, Math.round(fw / 4));
    const marks: number[] = [];
    for (let x = 0; x < fw; x += step) marks.push(x);
    marks.push(fw);
    for (const x of marks) {
      const label = `${Math.round(x)}M`;
      let col = 1 + Math.round(x * sx);
      if (x >= fw) col -= label.length - 1;
      for (let i = 0; i < label.length; i++) {
        const cc = col + i;
        if (cc > 0 && cc < cols - 1 && grid[2][cc] === ' ') grid[2][cc] = label[i];
      }
    }
  }

  for (const { room, rect } of placed) {
    const { c0, c1, r0, r1 } = rect;
    rects[room.id] = rect;
    const corridor = room.room_type === 'corridor';
    const hChar = corridor ? '.' : '-';
    const vChar = corridor ? ':' : '|';

    for (let c = c0; c <= c1; c++) {
      grid[r0][c] = hChar;
      grid[r1][c] = hChar;
    }
    for (let r = r0; r <= r1; r++) {
      grid[r][c0] = vChar;
      grid[r][c1] = vChar;
    }
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) owner[r][c] = room.id;
    }
    grid[r0][c0] = '+';
    grid[r0][c1] = '+';
    grid[r1][c0] = '+';
    grid[r1][c1] = '+';

    const iw = c1 - c0 - 1;
    const ih = r1 - r0 - 1;
    if (iw < 3 || ih < 1) continue;
    if (compact && corridor) continue;

    const label = LABELS[room.name] ?? {
      names: [room.name.toUpperCase()],
      subs: [`${room.capacity} PAX / ${room.room_type.toUpperCase()}`],
    };
    const lines: Array<{ kind: 'center' | 'left' | 'blank'; text: string }> = [];

    const name = fitOption(label.names, room.name.toUpperCase(), iw);
    if (name) lines.push({ kind: 'center', text: name });
    if (!compact && ih >= 4) {
      const sub = fitOption(label.subs, `${room.capacity} PAX`, iw);
      if (sub) lines.push({ kind: 'center', text: sub });
    }
    if (!compact) {
      const roomActs = activities.filter((a) => a.room === room.name);
      if (roomActs.length > 0) {
        const roomForActs = ih - lines.length - 1;
        if (roomForActs > 0) {
          lines.push({ kind: 'blank', text: '' });
          const limit = roomForActs;
          const shown = roomActs.length > limit ? Math.max(1, limit - 1) : roomActs.length;
          roomActs.slice(0, shown).forEach((a) => {
            const raw = `> ${a.name.toUpperCase()}`;
            const text = raw.length <= iw ? raw : `${raw.slice(0, Math.max(0, iw - 1))}~`;
            lines.push({ kind: 'left', text });
          });
          const remaining = roomActs.length - shown;
          if (remaining > 0 && lines.length) {
            const more = `+${remaining} MORE`;
            if (roomActs.length > limit) lines.push({ kind: 'left', text: more.slice(0, iw) });
            else lines[lines.length - 1] = { kind: 'left', text: more.slice(0, iw) };
          }
        }
      }
    }

    let row = r0 + 1;
    for (const line of lines) {
      if (row >= r1) break;
      if (line.kind === 'blank') {
        row += 1;
        continue;
      }
      const text = line.text.slice(0, iw);
      const start = c0 + 1 + (line.kind === 'center' ? Math.max(0, Math.floor((iw - text.length) / 2)) : 0);
      for (let i = 0; i < text.length; i++) {
        const cc = start + i;
        if (cc > c0 && cc < c1) grid[row][cc] = text[i];
      }
      row += 1;
    }
  }

  return {
    lines: grid.map((row) => row.join('')),
    owner,
    rects,
    spec,
    floorId: floor.id,
  };
}
