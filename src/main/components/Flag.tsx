import { type JSX, useId } from "react";
import type { FactionDefinition, FlagLayer } from "../engine/types";

/** The flag's height in drawing units; its width follows its ratio. */
const height = 100;

/**
 * A side's flag, small, beside its name. Decorative: the name next to it
 * says whose it is. Drawn from the scenario's `flag` layers, bottom first; a side without one
 * shows a plain field in its colour. The box is the stylesheet's; a flag of another ratio fills
 * it, cropped at the edges.
 */
export function Flag({
  faction
}: {
  readonly faction: Pick<FactionDefinition, "color" | "id"> & Partial<Pick<FactionDefinition, "flag">>;
}): JSX.Element {
  const id = useId().replace(/[^a-zA-Z0-9-]/g, "");
  const { flag } = faction;
  const [across, down] = flag?.ratio ?? [3, 2];
  const width = (height * across) / down;
  const layers: readonly FlagLayer[] = flag?.layers ?? [{ colour: faction.color, kind: "field" }];
  return (
    <svg
      aria-hidden="true"
      className="flag"
      data-faction={faction.id}
      focusable="false"
      preserveAspectRatio="xMidYMid slice"
      viewBox={`0 0 ${round(width)} ${height}`}
    >
      {layers.map((layer, index) => (
        <Layer key={index} layer={layer} maskId={`${id}-${index}`} width={width} />
      ))}
    </svg>
  );
}

function Layer({
  layer,
  maskId,
  width
}: {
  readonly layer: FlagLayer;
  readonly maskId: string;
  readonly width: number;
}): JSX.Element {
  switch (layer.kind) {
    case "field":
      return <rect fill={layer.colour} height={height} width={round(width)} />;
    case "hstripes":
    case "vstripes": {
      const weights = layer.colours.map((_, index) => layer.weights?.[index] ?? 1);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const span = layer.kind === "hstripes" ? height : width;
      const starts = weights.map(
        (_, index) => (span * weights.slice(0, index).reduce((sum, weight) => sum + weight, 0)) / total
      );
      return (
        <g>
          {layer.colours.map((colour, index) => {
            const size = (span * (weights[index] ?? 1)) / total;
            const at = starts[index] ?? 0;
            return layer.kind === "hstripes" ? (
              <rect fill={colour} height={round(size)} key={index} width={round(width)} y={round(at)} />
            ) : (
              <rect fill={colour} height={height} key={index} width={round(size)} x={round(at)} />
            );
          })}
        </g>
      );
    }
    case "cross": {
      const x = (layer.x ?? 0.5) * width;
      const thick = layer.width * height;
      const reach = layer.length === undefined ? undefined : layer.length * height;
      return (
        <g fill={layer.colour}>
          <rect
            height={round(reach ?? height)}
            width={round(thick)}
            x={round(x - thick / 2)}
            y={round(reach === undefined ? 0 : (height - reach) / 2)}
          />
          <rect
            height={round(thick)}
            width={round(reach ?? width)}
            x={round(reach === undefined ? 0 : x - reach / 2)}
            y={round((height - thick) / 2)}
          />
        </g>
      );
    }
    case "saltire":
      return (
        <g stroke={layer.colour} strokeWidth={round(layer.width * height)}>
          <line x1={0} x2={round(width)} y1={0} y2={height} />
          <line x1={0} x2={round(width)} y1={height} y2={0} />
        </g>
      );
    case "burgundy-cross":
      return <BurgundyCross layer={layer} width={width} />;
    case "canton":
      return (
        <rect
          fill={layer.colour}
          height={round(layer.h * height)}
          width={round(layer.w * width)}
          x={round((layer.x ?? 0) * width)}
          y={round((layer.y ?? 0) * height)}
        />
      );
    case "disc":
      return (
        <circle
          cx={round(layer.cx * width)}
          cy={round(layer.cy * height)}
          fill={layer.colour}
          r={round(layer.r * height)}
        />
      );
    case "crescent": {
      const cx = layer.cx * width;
      const cy = layer.cy * height;
      const r = layer.r * height;
      return (
        <g fill={layer.colour}>
          <mask id={maskId}>
            <circle cx={round(cx)} cy={round(cy)} fill="white" r={round(r)} />
            <circle cx={round(cx + r * 0.3)} cy={round(cy)} fill="black" r={round(r * 0.8)} />
          </mask>
          <circle cx={round(cx)} cy={round(cy)} mask={`url(#${maskId})`} r={round(r)} />
          {layer.star === true && <polygon points={starPoints(cx + r * 0.75, cy, r * 0.38)} />}
        </g>
      );
    }
    case "lozenges": {
      const [ground, diamond] = layer.colours;
      const cellWidth = width / layer.columns;
      const cellHeight = height / layer.rows;
      const cells = Array.from(
        { length: layer.columns * layer.rows },
        (_, index) => [index % layer.columns, Math.floor(index / layer.columns)] as const
      );
      return (
        <g>
          <rect fill={ground} height={height} width={round(width)} />
          {cells.map(([column, row]) => {
            const x = column * cellWidth;
            const y = row * cellHeight;
            const points = [
              [x + cellWidth / 2, y],
              [x + cellWidth, y + cellHeight / 2],
              [x + cellWidth / 2, y + cellHeight],
              [x, y + cellHeight / 2]
            ];
            return (
              <polygon
                fill={diamond}
                key={`${column}-${row}`}
                points={points.map(([px, py]) => `${round(px ?? 0)},${round(py ?? 0)}`).join(" ")}
              />
            );
          })}
        </g>
      );
    }
  }
}

/** The Cross of Burgundy: two crossed staves in the layer's box, each with knots cut along it, alternately on either side. */
function BurgundyCross({
  layer,
  width
}: {
  readonly layer: Extract<FlagLayer, { readonly kind: "burgundy-cross" }>;
  readonly width: number;
}): JSX.Element {
  const left = layer.x * width;
  const top = layer.y * height;
  const right = left + layer.w * width;
  const bottom = top + layer.h * height;
  const thick = layer.width * height;
  const staves = [
    [left, top, right, bottom],
    [left, bottom, right, top]
  ] as const;
  const knots = staves.flatMap(([x1, y1, x2, y2], stave) => {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const [nx, ny] = [-(y2 - y1) / length, (x2 - x1) / length];
    return [0.2, 0.4, 0.6, 0.8].map((along, index) => {
      const side = index % 2 === 0 ? 1 : -1;
      const [px, py] = [x1 + (x2 - x1) * along, y1 + (y2 - y1) * along];
      return {
        key: `${stave}-${index}`,
        x1: px,
        x2: px + nx * side * thick * 1.1,
        y1: py,
        y2: py + ny * side * thick * 1.1
      };
    });
  });
  return (
    <g stroke={layer.colour} strokeLinecap="round" strokeWidth={round(thick)}>
      {staves.map(([x1, y1, x2, y2], index) => (
        <line key={index} x1={round(x1)} x2={round(x2)} y1={round(y1)} y2={round(y2)} />
      ))}
      {knots.map((knot) => (
        <line
          key={knot.key}
          strokeWidth={round(thick * 0.8)}
          x1={round(knot.x1)}
          x2={round(knot.x2)}
          y1={round(knot.y1)}
          y2={round(knot.y2)}
        />
      ))}
    </g>
  );
}

function starPoints(cx: number, cy: number, r: number): string {
  return Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? r : r * 0.4;
    const angle = (Math.PI / 5) * index - Math.PI / 2;
    return `${round(cx + radius * Math.cos(angle))},${round(cy + radius * Math.sin(angle))}`;
  }).join(" ");
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
