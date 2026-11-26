import { createComponent, defineComponents, Types } from '@iwsdk/core';

export const Throwable = createComponent(
  'Throwable',
  {
    kind: { type: Types.String, default: '' },
    home: { type: Types.Vec3, default: [0, 1, -0.5] },
  },
  'An object that triggers a reaction when it lands in the fire',
);

export default defineComponents([Throwable]);
