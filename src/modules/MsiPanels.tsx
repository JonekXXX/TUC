import type { ModuleCode } from '../engine/types.ts';
import {
  ModuleJacksAndLeds,
  ModulePanelShell,
  SL1_STROKE,
  SL1_YELLOW,
  SignalLabel,
  type ModuleInteractionContext,
} from './SvgPrimitives.tsx';

export function MsiPanel({
  code,
  ctx,
}: {
  code: Extract<ModuleCode, '10' | '11' | '12' | '13' | '14'>;
  ctx: ModuleInteractionContext;
}) {
  return (
    <ModulePanelShell code={code}>
      {code === '10' && <Mux74150Artwork />}
      {code === '11' && <Demux74154Artwork />}
      {code === '12' && <Comparator7485Artwork />}
      {code === '13' && <Ram7489Artwork />}
      {code === '14' && <Adder7483Artwork />}
      <ModuleJacksAndLeds code={code} ctx={ctx} />
    </ModulePanelShell>
  );
}

function Mux74150Artwork() {
  return (
    <g pointerEvents="none">
      {/* Left traces: I0..I15 & A0..A3 directly below */}
      {Array.from({ length: 16 }, (_, i) => {
        const y = 48 + i * 19;
        return <line key={`i-${i}`} x1={29} y1={y} x2={56} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />;
      })}
      {Array.from({ length: 4 }, (_, a) => {
        const y = 360 + a * 20;
        return <line key={`a-${a}`} x1={29} y1={y} x2={56} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />;
      })}

      {/* Right traces: ONLY ~S (top) and ~Y (middle) */}
      <line x1={112} y1={66} x2={141} y2={66} stroke={SL1_STROKE} strokeWidth={1.1} />
      <line x1={112} y1={205} x2={140} y2={205} stroke={SL1_STROKE} strokeWidth={1.1} />

      {/* Rectangular yellow MUX block */}
      <rect
        x={56}
        y={38}
        width={56}
        height={396}
        fill={SL1_YELLOW}
        stroke={SL1_STROKE}
        strokeWidth={1.2}
      />

      {/* Internal converging diagonal lines forming characteristic MUX trapezoid */}
      <polyline
        points="74,48 112,205 74,420"
        fill="none"
        stroke={SL1_STROKE}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />

      {/* Left internal labels: I0..I15 and A0..A3 */}
      {Array.from({ length: 16 }, (_, i) => (
        <SignalLabel key={`il-${i}`} text={`I${i}`} x={59} y={51 + i * 19} anchor="start" fontSize={8.0} />
      ))}
      {Array.from({ length: 4 }, (_, a) => (
        <SignalLabel key={`al-${a}`} text={`A${a}`} x={59} y={363 + a * 20} anchor="start" fontSize={8.2} />
      ))}

      {/* Right internal labels: ~S and ~Y (no negation circle) */}
      <SignalLabel text="~S" x={108} y={69} anchor="end" fontSize={9} />
      <SignalLabel text="~Y" x={108} y={208} anchor="end" fontSize={9.5} />
    </g>
  );
}

function Demux74154Artwork() {
  return (
    <g pointerEvents="none">
      {/* Left traces: tight ~G1/~G2 & bottom-left A0..A3 */}
      <line x1={36} y1={224} x2={70} y2={224} stroke={SL1_STROKE} strokeWidth={1.1} />
      <line x1={36} y1={248} x2={70} y2={248} stroke={SL1_STROKE} strokeWidth={1.1} />
      {Array.from({ length: 4 }, (_, a) => {
        const y = 338 + a * 24;
        return <line key={`a-${a}`} x1={36} y1={y} x2={70} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />;
      })}

      {/* Right output traces ~Y0..~Y15 */}
      {Array.from({ length: 16 }, (_, i) => {
        const y = 54 + i * 24;
        return <line key={`y-${i}`} x1={120} y1={y} x2={152} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />;
      })}

      {/* Narrower rectangular yellow DEMUX block */}
      <rect
        x={70}
        y={42}
        width={50}
        height={392}
        fill={SL1_YELLOW}
        stroke={SL1_STROKE}
        strokeWidth={1.2}
      />

      {/* Internal diverging diagonal lines from mid-left toward top-right (~Y0) and bottom-right (~Y15) */}
      <polyline
        points="103,56 70,236 103,414"
        fill="none"
        stroke={SL1_STROKE}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />

      {/* Left internal labels ~G1, ~G2, A0..A3 */}
      <SignalLabel text="~G1" x={72} y={219} anchor="start" fontSize={6.6} />
      <SignalLabel text="~G2" x={72} y={258} anchor="start" fontSize={6.6} />
      {Array.from({ length: 4 }, (_, a) => (
        <SignalLabel key={`al-${a}`} text={`A${a}`} x={73} y={341 + a * 24} anchor="start" fontSize={8.2} />
      ))}

      {/* Right internal output labels ~Y0..~Y15 */}
      {Array.from({ length: 16 }, (_, i) => {
        const y = 54 + i * 24;
        return <SignalLabel key={`yo-${i}`} text={`~Y${i}`} x={117} y={y + 3} anchor="end" fontSize={8.0} />;
      })}
    </g>
  );
}

