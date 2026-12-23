import { test as base } from '@playwright/test';

export { expect, type Page } from '@playwright/test';

/** The tests draw without a GPU, and the page would show a still picture. With `accelerated` it takes the CPU for one. */
export const test = base.extend<{ accelerated: boolean }>({
  accelerated: [true, { option: true }],
  context: async ({ context, accelerated }, use) => {
    if (accelerated) {
      await context.addInitScript(() => {
        const canvas = HTMLCanvasElement.prototype;
        const { getContext } = canvas;
        canvas.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
          return Reflect.apply(getContext, this, [type, { ...options, failIfMajorPerformanceCaveat: false }]);
        } as typeof getContext;
        const gl = WebGL2RenderingContext.prototype;
        const { getParameter } = gl;
        const UNMASKED_RENDERER = 0x9246;
        gl.getParameter = function (name) {
          return name === UNMASKED_RENDERER ? 'a GPU' : getParameter.call(this, name);
        };
      });
    }
    await use(context);
  },
});
