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
      {/* Left traces: ONLY I0..I15 evenly distributed over full yellow block height */}
      {Array.from({ length: 16 }, (_, i) => {
        const y = 48 + i * 25;
        return <line key={`i-${i}`} x1={29} y1={y} x2={54} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />;
      })}

      {/* Right traces: ~S (top, 1 jack), ~Y (middle, 2 jacks), A0..A3 (bottom at I12..I15) */}
      <line x1={110} y1={60} x2={139} y2={60} stroke={SL1_STROKE} strokeWidth={1.1} />
      <line x1={110} y1={236} x2={137} y2={236} stroke={SL1_STROKE} strokeWidth={1.1} />
      {Array.from({ length: 4 }, (_, a) => {
        const y = 348 + a * 25;
        return <line key={`a-${a}`} x1={110} y1={y} x2={137} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />;
      })}

      {/* Rectangular yellow MUX block */}
      <rect
        x={54}
        y={38}
        width={56}
        height={398}
        fill={SL1_YELLOW}
        stroke={SL1_STROKE}
        strokeWidth={1.2}
      />

      {/* Internal converging diagonal lines clear of I0..I15 labels */}
      <polyline
        points="76,48 110,236 76,423"
        fill="none"
        stroke={SL1_STROKE}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />

      {/* Left internal labels: I0..I15 */}
      {Array.from({ length: 16 }, (_, i) => (
        <SignalLabel key={`il-${i}`} text={`I${i}`} x={57} y={51 + i * 25} anchor="start" fontSize={8.0} />
      ))}

      {/* Right internal labels: ~S, ~Y, and A0..A3 */}
      <SignalLabel text="~S" x={107} y={63} anchor="end" fontSize={8.8} />
      <SignalLabel text="~Y" x={107} y={239} anchor="end" fontSize={9.2} />
      {Array.from({ length: 4 }, (_, a) => (
        <SignalLabel key={`al-${a}`} text={`A${a}`} x={107} y={351 + a * 25} anchor="end" fontSize={8.2} />
      ))}
    </g>
  );
}

function Demux74154Artwork() {
  return (
    <g pointerEvents="none">
      {/* Left traces: tight ~G1/~G2 & bottom-left A0..A3 */}
      <line x1={31} y1={224} x2={58} y2={224} stroke={SL1_STROKE} strokeWidth={1.1} />
      <line x1={31} y1={248} x2={58} y2={248} stroke={SL1_STROKE} strokeWidth={1.1} />
      {Array.from({ length: 4 }, (_, a) => {
        const y = 342 + a * 24;
        return <line key={`a-${a}`} x1={31} y1={y} x2={58} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />;
      })}

      {/* Right output traces ~Y0..~Y15 */}
      {Array.from({ length: 16 }, (_, i) => {
        const y = 54 + i * 24;
        return <line key={`y-${i}`} x1={110} y1={y} x2={142} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />;
      })}

      {/* Narrower rectangular yellow DEMUX block */}
      <rect
        x={58}
        y={40}
        width={52}
        height={396}
        fill={SL1_YELLOW}
        stroke={SL1_STROKE}
        strokeWidth={1.2}
      />

      {/* Internal diverging diagonal lines clear of both ~G1/~G2 and ~Y0/~Y15 */}
      <polyline
        points="87,54 58,236 87,414"
        fill="none"
        stroke={SL1_STROKE}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />

      {/* Left internal labels ~G1, ~G2 (clear margin from left border and wedge), A0..A3 */}
      <SignalLabel text="~G1" x={64} y={228} anchor="start" fontSize={6.4} />
      <SignalLabel text="~G2" x={64} y={250} anchor="start" fontSize={6.4} />
      {Array.from({ length: 4 }, (_, a) => (
        <SignalLabel key={`al-${a}`} text={`A${a}`} x={61} y={345 + a * 24} anchor="start" fontSize={8.0} />
      ))}

      {/* Right internal output labels ~Y0..~Y15 */}
      {Array.from({ length: 16 }, (_, i) => {
        const y = 54 + i * 24;
        return <SignalLabel key={`yo-${i}`} text={`~Y${i}`} x={108} y={y + 3} anchor="end" fontSize={7.5} />;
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
          <line x1={126} y1={186 + i * 24} x2={158} y2={186 + i * 24} stroke={SL1_STROKE} strokeWidth={1.1} />
        </g>
      ))}
      <line x1={80} y1={348} x2={80} y2={388} stroke={SL1_STROKE} strokeWidth={1.1} />
      <line x1={110} y1={348} x2={110} y2={388} stroke={SL1_STROKE} strokeWidth={1.1} />

      {/* Vertically centered yellow block extending down to hold WYBÓR / ZAPIS inside */}
      <rect x={54} y={90} width={72} height={258} fill={SL1_YELLOW} stroke={SL1_STROKE} strokeWidth={1.2} />

      <text
        x={90}
        y={192}
        textAnchor="middle"
        transform="rotate(-90 90 192)"
        fontSize={8.6}
        fontWeight={700}
        fill={SL1_STROKE}
      >
        PAMIĘĆ RAM 7489
      </text>

      {Array.from({ length: 4 }, (_, i) => (
        <g key={`lbl-${i}`}>
          <SignalLabel text={`A${i}`} x={58} y={111 + i * 22} anchor="start" fontSize={8.2} />
          <SignalLabel text={`D${i + 1}`} x={58} y={251 + i * 22} anchor="start" fontSize={8.2} />
          <SignalLabel text={`~Q${i + 1}`} x={121} y={189 + i * 24} anchor="end" fontSize={8.2} />
        </g>
      ))}

      {/* WYBÓR and ZAPIS centered above ~ME / ~WE with clear horizontal margin from D4 */}
      <text
        x={80}
        y={320}
        textAnchor="middle"
        transform="rotate(-90 80 320)"
        fontSize={6.2}
        fontWeight={700}
        fill="#222220"
      >
        WYBÓR
      </text>
      <text
        x={110}
        y={320}
        textAnchor="middle"
        transform="rotate(-90 110 320)"
        fontSize={6.2}
        fontWeight={700}
        fill="#222220"
      >
        ZAPIS
      </text>

      <SignalLabel text="~ME" x={80} y={343} anchor="middle" fontSize={8} />
      <SignalLabel text="~WE" x={110} y={343} anchor="middle" fontSize={8} />
    </g>
  );
}

function Adder7483Artwork() {
  return (
    <g pointerEvents="none">
      {Array.from({ length: 4 }, (_, i) => (
        <g key={`add-${i}`}>
          <line x1={24} y1={116 + i * 22} x2={52} y2={116 + i * 22} stroke={SL1_STROKE} strokeWidth={1.1} />
          <line x1={24} y1={246 + i * 22} x2={52} y2={246 + i * 22} stroke={SL1_STROKE} strokeWidth={1.1} />
          <line x1={118} y1={180 + i * 26} x2={146} y2={180 + i * 26} stroke={SL1_STROKE} strokeWidth={1.1} />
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
