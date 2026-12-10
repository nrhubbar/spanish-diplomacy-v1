import "@xyflow/react/dist/base.css";
import {
  Handle,
  type Edge,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow
} from "@xyflow/react";
import { createPortal } from "react-dom";
import {
  type FocusEvent,
  type JSX,
  type KeyboardEvent,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { ItemId } from "../../engine/types";
import { useT } from "../../i18n/useT";
import "../../i18n/en/manifestScreen";
import { amountText } from "../../presentation/economy/amounts";
import type { ManifestContext } from "./context";
import {
  centredOn,
  edgeCues,
  type LaneBox,
  type Spot,
  layoutOf,
  NODE_HEIGHT,
  NODE_WIDTH,
  type Size,
  startViewport,
  type TreeLayout,
  wholeViewport
} from "../../presentation/screens/manifest/layout";
import { MarkIcon } from "./MarkIcon";
import { neighbour, type Way, ways } from "../../presentation/screens/manifest/navigate";
import { ManifestScope } from "./scope";
import { spoken, stateLine } from "../../presentation/screens/manifest/words";

/**
 * The tree, drawn with React Flow and restyled to the game (`_manifest.scss`). This file is the
 * only place the library is imported, and it is loaded only when the Manifest tab opens. Nodes
 * are the items, edges say "needs"; pan and zoom by touch, mouse and keyboard.
 */

/** How close the view is: far shows shapes, closer names and words, closest price and arrival. */
export type Level = "far" | "mid" | "near";
const levelAt = (zoom: number): Level => (zoom < 0.5 ? "far" : zoom < 0.85 ? "mid" : "near");

const PAN_STEP = 96;
const cueEdges = ["top", "right", "bottom", "left"] as const;

interface ItemData extends Record<string, unknown> {
  readonly id: ItemId;
}

interface LaneData extends Record<string, unknown> {
  readonly lane: LaneBox;
}

/** One item: a real button, so Tab, Enter and a screen reader reach it as they reach any button. */
const ItemView = memo(function ItemView({ data }: NodeProps<Node<ItemData, "item">>): JSX.Element | null {
  const t = useT();
  const scope = useContext(ManifestScope);
  const node = scope?.model.byId.get(data.id);
  if (scope === undefined || node === undefined) return null;
  const { scenario, selected } = scope;
  return (
    <>
      <Handle isConnectable={false} position={Position.Left} type="target" />
      <button
        aria-label={spoken(scenario, node)}
        aria-pressed={selected === node.id}
        className="manifest-node"
        data-manifest-item={node.id}
        data-mark={node.mark}
        data-selected={selected === node.id}
        onClick={() => {
          scope.select(node.id);
        }}
        type="button"
      >
        <span className="manifest-node-top">
          <MarkIcon mark={node.mark} />
          <span className="manifest-node-name">{node.item.name}</span>
        </span>
        <span className="manifest-node-state">{stateLine(scenario, node)}</span>
        <span className="manifest-node-more">
          {node.mark === "done"
            ? ""
            : `${amountText(scenario, node.item.cost, ", ")} · ${t("manifestScreen.nodeReady", { turn: node.readyTurn })}`}
        </span>
      </button>
      <Handle isConnectable={false} position={Position.Right} type="source" />
    </>
  );
});

/** A branch's band, with its name above its first row. Names stay at every zoom. */
const LaneView = memo(function LaneView({ data }: NodeProps<Node<LaneData, "lane">>): JSX.Element {
  return (
    <div className="manifest-lane-band">
      <span>{data.lane.name}</span>
    </div>
  );
});

const nodeTypes = { item: ItemView, lane: LaneView };

function nodesOf(layout: TreeLayout): Node[] {
  const lanes = layout.lanes.map((lane): Node<LaneData, "lane"> => ({
    data: { lane },
    draggable: false,
    focusable: false,
    id: `lane:${lane.id}`,
    position: { x: lane.x, y: lane.y },
    selectable: false,
    style: { height: lane.height, width: lane.width },
    type: "lane",
    zIndex: -1
  }));
  const items = [...layout.spots].map(([id, spot]): Node<ItemData, "item"> => ({
    data: { id },
    draggable: false,
    focusable: false,
    id,
    position: spot,
    selectable: false,
    style: { height: NODE_HEIGHT, width: NODE_WIDTH },
    type: "item"
  }));
  return [...lanes, ...items];
}

const reducedMotion = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The controls and the keyboard, inside the library's provider. */
function Flow({
  asked,
  context,
  layout,
  size,
  strip
}: {
  readonly asked: number;
  readonly context: ManifestContext;
  readonly layout: TreeLayout;
  readonly size: Size;
  readonly strip: HTMLElement | null;
}): JSX.Element {
  const t = useT();
  const flow = useReactFlow();
  const root = useRef<HTMLDivElement>(null);
  const { model, selected } = context;
  const start = useMemo(() => startViewport(model, layout, size), [layout, model, size]);
  const [level, setLevel] = useState<Level>(() => levelAt(start.zoom));
  const [cues, setCues] = useState(() => edgeCues(layout, start, size));
  const watch = (zoom: number, x: number, y: number): void => {
    const next = levelAt(zoom);
    setLevel((now) => (now === next ? now : next));
    const seen = edgeCues(layout, { x, y, zoom }, size);
    setCues((now) =>
      now.bottom === seen.bottom && now.left === seen.left && now.right === seen.right && now.top === seen.top
        ? now
        : seen
    );
  };
  const duration = reducedMotion() ? 0 : 220;
  const nodes = useMemo(() => nodesOf(layout), [layout]);
  const edges = useMemo(
    () =>
      layout.links.map((link): Edge => ({
        className: model.byId.get(link.source)?.mark === "done" ? "manifest-edge manifest-edge-met" : "manifest-edge",
        focusable: false,
        id: link.id,
        selectable: false,
        source: link.source,
        target: link.target,
        type: "smoothstep"
      })),
    [layout, model]
  );
  const extent = useMemo(
    (): [[number, number], [number, number]] => [
      [-160, -120],
      [layout.width + 160, layout.height + 120]
    ],
    [layout]
  );

  // An item asked for (from the report) is brought into view and left open.
  const spot = selected === undefined ? undefined : layout.spots.get(selected);
  useEffect(() => {
    if (asked === 0 || spot === undefined) return;
    const view = centredOn(spot, size, Math.max(flow.getZoom(), 0.9));
    void flow.setViewport(view, { duration });
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new ask moves the view

  // Pans only when the item is not wholly in view.
  const reveal = useCallback(
    (where: Spot): void => {
      const view = flow.getViewport();
      const left = where.x * view.zoom + view.x;
      const top = where.y * view.zoom + view.y;
      const outside =
        left < 0 ||
        top < 0 ||
        left + NODE_WIDTH * view.zoom > size.width ||
        top + NODE_HEIGHT * view.zoom > size.height;
      if (outside) void flow.setViewport(centredOn(where, size, view.zoom), { duration: reducedMotion() ? 0 : 220 });
    },
    [flow, size]
  );
  // The box shrinks when the details open: the open item stays in it.
  useEffect(() => {
    if (spot !== undefined) reveal(spot);
  }, [spot?.x, spot?.y, size.height, size.width]); // eslint-disable-line react-hooks/exhaustive-deps -- when the selection or the box changes, not on every render

  const move = useCallback(
    (dx: number, dy: number): void => {
      const view = flow.getViewport();
      void flow.setViewport({ ...view, x: view.x + dx, y: view.y + dy }, { duration: 0 });
    },
    [flow]
  );
  const fit = useCallback((): void => {
    void flow.setViewport(start, { duration });
    setLevel(levelAt(start.zoom));
  }, [duration, flow, start]);
  const whole = useCallback((): void => {
    const view = wholeViewport(layout, size);
    void flow.setViewport(view, { duration });
    setLevel(levelAt(view.zoom));
  }, [duration, flow, layout, size]);

  // An item the Tab key reaches off screen is brought into view, so the drawing never sits misaligned.
  const onFocus = (event: FocusEvent<HTMLDivElement>): void => {
    const id = (event.target as HTMLElement).closest<HTMLElement>("[data-manifest-item]")?.dataset["manifestItem"] as
      ItemId | undefined;
    const where = id === undefined ? undefined : layout.spots.get(id);
    if (where !== undefined) reveal(where);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const own = event.target === event.currentTarget;
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      void flow.zoomIn({ duration });
      return;
    }
    if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      void flow.zoomOut({ duration });
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      fit();
      return;
    }
    if (!ways.includes(event.key)) return;
    event.preventDefault();
    if (own) {
      move(
        event.key === "ArrowLeft" ? PAN_STEP : event.key === "ArrowRight" ? -PAN_STEP : 0,
        event.key === "ArrowUp" ? PAN_STEP : event.key === "ArrowDown" ? -PAN_STEP : 0
      );
      return;
    }
    const from = (event.target as HTMLElement).closest<HTMLElement>("[data-manifest-item]")?.dataset["manifestItem"] as
      ItemId | undefined;
    const to = from === undefined ? undefined : neighbour(model, layout, from, event.key as Way);
    if (to === undefined) return;
    Array.from(root.current?.querySelectorAll<HTMLElement>("[data-manifest-item]") ?? [])
      .find((element) => element.dataset["manifestItem"] === to)
      ?.focus();
    const where = layout.spots.get(to);
    if (where === undefined) return;
    reveal(where);
  };

  const controls = (
    <>
      <button
        aria-label={t("manifestScreen.zoomIn")}
        className="manifest-zoom"
        onClick={() => {
          void flow.zoomIn({ duration });
        }}
        type="button"
      >
        +
      </button>
      <button
        aria-label={t("manifestScreen.zoomOut")}
        className="manifest-zoom"
        onClick={() => {
          void flow.zoomOut({ duration });
        }}
        type="button"
      >
        {"\u2212"}
      </button>
      <button aria-label={t("manifestScreen.fitLabel")} onClick={fit} type="button">
        {t("manifestScreen.fit")}
      </button>
      <button aria-label={t("manifestScreen.allLabel")} onClick={whole} type="button">
        {t("manifestScreen.all")}
      </button>
    </>
  );
  return (
    <>
      <div
        aria-label={t("manifestScreen.treeLabel")}
        className="manifest-flow"
        data-level={level}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        ref={root}
        role="group"
        tabIndex={0}
      >
        <ReactFlow
          defaultViewport={start}
          deleteKeyCode={null}
          disableKeyboardA11y
          edges={edges}
          edgesFocusable={false}
          elementsSelectable={false}
          maxZoom={1.6}
          minZoom={0.15}
          multiSelectionKeyCode={null}
          nodes={nodes}
          nodesConnectable={false}
          nodesDraggable={false}
          nodesFocusable={false}
          nodeTypes={nodeTypes}
          onNodeClick={(_event, node) => {
            if (node.type === "item") context.select(node.id as ItemId);
          }}
          onMove={(_event, view) => {
            watch(view.zoom, view.x, view.y);
          }}
          onMoveEnd={(_event, view) => {
            watch(view.zoom, view.x, view.y);
          }}
          proOptions={{ hideAttribution: true }}
          selectionKeyCode={null}
          translateExtent={extent}
          zoomOnDoubleClick={false}
        />
        {cueEdges.map((edge) =>
          cues[edge] ? <span aria-hidden="true" className="manifest-cue" data-edge={edge} key={edge} /> : null
        )}
      </div>
      {strip === null ? null : createPortal(controls, strip)}
    </>
  );
}

/** The tree for a side. Waits for its box to have a size, so the first view is the right one. */
export default function ManifestTree({
  asked,
  context
}: {
  readonly asked: number;
  readonly context: ManifestContext;
}): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | undefined>(undefined);
  const [strip, setStrip] = useState<HTMLElement | null>(null);
  const layout = useMemo(() => layoutOf(context.model), [context.model]);
  useLayoutEffect(() => {
    const element = host.current;
    if (element === null) return;
    const measure = (): void => {
      const box = element.getBoundingClientRect();
      // A box with no size (a test, a hidden pane) is given a phone's.
      const next = { height: box.height > 0 ? box.height : 300, width: box.width > 0 ? box.width : 390 };
      setSize((now) => (now?.height === next.height && now.width === next.width ? now : next));
    };
    measure();
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : undefined;
    watcher?.observe(element);
    return () => {
      watcher?.disconnect();
    };
  }, []);
  return (
    <div className="manifest-tree">
      <div className="manifest-canvas" ref={host}>
        {size === undefined ? null : (
          <ManifestScope value={context}>
            <ReactFlowProvider>
              <Flow asked={asked} context={context} layout={layout} size={size} strip={strip} />
            </ReactFlowProvider>
          </ManifestScope>
        )}
      </div>
      <div className="manifest-controls" ref={setStrip} />
    </div>
  );
}
