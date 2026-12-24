export type Bit = 0 | 1;

export type NetValue = Bit | 'SHORT';

export type ModuleCode =
  | '01'
  | '02'
  | '03'
  | '04'
  | '05'
  | '06'
  | '07'
  | '08'
  | '09'
  | '10'
  | '11'
  | '12'
  | '13'
  | '14'
  | '15'
  | '16';

export type PinDirection = 'INPUT' | 'OUTPUT';

export interface PinSpec {
  id: string;
  label: string;
  direction: PinDirection;
  jackCount: number;
  floatingDefault?: Bit;
  description?: string;
}

export interface ModuleSpec {
  code: ModuleCode;
  name: string;
  shortTitle: string;
  badgeColor: 'blue' | 'red';
  widthPx: number;
  pins: PinSpec[];
}

export type RowId = 'top' | 'bottom';

export interface SlotDefinition {
  slotId: string;
  row: RowId;
  index: number;
  moduleCode: ModuleCode;
}

export type WireColorId =
  | 'red'
  | 'black'
  | 'blue'
  | 'green'
  | 'yellow'
  | 'white'
  | 'orange';

export interface Wire {
  id: string;
  fromJackId: string;
  toJackId: string;
  color: WireColorId;
}

/** Unique key identifying a physical pin on a specific board slot: `${slotId}:${pinId}` */
export type PinKey = string;

/** Unique key identifying an individual banana socket: `${slotId}:${pinId}:${jackIndex}` */
export type JackId = string;

export interface FlipFlopRuntimeState {
  q: Bit;
  nq: Bit;
  prevClock: Bit;
}

export interface Module01Controls {
  /** Bistable switches X0..X9 (false = 0, true = 1) */
  switches: Record<string, boolean>;
  /** Astabilne/chwilowe pushbuttons Y0..Y2 (mapped to X10..X12) */
  buttons: Record<string, boolean>;
  /** Clock generator enabled */
  clockRunning: boolean;
  /** Current clock phase (0 or 1) */
  clockLevel: Bit;
}

export interface Module15SwitchState {
  /** true = fixed "1 •" enable; false = controlled by SEG_BL jack (active high 1) */
  segAlwaysOn: boolean;
  /** true = fixed "1 •" enable; false = controlled by MAT_BL jack (active high 1) */
  matAlwaysOn: boolean;
}

export interface Module16SwitchState {
  /** false = continuous G/H mode; true = pulse-indicator mode ("⎍") */
  ghPulseMode: boolean;
}

export interface AuxiliaryPanelControls {
  module15: Record<string, Module15SwitchState>;
  module16: Record<string, Module16SwitchState>;
}

export interface EngineRuntimeState {
  /** Previous steady-state output values keyed by PinKey (`${slotId}:${pinId}`) */
  lastOutputValues: Record<PinKey, Bit>;
  /** Edge-triggered flip-flop internal states keyed by `${slotId}:FF1` or `${slotId}:FF2` */
  flipFlops: Record<string, FlipFlopRuntimeState>;
  /** 16x4-bit RAM memory keyed by `${slotId}`, 16 words of 4 bits [D1, D2, D3, D4] */
  ramMemory: Record<string, [Bit, Bit, Bit, Bit][]>;
}

export interface NetInfo {
  netId: string;
  pinKeys: PinKey[];
  value: NetValue;
  hasDriver: boolean;
  isShort: boolean;
}

export interface SimulationSnapshot {
  /** Effective logic value observed at each pin (resolving floating defaults for inputs) */
  pinValues: Record<PinKey, NetValue>;
  /** Net information indexed by netId */
  nets: Record<string, NetInfo>;
  /** Mapping from PinKey to netId */
  pinToNet: Record<PinKey, string>;
  /** Whether any net on the board is in SHORT state */
  hasShort: boolean;
  /** IDs of wires attached to any shorted net */
  shortedWireIds: Set<string>;
  /** Set of PinKeys belonging to any shorted net */
  shortedPinKeys: Set<PinKey>;
  /** Number of delta cycles executed during this step */
  iterations: number;
  /** Whether circuit hit the iteration limit (e.g. ring oscillator) */
  hitIterationLimit: boolean;
}
