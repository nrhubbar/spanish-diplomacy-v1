// jsdom has no layout or SVG matrices: what the drawing library asks of the browser, as it documents for tests.
class MatrixShim {
  m22: number;
  constructor(transform?: string) {
    const scale = transform?.match(/scale\(([\d.]+)\)/u)?.[1];
    this.m22 = scale === undefined ? 1 : Number(scale);
  }
}
(globalThis as unknown as { DOMMatrixReadOnly: unknown }).DOMMatrixReadOnly = MatrixShim;
Object.defineProperties(HTMLElement.prototype, {
  offsetHeight: {
    configurable: true,
    get(this: HTMLElement) {
      return parseFloat(this.style.height) || 1;
    }
  },
  offsetWidth: {
    configurable: true,
    get(this: HTMLElement) {
      return parseFloat(this.style.width) || 1;
    }
  }
});
(SVGElement.prototype as unknown as { getBBox: () => unknown }).getBBox = () => ({ height: 0, width: 0, x: 0, y: 0 });

// The library measures a node when the observer reports it, and keeps it hidden until then.
class NodeObserver {
  readonly #callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
  }
  observe(target: Element): void {
    queueMicrotask(() => {
      this.#callback([{ target } as ResizeObserverEntry], this);
    });
  }
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver = NodeObserver;