function Comparator7485Artwork() {
  return (
    <g pointerEvents="none">
      {/* Left traces */}
      {Array.from({ length: 4 }, (_, i) => (
        <g key={`l-${i}`}>
          <line x1={24} y1={108 + i * 22} x2={54} y2={108 + i * 22} stroke={SL1_STROKE} strokeWidth={1.1} />
          <line x1={24} y1={248 + i * 22} x2={54} y2={248 + i * 22} stroke={SL1_STROKE} strokeWidth={1.1} />
        </g>
      ))}
      {/* Right traces */}
      {[118, 146, 174, 258, 286, 314].map((y) => (
        <line key={`r-${y}`} x1={122} y1={y} x2={154} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />
      ))}

      {/* Shorter vertically centered yellow block */}
      <rect x={54} y={94} width={68} height={240} fill={SL1_YELLOW} stroke={SL1_STROKE} strokeWidth={1.2} />

      <text
        x={76}
        y={214}
        textAnchor="middle"
        transform="rotate(-90 76 214)"
        fontSize={8.5}
        fontWeight={700}
        fill={SL1_STROKE}
      >
        KOMPARATOR 4-bitowy
      </text>

      {/* Rotated WYJŚCIA and WEJŚCIA inside yellow block beside pin groups */}
      <text
        x={93}
        y={146}
        textAnchor="middle"
        transform="rotate(-90 93 146)"
        fontSize={7.2}
        fontWeight={700}
        fill="#262624"
      >
        WYJŚCIA
      </text>
      <text
        x={93}
        y={286}
        textAnchor="middle"
        transform="rotate(-90 93 286)"
        fontSize={7.2}
        fontWeight={700}
        fill="#262624"
      >
        WEJŚCIA
      </text>

      {Array.from({ length: 4 }, (_, i) => (
        <g key={`lbl-${i}`}>
          <SignalLabel text={`A${i}`} x={58} y={111 + i * 22} anchor="start" fontSize={8.2} />
          <SignalLabel text={`B${i}`} x={58} y={251 + i * 22} anchor="start" fontSize={8.2} />
        </g>
      ))}

      <SignalLabel text="A>B" x={119} y={121} anchor="end" fontSize={8.2} />
      <SignalLabel text="A=B" x={119} y={149} anchor="end" fontSize={8.2} />
      <SignalLabel text="A<B" x={119} y={177} anchor="end" fontSize={8.2} />
      <SignalLabel text="A>B" x={119} y={261} anchor="end" fontSize={8.2} />
      <SignalLabel text="A=B" x={119} y={289} anchor="end" fontSize={8.2} />
      <SignalLabel text="A<B" x={119} y={317} anchor="end" fontSize={8.2} />
    </g>
  );
}

function Ram7489Artwork() {
  return (
    <g pointerEvents="none">
      {Array.from({ length: 4 }, (_, i) => (
        <g key={`ram-${i}`}>
          <line x1={24} y1={108 + i * 22} x2={54} y2={108 + i * 22} stroke={SL1_STROKE} strokeWidth={1.1} />
          <line x1={24} y1={248 + i * 22} x2={54} y2={248 + i * 22} stroke={SL1_STROKE} strokeWidth={1.1} />
          <line x1={122} y1={186 + i * 24} x2={154} y2={186 + i * 24} stroke={SL1_STROKE} strokeWidth={1.1} />
        </g>
      ))}
      <line x1={68} y1={334} x2={68} y2={386} stroke={SL1_STROKE} strokeWidth={1.1} />
      <line x1={108} y1={334} x2={108} y2={386} stroke={SL1_STROKE} strokeWidth={1.1} />

      {/* Shorter vertically centered yellow block */}
      <rect x={54} y={94} width={68} height={240} fill={SL1_YELLOW} stroke={SL1_STROKE} strokeWidth={1.2} />

      <text
        x={85}
        y={214}
        textAnchor="middle"
        transform="rotate(-90 85 214)"
        fontSize={8.8}
        fontWeight={700}
        fill={SL1_STROKE}
      >
        PAMIĘĆ RAM 7489
      </text>

      {Array.from({ length: 4 }, (_, i) => (
        <g key={`lbl-${i}`}>
          <SignalLabel text={`A${i}`} x={58} y={111 + i * 22} anchor="start" fontSize={8.2} />
          <SignalLabel text={`D${i + 1}`} x={58} y={251 + i * 22} anchor="start" fontSize={8.2} />
          <SignalLabel text={`~Q${i + 1}`} x={119} y={189 + i * 24} anchor="end" fontSize={8.2} />
        </g>
      ))}

      <SignalLabel text="~ME" x={68} y={329} anchor="middle" fontSize={8} />
      <SignalLabel text="~WE" x={108} y={329} anchor="middle" fontSize={8} />

      {/* WYBÓR and ZAPIS positioned on the RIGHT side of their vertical traces */}
      <text
        x={78}
        y={364}
        textAnchor="middle"
        transform="rotate(-90 78 364)"
        fontSize={7.2}
        fontWeight={700}
        fill="#222220"
      >
        WYBÓR
      </text>
      <text
        x={118}
        y={364}
        textAnchor="middle"
        transform="rotate(-90 118 364)"
        fontSize={7.2}
        fontWeight={700}
        fill="#222220"
      >
        ZAPIS
      </text>
    </g>
  );
}

function Adder7483Artwork() {
  return (
    <g pointerEvents="none">
      {Array.from({ length: 4 }, (_, i) => (
        <g key={`add-${i}`}>
          <line x1={29} y1={116 + i * 22} x2={52} y2={116 + i * 22} stroke={SL1_STROKE} strokeWidth={1.1} />
          <line x1={29} y1={246 + i * 22} x2={52} y2={246 + i * 22} stroke={SL1_STROKE} strokeWidth={1.1} />
          <line x1={118} y1={180 + i * 26} x2={144} y2={180 + i * 26} stroke={SL1_STROKE} strokeWidth={1.1} />
        </g>
      ))}
      <line x1={85} y1={64} x2={85} y2={104} stroke={SL1_STROKE} strokeWidth={1.1} />
      <line x1={85} y1={340} x2={85} y2={380} stroke={SL1_STROKE} strokeWidth={1.1} />

      {/* Compact vertically centered Σ block */}
      <rect x={52} y={104} width={66} height={236} fill={SL1_YELLOW} stroke={SL1_STROKE} strokeWidth={1.2} />

      <text x={85} y={233} textAnchor="middle" fontSize={32} fontWeight={700} fill={SL1_STROKE}>
        Σ
      </text>

      {Array.from({ length: 4 }, (_, i) => (
        <g key={`lbl-${i}`}>
          <SignalLabel text={`A${i}`} x={56} y={119 + i * 22} anchor="start" fontSize={8.2} />
          <SignalLabel text={`B${i}`} x={56} y={249 + i * 22} anchor="start" fontSize={8.2} />
          <SignalLabel text={`S${i}`} x={114} y={183 + i * 26} anchor="end" fontSize={8.2} />
        </g>
      ))}

      <SignalLabel text="C4" x={85} y={116} anchor="middle" fontSize={8.2} />
      <SignalLabel text="C0" x={85} y={335} anchor="middle" fontSize={8.2} />
    </g>
  );
}
